/**
 * Fast indices for large (150k+) Mandarin dictionaries:
 * 1. Exact syllable-sequence Map (for O(1) DAG sentence decoding)
 * 2. Initial-abbreviation Map (for 简拼 like "wzd", "jrs", "nh", "shh")
 * 3. First-2-char compact-pinyin bucket (for <0.1ms mid-keystroke prefix completion)
 */

const MAX_ABBR_PER_KEY = 18;
const MAX_EXACT_PER_KEY = 12;

/**
 * Parse a compiled TSV string ("word\tpinyin\tweight\n") into entry tuples.
 * @param {string} tsvText
 * @returns {Array<[string, string, number]>}
 */
export function parseMandarinTSV(tsvText) {
  const lines = tsvText.split(/\r?\n/);
  const entries = [];
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    if (!line) continue;
    const t1 = line.indexOf('\t');
    if (t1 === -1) continue;
    const t2 = line.indexOf('\t', t1 + 1);
    if (t2 === -1) continue;
    const word = line.slice(0, t1);
    const pinyin = line.slice(t1 + 1, t2);
    const weight = Number(line.slice(t2 + 1)) || 0;
    entries.push([word, pinyin, weight]);
  }
  return entries;
}

export class PinyinIndex {
  /**
   * @param {Array<[string, string, number]>} entries
   */
  constructor(entries) {
    /** @type {Map<string, Array<{ word: string, pinyin: string, syllables: string[], weight: number }>>} */
    this.bySyllables = new Map();
    /** @type {Map<string, Array<{ word: string, pinyin: string, syllables: string[], weight: number }>>} */
    this.byAbbr = new Map();
    /** @type {Map<string, Array<{ compact: string, word: string, pinyin: string, syllables: string[], weight: number }>>} */
    this.byFirst2 = new Map();
    this.entryCount = 0;

    // Sort descending by weight once so buckets stay naturally ordered without re-sorting 150k lists
    const seen = new Set();
    const sorted = [...entries].sort((a, b) => b[2] - a[2]);

    for (let i = 0; i < sorted.length; i++) {
      const [word, rawPy, weight] = sorted[i];
      const pinyin = rawPy.trim().toLowerCase();
      const dedupeKey = `${word}\t${pinyin}`;
      if (seen.has(dedupeKey)) continue;
      seen.add(dedupeKey);

      const syllables = pinyin.split(' ');
      const entry = { word, pinyin, syllables, weight };
      this.entryCount += 1;

      // 1. Exact syllable sequence
      let exactList = this.bySyllables.get(pinyin);
      if (!exactList) {
        exactList = [];
        this.bySyllables.set(pinyin, exactList);
      }
      if (exactList.length < MAX_EXACT_PER_KEY) {
        exactList.push(entry);
      }

      // 2. Initial abbreviation (简拼), e.g., "jrs" -> "假如说", "wzd" -> "我知道"
      if (syllables.length >= 2 && syllables.length <= 6) {
        const abbr = syllables.map((s) => s[0]).join('');
        let abbrList = this.byAbbr.get(abbr);
        if (!abbrList) {
          abbrList = [];
          this.byAbbr.set(abbr, abbrList);
        }
        if (abbrList.length < MAX_ABBR_PER_KEY) {
          abbrList.push(entry);
        }
      }

      // 3. First-2-char prefix bucket for fast mid-keystroke completion
      const compact = syllables.join('');
      if (compact.length >= 2) {
        const prefix2 = compact.slice(0, 2);
        let bucket = this.byFirst2.get(prefix2);
        if (!bucket) {
          bucket = [];
          this.byFirst2.set(prefix2, bucket);
        }
        if (bucket.length < 400) {
          bucket.push({ ...entry, compact });
        }
      }
    }
  }

  /**
   * Lookup exact syllable slice.
   * @param {string[]} syllables
   */
  lookupExact(syllables) {
    return this.bySyllables.get(syllables.join(' ')) || [];
  }

  /**
   * Lookup by initial abbreviation (简拼), e.g., "nh" -> 你好, "jrs" -> 假如说.
   * @param {string} abbr
   * @param {number} limit
   */
  lookupAbbr(abbr, limit = 10) {
    const exact = this.byAbbr.get(abbr);
    if (!exact) return [];
    return exact.slice(0, limit);
  }

  /**
   * Mixed full+initial lookup, supporting ANY combination of full syllables and
   * single-letter / zh,ch,sh initials at ANY position!
   * Examples:
   *   ["shi", "j", "s"]   -> "实际上"
   *   ["bi", "r", "s"]    -> "比如说"
   *   ["jin", "t"]        -> "今天"
   *   ["zhong", "w"]      -> "中午"
   *   ["ni", "h"]         -> "你好"
   * @param {string[]} syllables
   * @param {number} limit
   */
  lookupMixedAbbr(syllables, limit = 8) {
    if (syllables.length < 2 || syllables.length > 6) return [];
    const abbr = syllables.map((s) => s[0]).join('');
    const candidates = this.byAbbr.get(abbr);
    if (!candidates) return [];
    const out = [];
    for (const c of candidates) {
      if (c.syllables.length !== syllables.length) continue;
      let ok = true;
      for (let i = 0; i < syllables.length; i++) {
        if (!c.syllables[i].startsWith(syllables[i])) {
          ok = false;
          break;
        }
      }
      if (ok) {
        out.push(c);
        if (out.length >= limit) break;
      }
    }
    return out;
  }

  /**
   * Fast lookup of entries whose compact pinyin starts with prefix.
   * @param {string} compactPrefix
   * @param {number} limit
   */
  lookupPrefix(compactPrefix, limit = 6) {
    if (compactPrefix.length < 2) return [];
    const bucket = this.byFirst2.get(compactPrefix.slice(0, 2));
    if (!bucket) return [];
    const results = [];
    for (const entry of bucket) {
      if (entry.compact.startsWith(compactPrefix) && entry.compact.length > compactPrefix.length) {
        results.push(entry);
        if (results.length >= limit) break;
      }
    }
    return results;
  }
}
