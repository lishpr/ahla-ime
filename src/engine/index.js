import { MANDARIN_WORDS } from '../data/mandarin.js';
import { SHANGHAI_MAP } from '../data/shanghai_map.js';
import { SHANGHAI_NATIVE_WORDS } from '../data/shanghai_pinyin.js';
import { SHANGHAI_AUTO_WORDS } from '../data/shanghai_auto_pinyin.js';
import { SHENHUA_WORDS } from '../data/shenhua.js';
import { SHANGHAI_PLACES } from '../data/shanghai_places.js';
import { NEXT_WORD_ASSOCIATIONS } from '../data/bigrams.js';
import { segmentPinyin } from './syllable.js';
import { PinyinIndex, parseMandarinTSV } from './trie.js';
import { decodeSyllables } from './decoder.js';
import { ShanghaiMapper, parsePairTSV, stripTones } from './mapper.js';
import { SentenceRewriter } from './rewriter.js';
import { UserDict } from './userDict.js';

/**
 * Main Shanghai IME Engine (pure JS, zero DOM dependency).
 * Supports both instant compact built-in lexicon and large open-source TSV dicts
 * (e.g. rime-ice 158k+ Mandarin entries & rime-wugniu_zaonhe single-char readings).
 */
export class ShanghaiIME {
  constructor(options = {}) {
    this.options = {
      mode: 'shanghai', // 'shanghai' | 'mixed' | 'mandarin'
      enableRules: true,
      enableAbbr: true,
      enableMixedShInput: true, // 沪词混打：支持直接用普通话拼音打伊拉、差头、白相、伐等
      fuzzy: true,
      maxCandidates: 28,
      ...options,
    };

    this.index = new PinyinIndex([...MANDARIN_WORDS, ...SHENHUA_WORDS, ...SHANGHAI_PLACES]);
    this.shanghaiIndex = new PinyinIndex([...SHANGHAI_NATIVE_WORDS, ...SHANGHAI_AUTO_WORDS]);
    /** @type {Map<string, number> | null} */
    this.bigramLM = null;
    this.dictSource = 'compact-demo';
    this.userDict = new UserDict();
    this.baseShanghaiMap = SHANGHAI_MAP;
    this.mapper = new ShanghaiMapper([...this.userDict.customEntries, ...this.baseShanghaiMap]);
    this.rewriter = new SentenceRewriter();
  }

  /**
   * Load compiled open-source TSV dictionaries and optional 2-gram language model at runtime.
   * @param {string} mandarinTSV
   * @param {string} wugniuTSV
   * @param {string} yahweCharsTSV
   * @param {string} yahweWordsTSV
   * @param {string} bigramLMTSV
   */
  loadOpenSourceDicts(mandarinTSV, wugniuTSV = '', yahweCharsTSV = '', yahweWordsTSV = '', bigramLMTSV = '') {
    const entries = parseMandarinTSV(mandarinTSV);
    if (entries.length > 0) {
      const commonSeparable = [
        ['睡了个觉', 'shui le ge jiao', 220000],
        ['洗了个澡', 'xi le ge zao', 220000],
        ['洗完澡', 'xi wan zao', 220000],
        ['摔了一跤', 'shuai le yi jiao', 220000],
        ['打了个车', 'da le ge che', 220000],
        ['理了个发', 'li le ge fa', 200000],
      ];
      this.index = new PinyinIndex([...entries, ...SHENHUA_WORDS, ...SHANGHAI_PLACES, ...commonSeparable]);
      this.dictSource = 'rime-ice + yahwe + 2-gram LM';
    }
    if (wugniuTSV) {
      this.mapper.setWugniuChars(parsePairTSV(wugniuTSV));
    }
    if (yahweCharsTSV || yahweWordsTSV) {
      this.mapper.setYahweDicts(
        yahweCharsTSV ? parsePairTSV(yahweCharsTSV) : new Map(),
        yahweWordsTSV ? parsePairTSV(yahweWordsTSV) : new Map(),
      );
    }
    if (bigramLMTSV) {
      const lm = new Map();
      const lines = bigramLMTSV.split(/\r?\n/);
      for (let i = 0; i < lines.length; i++) {
        const line = lines[i];
        if (!line) continue;
        const tab = line.indexOf('\t');
        if (tab === -1) continue;
        lm.set(line.slice(0, tab), Number(line.slice(tab + 1)) / 100);
      }
      this.bigramLM = lm;
    }
  }

