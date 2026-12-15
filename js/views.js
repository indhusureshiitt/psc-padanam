import { D, exam, subjectName, subjectIcon, patternFor } from './data.js';
import { S, save, settings, setSetting, record, todayCount, streak, totalAnswered, accuracy, toggleBookmark, isBookmarked,
  exportJSON, importJSON, resetAll, qStat } from './store.js';
import { createFeed, weakTopics } from './feed.js';
import { $, $$, esc, toast, OPT_KEYS, ML_DAYS, mlDate, download, today } from './util.js';
import { syncAvailable, pushConfigured, pushSupported, syncInfo, setSyncListener, signIn, signOutUser, syncNow, enablePush, disablePush } from './sync.js';

const isStandalone = () => matchMedia('(display-mode: standalone)').matches || navigator.standalone;
const isIOS = () => /iphone|ipad|ipod/i.test(navigator.userAgent);

// ================= HOME =================
export function renderHome(el) {
  const st = settings();
  const t = todayCount(), goal = st.dailyGoal, sk = streak();
  const weak = weakTopics();
  const caCount = D.ca.items?.length || 0;
  const remindNow = reminderDue();
  el.innerHTML = `
    <div class="hero">
      <div class="row between"><div><div class="small" style="opacity:.85">നമസ്കാരം${st.name ? ', ' + esc(st.name) : ''} 👋</div>
        <h1 style="margin:2px 0">ഇന്നും പഠിക്കാം!</h1></div><div style="font-size:42px">🔥</div></div>
      <div class="stats"><div><b>${sk}</b>ദിവസ സ്ട്രീക്ക്</div><div><b>${t}/${goal}</b>ഇന്നത്തെ ലക്ഷ്യം</div><div><b>${totalAnswered()}</b>ആകെ ചോദ്യം</div></div>
      <div class="bar" style="margin-top:12px;background:rgba(255,255,255,.25)"><i style="width:${Math.min(100, t / goal * 100)}%;background:#fff"></i></div>
    </div>
    ${remindNow ? `<div class="notice" style="margin-top:10px">⏰ പഠന സമയം ആയി! ഇന്നത്തെ ലക്ഷ്യത്തിന് ഇനി ${goal - t} ചോദ്യങ്ങൾ കൂടി.</div>` : ''}
    <div class="row between" style="margin-top:14px">
      <span class="chip">🎯 ${esc(exam(st.exam).ml)}</span><a href="#/settings" class="small">മാറ്റുക</a></div>
    <a class="btn block" href="#/feed" style="margin-top:12px;font-size:1.1em">⚡ സ്വൈപ്പ് ചെയ്ത് പഠിക്കാം</a>
    <div class="grid g3" style="margin-top:12px">
      <a class="tile" href="#/mock"><div class="big">⏱️</div><b>മോക്ക് ടെസ്റ്റ്</b><span class="small muted">സമയബന്ധിത പരീക്ഷ</span></a>
      <a class="tile" href="#/ca"><div class="big">📰</div><b>ആനുകാലികം</b><span class="small muted">${caCount} പുതിയ വിവരങ്ങൾ</span></a>
      <a class="tile" href="#/pyq"><div class="big">📜</div><b>മുൻവർഷ ചോദ്യങ്ങൾ</b><span class="small muted">PSC ചോദ്യപേപ്പറുകൾ</span></a>
      <a class="tile" href="#/study"><div class="big">📚</div><b>പഠന കുറിപ്പുകൾ</b><span class="small muted">വിഷയം തിരിച്ച്</span></a>
      <a class="tile" href="#/saved"><div class="big">🔖</div><b>സേവ് ചെയ്തവ</b><span class="small muted">${S().bookmarks.length} ചോദ്യങ്ങൾ</span></a>
      <a class="tile" href="#/mock"><div class="big">📋</div><b>മാർക്ക് ലിസ്റ്റുകൾ</b><span class="small muted">${S().mocks.length} ടെസ്റ്റുകൾ</span></a>
    </div>
    ${weak.length ? `<h2>💪 കൂടുതൽ ശ്രദ്ധിക്കേണ്ട വിഷയങ്ങൾ</h2><div class="list">${weak.map(w => `
      <a href="#/feed/${w.s}"><span>${subjectIcon(w.s)} ${esc(subjectName(w.s))}</span><span class="small muted">${Math.round(w.acc * 100)}% ശരി ▶</span></a>`).join('')}</div>` : ''}
    ${!isStandalone() && !window.__PSC_DATA__ ? `<div class="card small"><b>📲 ഫോണിൽ ആപ്പായി ഇൻസ്റ്റാൾ ചെയ്യാം</b><br>
      ${isIOS() ? 'Safari-യിൽ താഴെയുള്ള Share ബട്ടൺ (⬆️) അമർത്തി <b>"Add to Home Screen"</b> തിരഞ്ഞെടുക്കുക.' : 'Chrome/Edge-ൽ അഡ്രസ് ബാറിലെ ഇൻസ്റ്റാൾ ഐക്കൺ (⊕) അമർത്തുക.'}</div>` : ''}`;
}

