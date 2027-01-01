import Foundation

public enum AppConstants {
    public static let schemaID = "shanghai_ime"
    public static let sqliteFileName = "shanghai_ime.sqlite"
    public static let prebuiltFolderName = "rime-prebuilt"
    public static let prebuiltVersion = "v11"

    /// Local writable container inside each target's sandbox (`Application Support/ShanghaiIME`).
    /// Works identically on:
    ///   - Free personal Apple ID physical iPhones (NO App Groups capability required!)
    ///   - Paid Apple Developer devices
    ///   - Xcode iOS Simulator
    public static var containerURL: URL {
        let base = FileManager.default.urls(for: .applicationSupportDirectory, in: .userDomainMask).first!
            .appendingPathComponent("ShanghaiIME", isDirectory: true)
        try? FileManager.default.createDirectory(at: base, withIntermediateDirectories: true)
        return base
    }

    public static var sharedDataDir: URL {
        containerURL.appendingPathComponent("RimeShared", isDirectory: true)
    }

    public static var userDataDir: URL {
        containerURL.appendingPathComponent("RimeUser", isDirectory: true)
    }

    public static var prebuiltDataDir: URL {
        userDataDir.appendingPathComponent("build", isDirectory: true)
    }

    public static var sqliteURL: URL {
        containerURL.appendingPathComponent(sqliteFileName)
    }

    public static var deployMarkerURL: URL {
        containerURL.appendingPathComponent(".prebuilt_\(prebuiltVersion)")
    }

    public static var sharedDefaults: UserDefaults {
        .standard
    }

    /// Copy precompiled Rime binary tables (`table.bin`, `prism.bin`, `reverse.bin`, YAML)
    /// and `shanghai_ime.sqlite` from the current target's bundle into writable storage.
    /// Zero dictionary compilation on device = instant cold start & Jetsam-safe!
    public static func installPrebuiltIfNeeded(force: Bool = false) throws {
        let fm = FileManager.default
        let tableBin = prebuiltDataDir.appendingPathComponent("\(schemaID).table.bin")
        let alreadyInstalled = fm.fileExists(atPath: deployMarkerURL.path)
            && fm.fileExists(atPath: sqliteURL.path)
            && fm.fileExists(atPath: tableBin.path)
        if !force && alreadyInstalled { return }

        guard let resourceURL = Bundle.main.resourceURL else {
            throw NSError(domain: "AppConstants", code: 1, userInfo: [NSLocalizedDescriptionKey: "找不到资源目录"])
        }

        // 1. Copy shanghai_ime.sqlite
        let sqliteSrc = resourceURL.appendingPathComponent(sqliteFileName)
        guard fm.fileExists(atPath: sqliteSrc.path) else {
            throw NSError(domain: "AppConstants", code: 2, userInfo: [NSLocalizedDescriptionKey: "缺少 shanghai_ime.sqlite"])
        }
        try fm.createDirectory(at: containerURL, withIntermediateDirectories: true)
        if fm.fileExists(atPath: sqliteURL.path) {
            try fm.removeItem(at: sqliteURL)
        }
        try fm.copyItem(at: sqliteSrc, to: sqliteURL)

        // 2. Copy prebuilt build/ directory -> RimeUser/build/ and RimeShared/
        let prebuiltSrc = resourceURL
            .appendingPathComponent(prebuiltFolderName, isDirectory: true)
            .appendingPathComponent("build", isDirectory: true)
        guard fm.fileExists(atPath: prebuiltSrc.path) else {
            throw NSError(domain: "AppConstants", code: 3, userInfo: [NSLocalizedDescriptionKey: "缺少预编译词库 rime-prebuilt/build"])
        }

        if fm.fileExists(atPath: sharedDataDir.path) { try fm.removeItem(at: sharedDataDir) }
        try fm.createDirectory(at: sharedDataDir, withIntermediateDirectories: true)

        try fm.createDirectory(at: userDataDir, withIntermediateDirectories: true)
        if fm.fileExists(atPath: prebuiltDataDir.path) { try fm.removeItem(at: prebuiltDataDir) }
        try fm.copyItem(at: prebuiltSrc, to: prebuiltDataDir)

        // Copy default.yaml & shanghai_ime.schema.yaml into RimeShared/ as well
        for name in ["default.yaml", "\(schemaID).schema.yaml"] {
            let src = prebuiltSrc.appendingPathComponent(name)
            let dst = sharedDataDir.appendingPathComponent(name)
            if fm.fileExists(atPath: src.path) {
                try? fm.copyItem(at: src, to: dst)
            }
        }

        try prebuiltVersion.write(to: deployMarkerURL, atomically: true, encoding: .utf8)
    }
}
