import SwiftUI
import ShanghaiLayer

struct KeyboardRootView: View {
    @ObservedObject var vm: KeyboardViewModel
    let onNextKeyboard: () -> Void

    @Environment(\.colorScheme) private var colorScheme
    @State private var isCandidateDrawerOpen = false
    @State private var kbSize: CGSize = CGSize(width: 390, height: 288)
    @State private var activeAltSymbols: [String] = []
    @State private var activeAltPrimary: String = ""
    @State private var activeAltKeyRect: CGRect = .zero
    @State private var activeAltSelectedIndex: Int = 0
    @State private var activeAltHasDragged: Bool = false
    @State private var activeAltStaysOpenForTap: Bool = false
    @State private var activeSwipeSymbol: String? = nil
    @State private var activeSwipeKeyRect: CGRect = .zero

    private let row1 = ["q", "w", "e", "r", "t", "y", "u", "i", "o", "p"]
    private let row2 = ["a", "s", "d", "f", "g", "h", "j", "k", "l"]
    private let row3 = ["z", "x", "c", "v", "b", "n", "m"]

    /// Exact swipe-up mapping matching WeChat Input Method (微信输入法)
    private let swipeUpMap: [String: String] = [
        "q": "1", "w": "2", "e": "3", "r": "4", "t": "5",
        "y": "6", "u": "7", "i": "8", "o": "9", "p": "0",
        "a": "-", "s": "/", "d": "：", "f": "；", "g": "（",
        "h": "）", "j": "～", "k": "“", "l": "”",
        "z": "@", "x": "·", "c": "#", "v": "、", "b": "？",
        "n": "！", "m": "……",
    ]

    private let symRow1 = ["1", "2", "3", "4", "5", "6", "7", "8", "9", "0"]
    private let symRow2 = ["，", "。", "？", "！", "、", "：", "；", "“", "”", "～"]
    private let symRow3 = ["（", "）", "《", "》", "…", "—", "·"]

    private let moreRow1 = ["[", "]", "{", "}", "#", "%", "^", "*", "+", "="]
    private let moreRow2 = ["_", "\\", "|", "<", ">", "€", "£", "¥", "§", "•"]
    private let moreRow3 = ["@", "&", "/", "$", "「", "」", "°"]

    /// Extra symbols matching iOS native keyboard long-press alternates (accessible via long-press OR swipe up!)
    private let symbolAlternates: [String: [String]] = [
        "0": ["0", "°", "⁰", "〇"],
        "1": ["1", "①", "¹", "一"],
        "2": ["2", "②", "²", "二"],
        "3": ["3", "③", "³", "三"],
        "4": ["4", "④", "⁴"],
        "5": ["5", "⑤", "⁵"],
        "6": ["6", "⑥", "⁶"],
        "7": ["7", "⑦", "⁷"],
        "8": ["8", "⑧", "⁸"],
        "9": ["9", "⑨", "⁹"],
        "，": ["，", ",", "‚"],
        "。": ["。", ".", "·", "•"],
        "？": ["？", "?", "¿"],
        "！": ["！", "!", "¡"],
        "、": ["、", "\\", "/"],
        "：": ["：", ":"],
        "；": ["；", ";"],
        "“": ["“", "‘", "「", "『", "«", "‹", "\""],
        "”": ["”", "’", "」", "』", "»", "›", "'"],
        "～": ["～", "~", "`", "≈"],
        "（": ["（", "(", "【", "〔", "［", "｛", "〈"],
        "）": ["）", ")", "】", "〕", "］", "｝", "〉"],
        "《": ["《", "〈", "«", "‹", "<"],
        "》": ["》", "〉", "»", "›", ">"],
        "…": ["…", "……", "...", "⋯"],
        "—": ["—", "——", "–", "-", "―", "•"],
        "·": ["·", "•", "∙", "‧"],
        "-": ["-", "–", "—", "•", "－"],
        "/": ["/", "÷", "\\"],
        "%": ["%", "‰", "‱"],
        "*": ["*", "×", "★", "☆"],
        "+": ["+", "±"],
        "=": ["=", "≈", "≠", "≤", "≥", "≡"],
        "¥": ["¥", "$", "€", "£", "¢", "₩", "₹"],
        "$": ["$", "¥", "€", "£", "¢", "₩", "₹"],
        "€": ["€", "£", "¥", "$", "¢"],
        "£": ["£", "€", "¥", "$", "¢"],
        "&": ["&", "§", "©", "®", "™"],
        "§": ["§", "©", "®", "™", "¶"],
        "•": ["•", "·", "°", "※"],
        "「": ["「", "『", "【", "〔"],
        "」": ["」", "』", "】", "〕"],
        "°": ["°", "℃", "℉", "‰"],
        "<": ["<", "≤", "《", "〈"],
        ">": [">", "≥", "》", "〉"],
    ]

    private var isDark: Bool { colorScheme == .dark }
    private var systemBlueKey: Color { Color(UIColor.systemBlue) }
    private var accentText: Color {
        isDark ? Color(red: 0.36, green: 0.67, blue: 1.0) : systemBlueKey
    }

    /// Light silky grey key caps in Dark Mode (matching WeChat IME) and crisp white in Light Mode.
    private var keyFill: Color {
        isDark ? Color.white.opacity(0.36) : Color.white.opacity(0.94)
    }
    private var funcKeyFill: Color {
        isDark ? Color.white.opacity(0.18) : Color.black.opacity(0.08)
    }
    private var primaryCandFill: Color {
        isDark ? Color.white.opacity(0.18) : Color.black.opacity(0.08)
    }
    private func candidateFill(for kind: CandidateKind, isPrimary: Bool, inDrawer: Bool = false) -> Color {
        switch kind {
        case .shanghai:
            if isPrimary {
                return systemBlueKey.opacity(isDark ? 0.36 : 0.16)
            }
            return systemBlueKey.opacity(isDark ? 0.18 : 0.08)
        case .variant:
            if isPrimary {
                return Color.orange.opacity(isDark ? 0.22 : 0.12)
            }
            return Color.orange.opacity(isDark ? 0.12 : 0.07)
        case .mandarin:
            return isPrimary ? primaryCandFill : (inDrawer ? keyFill : Color.clear)
        }
    }
    private func candidateBorder(for kind: CandidateKind, isPrimary: Bool) -> Color {
        if kind == .shanghai {
            return accentText.opacity(isPrimary ? (isDark ? 0.60 : 0.42) : (isDark ? 0.28 : 0.18))
        }
        if kind == .variant {
            return Color.orange.opacity(isPrimary ? 0.35 : 0.20)
        }
        return Color.clear
    }
    private var keyShadow: Color {
        isDark ? Color.black.opacity(0.32) : Color.black.opacity(0.18)
    }