function reminderDue() {
  const r = settings().reminders;
  if (!r.enabled || todayCount() >= settings().dailyGoal) return false;
  const now = new Date();
  if (!r.days.includes(now.getDay())) return false;
  const hm = now.getHours() * 60 + now.getMinutes();
  return r.times.some(t => { const [h, m] = t.split(':').map(Number); return hm >= h * 60 + m; });
}

// ================= FEED (reels) =================
let feedObs = null;
export function cleanupFeed() { feedObs?.disconnect(); feedObs = null; }

export function renderFeed(el, arg) {
  document.body.classList.add('immersive');
  const opts = arg === 'ca' ? { onlyCA: true } : arg === 'saved' ? { onlyIds: S().bookmarks.slice() } : arg ? { subject: arg } : {};
  const feed = createFeed(opts);
  const label = arg === 'ca' ? '📰 ആനുകാലികം' : arg === 'saved' ? '🔖 സേവ് ചെയ്തവ' : arg ? subjectIcon(arg) + ' ' + subjectName(arg) : '✨ നിനക്കായി';
  el.innerHTML = `<div class="feedtop"><a class="pill" href="#/study">${esc(label)} ▾</a><span class="pill" id="fcount"></span></div><div class="feed" id="feed"></div>`;
  const box = $('#feed');
  const updCount = () => { $('#fcount').textContent = `🔥 ${streak()} · ഇന്ന് ${todayCount()}/${settings().dailyGoal}`; };
  updCount();
  if (!feed.size()) {
    box.innerHTML = `<section class="slide g0"><div class="inner"><h2>ഇവിടെ ഇതുവരെ ചോദ്യങ്ങൾ ഇല്ല</h2><a class="btn" href="#/feed">എല്ലാ വിഷയങ്ങളും ▶</a></div></section>`;
    return;
  }
  let idx = 0;
  const add = () => { const c = feed.next(); if (c) box.appendChild(slide(c, idx++, updCount)); };
  for (let i = 0; i < 3; i++) add();
  feedObs = new IntersectionObserver(ents => {
    for (const e of ents) if (e.isIntersecting) {
      const all = $$('.slide', box);
      if (all.indexOf(e.target) >= all.length - 2) add();
      // keep memory low: drop slides far above
      while (box.children.length > 40) { const h = box.firstElementChild.offsetHeight; box.firstElementChild.remove(); box.scrollTop -= h; }
    }
  }, { root: box, threshold: 0.6 });
  const observe = new MutationObserver(ms => ms.forEach(m => m.addedNodes.forEach(n => feedObs?.observe(n))));
  observe.observe(box, { childList: true });
  $$('.slide', box).forEach(s => feedObs.observe(s));
  box.focus?.();
  el._key = e => {
    if (e.key === 'ArrowDown' || e.key === ' ' || e.key === 'PageDown') { e.preventDefault(); box.scrollBy({ top: box.clientHeight, behavior: 'smooth' }); }
    else if (e.key === 'ArrowUp' || e.key === 'PageUp') { e.preventDefault(); box.scrollBy({ top: -box.clientHeight, behavior: 'smooth' }); }
    else {
      const k = e.key.toUpperCase();
      const i = '1234'.includes(k) ? '1234'.indexOf(k) : 'ABCD'.indexOf(k);
      if (i >= 0 && k.length === 1) {
        const cur = $$('.slide', box).find(s => { const r = s.getBoundingClientRect(); return r.top > -50 && r.top < 50; });
        cur?.querySelectorAll('.opt')[i]?.click();
      }
    }
  };
  addEventListener('keydown', el._key);
}