  getStats() {
    return {
      dictSource: this.dictSource,
      mandarinCount: this.index.entryCount,
      shenhuaCount: SHENHUA_WORDS.length,
      placesCount: SHANGHAI_PLACES.length,
      shanghaiMapCount: this.getAllMappings().length,
      wugniuCharCount: this.mapper.wugniuChars.size,
      yahweCharCount: this.mapper.yahweChars.size,
      yahweWordCount: this.mapper.yahweWords.size,
      bigramCount: this.bigramLM ? this.bigramLM.size : 0,
      ruleCount: this.rewriter.rules.length,
    };
  }

  setOptions(partial) {
    this.options = { ...this.options, ...partial };
  }

  addCustomEntry(entry) {
    const saved = this.userDict.upsertCustom(entry);
    this.mapper.load([...this.userDict.customEntries, ...this.baseShanghaiMap]);
    return saved;
  }

  removeCustomEntry(mandarin, word) {
    this.userDict.removeCustom(mandarin, word);
    this.mapper.load([...this.userDict.customEntries, ...this.baseShanghaiMap]);
  }

  getAllMappings() {
    return [...this.userDict.customEntries, ...this.baseShanghaiMap];
  }

  /**
   * Return contextual next-word associations after committing a word/phrase.
   * @param {string} committedText
   * @returns {Array<{ text: string, yahwe: string, type: 'shanghai' | 'mandarin' }>}
   */
  getAssociations(committedText) {
    if (!committedText) return [];
    const list = NEXT_WORD_ASSOCIATIONS[committedText];
    if (!list || list.length === 0) return [];
    return list.map((word) => ({
      text: word,
      yahwe: this.mapper.annotateYahwe(word),
      type: this.options.mode === 'mandarin' ? 'mandarin' : 'shanghai',
    }));
  }