    private var modeLabel: String {
        switch vm.mode {
        case .shanghai: return "沪"
        case .mixed: return "双"
        case .mandarin: return "普"
        }
    }

    var body: some View {
        ZStack(alignment: .topLeading) {
            VStack(spacing: 6) {
                // Borderless floating candidate strip straight on iOS's native glass background
                candidateStrip
                    .frame(height: 62)
                    .padding(.top, 6)

                if isCandidateDrawerOpen && !vm.candidates.isEmpty {
                    candidateDrawer
                        .frame(height: 209)
                } else {
                    VStack(spacing: 7) {
                        if vm.keyboardPage == 0 {
                            pinyinRows
                                .opacity(vm.isCursorTrackpadActive ? 0.25 : 1.0)
                        } else if vm.keyboardPage == 1 {
                            symbolRows(row1: symRow1, row2: symRow2, row3: symRow3, switchLabel: "#+=", switchTarget: 2)
                                .opacity(vm.isCursorTrackpadActive ? 0.25 : 1.0)
                        } else {
                            symbolRows(row1: moreRow1, row2: moreRow2, row3: moreRow3, switchLabel: "123", switchTarget: 1)
                                .opacity(vm.isCursorTrackpadActive ? 0.25 : 1.0)
                        }
                        bottomRow
                    }
                    .animation(.easeInOut(duration: 0.14), value: vm.isCursorTrackpadActive)
                    .padding(.horizontal, 4)
                }
            }
            .padding(.bottom, 6)
            .background(Color.clear)

            // Transparent tap-outside catcher when a long-press symbol popup stays open for tapping
            if activeAltStaysOpenForTap && !activeAltSymbols.isEmpty {
                Color.primary.opacity(0.001)
                    .frame(maxWidth: .infinity, maxHeight: .infinity)
                    .contentShape(Rectangle())
                    .onTapGesture {
                        dismissAltPopup()
                    }
                    .zIndex(40)
            }

            // Native-sized frosted-glass long-press symbol popup (clamped strictly inside keyboard bounds!)
            if !activeAltSymbols.isEmpty {
                altSymbolPopupOverlay
                    .zIndex(50)
            }

            // Native-sized frosted-glass swipe-up preview popup (never clipped even on top row q-p!)
            if let sym = activeSwipeSymbol {
                swipePreviewOverlay(symbol: sym)
                    .zIndex(60)
                    .allowsHitTesting(false)
            }
        }
        .coordinateSpace(name: "keyboardRoot")
        .background(
            GeometryReader { geo in
                Color.clear
                    .onAppear { kbSize = geo.size }
                    .onChange(of: geo.size) { newSize in kbSize = newSize }
            }
        )
        .onChange(of: vm.candidates.isEmpty) { empty in
            if empty { isCandidateDrawerOpen = false }
        }
        .onChange(of: vm.keyboardPage) { _ in
            dismissAltPopup()
            activeSwipeSymbol = nil
        }
    }

    // MARK: - Native-sized Floating Popups (clamped inside keyboard bounds)

    private struct AltPopupLayout {
        let itemWidth: CGFloat
        let itemHeight: CGFloat
        let spacing: CGFloat
        let hPad: CGFloat
        let popupWidth: CGFloat
        let popupHeight: CGFloat
        let minX: CGFloat
        let minY: CGFloat
    }

    private func altPopupLayout(count: Int, keyRect: CGRect) -> AltPopupLayout {
        let totalW = max(kbSize.width, 320)
        let spacing: CGFloat = 2
        let hPad: CGFloat = 8
        let popupHeight: CGFloat = 66
        let itemHeight: CGFloat = 52
        let rawItemWidth: CGFloat = 46
        let maxAvailableForItems = totalW - 12 - hPad * 2 - spacing * CGFloat(max(count - 1, 0))
        let itemWidth = min(rawItemWidth, max(36, maxAvailableForItems / CGFloat(max(count, 1))))
        let popupWidth = itemWidth * CGFloat(count) + spacing * CGFloat(max(count - 1, 0)) + hPad * 2

        let rawCenterX = keyRect.midX
        let clampedCenterX = min(max(rawCenterX, popupWidth / 2 + 6), totalW - popupWidth / 2 - 6)
        let minX = clampedCenterX - popupWidth / 2
        let minY = max(2, keyRect.minY - popupHeight - 8)
        return AltPopupLayout(
            itemWidth: itemWidth,
            itemHeight: itemHeight,
            spacing: spacing,
            hPad: hPad,
            popupWidth: popupWidth,
            popupHeight: popupHeight,
            minX: minX,
            minY: minY
        )
    }

    /// Place the primary symbol closest to the pressed key's horizontal position (matching native iOS!),
    /// so keys near the right edge fan out leftward and keys near the left edge fan out rightward.
    private func orderedAlternates(raw: [String], primary: String, keyMidX: CGFloat) -> (items: [String], primaryIndex: Int) {
        guard raw.count > 1 else { return (raw, 0) }
        let totalW = max(kbSize.width, 320)
        let others = raw.filter { $0 != primary }
        // Right half of keyboard -> put primary toward right edge (just like 'y' in native screenshot)
        // Left half of keyboard -> put primary toward left edge so alternates expand rightward
        let ratio = min(max(keyMidX / totalW, 0), 1)
        let targetIndex: Int
        if ratio < 0.35 {
            targetIndex = 0
        } else if ratio > 0.65 {
            targetIndex = others.count
        } else {
            targetIndex = min(others.count, Int((ratio * CGFloat(others.count)).rounded()))
        }
        var result = others
        result.insert(primary, at: targetIndex)
        return (result, targetIndex)
    }

    private func altIndex(forLocationX x: CGFloat, layout: AltPopupLayout, count: Int) -> Int {
        guard count > 0 else { return 0 }
        let localX = x - layout.minX - layout.hPad
        let step = layout.itemWidth + layout.spacing
        let idx = Int(floor(localX / step))
        return min(max(idx, 0), count - 1)
    }

