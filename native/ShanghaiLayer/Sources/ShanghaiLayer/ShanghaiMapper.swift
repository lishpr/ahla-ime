import Foundation

/// Output of `ShanghaiMapper.mapTokens`.
public struct MappedSentence: Equatable {
    public let mandarinText: String
    public let shanghaiText: String
    public let yahweText: String
    public let wugniuText: String
    public let wugniuPlainText: String
    public let simpleText: String
    public let changedCount: Int
    public let trace: [MappingTraceItem]
}

/// Mandarin -> Shanghainese mapping layer with token-boundary context protection,
/// smart locative/progressive `在` handling (`勒` vs `勒海`), clock-time `一点` guard,
/// and whole-sentence Wu Association (`yahwe_zaonhe`) Ruby annotation.
public final class ShanghaiMapper {
    public let store: SQLiteStore
    private var customByMandarin: [String: [ShanghaiMapEntry]] = [:]

    // Single-character mappings that are unsafe to apply inside multi-char Mandarin words.
    private static let wordOnlySources: Set<String> = [
        "的", "说", "在", "不", "没", "给", "把", "被", "和", "跟", "都", "吗",
        "喝", "洗", "穿", "找", "放", "快", "太", "挺", "别", "睡", "玩",
        "擦", "摔", "喊", "凉", "贵", "晚", "脸", "钱", "这", "那",
    ]

    private static let protectWords: Set<String> = [
        "就是说", "也就是说", "换句话说", "总的来说", "一般说", "严格说",
        "未知的", "物质的", "位置的", "爆炸的", "存在的", "可能的", "重要的", "主要的",
        "简单的", "复杂的", "正常的", "特别的", "专门的", "具体的", "基本的", "普通的",
        "十一点", "十二点", "一点钟", "一点半", "一点多", "一点前", "一点后", "一点整",
        "上海", "北京", "中国", "不狂不放不申花", "申花是冠军", "上海申花",
    ]

    private static let splitHeads: Set<String> = ["我", "你", "他", "她", "它", "都", "也", "还", "就", "才", "又"]
    private static let splitHeads2: Set<String> = ["我们", "你们", "他们", "她们", "它们", "大家"]
    private static let splitTails: Set<String> = ["在", "都", "说", "没", "不", "和", "跟", "给", "把", "被"]
    private static let pronouns1: Set<String> = ["我", "你", "他", "她", "它"]
    private static let pronouns2: Set<String> = ["我们", "你们", "他们", "她们", "它们"]
    private static let pronounFuncHeads: Set<String> = ["和", "跟", "给", "把", "被"]
    private static let zaiVerbCompounds: Set<String> = [
        "在做", "在干", "在看", "在等", "在吃", "在玩", "在想", "在说", "在讲", "在问",
        "在写", "在听", "在睡", "在忙", "在找", "在用", "在笑", "在哭", "在喊", "在买",
        "在卖", "在学",
    ]
    private static let verbHeads: Set<String> = ["去", "来", "想", "要", "先", "再", "快", "我", "你", "他", "她", "别"]
    private static let verbTails: Set<String> = ["找", "喝", "睡", "洗", "玩", "说", "讲", "穿"]
    private static let zhaoKeepCompounds: Set<String> = ["找到", "找寻", "找回", "找齐", "找零", "找钱", "找茬", "找碴"]
    private static let duKeepCompounds: Set<String> = ["都市", "都会区", "都江堰"]
    private static let shuoProtectPrevs: Set<String> = ["假如", "如果", "就是", "也就", "换句话", "总的来", "严格"]
    private static let clockPrevChars: Set<Character> = ["十", "零", "一", "二", "两", "三", "四", "五", "六", "七", "八", "九", "是"]
    private static let clockNextStarts: Set<Character> = ["钟", "多", "半", "前", "后", "整"]

    private static let placeSuffixRegex = try! NSRegularExpression(
        pattern: "(区|路|街|桥|园|场|站|店|汇|城|寺|塔|湖|江|河|楼|馆|院|学|中|校|港|里|滩|村|镇|弄)$",
        options: []
    )
    private static let toneDigitsRegex = try! NSRegularExpression(pattern: "[1-8]", options: [])
    private static let multiSpaceRegex = try! NSRegularExpression(pattern: "\\s+", options: [])

