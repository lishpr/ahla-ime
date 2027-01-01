import Foundation

/// A single V2 rewrite rule (including separable verb-object compounds / 离合词).
public struct RewriteRule {
    public let id: String
    public let name: String
    public let note: String
    private let regex: NSRegularExpression
    private let replacer: (String, NSTextCheckingResult, NSString) -> String

    public init(
        id: String,
        name: String,
        pattern: String,
        note: String,
        replacer: @escaping (String, NSTextCheckingResult, NSString) -> String
    ) {
        self.id = id
        self.name = name
        self.note = note
        // All patterns are validated constants defined in defaultRules.
        self.regex = try! NSRegularExpression(pattern: pattern, options: [])
        self.replacer = replacer
    }

    public init(id: String, name: String, pattern: String, template: String, note: String) {
        self.id = id
        self.name = name
        self.note = note
        self.regex = try! NSRegularExpression(pattern: pattern, options: [])
        self.replacer = { _, match, nsSource in
            let regex = try! NSRegularExpression(pattern: pattern, options: [])
            return regex.replacementString(for: match, in: nsSource as String, offset: 0, template: template)
        }
    }

    public func apply(to text: String) -> String {
        let ns = text as NSString
        let matches = regex.matches(in: text, options: [], range: NSRange(location: 0, length: ns.length))
        guard !matches.isEmpty else { return text }

        let result = NSMutableString(string: text)
        for match in matches.reversed() {
            let matchedStr = ns.substring(with: match.range)
            let replacement = replacer(matchedStr, match, ns)
            result.replaceCharacters(in: match.range, with: replacement)
        }
        return result as String
    }
}

/// Pluggable sentence-level rewriter pipeline:
///   - V1: Word/phrase substitution (`ShanghaiMapper`)
///   - V2: Offline regex & separable-verb (离合词) rules (this class)
///   - V3: Optional async LLM/API polisher hook registered via `setAsyncPolisher`
public final class SentenceRewriter {
    public let rules: [RewriteRule]
    private var asyncPolisher: ((String, @escaping (String) -> Void) -> Void)?

    public init(rules: [RewriteRule] = SentenceRewriter.defaultRules) {
        self.rules = rules
    }

    public func rewrite(_ text: String) -> (text: String, appliedRules: [RewriteRuleHit]) {
        var current = text
        var applied: [RewriteRuleHit] = []
        for rule in rules {
            let before = current
            let after = rule.apply(to: before)
            if after != before {
                current = after
                applied.append(
                    RewriteRuleHit(
                        id: rule.id,
                        name: rule.name,
                        note: rule.note,
                        before: before,
                        after: after
                    )
                )
            }
        }
        return (current, applied)
    }

    /// Hook for future V3 whole-sentence AI polishing (callback style for Swift 5.4+ compatibility).
    public func setAsyncPolisher(_ fn: @escaping (String, @escaping (String) -> Void) -> Void) {
        self.asyncPolisher = fn
    }

    public func polishAsync(_ text: String, completion: @escaping (String, String) -> Void) {
        guard let polisher = asyncPolisher else {
            completion(text, "offline-rules")
            return
        }
        polisher(text) { polished in
            completion(polished, "async-polisher")
        }
    }

    // MARK: - Default Rule Set (19 离合词 + general V2 rules)

    private static let infix = "([了过完好着个一二两三几件顿趟次下点会会儿歇半天整勿不痛快够辆部句长短早晚大]){1,5}"

    /// Drop first and last Unicode Character from a string.
    private static func innerChars(_ s: String) -> String {
        guard s.count >= 2 else { return "" }
        return String(s.dropFirst().dropLast())
    }

    private static func dropFirstChar(_ s: String) -> String {
        guard !s.isEmpty else { return "" }
        return String(s.dropFirst())
    }