    private var altSymbolPopupOverlay: some View {
        let layout = altPopupLayout(count: activeAltSymbols.count, keyRect: activeAltKeyRect)
        let shape = RoundedRectangle(cornerRadius: 22, style: .continuous)
        return HStack(spacing: layout.spacing) {
            ForEach(Array(activeAltSymbols.enumerated()), id: \.offset) { idx, alt in
                let isSelected = idx == activeAltSelectedIndex
                Button {
                    vm.typeSymbol(alt)
                    dismissAltPopup()
                } label: {
                    Text(alt)
                        .font(.system(size: 24, weight: isSelected ? .medium : .regular))
                        .foregroundColor(isSelected ? .white : .primary)
                        .frame(width: layout.itemWidth, height: layout.itemHeight)
                        .background(
                            RoundedRectangle(cornerRadius: 13, style: .continuous)
                                .fill(isSelected ? (isDark ? Color.white.opacity(0.24) : systemBlueKey) : Color.clear)
                        )
                        .contentShape(Rectangle())
                }
                .buttonStyle(.plain)
            }
        }
        .padding(.horizontal, layout.hPad)
        .frame(width: layout.popupWidth, height: layout.popupHeight)
        .background(
            ZStack {
                shape.fill(.ultraThinMaterial)
                shape.fill(isDark ? Color(white: 0.22).opacity(0.62) : Color.white.opacity(0.72))
            }
        )
        .overlay(
            shape.stroke(Color.white.opacity(isDark ? 0.22 : 0.70), lineWidth: 0.8)
        )
        .shadow(color: Color.black.opacity(isDark ? 0.42 : 0.20), radius: 14, y: 6)
        .padding(.leading, layout.minX)
        .padding(.top, layout.minY)
    }

    private func swipePreviewOverlay(symbol: String) -> some View {
        let totalW = max(kbSize.width, 320)
        let popupHeight: CGFloat = 66
        let popupWidth: CGFloat = max(62, CGFloat(symbol.count) * 18 + 30)
        let clampedCenterX = min(max(activeSwipeKeyRect.midX, popupWidth / 2 + 6), totalW - popupWidth / 2 - 6)
        let minX = clampedCenterX - popupWidth / 2
        let minY = max(2, activeSwipeKeyRect.minY - popupHeight - 8)
        let shape = RoundedRectangle(cornerRadius: 22, style: .continuous)
        return Text(symbol)
            .font(.system(size: symbol.count > 1 ? 22 : 30, weight: .medium))
            .foregroundColor(.primary)
            .frame(width: popupWidth, height: popupHeight)
            .background(
                ZStack {
                    shape.fill(.ultraThinMaterial)
                    shape.fill(isDark ? Color(white: 0.22).opacity(0.68) : Color.white.opacity(0.80))
                }
            )
            .overlay(
                shape.stroke(Color.white.opacity(isDark ? 0.26 : 0.75), lineWidth: 0.8)
            )
            .shadow(color: Color.black.opacity(isDark ? 0.42 : 0.20), radius: 14, y: 6)
            .padding(.leading, minX)
            .padding(.top, minY)
    }

    private func dismissAltPopup() {
        activeAltSymbols = []
        activeAltPrimary = ""
        activeAltSelectedIndex = 0
        activeAltHasDragged = false
        activeAltStaysOpenForTap = false
    }

    // MARK: - Candidate strip (WeChat-style inline composing + crisp Ruby)

    @ViewBuilder
    private var candidateStrip: some View {
        if !vm.statusMessage.isEmpty {
            Text(vm.statusMessage)
                .font(.caption)
                .foregroundColor(.secondary)
                .frame(maxWidth: .infinity, maxHeight: .infinity)
        } else if !vm.candidates.isEmpty {
            let activeTip = vm.candidates.first?.tips.first
            ZStack(alignment: .bottomLeading) {
                HStack(spacing: 0) {
                    ScrollView(.horizontal, showsIndicators: false) {
                        HStack(spacing: 4) {
                            ForEach(Array(vm.candidates.enumerated()), id: \.element.id) { idx, cand in
                                Button {
                                    isCandidateDrawerOpen = false
                                    vm.selectStroke(.all)
                                    vm.selectCandidate(cand)
                                } label: {
                                    rubyCandidate(cand, isPrimary: idx == 0)
                                }
                                .buttonStyle(.plain)
                            }
                        }
                        .padding(.horizontal, 10)
                    }
                    .hideScrollEdgeEffects()

                    // Expand drawer button: sits above ScrollView (.zIndex) with full opaque-alpha hit-box
                    Button {
                        withAnimation(.easeInOut(duration: 0.16)) {
                            isCandidateDrawerOpen.toggle()
                            if isCandidateDrawerOpen {
                                vm.loadDrawerCandidates()
                            } else {
                                vm.selectStroke(.all)
                            }
                        }
                    } label: {
                        ZStack {
                            Color.primary.opacity(0.001)
                            RoundedRectangle(cornerRadius: 12, style: .continuous)
                                .fill(funcKeyFill)
                                .frame(width: 38, height: 42)
                            Image(systemName: isCandidateDrawerOpen ? "chevron.up" : "chevron.down")
                                .font(.system(size: 16, weight: .semibold))
                                .foregroundColor(.primary)
                        }
                        .frame(width: 52, height: 62)
                        .contentShape(Rectangle())
                    }
                    .buttonStyle(.plain)
                    .zIndex(10)
                    .padding(.trailing, 4)
                }

                // Non-interactive tip overlay: visually BELOW the pill, while taps pass straight through to the candidate!
                if let tip = activeTip {
                    Text(tip)
                        .font(.system(size: 9.5))
                        .foregroundColor(accentText.opacity(0.95))
                        .lineLimit(1)
                        .truncationMode(.tail)
                        .padding(.leading, 18)
                        .padding(.trailing, 60)
                        .padding(.bottom, 2)
                        .allowsHitTesting(false)
                }
            }
            .frame(height: 62)
        } else if !vm.preedit.isEmpty {
            HStack(spacing: 6) {
                Text("未匹配到候选")
                    .font(.caption)
                    .foregroundColor(.secondary)
                Spacer()
            }
            .padding(.horizontal, 14)
        } else if !vm.associations.isEmpty {
            ScrollView(.horizontal, showsIndicators: false) {
                HStack(spacing: 4) {
                    ForEach(vm.associations, id: \.text) { assoc in
                        Button { vm.selectAssociation(assoc) } label: {
                            VStack(spacing: 1) {
                                Text(assoc.yahwe)
                                    .font(.system(size: 9.5, weight: .medium, design: .rounded))
                                    .foregroundColor(.secondary)
                                    .lineLimit(1)
                                Text(assoc.text)
                                    .font(.system(size: 17, weight: .medium))
                                    .foregroundColor(.primary)
                            }
                            .padding(.horizontal, 10)
                            .padding(.vertical, 4)
                        }
                        .buttonStyle(.plain)
                    }
                }
                .padding(.horizontal, 8)
            }
            .hideScrollEdgeEffects()
        } else {
            HStack {
                Spacer()
                Text(modeLabel == "沪" ? "转换沪语" : (modeLabel == "双" ? "提示沪语" : "纯普通话"))
                    .font(.system(size: 11, weight: .semibold))
                    .foregroundColor(systemBlueKey)
                    .padding(.horizontal, 10)
                    .padding(.vertical, 4)
                    .background(systemBlueKey.opacity(isDark ? 0.22 : 0.14))
                    .clipShape(Capsule())
            }
            .padding(.horizontal, 14)
        }
    }

