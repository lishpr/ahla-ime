import { getFuzzySyllables } from './syllable.js';
import { VALID_SYLLABLES } from '../data/mandarin.js';
import { COLLOCATION_BOOSTS } from '../data/bigrams.js';

/**
 * Expand a syllable span into fuzzy candidates if fuzzy mode is enabled.
 * Keeps combinatorial expansion bounded for speed.
 * @param {string[]} slice
 * @param {boolean} fuzzy
 * @returns {string[][]}
 */
function expandSpan(slice, fuzzy) {
  if (!fuzzy || slice.length > 3) return [slice];
  /** @type {string[][]} */
  let combos = [[]];
  for (const s of slice) {
    const alts = getFuzzySyllables(s).slice(0, 2);
    const next = [];
    for (const prefix of combos) {
      for (const alt of alts) {
        next.push([...prefix, alt]);
        if (next.length >= 6) break;
      }
      if (next.length >= 6) break;
    }
    combos = next;
  }
  return combos;
}

/**
 * Log-frequency scoring calibrated for real corpus weights (rime-ice 8105 + base).
 * - Single chars in 8105 span ~1 .. 76,938,354 (log10 ~ 1.0 .. 7.89)
 * - Multi-char words in base span ~3,500 .. 19,260,817 (log10 ~ 3.54 .. 7.28)
 *
 * Longer lexical units receive a proportional bonus so real words like "假如"
 * and "不知道" naturally outscore fragmented single chars like "家+如" or "不+知+道",
 * while two ultra-common single chars can still beat a very rare junk word.
 *
 * @param {number} weight
 * @param {number} length
 * @param {number} userBoost
 * @returns {number}
 */
function scoreEntry(weight, length, userBoost = 0) {
  const safeW = Math.max(1, weight);
  const logW = Math.log10(safeW + 10);

  if (length === 1) {
    return logW - 2.5 + userBoost * 1.2;
  }

  const wordBias = 1.3 + Math.min(0.9, (length - 2) * 0.4);
  return (logW + wordBias) * length - 2.0 + userBoost * 1.5;
}

/**
 * Decode syllable array into:
 * 1. Top full sentence path(s) via DAG + DP
 * 2. Prefix word matches starting at index 0 (for partial selection)
 *
 * @param {string[]} syllables
 * @param {import('./trie.js').PinyinIndex} index
 * @param {{ fuzzy?: boolean, userDict?: import('./userDict.js').UserDict }} options
 */
