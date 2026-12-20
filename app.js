(() => {
'use strict';
/* 熱帯医学・寄生虫学 一問一答（個人用・ローカル保存）
   問題データは data/questions.js（PDF「練習問題」「解答解説集」から抽出）。
   学習履歴はこのブラウザの localStorage にのみ保存する。 */
const Q = window.QUIZ_QUESTIONS || [];
const byId = Object.fromEntries(Q.map(q => [q.id, q]));
const TOTAL = Q.length;
const $ = id => document.getElementById(id), app = $('app'), live = $('live');
const KEY = 'tropical-quiz-pwa-v1';
const MODES = {
  all:  {label: '全問題', short: '通常'},
  wrong:{label: '不正解問題のみ', short: '不正解のみ'},
  star: {label: '星マーク付きのみ', short: '星マーク付き'},
  fresh:{label: '未回答問題のみ', short: '未回答のみ'}
};
const MODE_KEYS = Object.keys(MODES);
const initial = () => ({schema: 2, records: {}, stars: {}, sessions: {all: null, wrong: null, star: null, fresh: null}, screen: 'home', mode: 'all', rounds: 0});
let storageOK = true, state = initial();
try {
  const raw = localStorage.getItem(KEY);
  if (raw) {
    const p = JSON.parse(raw);
    if (p && p.schema === 2 && p.records && p.sessions && p.stars) {
      state = Object.assign(initial(), p);
      state.sessions = Object.assign(initial().sessions, p.sessions);
    }
  }
} catch (e) { storageOK = false; }
function save() { try { localStorage.setItem(KEY, JSON.stringify(state)); } catch (e) { storageOK = false; } }

const esc = v => String(v == null ? '' : v).replace(/[&<>"']/g, s => ({'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'}[s]));
const ICON = {
  book: '<svg viewBox="0 0 24 24" width="19" height="19" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 19V5a1 1 0 0 1 1-1h6a3 3 0 0 1 3 3v14a3 3 0 0 0-3-3H5a1 1 0 0 0-1 1Zm10 2a3 3 0 0 1 3-3h3V4h-3a3 3 0 0 0-3 3"/></svg>',
  review: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3.5 5v5h5M3.8 9.6A8 8 0 1 1 5 17"/><path d="m9 12 2 2 4-4"/></svg>',
  play: '<svg viewBox="0 0 24 24" width="18" height="18" fill="currentColor" aria-hidden="true"><path d="M8 5.5c0-.8.9-1.3 1.6-.9l11 6.5c.7.4.7 1.4 0 1.8l-11 6.5c-.7.4-1.6-.1-1.6-.9z"/></svg>',
  star: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round" aria-hidden="true"><path d="m12 3.2 2.7 5.6 6.1.8-4.5 4.2 1.1 6-5.4-3-5.4 3 1.1-6L3.2 9.6l6.1-.8z"/></svg>',
  fresh: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="8.5"/><path d="M12 8v4.5m0 3.2v.1"/></svg>'
};

/* ---------- 集計 ---------- */
const rec = id => state.records[id];
const attempted = id => !!(rec(id) && rec(id).attempts > 0);
const wrongIds = () => Q.filter(q => rec(q.id) && rec(q.id).last === false).map(q => q.id);
const starIds = () => Q.filter(q => state.stars[q.id]).map(q => q.id);
const freshIds = () => Q.filter(q => !attempted(q.id)).map(q => q.id);
const skipTotal = () => Q.reduce((n, q) => n + ((rec(q.id) && rec(q.id).skips) || 0), 0);
function queueFor(mode) {
  if (mode === 'wrong') return wrongIds();
  if (mode === 'star') return starIds();
  if (mode === 'fresh') return freshIds();
  return Q.map(q => q.id);
}
const stats = ids => {
  let good = 0, bad = 0;
  for (const id of ids) { const r = rec(id); if (r && r.last === true) good++; else if (r && r.last === false) bad++; }
  return {good, bad, done: good + bad, total: ids.length, unseen: ids.length - good - bad};
};
const percent = (n, d) => d ? Math.round(n / d * 100) : 0;
function metric(label, value, cls, suffix) {
  return '<div class="stat ' + (cls || '') + '"><span class="stat-label">' + esc(label) + '</span><span class="stat-value">' + esc(value) + (suffix ? '<small>' + esc(suffix) + '</small>' : '') + '</span></div>';
}
function track(s) {
  return '<div class="progress-track" role="progressbar" aria-label="回答済み" aria-valuemin="0" aria-valuemax="' + s.total + '" aria-valuenow="' + s.done + '"><div class="good" style="width:' + percent(s.good, s.total) + '%"></div><div class="bad" style="width:' + percent(s.bad, s.total) + '%"></div></div>';
}
const active = mode => { const s = state.sessions[mode]; return !!(s && !s.finished); };
const current = () => state.sessions[state.mode];
const scrollTop = () => window.scrollTo({top: 0, behavior: 'instant'});
function announce(m) { live.textContent = ''; requestAnimationFrame(() => live.textContent = m); }
function goHome() { state.screen = 'home'; save(); render(); scrollTop(); }

/* ---------- セッション ---------- */
function newSession(mode, confirmReplace) {
  if (confirmReplace === undefined) confirmReplace = true;
  const queue = queueFor(mode);
  if (!queue.length) { announce('該当する問題がありません'); return; }
  if (active(mode) && confirmReplace && !window.confirm('このモードの途中の進捗を終了し、最初から始めますか？ 学習記録は残ります。')) return;
  state.sessions[mode] = {queue, index: 0, selected: [], written: '', revealed: false, scored: null, skipped: false, finished: false, answers: {}, startedAt: Date.now()};
  state.mode = mode; state.screen = 'quiz'; save(); render(); scrollTop();
}
function resume(mode) { if (!active(mode)) return; state.mode = mode; state.screen = 'quiz'; save(); render(); scrollTop(); }
function activeButton(mode, klass, label) {
  const s = state.sessions[mode];
  return active(mode) ? '<button class="btn ' + klass + '" data-action="resume" data-mode="' + mode + '">' + esc(label) + '（第' + s.queue[s.index] + '問）</button>' : '';
}

/* ---------- ホーム ---------- */
function modeCard(mode, icon, blurb, extraCls) {
  const n = queueFor(mode).length, dis = n ? '' : 'disabled';
  return '<section class="card mode-card ' + (extraCls || '') + '"><div><div class="mode-card-top"><div class="card-icon">' + icon + '</div><h2>' + esc(MODES[mode].label) + '</h2></div>' +
    '<p class="review-number">' + n + '<span> 問</span></p><p class="mode-blurb">' + blurb + '</p></div><div class="review-controls">' +
    (active(mode) ? activeButton(mode, 'primary', '続きから') + '<button class="btn secondary" data-action="start" data-mode="' + mode + '" ' + dis + '>最初からやり直す</button>'
      : '<button class="btn secondary" data-action="start" data-mode="' + mode + '" ' + dis + '>' + (n ? 'この' + n + '問を解く' : '該当なし') + '</button>') + '</div></section>';
}
function renderHome() {
  const allIds = Q.map(q => q.id), s = stats(allIds);
  const acc = s.done ? percent(s.good, s.done) + '%' : '—';
  const groups = Object.values(Q.reduce((m, q) => { if (!m[q.lecture]) m[q.lecture] = {number: q.lecture, title: q.topic, ids: []}; m[q.lecture].ids.push(q.id); return m; }, {}));
  const nChoice = Q.filter(q => q.type === 'choice').length, nWritten = TOTAL - nChoice;
  app.innerHTML = '<section class="screen-intro"><div><h1>学習ホーム</h1><p class="subtle">全' + TOTAL + '問。出題モードを選んで始めます。</p></div></section>' +
  '<div class="dashboard"><section class="card hero"><div><div class="mode-label">' + ICON.book + ' 通常モード</div><h2>全' + TOTAL + '問に挑戦</h2><p>選択問題' + nChoice + '問・記述問題' + nWritten + '問。答えるたびに正解と解説を確認できます。</p></div><div class="hero-actions">' +
  (active('all') ? activeButton('all', 'light', '続きから') + '<button class="btn subtle-hero" data-action="start" data-mode="all">最初から</button>'
    : '<button class="btn light" data-action="start" data-mode="all">' + ICON.play + ' ' + (state.rounds ? 'もう一周する' : '学習を始める') + '</button>') + '</div></section>' +
  modeCard('wrong', ICON.review, '直近で不正解（スキップ含む）だった問題。正解すると外れます。') +
  '</div><div class="mode-grid">' +
  modeCard('star', ICON.star, '☆で登録した問題。自分で解除するまで残ります。', 'star-card') +
  modeCard('fresh', ICON.fresh, 'まだ一度も回答・スキップしていない問題。', 'fresh-card') +
  '</div><div class="dashboard" style="margin-top:20px">' +
  '<section class="card progress-card"><div class="card-head"><h2>学習状況</h2><span class="subtle">全問完了 ' + state.rounds + ' 周</span></div><div class="stats stats5">' +
  metric('回答済み', s.done, '', ' /' + TOTAL) + metric('直近で正解', s.good, 'correct', '問') + metric('要復習', s.bad, 'wrong', '問') + metric('星マーク', starIds().length, 'starred', '問') + metric('直近正答率', acc) + '</div>' + track(s) +
  '<div class="progress-meta"><div class="legend"><span><i class="dot green"></i>正答</span><span><i class="dot amber"></i>不正解（スキップ含む）</span><span><i class="dot gray"></i>未回答</span></div><span>' + percent(s.done, TOTAL) + '% 完了 · スキップ累計 ' + skipTotal() + ' 回</span></div></section>' +
  '<section class="card lectures"><div class="card-head"><h2>講義ごとの進捗</h2><span class="subtle">直近の解答結果</span></div>' +
  groups.map(g => { const p = stats(g.ids); return '<div class="lecture-row"><span class="lecture-label">第' + g.number + '講</span><span class="lecture-name">' + esc(g.title) + '</span>' + track(p) + '<span class="lecture-count">' + p.done + ' / ' + p.total + '</span></div>'; }).join('') + '</section></div>' +
  '<section class="card kbd-card"><h2>キーボード操作</h2><p class="kbd-line"><kbd>1</kbd>〜<kbd>5</kbd> 選択肢を選ぶ／解除 · <kbd>Enter</kbd> 回答を確定・次の問題へ · <kbd>S</kbd> スキップ（不正解として記録） · <kbd>F</kbd> 星マークの登録・解除</p></section>' +
  '<div class="footnote"><span>' + (storageOK ? '学習記録（正誤・スキップ・星マーク・進捗）はこのブラウザに保存されます。別の端末・ブラウザには同期しません。' : 'このブラウザでは学習記録を保存できません。ページを閉じると記録が失われます。') +
  '<br>出典：配布練習問題（2026）・校正済み解答解説集（PDFから抽出）。試験学習用・個人用。</span><span class="foot-actions"><button class="reset" data-action="unstar-all">星をすべて解除</button><button class="reset" data-action="reset">学習記録をリセット</button></span></div>';
}

/* ---------- 記録 ---------- */
function updateRecord(s, q, ok, skipped) {
  if (s.scored !== null) return;
  s.scored = ok; s.skipped = !!skipped; s.answers[q.id] = ok;
  const r = state.records[q.id] || {attempts: 0, correct: 0, incorrect: 0, skips: 0, last: null, lastSkip: false};
  r.attempts++; if (ok) r.correct++; else r.incorrect++;
  if (skipped) r.skips = (r.skips || 0) + 1;
  r.last = ok; r.lastSkip = !!skipped; r.updated = Date.now(); state.records[q.id] = r; save();
}
const isCorrect = (q, sel) => [...sel].sort().join('') === q.answer.slice().sort().join('');
const expandLabel = lab => {
  const ls = lab.match(/[A-E]/g) || [];
  if (/[〜~]/.test(lab) && ls.length >= 2) { const out = []; for (let c = ls[0].charCodeAt(0); c <= ls[ls.length - 1].charCodeAt(0); c++) out.push(String.fromCharCode(c)); return out; }
  return ls;
};

/* ---------- 出題画面 ---------- */
function figureHtml(q) {
  if (!q.figure) return '';
  const f = q.figure;
  return '<figure class="figure">' + f.images.map(src => '<a href="' + esc(src) + '" target="_blank" rel="noopener"><img src="' + esc(src) + '" alt="' + esc(f.caption || '解説の図') + '" loading="lazy"></a>').join('') +
    (f.caption ? '<figcaption>' + esc(f.caption) + '</figcaption>' : '') + (f.note ? '<p class="fig-note">' + esc(f.note) + '</p>' : '') + '</figure>';
}
function explanationsHtml(q, s) {
  const covered = new Set();
  let html = '<h2>解説</h2><p class="src-note">校正済み解答解説集の記載どおりに表示しています。</p><div class="explanations">';
  q.explain.forEach(ex => {
    const ls = expandLabel(ex.label); ls.forEach(l => covered.add(l));
    const single = ls.length === 1 && !/[〜~・]/.test(ex.label);
    const isAns = ls.every(l => q.answer.includes(l)) && ls.length > 0;
    const chosen = ls.some(l => s.selected.includes(l));
    let cls = isAns ? 'correct' : (chosen && !isAns ? 'incorrect-selected' : '');
    let title = ls.length && single ? esc(ls[0] + '. ' + q.options[ls[0]]) : (isAns ? ls.map(l => esc(l + '. ' + q.options[l])).join('<br>') : '選択肢 ' + esc(ex.label));
    let tag = isAns ? (chosen ? '正答 · あなたの選択' : '正答') : (single ? (chosen ? 'あなたの選択 · 不正解' : '解答以外') : '');
    html += '<article class="explanation ' + cls + '"><div class="expl-head"><div class="expl-letter wide">' + esc(ex.label) + '</div><div class="expl-title">' + title + (tag ? '<span class="expl-tag">' + tag + '</span>' : '') + '</div></div><div class="expl-body">' + esc(ex.text) + '</div></article>';
  });
  html += '</div>';
  const missing = Object.keys(q.options).filter(k => !covered.has(k));
  if (missing.length) html += '<p class="missing">※ 解答解説集には、選択肢 ' + esc(missing.join('・')) + ' の個別の解説の記載がありません。</p>';
  return html + figureHtml(q);
}
function renderQuiz() {
  const s = current();
  if (!s || s.finished || s.index >= s.queue.length) { state.screen = (s && s.finished) ? 'summary' : 'home'; save(); return render(); }
  const q = byId[s.queue[s.index]];
  if (!q) { s.index++; save(); return render(); }
  const total = s.queue.length, answered = Object.keys(s.answers).length;
  const actual = state.records[q.id], starred = !!state.stars[q.id];
  const top = '<div class="quiz-status"><div><div class="kicker">' + esc(MODES[state.mode].label) + ' · 第' + q.lecture + '講</div><span class="subtle">' + esc(q.topic) + '</span></div><div class="status-count"><strong>' + (s.index + 1) + '</strong> / ' + total + ' 問</div></div>' +
    '<div class="progress-track quiz-progress" role="progressbar" aria-label="今回の進捗" aria-valuenow="' + answered + '" aria-valuemax="' + total + '" aria-valuemin="0"><span class="done" style="width:' + percent(answered, total) + '%"></span></div>';
  let content = '<div class="question-head"><span class="question-id">第' + q.id + '問</span><span class="pill">' + (q.type === 'written' ? '記述' : q.count + 'つ選択') + '</span>' +
    (actual && actual.last === false && !s.revealed ? '<span class="pill warn">要復習</span>' : '') +
    '<button class="star-btn' + (starred ? ' on' : '') + '" data-action="star" aria-pressed="' + starred + '" aria-label="' + (starred ? '星マークを解除' : '星マークを付ける') + '" title="星マーク (F)"><span class="star-glyph" aria-hidden="true">' + (starred ? '★' : '☆') + '</span><span class="star-text">' + (starred ? '登録済み' : '星マーク') + '</span></button></div>' +
    '<h1 class="question ' + (q.question.length > 150 ? 'long' : '') + '">' + esc(q.question) + '</h1>';
  const keys = q.type === 'choice' ? Object.keys(q.options) : [];
  if (q.type === 'choice') {
    content += '<div class="instruction"><span>' + q.count + 'つ選んでください</span><span>' + s.selected.length + ' / ' + q.count + '</span></div><div class="options" role="group" aria-label="選択肢">';
    keys.forEach((key, i) => {
      const chose = s.selected.includes(key), ok = q.answer.includes(key);
      const cls = s.revealed ? (ok ? 'answer-correct' : chose ? 'answer-wrong' : 'answer-neutral') : (chose ? 'selected' : '');
      content += '<button class="option ' + (q.count > 1 ? 'multi ' : '') + cls + '" data-action="select" data-key="' + key + '" aria-pressed="' + chose + '" ' + (s.revealed ? 'disabled' : '') + '><span class="letter">' + key + '</span><span class="option-text">' + esc(q.options[key]) + '</span><span class="kbd-hint" aria-hidden="true">' + (i + 1) + '</span><span class="mark" aria-hidden="true"></span></button>';
    });
    content += '</div>';
    if (!s.revealed) content += '<div class="quiz-action"><button class="btn skip" data-action="skip">スキップ<span class="kbd-hint-inline"> (S)</span></button><button class="btn primary" data-action="submit" ' + (s.selected.length !== q.count ? 'disabled' : '') + '>回答する<span class="kbd-hint-inline"> (Enter)</span></button></div><p class="action-note">回答後に正解・解説が表示されます。スキップすると不正解として記録され、正解と解説が表示されます。</p>';
  } else {
    content += '<label for="written" class="written-label">自分の解答を入力（任意）</label><textarea id="written" placeholder="答えを思い出して書いてみよう" ' + (s.revealed ? 'disabled' : '') + '>' + esc(s.written) + '</textarea>';
    if (!s.revealed) content += '<div class="quiz-action"><button class="btn skip" data-action="skip">スキップ<span class="kbd-hint-inline"> (S)</span></button><button class="btn primary" data-action="reveal">解答例を見る<span class="kbd-hint-inline"> (Enter)</span></button></div><p class="action-note">解答例を確認して自己採点します。スキップすると不正解として記録されます。</p>';
  }
  let result = '';
  if (s.revealed) {
    const banner = s.skipped ? ['bad skipped', '⏭', 'スキップ（不正解として記録しました）'] : (s.scored === true ? ['good', '✓', '正解！'] : ['bad', '×', '不正解']);
    if (q.type === 'choice') {
      const answerText = q.answer.map(k => k + '. ' + q.options[k]).join(' ／ ');
      result = '<section class="result" id="result" aria-label="回答結果"><div class="result-banner ' + banner[0] + '"><span class="result-icon" aria-hidden="true">' + banner[1] + '</span><div><div class="result-status">' + banner[2] + '</div><p class="result-answer"><strong>正解 ' + q.answer.join('・') + '</strong>　' + esc(answerText) + '</p></div></div><div class="result-content">' + explanationsHtml(q, s) + '</div></section>';
    } else {
      result = '<section class="result" id="result" aria-label="解答例"><div class="result-banner ' + (s.skipped ? 'bad skipped' : 'model') + '"><span class="result-icon" aria-hidden="true">' + (s.skipped ? '⏭' : '✓') + '</span><div><div class="result-status">' + (s.skipped ? 'スキップ（不正解として記録しました）' : '解答例') + '</div><p class="result-answer">' + (s.skipped ? '解答例を確認しよう。' : '要点が押さえられているか確認しよう。') + '</p></div></div><div class="result-content"><div class="model-answer">' + esc(q.answerText) + '</div>' +
        (s.scored === null ? '<div class="self-score"><button class="btn score-no" data-action="self-no">まだできなかった<span class="kbd-hint-inline"> (2)</span></button><button class="btn score-yes" data-action="self-yes">できた<span class="kbd-hint-inline"> (1)</span></button></div>' : '<p class="self-feedback">' + (s.skipped ? '不正解として記録しました' : s.scored ? '✓ 正答として記録しました' : '復習リストに追加しました') + '</p>') + figureHtml(q) + '</div></section>';
    }
    if (s.scored !== null) result += '<div class="next-bar"><div class="next-inner"><button class="btn secondary" data-action="home">中断</button><button class="btn primary" data-action="next">' + (s.index === total - 1 ? '結果を見る' : '次の問題へ') + '<span class="kbd-hint-inline"> (Enter)</span></button></div></div>';
  }
  app.innerHTML = '<div class="quiz-shell">' + top + '<section class="card quiz-card">' + content + '</section>' + result + '</div>';
  const ta = $('written'); if (ta) ta.addEventListener('input', e => { s.written = e.target.value; save(); });
}
function renderSummary() {
  const s = current(); if (!s || !s.finished) { goHome(); return; }
  const results = Object.values(s.answers), good = results.filter(x => x === true).length, bad = results.length - good;
  app.innerHTML = '<section class="card summary"><div class="summary-icon" aria-hidden="true">✓</div><h1>' + esc(MODES[state.mode].label) + ' おつかれさま！</h1><p class="subtle">' + s.queue.length + ' 問の学習を終えました。</p><div class="stats">' + metric('正解', good, 'correct', '問') + metric('不正解', bad, 'wrong', '問') + metric('正答率', percent(good, s.queue.length), '', '%') + '</div>' +
    '<div class="actions"><button class="btn primary full" data-action="start" data-mode="wrong" ' + (!wrongIds().length ? 'disabled' : '') + '>不正解の問題を復習する（' + wrongIds().length + '問）</button><button class="btn secondary full" data-action="start" data-mode="all">全' + TOTAL + '問をもう一周</button><button class="btn secondary full" data-action="home">学習ホームに戻る</button></div><p class="aux">不正解問題モードでは、正解した問題はリストから外れます。</p></section>';
}
function render() {
  if (state.screen === 'quiz') renderQuiz(); else if (state.screen === 'summary') renderSummary(); else renderHome();
  $('homeBtn').style.visibility = state.screen === 'home' ? 'hidden' : 'visible';
}
function revealResult() { render(); requestAnimationFrame(() => { const r = $('result'); if (r) r.scrollIntoView({behavior: 'smooth', block: 'start'}); }); }

/* ---------- 操作（クリック・キーボード共通のアクション） ---------- */
function ctx() { const s = current(), q = s && byId[s.queue[s.index]]; return (state.screen === 'quiz' && s && q && !s.finished) ? {s, q} : null; }
function rerenderKeepScroll(focusSel) {
  const y = window.scrollY; render(); window.scrollTo(0, y);
  if (focusSel) { const b = app.querySelector(focusSel); if (b) b.focus({preventScroll: true}); }
}
function doSelect(key) {
  const c = ctx(); if (!c || c.s.revealed || c.q.type !== 'choice' || !(key in c.q.options)) return;
  const {s, q} = c;
  if (q.count === 1) s.selected = s.selected.includes(key) ? [] : [key];
  else if (s.selected.includes(key)) s.selected = s.selected.filter(k => k !== key);
  else if (s.selected.length < q.count) s.selected.push(key);
  else { announce(q.count + 'つ選択済みです。ほかの選択肢を解除してください。'); return; }
  save(); rerenderKeepScroll('[data-action="select"][data-key="' + key + '"]');
}
function doSubmit() {
  const c = ctx(); if (!c || c.s.revealed || c.q.type !== 'choice' || c.s.selected.length !== c.q.count) return;
  c.s.revealed = true; updateRecord(c.s, c.q, isCorrect(c.q, c.s.selected), false); save();
  announce(c.s.scored ? '正解です' : '不正解です'); revealResult();
}
function doReveal() {
  const c = ctx(); if (!c || c.s.revealed || c.q.type !== 'written') return;
  c.s.revealed = true; save(); announce('解答例を表示しました'); revealResult();
}
function doSkip() {
  const c = ctx(); if (!c || c.s.revealed) return;
  c.s.revealed = true; updateRecord(c.s, c.q, false, true); save();
  announce('スキップしました。不正解として記録し、正解と解説を表示します'); revealResult();
}
function doSelfScore(yes) {
  const c = ctx(); if (!c || c.q.type !== 'written' || !c.s.revealed || c.s.scored !== null) return;
  updateRecord(c.s, c.q, yes, false); render(); announce('自己採点を記録しました');
  requestAnimationFrame(() => { const nb = app.querySelector('.next-bar'); if (nb) nb.scrollIntoView({block: 'nearest'}); });
}
function doNext() {
  const c = ctx(); if (!c || c.s.scored === null) return;
  const {s} = c;
  if (s.index === s.queue.length - 1) { s.finished = true; if (state.mode === 'all') state.rounds++; state.screen = 'summary'; }
  else { s.index++; s.selected = []; s.written = ''; s.revealed = false; s.scored = null; s.skipped = false; }
  save(); render(); scrollTop();
}
function doStar() {
  const c = ctx(); if (!c) return;
  if (state.stars[c.q.id]) delete state.stars[c.q.id]; else state.stars[c.q.id] = true;
  save(); rerenderKeepScroll('[data-action="star"]');
  announce(state.stars[c.q.id] ? '星マークを付けました' : '星マークを解除しました');
}
app.addEventListener('click', e => {
  const b = e.target.closest('button[data-action]'); if (!b || b.disabled) return;
  const {action, mode, key} = b.dataset;
  switch (action) {
    case 'home': goHome(); return;
    case 'start': newSession(mode); return;
    case 'resume': resume(mode); return;
    case 'reset':
      if (window.confirm('正誤・スキップの記録と途中経過をすべて削除しますか？（星マークは残ります）この操作は取り消せません。')) {
        state.records = {}; state.sessions = initial().sessions; state.rounds = 0; state.screen = 'home'; save(); render(); scrollTop(); announce('学習記録をリセットしました');
      } return;
    case 'unstar-all':
      if (starIds().length && window.confirm('すべての星マークを解除しますか？')) { state.stars = {}; save(); render(); announce('星マークをすべて解除しました'); } return;
    case 'select': doSelect(key); return;
    case 'submit': doSubmit(); return;
    case 'reveal': doReveal(); return;
    case 'skip': doSkip(); return;
    case 'star': doStar(); return;
    case 'self-yes': doSelfScore(true); return;
    case 'self-no': doSelfScore(false); return;
    case 'next': doNext(); return;
  }
});
$('brand').addEventListener('click', goHome); $('homeBtn').addEventListener('click', goHome);

/* ---------- キーボード ---------- */
document.addEventListener('keydown', e => {
  if (e.isComposing || e.metaKey || e.ctrlKey || e.altKey) return;
  const t = e.target, typing = t && (t.tagName === 'TEXTAREA' || t.tagName === 'INPUT' || t.isContentEditable);
  if (typing) { if (e.key === 'Escape') t.blur(); return; }
  const c = ctx(); if (!c) return;
  const {s, q} = c, k = e.key;
  if (/^[1-9]$/.test(k)) {
    if (q.type === 'choice' && !s.revealed) { const keys = Object.keys(q.options); if (+k <= keys.length) { e.preventDefault(); doSelect(keys[+k - 1]); } }
    else if (q.type === 'written' && s.revealed && s.scored === null) { if (k === '1') { e.preventDefault(); doSelfScore(true); } else if (k === '2') { e.preventDefault(); doSelfScore(false); } }
    return;
  }
  if (k === 'Enter') {
    if (e.repeat) { e.preventDefault(); return; }
    if (t && t.tagName === 'A') return;
    e.preventDefault();
    if (!s.revealed) { if (q.type === 'choice') doSubmit(); else doReveal(); }
    else if (s.scored !== null) doNext();
    return;
  }
  if (k === 's' || k === 'S') { e.preventDefault(); if (!e.repeat) doSkip(); return; }
  if (k === 'f' || k === 'F') { e.preventDefault(); if (!e.repeat) doStar(); return; }
});

/* ---------- 起動 ---------- */
render();
if ('serviceWorker' in navigator && /^https?:$/.test(location.protocol)) {
  window.addEventListener('load', () => { navigator.serviceWorker.register('./sw.js').catch(() => {}); });
}
})();