  /**
   * Compose candidates from the current raw pinyin buffer.
   * @param {string} rawInput
   */
  compose(rawInput) {
    const startedAt = typeof performance !== 'undefined' ? performance.now() : Date.now();
    const seg = segmentPinyin(rawInput);

    if (!seg.cleaned) {
      return {
        raw: rawInput,
        cleaned: '',
        syllables: [],
        displayPinyin: '',
        candidates: [],
        debug: { latencyMs: 0, mandarinBest: '', trace: [], appliedRules: [] },
      };
    }

    const displayPinyin = seg.syllables.join("'");
    const candidates = [];
    /** @type {Map<string, number>} */
    const seenIdx = new Map();

    // Deduplicate identical (text, consumedRawLen) cleanly:
    // keep the higher-scoring entry (or prefer 'shanghai' over 'mandarin' on tie)
    const pushCand = (cand) => {
      const key = `${cand.text}::${cand.consumedRawLen}`;
      const existingIdx = seenIdx.get(key);
      if (existingIdx !== undefined) {
        const prev = candidates[existingIdx];
        const preferNew =
          cand.score > prev.score ||
          (cand.score === prev.score && cand.type === 'shanghai' && prev.type !== 'shanghai');
        if (preferNew) {
          candidates[existingIdx] = cand;
        }
        return;
      }
      seenIdx.set(key, candidates.length);
      candidates.push(cand);
    };

    const addMappedPair = (word, pinyin, consumedRawLen, baseScore, glossPrefix = '', isAbbr = false) => {
      if (this.options.mode !== 'mandarin') {
        const mapped = this.mapper.mapTokens([{ start: 0, end: 1, word, pinyin }], { isAbbr });
        if (mapped.changedCount > 0) {
          const boost = this.userDict.getBoost(mapped.shanghaiText);
          pushCand({
            id: `sh-${mapped.shanghaiText}-${word}-${consumedRawLen}`,
            text: mapped.shanghaiText,
            type: 'shanghai',
            sourceMandarin: word,
            yahwe: mapped.yahweText,
            wugniu: mapped.wugniuText,
            wugniuPlain: mapped.wugniuPlainText,
            simple: mapped.simpleText,
            gloss: `${glossPrefix ? glossPrefix + ' · ' : ''}＝${word}`,
            consumedRawLen,
            consumedSyllables: seg.syllables.length,
            isSentence: true,
            score: baseScore + boost * 10 + (this.options.mode === 'shanghai' ? 12 : -2),
          });
        }
      }
      const mBoost = this.userDict.getBoost(word);
      const mYahwe = this.mapper.annotateYahwe(word);
      const mWu = this.mapper.annotateWugniu(word);
      pushCand({
        id: `m-${word}-${consumedRawLen}`,
        text: word,
        type: 'mandarin',
        sourceMandarin: word,
        yahwe: mYahwe,
        wugniu: mWu,
        wugniuPlain: stripTones(mWu),
        simple: '',
        gloss: glossPrefix ? `${glossPrefix} · ${pinyin}` : pinyin,
        consumedRawLen,
        consumedSyllables: seg.syllables.length,
        isSentence: true,
        score: baseScore - 4 + mBoost * 10 + (this.options.mode === 'mandarin' ? 18 : 0),
      });
    };

    let debugTrace = [];
    let debugRules = [];
    let debugMandarinBest = '';

    // 1. Initial-abbreviation matching (简拼):
    //    - Primary when pure consonants (e.g. "wzd", "jrs", "nh", "shh", "bzd")
    //    - Secondary mixed matching (e.g. "nih" -> "你好/侬好", "woz" -> "我知道/我晓得")
    //    - Also check exact 2..5 letter abbr even if accidentally valid syllables (e.g. "sm" -> "什么")
    if (this.options.enableAbbr && !seg.cleaned.includes("'")) {
      if (seg.isAbbrFallback && seg.cleaned.length >= 2) {
        const abbrMatches = this.index.lookupAbbr(seg.cleaned, 12);
        abbrMatches.forEach((m, i) => {
          addMappedPair(m.word, m.pinyin, seg.cleaned.length, 108 - i * 1.5, '简拼', true);
        });
      } else if (seg.hasMixedInitial || (seg.isPartialTail && seg.syllables.length >= 2)) {
        const mixed = this.index.lookupMixedAbbr(seg.syllables, 8);
        mixed.forEach((m, i) => {
          addMappedPair(m.word, m.pinyin, seg.cleaned.length, 106 - i * 1.5, '混拼', true);
        });
      } else if (seg.cleaned.length >= 2 && seg.cleaned.length <= 5) {
        const bonusAbbr = this.index.lookupAbbr(seg.cleaned, 4);
        bonusAbbr.forEach((m, i) => {
          addMappedPair(m.word, m.pinyin, seg.cleaned.length, 74 - i * 2, '简拼', true);
        });
      }
    }

    // 2. Standard DAG sentence decoding (skip when pure initial-abbreviation fallback like "wzd")
    const extraIndex = (this.options.mode !== 'mandarin' && this.options.enableMixedShInput)
      ? this.shanghaiIndex
      : null;
    const decoded = seg.isAbbrFallback
      ? { bestPath: [], altPaths: [], prefixMatches: [], dagEdges: [] }
      : decodeSyllables(seg.syllables, this.index, {
          fuzzy: this.options.fuzzy,
          userDict: this.userDict,
          extraIndex,
          bigramLM: this.bigramLM,
        });

    if (decoded.bestPath.length > 0) {
      const hasFallbackLetter = decoded.bestPath.some((t) => t.fallback);
      const mapped = this.mapper.mapTokens(decoded.bestPath);
      debugMandarinBest = mapped.mandarinText;
      debugTrace = mapped.trace;

      const ruleResult = this.options.enableRules
        ? this.rewriter.rewrite(mapped.shanghaiText)
        : { text: mapped.shanghaiText, appliedRules: [] };
      debugRules = ruleResult.appliedRules;

      const fullRawLen = seg.spans[seg.spans.length - 1]?.end || seg.cleaned.length;
      const fallbackPenalty = hasFallbackLetter ? 45 : 0;

      // Full Shanghainese sentence
      if (this.options.mode !== 'mandarin' && (mapped.changedCount > 0 || ruleResult.appliedRules.length > 0)) {
        const shText = ruleResult.text;
        const boost = this.userDict.getBoost(shText);
        pushCand({
          id: `sent-sh-${shText}`,
          text: shText,
          type: 'shanghai',
          sourceMandarin: mapped.mandarinText,
          yahwe: shText === mapped.shanghaiText ? mapped.yahweText : this.mapper.annotateYahwe(shText),
          wugniu: mapped.wugniuText,
          wugniuPlain: mapped.wugniuPlainText,
          simple: mapped.simpleText,
          gloss: ruleResult.appliedRules.length > 0
            ? `＝${mapped.mandarinText}（已套用${ruleResult.appliedRules.length}条规则）`
            : `＝${mapped.mandarinText}`,
          consumedRawLen: fullRawLen,
          consumedSyllables: seg.syllables.length,
          isSentence: true,
          score: (this.options.mode === 'shanghai' ? 124 : 110) + boost * 10 - fallbackPenalty,
          appliedRules: ruleResult.appliedRules,
          trace: mapped.trace,
        });

        if (shText !== mapped.shanghaiText) {
          pushCand({
            id: `sent-sh-raw-${mapped.shanghaiText}`,
            text: mapped.shanghaiText,
            type: 'variant',
            sourceMandarin: mapped.mandarinText,
            yahwe: mapped.yahweText,
            wugniu: mapped.wugniuText,
            wugniuPlain: mapped.wugniuPlainText,
            simple: mapped.simpleText,
            gloss: `直换（＝${mapped.mandarinText}）`,
            consumedRawLen: fullRawLen,
            consumedSyllables: seg.syllables.length,
            isSentence: true,
            score: (this.options.mode === 'shanghai' ? 98 : 88) - fallbackPenalty,
            trace: mapped.trace,
          });
        }
      }

      // Full Mandarin sentence (always available — NOW ALSO annotated with Shanghainese pronunciation!)
      const mBoost = this.userDict.getBoost(mapped.mandarinText);
      const mYahwe = this.mapper.annotateYahwe(mapped.mandarinText);
      const mWu = this.mapper.annotateWugniu(mapped.mandarinText);
      pushCand({
        id: `sent-m-${mapped.mandarinText}`,
        text: mapped.mandarinText,
        type: 'mandarin',
        sourceMandarin: mapped.mandarinText,
        yahwe: mYahwe,
        wugniu: mWu,
        wugniuPlain: stripTones(mWu),
        simple: '',
        gloss: this.options.mode === 'shanghai' && mapped.changedCount > 0 ? '普通话原词' : '',
        consumedRawLen: fullRawLen,
        consumedSyllables: seg.syllables.length,
        isSentence: true,
        score: (this.options.mode === 'shanghai' ? 108 : 126) + mBoost * 10 - fallbackPenalty,
      });

      // Alternative full Mandarin paths (and their Shanghainese mappings when distinct)
      for (const alt of decoded.altPaths) {
        const altHasFallback = alt.some((t) => t.fallback);
        if (altHasFallback) continue;
        const altMapped = this.mapper.mapTokens(alt);
        if (altMapped.mandarinText === mapped.mandarinText) continue;

        if (this.options.mode !== 'mandarin' && altMapped.changedCount > 0 && altMapped.shanghaiText !== mapped.shanghaiText) {
          const altRuled = this.options.enableRules
            ? this.rewriter.rewrite(altMapped.shanghaiText).text
            : altMapped.shanghaiText;
          pushCand({
            id: `alt-sh-${altRuled}`,
            text: altRuled,
            type: 'shanghai',
            sourceMandarin: altMapped.mandarinText,
            yahwe: altRuled === altMapped.shanghaiText ? altMapped.yahweText : this.mapper.annotateYahwe(altRuled),
            wugniu: altMapped.wugniuText,
            wugniuPlain: altMapped.wugniuPlainText,
            simple: altMapped.simpleText,
            gloss: `＝${altMapped.mandarinText}`,
            consumedRawLen: fullRawLen,
            consumedSyllables: seg.syllables.length,
            isSentence: true,
            score: (this.options.mode === 'shanghai' ? 99 : 84) + this.userDict.getBoost(altRuled) * 8,
          });
        }

        const altMWu = this.mapper.annotateWugniu(altMapped.mandarinText);
        pushCand({
          id: `alt-m-${altMapped.mandarinText}`,
          text: altMapped.mandarinText,
          type: 'mandarin',
          sourceMandarin: altMapped.mandarinText,
          yahwe: this.mapper.annotateYahwe(altMapped.mandarinText),
          wugniu: altMWu,
          wugniuPlain: stripTones(altMWu),
          simple: '',
          gloss: '',
          consumedRawLen: fullRawLen,
          consumedSyllables: seg.syllables.length,
          isSentence: true,
          score: 88 + this.userDict.getBoost(altMapped.mandarinText) * 8,
        });
      }
    }

    // 3. Prefix word matches (skip raw unmatched fallback single letters)
    for (const edge of decoded.prefixMatches.slice(0, 14)) {
      if (edge.fallback) continue;
      const consumedRawLen = seg.spans[edge.end - 1]?.end || 0;
      const isFull = edge.end === seg.syllables.length;
      const fuzzyPenalty = edge.isFuzzy ? 22 : 0;

      // Native Shanghainese word matched directly by Mandarin pinyin (e.g. "chatou" -> 差头, "yila" -> 伊拉)
      if (edge.isShanghaiNative) {
        const boost = this.userDict.getBoost(edge.word);
        pushCand({
          id: `native-sh-${edge.end}-${edge.word}`,
          text: edge.word,
          type: 'shanghai',
          sourceMandarin: edge.word,
          yahwe: this.mapper.annotateYahwe(edge.word),
          wugniu: this.mapper.annotateWugniu(edge.word),
          wugniuPlain: stripTones(this.mapper.annotateWugniu(edge.word)),
          simple: '',
          gloss: '沪词直输',
          consumedRawLen,
          consumedSyllables: edge.end,
          isSentence: isFull,
          score: (isFull ? 102 : 76) + edge.end * 4 + boost * 8 + (this.options.mode === 'shanghai' ? 14 : 0),
        });
        continue;
      }

      const shMappings = this.options.mode === 'mandarin' ? [] : this.mapper.lookup(edge.word);

      for (const [idx, sm] of shMappings.entries()) {
        const boost = this.userDict.getBoost(sm.word);
        const baseScore = (isFull ? 98 : 74) + edge.end * 4 - idx * 8 + boost * 8 - fuzzyPenalty;
        pushCand({
          id: `pref-sh-${edge.end}-${edge.word}-${sm.word}`,
          text: sm.word,
          type: 'shanghai',
          sourceMandarin: edge.word,
          yahwe: sm.yahwe,
          wugniu: sm.wugniu,
          wugniuPlain: stripTones(sm.wugniu),
          simple: sm.simple,
          gloss: sm.gloss || `＝${edge.word}`,
          consumedRawLen,
          consumedSyllables: edge.end,
          isSentence: isFull,
          score: baseScore + (this.options.mode === 'shanghai' ? 14 : 0),
        });

        if (isFull) {
          for (const variant of sm.variants.slice(0, 2)) {
            if (variant === sm.word) continue;
            pushCand({
              id: `var-${edge.word}-${variant}`,
              text: variant,
              type: 'variant',
              sourceMandarin: edge.word,
              yahwe: this.mapper.annotateYahwe(variant) || sm.yahwe,
              wugniu: sm.wugniu,
              wugniuPlain: stripTones(sm.wugniu),
              simple: sm.simple,
              gloss: `异体（同“${sm.word}”）`,
              consumedRawLen,
              consumedSyllables: edge.end,
              isSentence: isFull,
              score: 91 + this.userDict.getBoost(variant) * 8,
            });
          }
        }
      }

      const mBoost = this.userDict.getBoost(edge.word);
      const prefMWu = this.mapper.annotateWugniu(edge.word);
      pushCand({
        id: `pref-m-${edge.end}-${edge.word}`,
        text: edge.word,
        type: 'mandarin',
        sourceMandarin: edge.word,
        yahwe: this.mapper.annotateYahwe(edge.word),
        wugniu: prefMWu,
        wugniuPlain: stripTones(prefMWu),
        simple: '',
        gloss: shMappings.length > 0 ? '普通话' : '',
        consumedRawLen,
        consumedSyllables: edge.end,
        isSentence: isFull,
        score: (isFull ? 90 : 66) + edge.end * 4 + mBoost * 8 + (this.options.mode === 'mandarin' ? 18 : 0),
      });
    }

    // 4. Mid-keystroke completion when user hasn't finished typing a syllable
    const compact = seg.cleaned.replace(/'/g, '');
    if (seg.isPartialTail && compact.length >= 2) {
      const completions = this.index.lookupPrefix(compact, 5);
      for (const comp of completions) {
        addMappedPair(comp.word, comp.pinyin, seg.cleaned.length, 86, comp.pinyin);
      }
    }

    candidates.sort((a, b) => b.score - a.score);
    const trimmed = candidates.slice(0, this.options.maxCandidates);
    const latencyMs = Number(((typeof performance !== 'undefined' ? performance.now() : Date.now()) - startedAt).toFixed(2));

    return {
      raw: rawInput,
      cleaned: seg.cleaned,
      syllables: seg.syllables,
      displayPinyin,
      candidates: trimmed,
      debug: {
        latencyMs,
        mandarinBest: debugMandarinBest,
        trace: debugTrace,
        appliedRules: debugRules,
        isAbbrFallback: seg.isAbbrFallback,
        isPartialTail: seg.isPartialTail,
      },
    };
  }

  /**
   * Commit a chosen candidate, learn its frequency, and return remaining pinyin buffer.
   * @param {string} cleanedInput
   * @param {any} candidate
   */
  commitCandidate(cleanedInput, candidate) {
    this.userDict.recordCommit(candidate.text);
    let cutIdx = candidate.consumedRawLen || 0;
    while (cutIdx < cleanedInput.length && cleanedInput[cutIdx] === "'") {
      cutIdx += 1;
    }
    return {
      text: candidate.text,
      remaining: cleanedInput.slice(cutIdx),
    };
  }
}
