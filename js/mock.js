// Mock exams: build a paper with the real exam's topic mix, run it with a timer, score with negative marks.
import { D, exam, poolFor, patternFor, subjectName, isPYQ } from './data.js';
import { S, save, record, qStat } from './store.js';
import { $, $$, esc, shuffle, fmtTime, toast, OPT_KEYS } from './util.js';

const SUBJECT_ORDER = ['history', 'renaissance', 'geography', 'economics', 'constitution', 'civics', 'arts', 'computer',
  'current', 'biology', 'physics', 'chemistry', 'maths', 'mental', 'english', 'malayalam'];

// source: 'mix' = previous-year questions first, then model questions; 'pyq' = only previous-year; 'model' = only model.
export function buildMock(examId, count, source = 'mix') {
  const pattern = patternFor(examId);
  let pool = poolFor(examId);
  if (source === 'pyq') pool = pool.filter(isPYQ);
  if (source === 'model') pool = pool.filter(q => !isPYQ(q));
  // Unseen questions first, then the ones answered wrong, then the rest; previous-year questions ahead in 'mix'.
  const rank = q => { const st = qStat(q.id); return (st ? (st.bad > st.ok ? 1 : 2) : 0) * 2 + (source === 'mix' && !isPYQ(q) ? 1 : 0); };
  const bySub = {};
  for (const q of shuffle(pool).sort((a, b) => rank(a) - rank(b))) (bySub[q.s] ||= []).push(q);
  const total = Object.values(pattern).reduce((a, b) => a + b, 0);
  const picked = [];
  const used = new Set();
  // Share questions between topics as in the real paper.
  for (const s of SUBJECT_ORDER) {
    if (!pattern[s]) continue;
    const want = Math.round(pattern[s] * count / total);
    for (const q of (bySub[s] || []).slice(0, want)) { picked.push(q); used.add(q.id); }
  }
  // If a topic didn't have enough questions yet, fill from the rest.
  if (picked.length < count) {
    for (const q of shuffle(pool)) { if (picked.length >= count) break; if (!used.has(q.id)) { picked.push(q); used.add(q.id); } }
  }
  const list = picked.slice(0, count);
  list.sort((a, b) => SUBJECT_ORDER.indexOf(a.s) - SUBJECT_ORDER.indexOf(b.s));
  return list.map(q => q.id);
}

export function scoreRun(run) {
  let ok = 0, bad = 0, skip = 0;
  const per = {};
  run.qids.forEach((id, i) => {
    const q = D.byId[id]; if (!q) return;
    const p = per[q.s] ||= { n: 0, ok: 0, bad: 0, skip: 0 };
    p.n++;
    const a = run.ans[i];
    if (a == null) { skip++; p.skip++; } else if (a === q.a) { ok++; p.ok++; } else { bad++; p.bad++; }
  });
  const neg = run.neg ? bad / 3 : 0;
  const marks = Math.round((ok - neg) * 100) / 100;
  return { ok, bad, skip, marks, total: run.qids.length, per };
}

let timerId = null;
export function stopTimer() { clearInterval(timerId); timerId = null; }

