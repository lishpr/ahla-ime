import { REWRITE_RULES } from '../data/rules.js';

/**
 * Pluggable sentence-level rewriter pipeline.
 * - V1: Word/phrase substitution (ShanghaiMapper)
 * - V2: Offline regex/template rules (this class)
 * - V3: Register an async LLM/API rewriter via `setAsyncPolisher(fn)`
 */
export class SentenceRewriter {
  constructor(rules = REWRITE_RULES) {
    this.rules = rules;
    /** @type {null | ((sentence: string, context: any) => Promise<string>)} */
    this.asyncPolisher = null;
  }

  /**
   * Apply V2 lightweight offline rules synchronously.
   * @param {string} text
   * @returns {{ text: string, appliedRules: Array<{ id: string, name: string, note: string, before: string, after: string }> }}
   */
  rewrite(text) {
    let current = text;
    const appliedRules = [];

    for (const rule of this.rules) {
      const before = current;
      const next = current.replace(rule.pattern, /** @type {any} */ (rule.replace));
      if (next !== before) {
        current = next;
        appliedRules.push({
          id: rule.id,
          name: rule.name,
          note: rule.note,
          before,
          after: next,
        });
      }
    }

    return { text: current, appliedRules };
  }

  /**
   * Hook for future V3 whole-sentence AI polishing (e.g. cloud API or small local model).
   * @param {(sentence: string, context: any) => Promise<string>} fn
   */
  setAsyncPolisher(fn) {
    this.asyncPolisher = fn;
  }

  /**
   * @param {string} text
   * @param {any} context
   */
  async polishAsync(text, context = {}) {
    if (!this.asyncPolisher) {
      return { text, source: 'offline-rules' };
    }
    const polished = await this.asyncPolisher(text, context);
    return { text: polished, source: 'async-polisher' };
  }
}