function slide(c, i, onAnswer) {
  const s = document.createElement('section');
  if (c.type === 'fact') {
    s.className = 'slide fact';
    s.innerHTML = `<div class="inner"><span class="tag">💡 അറിയാമോ? · ${esc(subjectName(c.s))}</span>
      <div class="big">${subjectIcon(c.s)}</div><p class="ftext">${esc(c.text)}</p>
      <div class="swipehint">⬆️ സ്വൈപ്പ് ചെയ്യൂ</div></div>`;
    return s;
  }
  const q = c.q;
  const st = qStat(q.id);
  s.className = 'slide g' + (i % 5);
  const pyq = (q.src || '').startsWith('pyq:') ? q.src.slice(4).replace(/\s*\(.*\)$/, '') : '';
  const src = q.s === 'current' && q.date ? '📰 ' + mlDate(q.date) : st ? (st.box === 0 ? '🔁 വീണ്ടും ശ്രമിക്കൂ' : '🔁 റിവിഷൻ') : '🆕 പുതിയത്';
  const pyqTag = pyq ? `<span class="tag" style="background:rgba(245,158,11,.35)">📜 PSC ${esc(pyq)}</span> ` : '';
  s.innerHTML = `
    <div class="inner">
      <div class="toprow"><span>${pyqTag}<span class="tag">${subjectIcon(q.s)} ${esc(subjectName(q.s))} · ${src}</span></span>
        <span class="side"><button class="bm ${isBookmarked(q.id) ? 'on' : ''}" title="സേവ്" aria-label="സേവ്">🔖</button><button class="sh" title="ഷെയർ" aria-label="ഷെയർ">📤</button></span></div>
      <div class="qtext">${esc(q.q)}</div>
      <div class="opts">${q.o.map((o, k) => `<button class="opt" data-k="${k}"><span class="k">${OPT_KEYS[k]}</span><span>${esc(o)}</span></button>`).join('')}</div>
      <div class="ans-area"></div>
    </div>`;
  $$('.opt', s).forEach(b => b.onclick = () => {
    const k = +b.dataset.k, ok = k === q.a;
    $$('.opt', s).forEach((x, j) => { x.disabled = true; if (j === q.a) x.classList.add('right'); else if (j === k) x.classList.add('wrong'); });
    record(q, ok);
    const burst = document.createElement('div');
    burst.className = 'burst'; burst.textContent = ok ? '🎉' : '💡';
    s.appendChild(burst); setTimeout(() => burst.remove(), 800);
    $('.ans-area', s).innerHTML = `<div class="explain">
      <h4>${ok ? '✅ ശരിയാണ്!' : '❌ ശരിയുത്തരം: ' + OPT_KEYS[q.a] + ') ' + esc(q.o[q.a])}</h4>
      <p style="margin:4px 0">${esc(q.ex)}</p>
      ${q.rel?.length ? `<h4 style="margin-top:10px">📌 ബന്ധപ്പെട്ട് പഠിക്കേണ്ടവ</h4><ul>${q.rel.map(r => `<li>${esc(r)}</li>`).join('')}</ul>` : ''}
    </div><div class="swipehint">⬆️ അടുത്ത ചോദ്യത്തിന് സ്വൈപ്പ് ചെയ്യൂ</div>`;
    onAnswer();
    if (todayCount() === settings().dailyGoal) toast('🏆 ഇന്നത്തെ ലക്ഷ്യം പൂർത്തിയായി! മിടുക്കൻ!', 3500);
  });
  $('.bm', s).onclick = e => { const on = toggleBookmark(q.id); e.currentTarget.classList.toggle('on', on); toast(on ? 'സേവ് ചെയ്തു 🔖' : 'സേവിൽ നിന്ന് മാറ്റി'); };
  $('.sh', s).onclick = async () => {
    const text = `${q.q}\n${q.o.map((o, k) => OPT_KEYS[k] + ') ' + o).join('\n')}\n\nഉത്തരം: ${q.o[q.a]}\n— PSC പഠനം`;
    try { if (navigator.share) await navigator.share({ text }); else { await navigator.clipboard.writeText(text); toast('കോപ്പി ചെയ്തു'); } } catch { /* cancelled */ }
  };
  return s;
}

// ================= STUDY =================
export function renderStudy(el) {
  const lv = exam(settings().exam).level;
  const pattern = patternFor(settings().exam);
  const subs = Object.keys(D.subjects).filter(s => pattern[s] || D.notes[s]);
  el.innerHTML = `<h1>📚 പഠന കുറിപ്പുകൾ</h1>
    <p class="muted">${esc(exam(settings().exam).ml)} സിലബസ് അനുസരിച്ച്. ബ്രാക്കറ്റിൽ: 100-ൽ ഏകദേശം എത്ര ചോദ്യം.</p>
    <div class="grid">${subs.map(s => {
      const n = D.questions.filter(q => q.s === s && (!q.lv || q.lv.includes(lv))).length;
      const acc = accuracy(s);
      return `<a class="tile" href="#/study/${s}"><div class="big">${subjectIcon(s)}</div><b>${esc(subjectName(s))}</b>
        <span class="small muted">${pattern[s] ? `(~${pattern[s]}) · ` : ''}${n} ചോദ്യം</span>
        <div class="bar" style="margin-top:6px"><i style="width:${acc == null ? 0 : Math.round(acc * 100)}%"></i></div>
        <span class="small muted">${acc == null ? 'തുടങ്ങിയിട്ടില്ല' : Math.round(acc * 100) + '% ശരി'}</span></a>`;
    }).join('')}</div>`;
}

