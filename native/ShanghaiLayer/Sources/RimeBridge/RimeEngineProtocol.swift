import Foundation
import ShanghaiLayer

/// Configuration paths for headless `librime` + `librime-octagram` inside the iOS/macOS app.
public struct RimeConfig: Equatable {
    /// Directory containing `shanghai_ime.schema.yaml`, `shanghai_ime.dict.yaml`,
    /// `shenhua.dict.yaml`, `shanghai_places.dict.yaml`, `shanghai_direct.dict.yaml`,
    /// `cn_dicts/{8105,base}.dict.yaml`, and `zh-hans-t-essay-bgw.gram`.
    public let sharedDataDir: URL
    /// Writable directory for compiled Prism/Table/UserDict files (e.g. App Group container).
    public let userDataDir: URL
    /// Rime schema ID to select on startup.
    public let schemaID: String

    public init(sharedDataDir: URL, userDataDir: URL, schemaID: String = "shanghai_ime") {
        self.sharedDataDir = sharedDataDir
        self.userDataDir = userDataDir
        self.schemaID = schemaID
    }
}

/// Abstract protocol between the native keyboard UI / `PostProcessor` and `librime.xcframework`.
///
/// In Xcode (once `librime.xcframework` is added via SPM or local framework):
/// implement `LibRimeEngine: RimeEngineProtocol` using Rime's C API (`rime_get_api()`):
///   - `RimeSetup` / `RimeInitialize` / `RimeStartMaintenance`
///   - `RimeCreateSession` / `RimeSelectSchema(session, "shanghai_ime")`
///   - `RimeProcessKey` / `RimeGetContext` -> convert `context.menu.candidates` into `[RimeCandidateInput]`
///   - Feed those into `PostProcessor.process(rimeCandidates:)` to get Ruby-annotated candidates!
public protocol RimeEngineProtocol: AnyObject {
    var preedit: String { get }
    func start() throws
    func processKey(ascii: Int32, modifiers: Int32) -> Bool
    func clearComposition()
    func fetchCandidates(maxCount: Int) -> [RimeCandidateInput]
    func commitComposition() -> String?
    func selectCandidate(at index: Int) -> String?
    func shutdown()
}
