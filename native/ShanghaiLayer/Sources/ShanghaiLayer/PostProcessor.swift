import Foundation

/// High-level post-processor for Route A:
/// Receives top-K Mandarin (or mixed Shanghainese) candidates from headless `librime`
/// + `librime-octagram`, applies `ShanghaiMapper` + `SentenceRewriter`, deduplicates,
/// ranks by mode & user commit frequency, and attaches aligned Wu Association (`yahwe`)
/// Ruby annotations to EVERY candidate (including pure Mandarin words!).
public final class PostProcessor {
    public let store: SQLiteStore
    public let mapper: ShanghaiMapper
    public let rewriter: SentenceRewriter
    public var options: PostProcessorOptions

    private var userBoosts: [String: Int] = [:]

    public init(
        store: SQLiteStore,
        mapper: ShanghaiMapper? = nil,
        rewriter: SentenceRewriter = SentenceRewriter(),
        options: PostProcessorOptions = PostProcessorOptions()
    ) {
        self.store = store
        self.mapper = mapper ?? ShanghaiMapper(store: store)
        self.rewriter = rewriter
        self.options = options
    }

    public convenience init(databaseURL: URL, options: PostProcessorOptions = PostProcessorOptions()) throws {
        let store = try SQLiteStore(databaseURL: databaseURL)
        self.init(store: store, options: options)
    }

    public func recordCommit(text: String) {
        userBoosts[text, default: 0] += 1
    }

    private func boost(for text: String) -> Double {
        guard let count = userBoosts[text], count > 0 else { return 0 }
        return min(3.0, log2(Double(count) + 1.0))
    }

