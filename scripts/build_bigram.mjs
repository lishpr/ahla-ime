/**
 * Compiles MIT-licensed `letiantian/Pinyin2Hanzi` `hmm_transition.json` into a
 * compact, browser-friendly TSV bigram table:
 *   data/bigram_lm.tsv  (format: prevChar\tnextChar\tquantizedLogScore)
 *
 * Each entry stores a positive bonus score (0.1 .. 4.0 * 100 = 10 .. 400) representing
 * how strongly `prevChar -> nextChar` occurs above the character's baseline backoff probability.
 */

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(__dirname, '..');

// Limit to standard chars present in 8105 to keep payload lean & focused
const validChars = new Set();
{
  const lines = fs.readFileSync(path.join(root, 'raw_dicts', '8105.dict.yaml'), 'utf8').split(/\r?\n/);
  let on = false;
  for (const l of lines) {
    if (!on) { if (l.trim() === '...') on = true; continue; }
    if (!l || l.startsWith('#')) continue;
    const ch = l.split('\t')[0]?.trim();
    if (ch && [...ch].length === 1) validChars.add(ch);
  }
}

const raw = JSON.parse(fs.readFileSync(path.join(root, 'raw_dicts', 'hmm_transition.json'), 'utf8'));
const table = raw.data || raw;

const MAX_NEXT_PER_CHAR = 180;
const MIN_PROB = 0.00008;
const outLines = [];

for (const [prev, nextMap] of Object.entries(table)) {
  if (!validChars.has(prev) || !nextMap || typeof nextMap !== 'object') continue;
  const fallback = Number(nextMap.default) || 1e-6;

  const ranked = [];
  for (const [next, prob] of Object.entries(nextMap)) {
    if (next === 'default' || !validChars.has(next)) continue;
    const p = Number(prob);
    if (!Number.isFinite(p) || p < MIN_PROB) continue;
    const ratio = p / Math.max(fallback, 1e-6);
    if (ratio <= 2) continue;
    ranked.push([next, p]);
  }

  ranked.sort((a, b) => b[1] - a[1]);
  for (const [next, p] of ranked.slice(0, MAX_NEXT_PER_CHAR)) {
    // Smooth log-prob bonus mapped cleanly to integer 1..300 (divide by 100 in decoder => 0.01..3.0)
    const rawScore = Math.max(0.05, Math.min(3.0, Math.log10(p * 10000) * 0.85));
    outLines.push(`${prev}${next}\t${Math.round(rawScore * 100)}`);
  }
}

const outPath = path.join(root, 'data', 'bigram_lm.tsv');
fs.writeFileSync(outPath, outLines.join('\n') + '\n', 'utf8');
const mb = (fs.statSync(outPath).size / 1024 / 1024).toFixed(2);
console.log(`Built data/bigram_lm.tsv: ${outLines.length} transitions (${mb} MB, maxPerChar=${MAX_NEXT_PER_CHAR})`);

// Spot check
const lookup = new Map(outLines.map((l) => l.split('\t')));
for (const pair of ['来想', '来香', '想睡', '香水', '看球', '看求', '吵醒', '超行', '热闹', '人傲', '去玩', '累死', '类似', '点咸', '点先', '周末', '电话', '松弛']) {
  console.log('  ' + pair, '=>', lookup.get(pair) ? Number(lookup.get(pair)) / 100 : 0);
}