    public init(store: SQLiteStore) {
        self.store = store
    }

    // MARK: - Custom user overrides

    public func setCustomEntries(_ entries: [ShanghaiMapEntry]) {
        customByMandarin.removeAll(keepingCapacity: true)
        for e in entries {
            var list = customByMandarin[e.mandarin] ?? []
            list.append(e)
            list.sort { $0.weight > $1.weight }
            customByMandarin[e.mandarin] = list
        }
    }

    public func lookup(_ mandarinWord: String) -> [ShanghaiMapEntry] {
        let custom = customByMandarin[mandarinWord] ?? []
        let base = store.lookupMappings(for: mandarinWord)
        let merged = custom + base
        return merged.map { item in
            if !item.yahwe.isEmpty { return item }
            return ShanghaiMapEntry(
                mandarin: item.mandarin,
                word: item.word,
                yahwe: annotateYahwe(item.word),
                wugniu: item.wugniu,
                simple: item.simple,
                gloss: item.gloss,
                variants: item.variants,
                weight: item.weight,
                category: item.category
            )
        }
    }

    private func rawLookup(_ mandarinWord: String) -> [ShanghaiMapEntry] {
        if let custom = customByMandarin[mandarinWord], !custom.isEmpty {
            return custom + store.lookupMappings(for: mandarinWord)
        }
        return store.lookupMappings(for: mandarinWord)
    }

    private var effectiveMaxKeyLen: Int {
        let customMax = customByMandarin.keys.map { $0.count }.max() ?? 1
        return max(store.maxMapKeyLen, customMax)
    }

    // MARK: - Token expansion & place heuristics

    public func isPlaceLikeToken(_ tokWord: String) -> Bool {
        if tokWord.isEmpty { return false }
        if store.isShanghaiPlace(tokWord) { return true }
        if tokWord.count >= 2 {
            let ns = tokWord as NSString
            return Self.placeSuffixRegex.firstMatch(in: tokWord, options: [], range: NSRange(location: 0, length: ns.length)) != nil
        }
        return false
    }

    public func expandMergedFunctionWords(_ tokens: [DecodedToken]) -> [DecodedToken] {
        var out: [DecodedToken] = []
        out.reserveCapacity(tokens.count)

        for tok in tokens {
            let w = tok.word
            let chars = Array(w)
            let isNative = tok.isShanghaiNative || store.isShanghaiNative(w)
            if isNative {
                out.append(DecodedToken(word: w, pinyin: tok.pinyin, isShanghaiNative: tok.isShanghaiNative))
                continue
            }

            if chars.count == 2 {
                let c0 = String(chars[0])
                let c1 = String(chars[1])
                if Self.splitHeads.contains(c0) && Self.splitTails.contains(c1) {
                    out.append(DecodedToken(word: c0, pinyin: tok.pinyin))
                    out.append(DecodedToken(word: c1, pinyin: tok.pinyin))
                } else if Self.pronounFuncHeads.contains(c0) && Self.pronouns1.contains(c1) {
                    // Split merged prep/conj + pronoun pairs like 和你, 和他, 跟她, 给你, 把我, 被他
                    out.append(DecodedToken(word: c0, pinyin: tok.pinyin))
                    out.append(DecodedToken(word: c1, pinyin: tok.pinyin))
                } else if Self.zaiVerbCompounds.contains(w) {
                    out.append(DecodedToken(word: "在", pinyin: tok.pinyin))
                    out.append(DecodedToken(word: c1, pinyin: tok.pinyin))
                } else if Self.verbHeads.contains(c0) && Self.verbTails.contains(c1) {
                    out.append(DecodedToken(word: c0, pinyin: tok.pinyin))
                    out.append(DecodedToken(word: c1, pinyin: tok.pinyin))
                } else if c0 == "找" && !Self.zhaoKeepCompounds.contains(w) {
                    out.append(DecodedToken(word: "找", pinyin: tok.pinyin))
                    out.append(DecodedToken(word: c1, pinyin: tok.pinyin))
                } else {
                    out.append(tok)
                }
            } else if chars.count == 3 && Self.splitHeads2.contains(String(chars[0..<2])) && Self.splitTails.contains(String(chars[2])) {
                out.append(DecodedToken(word: String(chars[0..<2]), pinyin: tok.pinyin))
                out.append(DecodedToken(word: String(chars[2]), pinyin: tok.pinyin))
            } else if chars.count == 3 && Self.pronouns1.contains(String(chars[0])) && Self.pronounFuncHeads.contains(String(chars[1])) && Self.pronouns1.contains(String(chars[2])) {
                // Split 3-char pronoun + conj/prep + pronoun tokens like 我和你, 我和他, 你和我 -> 我搭侬, 我搭伊, 侬搭我
                out.append(DecodedToken(word: String(chars[0]), pinyin: tok.pinyin))
                out.append(DecodedToken(word: String(chars[1]), pinyin: tok.pinyin))
                out.append(DecodedToken(word: String(chars[2]), pinyin: tok.pinyin))
            } else if chars.count == 3 && Self.pronounFuncHeads.contains(String(chars[0])) && Self.pronouns2.contains(String(chars[1...])) {
                // Split 和你们, 跟他们, 给我们 -> 搭倷 / 搭伊拉 / 拨阿拉
                out.append(DecodedToken(word: String(chars[0]), pinyin: tok.pinyin))
                out.append(DecodedToken(word: String(chars[1...]), pinyin: tok.pinyin))
            } else if chars.count >= 3 && String(chars[0]) == "在" && isPlaceLikeToken(String(chars[1...])) {
                out.append(DecodedToken(word: "在", pinyin: tok.pinyin))
                out.append(DecodedToken(word: String(chars[1...]), pinyin: tok.pinyin))
            } else if chars.count >= 3 && String(chars[0]) == "都" && !Self.duKeepCompounds.contains(w) {
                out.append(DecodedToken(word: "都", pinyin: tok.pinyin))
                out.append(DecodedToken(word: String(chars[1...]), pinyin: tok.pinyin))
            } else {
                out.append(tok)
            }
        }
        return out
    }

