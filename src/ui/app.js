import { ShanghaiIME } from '../engine/index.js';
import { REWRITE_RULES } from '../data/rules.js';
import { QUICK_CHIPS, TEST_SAMPLES } from './samples.js';

const PAGE_SIZE = 7;

const ime = new ShanghaiIME({
  mode: 'shanghai',
  enableRules: true,
  enableAbbr: true,
  fuzzy: true,
  maxCandidates: 28,
});

const state = {
  pinyinBuffer: '',
  page: 0,
  selectedIndex: 0, // highlighted candidate index within current page
  lastCommitted: '',
  associations: [],
  pronunciation: 'yahwe', // 'yahwe' | 'wugniuPlain' | 'wugniu' | 'none'
  lastResult: null,
  messages: [
    {
      role: 'incoming',
      text: '侬今朝夜里想吃啥？',
      meta: '吴语协会式：non cin tsau ya li shian chih sa',
    },
  ],
};

// DOM references
const el = {
  statMandarin: document.getElementById('statMandarin'),
  statShanghai: document.getElementById('statShanghai'),
  statLatency: document.getElementById('statLatency'),
  modeControl: document.getElementById('modeControl'),
  pronControl: document.getElementById('pronControl'),
  toggleMixedSh: document.getElementById('toggleMixedSh'),
  toggleRules: document.getElementById('toggleRules'),
  toggleFuzzy: document.getElementById('toggleFuzzy'),
  toggleAbbr: document.getElementById('toggleAbbr'),
  chatMessages: document.getElementById('chatMessages'),
  clearChatBtn: document.getElementById('clearChatBtn'),
  modeDot: document.getElementById('modeDot'),
  composingPinyin: document.getElementById('composingPinyin'),
  pageIndicator: document.getElementById('pageIndicator'),
  prevPageBtn: document.getElementById('prevPageBtn'),
  nextPageBtn: document.getElementById('nextPageBtn'),
  candidateBar: document.getElementById('candidateBar'),
  wuTipBar: document.getElementById('wuTipBar'),
  imeInput: document.getElementById('imeInput'),
  sendBtn: document.getElementById('sendBtn'),
  quickChips: document.getElementById('quickChips'),
  inspSyllables: document.getElementById('inspSyllables'),
  inspMandarin: document.getElementById('inspMandarin'),
  inspTrace: document.getElementById('inspTrace'),
  inspRules: document.getElementById('inspRules'),
  addDictForm: document.getElementById('addDictForm'),
  dictMandarin: document.getElementById('dictMandarin'),
  dictWord: document.getElementById('dictWord'),
  dictWugniu: document.getElementById('dictWugniu'),
  dictSimple: document.getElementById('dictSimple'),
  dictGloss: document.getElementById('dictGloss'),
  dictSearch: document.getElementById('dictSearch'),
  dictCategory: document.getElementById('dictCategory'),
  dictCount: document.getElementById('dictCount'),
  dictList: document.getElementById('dictList'),
  samplesList: document.getElementById('samplesList'),
};