    public static let separableVerbRules: [RewriteRule] = [
        RewriteRule(
            id: "sep-xizao",
            name: "离合词：洗…澡 → 汏…浴",
            pattern: "(?:洗|汏)\(infix)(?:澡|浴)",
            note: "自动识别“洗了个澡 / 洗完澡 / 洗过澡”等离合结构"
        ) { m, _, _ in "汏\(innerChars(m))浴" },

        RewriteRule(
            id: "sep-xilian",
            name: "离合词：洗…脸 → 汏…面",
            pattern: "(?:洗|汏)\(infix)(?:脸|面)",
            note: "自动识别“洗了个脸 / 洗完脸”等离合结构"
        ) { m, _, _ in "汏\(innerChars(m))面" },

        RewriteRule(
            id: "sep-xitou",
            name: "离合词：洗…头 → 汏…头",
            pattern: "洗\(infix)头",
            note: "自动识别“洗了个头 / 洗完头”等离合结构"
        ) { m, _, _ in "汏\(dropFirstChar(m))" },

        RewriteRule(
            id: "sep-xijiao",
            name: "离合词：洗…脚 → 汏…脚",
            pattern: "洗\(infix)脚",
            note: "自动识别“洗了个脚 / 洗完脚”等离合结构"
        ) { m, _, _ in "汏\(dropFirstChar(m))" },

        RewriteRule(
            id: "sep-xi-yifu",
            name: "离合词：洗…衣服 → 汏…衣裳",
            pattern: "(?:洗|汏)\(infix)(?:衣服|衣裳)",
            note: "自动识别“洗了件衣服 / 洗完衣服”等离合结构"
        ) { m, _, _ in
            let rest = dropFirstChar(m)
            return "汏" + (rest.hasSuffix("衣服") ? String(rest.dropLast(2)) + "衣裳" : rest)
        },

        RewriteRule(
            id: "sep-shuijiao",
            name: "离合词：睡…觉 → 困…觉",
            pattern: "(?:睡|困)\(infix)觉",
            note: "自动识别“睡了个觉 / 睡不着觉 / 睡完觉”等离合结构"
        ) { m, _, _ in
            "困" + dropFirstChar(m).replacingOccurrences(of: "不着", with: "勿着")
        },

        RewriteRule(
            id: "sep-lifa",
            name: "离合词：理…发 → 剃…头",
            pattern: "理\(infix)发",
            note: "自动识别“理了个发 / 理完发”等离合结构"
        ) { m, _, _ in "剃\(innerChars(m))头" },

        RewriteRule(
            id: "sep-shaijiao",
            name: "离合词：摔…跤 → 跌…跤",
            pattern: "摔\(infix)跤",
            note: "自动识别“摔了一跤 / 摔了个跤”等离合结构"
        ) { m, _, _ in "跌\(dropFirstChar(m))" },

        RewriteRule(
            id: "sep-chuan-yifu",
            name: "离合词：穿…衣服 → 着…衣裳",
            pattern: "(?:穿|着)\(infix)(?:衣服|衣裳)",
            note: "自动识别“穿了件衣服 / 穿好衣服”等离合结构"
        ) { m, _, _ in
            let rest = dropFirstChar(m)
            return "着" + (rest.hasSuffix("衣服") ? String(rest.dropLast(2)) + "衣裳" : rest)
        },

        RewriteRule(
            id: "sep-tuo-yifu",
            name: "离合词：脱…衣服 → 脱…衣裳",
            pattern: "脱\(infix)衣服",
            note: "自动识别“脱了件衣服”等离合结构"
        ) { m, _, _ in
            let rest = dropFirstChar(m)
            return "脱" + (rest.hasSuffix("衣服") ? String(rest.dropLast(2)) + "衣裳" : rest)
        },

        RewriteRule(
            id: "sep-shuohua",
            name: "离合词：说…话 → 讲…闲话",
            pattern: "(?:说|讲)\(infix)话",
            note: "自动识别“说句话 / 说了两句话”等离合结构"
        ) { m, _, _ in "讲\(innerChars(m))闲话" },

        RewriteRule(
            id: "sep-sanbu",
            name: "离合词：散…步 → 荡…马路",
            pattern: "散\(infix)步",
            note: "自动识别“散了个步 / 散会儿步”等离合结构"
        ) { m, _, _ in
            let mid = innerChars(m)
                .replacingOccurrences(of: "了个", with: "了趟")
                .replacingOccurrences(of: "个", with: "趟")
            return "荡\(mid)马路"
        },

        RewriteRule(
            id: "sep-liaotian",
            name: "离合词：聊…天 → 轧…山河",
            pattern: "聊\(infix)天",
            note: "自动识别“聊了会儿天 / 聊了半天天”等离合结构"
        ) { m, _, _ in
            let mid = innerChars(m)
                .replacingOccurrences(of: "一会儿", with: "歇")
                .replacingOccurrences(of: "会儿", with: "歇")
                .replacingOccurrences(of: "会", with: "歇")
            return "轧\(mid)山河"
        },

        RewriteRule(
            id: "sep-dache",
            name: "离合词：打…车 → 拉…差头",
            pattern: "(?:打|拉|叫)(?:了)?(?:个|一辆|辆|部)(?:出租车|差头|车)",
            note: "自动识别“打了个车 / 打了一辆车 / 打了一辆出租车”等离合结构"
        ) { m, _, _ in
            if m.contains("了") {
                return m.contains("一辆") ? "拉了一部差头" : "拉了部差头"
            }
            return "拉部差头"
        },

        RewriteRule(
            id: "sep-cazhuozi",
            name: "离合词：擦…桌子 → 揩…台子",
            pattern: "(?:擦|揩)\(infix)(?:桌子|台子)",
            note: "自动识别“擦了擦桌子”等离合结构"
        ) { m, _, _ in
            let rest = dropFirstChar(m)
            return "揩" + (rest.hasSuffix("桌子") ? String(rest.dropLast(2)) + "台子" : rest)
        },

        RewriteRule(
            id: "sep-shaitaiyang",
            name: "离合词：晒…太阳 → 孵…太阳",
            pattern: "晒\(infix)(?:太阳|日头)",
            note: "自动识别“晒会儿太阳 / 晒了个太阳”等离合结构"
        ) { m, _, _ in
            let rest = dropFirstChar(m)
                .replacingOccurrences(of: "一会儿", with: "歇")
                .replacingOccurrences(of: "会儿", with: "歇")
                .replacingOccurrences(of: "会", with: "歇")
            return "孵\(rest)"
        },

        RewriteRule(
            id: "sep-wan",
            name: "离合词：玩…会儿 → 白相…歇",
            pattern: "(?:玩|白相)(?:了)?(?:一会儿|会儿|一阵|一天|一整天|半天)",
            note: "自动识别“玩了一会儿 / 玩了一整天”等离合结构"
        ) { m, _, _ in
            var s = m
            if s.hasPrefix("玩") { s = "白相" + dropFirstChar(s) }
            return s
                .replacingOccurrences(of: "一会儿", with: "一歇")
                .replacingOccurrences(of: "会儿", with: "一歇")
        },

        RewriteRule(
            id: "sep-chaojia",
            name: "离合词：吵…架 → 相骂…",
            pattern: "吵\(infix)架",
            note: "自动识别“吵了一架 / 吵过架”等离合结构"
        ) { m, _, _ in
            let inner = innerChars(m)
            if inner == "了" || inner == "了一" || inner == "了个" { return "相骂了一顿" }
            if inner == "过" { return "相过骂" }
            return "相骂\(inner)"
        },

        RewriteRule(
            id: "sep-dajia",
            name: "离合词：打…架 → 相打…",
            pattern: "打\(infix)架",
            note: "自动识别“打了一架 / 打过架”等离合结构"
        ) { m, _, _ in
            let inner = innerChars(m)
            if inner == "了" || inner == "了一" || inner == "了个" { return "相打了一顿" }
            if inner == "过" { return "相过打" }
            return "相打\(inner)"
        },
    ]

