import Foundation
import Rime
import ShanghaiLayer
import RimeBridge

public enum LibRimeError: Error, LocalizedError {
    case apiUnavailable
    case sessionCreationFailed
    case schemaSelectionFailed(String)
    case deployArtifactsMissing(String)

    public var errorDescription: String? {
        switch self {
        case .apiUnavailable:
            return "无法获取 librime C API (rime_get_api)"
        case .sessionCreationFailed:
            return "无法创建 librime 输入会话"
        case .schemaSelectionFailed(let id):
            return "无法切换到输入方案: \(id)"
        case .deployArtifactsMissing(let details):
            return "词库编译产物缺失: \(details)"
        }
    }
}

/// Thin Swift wrapper over headless `librime` + `librime-octagram` (`ghostflyby/librime-xcframework`).
/// Handles Mandarin & code-switched Shanghainese sentence decoding ONLY;
/// Shanghainese mapping, separable verbs (离合词), and Wu Association Ruby annotations
/// are applied afterwards in `PostProcessor`.
public final class LibRimeEngine: RimeEngineProtocol {
    public let config: RimeBridge.RimeConfig
    private var api: UnsafeMutablePointer<RimeApi>?
    private var session: RimeSessionId = 0
    private var started = false
    private let runMaintenanceOnStart: Bool

    public var preedit: String {
        guard let api = api, session != 0 else { return "" }
        var context = RimeContext()
        context.data_size = Int32(MemoryLayout<RimeContext>.size - MemoryLayout<Int32>.size)
        guard api.pointee.get_context(session, &context) else { return "" }
        defer { _ = api.pointee.free_context(&context) }
        guard let ptr = context.composition.preedit else { return "" }
        return String(cString: ptr)
    }

    /// - Parameters:
    ///   - config: Rime data directories & schema ID.
    ///   - runMaintenanceOnStart: Set `true` in the Host App to compile dicts/prisms;
    ///     set `false` in the Keyboard Extension to stay fast & Jetsam-safe!
    public init(config: RimeBridge.RimeConfig, runMaintenanceOnStart: Bool = false) {
        self.config = config
        self.runMaintenanceOnStart = runMaintenanceOnStart
    }

    deinit {
        shutdown()
    }

    public func start() throws {
        if started { return }
        guard let rimeApi = rime_get_api() else {
            throw LibRimeError.apiUnavailable
        }
        self.api = rimeApi

        try FileManager.default.createDirectory(at: config.sharedDataDir, withIntermediateDirectories: true)
        try FileManager.default.createDirectory(at: config.userDataDir, withIntermediateDirectories: true)
        let buildDir = config.userDataDir.appendingPathComponent("build", isDirectory: true)
        try FileManager.default.createDirectory(at: buildDir, withIntermediateDirectories: true)

        let sharedPath = strdup(config.sharedDataDir.path)
        let userPath = strdup(config.userDataDir.path)
        let buildPath = strdup(buildDir.path)
        let distName = strdup("ShanghaiIME")
        let distCode = strdup("shanghai_ime")
        let distVer = strdup("1.0.1")
        let appName = strdup("rime.shanghai_ime")
        let emptyLogDir = strdup("")
        defer {
            [sharedPath, userPath, buildPath, distName, distCode, distVer, appName, emptyLogDir].forEach { free($0) }
        }

        var traits = RimeTraits()
        traits.data_size = Int32(MemoryLayout<RimeTraits>.size - MemoryLayout<Int32>.size)
        traits.shared_data_dir = UnsafePointer(sharedPath)
        traits.user_data_dir = UnsafePointer(userPath)
        traits.prebuilt_data_dir = UnsafePointer(buildPath)
        traits.staging_dir = UnsafePointer(buildPath)
        traits.distribution_name = UnsafePointer(distName)
        traits.distribution_code_name = UnsafePointer(distCode)
        traits.distribution_version = UnsafePointer(distVer)
        traits.app_name = UnsafePointer(appName)
        traits.log_dir = UnsafePointer(emptyLogDir) // No log files on iOS
        traits.min_log_level = 1                    // WARNING+ to stderr

        rimeApi.pointee.setup(&traits)
        rimeApi.pointee.initialize(&traits)

        let tableBin = buildDir.appendingPathComponent("\(config.schemaID).table.bin")
        let prismBin = buildDir.appendingPathComponent("\(config.schemaID).prism.bin")
        let needsDeploy = runMaintenanceOnStart
            || !FileManager.default.fileExists(atPath: tableBin.path)
            || !FileManager.default.fileExists(atPath: prismBin.path)

        if needsDeploy && runMaintenanceOnStart {
            // Explicitly run maintenance AND fall back to deploy_schema if needed
            _ = rimeApi.pointee.start_maintenance(true)
            rimeApi.pointee.join_maintenance_thread()

            if !FileManager.default.fileExists(atPath: tableBin.path) {
                let schemaYAML = config.sharedDataDir.appendingPathComponent("\(config.schemaID).schema.yaml").path
                let okDeploy = schemaYAML.withCString { cPath in
                    rimeApi.pointee.deploy_schema(cPath)
                }
                if !okDeploy {
                    print("[LibRimeEngine] deploy_schema returned false for \(schemaYAML)")
                }
                rimeApi.pointee.join_maintenance_thread()
            }

            if !FileManager.default.fileExists(atPath: tableBin.path) {
                let files = (try? FileManager.default.contentsOfDirectory(atPath: buildDir.path)) ?? []
                throw LibRimeError.deployArtifactsMissing("build/ 内容: \(files.joined(separator: ", "))")
            }
        }

        let sid = rimeApi.pointee.create_session()
        guard sid != 0 else {
            throw LibRimeError.sessionCreationFailed
        }
        self.session = sid

        let ok = config.schemaID.withCString { cSchema in
            rimeApi.pointee.select_schema(sid, cSchema)
        }
        if !ok && runMaintenanceOnStart {
            throw LibRimeError.schemaSelectionFailed(config.schemaID)
        }

        started = true
    }