export function decodeSyllables(syllables, index, options = {}) {
  const n = syllables.length;
  if (n === 0) {
    return { bestPath: [], altPaths: [], prefixMatches: [], dagEdges: [] };
  }

  const fuzzy = Boolean(options.fuzzy);
  const userDict = options.userDict;
  const extraIndex = options.extraIndex || null;
  const bigramLM = options.bigramLM || null;
  const maxSpan = Math.min(8, n);

  /** @type {Array<Array<{ start: number, end: number, word: string, pinyin: string, weight: number, score: number, isFuzzy?: boolean, isShanghaiNative?: boolean }>>} */
  const edgesFrom = Array.from({ length: n }, () => []);
  const dagEdges = [];

  for (let i = 0; i < n; i++) {
    for (let len = 1; len <= Math.min(maxSpan, n - i); len++) {
      const slice = syllables.slice(i, i + len);
      const hasIncomplete = slice.some((s) => !VALID_SYLLABLES.has(s));
      const combos = hasIncomplete ? [] : expandSpan(slice, fuzzy);
      const seenWords = new Set();

      // 0. Arbitrary mixed full-pinyin + initials lookup (e.g. "shijs" -> 实际上, "birs" -> 比如说, "jint"+"zhongw" -> 今天中午)
      if (hasIncomplete && len >= 2 && len <= 6) {
        if (extraIndex) {
          const shMixed = extraIndex.lookupMixedAbbr(slice, 4);
          for (const m of shMixed) {
            if (seenWords.has(m.word)) continue;
            seenWords.add(m.word);
            const boost = userDict ? userDict.getBoost(m.word) : 0;
            edgesFrom[i].push({
              start: i,
              end: i + len,
              word: m.word,
              pinyin: m.pinyin,
              weight: m.weight,
              score: scoreEntry(m.weight, len, boost) - 0.2,
              isFuzzy: false,
              isShanghaiNative: true,
            });
          }
        }
        const mMixed = index.lookupMixedAbbr(slice, 6);
        for (const m of mMixed) {
          if (seenWords.has(m.word)) continue;
          seenWords.add(m.word);
          const boost = userDict ? userDict.getBoost(m.word) : 0;
          edgesFrom[i].push({
            start: i,
            end: i + len,
            word: m.word,
            pinyin: m.pinyin,
            weight: m.weight,
            score: scoreEntry(m.weight, len, boost) - 0.6,
            isFuzzy: false,
            isShanghaiNative: false,
          });
        }
      }

      // 1. Optional Shanghainese-in-Mandarin-Pinyin overlay (沪词混打)
      if (extraIndex && !hasIncomplete) {
        const shMatches = extraIndex.lookupExact(slice);
        for (const m of shMatches.slice(0, 4)) {
          if (seenWords.has(m.word)) continue;
          seenWords.add(m.word);
          const boost = userDict ? userDict.getBoost(m.word) : 0;
          const edge = {
            start: i,
            end: i + len,
            word: m.word,
            pinyin: m.pinyin,
            weight: m.weight,
            score: scoreEntry(m.weight, len, boost) + 0.6,
            isFuzzy: false,
            isShanghaiNative: true,
          };
          edgesFrom[i].push(edge);
          dagEdges.push(edge);
        }
      }

      // 2. Main Mandarin dictionary lookup
      for (const combo of combos) {
        const matches = index.lookupExact(combo);
        const isExact = combo.join(' ') === slice.join(' ');
        const limit = len === 1 ? (isExact ? 10 : 4) : 5;
        for (const m of matches.slice(0, limit)) {
          if (seenWords.has(m.word)) continue;
          seenWords.add(m.word);
          const boost = userDict ? userDict.getBoost(m.word) : 0;
          const fuzzyPenalty = isExact ? 0 : 1.1;
          const edge = {
            start: i,
            end: i + len,
            word: m.word,
            pinyin: m.pinyin,
            weight: m.weight,
            score: scoreEntry(m.weight, len, boost) - fuzzyPenalty,
            isFuzzy: !isExact,
            isShanghaiNative: false,
          };
          edgesFrom[i].push(edge);
          if (len >= 2 || matches.length <= 2) {
            dagEdges.push(edge);
          }
        }
      }

      // IMPORTANT: Prefix fallback is ONLY allowed at the final syllable (i === n - 1),
      // never on a middle syllable (otherwise "ru" in "jiarushuo" falsely matches "软/ruan"!).
      if (len === 1 && i === n - 1 && edgesFrom[i].length === 0) {
        const tailMatches = index.lookupPrefix(slice[0], 4);
        for (const m of tailMatches) {
          if (m.syllables.length === 1) {
            edgesFrom[i].push({
              start: i,
              end: i + 1,
              word: m.word,
              pinyin: m.pinyin,
              weight: m.weight,
              score: scoreEntry(m.weight, 1, 0) - 2.0,
            });
          }
        }
      }
    }
  }

  // Forward DP keeping top-K paths per position
  const K = 4;
  /** @type {Array<Array<{ score: number, tokens: any[] }>>} */
  const dp = Array.from({ length: n + 1 }, () => []);
  dp[0] = [{ score: 0, tokens: [] }];

  for (let i = 0; i < n; i++) {
    if (dp[i].length === 0) {
      dp[i].push({
        score: -5,
        tokens: [{ start: i, end: i + 1, word: syllables[i], pinyin: syllables[i], weight: 0, score: -5, fallback: true }],
      });
    }

    const outgoing = edgesFrom[i];
    if (outgoing.length === 0) {
      const next = dp[i + 1];
      for (const path of dp[i]) {
        next.push({
          score: path.score - 4,
          tokens: [...path.tokens, { start: i, end: i + 1, word: syllables[i], pinyin: syllables[i], weight: 0, score: -4, fallback: true }],
        });
      }
      next.sort((a, b) => b.score - a.score);
      dp[i + 1] = next.slice(0, K);
      continue;
    }

    for (const edge of outgoing) {
      const bucket = dp[edge.end];
      const nextFirstChar = edge.word[0];
      for (const path of dp[i]) {
        const prevWord = path.tokens.length > 0 ? path.tokens[path.tokens.length - 1].word : '';
        let bigramBoost = 0;
        if (prevWord) {
          const manual = COLLOCATION_BOOSTS[`${prevWord}|${edge.word}`] || 0;
          const prevLastChar = prevWord[prevWord.length - 1];
          const statScore = bigramLM ? (bigramLM.get(prevLastChar + nextFirstChar) || 0) : 0;
          // Combine statistical character-boundary 2-gram LM with curated spoken collocations
          bigramBoost = manual + statScore * 1.15;
        }
        bucket.push({
          score: path.score + edge.score + bigramBoost,
          tokens: [...path.tokens, edge],
        });
      }
    }

    // Prune dp[i + 1] and later positions only after all incoming edges?
    // Actually prune bucket after each outgoing edge if huge so decoding stays <1ms
    for (let j = i + 1; j <= Math.min(n, i + maxSpan); j++) {
      const bucket = dp[j];
      if (bucket.length <= K * 2) continue;
      bucket.sort((a, b) => b.score - a.score);
      const unique = [];
      const seenText = new Set();
      for (const p of bucket) {
        const text = p.tokens.map((t) => t.word).join('');
        if (seenText.has(text)) continue;
        seenText.add(text);
        unique.push(p);
        if (unique.length >= K) break;
      }
      dp[j] = unique;
    }
  }

  const finalBucket = dp[n].sort((a, b) => b.score - a.score);
  const paths = [];
  const seenFinal = new Set();
  for (const p of finalBucket) {
    const text = p.tokens.map((t) => t.word).join('');
    if (seenFinal.has(text)) continue;
    seenFinal.add(text);
    paths.push(p);
    if (paths.length >= K) break;
  }

  const bestPath = paths[0]?.tokens || [];
  const altPaths = paths.slice(1).map((p) => p.tokens);

  const prefixMatches = [...edgesFrom[0]].sort((a, b) => {
    if (b.end !== a.end) return b.end - a.end;
    return b.score - a.score;
  });

  return { bestPath, altPaths, prefixMatches, dagEdges };
}