    private func rubyCandidate(_ cand: IMECandidate, isPrimary: Bool) -> some View {
        let accent: Color = cand.kind == .shanghai ? accentText : (cand.kind == .variant ? .orange : accentText)
        return VStack(spacing: 0) {
            // Fixed top position so candidates NEVER jump vertically when a Wu tip appears/disappears.
            HStack(alignment: .bottom, spacing: 1) {
                ForEach(Array(cand.yahwePairs.enumerated()), id: \.offset) { _, pair in
                    VStack(spacing: 0) {
                        Text(pair.py)
                            .font(.system(size: 10, weight: .medium, design: .rounded))
                            .foregroundColor(isPrimary || cand.kind == .shanghai ? accent : .secondary)
                            .lineLimit(1)
                            .fixedSize()
                        Text(pair.ch)
                            .font(.system(size: 19, weight: isPrimary ? .semibold : .regular))
                            .foregroundColor(isPrimary && cand.kind == .shanghai ? accentText : .primary)
                            .fixedSize()
                    }
                }
            }
            .padding(.horizontal, 12)
            .padding(.vertical, 4)
            .frame(minWidth: 48, minHeight: 43, maxHeight: 43)
            .background(
                RoundedRectangle(cornerRadius: 14, style: .continuous)
                    .fill(candidateFill(for: cand.kind, isPrimary: isPrimary))
            )
            .overlay(
                RoundedRectangle(cornerRadius: 14, style: .continuous)
                    .stroke(candidateBorder(for: cand.kind, isPrimary: isPrimary), lineWidth: 0.75)
            )

            // Fixed lower transparent hit spacer so tapping over the tip area ALWAYS selects this candidate!
            Color.primary.opacity(0.001)
                .frame(height: 16)
        }
        .padding(.top, 3)
        .frame(minHeight: 62, maxHeight: 62, alignment: .top)
        .contentShape(Rectangle())
    }

    // MARK: - Expanded drawer with LEFT vertical first-stroke rail (5 big toggleable buttons)

