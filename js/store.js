// All progress is kept on the device (localStorage). js/sync.js copies it to the cloud when the user logs in.
import { today } from './util.js';

const KEY = 'psc.v1';
// Spaced-repetition boxes (Leitner): how long to wait before showing a question again.
const MIN = 60e3, DAY = 864e5;
export const INTERVALS = [3 * MIN, 1 * DAY, 3 * DAY, 7 * DAY, 16 * DAY, 35 * DAY];

const defaults = () => ({
  settings: {
    exam: 'cpo', dailyGoal: 30, fontScale: 1, name: '',
    reminders: { enabled: false, times: ['07:00', '20:00'], days: [0, 1, 2, 3, 4, 5, 6], kinds: ['practice', 'ca'] }
  },
  q: {},        // per question: { box, due, seen, ok, bad, last }
  subj: {},     // per subject: { n, ok }
  days: {},     // 'YYYY-MM-DD': answered count
  bookmarks: [],
  mocks: [],    // mock test history
  mockRun: null,
  factsSeen: {},
  updated: 0
});

let state = load();

function load() {
  try {
    const raw = JSON.parse(localStorage.getItem(KEY));
    if (raw) {
      const d = defaults();
      return { ...d, ...raw, settings: { ...d.settings, ...raw.settings, reminders: { ...d.settings.reminders, ...(raw.settings?.reminders || {}) } } };
    }
  } catch { /* corrupted: start fresh */ }
  return defaults();
}

let saveTimer;
const saveListeners = [];
let settingsJSON = JSON.stringify(state.settings);
export function save(now = false) {
  state.updated = Date.now();
  clearTimeout(saveTimer);
  const write = () => {
    // Remember when the settings themselves last changed (sync uses it to pick the newest settings).
    const sj = JSON.stringify(state.settings);
    if (sj !== settingsJSON) { settingsJSON = sj; state.settingsAt = Date.now(); }
    try { localStorage.setItem(KEY, JSON.stringify(state)); } catch (e) { console.warn('save failed', e); }
    saveListeners.forEach(fn => { try { fn(state); } catch (e) { console.warn(e); } });
  };
  now ? write() : (saveTimer = setTimeout(write, 300));
}
/** Call fn(state) after every save (used by cloud sync). */
export function onSave(fn) { saveListeners.push(fn); }
/** Swap in a whole new state (e.g. merged with the cloud copy). Saved at once; save listeners are NOT called. */
export function replaceState(obj) {
  clearTimeout(saveTimer);
  localStorage.setItem(KEY, JSON.stringify(obj));
  state = load();
  settingsJSON = JSON.stringify(state.settings);
}
addEventListener('pagehide', () => save(true));
addEventListener('visibilitychange', () => document.visibilityState === 'hidden' && save(true));

export const S = () => state;
export const settings = () => state.settings;

export function setSetting(k, v) { state.settings[k] = v; save(); }

export function qStat(id) { return state.q[id]; }

/** Record an answer: updates spaced repetition, subject accuracy and daily count. */
export function record(q, correct) {
  const now = Date.now();
  const st = state.q[q.id] || { box: 0, due: 0, seen: 0, ok: 0, bad: 0, last: 0 };
  st.seen++; st.last = now;
  if (correct) { st.ok++; st.box = Math.min(st.box + 1, INTERVALS.length - 1); }
  else { st.bad++; st.box = 0; }
  st.due = now + INTERVALS[st.box];
  state.q[q.id] = st;
  const sj = state.subj[q.s] || { n: 0, ok: 0 };
  sj.n++; if (correct) sj.ok++;
  state.subj[q.s] = sj;
  const t = today();
  state.days[t] = (state.days[t] || 0) + 1;
  save();
}

export function accuracy(subject) {
  const s = state.subj[subject];
  return s && s.n ? s.ok / s.n : null;
}

export function todayCount() { return state.days[today()] || 0; }

export function streak() {
  let n = 0;
  const d = new Date();
  if (!state.days[today(d)]) d.setDate(d.getDate() - 1); // today not done yet: streak still alive from yesterday
  while (state.days[today(d)]) { n++; d.setDate(d.getDate() - 1); }
  return n;
}

export function totalAnswered() { return Object.values(state.days).reduce((a, b) => a + b, 0); }

export function toggleBookmark(id) {
  const i = state.bookmarks.indexOf(id);
  i >= 0 ? state.bookmarks.splice(i, 1) : state.bookmarks.push(id);
  save();
  return i < 0;
}
export const isBookmarked = id => state.bookmarks.includes(id);

export function exportJSON() { return JSON.stringify(state, null, 1); }
export function importJSON(text) {
  const obj = JSON.parse(text);
  if (!obj || typeof obj !== 'object' || !obj.settings) throw new Error('bad file');
  localStorage.setItem(KEY, JSON.stringify(obj));
  state = load();
  settingsJSON = JSON.stringify(state.settings);
}
export function resetAll() { localStorage.removeItem(KEY); state = defaults(); settingsJSON = JSON.stringify(state.settings); }