function escapeHtml(str) {
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function updateStats(latencyMs = 0) {
  const s = ime.getStats();
  const lmNote = s.bigramCount > 0 ? ` · 2-gram ${(s.bigramCount / 10000).toFixed(1)}w` : '';
  const label = s.dictSource === 'compact-demo'
    ? `精简词库 ${s.mandarinCount}`
    : `rime-ice ${s.mandarinCount.toLocaleString()} 词${lmNote}`;
  el.statMandarin.textContent = label;
  const yhNote = s.yahweCharCount > 0 ? ` · 吴协 ${s.yahweCharCount.toLocaleString()} 字` : '';
  el.statShanghai.textContent = `沪语映射 ${s.shanghaiMapCount}${yhNote} · 规则 ${REWRITE_RULES.length}`;
  el.statLatency.textContent = `${latencyMs.toFixed(1)} ms`;
}

async function initOpenSourceDicts() {
  el.statMandarin.textContent = '正在加载 rime-ice + 吴语协会 + 2-gram 模型…';
  try {
    const [mRes, wRes, ycRes, ywRes, bgRes] = await Promise.all([
      fetch('./data/mandarin.tsv'),
      fetch('./data/wugniu_chars.tsv'),
      fetch('./data/yahwe_chars.tsv'),
      fetch('./data/yahwe_words.tsv'),
      fetch('./data/bigram_lm.tsv'),
    ]);
    if (!mRes.ok) throw new Error(`HTTP ${mRes.status}`);
    const [mText, wText, ycText, ywText, bgText] = await Promise.all([
      mRes.text(),
      wRes.ok ? wRes.text() : Promise.resolve(''),
      ycRes.ok ? ycRes.text() : Promise.resolve(''),
      ywRes.ok ? ywRes.text() : Promise.resolve(''),
      bgRes.ok ? bgRes.text() : Promise.resolve(''),
    ]);
    ime.loadOpenSourceDicts(mText, wText, ycText, ywText, bgText);
    renderDictList();
    renderCandidates();
  } catch (err) {
    console.warn('Open-source dictionary load failed, using compact fallback:', err);
    updateStats(0);
  }
}

function renderChat() {
  el.chatMessages.innerHTML = '';
  for (const m of state.messages) {
    const div = document.createElement('div');
    div.className = `msg ${m.role}`;
    div.textContent = m.text;
    if (m.meta) {
      const meta = document.createElement('span');
      meta.className = 'msg-meta';
      meta.textContent = m.meta;
      div.appendChild(meta);
    }
    el.chatMessages.appendChild(div);
  }
  el.chatMessages.scrollTop = el.chatMessages.scrollHeight;
}

function updateModeIndicator() {
  const mode = ime.options.mode;
  el.modeDot.className = 'mode-dot';
  if (mode === 'mandarin') {
    el.modeDot.textContent = '普';
    el.modeDot.classList.add('mandarin');
  } else if (mode === 'mixed') {
    el.modeDot.textContent = '混';
    el.modeDot.classList.add('mixed');
  } else {
    el.modeDot.textContent = '沪';
  }
}

function renderCandidates() {
  const result = ime.compose(state.pinyinBuffer);
  state.lastResult = result;
  updateStats(result.debug.latencyMs);
  updateModeIndicator();

  if (!result.cleaned) {
    el.pageIndicator.textContent = '';
    el.prevPageBtn.disabled = true;
    el.nextPageBtn.disabled = true;
    el.wuTipBar.hidden = true;
    state.selectedIndex = 0;

    if (state.associations.length > 0) {
      el.composingPinyin.textContent = `联想词 · 接在「${state.lastCommitted}」后面`;
      el.composingPinyin.classList.add('idle');
      el.candidateBar.innerHTML = '';
      state.associations.slice(0, PAGE_SIZE).forEach((assoc, idx) => {
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'cand-item type-assoc';
        const showPron = state.pronunciation === 'yahwe' && assoc.yahwe;
        btn.innerHTML = `
          <div class="cand-top">
            <span class="cand-idx">${idx + 1}</span>
            ${showPron ? `<span class="cand-pron">${escapeHtml(assoc.yahwe)}</span>` : ''}
          </div>
          <div class="cand-main">
            <span class="cand-text">${escapeHtml(assoc.text)}</span>
            <span class="cand-tag assoc">联</span>
          </div>
        `;
        btn.addEventListener('click', () => {
          insertTextAtCursor(assoc.text);
          state.lastCommitted = assoc.text;
          state.associations = ime.getAssociations(assoc.text);
          renderCandidates();
        });
        el.candidateBar.appendChild(btn);
      });
    } else {
      el.composingPinyin.textContent = '直接敲键盘输入普通话拼音，如 wozhidao、jiarushuo';
      el.composingPinyin.classList.add('idle');
      el.candidateBar.innerHTML =
        '<div class="candidate-empty">输入拼音后这里会出现「沪语 + 普通话」候选（点击下方例句可一键试打）</div>';
    }
    renderInspector(null);
    return;
  }

  el.composingPinyin.textContent = result.displayPinyin;
  el.composingPinyin.classList.remove('idle');

  const total = result.candidates.length;
  const totalPages = Math.max(1, Math.ceil(total / PAGE_SIZE));
  if (state.page >= totalPages) state.page = totalPages - 1;
  if (state.page < 0) state.page = 0;

  const slice = result.candidates.slice(state.page * PAGE_SIZE, (state.page + 1) * PAGE_SIZE);
  if (state.selectedIndex >= slice.length) state.selectedIndex = 0;
  if (state.selectedIndex < 0) state.selectedIndex = 0;
  el.pageIndicator.textContent = total > PAGE_SIZE ? `${state.page + 1}/${totalPages}` : `${total} 项`;
  el.prevPageBtn.disabled = state.page <= 0;
  el.nextPageBtn.disabled = state.page >= totalPages - 1;

  if (slice.length === 0) {
    el.candidateBar.innerHTML = '<div class="candidate-empty">暂无匹配，可按 Enter 直接上屏字母</div>';
    el.wuTipBar.hidden = true;
    renderInspector(result);
    return;
  }

  el.candidateBar.innerHTML = '';
  slice.forEach((cand, idx) => {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = `cand-item type-${cand.type}`;
    if (idx === state.selectedIndex) {
      btn.classList.add('first');
      if (cand.type === 'mandarin') btn.classList.add('mandarin');
    }

    const tagLabel = cand.type === 'shanghai' ? '沪' : cand.type === 'variant' ? '异' : '普';

    let mainMarkup = '';
    if (state.pronunciation === 'yahwe' && cand.yahwe) {
      const pairs = ime.mapper.annotateYahwePairs(cand.text);
      const rubyHtml = pairs
        .map((p) => `<ruby>${escapeHtml(p.ch)}${p.py ? `<rt>${escapeHtml(p.py)}</rt>` : ''}</ruby>`)
        .join('');
      mainMarkup = `
        <div class="cand-main">
          <span class="cand-idx">${idx + 1}</span>
          <span class="cand-ruby-line cand-text">${rubyHtml}</span>
          <span class="cand-tag ${cand.type}">${tagLabel}</span>
        </div>
      `;
    } else {
      const pronText =
        state.pronunciation === 'wugniuPlain'
          ? (cand.wugniuPlain || '')
          : state.pronunciation === 'wugniu'
            ? (cand.wugniu || '')
            : '';
      mainMarkup = `
        <div class="cand-top">
          <span class="cand-idx">${idx + 1}</span>
          ${pronText ? `<span class="cand-pron">${escapeHtml(pronText)}</span>` : ''}
        </div>
        <div class="cand-main">
          <span class="cand-text">${escapeHtml(cand.text)}</span>
          <span class="cand-tag ${cand.type}">${tagLabel}</span>
        </div>
      `;
    }

    btn.innerHTML = `
      ${mainMarkup}
      ${cand.gloss ? `<div class="cand-gloss">${escapeHtml(cand.gloss)}</div>` : ''}
    `;

    btn.addEventListener('click', () => pickCandidate(cand));
    el.candidateBar.appendChild(btn);
  });

  // Render bite-sized Wu Association tip for the currently highlighted candidate
  const activeCand = slice[state.selectedIndex] || slice[0];
  if (state.pronunciation === 'yahwe' && activeCand?.yahwe) {
    const tips = ime.mapper.getYahweTips(activeCand.yahwe);
    if (tips.length > 0) {
      el.wuTipBar.hidden = false;
      el.wuTipBar.innerHTML = `<strong>吴协小贴士</strong> ${tips.map((t) => `<span>· ${escapeHtml(t)}</span>`).join('')}`;
    } else {
      el.wuTipBar.hidden = true;
    }
  } else {
    el.wuTipBar.hidden = true;
  }

  renderInspector(result);
}

function renderInspector(result) {
  if (!result || !result.cleaned) {
    el.inspSyllables.innerHTML = '<span class="muted">等待输入拼音…</span>';
    el.inspMandarin.innerHTML = '<span class="muted">普通话底层引擎保证未收录方言的词也能顺畅打出</span>';
    el.inspTrace.innerHTML = '<span class="muted">输入包含高频口语词的拼音即可看到逐词转换详情</span>';
    el.inspRules.innerHTML = '<span class="muted">未触发规则</span>';
    return;
  }

  // 1. Syllables
  el.inspSyllables.innerHTML = result.syllables
    .map((s) => `<span class="syl-pill">${escapeHtml(s)}</span>`)
    .join('');

  // 2. Mandarin best path
  el.inspMandarin.textContent = result.debug.mandarinBest || (result.debug.isAbbrFallback ? '（简拼模式）' : '—');

  // 3. Token trace
  if (result.debug.trace && result.debug.trace.length > 0) {
    el.inspTrace.innerHTML = result.debug.trace
      .map((t) => {
        const pron =
          state.pronunciation === 'yahwe'
            ? (t.yahwe || '')
            : state.pronunciation === 'wugniuPlain'
              ? (t.wugniuPlain || '')
              : state.pronunciation === 'wugniu'
                ? (t.wugniu || '')
                : '';
        return `
          <div class="trace-item ${t.changed ? 'changed' : ''}">
            <div class="trace-pair">
              <span>${escapeHtml(t.source)}</span>
              ${t.changed ? `<span class="arrow">→</span><span>${escapeHtml(t.target)}</span>` : ''}
            </div>
            ${pron ? `<div class="trace-pron">${escapeHtml(pron)}</div>` : ''}
          </div>
        `;
      })
      .join('');
  } else {
    el.inspTrace.innerHTML = '<span class="muted">当前为简拼或无词级转换</span>';
  }

  // 4. V2 Rules
  if (result.debug.appliedRules && result.debug.appliedRules.length > 0) {
    el.inspRules.innerHTML = result.debug.appliedRules
      .map(
        (r) => `
        <div class="rule-card">
          <strong>${escapeHtml(r.name)}</strong>
          <div>${escapeHtml(r.before)} → ${escapeHtml(r.after)}（${escapeHtml(r.note)}）</div>
        </div>
      `,
      )
      .join('');
  } else {
    el.inspRules.innerHTML = `<span class="muted">${ime.options.enableRules ? '当前句未命中改写规则' : '句式规则 V2 已关闭'}</span>`;
  }
}

function insertTextAtCursor(text) {
  const input = el.imeInput;
  const start = input.selectionStart ?? input.value.length;
  const end = input.selectionEnd ?? input.value.length;
  input.value = input.value.slice(0, start) + text + input.value.slice(end);
  const nextPos = start + text.length;
  input.selectionStart = nextPos;
  input.selectionEnd = nextPos;
  input.focus();
}

function pickCandidate(cand) {
  if (!cand || !state.lastResult) return;
  const committed = ime.commitCandidate(state.lastResult.cleaned, cand);
  insertTextAtCursor(committed.text);
  state.pinyinBuffer = committed.remaining;
  state.page = 0;
  state.selectedIndex = 0;
  if (!committed.remaining) {
    state.lastCommitted = committed.text;
    state.associations = ime.getAssociations(committed.text);
  } else {
    state.associations = [];
  }
  renderCandidates();
}

function sendCurrentMessage() {
  const text = el.imeInput.value.trim();
  if (!text) return;
  state.messages.push({ role: 'outgoing', text });
  el.imeInput.value = '';
  state.pinyinBuffer = '';
  state.lastCommitted = '';
  state.associations = [];
  state.page = 0;
  state.selectedIndex = 0;
  renderChat();
  renderCandidates();
}

// Punctuation mapping when user presses punctuation with active buffer
const PUNCT_MAP = {
  ',': '，',
  '.': '。',
  '?': '？',
  '!': '！',
  ';': '；',
  ':': '：',
};

el.imeInput.addEventListener('keydown', (e) => {
  // Don't hijack IME composition if user uses system Chinese IME
  if (e.isComposing || e.metaKey || e.ctrlKey || e.altKey) return;

  const key = e.key;

  // Letters & apostrophe feed into composing pinyin buffer
  if (/^[a-zA-Z]$/.test(key) || (key === "'" && state.pinyinBuffer.length > 0)) {
    e.preventDefault();
    state.pinyinBuffer += key.toLowerCase();
    state.page = 0;
    state.selectedIndex = 0;
    state.associations = [];
    renderCandidates();
    return;
  }

  // Active buffer controls
  if (state.pinyinBuffer.length > 0) {
    if (key === 'Backspace') {
      e.preventDefault();
      state.pinyinBuffer = state.pinyinBuffer.slice(0, -1);
      state.page = 0;
      state.selectedIndex = 0;
      renderCandidates();
      return;
    }

    if (key === 'Escape') {
      e.preventDefault();
      state.pinyinBuffer = '';
      state.page = 0;
      state.selectedIndex = 0;
      renderCandidates();
      return;
    }

    if (key === 'ArrowRight' || key === 'Tab') {
      e.preventDefault();
      const total = state.lastResult?.candidates.length || 0;
      const sliceLen = Math.min(PAGE_SIZE, total - state.page * PAGE_SIZE);
      if (state.selectedIndex + 1 < sliceLen) {
        state.selectedIndex += 1;
      } else if ((state.page + 1) * PAGE_SIZE < total) {
        state.page += 1;
        state.selectedIndex = 0;
      }
      renderCandidates();
      return;
    }

    if (key === 'ArrowLeft') {
      e.preventDefault();
      if (state.selectedIndex > 0) {
        state.selectedIndex -= 1;
      } else if (state.page > 0) {
        state.page -= 1;
        state.selectedIndex = PAGE_SIZE - 1;
      }
      renderCandidates();
      return;
    }

    if (key === ' ') {
      e.preventDefault();
      const target = state.lastResult?.candidates[state.page * PAGE_SIZE + state.selectedIndex];
      if (target) pickCandidate(target);
      return;
    }

    if (/^[1-9]$/.test(key)) {
      const idx = Number(key) - 1;
      const target = state.lastResult?.candidates[state.page * PAGE_SIZE + idx];
      if (target) {
        e.preventDefault();
        pickCandidate(target);
      }
      return;
    }

    if (key === '-' || key === '[') {
      e.preventDefault();
      if (state.page > 0) {
        state.page -= 1;
        state.selectedIndex = 0;
        renderCandidates();
      }
      return;
    }

    if (key === '=' || key === ']') {
      e.preventDefault();
      const totalPages = Math.ceil((state.lastResult?.candidates.length || 0) / PAGE_SIZE);
      if (state.page + 1 < totalPages) {
        state.page += 1;
        state.selectedIndex = 0;
        renderCandidates();
      }
      return;
    }

    if (key === 'Enter') {
      e.preventDefault();
      insertTextAtCursor(state.pinyinBuffer);
      state.pinyinBuffer = '';
      state.page = 0;
      state.selectedIndex = 0;
      renderCandidates();
      return;
    }

    if (PUNCT_MAP[key]) {
      e.preventDefault();
      const target = state.lastResult?.candidates[state.page * PAGE_SIZE + state.selectedIndex];
      if (target) {
        pickCandidate(target);
      }
      insertTextAtCursor(PUNCT_MAP[key]);
      return;
    }
  } else if (state.associations.length > 0 && /^[1-7]$/.test(key)) {
    const assoc = state.associations[Number(key) - 1];
    if (assoc) {
      e.preventDefault();
      insertTextAtCursor(assoc.text);
      state.lastCommitted = assoc.text;
      state.associations = ime.getAssociations(assoc.text);
      renderCandidates();
      return;
    }
  } else if (key === 'Enter' && !e.shiftKey) {
    e.preventDefault();
    sendCurrentMessage();
  }
});

// Segmented controls
function wireSegmented(container, onChange) {
  container.addEventListener('click', (e) => {
    const btn = e.target.closest('button[data-value]');
    if (!btn) return;
    for (const b of container.querySelectorAll('button')) b.classList.remove('active');
    btn.classList.add('active');
    onChange(btn.dataset.value);
  });
}

wireSegmented(el.modeControl, (value) => {
  ime.setOptions({ mode: value });
  state.page = 0;
  renderCandidates();
});

wireSegmented(el.pronControl, (value) => {
  state.pronunciation = value;
  renderCandidates();
});

el.toggleMixedSh.addEventListener('change', () => {
  ime.setOptions({ enableMixedShInput: el.toggleMixedSh.checked });
  renderCandidates();
});

el.toggleRules.addEventListener('change', () => {
  ime.setOptions({ enableRules: el.toggleRules.checked });
  renderCandidates();
});

el.toggleFuzzy.addEventListener('change', () => {
  ime.setOptions({ fuzzy: el.toggleFuzzy.checked });
  renderCandidates();
});

el.toggleAbbr.addEventListener('change', () => {
  ime.setOptions({ enableAbbr: el.toggleAbbr.checked });
  renderCandidates();
});

el.prevPageBtn.addEventListener('click', () => {
  if (state.page > 0) {
    state.page -= 1;
    renderCandidates();
  }
});

el.nextPageBtn.addEventListener('click', () => {
  const totalPages = Math.ceil((state.lastResult?.candidates.length || 0) / PAGE_SIZE);
  if (state.page + 1 < totalPages) {
    state.page += 1;
    renderCandidates();
  }
});

el.sendBtn.addEventListener('click', sendCurrentMessage);
el.clearChatBtn.addEventListener('click', () => {
  state.messages = [];
  renderChat();
});

// Quick try chips & test samples
function tryPinyin(pinyin) {
  state.pinyinBuffer = pinyin;
  state.page = 0;
  renderCandidates();
  el.imeInput.focus();
}

for (const chip of QUICK_CHIPS) {
  const btn = document.createElement('button');
  btn.type = 'button';
  btn.className = 'chip';
  btn.innerHTML = `<strong>${escapeHtml(chip.pinyin)}</strong>${escapeHtml(chip.label)}`;
  btn.addEventListener('click', () => tryPinyin(chip.pinyin));
  el.quickChips.appendChild(btn);
}

for (const sample of TEST_SAMPLES) {
  const btn = document.createElement('button');
  btn.type = 'button';
  btn.className = 'sample-card';
  btn.innerHTML = `
    <div class="sample-card-top">
      <span class="sample-py">${escapeHtml(sample.pinyin)}</span>
      <span class="sample-tag">${escapeHtml(sample.tag)}</span>
    </div>
    <div class="sample-expect">${escapeHtml(sample.expect)}</div>
    <div class="sample-note">${escapeHtml(sample.note)}</div>
  `;
  btn.addEventListener('click', () => tryPinyin(sample.pinyin));
  el.samplesList.appendChild(btn);
}

// Tabs
document.querySelectorAll('.tab').forEach((tab) => {
  tab.addEventListener('click', () => {
    document.querySelectorAll('.tab').forEach((t) => t.classList.remove('active'));
    document.querySelectorAll('.tab-content').forEach((c) => c.classList.remove('active'));
    tab.classList.add('active');
    document.getElementById(`tab-${tab.dataset.tab}`).classList.add('active');
  });
});

// Dictionary browser & live editor
function populateCategories() {
  const cats = new Set(ime.getAllMappings().map((m) => m.category || '自定义'));
  const current = el.dictCategory.value;
  el.dictCategory.innerHTML = '<option value="all">全部分类</option>';
  for (const cat of cats) {
    const opt = document.createElement('option');
    opt.value = cat;
    opt.textContent = cat;
    el.dictCategory.appendChild(opt);
  }
  el.dictCategory.value = cats.has(current) ? current : 'all';
}

function renderDictList() {
  const q = el.dictSearch.value.trim().toLowerCase();
  const cat = el.dictCategory.value;
  const all = ime.getAllMappings();
  const filtered = all.filter((m) => {
    if (cat !== 'all' && m.category !== cat) return false;
    if (!q) return true;
    return (
      m.mandarin.includes(q) ||
      m.word.includes(q) ||
      (m.wugniu || '').toLowerCase().includes(q) ||
      (m.simple || '').toLowerCase().includes(q)
    );
  });

  el.dictCount.textContent = `显示 ${Math.min(filtered.length, 80)} / ${filtered.length} 条映射`;
  el.dictList.innerHTML = '';

  const customSet = new Set(ime.userDict.customEntries.map((c) => `${c.mandarin}::${c.word}`));

  for (const item of filtered.slice(0, 80)) {
    const isCustom = customSet.has(`${item.mandarin}::${item.word}`);
    const row = document.createElement('div');
    row.className = 'dict-row';
    const yh = item.yahwe || ime.mapper.annotateYahwe(item.word);
    row.innerHTML = `
      <div class="dict-row-main">
        <div class="dict-pair">${escapeHtml(item.mandarin)} → <span class="sh-word">${escapeHtml(item.word)}</span></div>
        <div class="dict-meta">${escapeHtml(yh || item.wugniu || '—')}${item.variants?.length ? ` · 异体: ${escapeHtml(item.variants.join('/'))}` : ''}</div>
      </div>
      <div style="display:flex;align-items:center;gap:4px;">
        <span class="dict-cat">${escapeHtml(isCustom ? '自定义' : item.category)}</span>
        ${isCustom ? `<button type="button" class="dict-del" title="删除自定义词条">删</button>` : ''}
      </div>
    `;
    const delBtn = row.querySelector('.dict-del');
    if (delBtn) {
      delBtn.addEventListener('click', () => {
        ime.removeCustomEntry(item.mandarin, item.word);
        populateCategories();
        renderDictList();
        renderCandidates();
      });
    }
    el.dictList.appendChild(row);
  }
}

el.dictSearch.addEventListener('input', renderDictList);
el.dictCategory.addEventListener('change', renderDictList);

el.addDictForm.addEventListener('submit', (e) => {
  e.preventDefault();
  const mandarin = el.dictMandarin.value.trim();
  const word = el.dictWord.value.trim();
  if (!mandarin || !word) return;
  ime.addCustomEntry({
    mandarin,
    word,
    wugniu: el.dictWugniu.value.trim(),
    simple: el.dictSimple.value.trim(),
    gloss: el.dictGloss.value.trim() || '自定义映射',
    weight: 100,
    category: '自定义',
  });
  el.addDictForm.reset();
  populateCategories();
  renderDictList();
  renderCandidates();
});

// Initial render + async load of full open-source dictionaries
populateCategories();
renderDictList();
renderChat();
renderCandidates();
initOpenSourceDicts();