    private var candidateDrawer: some View {
        let items = vm.filteredDrawerCandidates
        let fiveStrokes = FirstStroke.allCases.filter { $0 != .all }
        return HStack(alignment: .top, spacing: 6) {
            VStack(spacing: 5) {
                ForEach(fiveStrokes) { stroke in
                    let active = vm.selectedStroke == stroke
                    Button {
                        vm.selectStroke(stroke)
                    } label: {
                        Text(stroke.label)
                            .font(.system(size: 18, weight: active ? .bold : .medium))
                            .foregroundColor(active ? .white : .primary)
                            .frame(width: 48)
                            .frame(maxHeight: .infinity)
                            .background(active ? systemBlueKey : funcKeyFill)
                            .cornerRadius(9)
                    }
                    .buttonStyle(.plain)
                    .accessibilityLabel(stroke.accessibilityName)
                }
            }
            .padding(.leading, 6)
            .padding(.vertical, 4)

            if items.isEmpty {
                VStack(spacing: 6) {
                    Text("没有首笔画为「\(vm.selectedStroke.label)」的候选")
                        .font(.caption)
                        .foregroundColor(.secondary)
                    Button("显示全部") { vm.selectStroke(.all) }
                        .font(.caption.bold())
                        .foregroundColor(accentText)
                }
                .frame(maxWidth: .infinity, maxHeight: .infinity)
            } else {
                ScrollView {
                    if #available(iOS 16.0, *) {
                        CandidateFlowLayout(horizontalSpacing: 6, verticalSpacing: 6) {
                            ForEach(Array(items.enumerated()), id: \.element.id) { idx, cand in
                                Button {
                                    isCandidateDrawerOpen = false
                                    vm.selectStroke(.all)
                                    vm.selectCandidate(cand)
                                } label: {
                                    drawerCandidateChip(cand, isPrimary: idx == 0)
                                }
                                .buttonStyle(.plain)
                            }
                        }
                        .padding(.trailing, 6)
                        .padding(.vertical, 4)
                    } else {
                        LazyVStack(alignment: .leading, spacing: 6) {
                            ForEach(Array(items.enumerated()), id: \.element.id) { idx, cand in
                                Button {
                                    isCandidateDrawerOpen = false
                                    vm.selectStroke(.all)
                                    vm.selectCandidate(cand)
                                } label: {
                                    drawerCandidateChip(cand, isPrimary: idx == 0)
                                        .frame(maxWidth: .infinity, alignment: .leading)
                                }
                                .buttonStyle(.plain)
                            }
                        }
                        .padding(.trailing, 6)
                        .padding(.vertical, 4)
                    }
                }
                .hideScrollEdgeEffects()
            }
        }
    }

    private func drawerCandidateChip(_ cand: IMECandidate, isPrimary: Bool) -> some View {
        let accent: Color = cand.kind == .shanghai ? accentText : (cand.kind == .variant ? .orange : accentText)
        return HStack(alignment: .bottom, spacing: 1) {
            ForEach(Array(cand.yahwePairs.enumerated()), id: \.offset) { _, pair in
                VStack(spacing: 0) {
                    Text(pair.py)
                        .font(.system(size: 9.5, weight: .medium, design: .rounded))
                        .foregroundColor(isPrimary || cand.kind == .shanghai ? accent : .secondary)
                        .lineLimit(1)
                    Text(pair.ch)
                        .font(.system(size: 18, weight: isPrimary ? .semibold : .regular))
                        .foregroundColor(isPrimary && cand.kind == .shanghai ? accentText : .primary)
                        .lineLimit(1)
                }
            }
        }
        .padding(.horizontal, 10)
        .padding(.vertical, 6)
        .background(
            RoundedRectangle(cornerRadius: 10, style: .continuous)
                .fill(candidateFill(for: cand.kind, isPrimary: isPrimary, inDrawer: true))
        )
        .overlay(
            RoundedRectangle(cornerRadius: 10, style: .continuous)
                .stroke(candidateBorder(for: cand.kind, isPrimary: isPrimary), lineWidth: 0.75)
        )
    }

    // MARK: - Key rows

    @ViewBuilder
    private var pinyinRows: some View {
        HStack(spacing: 5) {
            ForEach(row1, id: \.self) { k in keyButton(k) }
        }
        HStack(spacing: 5) {
            ForEach(row2, id: \.self) { k in keyButton(k) }
        }
        .padding(.horizontal, 16)
        HStack(spacing: 5) {
            Button {
                vm.isShifted.toggle()
            } label: {
                Image(systemName: vm.isShifted ? "shift.fill" : "shift")
                    .font(.system(size: 16, weight: .medium))
                    .foregroundColor(.primary)
                    .frame(maxWidth: 42, maxHeight: .infinity)
                    .background(funcKeyFill)
                    .cornerRadius(8)
                    .shadow(color: keyShadow, radius: 0.5, y: 1)
            }
            .buttonStyle(.plain)

            ForEach(row3, id: \.self) { k in keyButton(k) }

            RepeatingBackspaceKey(fill: funcKeyFill, shadow: keyShadow) {
                vm.tapBackspace()
            }
        }
        .frame(height: 47)
    }

    @ViewBuilder
    private func symbolRows(row1: [String], row2: [String], row3: [String], switchLabel: String, switchTarget: Int) -> some View {
        HStack(spacing: 4) {
            ForEach(row1, id: \.self) { s in symbolButton(s) }
        }
        HStack(spacing: 4) {
            ForEach(row2, id: \.self) { s in symbolButton(s) }
        }
        HStack(spacing: 5) {
            Button {
                dismissAltPopup()
                vm.switchPage(switchTarget)
            } label: {
                Text(switchLabel)
                    .font(.system(size: 13, weight: .semibold))
                    .foregroundColor(.primary)
                    .frame(maxWidth: 44, maxHeight: .infinity)
                    .background(funcKeyFill)
                    .cornerRadius(8)
                    .shadow(color: keyShadow, radius: 0.5, y: 1)
            }
            .buttonStyle(.plain)

            ForEach(row3, id: \.self) { s in symbolButton(s) }

            RepeatingBackspaceKey(fill: funcKeyFill, shadow: keyShadow) {
                vm.tapBackspace()
            }
        }
        .frame(height: 47)
    }

    private var bottomRow: some View {
        HStack(spacing: 5) {
            if vm.showGlobeKey {
                Button(action: onNextKeyboard) {
                    Image(systemName: "globe")
                        .foregroundColor(.primary)
                        .frame(width: 36, height: 47)
                        .background(funcKeyFill)
                        .cornerRadius(8)
                        .shadow(color: keyShadow, radius: 0.5, y: 1)
                }
                .buttonStyle(.plain)
            }

            Button {
                dismissAltPopup()
                vm.switchPage(vm.keyboardPage == 0 ? 1 : 0)
            } label: {
                Text(vm.keyboardPage == 0 ? "123" : "拼音")
                    .font(.system(size: 13, weight: .semibold))
                    .foregroundColor(.primary)
                    .frame(width: vm.showGlobeKey ? 40 : 48, height: 47)
                    .background(funcKeyFill)
                    .cornerRadius(8)
                    .shadow(color: keyShadow, radius: 0.5, y: 1)
            }
            .buttonStyle(.plain)

            Button { vm.typeSymbol("，") } label: {
                Text("，")
                    .font(.system(size: 18))
                    .foregroundColor(.primary)
                    .frame(width: vm.showGlobeKey ? 32 : 36, height: 47)
                    .background(funcKeyFill)
                    .cornerRadius(8)
                    .shadow(color: keyShadow, radius: 0.5, y: 1)
            }
            .buttonStyle(.plain)

            SpaceTrackpadKey(
                fill: keyFill,
                accent: systemBlueKey,
                shadow: keyShadow,
                canMoveCursor: vm.preedit.isEmpty && vm.candidates.isEmpty,
                isActive: vm.isCursorTrackpadActive,
                accessibilityHintLabel: vm.candidates.isEmpty ? "空格，长按左右拖动移动光标" : "上屏",
                onTap: { vm.tapSpace() },
                onTrackpadStateChange: { active in vm.setCursorTrackpadActive(active) },
                onMoveCursor: { delta in vm.moveCursor(byCharacterOffset: delta) }
            )

            Button { vm.typeSymbol("。") } label: {
                Text("。")
                    .font(.system(size: 18))
                    .foregroundColor(.primary)
                    .frame(width: vm.showGlobeKey ? 32 : 36, height: 47)
                    .background(funcKeyFill)
                    .cornerRadius(8)
                    .shadow(color: keyShadow, radius: 0.5, y: 1)
            }
            .buttonStyle(.plain)

            Button { vm.toggleMode() } label: {
                Text(modeLabel)
                    .font(.system(size: 14, weight: .bold))
                    .foregroundColor(.white)
                    .frame(width: vm.showGlobeKey ? 34 : 38, height: 47)
                    .background(systemBlueKey)
                    .cornerRadius(8)
                    .shadow(color: keyShadow, radius: 0.5, y: 1)
            }
            .buttonStyle(.plain)

            Button { vm.tapReturn() } label: {
                Text(vm.preedit.isEmpty ? "换行" : "确认")
                    .font(.system(size: 14, weight: .bold))
                    .foregroundColor(.white)
                    .frame(width: vm.showGlobeKey ? 50 : 58, height: 47)
                    .background(systemBlueKey)
                    .cornerRadius(8)
                    .shadow(color: keyShadow, radius: 0.5, y: 1)
            }
            .buttonStyle(.plain)
        }
    }

    private func keyButton(_ label: String) -> some View {
        SwipeKeyButton(
            label: vm.isShifted ? label.uppercased() : label,
            secondary: swipeUpMap[label],
            fill: keyFill,
            shadow: keyShadow,
            accent: systemBlueKey,
            onTap: { vm.typeLetter(label) },
            onSwipeUp: { sym in vm.typeSymbol(sym) },
            onSwipePreview: { sym, rect in
                activeSwipeSymbol = sym
                if let _ = sym {
                    activeSwipeKeyRect = rect
                }
            }
        )
    }

    private func symbolButton(_ symbol: String) -> some View {
        let alts = symbolAlternates[symbol] ?? []
        return SymbolKeyButton(
            symbol: symbol,
            hasAlternates: alts.count > 1,
            isSelected: activeAltPrimary == symbol && !activeAltSymbols.isEmpty,
            fill: keyFill,
            shadow: keyShadow,
            accent: systemBlueKey,
            onTap: {
                dismissAltPopup()
                vm.typeSymbol(symbol)
            },
            onLongPressStart: { keyRect in
                guard alts.count > 1 else { return }
                KeyboardSound.playModifierClick()
                let ordered = orderedAlternates(raw: alts, primary: symbol, keyMidX: keyRect.midX)
                activeAltKeyRect = keyRect
                activeAltPrimary = symbol
                activeAltSymbols = ordered.items
                activeAltSelectedIndex = ordered.primaryIndex
                activeAltHasDragged = false
                activeAltStaysOpenForTap = false
            },
            onLongPressDrag: { locX in
                guard !activeAltSymbols.isEmpty else { return }
                let layout = altPopupLayout(count: activeAltSymbols.count, keyRect: activeAltKeyRect)
                let newIdx = altIndex(forLocationX: locX, layout: layout, count: activeAltSymbols.count)
                if newIdx != activeAltSelectedIndex {
                    activeAltSelectedIndex = newIdx
                    activeAltHasDragged = true
                }
            },
            onLongPressEnd: { locX in
                guard !activeAltSymbols.isEmpty else { return }
                if activeAltHasDragged {
                    let layout = altPopupLayout(count: activeAltSymbols.count, keyRect: activeAltKeyRect)
                    let finalIdx = altIndex(forLocationX: locX, layout: layout, count: activeAltSymbols.count)
                    let chosen = activeAltSymbols[finalIdx]
                    vm.typeSymbol(chosen)
                    dismissAltPopup()
                } else {
                    // User lifted straight up after the popup appeared -> keep it open so they can tap directly!
                    activeAltStaysOpenForTap = true
                }
            }
        )
    }
}

