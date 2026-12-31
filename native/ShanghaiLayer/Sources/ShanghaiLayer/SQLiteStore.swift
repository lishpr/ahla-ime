import Foundation
import SQLite3

/// Errors thrown when opening the read-only Shanghainese SQLite database.
public enum SQLiteStoreError: Error, LocalizedError {
    case openFailed(path: String, message: String)
    case prepareFailed(sql: String, message: String)

    public var errorDescription: String? {
        switch self {
        case .openFailed(let path, let message):
            return "Failed to open SQLite database at \(path): \(message)"
        case .prepareFailed(let sql, let message):
            return "Failed to prepare SQL '\(sql)': \(message)"
        }
    }
}

private let SQLITE_TRANSIENT = unsafeBitCast(-1, to: sqlite3_destructor_type.self)

/// Zero-dependency, read-only C SQLite3 store backed by disk (~1.35 MB).
/// Keeps resident RAM well under the iOS Keyboard Extension Jetsam limit (~40-60 MB).
public final class SQLiteStore {
    private var db: OpaquePointer?

    private var stmtMap: OpaquePointer?
    private var stmtYahweChar: OpaquePointer?
    private var stmtYahweWord: OpaquePointer?
    private var stmtWugniuChar: OpaquePointer?
    private var stmtPlace: OpaquePointer?
    private var stmtNative: OpaquePointer?
    private var stmtAssoc: OpaquePointer?
    private var stmtBigram: OpaquePointer?
    private var stmtFirstStroke: OpaquePointer?

    public let maxMapKeyLen: Int
    public let maxYahweWordLen: Int

    public init(databaseURL: URL) throws {
        var handle: OpaquePointer?
        let flags = SQLITE_OPEN_READONLY | SQLITE_OPEN_NOMUTEX
        if sqlite3_open_v2(databaseURL.path, &handle, flags, nil) != SQLITE_OK {
            let msg = handle.map { String(cString: sqlite3_errmsg($0)) } ?? "unknown error"
            if let h = handle { sqlite3_close(h) }
            throw SQLiteStoreError.openFailed(path: databaseURL.path, message: msg)
        }
        self.db = handle

        // Tiny read-only page cache (~256 KB) for Jetsam safety
        sqlite3_exec(handle, "PRAGMA cache_size = -256;", nil, nil, nil)
        sqlite3_exec(handle, "PRAGMA temp_store = MEMORY;", nil, nil, nil)

        var mapLen = 6
        var yahweLen = 6
        var metaStmt: OpaquePointer?
        if sqlite3_prepare_v2(handle, "SELECT key, value FROM meta;", -1, &metaStmt, nil) == SQLITE_OK {
            while sqlite3_step(metaStmt) == SQLITE_ROW {
                let k = Self.columnText(metaStmt, 0)
                let v = Self.columnText(metaStmt, 1)
                if k == "max_map_key_len", let n = Int(v) { mapLen = max(1, n) }
                if k == "max_yahwe_word_len", let n = Int(v) { yahweLen = max(2, min(n, 8)) }
            }
            sqlite3_finalize(metaStmt)
        }
        self.maxMapKeyLen = mapLen
        self.maxYahweWordLen = yahweLen

        self.stmtMap = try Self.prepare(
            db: handle,
            sql: "SELECT mandarin, word, yahwe, wugniu, simple, gloss, variants_json, weight, category FROM shanghai_map WHERE mandarin = ? ORDER BY weight DESC;"
        )
        self.stmtYahweChar = try Self.prepare(
            db: handle,
            sql: "SELECT reading FROM yahwe_chars WHERE ch = ? LIMIT 1;"
        )
        self.stmtYahweWord = try Self.prepare(
            db: handle,
            sql: "SELECT reading FROM yahwe_words WHERE word = ? LIMIT 1;"
        )
        self.stmtWugniuChar = try Self.prepare(
            db: handle,
            sql: "SELECT reading FROM wugniu_chars WHERE ch = ? LIMIT 1;"
        )
        self.stmtPlace = try Self.prepare(
            db: handle,
            sql: "SELECT 1 FROM shanghai_places WHERE name = ? LIMIT 1;"
        )
        self.stmtNative = try Self.prepare(
            db: handle,
            sql: "SELECT 1 FROM shanghai_native WHERE word = ? LIMIT 1;"
        )
        self.stmtAssoc = try Self.prepare(
            db: handle,
            sql: "SELECT next_word FROM next_associations WHERE prev_word = ? ORDER BY ord ASC;"
        )
        self.stmtBigram = Self.prepareOptional(
            db: handle,
            sql: "SELECT score FROM bigram_lm WHERE pair = ? LIMIT 1;"
        )
        self.stmtFirstStroke = Self.prepareOptional(
            db: handle,
            sql: "SELECT stroke FROM char_first_stroke WHERE ch = ? LIMIT 1;"
        )
    }

