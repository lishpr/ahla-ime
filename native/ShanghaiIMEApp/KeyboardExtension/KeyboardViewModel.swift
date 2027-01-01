import Foundation
import UIKit
import AudioToolbox
import RimeBridge
import ShanghaiLayer

/// Lightweight native keyboard click sound helper.
/// Note: iOS silently mutes third-party keyboard sounds unless `RequestsOpenAccess = true`
/// and the user enables "允许完全访问" in Settings.
public enum KeyboardSound {
    public static func playKeyClick() {
        UIDevice.current.playInputClick()
        AudioServicesPlaySystemSound(1123)
    }
    public static func playDeleteClick() {
        AudioServicesPlaySystemSound(1155)
    }
    public static func playModifierClick() {
        AudioServicesPlaySystemSound(1156)
    }
}

@MainActor
public final class KeyboardViewModel: ObservableObject {
    @Published public var preedit: String = ""
    @Published public var candidates: [IMECandidate] = []
    @Published public var drawerCandidates: [IMECandidate] = []
    @Published public var selectedStroke: FirstStroke = .all
    @Published public var associations: [AssociationCandidate] = []
    @Published public var mode: IMEMode = .shanghai
    @Published public var isReady: Bool = false
    @Published public var statusMessage: String = "正在加载…"
    @Published public var isShifted: Bool = false
    @Published public var keyboardPage: Int = 0 // 0 = 拼音, 1 = 数字与常用标点, 2 = 更多符号
    @Published public var showGlobeKey: Bool = false // Automatically matches UIInputViewController.needsInputModeSwitchKey
    @Published public var isCursorTrackpadActive: Bool = false

    private var engine: LibRimeEngine?
    private var postProcessor: PostProcessor?
    private var rawBuffer: String = ""
    private weak var proxy: UITextDocumentProxy?

    public init() {
        if let saved = AppConstants.sharedDefaults.string(forKey: "ime_mode"),
           let m = IMEMode(rawValue: saved) {
            self.mode = m
        }
    }

    public func attach(proxy: UITextDocumentProxy) {
        self.proxy = proxy
        loadIfNeeded()
    }

    public func loadIfNeeded() {
        guard !isReady else { return }
        do {
            // Standalone offline install: works on FREE personal Apple ID without App Groups!
            try AppConstants.installPrebuiltIfNeeded()

            let pp = try PostProcessor(databaseURL: AppConstants.sqliteURL, options: PostProcessorOptions(mode: mode))
            let config = RimeConfig(
                sharedDataDir: AppConstants.sharedDataDir,
                userDataDir: AppConstants.userDataDir,
                schemaID: AppConstants.schemaID
            )
            let eng = LibRimeEngine(config: config, runMaintenanceOnStart: false)
            try eng.start()

            self.postProcessor = pp
            self.engine = eng
            self.isReady = true
            self.statusMessage = ""
        } catch {
            self.statusMessage = "启动失败：\(error.localizedDescription)"
        }
    }

    public var filteredDrawerCandidates: [IMECandidate] {
        let source = drawerCandidates.isEmpty ? candidates : drawerCandidates
        guard selectedStroke != .all, let pp = postProcessor else { return source }
        return source.filter { pp.store.matchesFirstStroke($0.text, stroke: selectedStroke) }
    }

    public func loadDrawerCandidates() {
        guard let engine = engine, let pp = postProcessor, !rawBuffer.isEmpty else {
            drawerCandidates = candidates
            return
        }
        let savedMax = pp.options.maxCandidates
        pp.options.maxCandidates = 80
        let rawCands = engine.fetchCandidates(maxCount: 80)
        drawerCandidates = pp.process(rimeCandidates: rawCands)
        pp.options.maxCandidates = savedMax
    }

    public func selectStroke(_ stroke: FirstStroke) {
        // Tap active stroke again to toggle back to showing all candidates.
        selectedStroke = (selectedStroke == stroke) ? .all : stroke
        if drawerCandidates.isEmpty {
            loadDrawerCandidates()
        }
    }

    public func toggleMode() {
        KeyboardSound.playModifierClick()
        switch mode {
        case .shanghai: mode = .mixed
        case .mixed: mode = .mandarin
        case .mandarin: mode = .shanghai
        }
        AppConstants.sharedDefaults.set(mode.rawValue, forKey: "ime_mode")
        postProcessor?.options.mode = mode
        refresh()
    }

    public func typeLetter(_ letter: String) {
        KeyboardSound.playKeyClick()
        let lower = letter.lowercased()
        if !isReady {
            proxy?.insertText(isShifted ? lower.uppercased() : lower)
            isShifted = false
            return
        }
        guard let engine = engine else { return }
        rawBuffer.append(lower)
        associations = []
        if let scalar = lower.unicodeScalars.first {
            _ = engine.processKey(ascii: Int32(scalar.value), modifiers: 0)
        }
        refresh()
    }

    public func typeSymbol(_ symbol: String) {
        KeyboardSound.playKeyClick()
        if let first = candidates.first {
            commitTextReplacingMarked(first.text)
            postProcessor?.recordCommit(text: first.text)
            clearBuffer(unmark: false)
        } else if !rawBuffer.isEmpty {
            commitTextReplacingMarked(rawBuffer)
            clearBuffer(unmark: false)
        }
        proxy?.insertText(symbol)
        associations = []
    }