/// Symbol key: tap inserts immediately; long-press opens a native-sized frosted-glass popup above the key
/// inside KeyboardRootView's overlay (clamped inside bounds). Supports BOTH slide-to-select AND lift-then-tap!
/// Zero-latency UIKit touch overlay that bypasses SwiftUI `DragGesture`'s touch-down delay
/// inside iOS keyboard extensions. Fires `onBegan` on the very first frame of `touchesBegan`.
struct InstantTouchSurface: UIViewRepresentable {
    let onBegan: (CGPoint) -> Void
    let onMoved: (CGPoint) -> Void
    let onEnded: (CGPoint) -> Void
    let onCancelled: () -> Void

    func makeUIView(context: Context) -> TouchPassthroughView {
        let view = TouchPassthroughView()
        view.backgroundColor = .clear
        view.isMultipleTouchEnabled = false
        view.onBegan = onBegan
        view.onMoved = onMoved
        view.onEnded = onEnded
        view.onCancelled = onCancelled
        return view
    }

    func updateUIView(_ uiView: TouchPassthroughView, context: Context) {
        uiView.onBegan = onBegan
        uiView.onMoved = onMoved
        uiView.onEnded = onEnded
        uiView.onCancelled = onCancelled
    }

    final class TouchPassthroughView: UIView {
        var onBegan: ((CGPoint) -> Void)?
        var onMoved: ((CGPoint) -> Void)?
        var onEnded: ((CGPoint) -> Void)?
        var onCancelled: (() -> Void)?

        override func touchesBegan(_ touches: Set<UITouch>, with event: UIEvent?) {
            guard let t = touches.first else { return }
            onBegan?(t.location(in: window))
        }

        override func touchesMoved(_ touches: Set<UITouch>, with event: UIEvent?) {
            guard let t = touches.first else { return }
            onMoved?(t.location(in: window))
        }

        override func touchesEnded(_ touches: Set<UITouch>, with event: UIEvent?) {
            guard let t = touches.first else { return }
            onEnded?(t.location(in: window))
        }

        override func touchesCancelled(_ touches: Set<UITouch>, with event: UIEvent?) {
            onCancelled?()
        }
    }
}

struct SymbolKeyButton: View {
    let symbol: String
    let hasAlternates: Bool
    let isSelected: Bool
    let fill: Color
    let shadow: Color
    let accent: Color
    let onTap: () -> Void
    let onLongPressStart: (CGRect) -> Void
    let onLongPressDrag: (CGFloat) -> Void
    let onLongPressEnd: (CGFloat) -> Void

    @State private var keyRect: CGRect = .zero
    @State private var isPressed = false
    @State private var isShowingAlt = false
    @State private var touchDownWinX: CGFloat = 0
    @State private var touchDownRootX: CGFloat = 0
    @State private var longPressTimer: DispatchWorkItem?

    private let holdDelay: TimeInterval = 0.22

    var body: some View {
        ZStack(alignment: .topTrailing) {
            Text(symbol)
                .font(.system(size: 18))
                .foregroundColor(isSelected ? .white : .primary)
                .frame(maxWidth: .infinity, minHeight: 47, maxHeight: 47)
                .background(
                    RoundedRectangle(cornerRadius: 8, style: .continuous)
                        .fill(isSelected ? accent : (isPressed ? fill.opacity(0.72) : fill))
                )
                .shadow(color: shadow, radius: 0.5, y: 1)

            if hasAlternates {
                Circle()
                    .fill(isSelected ? Color.white.opacity(0.8) : Color.primary.opacity(0.32))
                    .frame(width: 3.5, height: 3.5)
                    .padding(4)
                    .allowsHitTesting(false)
            }
        }
        .background(
            GeometryReader { geo in
                let frame = geo.frame(in: .named("keyboardRoot"))
                Color.clear
                    .onAppear { keyRect = frame }
                    .onChange(of: frame) { newFrame in keyRect = newFrame }
            }
        )
        .overlay(
            InstantTouchSurface(
                onBegan: { winPt in
                    isPressed = true
                    touchDownWinX = winPt.x
                    touchDownRootX = keyRect.midX
                    if hasAlternates {
                        let item = DispatchWorkItem {
                            guard isPressed, !isShowingAlt else { return }
                            isShowingAlt = true
                            onLongPressStart(keyRect)
                        }
                        longPressTimer = item
                        DispatchQueue.main.asyncAfter(deadline: .now() + holdDelay, execute: item)
                    }
                },
                onMoved: { winPt in
                    if isShowingAlt {
                        let rootX = touchDownRootX + (winPt.x - touchDownWinX)
                        onLongPressDrag(rootX)
                    }
                },
                onEnded: { winPt in
                    longPressTimer?.cancel()
                    longPressTimer = nil
                    let wasShowingAlt = isShowingAlt
                    let rootX = touchDownRootX + (winPt.x - touchDownWinX)
                    isPressed = false
                    isShowingAlt = false
                    if wasShowingAlt {
                        onLongPressEnd(rootX)
                    } else {
                        onTap()
                    }
                },
                onCancelled: {
                    longPressTimer?.cancel()
                    longPressTimer = nil
                    isPressed = false
                    isShowingAlt = false
                }
            )
        )
        .onDisappear {
            longPressTimer?.cancel()
            longPressTimer = nil
        }
        .accessibilityLabel(symbol)
        .accessibilityAddTraits(.isButton)
    }
}