    /// Transform headless `librime` candidates into enriched Ruby candidates.
    public func process(rimeCandidates: [RimeCandidateInput]) -> [IMECandidate] {
        var candidates: [IMECandidate] = []
        var seenIdx: [String: Int] = [:]

        func push(_ cand: IMECandidate) {
            let key = "\(cand.text)::\(cand.consumedRawLen)"
            if let existing = seenIdx[key] {
                let prev = candidates[existing]
                let preferNew =
                    cand.score > prev.score ||
                    (cand.score == prev.score && cand.kind == .shanghai && prev.kind != .shanghai)
                if preferNew {
                    candidates[existing] = cand
                }
                return
            }
            seenIdx[key] = candidates.count
            candidates.append(cand)
        }

        for (idx, rc) in rimeCandidates.enumerated() {
            // If user typed a native Shanghainese word directly (沪词混打) and toggle is on, mark it clearly.
            let isWholeNative = options.enableMixedShInput && store.isShanghaiNative(rc.text)
            let tokens: [DecodedToken]
            if isWholeNative && rc.tokens.count == 1 {
                tokens = [DecodedToken(word: rc.text, pinyin: rc.comment, isShanghaiNative: true)]
            } else {
                tokens = rc.tokens.map { t in
                    if options.enableMixedShInput && (t.isShanghaiNative || store.isShanghaiNative(t.word)) {
                        return DecodedToken(word: t.word, pinyin: t.pinyin, isShanghaiNative: true)
                    }
                    return t
                }
            }

            let rankDecay = Double(idx) * 2.0
            // Lightweight MIT Pinyin2Hanzi char-level 2-gram bonus to rerank close homophone sentences
            // (replaces the literary essay-bgw .gram model, saving 196 MB and avoiding written bias!).
            let bigramBonus = rc.isSentence ? (store.sentenceBigramScore(rc.text) * 1.4) : 0.0
            // Rime completion can match absurdly long entries (e.g. 16-char regulation on 5-letter `hensp`).
            // Since even pure initials abbrev produces at most 1 Hanzi per keystroke, demote runaway completions.
            let isRunawayCompletion = rc.consumedRawLen > 0 && rc.text.count > rc.consumedRawLen
            let completionPenalty = isRunawayCompletion ? -60.0 : 0.0
            let base = rc.baseScore - rankDecay + bigramBonus + completionPenalty

            if options.mode != .mandarin {
                let mapped = mapper.mapTokens(tokens, isAbbr: rc.isAbbr)
                let rewriteResult: (text: String, appliedRules: [RewriteRuleHit])
                if options.enableRules {
                    rewriteResult = rewriter.rewrite(mapped.shanghaiText)
                } else {
                    rewriteResult = (mapped.shanghaiText, [])
                }

                let changed = mapped.changedCount > 0 || !rewriteResult.appliedRules.isEmpty
                if changed {
                    let shText = rewriteResult.text
                    let shYahwe = (shText == mapped.shanghaiText) ? mapped.yahweText : mapper.annotateYahwe(shText)
                    let shPairs = mapper.annotateYahwePairs(shText)
                    let ruleNote = rewriteResult.appliedRules.isEmpty ? "" : "（已套用\(rewriteResult.appliedRules.count)条规则）"
                    let glossPrefix = rc.isAbbr ? "简拼 · " : ""
                    let isCoreShParticle = isWholeNative && ["伐", "侬", "搿", "侪", "勿", "覅"].contains(rc.text)
                    let modeBonus: Double
                    if options.mode == .shanghai {
                        // Core single-char Shanghainese words (e.g. 伐 for `fa`) need enough lift to beat
                        // 3.9M-weight Mandarin homophones like 发 at Rime rank 0.
                        modeBonus = isCoreShParticle ? 28.0 : 16.0
                    } else {
                        modeBonus = -2.0
                    }

                    push(
                        IMECandidate(
                            id: "sh-\(shText)-\(rc.text)-\(rc.consumedRawLen)",
                            text: shText,
                            kind: .shanghai,
                            sourceMandarin: mapped.mandarinText,
                            yahwe: shYahwe,
                            yahwePairs: shPairs,
                            wugniu: mapped.wugniuText,
                            wugniuPlain: mapped.wugniuPlainText,
                            simple: mapped.simpleText,
                            gloss: isWholeNative ? "沪词直输" : "\(glossPrefix)＝\(mapped.mandarinText)\(ruleNote)",
                            consumedRawLen: rc.consumedRawLen,
                            isSentence: rc.isSentence,
                            score: base + modeBonus + boost(for: shText) * 10.0,
                            tips: mapper.getYahweTips(for: shYahwe),
                            appliedRules: rewriteResult.appliedRules,
                            trace: mapped.trace,
                            rimeIndex: rc.rimeIndex
                        )
                    )

                    if shText != mapped.shanghaiText {
                        push(
                            IMECandidate(
                                id: "var-\(mapped.shanghaiText)-\(rc.consumedRawLen)",
                                text: mapped.shanghaiText,
                                kind: .variant,
                                sourceMandarin: mapped.mandarinText,
                                yahwe: mapped.yahweText,
                                yahwePairs: mapper.annotateYahwePairs(mapped.shanghaiText),
                                wugniu: mapped.wugniuText,
                                wugniuPlain: mapped.wugniuPlainText,
                                simple: mapped.simpleText,
                                gloss: "直换（＝\(mapped.mandarinText)）",
                                consumedRawLen: rc.consumedRawLen,
                                isSentence: rc.isSentence,
                                score: base + (options.mode == .shanghai ? -6.0 : -16.0),
                                tips: mapper.getYahweTips(for: mapped.yahweText),
                                trace: mapped.trace,
                                rimeIndex: rc.rimeIndex
                            )
                        )
                    }

                    // Surface up to 3 orthography variants for exact single-word lookups
                    if !rc.isSentence || rc.tokens.count == 1 {
                        for entry in mapper.lookup(rc.text).prefix(1) {
                            for v in entry.variants.prefix(3) where v != shText {
                                let vy = mapper.annotateYahwe(v)
                                push(
                                    IMECandidate(
                                        id: "v-\(rc.text)-\(v)",
                                        text: v,
                                        kind: .variant,
                                        sourceMandarin: rc.text,
                                        yahwe: vy.isEmpty ? entry.yahwe : vy,
                                        yahwePairs: mapper.annotateYahwePairs(v),
                                        wugniu: entry.wugniu,
                                        wugniuPlain: mapper.stripTones(entry.wugniu),
                                        simple: entry.simple,
                                        gloss: "异体（同“\(entry.word)”）",
                                        consumedRawLen: rc.consumedRawLen,
                                        isSentence: rc.isSentence,
                                        score: base - 4.0 + boost(for: v) * 8.0,
                                        tips: mapper.getYahweTips(for: vy),
                                        rimeIndex: rc.rimeIndex
                                    )
                                )
                            }
                        }
                    }
                }
            }

            // Always include the original Mandarin candidate — ALSO annotated with Shanghainese yahwe readings!
            let mYahwe = mapper.annotateYahwe(rc.text)
            let mPairs = mapper.annotateYahwePairs(rc.text)
            let mWugniu = mapper.annotateWugniu(rc.text)
            let mModeBonus = options.mode == .mandarin ? 18.0 : 0.0
            let hasShanghai = options.mode != .mandarin && candidates.contains(where: { $0.sourceMandarin == rc.text && $0.kind == .shanghai })

            // Surface variants for exact single-word entries whose primary form matches Mandarin (e.g. 可以 -> 会得)
            if options.mode != .mandarin && (!rc.isSentence || rc.tokens.count == 1) {
                for entry in mapper.lookup(rc.text).prefix(1) where entry.word == rc.text {
                    for v in entry.variants.prefix(3) where v != rc.text {
                        let vy = mapper.annotateYahwe(v)
                        push(
                            IMECandidate(
                                id: "v-\(rc.text)-\(v)",
                                text: v,
                                kind: .variant,
                                sourceMandarin: rc.text,
                                yahwe: vy.isEmpty ? entry.yahwe : vy,
                                yahwePairs: mapper.annotateYahwePairs(v),
                                wugniu: entry.wugniu,
                                wugniuPlain: mapper.stripTones(entry.wugniu),
                                simple: entry.simple,
                                gloss: "沪语备选（同“\(entry.word)”）",
                                consumedRawLen: rc.consumedRawLen,
                                isSentence: rc.isSentence,
                                score: base - 4.0 + boost(for: v) * 8.0,
                                tips: mapper.getYahweTips(for: vy),
                                rimeIndex: rc.rimeIndex
                            )
                        )
                    }
                }
            }

            push(
                IMECandidate(
                    id: "m-\(rc.text)-\(rc.consumedRawLen)",
                    text: rc.text,
                    kind: .mandarin,
                    sourceMandarin: rc.text,
                    yahwe: mYahwe,
                    yahwePairs: mPairs,
                    wugniu: mWugniu,
                    wugniuPlain: mapper.stripTones(mWugniu),
                    simple: "",
                    gloss: hasShanghai ? "普通话原词" : "",
                    consumedRawLen: rc.consumedRawLen,
                    isSentence: rc.isSentence,
                    score: base + mModeBonus + boost(for: rc.text) * 10.0,
                    tips: mapper.getYahweTips(for: mYahwe),
                    rimeIndex: rc.rimeIndex
                )
            )
        }

        candidates.sort { $0.score > $1.score }
        if candidates.count > options.maxCandidates {
            return Array(candidates.prefix(options.maxCandidates))
        }
        return candidates
    }

    /// Return contextual next-word associations after committing a word/phrase.
    public func getAssociations(for committedText: String) -> [AssociationCandidate] {
        guard !committedText.isEmpty else { return [] }
        let words = store.associations(for: committedText)
        let kind: CandidateKind = options.mode == .mandarin ? .mandarin : .shanghai
        return words.map { w in
            let y = mapper.annotateYahwe(w)
            return AssociationCandidate(
                text: w,
                yahwe: y,
                yahwePairs: mapper.annotateYahwePairs(w),
                kind: kind
            )
        }
    }
}
