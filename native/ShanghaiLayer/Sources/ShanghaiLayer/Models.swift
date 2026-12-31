import Foundation

/// Input method display/ranking mode.
public enum IMEMode: String, Codable, CaseIterable {
    case shanghai   // 沪语优先
    case mixed      // 沪普平衡
    case mandarin   // 纯普通话（仍保留吴语协会式沪语注音）
}

/// Candidate badge kind shown in the Ruby candidate bar.
public enum CandidateKind: String, Codable {
    case shanghai   // 沪
    case mandarin   // 普
    case variant    // 异
}

/// Five basic Chinese first-stroke categories (matches `rime/rime-stroke` codes h/s/p/n/z).
public enum FirstStroke: String, CaseIterable, Identifiable, Codable {
    case all  = ""
    case heng = "h" // 横 一
    case shu  = "s" // 竖 丨
    case pie  = "p" // 撇 丿
    case na   = "n" // 捺 丶
    case zhe  = "z" // 折 乛

    public var id: String { rawValue }

    public var label: String {
        switch self {
        case .all:  return "全部"
        case .heng: return "一"
        case .shu:  return "丨"
        case .pie:  return "丿"
        case .na:   return "丶"
        case .zhe:  return "乛"
        }
    }

    public var accessibilityName: String {
        switch self {
        case .all:  return "全部笔画"
        case .heng: return "横"
        case .shu:  return "竖"
        case .pie:  return "撇"
        case .na:   return "捺"
        case .zhe:  return "折"
        }
    }
}

/// A single Chinese character paired with its aligned Wu Association (yahwe) syllable
/// for Ruby furigana rendering above Hanzi.
public struct YahwePair: Equatable, Hashable, Codable {
    public let ch: String
    public let py: String

    public init(ch: String, py: String) {
        self.ch = ch
        self.py = py
    }
}

/// A curated Mandarin -> Shanghainese mapping record from SQLite.
public struct ShanghaiMapEntry: Equatable, Codable {
    public let mandarin: String
    public let word: String
    public let yahwe: String
    public let wugniu: String
    public let simple: String
    public let gloss: String
    public let variants: [String]
    public let weight: Int
    public let category: String

    public init(
        mandarin: String,
        word: String,
        yahwe: String = "",
        wugniu: String = "",
        simple: String = "",
        gloss: String = "",
        variants: [String] = [],
        weight: Int = 80,
        category: String = ""
    ) {
        self.mandarin = mandarin
        self.word = word
        self.yahwe = yahwe
        self.wugniu = wugniu
        self.simple = simple
        self.gloss = gloss
        self.variants = variants
        self.weight = weight
        self.category = category
    }
}

/// Trace item showing how a single span was mapped.
public struct MappingTraceItem: Equatable, Codable {
    public let source: String
    public let target: String
    public let yahwe: String
    public let wugniu: String
    public let wugniuPlain: String
    public let simple: String
    public let gloss: String
    public let variants: [String]
    public let changed: Bool

    public init(
        source: String,
        target: String,
        yahwe: String,
        wugniu: String,
        wugniuPlain: String,
        simple: String,
        gloss: String,
        variants: [String],
        changed: Bool
    ) {
        self.source = source
        self.target = target
        self.yahwe = yahwe
        self.wugniu = wugniu
        self.wugniuPlain = wugniuPlain
        self.simple = simple
        self.gloss = gloss
        self.variants = variants
        self.changed = changed
    }
}

/// Record of a V2 rewrite rule (including separable verbs 离合词) that fired.
public struct RewriteRuleHit: Equatable, Codable {
    public let id: String
    public let name: String
    public let note: String
    public let before: String
    public let after: String

    public init(id: String, name: String, note: String, before: String, after: String) {
        self.id = id
        self.name = name
        self.note = note
        self.before = before
        self.after = after
    }
}

/// A decoded token coming from headless librime (or a test fixture).
public struct DecodedToken: Equatable, Codable {
    public let word: String
    public let pinyin: String
    public let isShanghaiNative: Bool