/// Letter key with WeChat-style top micro-hint and upward swipe gesture to insert digits/punctuation.
/// The large native-sized frosted-glass preview bubble is rendered in KeyboardRootView's overlay so it never clips.
struct SwipeKeyButton: View {
    let label: String
    let secondary: String?
    let fill: Color
    let shadow: Color
    let accent: Color
    let onTap: () -> Void
    let onSwipeUp: (String) -> Void
    let onSwipePreview: (String?, CGRect) -> Void

    @State private var keyRect: CGRect = .zero
    @State private var isPressed = false
    @State private var isSwipingUp = false
    @State private var touchDownWinY: CGFloat = 0

    private let swipeThreshold: CGFloat = -22

    var body: some View {
        ZStack {
            RoundedRectangle(cornerRadius: 8, style: .continuous)
                .fill(isSwipingUp ? accent.opacity(0.28) : (isPressed ? fill.opacity(0.72) : fill))
                .shadow(color: shadow, radius: 0.5, y: 1)

            if let sec = secondary {
                Text(sec)
                    .font(.system(size: 9.5, weight: isSwipingUp ? .bold : .regular))
                    .foregroundColor(isSwipingUp ? accent : Color.primary.opacity(0.45))
                    .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .top)
                    .padding(.top, 2)
            }

            Text(label)
                .font(.system(size: 21, weight: .regular))
                .foregroundColor(isSwipingUp ? Color.primary.opacity(0.35) : .primary)
                .padding(.top, secondary == nil ? 0 : 7)
        }
        .frame(maxWidth: .infinity, minHeight: 47, maxHeight: 47)
        .background(
            GeometryReader { geo in
                let frame = geo.frame(in: .named("keyboardRoot"))
                Color.clear
                    .onAppear { keyRect = frame }
                    .onChange(of: frame) { newFrame in keyRect = newFrame }
            }
        )
        .overlay(
            InstantTouchSurface(
                onBegan: { winPt in
                    isPressed = true
                    touchDownWinY = winPt.y
                },
                onMoved: { winPt in
                    if let sec = secondary {
                        let nowSwiping = (winPt.y - touchDownWinY) <= swipeThreshold
                        if nowSwiping != isSwipingUp {
                            isSwipingUp = nowSwiping
                            onSwipePreview(nowSwiping ? sec : nil, keyRect)
                        }
                    }
                },
                onEnded: { winPt in
                    let triggeredSwipe = (secondary != nil) && ((winPt.y - touchDownWinY) <= swipeThreshold)
                    isPressed = false
                    isSwipingUp = false
                    onSwipePreview(nil, .zero)
                    if triggeredSwipe, let sec = secondary {
                        onSwipeUp(sec)
                    } else {
                        onTap()
                    }
                },
                onCancelled: {
                    isPressed = false
                    isSwipingUp = false
                    onSwipePreview(nil, .zero)
                }
            )
        )
        .accessibilityLabel(secondary.map { "\(label)，上滑输入 \($0)" } ?? label)
        .accessibilityAddTraits(.isButton)
    }
}

/// Spacebar that inserts a space / commits candidate on tap, and enters iOS-style
/// cursor trackpad mode on long press or horizontal slide (when not composing).
struct SpaceTrackpadKey: View {
    let fill: Color
    let accent: Color
    let shadow: Color
    let canMoveCursor: Bool
    let isActive: Bool
    let accessibilityHintLabel: String
    let onTap: () -> Void
    let onTrackpadStateChange: (Bool) -> Void
    let onMoveCursor: (Int) -> Void

    @State private var isPressed = false
    @State private var isTrackpad = false
    @State private var holdTimer: DispatchWorkItem?
    @State private var touchDownX: CGFloat = 0
    @State private var lastDragX: CGFloat = 0
    @State private var residualX: CGFloat = 0

    private let stepPoints: CGFloat = 7
    private let holdDelay: TimeInterval = 0.20
    private let slideActivateDistance: CGFloat = 12