export function renderSubject(el, s) {
  const n = D.notes[s];
  el.innerHTML = `<p><a href="#/study">◀ എല്ലാ വിഷയങ്ങളും</a></p>
    <h1>${subjectIcon(s)} ${esc(subjectName(s))}</h1>
    <a class="btn block" href="#/feed/${s}">⚡ ഈ വിഷയം സ്വൈപ്പ് ചെയ്ത് പഠിക്കാം</a>
    ${n ? (n.sections || []).map(sec => `<div class="card note-body"><h3>${esc(sec.h)}</h3><ul>${sec.pts.map(p => `<li>${esc(p)}</li>`).join('')}</ul></div>`).join('')
      : '<p class="muted">കുറിപ്പുകൾ ഉടൻ ചേർക്കും.</p>'}
    ${n?.facts?.length ? `<h2>💡 ഓർത്തിരിക്കേണ്ട വസ്തുതകൾ</h2><div class="card note-body"><ul>${n.facts.map(f => `<li>${esc(f)}</li>`).join('')}</ul></div>` : ''}`;
}

// ================= CURRENT AFFAIRS =================
export function renderCA(el) {
  const items = (D.ca.items || []).slice().sort((a, b) => (b.date || '').localeCompare(a.date || ''));
  const groups = {};
  for (const it of items) (groups[it.date?.slice(0, 7) || 'other'] ||= []).push(it);
  el.innerHTML = `<h1>📰 ആനുകാലികം</h1>
    <p class="muted small">${D.ca.updated ? 'അവസാനം പുതുക്കിയത്: ' + mlDate(D.ca.updated) : ''} · ദിവസവും സ്വയം പുതുക്കും</p>
    <a class="btn block" href="#/feed/ca">⚡ ആനുകാലിക ക്വിസ്</a>
    ${Object.entries(groups).map(([m, list]) => `<h2>${m === 'other' ? 'മറ്റുള്ളവ' : mlDate(m + '-01').replace(/^1 /, '')}</h2>
      ${list.map(it => `<div class="card"><div class="small muted">${it.date ? mlDate(it.date) : ''} ${it.cat ? '· ' + esc(it.cat) : ''}</div>
        <h3>${esc(it.title)}</h3><p style="margin:4px 0">${esc(it.summary)}</p>
        ${it.rel?.length ? `<ul class="small" style="margin:4px 0;padding-left:20px">${it.rel.map(r => `<li>${esc(r)}</li>`).join('')}</ul>` : ''}</div>`).join('')}`).join('')
      || '<p class="muted">ആനുകാലിക വിവരങ്ങൾ ഉടൻ വരും.</p>'}`;
}

// ================= PREVIOUS YEAR QUESTIONS =================
export function renderPYQ(el) {
  const papers = {};
  for (const q of D.questions) if (q.src?.startsWith('pyq:')) (papers[q.src.slice(4)] ||= []).push(q);
  const keys = Object.keys(papers).sort().reverse();
  el.innerHTML = `<h1>📜 മുൻവർഷ ചോദ്യങ്ങൾ</h1>
    <p class="muted">PSC-യുടെ ഔദ്യോഗിക ഉത്തരസൂചിക അനുസരിച്ച് ശരിയുത്തരം, ഓരോന്നിനും വിശദീകരണം.</p>
    ${keys.length ? `<div class="list">${keys.map(k => `<a href="#/pyq/${encodeURIComponent(k)}"><span>${esc(k)}</span><span class="small muted">${papers[k].length} ചോദ്യം ▶</span></a>`).join('')}</div>`
      : `<div class="notice">മുൻവർഷ ചോദ്യപേപ്പറുകൾ പരീക്ഷ തിരിച്ച് ചേർത്തുകൊണ്ടിരിക്കുന്നു. അതുവരെ, PSC മാതൃകയിലുള്ള ചോദ്യങ്ങൾ ഫീഡിലും മോക്ക് ടെസ്റ്റിലും ഉണ്ട്.</div>`}
    <div class="card small">ഔദ്യോഗിക ചോദ്യപേപ്പറുകളും ഉത്തരസൂചികകളും: <a href="https://www.keralapsc.gov.in/previous-question-papers" target="_blank" rel="noopener">keralapsc.gov.in</a></div>`;
}

