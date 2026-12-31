import { VALID_SYLLABLES } from '../data/mandarin.js';

const ALL_SYLLABLES = Array.from(VALID_SYLLABLES);

/**
 * Normalize raw keyboard buffer into lowercase pinyin letters + apostrophe separators.
 * Maps 'ü' to 'v' for convenience.
 * @param {string} raw
 * @returns {string}
 */
export function normalizePinyin(raw) {
  return raw
    .toLowerCase()
    .replace(/ü/g, 'v')
    .replace(/[^a-z']/g, '');
}

/**
 * Check if a string is a valid prefix of at least one Mandarin syllable.
 * @param {string} part
 * @returns {boolean}
 */
export function isSyllablePrefix(part) {
  if (!part) return false;
  return ALL_SYLLABLES.some((s) => s.startsWith(part));
}

const VALID_INITIALS = new Set([
  'b', 'p', 'm', 'f', 'd', 't', 'n', 'l',
  'g', 'k', 'h', 'j', 'q', 'x',
  'zh', 'ch', 'sh', 'r', 'z', 'c', 's',
  'y', 'w', 'a', 'e', 'o',
]);

/**
 * Segment a single continuous chunk (no apostrophes) into syllables using DP.
 * Supports:
 *   - Full valid Mandarin syllables (preferred, lowest cost)
 *   - Arbitrary mixed full-pinyin + initials anywhere inside the chunk
 *     (e.g. "shijs" -> ["shi","j","s"], "birs" -> ["bi","r","s"],
 *      "jintzhongw" -> ["jin","t","zhong","w"])
 *   - Trailing incomplete syllable prefixes (e.g. "zhid" -> ["zhi","d"])
 *
 * Also avoids splitting CV+CV words like "renao" into "ren'ao" (prefers "re'nao"!).
 *
 * @param {string} chunk
 * @returns {{ syllables: string[], isPartialTail: boolean, isAbbrFallback: boolean, hasMixedInitial: boolean }}
 */
function segmentChunk(chunk) {
  const n = chunk.length;
  if (n === 0) {
    return { syllables: [], isPartialTail: false, isAbbrFallback: false, hasMixedInitial: false };
  }

  // Fast path: if the whole chunk is 2..6 pure consonants (e.g. "wzd", "bzd", "jrs", "shh"),
  // treat it directly as pure initial abbreviation (简拼) without over-splitting.
  const hasAnyVowel = /[aeiou]/.test(chunk);
  if (!hasAnyVowel && n >= 2 && n <= 8) {
    return {
      syllables: chunk.split(''),
      isPartialTail: true,
      isAbbrFallback: true,
      hasMixedInitial: false,
    };
  }

  /** @type {Array<{ score: number, prev: number, syl: string, partial: boolean, isInit: boolean } | null>} */
  const dp = new Array(n + 1).fill(null);
  dp[0] = { score: 0, prev: -1, syl: '', partial: false, isInit: false };

  for (let i = 0; i < n; i++) {
    const cur = dp[i];
    if (!cur) continue;

    const maxLen = Math.min(6, n - i);
    for (let len = 1; len <= maxLen; len++) {
      const part = chunk.slice(i, i + len);
      const isFull = VALID_SYLLABLES.has(part);
      const isInitial = !isFull && VALID_INITIALS.has(part);
      const isEndPartial = !isFull && !isInitial && i + len === n && isSyllablePrefix(part);

      if (!isFull && !isInitial && !isEndPartial) continue;

      let stepScore;
      let partial = false;
      if (isFull) {
        stepScore = 10 - len * 0.8;
        // Prefer consonant-initial syllables over bare vowel splits inside words
        // (fixes "renao" -> "re'nao" [热闹] instead of "ren'ao" [人傲]!)
        if (i > 0 && /^[aeiou]/.test(part) && chunk[i - 1] === 'n') {
          stepScore += 1.2;
        }
        if (len === 1 && n > 1) {
          stepScore += 4.5;
        }
      } else if (isInitial) {
        // Interior or trailing initial consonant (e.g. "j","s" in "shijs", "t","w" in "jintzhongw")
        // Allow freely, with higher cost than full syllables so valid full pinyin always wins.
        stepScore = len === 2 ? 15.5 : 17.5;
        partial = true;
      } else {
        stepScore = 16;
        partial = true;
      }

      const nextScore = cur.score + stepScore;
      const existing = dp[i + len];
      if (!existing || nextScore < existing.score) {
        dp[i + len] = { score: nextScore, prev: i, syl: part, partial, isInit: isInitial };
      }
    }
  }

  if (dp[n]) {
    const syllables = [];
    const partialFlags = [];
    let isPartialTail = false;
    let idx = n;
    while (idx > 0) {
      const node = dp[idx];
      if (!node) break;
      syllables.push(node.syl);
      partialFlags.push(node.partial);
      if (idx === n && node.partial) isPartialTail = true;
      idx = node.prev;
    }
    syllables.reverse();
    partialFlags.reverse();

    const allPartial = partialFlags.every(Boolean);
    const hasMixedInitial = !allPartial && partialFlags.some(Boolean);

    return {
      syllables,
      isPartialTail,
      isAbbrFallback: allPartial && syllables.length >= 2,
      hasMixedInitial,
    };
  }

  // Ultimate fallback
  return {
    syllables: chunk.split(''),
    isPartialTail: true,
    isAbbrFallback: true,
    hasMixedInitial: false,
  };
}

/**
 * Segment a full pinyin input (may contain explicit apostrophes).
 * @param {string} raw
 */
export function segmentPinyin(raw) {
  const cleaned = normalizePinyin(raw);
  if (!cleaned) {
    return {
      cleaned: '',
      syllables: [],
      spans: [],
      isPartialTail: false,
      isAbbrFallback: false,
      hasMixedInitial: false,
    };
  }

  const syllables = [];
  const spans = [];
  let isPartialTail = false;
  let isAbbrFallback = false;
  let hasMixedInitial = false;

  let cursor = 0;
  while (cursor < cleaned.length) {
    if (cleaned[cursor] === "'") {
      cursor += 1;
      continue;
    }
    let end = cursor;
    while (end < cleaned.length && cleaned[end] !== "'") {
      end += 1;
    }
    const chunk = cleaned.slice(cursor, end);
    const seg = segmentChunk(chunk);
    let localPos = cursor;
    for (const s of seg.syllables) {
      syllables.push(s);
      spans.push({ start: localPos, end: localPos + s.length });
      localPos += s.length;
    }
    if (end === cleaned.length) {
      isPartialTail = seg.isPartialTail;
    }
    if (seg.isAbbrFallback) {
      isAbbrFallback = true;
    }
    if (seg.hasMixedInitial) {
      hasMixedInitial = true;
    }
    cursor = end;
  }

  return { cleaned, syllables, spans, isPartialTail, isAbbrFallback, hasMixedInitial };
}

/**
 * Compute fuzzy pinyin alternatives for a syllable when fuzzy mode is enabled.
 * Tailored for Shanghai-accented Mandarin: focuses strictly on `in/ing` and `en/eng`
 * (avoiding noisy z/zh, c/ch, s/sh, an/ang false positives).
 * @param {string} syl
 * @returns {string[]}
 */
export function getFuzzySyllables(syl) {
  const results = new Set([syl]);

  if (syl.endsWith('eng')) results.add(syl.slice(0, -1));
  else if (syl.endsWith('en')) results.add(syl + 'g');
  else if (syl.endsWith('ing')) results.add(syl.slice(0, -1));
  else if (syl.endsWith('in')) results.add(syl + 'g');

  return Array.from(results).filter((s) => VALID_SYLLABLES.has(s) || s === syl);
}