// ---------- Mock home ----------
export function renderMockHome(el) {
  const st = S();
  const ex = st.settings.exam;
  const run = st.mockRun;

  el.innerHTML = `
    <h1>⏱️ മോക്ക് ടെസ്റ്റ്</h1>
    <p class="muted">യഥാർത്ഥ PSC പരീക്ഷ പോലെ: സമയപരിധി, ഓരോ തെറ്റിനും ⅓ മാർക്ക് കുറയ്ക്കൽ, മാർക്ക് ലിസ്റ്റ്. ${D.analysis.length ? `വിഷയങ്ങളുടെ അനുപാതം ${D.analysis.length} മുൻവർഷ ചോദ്യപേപ്പറുകൾ വിശകലനം ചെയ്ത് തയ്യാറാക്കിയത്.` : ''}</p>
    ${run ? `<div class="card"><b>നിർത്തിവെച്ച പരീക്ഷയുണ്ട്</b><p class="muted small">${esc(exam(run.exam).ml)} · ${run.qids.length} ചോദ്യങ്ങൾ</p>
      <div class="row"><a class="btn" href="#/mock/run">തുടരുക ▶</a><button class="btn ghost" id="discard">ഉപേക്ഷിക്കുക</button></div></div>` : ''}
    <div class="card">
      <label class="field"><span>പരീക്ഷ</span>
        <select id="mex">${D.exams.map(e => `<option value="${e.id}" ${e.id === ex ? 'selected' : ''}>${esc(e.ml)} (${e.level === '12' ? 'പ്ലസ് ടു' : 'പത്താം'} തലം)</option>`).join('')}</select></label>
      <label class="field"><span>ചോദ്യങ്ങളുടെ എണ്ണം</span>
        <select id="mcount"><option value="25">25 (ചെറിയ ടെസ്റ്റ്)</option><option value="50">50</option><option value="100" selected>100 (പൂർണ്ണ പരീക്ഷ)</option></select></label>
      <label class="field"><span>ചോദ്യങ്ങൾ എവിടെ നിന്ന്</span>
        <select id="msrc"><option value="mix" selected>മിക്സ് — മുൻവർഷ ചോദ്യങ്ങൾക്ക് മുൻഗണന (ശുപാർശ)</option><option value="pyq">മുൻവർഷ PSC ചോദ്യങ്ങൾ മാത്രം</option><option value="model">മാതൃകാ ചോദ്യങ്ങൾ മാത്രം</option></select></label>
      <label class="field"><span>സമയം (മിനിറ്റ്)</span><input type="number" id="mmin" min="5" max="240" value="75"></label>
      <label class="switch"><span>നെഗറ്റീവ് മാർക്ക് (തെറ്റിന് −⅓)</span><input type="checkbox" id="mneg" checked></label>
      <p class="small muted" id="mavail"></p>
      <button class="btn block" id="mstart">പരീക്ഷ തുടങ്ങുക 🚀</button>
    </div>
    <h2>മുൻ ഫലങ്ങൾ</h2>
    <div class="list">${st.mocks.length ? st.mocks.slice().reverse().map(m => `
      <a href="#/mock/result/${m.id}"><span>${esc(exam(m.exam).ml)}<br><span class="small muted">${new Date(m.end).toLocaleString('en-IN')}</span></span>
      <b>${m.score.marks} / ${m.score.total}</b></a>`).join('') : '<p class="muted">ഇതുവരെ മോക്ക് ടെസ്റ്റ് എഴുതിയിട്ടില്ല.</p>'}</div>`;

  const upd = () => {
    const c = +$('#mcount').value;
    $('#mmin').value = Math.round(c * 0.75);
    const src = $('#msrc').value;
    const a = poolFor($('#mex').value).filter(q => src === 'pyq' ? isPYQ(q) : src === 'model' ? !isPYQ(q) : true).length;
    $('#mavail').textContent = a < c ? `ഇപ്പോൾ ഈ തലത്തിൽ ${a} ചോദ്യങ്ങൾ മാത്രമേ ഉള്ളൂ — ടെസ്റ്റിൽ ${a} ചോദ്യങ്ങൾ ഉണ്ടാകും. പുതിയ ചോദ്യങ്ങൾ ചേർത്തുകൊണ്ടിരിക്കുന്നു.` : '';
  };
  $('#mcount').onchange = upd; $('#mex').onchange = upd; $('#msrc').onchange = upd; upd();
  if (run) $('#discard').onclick = () => { if (confirm('ഈ പരീക്ഷ ഉപേക്ഷിക്കണോ?')) { st.mockRun = null; save(); renderMockHome(el); } };
  $('#mstart').onclick = () => {
    if (st.mockRun && !confirm('നിർത്തിവെച്ച പരീക്ഷ ഉപേക്ഷിച്ച് പുതിയത് തുടങ്ങണോ?')) return;
    const examId = $('#mex').value, count = +$('#mcount').value;
    const qids = buildMock(examId, count, $('#msrc').value);
    if (!qids.length) return toast('ചോദ്യങ്ങൾ ലഭ്യമല്ല');
    const mins = Math.max(1, +$('#mmin').value || 75);
    st.mockRun = { id: 'm' + Date.now(), exam: examId, qids, ans: Array(qids.length).fill(null), marked: [], cur: 0,
      start: Date.now(), dur: Math.round(mins * 60 * qids.length / count), neg: $('#mneg').checked };
    save(true);
    location.hash = '#/mock/run';
  };
}

