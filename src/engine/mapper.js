/**
 * Mandarin -> Shanghainese mapping layer with token-boundary context protection.
 *
 * Key safety rule:
 *   Single-character function words / polysemous verbs (e.g. 的->个, 说->讲, 不->勿,
 *   在->勒嗨, 没->呒没, 都->侪, 给->拨, 把->拿) are ONLY replaced when they stand as
 *   their own decoded token (or inside an explicit curated phrase).
 *   They NEVER break apart multi-character Mandarin words like "未知的", "爆炸的",
 *   "假如说", "一直", or "存在".
 */

import { SHANGHAI_PLACE_NAMES } from '../data/shanghai_places.js';

/**
 * Single-character mappings that are unsafe to apply inside multi-char Mandarin words.
 */
const WORD_ONLY_SOURCES = new Set([
  '的', '说', '在', '不', '没', '给', '把', '被', '和', '跟', '都', '吗',
  '喝', '洗', '穿', '找', '放', '快', '太', '挺', '别', '睡', '玩',
  '擦', '摔', '喊', '凉', '贵', '晚', '脸', '钱', '这', '那',
]);

/**
 * Words/compounds where Mandarin "说" or "的" at the tail reads more naturally un-converted
 * when paired with formal written prefixes.
 */
const PROTECT_WORDS = new Set([
  '就是说', '也就是说', '换句话说', '总的来说', '一般说', '严格说',
  '未知的', '物质的', '位置的', '爆炸的', '存在的', '可能的', '重要的', '主要的',
  '简单的', '复杂的', '正常的', '特别的', '专门的', '具体的', '基本的', '普通的',
  '十一点', '十二点', '一点钟', '一点半', '一点多', '一点前', '一点后', '一点整',
  '上海', '北京', '中国', '不狂不放不申花', '申花是冠军', '上海申花',
]);

/**
 * Pronoun/adverb + function-word 2-char pairs that rime-ice merges into a single token
 * (e.g. "我在", "他在", "都在", "我说", "他没", "我不").
 * Splitting these back into [head, tail] before mapping unlocks natural Shanghainese
 * function words: 我在看球 -> 我勒嗨看球, 他在上海 -> 伊勒上海, 我都没去 -> 我侪呒没去.
 */
const SPLIT_HEADS = new Set(['我', '你', '他', '她', '它', '都', '也', '还', '就', '才', '又']);
const SPLIT_HEADS_2 = new Set(['我们', '你们', '他们', '她们', '它们', '大家']);
const SPLIT_TAILS = new Set(['在', '都', '说', '没', '不', '和', '跟', '给', '把', '被']);
const PRONOUNS_1 = new Set(['我', '你', '他', '她', '它']);
const PRONOUNS_2 = new Set(['我们', '你们', '他们', '她们', '它们']);
const PRONOUN_FUNC_HEADS = new Set(['和', '跟', '给', '把', '被']);
const ZAI_VERB_COMPOUNDS = new Set(['在做', '在干', '在看', '在等', '在吃', '在玩', '在想', '在说', '在讲', '在问', '在写', '在听', '在睡', '在忙', '在找', '在用', '在笑', '在哭', '在喊', '在买', '在卖', '在学']);
const VERB_HEADS = new Set(['去', '来', '想', '要', '先', '再', '快', '我', '你', '他', '她', '别']);
const VERB_TAILS = new Set(['找', '喝', '睡', '洗', '玩', '说', '讲', '穿']);