    var body: some View {
        ZStack {
            RoundedRectangle(cornerRadius: 8, style: .continuous)
                .fill(isActive ? accent.opacity(0.28) : (isPressed ? fill.opacity(0.72) : fill))
                .shadow(color: shadow, radius: 0.5, y: 1)

            if isActive {
                HStack(spacing: 14) {
                    Image(systemName: "arrow.left")
                    Image(systemName: "arrow.right")
                }
                .font(.system(size: 12, weight: .semibold))
                .foregroundColor(accent)
                .transition(.opacity)
            }
        }
        .frame(maxWidth: .infinity, minHeight: 47, maxHeight: 47)
        .overlay(
            InstantTouchSurface(
                onBegan: { winPt in
                    isPressed = true
                    touchDownX = winPt.x
                    lastDragX = winPt.x
                    residualX = 0
                    if canMoveCursor {
                        let item = DispatchWorkItem {
                            guard isPressed, !isTrackpad else { return }
                            isTrackpad = true
                            residualX = 0
                            onTrackpadStateChange(true)
                        }
                        holdTimer = item
                        DispatchQueue.main.asyncAfter(deadline: .now() + holdDelay, execute: item)
                    }
                },
                onMoved: { winPt in
                    if !isTrackpad && canMoveCursor && abs(winPt.x - touchDownX) >= slideActivateDistance {
                        holdTimer?.cancel()
                        holdTimer = nil
                        isTrackpad = true
                        let initialDx = winPt.x - lastDragX
                        lastDragX = winPt.x
                        residualX = initialDx
                        onTrackpadStateChange(true)
                    } else if isTrackpad {
                        let dx = winPt.x - lastDragX
                        lastDragX = winPt.x
                        residualX += dx
                        let steps = Int(residualX / stepPoints)
                        if steps != 0 {
                            residualX -= CGFloat(steps) * stepPoints
                            onMoveCursor(steps)
                        }
                    }
                },
                onEnded: { _ in
                    holdTimer?.cancel()
                    holdTimer = nil
                    let wasTrackpad = isTrackpad
                    isPressed = false
                    isTrackpad = false
                    residualX = 0
                    if wasTrackpad {
                        onTrackpadStateChange(false)
                    } else {
                        onTap()
                    }
                },
                onCancelled: {
                    holdTimer?.cancel()
                    holdTimer = nil
                    let wasTrackpad = isTrackpad
                    isPressed = false
                    isTrackpad = false
                    residualX = 0
                    if wasTrackpad {
                        onTrackpadStateChange(false)
                    }
                }
            )
        )
        .onDisappear {
            holdTimer?.cancel()
            holdTimer = nil
            if isTrackpad {
                isTrackpad = false
                onTrackpadStateChange(false)
            }
        }
        .accessibilityLabel(accessibilityHintLabel)
        .accessibilityAddTraits(.isButton)
    }
}

/// Native-feeling backspace key: deletes immediately on touch-down (0ms UIKit), and continuously
/// repeats when held (with gentle acceleration after 10 characters).
struct RepeatingBackspaceKey: View {
    let fill: Color
    let shadow: Color
    let onDelete: () -> Void

    @State private var isPressed = false
    @State private var delayWorkItem: DispatchWorkItem?
    @State private var repeatTimer: Timer?
    @State private var repeatCount = 0

    var body: some View {
        ZStack {
            RoundedRectangle(cornerRadius: 8, style: .continuous)
                .fill(isPressed ? fill.opacity(0.65) : fill)
                .shadow(color: shadow, radius: 0.5, y: 1)
            Image(systemName: isPressed ? "delete.left.fill" : "delete.left")
                .font(.system(size: 16, weight: .medium))
                .foregroundColor(.primary)
        }
        .frame(maxWidth: 42, maxHeight: .infinity)
        .overlay(
            InstantTouchSurface(
                onBegan: { _ in
                    guard !isPressed else { return }
                    isPressed = true
                    repeatCount = 0
                    onDelete()
                    scheduleRepeat()
                },
                onMoved: { _ in },
                onEnded: { _ in stopRepeating() },
                onCancelled: { stopRepeating() }
            )
        )
        .onDisappear {
            stopRepeating()
        }
        .accessibilityLabel("退格")
        .accessibilityAddTraits(.isButton)
    }

    private func scheduleRepeat() {
        delayWorkItem?.cancel()
        let item = DispatchWorkItem {
            startTimer(interval: 0.08)
        }
        delayWorkItem = item
        DispatchQueue.main.asyncAfter(deadline: .now() + 0.35, execute: item)
    }

    private func startTimer(interval: TimeInterval) {
        repeatTimer?.invalidate()
        repeatTimer = Timer.scheduledTimer(withTimeInterval: interval, repeats: true) { _ in
            guard isPressed else {
                stopRepeating()
                return
            }
            onDelete()
            repeatCount += 1
            if repeatCount == 10 && interval > 0.05 {
                startTimer(interval: 0.045)
            }
        }
    }

    private func stopRepeating() {
        isPressed = false
        delayWorkItem?.cancel()
        delayWorkItem = nil
        repeatTimer?.invalidate()
        repeatTimer = nil
        repeatCount = 0
    }
}

extension View {
    /// Disable iOS 26/27 automatic Liquid Glass soft blur edge effect over ScrollViews
    /// so Wu Association furigana annotations stay razor sharp!
    @ViewBuilder
    func hideScrollEdgeEffects() -> some View {
        if #available(iOS 26.0, *) {
            self.scrollEdgeEffectHidden(true, for: .all)
        } else {
            self
        }
    }
}

/// Natural-width wrapping flow layout so long phrases (e.g. 下半天出去白相) and
/// short words (e.g. 下午茶) never overlap inside the expanded candidate drawer.
@available(iOS 16.0, *)
struct CandidateFlowLayout: Layout {
    var horizontalSpacing: CGFloat = 6
    var verticalSpacing: CGFloat = 6

    func sizeThatFits(proposal: ProposedViewSize, subviews: Subviews, cache: inout ()) -> CGSize {
        let maxWidth = proposal.width ?? .infinity
        var rowWidth: CGFloat = 0
        var rowHeight: CGFloat = 0
        var totalHeight: CGFloat = 0
        var maxRowWidth: CGFloat = 0

        for subview in subviews {
            let size = subview.sizeThatFits(.unspecified)
            if rowWidth > 0 && rowWidth + horizontalSpacing + size.width > maxWidth {
                totalHeight += rowHeight + verticalSpacing
                maxRowWidth = max(maxRowWidth, rowWidth)
                rowWidth = size.width
                rowHeight = size.height
            } else {
                rowWidth = rowWidth == 0 ? size.width : rowWidth + horizontalSpacing + size.width
                rowHeight = max(rowHeight, size.height)
            }
        }
        totalHeight += rowHeight
        maxRowWidth = max(maxRowWidth, rowWidth)
        return CGSize(width: proposal.width ?? maxRowWidth, height: totalHeight)
    }

    func placeSubviews(in bounds: CGRect, proposal: ProposedViewSize, subviews: Subviews, cache: inout ()) {
        var x = bounds.minX
        var y = bounds.minY
        var rowHeight: CGFloat = 0

        for subview in subviews {
            let size = subview.sizeThatFits(.unspecified)
            if x > bounds.minX && x + size.width > bounds.maxX {
                x = bounds.minX
                y += rowHeight + verticalSpacing
                rowHeight = 0
            }
            subview.place(
                at: CGPoint(x: x, y: y),
                anchor: .topLeading,
                proposal: ProposedViewSize(width: min(size.width, bounds.width), height: size.height)
            )
            x += size.width + horizontalSpacing
            rowHeight = max(rowHeight, size.height)
        }
    }
}
