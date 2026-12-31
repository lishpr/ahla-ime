import Foundation
import RimeBridge
import ShanghaiLayer

public enum DeployState: Equatable {
    case idle
    case deploying(String)
    case ready(stats: String)
    case failed(String)
}

/// Copies precompiled Rime binary tables + `shanghai_ime.sqlite` into local storage
/// and initializes `librime` + `Pinyin2Hanzi` 2-gram instantly (no on-device compile!).
@MainActor
public final class DeployManager: ObservableObject {
    @Published public var state: DeployState = .idle
    @Published public var activeEngine: LibRimeEngine?
    @Published public var postProcessor: PostProcessor?

    public func bootstrap(forceRedeploy: Bool = false) async {
        if case .deploying = state { return }
        state = .deploying("正在加载预编译沪语词库…")

        do {
            try await Task.detached(priority: .userInitiated) {
                try AppConstants.installPrebuiltIfNeeded(force: forceRedeploy)
            }.value

            let config = RimeConfig(
                sharedDataDir: AppConstants.sharedDataDir,
                userDataDir: AppConstants.userDataDir,
                schemaID: AppConstants.schemaID
            )

            let engine = try await Task.detached(priority: .userInitiated) { () -> LibRimeEngine in
                let eng = LibRimeEngine(config: config, runMaintenanceOnStart: false)
                try eng.start()
                return eng
            }.value

            let pp = try PostProcessor(databaseURL: AppConstants.sqliteURL, options: PostProcessorOptions(mode: .shanghai))
            let mapCount = pp.store.metaValue(for: "shanghai_map_count") ?? "?"
            let yahweWords = pp.store.metaValue(for: "yahwe_words_count") ?? "?"
            let bigramCount = pp.store.metaValue(for: "bigram_lm_count") ?? "0"

            self.activeEngine = engine
            self.postProcessor = pp
            self.state = .ready(stats: "映射 \(mapCount) 条 · 吴协词条 \(yahweWords) · 2-gram \(bigramCount)")
        } catch {
            self.state = .failed(error.localizedDescription)
        }
    }
}