    // MARK: - Pronunciation annotation (yahwe_zaonhe default)

    /// Annotate any Chinese text with authentic toneless Wu Association (yahwe) readings.
    /// Uses Swift `Character` (extended grapheme clusters) so CJK Ext-B chars like `𢶀` never corrupt.
    public func annotateYahwe(_ text: String) -> String {
        guard !text.isEmpty else { return "" }
        if let exact = store.yahweWord(text) { return exact }

        let chars = Array(text)
        var out: [String] = []
        out.reserveCapacity(chars.count)

        var i = 0
        while i < chars.count {
            var matched: String?
            var matchedLen = 0
            let maxLen = min(store.maxYahweWordLen, chars.count - i)
            if maxLen >= 2 {
                for len in stride(from: maxLen, through: 2, by: -1) {
                    let sub = String(chars[i..<(i + len)])
                    if let py = store.yahweWord(sub) {
                        matched = py
                        matchedLen = len
                        break
                    }
                }
            }
            if let py = matched {
                out.append(py)
                i += matchedLen
            } else {
                let ch = String(chars[i])
                out.append(store.yahweChar(ch) ?? ch)
                i += 1
            }
        }
        return normalizeSpaces(out.joined(separator: " "))
    }

    /// 1-to-1 aligned `(character, yahwe syllable)` pairs for SwiftUI/UIKit Ruby rendering.
    public func annotateYahwePairs(_ text: String) -> [YahwePair] {
        guard !text.isEmpty else { return [] }
        let chars = Array(text)

        if let fullPy = store.yahweWord(text) {
            let syls = fullPy.split(separator: " ").map(String.init)
            if syls.count == chars.count {
                return zip(chars, syls).map { YahwePair(ch: String($0), py: $1) }
            }
        }

        var pairs: [YahwePair] = []
        pairs.reserveCapacity(chars.count)

        var i = 0
        while i < chars.count {
            var matchedPairs: [YahwePair]?
            let maxLen = min(store.maxYahweWordLen, chars.count - i)
            if maxLen >= 2 {
                for len in stride(from: maxLen, through: 2, by: -1) {
                    let slice = chars[i..<(i + len)]
                    let sub = String(slice)
                    if let py = store.yahweWord(sub) {
                        let syls = py.split(separator: " ").map(String.init)
                        if syls.count == len {
                            matchedPairs = zip(slice, syls).map { YahwePair(ch: String($0), py: $1) }
                            i += len
                            break
                        }
                    }
                }
            }
            if let mp = matchedPairs {
                pairs.append(contentsOf: mp)
            } else {
                let ch = String(chars[i])
                pairs.append(YahwePair(ch: ch, py: store.yahweChar(ch) ?? ""))
                i += 1
            }
        }
        return pairs
    }