    @discardableResult
    public func processKey(ascii: Int32, modifiers: Int32 = 0) -> Bool {
        guard let api = api, session != 0 else { return false }
        return api.pointee.process_key(session, ascii, modifiers)
    }

    public func clearComposition() {
        guard let api = api, session != 0 else { return }
        api.pointee.clear_composition(session)
    }

    public func fetchCandidates(maxCount: Int = 12) -> [RimeCandidateInput] {
        guard let api = api, session != 0 else { return [] }
        var context = RimeContext()
        context.data_size = Int32(MemoryLayout<RimeContext>.size - MemoryLayout<Int32>.size)
        guard api.pointee.get_context(session, &context) else { return [] }
        defer { _ = api.pointee.free_context(&context) }

        let count = min(Int(context.menu.num_candidates), maxCount)
        guard count > 0, let ptr = context.menu.candidates else { return [] }

        let rawPreeditLen = context.composition.preedit
            .map { String(cString: $0).replacingOccurrences(of: " ", with: "").replacingOccurrences(of: "'", with: "").count } ?? 0

        var out: [RimeCandidateInput] = []
        out.reserveCapacity(count)

        for i in 0..<count {
            let cand = ptr[i]
            guard let textPtr = cand.text else { continue }
            let text = String(cString: textPtr)
            let comment = cand.comment.map { String(cString: $0) } ?? ""
            let baseScore = 120.0 - Double(i) * 4.0

            out.append(
                RimeCandidateInput(
                    text: text,
                    comment: comment,
                    tokens: Self.coarseSegment(text: text, comment: comment),
                    consumedRawLen: rawPreeditLen,
                    isSentence: text.count >= 2,
                    isAbbr: false,
                    baseScore: baseScore,
                    rimeIndex: i
                )
            )
        }
        return out
    }

    public func commitComposition() -> String? {
        guard let api = api, session != 0 else { return nil }
        _ = api.pointee.commit_composition(session)
        var commit = RimeCommit()
        commit.data_size = Int32(MemoryLayout<RimeCommit>.size - MemoryLayout<Int32>.size)
        guard api.pointee.get_commit(session, &commit) else { return nil }
        defer { _ = api.pointee.free_commit(&commit) }
        return commit.text.map { String(cString: $0) }
    }

    public func selectCandidate(at index: Int) -> String? {
        guard let api = api, session != 0 else { return nil }
        _ = api.pointee.select_candidate(session, index)
        var commit = RimeCommit()
        commit.data_size = Int32(MemoryLayout<RimeCommit>.size - MemoryLayout<Int32>.size)
        guard api.pointee.get_commit(session, &commit) else { return nil }
        defer { _ = api.pointee.free_commit(&commit) }
        return commit.text.map { String(cString: $0) }
    }

    /// Select a candidate by its absolute librime index and preserve any unselected tail pinyin.
    /// Returns `remainingRaw` (spaces stripped) when the user picked a prefix (e.g. `我` inside `wohenmanyi`).
    public func selectCandidateKeepingRemainder(at index: Int) -> (committed: String?, remainingRaw: String?) {
        guard let api = api, session != 0, index >= 0 else { return (nil, nil) }
        guard api.pointee.select_candidate(session, index) else { return (nil, nil) }

        var commit = RimeCommit()
        commit.data_size = Int32(MemoryLayout<RimeCommit>.size - MemoryLayout<Int32>.size)
        if api.pointee.get_commit(session, &commit) {
            let text = commit.text.map { String(cString: $0) }
            _ = api.pointee.free_commit(&commit)
            return (text, nil)
        }

        // Partial selection: librime keeps the unselected pinyin from `sel_start` (UTF-8 byte offset) to `length`.
        var context = RimeContext()
        context.data_size = Int32(MemoryLayout<RimeContext>.size - MemoryLayout<Int32>.size)
        guard api.pointee.get_context(session, &context) else { return (nil, nil) }
        defer { _ = api.pointee.free_context(&context) }

        guard let ptr = context.composition.preedit else { return (nil, nil) }
        let totalLen = Int(context.composition.length)
        let start = max(0, min(Int(context.composition.sel_start), totalLen))
        if start < totalLen {
            let data = Data(bytes: ptr, count: totalLen)
            let tail = String(decoding: data[start..<totalLen], as: UTF8.self)
                .replacingOccurrences(of: " ", with: "")
            if !tail.isEmpty {
                return (nil, tail)
            }
        }
        return (nil, nil)
    }

    /// Manually deploy / recompile schemas (call from Host App only).
    public func redeploy() throws {
        shutdown()
        try start()
    }

    public func shutdown() {
        if let api = api {
            if session != 0 {
                _ = api.pointee.destroy_session(session)
                session = 0
            }
            if started {
                api.pointee.finalize()
            }
        }
        started = false
    }

    /// Lightweight token splitter so `ShanghaiMapper`'s token-boundary safety works cleanly
    /// on plain string candidates returned by `librime`.
    private static func coarseSegment(text: String, comment: String) -> [DecodedToken] {
        // Keep exact candidate intact when short; ShanghaiMapper already expands merged
        // function words (我在, 他在, 我都, 去找, 在做, etc.) and protects formal compounds!
        return [DecodedToken(word: text, pinyin: comment, isShanghaiNative: false)]
    }
}