    public func switchPage(_ page: Int) {
        KeyboardSound.playModifierClick()
        keyboardPage = page
    }

    public func tapBackspace() {
        KeyboardSound.playDeleteClick()
        if !rawBuffer.isEmpty, let engine = engine {
            rawBuffer.removeLast()
            _ = engine.processKey(ascii: 0xff08, modifiers: 0) // XK_BackSpace
            refresh()
        } else {
            proxy?.deleteBackward()
        }
    }

    public func tapSpace() {
        KeyboardSound.playKeyClick()
        if let first = candidates.first {
            selectCandidate(first)
        } else if !rawBuffer.isEmpty {
            commitTextReplacingMarked(rawBuffer)
            clearBuffer(unmark: false)
        } else {
            proxy?.insertText(" ")
        }
    }

    public func setCursorTrackpadActive(_ active: Bool) {
        if active && !isCursorTrackpadActive {
            UIImpactFeedbackGenerator(style: .light).impactOccurred()
        }
        isCursorTrackpadActive = active
    }

    /// Move the host text field cursor left/right (trackpad mode on long-press spacebar).
    /// Only runs when composing buffer is empty so active marked text is never disturbed.
    public func moveCursor(byCharacterOffset delta: Int) {
        guard delta != 0, rawBuffer.isEmpty else { return }
        proxy?.adjustTextPosition(byCharacterOffset: delta)
        associations = []
    }

    public func tapReturn() {
        KeyboardSound.playModifierClick()
        if !rawBuffer.isEmpty {
            commitTextReplacingMarked(rawBuffer)
            clearBuffer(unmark: false)
        } else {
            proxy?.insertText("\n")
        }
    }

    public func selectCandidate(_ cand: IMECandidate) {
        KeyboardSound.playKeyClick()
        postProcessor?.recordCommit(text: cand.text)
        if let engine = engine, cand.rimeIndex >= 0 {
            let result = engine.selectCandidateKeepingRemainder(at: cand.rimeIndex)
            if let rem = result.remainingRaw, !rem.isEmpty {
                // Prefix selection: commit chosen text (preserving Shanghainese rewrite)
                // and silently replay only the unselected tail pinyin so backspace stays in sync.
                commitTextReplacingMarked(cand.text)
                replayRawBuffer(rem)
                return
            }
        } else if cand.consumedRawLen > 0 && cand.consumedRawLen < rawBuffer.count {
            let remaining = String(rawBuffer.dropFirst(cand.consumedRawLen))
            commitTextReplacingMarked(cand.text)
            replayRawBuffer(remaining)
            return
        }
        commitTextReplacingMarked(cand.text)
        clearBuffer(unmark: false)
        associations = postProcessor?.getAssociations(for: cand.text) ?? []
    }

    private func replayRawBuffer(_ remaining: String) {
        clearBuffer(unmark: false)
        guard let engine = engine else { return }
        associations = []
        for ch in remaining.lowercased() {
            if let scalar = ch.unicodeScalars.first {
                rawBuffer.append(ch)
                _ = engine.processKey(ascii: Int32(scalar.value), modifiers: 0)
            }
        }
        refresh()
    }

    public func selectAssociation(_ assoc: AssociationCandidate) {
        KeyboardSound.playKeyClick()
        proxy?.insertText(assoc.text)
        postProcessor?.recordCommit(text: assoc.text)
        associations = postProcessor?.getAssociations(for: assoc.text) ?? []
    }

    private func commitTextReplacingMarked(_ text: String) {
        // UITextDocumentProxy.insertText automatically replaces active marked text.
        proxy?.insertText(text)
    }

    private func updateMarkedText(_ text: String) {
        guard let proxy = proxy else { return }
        if text.isEmpty {
            proxy.setMarkedText("", selectedRange: NSRange(location: 0, length: 0))
            proxy.unmarkText()
        } else {
            proxy.setMarkedText(text, selectedRange: NSRange(location: text.utf16.count, length: 0))
        }
    }

    private func clearBuffer(unmark: Bool = true) {
        rawBuffer = ""
        preedit = ""
        candidates = []
        drawerCandidates = []
        selectedStroke = .all
        engine?.clearComposition()
        if unmark {
            updateMarkedText("")
        }
    }

    private func refresh() {
        guard let engine = engine, let pp = postProcessor else {
            preedit = ""
            candidates = []
            drawerCandidates = []
            return
        }
        let rimePreedit = engine.preedit
        let display = rimePreedit.isEmpty ? rawBuffer : rimePreedit
        preedit = display
        selectedStroke = .all
        drawerCandidates = []
        if rawBuffer.isEmpty {
            candidates = []
            updateMarkedText("")
            return
        }
        // Put composing pinyin directly inside the host app's text field (just like WeChat IME)!
        updateMarkedText(display)
        let rawCands = engine.fetchCandidates(maxCount: 12)
        candidates = pp.process(rimeCandidates: rawCands)
    }
}
