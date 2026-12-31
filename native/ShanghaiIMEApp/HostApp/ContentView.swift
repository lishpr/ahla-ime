import SwiftUI
import ShanghaiLayer

struct ContentView: View {
    @EnvironmentObject private var deployer: DeployManager
    @State private var selectedTab = 0

    var body: some View {
        TabView(selection: $selectedTab) {
            SandboxView()
                .tabItem { Label("试打", systemImage: "keyboard") }
                .tag(0)

            YahweGuideView()
                .tabItem { Label("吴协速查", systemImage: "book.closed") }
                .tag(1)

            SettingsView()
                .tabItem { Label("设置", systemImage: "gearshape") }
                .tag(2)
        }
        .tint(Color(red: 0.04, green: 0.45, blue: 0.36))
    }
}

/// Interactive Ruby sandbox inside the Host App so users can test full `librime` + `octagram`
/// + `ShanghaiLayer` right away (even before enabling the system keyboard).
struct SandboxView: View {
    @EnvironmentObject private var deployer: DeployManager
    @State private var buffer = ""
    @State private var committed = ""
    @State private var candidates: [IMECandidate] = []
    @State private var mode: IMEMode = .shanghai

    var body: some View {
        NavigationView {
            VStack(spacing: 12) {
                statusBanner

                VStack(alignment: .leading, spacing: 8) {
                    Text("已上屏文本")
                        .font(.caption.bold())
                        .foregroundColor(.secondary)
                    ScrollView {
                        Text(committed.isEmpty ? "点下方示例或输入拼音试试看（如：wozaikanqiu / xilegezao / shenhuashiguanjun）" : committed)
                            .frame(maxWidth: .infinity, alignment: .leading)
                            .foregroundColor(committed.isEmpty ? .secondary : .primary)
                            .font(.title3)
                    }
                    .frame(height: 110)
                }
                .padding()
                .background(Color(.secondarySystemBackground))
                .cornerRadius(14)

                Picker("模式", selection: $mode) {
                    Text("转换沪语").tag(IMEMode.shanghai)
                    Text("提示沪语").tag(IMEMode.mixed)
                    Text("纯普通话").tag(IMEMode.mandarin)
                }
                .pickerStyle(.segmented)
                .onChange(of: mode) { _ in recompute() }

                // Pinyin input box driving headless librime
                HStack {
                    TextField("输入拼音（支持简拼/混拼/in·en模糊音）", text: $buffer)
                        .textInputAutocapitalization(.never)
                        .autocorrectionDisabled()
                        .padding(10)
                        .background(Color(.tertiarySystemBackground))
                        .cornerRadius(10)
                        .onChange(of: buffer) { _ in recompute() }

                    if !buffer.isEmpty {
                        Button("清空") { buffer = "" }
                            .font(.subheadline)
                    }
                }

                // Quick test chips
                ScrollView(.horizontal, showsIndicators: false) {
                    HStack(spacing: 8) {
                        ForEach(["wozaikanqiu", "wozaixujiahui", "xilegezao", "shenhuashiguanjun", "huashidaerfuzhong", "womenyaolachatoufa"], id: \.self) { sample in
                            Button(sample) { buffer = sample }
                                .font(.caption.monospaced())
                                .padding(.horizontal, 10)
                                .padding(.vertical, 6)
                                .background(Color.accentColor.opacity(0.12))
                                .cornerRadius(8)
                        }
                    }
                }

                // Ruby candidate bar
                if !candidates.isEmpty {
                    ScrollView(.horizontal, showsIndicators: false) {
                        HStack(spacing: 8) {
                            ForEach(candidates, id: \.id) { cand in
                                Button {
                                    committed += cand.text
                                    buffer = ""
                                    candidates = []
                                    deployer.postProcessor?.recordCommit(text: cand.text)
                                } label: {
                                    RubyCandidateChip(candidate: cand)
                                }
                                .buttonStyle(.plain)
                            }
                        }
                        .padding(.vertical, 4)
                    }
                    .modifier(NoScrollEdgeEffectModifier())

                    if let firstTip = candidates.first?.tips.first {
                        Text("吴协小贴士 · \(firstTip)")
                            .font(.caption)
                            .foregroundColor(Color(red: 0.04, green: 0.45, blue: 0.36))
                            .frame(maxWidth: .infinity, alignment: .leading)
                            .padding(10)
                            .background(Color(red: 0.04, green: 0.45, blue: 0.36).opacity(0.08))
                            .cornerRadius(10)
                    }
                }

                Spacer()
            }
            .padding()
            .navigationTitle("沪语拼音输入法")
        }
    }

    @ViewBuilder
    private var statusBanner: some View {
        switch deployer.state {
        case .idle:
            EmptyView()
        case .deploying(let msg):
            HStack(spacing: 8) {
                ProgressView()
                Text(msg).font(.caption)
            }
            .frame(maxWidth: .infinity, alignment: .leading)
            .padding(10)
            .background(Color.orange.opacity(0.12))
            .cornerRadius(10)
        case .ready(let stats):
            HStack(spacing: 6) {
                Image(systemName: "checkmark.seal.fill").foregroundColor(.green)
                Text("librime + Pinyin2Hanzi 2-gram 已就绪 · \(stats)").font(.caption)
            }
            .frame(maxWidth: .infinity, alignment: .leading)
            .padding(10)
            .background(Color.green.opacity(0.1))
            .cornerRadius(10)
        case .failed(let err):
            HStack(spacing: 6) {
                Image(systemName: "exclamationmark.triangle.fill").foregroundColor(.red)
                Text("部署失败：\(err)").font(.caption)
            }
            .frame(maxWidth: .infinity, alignment: .leading)
            .padding(10)
            .background(Color.red.opacity(0.1))
            .cornerRadius(10)
        }
    }