    deinit {
        [stmtMap, stmtYahweChar, stmtYahweWord, stmtWugniuChar, stmtPlace, stmtNative, stmtAssoc, stmtBigram, stmtFirstStroke].forEach {
            if let s = $0 { sqlite3_finalize(s) }
        }
        if let handle = db {
            sqlite3_close(handle)
        }
    }

    // MARK: - Queries

    public func lookupMappings(for mandarin: String) -> [ShanghaiMapEntry] {
        guard let stmt = stmtMap else { return [] }
        defer { sqlite3_reset(stmt); sqlite3_clear_bindings(stmt) }

        Self.bindText(stmt, index: 1, value: mandarin)
        var results: [ShanghaiMapEntry] = []
        while sqlite3_step(stmt) == SQLITE_ROW {
            let variantsJSON = Self.columnText(stmt, 6)
            var variants: [String] = []
            if let data = variantsJSON.data(using: .utf8),
               let decoded = try? JSONDecoder().decode([String].self, from: data) {
                variants = decoded
            }
            results.append(
                ShanghaiMapEntry(
                    mandarin: Self.columnText(stmt, 0),
                    word: Self.columnText(stmt, 1),
                    yahwe: Self.columnText(stmt, 2),
                    wugniu: Self.columnText(stmt, 3),
                    simple: Self.columnText(stmt, 4),
                    gloss: Self.columnText(stmt, 5),
                    variants: variants,
                    weight: Int(sqlite3_column_int64(stmt, 7)),
                    category: Self.columnText(stmt, 8)
                )
            )
        }
        return results
    }

    public func yahweChar(_ ch: String) -> String? {
        return singleTextQuery(stmtYahweChar, key: ch)
    }

    public func yahweWord(_ word: String) -> String? {
        return singleTextQuery(stmtYahweWord, key: word)
    }

    public func wugniuChar(_ ch: String) -> String? {
        return singleTextQuery(stmtWugniuChar, key: ch)
    }

    public func isShanghaiPlace(_ name: String) -> Bool {
        return existsQuery(stmtPlace, key: name)
    }

    public func isShanghaiNative(_ word: String) -> Bool {
        return existsQuery(stmtNative, key: word)
    }

    public func associations(for prevWord: String) -> [String] {
        guard let stmt = stmtAssoc else { return [] }
        defer { sqlite3_reset(stmt); sqlite3_clear_bindings(stmt) }

        Self.bindText(stmt, index: 1, value: prevWord)
        var out: [String] = []
        while sqlite3_step(stmt) == SQLITE_ROW {
            out.append(Self.columnText(stmt, 0))
        }
        return out
    }

    /// Lookup MIT Pinyin2Hanzi char-level bigram transition score (`prev|next`).
    public func bigramScore(prev: Character, next: Character) -> Double {
        guard let stmt = stmtBigram else { return 0 }
        defer { sqlite3_reset(stmt); sqlite3_clear_bindings(stmt) }
        let key = "\(prev)\(next)"
        Self.bindText(stmt, index: 1, value: key)
        if sqlite3_step(stmt) == SQLITE_ROW {
            return sqlite3_column_double(stmt, 0)
        }
        return 0
    }