    public static let defaultRules: [RewriteRule] = separableVerbRules + [
        RewriteRule(id: "zuo-sa-ne", name: "做啥呢 → 做啥", pattern: "做啥(呢|啦|啊)$", template: "做啥", note: "去掉冗余普通话语气词"),
        RewriteRule(id: "le-hai-zai", name: "勒海…吗 → 勒海…伐", pattern: "(勒海[^，。？！?!]+?)吗", template: "$1伐", note: "疑问句尾助词本地化"),
        RewriteRule(id: "hao-le-ma", name: "好了吗 → 好了伐", pattern: "好了吗", template: "好了伐", note: "疑问语气词转换"),
        RewriteRule(id: "dao-le-ma", name: "到了吗 → 到了伐", pattern: "到了吗", template: "到了伐", note: "高频寒暄疑问句尾转换"),
        RewriteRule(id: "xiang-qu-ma", name: "想去吗 → 想去伐", pattern: "想去吗", template: "想去伐", note: "句尾疑问助词转换"),
        RewriteRule(id: "zhe-ge-ne", name: "哪能办呢 → 哪能办", pattern: "哪能办呢", template: "哪能办", note: "去掉冗余“呢”"),
        RewriteRule(id: "du-pi-e", name: "饿了 → 肚皮饿了", pattern: "^我饿了$", template: "我肚皮饿了", note: "口语身体词补充"),
        RewriteRule(id: "zai-na-li", name: "勒海啥地方 → 勒啥地方", pattern: "勒海啥地方", template: "勒啥地方", note: "处所表达精简更顺口"),
        RewriteRule(id: "tai-adj-le", name: "太…了 → 忒…了", pattern: "太([\\u4e00-\\u9fa5]{1,2})了", template: "忒$1了", note: "“太X了”转“忒X了”"),
        RewriteRule(id: "wo-bu-xiang-qu", name: "我勿想去 → 我覅去", pattern: "我勿想去", template: "我覅去", note: "高频口语自然缩略"),
        RewriteRule(id: "wo-zai-chi", name: "勒海勒海 → 勒海", pattern: "勒海勒海", template: "勒海", note: "去重连续“勒海”"),
        RewriteRule(id: "mei-you-dedup", name: "呒没有 → 呒没", pattern: "呒没有", template: "呒没", note: "消除局部双词叠加"),
        RewriteRule(id: "hen-hao", name: "交关交关 → 交关", pattern: "交关交关", template: "交关", note: "去重程度副词"),
        RewriteRule(id: "de-ge-fix", name: "个个$ → 个", pattern: "个个$", template: "个", note: "避免句尾助词重复"),
        RewriteRule(id: "veq-qiao-merge", name: "勿要 → 覅", pattern: "勿要", template: "覅", note: "自动合音成“覅”"),
        RewriteRule(id: "ni-le-hai", name: "侬勒海做啥呢 → 侬勒海做啥", pattern: "侬勒海做啥呢", template: "侬勒海做啥", note: "日常问候地道化"),
        RewriteRule(id: "chi-fan-ma", name: "吃饭吗 → 吃过伐", pattern: "吃饭吗", template: "吃过伐", note: "经典上海寒暄"),
        RewriteRule(id: "hui-jia-ba", name: "转去吧 → 转去伐", pattern: "转去吧", template: "转去伐", note: "句尾建议语气转换"),
        RewriteRule(id: "fa-a-trim", name: "伐啊/伐呀 → 伐", pattern: "伐[啊呀]+$", template: "伐", note: "去掉“你去不去啊”转换后的多余语气词"),
        RewriteRule(id: "zuo-sa-le-hai", name: "侬在做啥 → 侬勒海做啥", pattern: "侬在做啥", template: "侬勒海做啥", note: "补全进行体“勒海”"),
    ]
}
