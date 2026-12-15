// Loads exams, subjects, question bank, study notes and current affairs.
export const D = { exams: [], levels: {}, subjects: {}, questions: [], byId: {}, notes: {}, ca: { updated: null, items: [] }, papers: [], analysis: [] };

async function getJSON(path) {
  const r = await fetch(path, { cache: 'no-cache' });
  if (!r.ok) throw new Error(path + ' ' + r.status);
  return r.json();
}

/** Extra question files listed in data/bank/index.json (each is an array of questions). */
async function loadBank() {
  const idx = await getJSON('data/bank/index.json').catch(() => ({ files: [] }));
  const parts = await Promise.all(idx.files.map(f => getJSON('data/bank/' + f).catch(() => [])));
  const an = await Promise.all((idx.analysis || []).map(f => getJSON('data/bank/' + f).catch(() => ({ papers: [] }))));
  const analysis = an.flatMap((a, i) => (a.papers || []).map(p => ({ ...p, level: /-10\.json$/.test(idx.analysis[i]) ? '10' : '12' })));
  return { questions: parts.flat(), papers: idx.papers || [], analysis };
}

export async function loadAll() {
  // Single-file version (PSC-Padanam.html) carries its data inside the page.
  const embedded = window.__PSC_DATA__;
  const [ex, qs, notes, ca, bank] = embedded
    ? [embedded.exams, embedded.questions, embedded.notes, embedded.ca, embedded.bank || { questions: [], papers: [], analysis: [] }]
    : await Promise.all([
      getJSON('data/exams.json'), getJSON('data/questions.json'), getJSON('data/notes.json'),
      getJSON('data/current-affairs.json').catch(() => ({ updated: null, items: [] })), loadBank()
    ]);
  D.exams = ex.exams; D.levels = ex.levels; D.subjects = ex.subjects;
  D.notes = notes;
  D.ca = ca;
  D.papers = bank.papers;
  D.analysis = bank.analysis || [];
  const caQs = (ca.items || []).filter(i => i.q).map(i => ({ ...i, s: 'current', lv: ['10', '12'], src: i.src || 'ca' }));
  const all = [...qs, ...bank.questions, ...caQs].filter(q => q && q.id && Array.isArray(q.o) && q.o.length >= 2 && Number.isInteger(q.a));
  const seen = new Set();
  D.questions = all.filter(q => !seen.has(q.id) && seen.add(q.id));
  D.byId = Object.fromEntries(D.questions.map(q => [q.id, q]));
}

export const exam = id => D.exams.find(e => e.id === id) || D.exams[0];
export const subjectName = s => D.subjects[s]?.ml || s;
export const subjectIcon = s => D.subjects[s]?.icon || '📘';

/** Questions that fit an exam's level (10th / plus two). */
export function poolFor(examId) {
  const lv = exam(examId).level;
  return D.questions.filter(q => !q.lv || q.lv.includes(lv));
}

/** Topic mix used in this exam's question paper (subject -> number of questions out of 100). */
export function patternFor(examId) {
  const lv = exam(examId).level;
  // Prefer the topic mix measured from real previous papers of this level.
  const papers = D.analysis.filter(p => p.level === lv && p.subjectCounts);
  if (papers.length) {
    const sum = {};
    for (const p of papers) for (const [s, n] of Object.entries(p.subjectCounts)) if (D.subjects[s]) sum[s] = (sum[s] || 0) + n;
    const tot = Object.values(sum).reduce((a, b) => a + b, 0);
    if (tot) return Object.fromEntries(Object.entries(sum).map(([s, n]) => [s, Math.max(1, Math.round(n * 100 / tot))]));
  }
  return D.levels[lv].pattern;
}

export const isPYQ = q => (q.src || '').startsWith('pyq:');