function expandMergedFunctionWords(tokens) {
  const out = [];
  for (const tok of tokens) {
    if (!tok.isShanghaiNative && tok.word.length === 2 && SPLIT_HEADS.has(tok.word[0]) && SPLIT_TAILS.has(tok.word[1])) {
      out.push({ ...tok, word: tok.word[0] });
      out.push({ ...tok, word: tok.word[1] });
    } else if (!tok.isShanghaiNative && tok.word.length === 2 && PRONOUN_FUNC_HEADS.has(tok.word[0]) && PRONOUNS_1.has(tok.word[1])) {
      // Split merged prep/conj + pronoun pairs like 和你, 和他, 跟她, 给你, 把我, 被他
      out.push({ ...tok, word: tok.word[0] });
      out.push({ ...tok, word: tok.word[1] });
    } else if (!tok.isShanghaiNative && tok.word.length === 2 && ZAI_VERB_COMPOUNDS.has(tok.word)) {
      out.push({ ...tok, word: '在' });
      out.push({ ...tok, word: tok.word[1] });
    } else if (!tok.isShanghaiNative && tok.word.length === 2 && VERB_HEADS.has(tok.word[0]) && VERB_TAILS.has(tok.word[1])) {
      out.push({ ...tok, word: tok.word[0] });
      out.push({ ...tok, word: tok.word[1] });
    } else if (!tok.isShanghaiNative && tok.word.length === 2 && tok.word[0] === '找' && !['找到', '找寻', '找回', '找齐', '找零', '找钱', '找茬', '找碴'].includes(tok.word)) {
      out.push({ ...tok, word: '找' });
      out.push({ ...tok, word: tok.word[1] });
    } else if (!tok.isShanghaiNative && tok.word.length === 3 && SPLIT_HEADS_2.has(tok.word.slice(0, 2)) && SPLIT_TAILS.has(tok.word[2])) {
      out.push({ ...tok, word: tok.word.slice(0, 2) });
      out.push({ ...tok, word: tok.word[2] });
    } else if (!tok.isShanghaiNative && tok.word.length === 3 && PRONOUNS_1.has(tok.word[0]) && PRONOUN_FUNC_HEADS.has(tok.word[1]) && PRONOUNS_1.has(tok.word[2])) {
      // Split 3-char pronoun + conj/prep + pronoun tokens like 我和你, 我和他, 你和我 -> 我搭侬, 我搭伊, 侬搭我
      out.push({ ...tok, word: tok.word[0] });
      out.push({ ...tok, word: tok.word[1] });
      out.push({ ...tok, word: tok.word[2] });
    } else if (!tok.isShanghaiNative && tok.word.length === 3 && PRONOUN_FUNC_HEADS.has(tok.word[0]) && PRONOUNS_2.has(tok.word.slice(1))) {
      // Split 和你们, 跟他们, 给我们 -> 搭倷 / 搭伊拉 / 拨阿拉
      out.push({ ...tok, word: tok.word[0] });
      out.push({ ...tok, word: tok.word.slice(1) });
    } else if (!tok.isShanghaiNative && tok.word.length >= 3 && tok.word[0] === '在' && isPlaceLikeToken(tok.word.slice(1))) {
      out.push({ ...tok, word: '在' });
      out.push({ ...tok, word: tok.word.slice(1) });
    } else if (!tok.isShanghaiNative && tok.word.length >= 3 && tok.word[0] === '都' && !['都市', '都会区', '都江堰'].includes(tok.word)) {
      out.push({ ...tok, word: '都' });
      out.push({ ...tok, word: tok.word.slice(1) });
    } else {
      out.push(tok);
    }
  }
  return out;
}

function isPlaceLikeToken(tokWord) {
  if (!tokWord) return false;
  if (SHANGHAI_PLACE_NAMES.has(tokWord)) return true;
  if (tokWord.length >= 2 && /(区|路|街|桥|园|场|站|店|汇|城|寺|塔|湖|江|河|楼|馆|院|学|中|校|港|里|滩|村|镇|弄)$/.test(tokWord)) {
    return true;
  }
  return false;
}

/**
 * Parse a 2-column "key\tvalue\n" TSV into a Map.
 * @param {string} tsvText
 * @returns {Map<string, string>}
 */
export function parsePairTSV(tsvText) {
  const map = new Map();
  const lines = tsvText.split(/\r?\n/);
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    if (!line) continue;
    const tab = line.indexOf('\t');
    if (tab === -1) continue;
    const k = line.slice(0, tab);
    const v = line.slice(tab + 1).trim();
    if (k && v && !map.has(k)) {
      map.set(k, v);
    }
  }
  return map;
}