    public func annotateWugniu(_ text: String) -> String {
        guard !text.isEmpty else { return "" }
        var out: [String] = []
        for ch in text {
            guard let py = store.wugniuChar(String(ch)) else { return "" }
            out.append(py)
        }
        return out.joined(separator: " ")
    }

    public func stripTones(_ py: String) -> String {
        guard !py.isEmpty else { return "" }
        let range = NSRange(location: 0, length: (py as NSString).length)
        let stripped = Self.toneDigitsRegex.stringByReplacingMatches(in: py, options: [], range: range, withTemplate: "")
        return normalizeSpaces(stripped)
    }

    /// Return 1-2 bite-sized Wu Association pinyin learning tips ONLY when the active
    /// candidate's reading actually contains the corresponding sound.
    public func getYahweTips(for yahweStr: String) -> [String] {
        guard !yahweStr.isEmpty else { return [] }
        let syls = yahweStr.lowercased().split(whereSeparator: { $0.isWhitespace }).map(String.init)
        var tips: [String] = []

        if syls.contains(where: { $0.hasPrefix("gh") }) {
            tips.append("gh 是浊音 h（声带振动地轻叹气，如“下”gho、“红”ghon）")
        }
        if syls.contains(where: { s in
            (s.count >= 2 && s.hasSuffix("h") && "aeiou".contains(s[s.index(s.endIndex, offsetBy: -2)])) || s.hasSuffix("aeh")
        }) {
            tips.append("末尾 -h / -aeh 是短促入声（类似急停收声），不是发 h 音")
        }
        if syls.contains(where: { $0.hasPrefix("ch") || $0.hasPrefix("ph") || $0.hasPrefix("th") || $0.hasPrefix("kh") || $0.hasPrefix("tsh") }) {
            tips.append("ph / th / kh / tsh / ch 统一表示清音送气")
        }
        if syls.contains(where: { $0.hasPrefix("ny") }) {
            tips.append("ny 是舌面鼻音（类似“尼”和“硬”开头合起来）")
        }
        if syls.contains(where: { $0.hasPrefix("ng") }) {
            tips.append("ng 是软腭鼻音（类似普通话“我”前面带一点鼻音）")
        }
        if tips.count < 2 && syls.contains(where: { s in
            for prefix in ["b", "d", "g", "z", "v"] where s.hasPrefix(prefix) {
                let nextIdx = s.index(s.startIndex, offsetBy: prefix.count)
                if nextIdx < s.endIndex && "aeiou".contains(s[nextIdx]) { return true }
            }
            return false
        }) {
            tips.append("b / d / g / z / v 直接表示浊辅音（声带要振动）")
        }
        if tips.count < 2 && syls.contains(where: { $0.contains("aon") || $0.contains("oe") || $0.contains("eu") }) {
            tips.append("aon 接近圆唇“昂”，oe 类似德语 ö / 英语 er 收圆唇")
        }
        return Array(tips.prefix(2))
    }

    // MARK: - Core sentence/token mapping