export function renderPaper(el, key) {
  const qs = D.questions.filter(q => q.src === 'pyq:' + key);
  el.innerHTML = `<p><a href="#/pyq">◀ മുൻവർഷ ചോദ്യങ്ങൾ</a></p><h1>${esc(key)}</h1>
    <a class="btn block" id="asmock">⏱️ ഈ പേപ്പർ മോക്ക് ടെസ്റ്റായി എഴുതുക</a>
    <div class="review">${qs.map((q, i) => `<div class="rq"><b>${i + 1}. ${esc(q.q)}</b>
      ${q.o.map((o, k) => `<div class="mopt ${k === q.a ? 'right' : ''}"><span class="k">${OPT_KEYS[k]}</span><span>${esc(o)}</span></div>`).join('')}
      <details><summary class="small">💡 വിശദീകരണം</summary><p class="small">${esc(q.ex)}</p>${q.rel?.length ? `<ul class="small">${q.rel.map(r => `<li>${esc(r)}</li>`).join('')}</ul>` : ''}</details></div>`).join('')}</div>`;
  $('#asmock').onclick = () => {
    S().mockRun = { id: 'm' + Date.now(), exam: settings().exam, qids: qs.map(q => q.id), ans: Array(qs.length).fill(null), marked: [], cur: 0,
      start: Date.now(), dur: Math.round(qs.length * 45), neg: true };
    save(true); location.hash = '#/mock/run';
  };
}