    /// Average char-boundary Pinyin2Hanzi bigram score across a candidate string.
    /// Used by `PostProcessor` as a lightweight reranker on top of `librime` candidates.
    public func sentenceBigramScore(_ text: String) -> Double {
        let chars = Array(text)
        guard chars.count >= 2, stmtBigram != nil else { return 0 }
        var total = 0.0
        for i in 0..<(chars.count - 1) {
            total += bigramScore(prev: chars[i], next: chars[i + 1])
        }
        return total / Double(chars.count - 1)
    }

    /// Lookup a character's first stroke code (`h`/`s`/`p`/`n`/`z` from `rime/rime-stroke`).
    public func firstStroke(for ch: Character) -> String? {
        return singleTextQuery(stmtFirstStroke, key: String(ch))
    }

    /// Check whether a candidate's first character matches the requested first stroke.
    public func matchesFirstStroke(_ text: String, stroke: FirstStroke) -> Bool {
        if stroke == .all { return true }
        guard let firstChar = text.first else { return false }
        return firstStroke(for: firstChar) == stroke.rawValue
    }

    public func metaValue(for key: String) -> String? {
        guard let handle = db else { return nil }
        var stmt: OpaquePointer?
        guard sqlite3_prepare_v2(handle, "SELECT value FROM meta WHERE key = ? LIMIT 1;", -1, &stmt, nil) == SQLITE_OK else {
            return nil
        }
        defer { sqlite3_finalize(stmt) }
        Self.bindText(stmt, index: 1, value: key)
        if sqlite3_step(stmt) == SQLITE_ROW {
            return Self.columnText(stmt, 0)
        }
        return nil
    }

    // MARK: - Helpers

    private func singleTextQuery(_ stmt: OpaquePointer?, key: String) -> String? {
        guard let stmt = stmt else { return nil }
        defer { sqlite3_reset(stmt); sqlite3_clear_bindings(stmt) }
        Self.bindText(stmt, index: 1, value: key)
        if sqlite3_step(stmt) == SQLITE_ROW {
            let val = Self.columnText(stmt, 0)
            return val.isEmpty ? nil : val
        }
        return nil
    }

    private func existsQuery(_ stmt: OpaquePointer?, key: String) -> Bool {
        guard let stmt = stmt else { return false }
        defer { sqlite3_reset(stmt); sqlite3_clear_bindings(stmt) }
        Self.bindText(stmt, index: 1, value: key)
        return sqlite3_step(stmt) == SQLITE_ROW
    }

    private static func prepare(db: OpaquePointer?, sql: String) throws -> OpaquePointer? {
        var stmt: OpaquePointer?
        if sqlite3_prepare_v2(db, sql, -1, &stmt, nil) != SQLITE_OK {
            let msg = db.map { String(cString: sqlite3_errmsg($0)) } ?? "unknown error"
            throw SQLiteStoreError.prepareFailed(sql: sql, message: msg)
        }
        return stmt
    }

    private static func prepareOptional(db: OpaquePointer?, sql: String) -> OpaquePointer? {
        var stmt: OpaquePointer?
        if sqlite3_prepare_v2(db, sql, -1, &stmt, nil) != SQLITE_OK {
            return nil
        }
        return stmt
    }

    private static func bindText(_ stmt: OpaquePointer?, index: Int32, value: String) {
        _ = value.withCString { cStr in
            sqlite3_bind_text(stmt, index, cStr, -1, SQLITE_TRANSIENT)
        }
    }

    private static func columnText(_ stmt: OpaquePointer?, _ col: Int32) -> String {
        guard let ptr = sqlite3_column_text(stmt, col) else { return "" }
        return String(cString: ptr)
    }
}
