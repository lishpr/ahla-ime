/**
 * Lightweight user learning & custom dictionary store.
 * Persists to localStorage in browsers; degrades cleanly to in-memory in Node tests.
 */

const FREQ_KEY = 'shanghai-ime-user-freq-v1';
const CUSTOM_KEY = 'shanghai-ime-custom-dict-v1';

function hasLocalStorage() {
  try {
    return typeof globalThis !== 'undefined' && Boolean(globalThis.localStorage);
  } catch {
    return false;
  }
}

export class UserDict {
  constructor() {
    /** @type {Record<string, number>} */
    this.freq = {};
    /** @type {Array<{mandarin: string, word: string, wugniu: string, simple: string, gloss?: string, variants?: string[], weight?: number, category: string}>} */
    this.customEntries = [];
    this._load();
  }

  _load() {
    if (!hasLocalStorage()) return;
    try {
      const f = globalThis.localStorage.getItem(FREQ_KEY);
      if (f) this.freq = JSON.parse(f);
      const c = globalThis.localStorage.getItem(CUSTOM_KEY);
      if (c) this.customEntries = JSON.parse(c);
    } catch {
      this.freq = {};
      this.customEntries = [];
    }
  }

  _save() {
    if (!hasLocalStorage()) return;
    try {
      globalThis.localStorage.setItem(FREQ_KEY, JSON.stringify(this.freq));
      globalThis.localStorage.setItem(CUSTOM_KEY, JSON.stringify(this.customEntries));
    } catch {
      // Ignore quota errors
    }
  }

  /**
   * Record that the user committed a candidate text.
   * @param {string} word
   */
  recordCommit(word) {
    if (!word) return;
    this.freq[word] = (this.freq[word] || 0) + 1;
    this._save();
  }

  /**
   * Return logarithmic boost score for a word based on user commits.
   * @param {string} word
   * @returns {number}
   */
  getBoost(word) {
    const count = this.freq[word] || 0;
    if (count === 0) return 0;
    return Math.min(4.0, Math.log2(count + 1) * 1.1);
  }

  /**
   * Add or update a custom Mandarin -> Shanghainese mapping.
   * @param {{mandarin: string, word: string, wugniu?: string, simple?: string, gloss?: string, variants?: string[], weight?: number, category?: string}} entry
   */
  upsertCustom(entry) {
    const normalized = {
      mandarin: entry.mandarin.trim(),
      word: entry.word.trim(),
      wugniu: (entry.wugniu || '').trim(),
      simple: (entry.simple || '').trim(),
      gloss: (entry.gloss || '自定义').trim(),
      variants: Array.isArray(entry.variants) ? entry.variants : [],
      weight: entry.weight ?? 100,
      category: entry.category || '自定义',
    };
    const idx = this.customEntries.findIndex(
      (e) => e.mandarin === normalized.mandarin && e.word === normalized.word,
    );
    if (idx >= 0) {
      this.customEntries[idx] = normalized;
    } else {
      this.customEntries.unshift(normalized);
    }
    this._save();
    return normalized;
  }

  /**
   * Remove a custom entry by (mandarin, word).
   * @param {string} mandarin
   * @param {string} word
   */
  removeCustom(mandarin, word) {
    this.customEntries = this.customEntries.filter(
      (e) => !(e.mandarin === mandarin && e.word === word),
    );
    this._save();
  }

  clearFreq() {
    this.freq = {};
    this._save();
  }
}
