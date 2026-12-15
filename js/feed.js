// The "Instagram-style" engine: decides which card to show next.
// Mix: questions due for review (spaced repetition), new questions picked more often
// from weak topics and from topics that carry more marks, current affairs, and quick fact cards.
import { D, poolFor, patternFor } from './data.js';
import { S, accuracy, qStat } from './store.js';
import { weightedPick } from './util.js';

export function createFeed(opts = {}) {
  const { subject = null, onlyIds = null, onlyCA = false } = opts;
  const recent = [];      // ids shown recently in this session (avoid repeats)
  let n = 0;

  function pool() {
    let p = poolFor(S().settings.exam);
    if (onlyIds) p = D.questions.filter(q => onlyIds.includes(q.id));
    else if (onlyCA) p = p.filter(q => q.s === 'current');
    else if (subject) p = p.filter(q => q.s === subject);
    return p;
  }

  function factCard() {
    const subs = subject ? [subject] : Object.keys(D.notes);
    const facts = [];
    for (const s of subs) (D.notes[s]?.facts || []).forEach((f, i) => facts.push({ s, i, f }));
    if (!facts.length) return null;
    const seen = S().factsSeen;
    const pick = weightedPick(facts, x => (seen[x.s + x.i] ? 1 : 6) * (recent.includes('f' + x.s + x.i) ? 0 : 1));
    seen[pick.s + pick.i] = (seen[pick.s + pick.i] || 0) + 1;
    remember('f' + pick.s + pick.i);
    return { type: 'fact', s: pick.s, text: pick.f };
  }

  function remember(id) { recent.push(id); if (recent.length > 25) recent.shift(); }

  function next() {
    n++;
    if (!onlyIds && !onlyCA && n % 6 === 0) { const f = factCard(); if (f) return f; }
    const p = pool();
    if (!p.length) return factCard();
    const now = Date.now();
    const pattern = patternFor(S().settings.exam);
    const fresh = p.filter(q => !recent.includes(q.id));
    const cands = fresh.length ? fresh : p;

    const due = cands.filter(q => { const st = qStat(q.id); return st && st.due <= now; });
    const unseen = cands.filter(q => !qStat(q.id));
    let pick;
    // About 40% of the time, revise something due (wrong answers come back within minutes).
    if (due.length && (Math.random() < 0.4 || !unseen.length)) {
      pick = weightedPick(due, q => 1 + (qStat(q.id).box === 0 ? 3 : 0));
    } else if (unseen.length) {
      pick = weightedPick(unseen, q => {
        const acc = accuracy(q.s);
        const weak = acc == null ? 1.5 : 1 + 3 * (1 - acc);      // weaker topic -> shown more
        const marks = (pattern[q.s] || 3) / 5;                   // heavier topic in exam -> shown more
        const caBoost = q.s === 'current' ? 1.6 : 1;               // keep current affairs fresh
        const pyqBoost = (q.src || '').startsWith('pyq:') ? 1.5 : 1; // PSC often repeats past questions
        return weak * (0.6 + marks) * caBoost * pyqBoost;
      });
    } else {
      // Everything seen and nothing due: pick the ones closest to being due / weakest.
      pick = weightedPick(cands, q => { const st = qStat(q.id); return 1 / (1 + st.box) + (st.bad > st.ok ? 2 : 0); });
    }
    remember(pick.id);
    return { type: 'q', q: pick };
  }

  return { next, size: () => pool().length };
}

/** Topics the student is weakest at (needs a few attempts to count). */
export function weakTopics(limit = 3) {
  const out = [];
  for (const [s, v] of Object.entries(S().subj)) if (v.n >= 4) out.push({ s, acc: v.ok / v.n, n: v.n });
  return out.sort((a, b) => a.acc - b.acc).slice(0, limit);
}