// ================= SETTINGS =================
export function renderSettings(el) {
  const st = settings();
  const r = st.reminders;
  const kinds = { practice: 'ദിവസേനയുള്ള പരിശീലനം', ca: 'പുതിയ ആനുകാലികം', revise: 'ദുർബല വിഷയ റിവിഷൻ', mock: 'മോക്ക് ടെസ്റ്റ് ഓർമ്മ' };
  el.innerHTML = `<h1>⚙️ ക്രമീകരണങ്ങൾ</h1>
    <div class="card">
      <label class="field"><span>പേര്</span><input id="sname" type="text" value="${esc(st.name)}" style="width:100%;padding:10px 12px;border-radius:12px;border:1px solid var(--line);background:var(--card);color:var(--text)"></label>
      <label class="field"><span>🎯 ലക്ഷ്യമിടുന്ന പരീക്ഷ</span>
        <select id="sexam">${['12', '10'].map(lv => `<optgroup label="${lv === '12' ? 'പ്ലസ് ടു തലം' : 'പത്താം തലം (SSLC)'}">${D.exams.filter(e => e.level === lv).map(e => `<option value="${e.id}" ${e.id === st.exam ? 'selected' : ''}>${esc(e.ml)}</option>`).join('')}</optgroup>`).join('')}</select></label>
      <label class="field"><span>ദിവസേനയുള്ള ലക്ഷ്യം (ചോദ്യങ്ങൾ)</span><input id="sgoal" type="number" min="5" max="500" value="${st.dailyGoal}"></label>
      <label class="field"><span>അക്ഷര വലിപ്പം</span><select id="sfont">${[[0.9, 'ചെറുത്'], [1, 'സാധാരണ'], [1.12, 'വലുത്'], [1.25, 'വളരെ വലുത്']].map(([v, l]) => `<option value="${v}" ${+st.fontScale === v ? 'selected' : ''}>${l}</option>`).join('')}</select></label>
    </div>

    <h2>⏰ ഓർമ്മപ്പെടുത്തലുകൾ</h2>
    <div class="card">
      <label class="switch"><b>ഓർമ്മപ്പെടുത്തൽ ഓണാക്കുക</b><input type="checkbox" id="ron" ${r.enabled ? 'checked' : ''}></label>
      <div class="field"><span>സമയങ്ങൾ</span><div id="rtimes"></div><button class="btn ghost" id="radd" style="margin-top:6px">＋ സമയം ചേർക്കുക</button></div>
      <div class="field"><span>ദിവസങ്ങൾ</span><div class="days">${ML_DAYS.map((d, i) => `<label><input type="checkbox" value="${i}" ${r.days.includes(i) ? 'checked' : ''}>${d}</label>`).join('')}</div></div>
      <div class="field"><span>എന്തിനെക്കുറിച്ച്</span>${Object.entries(kinds).map(([k, l]) => `<label class="switch"><span>${l}</span><input type="checkbox" class="rkind" value="${k}" ${r.kinds.includes(k) ? 'checked' : ''}></label>`).join('')}</div>
      <button class="btn block" id="rcal">📅 ഫോണിലെ കലണ്ടറിൽ ഓർമ്മപ്പെടുത്തൽ ചേർക്കുക</button>
      <p class="small muted">ഇത് iPhone-ലും Windows-ലും ഇപ്പോൾ തന്നെ പ്രവർത്തിക്കും: ഡൗൺലോഡ് ചെയ്ത ഫയൽ തുറന്ന് "Add All" അമർത്തുക. സമയം മാറ്റിയാൽ പഴയ കലണ്ടർ ഇവന്റ് ഡിലീറ്റ് ചെയ്ത് വീണ്ടും ചേർക്കുക.</p>
      <button class="btn ghost block" id="rtest">🔔 നോട്ടിഫിക്കേഷൻ പരീക്ഷിക്കുക</button>
      <div id="rpush"></div>
    </div>

    <h2>☁️ അക്കൗണ്ട് & ബാക്കപ്പ്</h2>
    <div class="card">
      <div id="acct"></div>
      <div class="row" style="margin-top:8px"><button class="btn ghost" id="bexp">⬇️ ബാക്കപ്പ് എടുക്കുക</button>
      <label class="btn ghost">⬆️ ബാക്കപ്പ് തിരികെ ചേർക്കുക<input type="file" id="bimp" accept=".json,application/json" hidden></label></div>
    </div>
    <div class="card"><button class="btn danger block" id="reset">എല്ലാ പുരോഗതിയും മായ്ക്കുക</button></div>
    <p class="small muted" style="text-align:center">PSC പഠനം · സൗജന്യം · ${D.questions.length} ചോദ്യങ്ങൾ</p>`;

  $('#sname').onchange = e => setSetting('name', e.target.value.trim());
  $('#sexam').onchange = e => { setSetting('exam', e.target.value); toast('പരീക്ഷ മാറ്റി: ' + exam(e.target.value).ml); };
  $('#sgoal').onchange = e => setSetting('dailyGoal', Math.max(5, +e.target.value || 30));
  $('#sfont').onchange = e => { setSetting('fontScale', +e.target.value); document.documentElement.style.setProperty('--fs', e.target.value); };

  const drawTimes = () => {
    $('#rtimes').innerHTML = r.times.map((t, i) => `<div class="row" style="margin:6px 0"><input type="time" value="${t}" data-i="${i}" style="flex:1;padding:10px;border-radius:12px;border:1px solid var(--line);background:var(--card);color:var(--text)">
      <button class="btn ghost" data-del="${i}" style="min-height:44px">🗑️</button></div>`).join('');
    $$('#rtimes input').forEach(inp => inp.onchange = () => { r.times[+inp.dataset.i] = inp.value; r.times.sort(); save(); drawTimes(); });
    $$('#rtimes [data-del]').forEach(b => b.onclick = () => { r.times.splice(+b.dataset.del, 1); save(); drawTimes(); });
  };
  drawTimes();
  $('#radd').onclick = () => { r.times.push('18:00'); r.times.sort(); save(); drawTimes(); };
  $('#ron').onchange = async e => {
    r.enabled = e.target.checked; save();
    if (r.enabled && 'Notification' in window && Notification.permission === 'default') await Notification.requestPermission();
  };
  $$('.days input').forEach(c => c.onchange = () => { r.days = $$('.days input').filter(x => x.checked).map(x => +x.value); save(); });
  $$('.rkind').forEach(c => c.onchange = () => { r.kinds = $$('.rkind').filter(x => x.checked).map(x => x.value); save(); });
  $('#rcal').onclick = () => {
    if (!r.times.length || !r.days.length) return toast('ഒരു സമയവും ദിവസവും തിരഞ്ഞെടുക്കുക');
    download('psc-reminders.ics', buildICS(r, kinds), 'text/calendar');
  };
  $('#rtest').onclick = async () => {
    if (!('Notification' in window)) return toast(isIOS() ? 'iPhone-ൽ: ആദ്യം ആപ്പ് Home Screen-ൽ ചേർക്കുക' : 'ഈ ബ്രൗസറിൽ നോട്ടിഫിക്കേഷൻ ഇല്ല');
    const p = await Notification.requestPermission();
    if (p !== 'granted') return toast('അനുമതി ലഭിച്ചില്ല');
    const reg = await navigator.serviceWorker?.getRegistration();
    const body = `ഇന്നത്തെ ലക്ഷ്യം: ${settings().dailyGoal} ചോദ്യങ്ങൾ 📚`;
    reg ? reg.showNotification('PSC പഠനം', { body, icon: 'icons/icon-192.png' }) : new Notification('PSC പഠനം', { body });
  };
  drawAccount(el);
  $('#bexp').onclick = () => download(`psc-backup-${today()}.json`, exportJSON(), 'application/json');
  $('#bimp').onchange = async e => {
    const f = e.target.files[0]; if (!f) return;
    try { importJSON(await f.text()); toast('ബാക്കപ്പ് ചേർത്തു ✓'); renderSettings(el); } catch { toast('ഫയൽ ശരിയല്ല'); }
  };
  $('#reset').onclick = () => { if (confirm('എല്ലാ പുരോഗതിയും മായ്ക്കണോ? ഇത് തിരിച്ചെടുക്കാനാവില്ല.')) { resetAll(); toast('മായ്ച്ചു'); renderSettings(el); } };
}

