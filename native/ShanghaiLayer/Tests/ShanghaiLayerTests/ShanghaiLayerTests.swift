import XCTest
@testable import ShanghaiLayer
@testable import RimeBridge

final class ShanghaiLayerTests: XCTestCase {
    private var dbURL: URL {
        // Resolve native/data/shanghai_ime.sqlite relative to this test file.
        let thisFile = URL(fileURLWithPath: #filePath)
        let pkgRoot = thisFile
            .deletingLastPathComponent() // ShanghaiLayerTests
            .deletingLastPathComponent() // Tests
            .deletingLastPathComponent() // ShanghaiLayer
        return pkgRoot
            .deletingLastPathComponent() // native
            .appendingPathComponent("data")
            .appendingPathComponent("shanghai_ime.sqlite")
    }

    private func makeProcessor(mode: IMEMode = .shanghai) throws -> PostProcessor {
        XCTAssertTrue(FileManager.default.fileExists(atPath: dbURL.path), "SQLite DB missing at \(dbURL.path)")
        return try PostProcessor(databaseURL: dbURL, options: PostProcessorOptions(mode: mode))
    }

    func testSQLiteMetadataLoaded() throws {
        let store = try SQLiteStore(databaseURL: dbURL)
        XCTAssertEqual(store.metaValue(for: "default_reading"), "yahwe_zaonhe")
        XCTAssertGreaterThanOrEqual(Int(store.metaValue(for: "shanghai_map_count") ?? "0") ?? 0, 1700)
        XCTAssertGreaterThan(Int(store.metaValue(for: "yahwe_chars_count") ?? "0") ?? 0, 24000)
        XCTAssertGreaterThan(Int(store.metaValue(for: "yahwe_words_count") ?? "0") ?? 0, 39000)
        XCTAssertTrue(store.isShanghaiPlace("徐家汇"))
        XCTAssertTrue(store.isShanghaiNative("差头"))
        XCTAssertTrue(store.isShanghaiNative("伊拉"))
        XCTAssertGreaterThan(Int(store.metaValue(for: "bigram_lm_count") ?? "0") ?? 0, 50000)
        // Pinyin2Hanzi char-level 2-gram reranking favors spoken 下午出去玩 over literary 下无处去玩
        XCTAssertGreaterThan(store.sentenceBigramScore("下午出去玩"), store.sentenceBigramScore("下无处去玩"))
        XCTAssertGreaterThan(store.sentenceBigramScore("睡了个觉"), store.sentenceBigramScore("睡了硌脚"))
        // First-stroke lookup (rime/rime-stroke h/s/p/n/z)
        XCTAssertGreaterThan(Int(store.metaValue(for: "char_first_stroke_count") ?? "0") ?? 0, 25000)
        XCTAssertTrue(store.matchesFirstStroke("十", stroke: .heng))
        XCTAssertTrue(store.matchesFirstStroke("是", stroke: .shu))
        XCTAssertTrue(store.matchesFirstStroke("使", stroke: .pie))
        XCTAssertTrue(store.matchesFirstStroke("实", stroke: .na))
        XCTAssertTrue(store.matchesFirstStroke("她", stroke: .zhe))
        XCTAssertTrue(store.matchesFirstStroke("汏浴", stroke: .na))
        XCTAssertTrue(store.matchesFirstStroke("申花", stroke: .all))
    }

    func testYahweAnnotationAndSpecialReadings() throws {
        let pp = try makeProcessor()
        let m = pp.mapper

        // Toneless Wu Association readings (no digits, no q/x)
        XCTAssertEqual(m.annotateYahwe("侬好"), "non hau")
        XCTAssertEqual(m.annotateYahwe("差头"), "tsha deu")
        XCTAssertEqual(m.annotateYahwe("吴曦"), "ng shi")
        XCTAssertEqual(m.annotateYahwe("蒋圣龙"), "tsian sen lon")
        XCTAssertEqual(m.annotateYahwe("看球"), "khoe jieu")
        XCTAssertEqual(m.annotateYahwe("申花是冠军"), "sen ho zy kuoe ciun")

        // Surrogate pair / CJK Extension B: 豪𢶀 must NOT corrupt
        let hs = m.annotateYahwe("豪𢶀")
        XCTAssertEqual(hs, "ghau sau")
        XCTAssertFalse(hs.contains("\u{FFFD}"))

        // Colloquial 二 -> lian (两) vs nyi
        XCTAssertEqual(m.annotateYahwe("二"), "nyi")
        XCTAssertEqual(m.annotateYahwe("第二"), "di nyi")
        XCTAssertEqual(m.annotateYahwe("十二"), "zeh nyi")
        XCTAssertEqual(m.annotateYahwe("华师大二附中"), "ho sy da lian vu tson")
        XCTAssertEqual(m.annotateYahwe("二号线"), "lian ghau sie")
        XCTAssertEqual(m.annotateYahwe("二幺幺"), "lian yau yau")

        // 八万人 keeps colloquial vae even inside longer sentences
        XCTAssertTrue(m.annotateYahwe("阿拉去八万人看申花").contains("paeh vae nyin"))

        // Ruby pairs align 1-to-1 with characters
        let pairs = m.annotateYahwePairs("申花是冠军")
        XCTAssertEqual(pairs.count, 5)
        XCTAssertEqual(pairs[0], YahwePair(ch: "申", py: "sen"))
        XCTAssertEqual(pairs[4], YahwePair(ch: "军", py: "ciun"))

        // Wu Association learning tips only trigger when the matching sound is present
        let tips = m.getYahweTips(for: "tsha deu")
        XCTAssertFalse(tips.isEmpty)
        XCTAssertTrue(m.getYahweTips(for: "gho wu").contains(where: { $0.contains("gh 是浊音 h") }))
        XCTAssertFalse(m.getYahweTips(for: "sen ho").contains(where: { $0.contains("gh 是浊音 h") }))
        XCTAssertTrue(m.getYahweTips(for: "sen ho").isEmpty)
    }

    func testSeparableVerbRules() throws {
        let rw = SentenceRewriter()
        XCTAssertEqual(rw.rewrite("我先洗了个澡").text, "我先汏了个浴")
        XCTAssertEqual(rw.rewrite("洗完澡").text, "汏完浴")
        XCTAssertEqual(rw.rewrite("洗了个脸").text, "汏了个面")
        XCTAssertEqual(rw.rewrite("睡了个觉").text, "困了个觉")
        XCTAssertEqual(rw.rewrite("睡不着觉").text, "困勿着觉")
        XCTAssertEqual(rw.rewrite("理了个发").text, "剃了个头")
        XCTAssertEqual(rw.rewrite("摔了一跤").text, "跌了一跤")
        XCTAssertEqual(rw.rewrite("穿了件衣服").text, "着了件衣裳")
        XCTAssertEqual(rw.rewrite("说了两句话").text, "讲了两句闲话")
        XCTAssertEqual(rw.rewrite("打了一辆车").text, "拉了一部差头")
        XCTAssertEqual(rw.rewrite("打了个车").text, "拉了部差头")
        XCTAssertEqual(rw.rewrite("散了个步").text, "荡了趟马路")
        XCTAssertEqual(rw.rewrite("吵了一架").text, "相骂了一顿")
        XCTAssertEqual(rw.rewrite("打了一架").text, "相打了一顿")
    }

    func testLocativeVsProgressiveZaiAndMergedFunctionWords() throws {
        let pp = try makeProcessor()
        let m = pp.mapper

        XCTAssertEqual(m.mapTokens([DecodedToken(word: "我在"), DecodedToken(word: "看球")]).shanghaiText, "我勒海看球")
        XCTAssertEqual(m.mapTokens([DecodedToken(word: "我在"), DecodedToken(word: "徐家汇")]).shanghaiText, "我勒徐家汇")
        XCTAssertEqual(m.mapTokens([DecodedToken(word: "他在"), DecodedToken(word: "上海")]).shanghaiText, "伊勒上海")
        XCTAssertEqual(m.mapTokens([DecodedToken(word: "我们在"), DecodedToken(word: "学校")]).shanghaiText, "阿拉勒学堂")
        XCTAssertEqual(m.mapTokens([DecodedToken(word: "我都"), DecodedToken(word: "知道")]).shanghaiText, "我侪晓得")
        XCTAssertEqual(m.mapTokens([DecodedToken(word: "去找")]).shanghaiText, "去寻")
    }

    func testContextSafetyAndClockTimeGuard() throws {
        let pp = try makeProcessor()
        let m = pp.mapper

        // Formal compounds with 的 must NOT turn into 个
        XCTAssertEqual(m.mapTokens([DecodedToken(word: "未知的")], isAbbr: true).shanghaiText, "未知的")
        XCTAssertEqual(m.mapTokens([DecodedToken(word: "爆炸的")], isAbbr: true).shanghaiText, "爆炸的")

        // Clock time 一点 must stay 一点 (NOT 一眼)
        let clock = m.mapTokens([DecodedToken(word: "已经"), DecodedToken(word: "晚上"), DecodedToken(word: "十一点"), DecodedToken(word: "多了")])
        XCTAssertFalse(clock.shanghaiText.contains("一眼"))

        // Shenhua chant protection
        XCTAssertEqual(m.mapTokens([DecodedToken(word: "不狂不放不申花")]).shanghaiText, "不狂不放不申花")
    }

    func testPostProcessorPipelineWithRimeCandidates() throws {
        let pp = try makeProcessor(mode: .shanghai)

        // Simulate headless librime returning Mandarin top candidates
        let inputs = [
            RimeCandidateInput(
                text: "我洗了个澡",
                comment: "wo xi le ge zao",
                tokens: [
                    DecodedToken(word: "我"),
                    DecodedToken(word: "洗"),
                    DecodedToken(word: "了个"),
                    DecodedToken(word: "澡"),
                ],
                consumedRawLen: 10,
                isSentence: true,
                baseScore: 100
            ),
            RimeCandidateInput(
                text: "如果",
                comment: "ru guo",
                tokens: [DecodedToken(word: "如果")],
                consumedRawLen: 5,
                isSentence: true,
                baseScore: 95
            ),
            RimeCandidateInput(
                text: "假使",
                comment: "jia shi",
                tokens: [DecodedToken(word: "假使")],
                consumedRawLen: 5,
                isSentence: true,
                baseScore: 90
            ),
            RimeCandidateInput(
                text: "不打扰普通话输入",
                comment: "bu da rao pu tong hua shu ru",
                tokens: [
                    DecodedToken(word: "不"),
                    DecodedToken(word: "打扰"),
                    DecodedToken(word: "普通话"),
                    DecodedToken(word: "输入"),
                ],
                consumedRawLen: 21,
                isSentence: true,
                baseScore: 98,
                rimeIndex: 7
            ),
        ]

        let results = pp.process(rimeCandidates: inputs)

        // rimeIndex preserved for partial prefix selection in librime
        XCTAssertEqual(results.first { $0.text == "不打扰普通话输入" && $0.kind == .mandarin }?.rimeIndex, 7)

        // Separable verb transformed & ranked #1
        XCTAssertEqual(results.first?.text, "我汏了个浴")
        XCTAssertEqual(results.first?.kind, .shanghai)
        XCTAssertFalse(results.first?.yahwePairs.isEmpty ?? true)

        // Deduplicated 假使 (consumedRawLen == 5) appears only once
        let jiashiDups = results.filter { $0.text == "假使" && $0.consumedRawLen == 5 }
        XCTAssertEqual(jiashiDups.count, 1)
        XCTAssertEqual(jiashiDups.first?.kind, .shanghai)

        // Pure Mandarin candidate STILL carries aligned yahwe Ruby pairs!
        let mandarinBdr = results.first { $0.text == "不打扰普通话输入" && $0.kind == .mandarin }
        XCTAssertNotNil(mandarinBdr)
        XCTAssertTrue(mandarinBdr?.yahwePairs.allSatisfy { !$0.py.isEmpty } ?? false)

        // Associations work
        let assoc = pp.getAssociations(for: "侬")
        XCTAssertTrue(assoc.contains(where: { $0.text == "好" || $0.text == "做啥" }))

        // Mandarin-only mode still annotates with yahwe
        pp.options.mode = .mandarin
        let mOnly = pp.process(rimeCandidates: [inputs[3]])
        XCTAssertTrue(mOnly.allSatisfy { $0.kind == .mandarin })
        XCTAssertFalse(mOnly.first?.yahwe.isEmpty ?? true)
    }

    func testMergedPronounFunctionWords() throws {
        let pp = try makeProcessor()

        // Single 3-char merged token from rime-ice base.dict.yaml
        let r1 = pp.mapper.mapTokens([DecodedToken(word: "我和你")])
        XCTAssertEqual(r1.shanghaiText, "我搭侬")
        let r2 = pp.mapper.mapTokens([DecodedToken(word: "我和他")])
        XCTAssertEqual(r2.shanghaiText, "我搭伊")
        let r3 = pp.mapper.mapTokens([DecodedToken(word: "你和我")])
        XCTAssertEqual(r3.shanghaiText, "侬搭我")

        // Split as ["我", "和你"]
        let r4 = pp.mapper.mapTokens([DecodedToken(word: "我"), DecodedToken(word: "和你")])
        XCTAssertEqual(r4.shanghaiText, "我搭侬")

        // Other merged prep/conj + pronoun pairs
        XCTAssertEqual(pp.mapper.mapTokens([DecodedToken(word: "和你")]).shanghaiText, "搭侬")
        XCTAssertEqual(pp.mapper.mapTokens([DecodedToken(word: "和他")]).shanghaiText, "搭伊")
        XCTAssertEqual(pp.mapper.mapTokens([DecodedToken(word: "给她")]).shanghaiText, "拨伊")
        XCTAssertEqual(pp.mapper.mapTokens([DecodedToken(word: "把我")]).shanghaiText, "拿我")
        XCTAssertEqual(pp.mapper.mapTokens([DecodedToken(word: "被他")]).shanghaiText, "拨伊")
        XCTAssertEqual(pp.mapper.mapTokens([DecodedToken(word: "和你们")]).shanghaiText, "搭倷")
        XCTAssertEqual(pp.mapper.mapTokens([DecodedToken(word: "和他们")]).shanghaiText, "搭伊拉")
        XCTAssertEqual(pp.mapper.mapTokens([DecodedToken(word: "给我们")]).shanghaiText, "拨阿拉")

        // Degree adverb 很 -> 交关 even inside a single whole-sentence token from librime
        XCTAssertEqual(pp.mapper.mapTokens([DecodedToken(word: "我很满意")]).shanghaiText, "我交关满意")
        XCTAssertEqual(pp.mapper.mapTokens([DecodedToken(word: "很满意")]).shanghaiText, "交关满意")
        XCTAssertEqual(pp.mapper.mapTokens([DecodedToken(word: "我很开心")]).shanghaiText, "我交关开心")
        XCTAssertEqual(pp.mapper.mapTokens([DecodedToken(word: "好得很")]).shanghaiText, "好得很")

        // Single-word 很 surfaces 相当 as a Shanghainese variant
        let henOut = pp.process(rimeCandidates: [RimeCandidateInput(text: "很", consumedRawLen: 3, isSentence: false)])
        XCTAssertEqual(henOut.first?.text, "交关")
        XCTAssertTrue(henOut.contains(where: { $0.text == "相当" && $0.kind == .variant }))

        // Classic everyday Shanghainese noun conversions
        XCTAssertEqual(pp.mapper.mapTokens([DecodedToken(word: "茄子")]).shanghaiText, "落苏")
        XCTAssertEqual(pp.mapper.mapTokens([DecodedToken(word: "鹅")]).shanghaiText, "白乌龟")
        XCTAssertEqual(pp.mapper.mapTokens([DecodedToken(word: "大白鹅")]).shanghaiText, "白乌龟")
        XCTAssertEqual(pp.mapper.mapTokens([DecodedToken(word: "老鼠")]).shanghaiText, "老虫")
        XCTAssertEqual(pp.mapper.mapTokens([DecodedToken(word: "青蛙")]).shanghaiText, "田鸡")
        XCTAssertEqual(pp.mapper.mapTokens([DecodedToken(word: "癞蛤蟆")]).shanghaiText, "癞团")
        XCTAssertEqual(pp.mapper.mapTokens([DecodedToken(word: "蚯蚓")]).shanghaiText, "曲蟮")
        XCTAssertEqual(pp.mapper.mapTokens([DecodedToken(word: "秋衣")]).shanghaiText, "棉毛衫")
        XCTAssertEqual(pp.mapper.mapTokens([DecodedToken(word: "秋裤")]).shanghaiText, "棉毛裤")
        XCTAssertEqual(pp.mapper.mapTokens([DecodedToken(word: "额头")]).shanghaiText, "额角头")
        XCTAssertEqual(pp.mapper.mapTokens([DecodedToken(word: "淤青")]).shanghaiText, "乌青")

        // Sentence-final question particle 吗 -> 伐 (while protecting 干吗 / 吗啡)
        XCTAssertEqual(pp.mapper.mapTokens([DecodedToken(word: "不是吗")]).shanghaiText, "勿是伐")
        XCTAssertEqual(pp.mapper.mapTokens([DecodedToken(word: "爱我吗")]).shanghaiText, "爱我伐")
        XCTAssertEqual(pp.mapper.mapTokens([DecodedToken(word: "安全吗")]).shanghaiText, "安全伐")
        XCTAssertEqual(pp.mapper.mapTokens([DecodedToken(word: "干吗")]).shanghaiText, "干吗")
        XCTAssertEqual(pp.mapper.mapTokens([DecodedToken(word: "吗啡")]).shanghaiText, "吗啡")

        // Direct `fa` input ranks 伐 above 发 (when Rime returns 发@0 ... 伐@4)
        let faInputs = [
            RimeCandidateInput(text: "发", consumedRawLen: 2, isSentence: false, baseScore: 120, rimeIndex: 0),
            RimeCandidateInput(text: "法", consumedRawLen: 2, isSentence: false, baseScore: 116, rimeIndex: 1),
            RimeCandidateInput(text: "罚", consumedRawLen: 2, isSentence: false, baseScore: 112, rimeIndex: 2),
            RimeCandidateInput(text: "乏", consumedRawLen: 2, isSentence: false, baseScore: 108, rimeIndex: 3),
            RimeCandidateInput(text: "伐", consumedRawLen: 2, isSentence: false, baseScore: 104, rimeIndex: 4),
        ]
        let faOut = pp.process(rimeCandidates: faInputs)
        XCTAssertEqual(faOut.first?.text, "伐")
        XCTAssertEqual(faOut.dropFirst().first?.text, "发")

        // 文白异读 fixes (incl. 哪能讲 kaon, 二十 nyi zeh, 大饼/大衣/大人 du, 自家 zy ka, 白色 beh vs 白相 bah)
        XCTAssertEqual(pp.mapper.annotateYahwe("哪能讲"), "na nen kaon")
        XCTAssertEqual(pp.mapper.annotateYahwe("讲"), "kaon")
        XCTAssertEqual(pp.mapper.annotateYahwe("二十"), "nyi zeh")
        XCTAssertEqual(pp.mapper.annotateYahwe("大饼"), "du pin")
        XCTAssertEqual(pp.mapper.annotateYahwe("大衣"), "du i")
        XCTAssertEqual(pp.mapper.annotateYahwe("自家"), "zy ka")
        XCTAssertEqual(pp.mapper.annotateYahwe("白色"), "beh seh")
        XCTAssertEqual(pp.mapper.annotateYahwe("白相"), "bah sian")
        XCTAssertEqual(pp.mapper.annotateYahwe("徐家汇"), "zi ka we")

        // X话 -> X闲话 & 可以 -> 会得 variant
        XCTAssertEqual(pp.mapper.mapTokens([DecodedToken(word: "苏州话")]).shanghaiText, "苏州闲话")
        XCTAssertEqual(pp.mapper.mapTokens([DecodedToken(word: "普通话")]).shanghaiText, "普通闲话")
        XCTAssertEqual(pp.mapper.mapTokens([DecodedToken(word: "广东话")]).shanghaiText, "广东闲话")
        let keyiOut = pp.process(rimeCandidates: [RimeCandidateInput(text: "可以", consumedRawLen: 4, isSentence: false)])
        XCTAssertTrue(keyiOut.contains(where: { $0.text == "会得" && $0.kind == .variant }))

        // 和/跟 -> 搭 before pronouns inside whole-sentence tokens
        XCTAssertEqual(pp.mapper.mapTokens([DecodedToken(word: "你们要和我们一起吗")]).shanghaiText, "倷要搭阿拉一道伐")
        XCTAssertEqual(pp.mapper.mapTokens([DecodedToken(word: "你们要跟我们一起吗")]).shanghaiText, "倷要搭阿拉一道伐")
        XCTAssertEqual(pp.mapper.mapTokens([DecodedToken(word: "和平")]).shanghaiText, "和平")

        // Runaway Rime completion (e.g. 16-char regulation matching 5-letter `hensp`) is demoted below normal hits
        let henspInputs = [
            RimeCandidateInput(text: "河南省评标专家和评标专家库管理办法", consumedRawLen: 5, isSentence: true, baseScore: 120, rimeIndex: 0),
            RimeCandidateInput(text: "横竖排", consumedRawLen: 5, isSentence: true, baseScore: 116, rimeIndex: 1),
            RimeCandidateInput(text: "很少", consumedRawLen: 5, isSentence: true, baseScore: 112, rimeIndex: 2),
        ]
        let henspOut = pp.process(rimeCandidates: henspInputs)
        XCTAssertNotEqual(henspOut.first?.text, "河南省评标专家和评标专家库管理法子")
        XCTAssertNotEqual(henspOut.first?.text, "河南省评标专家和评标专家库管理办法")
    }

    func testCustomOverrideAndAsyncPolisherHook() throws {
        let pp = try makeProcessor()
        pp.mapper.setCustomEntries([
            ShanghaiMapEntry(mandarin: "开心", word: "开心煞脱", yahwe: "khe shin saeh theh", weight: 100)
        ])
        let out = pp.process(rimeCandidates: [RimeCandidateInput(text: "开心", consumedRawLen: 6)])
        XCTAssertEqual(out.first?.text, "开心煞脱")

        let exp = expectation(description: "async polisher")
        pp.rewriter.setAsyncPolisher { text, done in done("润色：\(text)") }
        pp.rewriter.polishAsync("侬好") { result, source in
            XCTAssertEqual(result, "润色：侬好")
            XCTAssertEqual(source, "async-polisher")
            exp.fulfill()
        }
        waitForExpectations(timeout: 1.0)
    }
}
