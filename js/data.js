// Loads exams, subjects, question bank, study notes and current affairs.
export const D = { exams: [], levels: {}, subjects: {}, questions: [], byId: {}, notes: {}, ca: { updated: null, items: [] } };

async function getJSON(path) {
  const r = await fetch(path, { cache: 'no-cache' });
  if (!r.ok) throw new Error(path + ' ' + r.status);
  return r.json();
}

export async function loadAll() {
  // Single-file version (PSC-Padanam.html) carries its data inside the page.
  const embedded = window.__PSC_DATA__;
  const [ex, qs, notes, ca] = embedded ? [embedded.exams, embedded.questions, embedded.notes, embedded.ca] : await Promise.all([
    getJSON('data/exams.json'), getJSON('data/questions.json'), getJSON('data/notes.json'),
    getJSON('data/current-affairs.json').catch(() => ({ updated: null, items: [] }))
  ]);
  D.exams = ex.exams; D.levels = ex.levels; D.subjects = ex.subjects;
  D.notes = notes;
  D.ca = ca;
  const caQs = (ca.items || []).filter(i => i.q).map(i => ({ ...i, s: 'current', lv: ['10', '12'], src: i.src || 'ca' }));
  D.questions = [...qs, ...caQs];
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
export const patternFor = examId => D.levels[exam(examId).level].pattern;