// Google login + sync status, and the phone-notification button (only when Firebase is set up).
function drawAccount(el) {
  const SY_TXT = {
    loading: '⏳ ലോഡ് ചെയ്യുന്നു…', syncing: '🔄 സിങ്ക് ചെയ്യുന്നു…', ok: '✅ സിങ്ക് ചെയ്തു',
    offline: '📴 ഓഫ്‌ലൈൻ — ഇന്റർനെറ്റ് കിട്ടുമ്പോൾ തനിയെ സിങ്ക് ചെയ്യും', error: '⚠️ സിങ്ക് ചെയ്യാനായില്ല. വീണ്ടും ശ്രമിക്കുക.'
  };
  const when = ms => {
    if (!ms) return '';
    const d = new Date(ms), z = n => String(n).padStart(2, '0'), hm = `${z(d.getHours())}:${z(d.getMinutes())}`;
    return today(d) === today() ? `ഇന്ന് ${hm}` : `${mlDate(today(d))} ${hm}`;
  };
  const draw = i => {
    const box = $('#acct', el), pbox = $('#rpush', el);
    if (!box) return;
    if (!syncAvailable()) {
      box.innerHTML = `<p class="small muted">Google ലോഗിൻ വഴി iPhone-ഉം ലാപ്‌ടോപ്പും തമ്മിലുള്ള സിങ്ക് ഇതുവരെ സജ്ജമാക്കിയിട്ടില്ല. അതുവരെ ബാക്കപ്പ് ഫയൽ ഉപയോഗിച്ച് പുരോഗതി മാറ്റാം.</p>`;
      if (pbox) pbox.innerHTML = '';
      return;
    }
    if (!i.user) {
      box.innerHTML = i.status === 'loading' || i.status === 'off' ? `<p class="small muted">${SY_TXT.loading}</p>`
        : `<p class="small muted">Google അക്കൗണ്ട് ഉപയോഗിച്ച് ലോഗിൻ ചെയ്താൽ iPhone-ലും ലാപ്‌ടോപ്പിലും ഒരേ പുരോഗതി കാണാം. (സൗജന്യം)</p>
          ${i.status === 'offline' ? `<p class="small">${SY_TXT.offline}</p>` : ''}
          <button class="btn block" id="slogin">🔐 Google ഉപയോഗിച്ച് ലോഗിൻ ചെയ്യുക</button>`;
      const b = $('#slogin', el);
      if (b) b.onclick = async () => {
        b.disabled = true;
        try { await signIn(); } catch (e) { console.warn(e); toast('ലോഗിൻ ചെയ്യാനായില്ല: ' + (e.code || e.message)); }
        b.disabled = false;
      };
      if (pbox) pbox.innerHTML = '';
      return;
    }
    box.innerHTML = `<div class="row" style="align-items:center;gap:10px">
        ${i.user.photo ? `<img src="${esc(i.user.photo)}" alt="" width="40" height="40" style="border-radius:50%" referrerpolicy="no-referrer">` : '<span style="font-size:32px">👤</span>'}
        <div><b>${esc(i.user.name || i.user.email)}</b><div class="small muted">${esc(i.user.email)}</div></div></div>
      <p class="small" style="margin:10px 0 4px">${SY_TXT[i.status] || ''}</p>
      ${i.lastSync ? `<p class="small muted" style="margin:0 0 8px">അവസാനം സിങ്ക് ചെയ്തത്: ${when(i.lastSync)}</p>` : ''}
      <div class="row"><button class="btn ghost" id="ssync" ${i.status === 'syncing' ? 'disabled' : ''}>🔄 ഇപ്പോൾ സിങ്ക് ചെയ്യുക</button>
        <button class="btn ghost" id="slogout">ലോഗൗട്ട്</button></div>
      <p class="small muted">ലോഗൗട്ട് ചെയ്താലും ഈ ഉപകരണത്തിലെ പുരോഗതി മായില്ല.</p>`;
    $('#ssync', el).onclick = () => syncNow();
    $('#slogout', el).onclick = async () => {
      if (!confirm('ലോഗൗട്ട് ചെയ്യണോ?')) return;
      await signOutUser().catch(e => console.warn(e));
      toast('ലോഗൗട്ട് ചെയ്തു');
    };
    if (!pbox) return;
    if (!pushConfigured()) { pbox.innerHTML = ''; return; }
    const ios = `<p class="small muted">iPhone-ൽ: iOS 16.4 അല്ലെങ്കിൽ അതിനു ശേഷമുള്ള പതിപ്പിൽ മാത്രം. ആദ്യം Safari → Share → "Add to Home Screen" ചെയ്ത്, Home Screen-ലെ ആപ്പ് തുറന്ന് ഇവിടെ ഓണാക്കുക.</p>`;
    pbox.innerHTML = `<div style="margin-top:10px">${i.push === 'here'
      ? `<p class="small">✅ ഈ ഉപകരണത്തിൽ ഫോൺ നോട്ടിഫിക്കേഷൻ ഓണാണ്. മുകളിൽ തിരഞ്ഞെടുത്ത സമയങ്ങളിൽ ഓർമ്മപ്പെടുത്തൽ വരും.</p>
         <button class="btn ghost block" id="pushoff">🔕 ഫോൺ നോട്ടിഫിക്കേഷൻ ഓഫാക്കുക</button>`
      : `${i.push === 'other' ? '<p class="small muted">ഇപ്പോൾ നോട്ടിഫിക്കേഷൻ മറ്റൊരു ഉപകരണത്തിലേക്കാണ് പോകുന്നത്. ഇവിടെ ഓണാക്കിയാൽ ഈ ഉപകരണത്തിലേക്ക് മാറും.</p>' : ''}
         <button class="btn block" id="pushon">📲 ഫോണിൽ നോട്ടിഫിക്കേഷൻ ഓണാക്കുക</button>`}${ios}</div>`;
    const on = $('#pushon', el), off = $('#pushoff', el);
    if (on) on.onclick = async () => {
      if (!pushSupported()) return toast(isIOS() ? 'iPhone-ൽ: ആദ്യം ആപ്പ് Home Screen-ൽ ചേർത്ത് അവിടെ നിന്ന് തുറക്കുക' : 'ഈ ബ്രൗസറിൽ നോട്ടിഫിക്കേഷൻ ഇല്ല', 3500);
      on.disabled = true;
      try {
        const res = await enablePush();
        if (res === 'ok') { toast('ഫോൺ നോട്ടിഫിക്കേഷൻ ഓണാക്കി ✓'); const ron = $('#ron', el); if (ron) ron.checked = true; }
        else toast(res === 'denied' ? 'അനുമതി ലഭിച്ചില്ല. ഫോണിലെ Settings-ൽ നോട്ടിഫിക്കേഷൻ അനുവദിക്കുക.' : 'ഈ ഉപകരണത്തിൽ നോട്ടിഫിക്കേഷൻ പറ്റില്ല', 3500);
      } catch (e) { console.warn(e); toast('ഓണാക്കാനായില്ല. ഇന്റർനെറ്റ് പരിശോധിക്കുക.'); }
      on.disabled = false;
    };
    if (off) off.onclick = async () => {
      off.disabled = true;
      try { await disablePush(); toast('ഫോൺ നോട്ടിഫിക്കേഷൻ ഓഫാക്കി'); } catch (e) { console.warn(e); toast('ഓഫാക്കാനായില്ല'); }
      off.disabled = false;
    };
  };
  setSyncListener(draw);
  draw(syncInfo());
}