export const parseWugniuTSV = parsePairTSV;

/**
 * Strip numeric tone digits (1-8) from Wugniu romanization.
 * @param {string} py
 * @returns {string}
 */
export function stripTones(py) {
  return (py || '').replace(/[1-8]/g, '').replace(/\s+/g, ' ').trim();
}

export class ShanghaiMapper {
  /**
   * @param {Array<any>} entries
   */
  constructor(entries) {
    /** @type {Map<string, Array<any>>} */
    this.byMandarin = new Map();
    /** @type {Map<string, string>} */
    this.wugniuChars = new Map();
    /** @type {Map<string, string>} */
    this.yahweChars = new Map();
    /** @type {Map<string, string>} */
    this.yahweWords = new Map();
    this.maxKeyLen = 1;
    this.load(entries);
  }

  setWugniuChars(charMap) {
    this.wugniuChars = charMap;
  }

  setYahweDicts(charMap, wordMap) {
    this.yahweChars = charMap || new Map();
    this.yahweWords = wordMap || new Map();
  }

  /**
   * Annotate any Chinese word/phrase using authentic yahwe_zaonhe (吴语协会式) readings.
   * Iterates by Unicode code point so CJK Extension B chars (e.g. 𢶀) never corrupt.
   * @param {string} text
   * @returns {string}
   */
  annotateYahwe(text) {
    if (!text) return '';
    if (this.yahweWords.has(text)) return this.yahweWords.get(text) || '';
    if (this.yahweChars.size === 0 && this.yahweWords.size === 0) return '';

    const chars = [...text];
    const out = [];
    let i = 0;
    while (i < chars.length) {
      let matched = '';
      let matchedLen = 0;
      const maxLen = Math.min(6, chars.length - i);
      for (let len = maxLen; len >= 2; len--) {
        const sub = chars.slice(i, i + len).join('');
        const py = this.yahweWords.get(sub);
        if (py) {
          matched = py;
          matchedLen = len;
          break;
        }
      }
      if (matched) {
        out.push(matched);
        i += matchedLen;
      } else {
        const ch = chars[i];
        out.push(this.yahweChars.get(ch) || ch);
        i += 1;
      }
    }
    return out.join(' ').replace(/\s+/g, ' ').trim();
  }

  /**
   * Align each Chinese character (or multi-char phrase when indivisible) with its
   * authentic yahwe_zaonhe (吴语协会式) syllable for `<ruby>` rendering.
   * @param {string} text
   * @returns {Array<{ ch: string, py: string }>}
   */
  annotateYahwePairs(text) {
    if (!text) return [];
    const pairs = [];
    const chars = [...text];
    const fullWordPy = this.yahweWords.get(text);
    if (fullWordPy) {
      const syls = fullWordPy.split(' ').filter(Boolean);
      if (syls.length === chars.length) {
        return chars.map((ch, idx) => ({ ch, py: syls[idx] }));
      }
    }

    let i = 0;
    while (i < chars.length) {
      let matched = null;
      const maxLen = Math.min(6, chars.length - i);
      for (let len = maxLen; len >= 2; len--) {
        const sub = chars.slice(i, i + len).join('');
        const py = this.yahweWords.get(sub);
        if (py) {
          const syls = py.split(' ').filter(Boolean);
          if (syls.length === len) {
            matched = chars.slice(i, i + len).map((c, k) => ({ ch: c, py: syls[k] }));
            i += len;
            break;
          }
        }
      }
      if (matched) {
        pairs.push(...matched);
      } else {
        const ch = chars[i];
        pairs.push({ ch, py: this.yahweChars.get(ch) || '' });
        i += 1;
      }
    }
    return pairs;
  }