    public func mapTokens(_ rawTokens: [DecodedToken], isAbbr: Bool = false) -> MappedSentence {
        let tokens = expandMergedFunctionWords(rawTokens)
        let mandarinText = tokens.map { $0.word }.joined()
        var trace: [MappingTraceItem] = []
        var changedCount = 0

        // 1. Protect classic formal phrases directly
        if tokens.count >= 2 && Self.protectWords.contains(mandarinText) {
            let y = annotateYahwe(mandarinText)
            let w = annotateWugniu(mandarinText)
            trace.append(
                MappingTraceItem(
                    source: mandarinText,
                    target: mandarinText,
                    yahwe: y,
                    wugniu: w,
                    wugniuPlain: stripTones(w),
                    simple: "",
                    gloss: "保留自然书面表达",
                    variants: [],
                    changed: false
                )
            )
            return MappedSentence(
                mandarinText: mandarinText,
                shanghaiText: mandarinText,
                yahweText: y,
                wugniuText: w,
                wugniuPlainText: stripTones(w),
                simpleText: "",
                changedCount: 0,
                trace: trace
            )
        }

        // 2. Greedy longest match across token spans (up to 5 tokens wide)
        let maxKeyLen = effectiveMaxKeyLen
        var ti = 0
        while ti < tokens.count {
            var matched: ShanghaiMapEntry?
            var matchedSpan = 0

            let maxSpan = min(5, tokens.count - ti)
            if maxSpan >= 2 {
                for span in stride(from: maxSpan, through: 2, by: -1) {
                    var joined = ""
                    for k in 0..<span { joined += tokens[ti + k].word }
                    if joined.count > maxKeyLen && !Self.protectWords.contains(joined) { continue }
                    if Self.protectWords.contains(joined) {
                        matched = ShanghaiMapEntry(
                            mandarin: joined,
                            word: joined,
                            yahwe: annotateYahwe(joined),
                            wugniu: annotateWugniu(joined),
                            gloss: "书面语保护"
                        )
                        matchedSpan = span
                        break
                    }
                    let list = rawLookup(joined)
                    if let first = list.first {
                        matched = first
                        matchedSpan = span
                        break
                    }
                }
            }

            if let m = matched {
                let y = m.yahwe.isEmpty ? annotateYahwe(m.word) : m.yahwe
                let changed = m.word != m.mandarin
                trace.append(
                    MappingTraceItem(
                        source: m.mandarin,
                        target: m.word,
                        yahwe: y,
                        wugniu: m.wugniu,
                        wugniuPlain: stripTones(m.wugniu),
                        simple: m.simple,
                        gloss: m.gloss,
                        variants: m.variants,
                        changed: changed
                    )
                )
                if changed { changedCount += 1 }
                ti += matchedSpan
                continue
            }

            // Single token: preserve native Shanghainese words typed directly in Mandarin pinyin
            let tok = tokens[ti]
            let tokWord = tok.word
            if tok.isShanghaiNative {
                let y = annotateYahwe(tokWord)
                let w = annotateWugniu(tokWord)
                trace.append(
                    MappingTraceItem(
                        source: tokWord,
                        target: tokWord,
                        yahwe: y,
                        wugniu: w,
                        wugniuPlain: stripTones(w),
                        simple: "",
                        gloss: "沪词直输",
                        variants: [],
                        changed: true
                    )
                )
                changedCount += 1
                ti += 1
                continue
            }

            let direct = rawLookup(tokWord)
            if let top = direct.first, !Self.protectWords.contains(tokWord) {
                let prevWord = ti > 0 ? tokens[ti - 1].word : ""
                if tokWord == "说" && Self.shuoProtectPrevs.contains(prevWord) {
                    let y = store.yahweChar("说") ?? ""
                    let w = store.wugniuChar("说") ?? ""
                    trace.append(
                        MappingTraceItem(
                            source: "说",
                            target: "说",
                            yahwe: y,
                            wugniu: w,
                            wugniuPlain: stripTones(w),
                            simple: "",
                            gloss: "书面语保护",
                            variants: [],
                            changed: false
                        )
                    )
                    ti += 1
                    continue
                }

                var finalTarget = top.word
                var finalYahwe = top.yahwe.isEmpty ? annotateYahwe(top.word) : top.yahwe
                var finalGloss = top.gloss

                // Smart locative vs progressive for 在:
                // 在 + place (在上海 / 在徐家汇 / 在公司 / 在学堂) -> 勒
                // 在 + verb  (在看球 / 在等侬 / 在做啥)             -> 勒海
                if tokWord == "在" && ti + 1 < tokens.count {
                    let nextWord = tokens[ti + 1].word
                    let nextJoined = ti + 2 < tokens.count ? nextWord + tokens[ti + 2].word : ""
                    let nextJoined3 = ti + 3 < tokens.count ? nextJoined + tokens[ti + 3].word : ""
                    if isPlaceLikeToken(nextWord) || isPlaceLikeToken(nextJoined) || isPlaceLikeToken(nextJoined3) {
                        finalTarget = "勒"
                        finalYahwe = "leh"
                        finalGloss = "处所“勒”（也可作“勒海/勒该”）"
                    }
                }

                // Smart guard: don't replace 一点 -> 一眼 inside clock-time expressions
                if top.mandarin == "一点" && top.word == "一眼" {
                    let prevW = ti > 0 ? tokens[ti - 1].word : ""
                    let nextW = ti + 1 < tokens.count ? tokens[ti + 1].word : ""
                    let prevMatch = prevW.last.map { Self.clockPrevChars.contains($0) } ?? false
                    let nextMatch = nextW.first.map { Self.clockNextStarts.contains($0) } ?? false
                    if prevMatch || nextMatch {
                        finalTarget = "一点"
                        finalYahwe = annotateYahwe("一点")
                        finalGloss = "时间“一点”（保留原词）"
                    }
                }

                let isChanged = finalTarget != top.mandarin
                trace.append(
                    MappingTraceItem(
                        source: top.mandarin,
                        target: finalTarget,
                        yahwe: finalYahwe,
                        wugniu: top.wugniu,
                        wugniuPlain: stripTones(top.wugniu),
                        simple: top.simple,
                        gloss: finalGloss,
                        variants: top.variants,
                        changed: isChanged
                    )
                )
                if isChanged { changedCount += 1 }
            } else {
                changedCount += mapInsideCompound(tokWord, maxKeyLen: maxKeyLen, traceOut: &trace)
            }
            ti += 1
        }

        let shanghaiText = trace.map { $0.target }.joined()
        // Whole-sentence yahwe reading ensures multi-char overrides (八万人, 豪𢶀, 华师大二附中, 二号线) win!
        let wholeYahwe = annotateYahwe(shanghaiText)
        let yahweText = normalizeSpaces(wholeYahwe.isEmpty ? trace.map { $0.yahwe.isEmpty ? $0.target : $0.yahwe }.joined(separator: " ") : wholeYahwe)
        let wugniuText = normalizeSpaces(trace.map { $0.wugniu.isEmpty ? $0.target : $0.wugniu }.joined(separator: " "))
        let simpleText = normalizeSpaces(trace.map { $0.simple.isEmpty ? $0.target : $0.simple }.joined(separator: " "))

        return MappedSentence(
            mandarinText: mandarinText,
            shanghaiText: shanghaiText,
            yahweText: yahweText,
            wugniuText: wugniuText,
            wugniuPlainText: stripTones(wugniuText),
            simpleText: simpleText,
            changedCount: changedCount,
            trace: trace
        )
    }

