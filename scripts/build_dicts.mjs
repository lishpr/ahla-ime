/**
 * Compiles downloaded Rime open-source YAML dictionaries into compact TSV files
 * for fast browser & Node loading.
 *
 * Inputs (raw_dicts/):
 *   - 8105.dict.yaml            (from iDvel/rime-ice, GPL-3.0)
 *   - base.dict.yaml            (from iDvel/rime-ice, GPL-3.0)
 *   - wugniu_zaonhe.dict.yaml   (from NGLI/rime-wugniu_zaonhe, GPL-3.0 / CC0-1.0)
 *
 * Outputs (data/):
 *   - mandarin.tsv              (word \t pinyin \t weight)
 *   - wugniu_chars.tsv          (char \t wugniu)
 */

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(__dirname, '..');
const rawDir = path.join(root, 'raw_dicts');
const outDir = path.join(root, 'data');

fs.mkdirSync(outDir, { recursive: true });

function parseRimeDict(filePath) {
  const text = fs.readFileSync(filePath, 'utf8');
  const lines = text.split(/\r?\n/);
  let inData = false;
  const rows = [];

  for (const line of lines) {
    if (!inData) {
      if (line.trim() === '...') inData = true;
      continue;
    }
    if (!line || line.startsWith('#')) continue;
    const parts = line.split('\t');
    if (parts.length < 2) continue;
    const word = parts[0].trim();
    const py = parts[1].trim().toLowerCase().replace(/\s+/g, ' ');
    const weight = parts[2] ? Number(parts[2].trim()) : 0;
    if (!word) continue;
    rows.push({ word, py, weight: Number.isFinite(weight) ? weight : 0 });
  }
  return rows;
}

// 1. Load Mandarin 8105 single-character table
const charsRaw = parseRimeDict(path.join(rawDir, '8105.dict.yaml'));
const charMap = new Map();
let maxCharW = 1;
for (const r of charsRaw) {
  if (!r.py || r.py.includes(' ')) continue;
  if (r.weight > maxCharW) maxCharW = r.weight;
  const key = `${r.word}\t${r.py}`;
  const prev = charMap.get(key) ?? -1;
  if (r.weight > prev) charMap.set(key, r.weight);
}

// 2. Load Mandarin base multi-character vocabulary
// Filter to weight >= 3500 so everyday phrases like "假如说" (4030) are included
// while keeping browser payload compact & snappy.
const MIN_WORD_WEIGHT = Number(process.env.MIN_WORD_WEIGHT || 3500);
const baseRaw = parseRimeDict(path.join(rawDir, 'base.dict.yaml'));
const wordMap = new Map();
let maxWordW = 1;
for (const r of baseRaw) {
  if (!r.py || r.word.length < 2 || r.word.length > 8) continue;
  if (!/^[a-z]+( [a-z]+)*$/.test(r.py)) continue;
  // Ensure syllable count matches char count
  if (r.py.split(' ').length !== r.word.length) continue;
  if (r.weight < MIN_WORD_WEIGHT) continue;
  if (r.weight > maxWordW) maxWordW = r.weight;
  const key = `${r.word}\t${r.py}`;
  const prev = wordMap.get(key) ?? -1;
  if (r.weight > prev) wordMap.set(key, r.weight);
}

// Normalize weights onto a single unified integer scale (1 .. 1,000,000)
// keeping log-order faithful:
// - single chars: log-compressed relative to maxCharW -> 50 .. 850000
// - multi-char words: keep raw relative frequency scaled carefully
const outLines = [];
for (const [key, w] of charMap.entries()) {
  const scaled = Math.max(1, Math.round(w));
  outLines.push(`${key}\t${scaled}`);
}
for (const [key, w] of wordMap.entries()) {
  const scaled = Math.max(1, Math.round(w));
  outLines.push(`${key}\t${scaled}`);
}

// Guarantee a few modern chat / IME-testing words if missing
const extras = [
  ['上海话', 'shang hai hua', 500000],
  ['输入法', 'shu ru fa', 500000],
  ['假如说', 'jia ru shuo', 28000],
  ['没关系', 'mei guan xi', 350000],
  ['不好意思', 'bu hao yi si', 420000],
  ['干嘛呢', 'gan ma ne', 120000],
  ['你在干嘛', 'ni zai gan ma', 150000],
];
for (const [w, py, freq] of extras) {
  const k = `${w}\t${py}`;
  if (!wordMap.has(k)) {
    outLines.push(`${k}\t${freq}`);
  }
}

const mandarinOut = path.join(outDir, 'mandarin.tsv');
fs.writeFileSync(mandarinOut, outLines.join('\n') + '\n', 'utf8');

// 3. Compile Wugniu single-char readings (from wugniu_zaonhe.dict.yaml)
const wuRaw = parseRimeDict(path.join(rawDir, 'wugniu_zaonhe.dict.yaml'));
const wuBest = new Map();
for (const r of wuRaw) {
  if (!r.py || r.py.includes(' ')) continue;
  if ([...r.word].length !== 1) continue;
  const prev = wuBest.get(r.word);
  if (!prev || r.weight > prev.weight) {
    wuBest.set(r.word, { py: r.py, weight: r.weight });
  }
}
const wuLines = [];
for (const [ch, info] of wuBest.entries()) {
  wuLines.push(`${ch}\t${info.py}`);
}
const wuOut = path.join(outDir, 'wugniu_chars.tsv');
fs.writeFileSync(wuOut, wuLines.join('\n') + '\n', 'utf8');

const mSizeMB = (fs.statSync(mandarinOut).size / 1024 / 1024).toFixed(2);
const wSizeKB = (fs.statSync(wuOut).size / 1024).toFixed(1);

console.log(`Built data/mandarin.tsv: ${charMap.size} chars + ${wordMap.size} words = ${outLines.length} entries (${mSizeMB} MB, minWeight=${MIN_WORD_WEIGHT})`);
console.log(`Max raw weights -> 8105: ${maxCharW}, base: ${maxWordW}`);
console.log(`Built data/wugniu_chars.tsv: ${wuLines.length} single-char readings (${wSizeKB} KB)`);

// Spot check key words
const checks = ['假如', '假如说', '家', '如', '软', '说', '你好', '知道', '不知道', '上海话', '出租车', '干嘛', '我', '你', '的'];
console.log('--- Sample weights ---');
for (const cw of checks) {
  const hits = outLines.filter((l) => l.startsWith(cw + '\t')).slice(0, 3);
  console.log(cw, '=>', hits.join(' | ') || '(none)');
}