  /**
   * Return 1-2 bite-sized Wu Association pinyin learning tips for the active word's reading.
   * @param {string} yahweStr
   * @returns {string[]}
   */
  getYahweTips(yahweStr) {
    if (!yahweStr) return [];
    const syls = yahweStr.toLowerCase().split(/\s+/).filter(Boolean);
    const tips = [];
    if (syls.some((s) => /^gh/.test(s))) {
      tips.push('gh 是浊音 h（声带振动地轻叹气，如“下”gho、“红”ghon）');
    }
    if (syls.some((s) => /[aeiou]h$/.test(s) || s.endsWith('aeh'))) {
      tips.push('末尾 -h / -aeh 是短促入声（类似急停收声），不是发 h 音');
    }
    if (syls.some((s) => /^(ch|ph|th|kh|tsh)/.test(s))) {
      tips.push('ph / th / kh / tsh / ch 统一表示清音送气');
    }
    if (syls.some((s) => /^ny/.test(s))) {
      tips.push('ny 是舌面鼻音（类似“尼”和“硬”开头合起来）');
    }
    if (syls.some((s) => /^ng/.test(s))) {
      tips.push('ng 是软腭鼻音（类似普通话“我”前面带一点鼻音）');
    }
    if (tips.length < 2 && syls.some((s) => /^(b|d|g|z|v)[aeiou]/.test(s))) {
      tips.push('b / d / g / z / v 直接表示浊辅音（声带要振动）');
    }
    if (tips.length < 2 && syls.some((s) => /aon|oe|eu/.test(s))) {
      tips.push('aon 接近圆唇“昂”，oe 类似德语 ö / 英语 er 收圆唇');
    }
    return tips.slice(0, 2);
  }

  annotateWugniu(word) {
    if (!this.wugniuChars || this.wugniuChars.size === 0) return '';
    const out = [];
    for (const ch of word) {
      const py = this.wugniuChars.get(ch);
      if (!py) return '';
      out.push(py);
    }
    return out.join(' ');
  }

  load(entries) {
    this.byMandarin.clear();
    this.maxKeyLen = 1;
    for (const raw of entries) {
      const item = {
        mandarin: raw.mandarin,
        word: raw.word,
        yahwe: raw.yahwe || '',
        wugniu: raw.wugniu || '',
        simple: raw.simple || '',
        gloss: raw.gloss || '',
        variants: Array.isArray(raw.variants) ? raw.variants : [],
        weight: raw.weight ?? 80,
        category: raw.category || '自定义',
      };
      if (item.mandarin.length > this.maxKeyLen) {
        this.maxKeyLen = item.mandarin.length;
      }
      const list = this.byMandarin.get(item.mandarin) || [];
      list.push(item);
      list.sort((a, b) => b.weight - a.weight);
      this.byMandarin.set(item.mandarin, list);
    }
  }

  lookup(mandarinWord) {
    const list = this.byMandarin.get(mandarinWord) || [];
    return list.map((item) => ({
      ...item,
      yahwe: item.yahwe || this.annotateYahwe(item.word),
    }));
  }