    private func mapInsideCompound(_ word: String, maxKeyLen: Int, traceOut: inout [MappingTraceItem]) -> Int {
        if Self.protectWords.contains(word) {
            let y = annotateYahwe(word)
            let w = annotateWugniu(word)
            traceOut.append(
                MappingTraceItem(
                    source: word,
                    target: word,
                    yahwe: y,
                    wugniu: w,
                    wugniuPlain: stripTones(w),
                    simple: "",
                    gloss: "书面语保护",
                    variants: [],
                    changed: false
                )
            )
            return 0
        }

        let chars = Array(word)
        var changed = 0
        var i = 0
        while i < chars.count {
            var matched: ShanghaiMapEntry?
            var matchedLen = 0
            let maxLen = min(maxKeyLen, chars.count - i)
            for len in stride(from: maxLen, through: 1, by: -1) {
                let sub = String(chars[i..<(i + len)])
                let prevCh = (i > 0) ? String(chars[i - 1]) : ""
                let nextCh = (i + 1 < chars.count) ? String(chars[i + 1]) : ""
                // Sentence-final question particle 吗 -> 伐 (e.g. 不是吗, 爱我吗, 安全吗), except 干吗
                let isFinalMa = (len == 1 && sub == "吗" && i == chars.count - 1 && prevCh != "干")
                // Conjunction/preposition 和/跟 -> 搭 before a pronoun inside merged sentences (e.g. 你们要和我们一起吗)
                let isNextDajia = (nextCh == "大" && i + 2 < chars.count && chars[i + 2] == "家")
                let isPronounPrep = (len == 1 && (sub == "和" || sub == "跟") && (Self.pronouns1.contains(nextCh) || isNextDajia))
                // Safe whole-sentence function word substitutions (把->拿, 被->拨, 给->拨, 别->覅, 的->个, 不->勿, 没->呒没)
                let isSafeBa = (len == 1 && sub == "把" && !nextCh.isEmpty && !"关手戏握柄脉持玩".contains(nextCh))
                let isSafeBei = (len == 1 && sub == "被" && !nextCh.isEmpty && (Self.pronouns1.contains(nextCh) || "人大妈爸老伊侬".contains(nextCh)))
                let isSafeGei = (len == 1 && sub == "给" && !nextCh.isEmpty && !"力予".contains(nextCh))
                let isSafeBie = (len == 1 && sub == "别" && !nextCh.isEmpty
                    && (prevCh.isEmpty || !"特分告区性类级识判临久离差个派".contains(prevCh))
                    && !"人处墅致扭离称字名针的".contains(nextCh))
                let isSafeDe = (len == 1 && sub == "的" && (
                    (i == chars.count - 1 && (prevCh.isEmpty || !"目有".contains(prevCh)))
                    || (!nextCh.isEmpty && "东物人时地话".contains(nextCh))
                ))
                let isSafeBu = (len == 1 && sub == "不" && !nextCh.isEmpty
                    && "会能想要去来吃喝买卖懂用行对好听看说讲玩睡错够忙累贵远近冷热早晚多少算怕信爱肯敢愿配像是".contains(nextCh))
                let isSafeMei = (len == 1 && sub == "没" && !nextCh.isEmpty
                    && "电水网钱有空事睡吃去来看听见买找拿带".contains(nextCh))
                let allowSingleInside = isFinalMa || isPronounPrep || isSafeBa || isSafeBei
                    || isSafeGei || isSafeBie || isSafeDe || isSafeBu || isSafeMei
                if len == 1 && chars.count > 1 && Self.wordOnlySources.contains(sub) && !allowSingleInside { continue }
                // Guard "好得很 / 差得很" so 得很 isn't rewritten to 得交关
                if len == 1 && sub == "很" && i > 0 && chars[i - 1] == "得" { continue }
                // Don't let 2-char 跟我/和你/给我 etc. slice off the front of 我们/你们/他们
                if len == 2 && i + 2 < chars.count && chars[i + 2] == "们" && Self.pronounFuncHeads.contains(String(chars[i])) && Self.pronouns1.contains(String(chars[i + 1])) { continue }
                if let first = rawLookup(sub).first {
                    matched = first
                    matchedLen = len
                    break
                }
            }

            if let m = matched {
                let y = m.yahwe.isEmpty ? annotateYahwe(m.word) : m.yahwe
                let isChanged = m.word != m.mandarin
                traceOut.append(
                    MappingTraceItem(
                        source: m.mandarin,
                        target: m.word,
                        yahwe: y,
                        wugniu: m.wugniu,
                        wugniuPlain: stripTones(m.wugniu),
                        simple: m.simple,
                        gloss: m.gloss,
                        variants: m.variants,
                        changed: isChanged
                    )
                )
                if isChanged { changed += 1 }
                i += matchedLen
            } else {
                let ch = String(chars[i])
                let y = store.yahweChar(ch) ?? ""
                let w = store.wugniuChar(ch) ?? ""
                traceOut.append(
                    MappingTraceItem(
                        source: ch,
                        target: ch,
                        yahwe: y,
                        wugniu: w,
                        wugniuPlain: stripTones(w),
                        simple: "",
                        gloss: "",
                        variants: [],
                        changed: false
                    )
                )
                i += 1
            }
        }
        return changed
    }

    private func normalizeSpaces(_ s: String) -> String {
        let range = NSRange(location: 0, length: (s as NSString).length)
        return Self.multiSpaceRegex.stringByReplacingMatches(in: s, options: [], range: range, withTemplate: " ")
            .trimmingCharacters(in: .whitespacesAndNewlines)
    }
}