function buildICS(r, kinds) {
  const BY = ['SU', 'MO', 'TU', 'WE', 'TH', 'FR', 'SA'];
  const d = today().replace(/-/g, '');
  const url = location.href.split('#')[0];
  const what = r.kinds.map(k => kinds[k]).join(', ') || kinds.practice;
  const stamp = new Date().toISOString().replace(/[-:]/g, '').split('.')[0] + 'Z';
  const ev = r.times.map((t, i) => [
    'BEGIN:VEVENT', `UID:psc-${d}-${i}-${t.replace(':', '')}@psc-padanam`, `DTSTAMP:${stamp}`,
    `DTSTART:${d}T${t.replace(':', '')}00`, 'DURATION:PT20M',
    `RRULE:FREQ=WEEKLY;BYDAY=${r.days.map(x => BY[x]).join(',')}`,
    `SUMMARY:📚 PSC പഠനം — ${what}`, `DESCRIPTION:ഇന്നത്തെ ലക്ഷ്യം: ${settings().dailyGoal} ചോദ്യങ്ങൾ. ${url}`, `URL:${url}`,
    'BEGIN:VALARM', 'ACTION:DISPLAY', 'DESCRIPTION:PSC പഠനം', 'TRIGGER:PT0M', 'END:VALARM', 'END:VEVENT'].join('\r\n'));
  return ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//PSC Padanam//ML', 'CALSCALE:GREGORIAN', ...ev, 'END:VCALENDAR'].join('\r\n');
}