  /**
   * Map a single multi-character Mandarin word safely without breaking apart
   * formal words using `WORD_ONLY_SOURCES` single-char mappings.
   * @param {string} word
   * @param {any[]} traceOut
   * @returns {number} changed count added
   */
  _mapInsideCompound(word, traceOut) {
    if (PROTECT_WORDS.has(word)) {
      traceOut.push({
        source: word,
        target: word,
        yahwe: this.annotateYahwe(word),
        wugniu: this.annotateWugniu(word),
        wugniuPlain: stripTones(this.annotateWugniu(word)),
        simple: '',
        gloss: '书面语保护',
        variants: [],
        changed: false,
      });
      return 0;
    }

    let changed = 0;
    let i = 0;
    while (i < word.length) {
      let matched = null;
      let matchedLen = 0;
      const maxLen = Math.min(this.maxKeyLen, word.length - i);
      for (let len = maxLen; len >= 1; len--) {
        const sub = word.slice(i, i + len);
        // Sentence-final question particle 吗 -> 伐 (e.g. 不是吗, 爱我吗, 安全吗), except 干吗
        const prevCh = i > 0 ? word[i - 1] : '';
        const nextCh = i + 1 < word.length ? word[i + 1] : '';
        const isFinalMa = len === 1 && sub === '吗' && i === word.length - 1 && prevCh !== '干';
        // Conjunction/preposition 和/跟 -> 搭 before a pronoun inside merged sentences (e.g. 你们要和我们一起吗)
        const isPronounPrep = len === 1 && (sub === '和' || sub === '跟') && (
          PRONOUNS_1.has(nextCh) || (nextCh === '大' && word[i + 2] === '家')
        );
        // Safe whole-sentence function word substitutions (把->拿, 被->拨, 给->拨, 别->覅, 的->个, 不->勿, 没->呒没)
        const isSafeBa = len === 1 && sub === '把' && nextCh !== '' && !'关手戏握柄脉持玩'.includes(nextCh);
        const isSafeBei = len === 1 && sub === '被' && nextCh !== '' && (
          PRONOUNS_1.has(nextCh) || '人大妈爸老伊侬'.includes(nextCh)
        );
        const isSafeGei = len === 1 && sub === '给' && nextCh !== '' && !'力予'.includes(nextCh);
        const isSafeBie = len === 1 && sub === '别' && nextCh !== ''
          && !'特分告区性类级识判临久离差个派'.includes(prevCh || ' ')
          && !'人处墅致扭离称字名针的'.includes(nextCh);
        const isSafeDe = len === 1 && sub === '的' && (
          (i === word.length - 1 && !'目有'.includes(prevCh || ' '))
          || '东物人时地话'.includes(nextCh || ' ')
        );
        const isSafeBu = len === 1 && sub === '不' && nextCh !== ''
          && '会能想要去来吃喝买卖懂用行对好听看说讲玩睡错够忙累贵远近冷热早晚多少算怕信爱肯敢愿配像是'.includes(nextCh);
        const isSafeMei = len === 1 && sub === '没' && nextCh !== ''
          && '电水网钱有空事睡吃去来看听见买找拿带'.includes(nextCh);
        const allowSingleInside = isFinalMa || isPronounPrep || isSafeBa || isSafeBei
          || isSafeGei || isSafeBie || isSafeDe || isSafeBu || isSafeMei;
        // Never apply risky single-char substitutions INSIDE a multi-char word
        if (len === 1 && word.length > 1 && WORD_ONLY_SOURCES.has(sub) && !allowSingleInside) continue;
        // Guard "好得很 / 差得很" so 得很 isn't rewritten to 得交关
        if (len === 1 && sub === '很' && i > 0 && word[i - 1] === '得') continue;
        // Don't let 2-char 跟我/和你/给我 etc. slice off the front of 我们/你们/他们
        if (len === 2 && word[i + 2] === '们' && PRONOUN_FUNC_HEADS.has(sub[0]) && PRONOUNS_1.has(sub[1])) continue;
        const list = this.byMandarin.get(sub);
        if (list && list.length > 0) {
          matched = list[0];
          matchedLen = len;
          break;
        }
      }

      if (matched) {
        const yahwe = matched.yahwe || this.annotateYahwe(matched.word);
        const isChanged = matched.word !== matched.mandarin;
        traceOut.push({
          source: matched.mandarin,
          target: matched.word,
          yahwe,
          wugniu: matched.wugniu,
          wugniuPlain: stripTones(matched.wugniu),
          simple: matched.simple,
          gloss: matched.gloss,
          variants: matched.variants,
          changed: isChanged,
        });
        if (isChanged) changed += 1;
        i += matchedLen;
      } else {
        const ch = word[i];
        const fallbackYahwe = this.yahweChars.get(ch) || '';
        const fallbackWu = this.wugniuChars.get(ch) || '';
        traceOut.push({
          source: ch,
          target: ch,
          yahwe: fallbackYahwe,
          wugniu: fallbackWu,
          wugniuPlain: stripTones(fallbackWu),
          simple: '',
          gloss: '',
          variants: [],
          changed: false,
        });
        i += 1;
      }
    }
    return changed;
  }