// ---------- Running a mock ----------
export function renderMockRun(el) {
  const st = S();
  const run = st.mockRun;
  if (!run) { location.hash = '#/mock'; return; }
  document.body.classList.add('hide-tabs');
  el.innerHTML = `
    <div class="mockbar">
      <button class="btn ghost" id="pal" style="min-height:40px;padding:6px 12px">☰ <span id="qpos"></span></button>
      <span class="timer" id="timer">--:--</span>
      <button class="btn" id="submit" style="min-height:40px;padding:6px 14px">സമർപ്പിക്കുക</button>
    </div>
    <div id="mq" class="mq"></div>
    <div class="row between" style="margin-top:14px">
      <button class="btn ghost" id="prev">◀ മുമ്പ്</button>
      <button class="btn ghost" id="mark">🔖 റിവ്യൂ</button>
      <button class="btn ghost" id="clear">✖ മായ്ക്കുക</button>
      <button class="btn" id="next">അടുത്തത് ▶</button>
    </div>
    <p class="small muted" style="margin-top:14px">⌨️ ലാപ്‌ടോപ്പിൽ: 1-4 / A-D ഉത്തരം, ← → ചോദ്യം മാറ്റാൻ</p>`;

  const showQ = () => {
    const i = run.cur, q = D.byId[run.qids[i]];
    $('#qpos').textContent = `${i + 1}/${run.qids.length}`;
    $('#mq').innerHTML = `<span class="chip">${esc(subjectName(q.s))}</span>
      <div class="qtext">${i + 1}. ${esc(q.q)}</div>
      ${q.o.map((o, k) => `<button class="mopt ${run.ans[i] === k ? 'sel' : ''}" data-k="${k}"><span class="k">${OPT_KEYS[k]}</span><span>${esc(o)}</span></button>`).join('')}`;
    $$('.mopt', el).forEach(b => b.onclick = () => { run.ans[i] = +b.dataset.k; save(); showQ(); });
    $('#mark').textContent = run.marked.includes(i) ? '🔖 റിവ്യൂ ✓' : '🔖 റിവ്യൂ';
    $('#prev').disabled = i === 0;
    $('#next').textContent = i === run.qids.length - 1 ? 'പാലറ്റ് ☰' : 'അടുത്തത് ▶';
  };
  const go = d => { run.cur = Math.min(run.qids.length - 1, Math.max(0, run.cur + d)); save(); showQ(); scrollTo(0, 0); };
  $('#prev').onclick = () => go(-1);
  $('#next').onclick = () => run.cur === run.qids.length - 1 ? palette() : go(1);
  $('#clear').onclick = () => { run.ans[run.cur] = null; save(); showQ(); };
  $('#mark').onclick = () => {
    const k = run.marked.indexOf(run.cur);
    k >= 0 ? run.marked.splice(k, 1) : run.marked.push(run.cur);
    save(); showQ();
  };
  $('#pal').onclick = palette;
  $('#submit').onclick = () => {
    const left = run.ans.filter(a => a == null).length;
    if (confirm(left ? `${left} ചോദ്യങ്ങൾ ഉത്തരം നൽകിയിട്ടില്ല. സമർപ്പിക്കണോ?` : 'പരീക്ഷ സമർപ്പിക്കണോ?')) finish();
  };

  function palette() {
    const sh = document.createElement('div');
    sh.className = 'sheet';
    const answered = run.ans.filter(a => a != null).length;
    sh.innerHTML = `<div><div class="row between"><h3>ചോദ്യ പാലറ്റ്</h3><button class="btn ghost" id="cls" style="min-height:36px">✕</button></div>
      <div class="legend"><span><i style="background:var(--ok)"></i>ഉത്തരം നൽകി (${answered})</span><span><i style="background:var(--warn)"></i>റിവ്യൂ (${run.marked.length})</span><span><i></i>ബാക്കി (${run.qids.length - answered})</span></div>
      <div class="palette">${run.qids.map((_, i) => `<button data-i="${i}" class="${run.ans[i] != null ? 'ans' : ''} ${run.marked.includes(i) ? 'mark' : ''} ${i === run.cur ? 'cur' : ''}">${i + 1}</button>`).join('')}</div></div>`;
    document.body.appendChild(sh);
    sh.onclick = e => {
      if (e.target === sh || e.target.id === 'cls') return sh.remove();
      const b = e.target.closest('[data-i]');
      if (b) { run.cur = +b.dataset.i; save(); showQ(); sh.remove(); }
    };
  }

  function finish(auto = false) {
    stopTimer();
    $$('.sheet').forEach(s => s.remove());
    const score = scoreRun(run);
    const result = { id: run.id, exam: run.exam, qids: run.qids, ans: run.ans, neg: run.neg, start: run.start, end: Date.now(),
      used: Math.min(run.dur, Math.round((Date.now() - run.start) / 1000)), dur: run.dur, score };
    // Mock answers also feed the spaced-repetition memory.
    run.qids.forEach((id, i) => { if (run.ans[i] != null) record(D.byId[id], run.ans[i] === D.byId[id].a); });
    st.mocks.push(result);
    if (st.mocks.length > 50) st.mocks.shift();
    st.mockRun = null;
    save(true);
    if (auto) toast('⏰ സമയം കഴിഞ്ഞു! ഉത്തരങ്ങൾ സമർപ്പിച്ചു.', 3500);
    location.hash = '#/mock/result/' + result.id;
  }

  const tick = () => {
    const left = run.dur - (Date.now() - run.start) / 1000;
    const t = $('#timer'); if (!t) return stopTimer();
    t.textContent = fmtTime(left);
    t.classList.toggle('low', left <= 300);
    if (left <= 0) finish(true);
  };
  stopTimer(); timerId = setInterval(tick, 1000); tick();

  el._key = e => {
    if (e.target?.matches?.('input,select,textarea')) return;
    const k = e.key.toUpperCase();
    const idx = '1234'.indexOf(k) >= 0 ? '1234'.indexOf(k) : 'ABCD'.indexOf(k);
    if (idx >= 0 && k.length === 1) { run.ans[run.cur] = idx; save(); showQ(); }
    else if (e.key === 'ArrowRight') go(1);
    else if (e.key === 'ArrowLeft') go(-1);
  };
  addEventListener('keydown', el._key);
  showQ();
}