    public init(word: String, pinyin: String = "", isShanghaiNative: Bool = false) {
        self.word = word
        self.pinyin = pinyin
        self.isShanghaiNative = isShanghaiNative
    }
}

/// Raw candidate produced by headless librime + librime-octagram.
public struct RimeCandidateInput: Equatable, Codable {
    public let text: String
    public let comment: String
    public let tokens: [DecodedToken]
    public let consumedRawLen: Int
    public let isSentence: Bool
    public let isAbbr: Bool
    public let baseScore: Double
    public let rimeIndex: Int

    public init(
        text: String,
        comment: String = "",
        tokens: [DecodedToken]? = nil,
        consumedRawLen: Int = 0,
        isSentence: Bool = true,
        isAbbr: Bool = false,
        baseScore: Double = 100.0,
        rimeIndex: Int = -1
    ) {
        self.text = text
        self.comment = comment
        self.tokens = tokens ?? [DecodedToken(word: text, pinyin: comment, isShanghaiNative: false)]
        self.consumedRawLen = consumedRawLen
        self.isSentence = isSentence
        self.isAbbr = isAbbr
        self.baseScore = baseScore
        self.rimeIndex = rimeIndex
    }
}

/// Final enriched candidate rendered by the native SwiftUI / UIKit Ruby UI.
public struct IMECandidate: Equatable, Codable {
    public let id: String
    public let text: String
    public let kind: CandidateKind
    public let sourceMandarin: String
    public let yahwe: String
    public let yahwePairs: [YahwePair]
    public let wugniu: String
    public let wugniuPlain: String
    public let simple: String
    public let gloss: String
    public let consumedRawLen: Int
    public let isSentence: Bool
    public let score: Double
    public let tips: [String]
    public let appliedRules: [RewriteRuleHit]
    public let trace: [MappingTraceItem]
    public let rimeIndex: Int

    public init(
        id: String,
        text: String,
        kind: CandidateKind,
        sourceMandarin: String,
        yahwe: String,
        yahwePairs: [YahwePair],
        wugniu: String,
        wugniuPlain: String,
        simple: String,
        gloss: String,
        consumedRawLen: Int,
        isSentence: Bool,
        score: Double,
        tips: [String] = [],
        appliedRules: [RewriteRuleHit] = [],
        trace: [MappingTraceItem] = [],
        rimeIndex: Int = -1
    ) {
        self.id = id
        self.text = text
        self.kind = kind
        self.sourceMandarin = sourceMandarin
        self.yahwe = yahwe
        self.yahwePairs = yahwePairs
        self.wugniu = wugniu
        self.wugniuPlain = wugniuPlain
        self.simple = simple
        self.gloss = gloss
        self.consumedRawLen = consumedRawLen
        self.isSentence = isSentence
        self.score = score
        self.tips = tips
        self.appliedRules = appliedRules
        self.trace = trace
        self.rimeIndex = rimeIndex
    }
}

/// Contextual next-word association shown when the composing buffer is empty.
public struct AssociationCandidate: Equatable, Codable {
    public let text: String
    public let yahwe: String
    public let yahwePairs: [YahwePair]
    public let kind: CandidateKind

    public init(text: String, yahwe: String, yahwePairs: [YahwePair], kind: CandidateKind) {
        self.text = text
        self.yahwe = yahwe
        self.yahwePairs = yahwePairs
        self.kind = kind
    }
}

/// Options controlling the Shanghainese post-processing layer.
public struct PostProcessorOptions: Equatable, Codable {
    public var mode: IMEMode
    public var enableRules: Bool
    public var enableMixedShInput: Bool
    public var maxCandidates: Int

    public init(
        mode: IMEMode = .shanghai,
        enableRules: Bool = true,
        enableMixedShInput: Bool = true,
        maxCandidates: Int = 28
    ) {
        self.mode = mode
        self.enableRules = enableRules
        self.enableMixedShInput = enableMixedShInput
        self.maxCandidates = maxCandidates
    }
}