    private func recompute() {
        guard let engine = deployer.activeEngine, let pp = deployer.postProcessor else { return }
        pp.options.mode = mode
        engine.clearComposition()

        let cleaned = buffer.lowercased().filter { $0.isASCII && ($0.isLetter || $0 == "'") }
        guard !cleaned.isEmpty else {
            candidates = []
            return
        }

        for scalar in cleaned.unicodeScalars {
            _ = engine.processKey(ascii: Int32(scalar.value), modifiers: 0)
        }

        let rimeCands = engine.fetchCandidates(maxCount: 12)
        candidates = pp.process(rimeCandidates: rimeCands)
    }
}

struct RubyCandidateChip: View {
    let candidate: IMECandidate

    var accent: Color {
        switch candidate.kind {
        case .shanghai: return Color(red: 0.04, green: 0.45, blue: 0.36)
        case .mandarin: return Color.blue.opacity(0.75)
        case .variant: return Color.orange
        }
    }

    var badgeText: String {
        switch candidate.kind {
        case .shanghai: return "沪"
        case .mandarin: return "普"
        case .variant: return "异"
        }
    }

    var body: some View {
        VStack(alignment: .leading, spacing: 3) {
            HStack(alignment: .bottom, spacing: 2) {
                ForEach(Array(candidate.yahwePairs.enumerated()), id: \.offset) { _, pair in
                    VStack(spacing: 1) {
                        Text(pair.py)
                            .font(.system(size: 10, weight: .medium, design: .rounded))
                            .foregroundColor(accent)
                        Text(pair.ch)
                            .font(.system(size: 20, weight: .medium))
                            .foregroundColor(.primary)
                    }
                }
                Text(badgeText)
                    .font(.system(size: 10, weight: .bold))
                    .foregroundColor(accent)
                    .padding(.horizontal, 4)
                    .padding(.vertical, 2)
                    .background(accent.opacity(0.14))
                    .cornerRadius(4)
                    .padding(.leading, 4)
            }
            if !candidate.gloss.isEmpty {
                Text(candidate.gloss)
                    .font(.system(size: 10))
                    .foregroundColor(.secondary)
                    .lineLimit(1)
            }
        }
        .padding(.horizontal, 12)
        .padding(.vertical, 8)
        .background(accent.opacity(0.06))
        .overlay(RoundedRectangle(cornerRadius: 12).stroke(accent.opacity(0.35), lineWidth: 1))
        .cornerRadius(12)
    }
}

struct NoScrollEdgeEffectModifier: ViewModifier {
    func body(content: Content) -> some View {
        if #available(iOS 26.0, *) {
            content.scrollEdgeEffectHidden(true, for: .all)
        } else {
            content
        }
    }
}

struct YahweGuideView: View {
    private let rows: [(String, String, String)] = [
        ("入声 -h / -aeh", "短促急停收声，不是发 h 音", "得 teh · 八 paeh · 勒 leh"),
        ("清音送气 ph/th/kh/tsh/ch", "不用汉语拼音 q / x", "差头 tsha deu · 去 chi"),
        ("浊辅音 b/d/g/z/v", "声带直接振动", "白相 bah shian · 饭 vae"),
        ("浊喉擦音 gh", "声带振动地轻叹气（普通话没有的音）", "下 gho · 红 ghon · 号 ghau · 豪𢶀 ghau sau"),
        ("舌面鼻音 ny / 软腭鼻音 ng", "自然衔接上海话鼻音声母", "人 nyin · 吴 ng · 我 ngu"),
        ("特色韵母 aon / oe / eu", "圆唇“昂”、类似德语 ö / 英语 er", "头 deu · 看 khoe · 虹口 ghon kheu"),
        ("“二”的口语读法", "数数/序数 nyi，量词/线路常读 lian", "第二 di nyi · 二号线 lian ghau sie"),
    ]

    var body: some View {
        NavigationView {
            List(rows, id: \.0) { row in
                VStack(alignment: .leading, spacing: 4) {
                    Text(row.0).font(.headline)
                    Text(row.1).font(.subheadline).foregroundColor(.secondary)
                    Text(row.2).font(.caption.monospaced()).foregroundColor(Color(red: 0.04, green: 0.45, blue: 0.36))
                }
                .padding(.vertical, 4)
            }
            .navigationTitle("吴语协会式速查")
        }
    }
}

struct SettingsView: View {
    @EnvironmentObject private var deployer: DeployManager

    var body: some View {
        NavigationView {
            Form {
                Section("启用系统键盘") {
                    Text("设置 → 通用 → 键盘 → 键盘 → 添加新键盘 → 选择「沪语拼音」。")
                        .font(.subheadline)
                    Text("本键盘完全离线运行，默认无需开启「允许完全访问」。")
                        .font(.caption)
                        .foregroundColor(.secondary)
                }

                Section("底层引擎") {
                    HStack {
                        Text("解码内核")
                        Spacer()
                        Text("librime 1.18 + Pinyin2Hanzi (MIT)").foregroundColor(.secondary)
                    }
                    HStack {
                        Text("模糊音")
                        Spacer()
                        Text("仅 in/ing · en/eng").foregroundColor(.secondary)
                    }
                    HStack {
                        Text("注音方案")
                        Spacer()
                        Text("吴语协会式 (无声调)").foregroundColor(.secondary)
                    }
                }

                Section("词库维护") {
                    Button("重新部署词库与语法模型") {
                        Task { await deployer.bootstrap(forceRedeploy: true) }
                    }
                }
            }
            .navigationTitle("设置")
        }
    }
}