// ---------- Result / mark list ----------
export function renderMockResult(el, id) {
  const m = S().mocks.find(x => x.id === id);
  if (!m) { el.innerHTML = '<p>ഫലം കണ്ടെത്തിയില്ല.</p>'; return; }
  const sc = m.score;
  const pct = Math.round(Math.max(0, sc.marks) / sc.total * 100);
  const msg = pct >= 70 ? '🏆 ഗംഭീരം! റാങ്ക് ലിസ്റ്റ് നിലവാരം.' : pct >= 50 ? '👍 നല്ല ശ്രമം! ദുർബല വിഷയങ്ങൾ ശ്രദ്ധിക്കൂ.' : '💪 തുടർന്നും പരിശീലിക്കൂ — ഓരോ ദിവസവും മെച്ചപ്പെടും!';
  const rows = Object.entries(sc.per).sort((a, b) => (a[1].ok / a[1].n) - (b[1].ok / b[1].n));
  el.innerHTML = `
    <h1>📋 മാർക്ക് ലിസ്റ്റ്</h1>
    <p class="muted">${esc(exam(m.exam).ml)} · ${new Date(m.end).toLocaleString('en-IN')}</p>
    <div class="hero"><div class="scorebig">${sc.marks} <span style="font-size:.4em">/ ${sc.total}</span></div>
      <div>${msg}</div>
      <div class="stats"><div><b>${sc.ok}</b>ശരി</div><div><b>${sc.bad}</b>തെറ്റ്</div><div><b>${sc.skip}</b>വിട്ടത്</div><div><b>${fmtTime(m.used)}</b>സമയം</div></div></div>
    <p class="small muted">${m.neg ? `മാർക്ക് = ശരി (${sc.ok}) − തെറ്റ് ÷ 3 (${(sc.bad / 3).toFixed(2)})` : 'നെഗറ്റീവ് മാർക്ക് ഇല്ലാതെ'}</p>
    <h2>വിഷയം തിരിച്ചുള്ള മാർക്ക്</h2>
    <div class="card" style="padding:6px 10px"><table class="marks"><tr><th>വിഷയം</th><th class="n">ശരി</th><th class="n">തെറ്റ്</th><th class="n">%</th></tr>
      ${rows.map(([s, p]) => `<tr><td>${esc(subjectName(s))}</td><td class="n">${p.ok}/${p.n}</td><td class="n">${p.bad}</td><td class="n">${Math.round(p.ok / p.n * 100)}</td></tr>`).join('')}</table></div>
    <div class="row"><a class="btn" href="#/mock">പുതിയ ടെസ്റ്റ്</a>${rows[0] ? `<a class="btn ghost" href="#/feed/${rows[0][0]}">ദുർബല വിഷയം പരിശീലിക്കുക</a>` : ''}</div>
    <h2>ഉത്തരങ്ങളും വിശദീകരണവും</h2>
    <div class="row" id="rf"><button class="btn ghost" data-f="all">എല്ലാം</button><button class="btn ghost" data-f="bad">തെറ്റിയവ</button><button class="btn ghost" data-f="skip">വിട്ടവ</button></div>
    <div class="review" id="rev"></div>`;
  const draw = f => {
    $('#rev').innerHTML = m.qids.map((qid, i) => {
      const q = D.byId[qid]; if (!q) return '';
      const a = m.ans[i];
      const state = a == null ? 'skip' : a === q.a ? 'ok' : 'bad';
      if (f !== 'all' && f !== state) return '';
      return `<div class="rq"><div class="small"><span class="st-${state}">${state === 'ok' ? '✔ ശരി' : state === 'bad' ? '✘ തെറ്റ്' : '— വിട്ടു'}</span> · ${esc(subjectName(q.s))}</div>
        <b>${i + 1}. ${esc(q.q)}</b>
        ${q.o.map((o, k) => `<div class="mopt ${k === q.a ? 'right' : k === a ? 'wrong' : ''}"><span class="k">${OPT_KEYS[k]}</span><span>${esc(o)}</span></div>`).join('')}
        ${explainHTML(q)}</div>`;
    }).join('') || '<p class="muted">ഒന്നുമില്ല 🎉</p>';
  };
  $$('#rf button').forEach(b => b.onclick = () => draw(b.dataset.f));
  draw('all');
}

export function explainHTML(q) {
  return `<div class="card small" style="margin-top:8px"><b>💡 വിശദീകരണം</b><p style="margin:4px 0">${esc(q.ex)}</p>
    ${q.rel?.length ? `<b>📌 ബന്ധപ്പെട്ട് പഠിക്കേണ്ടവ</b><ul style="margin:4px 0;padding-left:20px">${q.rel.map(r => `<li>${esc(r)}</li>`).join('')}</ul>` : ''}</div>`;
}