  /**
   * Convert a decoded Mandarin sentence (token list) into a Shanghainese sentence
   * while respecting token boundaries so formal compounds aren't mangled.
   *
   * @param {Array<{ start: number, end: number, word: string, pinyin: string }>} tokens
   * @param {{ isAbbr?: boolean }} options
   */
  mapTokens(rawTokens, options = {}) {
    const tokens = expandMergedFunctionWords(rawTokens);
    const mandarinText = tokens.map((t) => t.word).join('');
    const trace = [];
    let changedCount = 0;

    // 1. Protect classic formal phrases like "假如说" / "如果说" directly
    if (tokens.length >= 2 && PROTECT_WORDS.has(mandarinText)) {
      trace.push({
        source: mandarinText,
        target: mandarinText,
        yahwe: this.annotateYahwe(mandarinText),
        wugniu: this.annotateWugniu(mandarinText),
        wugniuPlain: stripTones(this.annotateWugniu(mandarinText)),
        simple: '',
        gloss: '保留自然书面表达',
        variants: [],
        changed: false,
      });
      return {
        mandarinText,
        shanghaiText: mandarinText,
        yahweText: trace[0].yahwe,
        wugniuText: trace[0].wugniu,
        wugniuPlainText: trace[0].wugniuPlain,
        simpleText: '',
        changedCount: 0,
        trace,
      };
    }

    // 2. Greedy longest match across token spans (preserving decoded word boundaries!)
    let ti = 0;
    while (ti < tokens.length) {
      let matched = null;
      let matchedSpan = 0;

      // Try joining consecutive tokens up to 5 tokens wide (e.g. ["不","知道"], ["今","天","晚上"])
      const maxSpan = Math.min(5, tokens.length - ti);
      for (let span = maxSpan; span >= 2; span--) {
        let joined = '';
        for (let k = 0; k < span; k++) joined += tokens[ti + k].word;
        if (joined.length > this.maxKeyLen) continue;
        if (PROTECT_WORDS.has(joined)) {
          matched = {
            mandarin: joined,
            word: joined,
            yahwe: this.annotateYahwe(joined),
            wugniu: this.annotateWugniu(joined),
            simple: '',
            gloss: '书面语保护',
            variants: [],
          };
          matchedSpan = span;
          break;
        }
        const list = this.byMandarin.get(joined);
        if (list && list.length > 0) {
          matched = list[0];
          matchedSpan = span;
          break;
        }
      }

      if (matched) {
        const yahwe = matched.yahwe || this.annotateYahwe(matched.word);
        const isChanged = matched.word !== matched.mandarin;
        trace.push({
          source: matched.mandarin,
          target: matched.word,
          yahwe,
          wugniu: matched.wugniu,
          wugniuPlain: stripTones(matched.wugniu),
          simple: matched.simple,
          gloss: matched.gloss,
          variants: matched.variants,
          changed: isChanged,
        });
        if (isChanged) changedCount += 1;
        ti += matchedSpan;
        continue;
      }

      // Single token: preserve native Shanghainese words typed directly in Mandarin pinyin (沪词混打)
      const tok = tokens[ti];
      const tokWord = tok.word;
      if (tok.isShanghaiNative) {
        const yahwe = this.annotateYahwe(tokWord);
        const wu = this.annotateWugniu(tokWord);
        trace.push({
          source: tokWord,
          target: tokWord,
          yahwe,
          wugniu: wu,
          wugniuPlain: stripTones(wu),
          simple: '',
          gloss: '沪词直输',
          variants: [],
          changed: true,
        });
        changedCount += 1;
        ti += 1;
        continue;
      }
      const direct = this.byMandarin.get(tokWord);
      if (direct && direct.length > 0 && !PROTECT_WORDS.has(tokWord)) {
        const top = direct[0];
        // Even for standalone single-char "说" right after "假如"/"如果"/"就是"/"也就", keep "说"
        const prevWord = ti > 0 ? tokens[ti - 1].word : '';
        if (tokWord === '说' && ['假如', '如果', '就是', '也就', '换句话', '总的来', '严格'].includes(prevWord)) {
          trace.push({
            source: '说',
            target: '说',
            yahwe: this.yahweChars.get('说') || '',
            wugniu: this.wugniuChars.get('说') || '',
            wugniuPlain: stripTones(this.wugniuChars.get('说') || ''),
            simple: '',
            gloss: '书面语保护',
            variants: [],
            changed: false,
          });
          ti += 1;
          continue;
        }
        const yahwe = top.yahwe || this.annotateYahwe(top.word);
        let finalTarget = top.word;
        let finalYahwe = yahwe;
        let finalGloss = top.gloss;

        // Smart locative vs progressive for 在:
        // 在 + place (在上海 / 在徐家汇 / 在公司 / 在学堂) -> 勒
        // 在 + verb  (在看球 / 在等侬 / 在做啥)             -> 勒嗨
        if (tokWord === '在' && ti + 1 < tokens.length) {
          const nextWord = tokens[ti + 1].word;
          const nextJoined = ti + 2 < tokens.length ? nextWord + tokens[ti + 2].word : '';
          const nextJoined3 = ti + 3 < tokens.length ? nextJoined + tokens[ti + 3].word : '';
          if (isPlaceLikeToken(nextWord) || isPlaceLikeToken(nextJoined) || isPlaceLikeToken(nextJoined3)) {
            finalTarget = '勒';
            finalYahwe = 'leh';
            finalGloss = '处所“勒”（也可作“勒嗨/勒该”）';
          }
        }

        // Smart guard: don't replace 一点 -> 一眼 inside clock-time expressions like 十一点 / 一点钟 / 一点多
        if (top.mandarin === '一点' && top.word === '一眼') {
          const prevW = ti > 0 ? tokens[ti - 1].word : '';
          const nextW = ti + 1 < tokens.length ? tokens[ti + 1].word : '';
          if (/^[十零一二两三四五六七八九]|^是$/.test(prevW.slice(-1)) || /^[钟多半前后整]/.test(nextW)) {
            finalTarget = '一点';
            finalYahwe = this.annotateYahwe('一点');
            finalGloss = '时间“一点”（保留原词）';
          }
        }

        const isChanged = finalTarget !== top.mandarin;
        trace.push({
          source: top.mandarin,
          target: finalTarget,
          yahwe: finalYahwe,
          wugniu: top.wugniu,
          wugniuPlain: stripTones(top.wugniu),
          simple: top.simple,
          gloss: finalGloss,
          variants: top.variants,
          changed: isChanged,
        });
        if (isChanged) changedCount += 1;
      } else if (options.isAbbr && tokWord.length >= 2) {
        // In abbreviation mode, don't mangle formal compounds like 未知的/爆炸的
        changedCount += this._mapInsideCompound(tokWord, trace);
      } else {
        changedCount += this._mapInsideCompound(tokWord, trace);
      }
      ti += 1;
    }

    // Guard against time expression "十一点 / 一点钟 / 一点半 / 一点多" mapping 一点 -> 一眼
    const shanghaiText = trace.map((t) => t.target).join('');
    // Compute whole-sentence yahwe reading so multi-char word overrides (八万人, 豪𢶀, 华师大二附中, 二号线)
    // always take priority over char-by-char fallback readings!
    const yahweText = (this.annotateYahwe(shanghaiText) || trace.map((t) => t.yahwe || t.target).join(' ')).replace(/\s+/g, ' ').trim();
    const wugniuText = trace.map((t) => t.wugniu || t.target).join(' ').replace(/\s+/g, ' ').trim();
    const wugniuPlainText = stripTones(wugniuText);
    const simpleText = trace.map((t) => t.simple || t.target).join(' ').replace(/\s+/g, ' ').trim();

    return {
      mandarinText,
      shanghaiText,
      yahweText,
      wugniuText,
      wugniuPlainText,
      simpleText,
      changedCount,
      trace,
    };
  }
}
