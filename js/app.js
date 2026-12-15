import { loadAll } from './data.js';
import { settings } from './store.js';
import { $, $$ } from './util.js';
import { renderHome, renderFeed, cleanupFeed, renderStudy, renderSubject, renderCA, renderPYQ, renderPaper, renderSettings } from './views.js';
import { renderMockHome, renderMockRun, renderMockResult, stopTimer } from './mock.js';
import { initSync, onSyncMerged, syncAvailable, accessInfo, onAccess, cachedAccessOK, signIn, signOutUser, recheckAccess } from './sync.js';
import { esc } from './util.js';

const view = $('#view');

// ---------- access gate ----------
// When Firebase is set up, only approved Google accounts can use the app (see docs/FIREBASE_SETUP.md, "allowed" list).
let gated = false;
function showGate(a) {
  gated = true;
  stopTimer(); cleanupFeed();
  document.body.classList.add('hide-tabs');
  const msg = {
    unknown: 'പരിശോധിക്കുന്നു…', checking: 'അനുമതി പരിശോധിക്കുന്നു…',
    signedout: 'ഈ ആപ്പ് ഉപയോഗിക്കാൻ നിങ്ങളുടെ Google അക്കൗണ്ട് ഉപയോഗിച്ച് ലോഗിൻ ചെയ്യുക.',
    denied: `<b>${esc(a.email)}</b> എന്ന അക്കൗണ്ടിന് ഇതുവരെ അനുമതി ലഭിച്ചിട്ടില്ല. ആപ്പ് നിർമ്മിച്ചയാളോട് ഈ ഇമെയിൽ ചേർക്കാൻ പറയുക.`,
    error: 'ഇന്റർനെറ്റ് ഇല്ലാത്തതിനാൽ അനുമതി പരിശോധിക്കാനായില്ല. ഇന്റർനെറ്റ് ഓണാക്കി വീണ്ടും ശ്രമിക്കുക.'
  }[a.state] || '';
  view.innerHTML = `<div class="card" style="margin-top:18vh;text-align:center">
    <h1>📚 PSC പഠനം</h1><p class="muted">${msg}</p>
    ${a.state === 'signedout' ? '<button class="btn block" id="gin">Google ഉപയോഗിച്ച് ലോഗിൻ</button>' : ''}
    ${a.state === 'denied' || a.state === 'error' ? '<button class="btn block" id="gre">വീണ്ടും ശ്രമിക്കുക</button><button class="btn ghost block" id="gout" style="margin-top:8px">മറ്റൊരു അക്കൗണ്ട്</button>' : ''}
  </div>`;
  const b = (id, fn) => { const e = $('#' + id); if (e) e.onclick = () => fn().catch(err => alert(err.message)); };
  b('gin', signIn); b('gre', recheckAccess); b('gout', signOutUser);
}
function onAccessChange(a) {
  if (a.state === 'ok') { if (gated) { gated = false; document.body.classList.remove('hide-tabs'); route(); } return; }
  // Keep using the app while checking if this device was approved before (also works offline).
  if ((a.state === 'checking' || a.state === 'unknown') && cachedAccessOK()) return;
  showGate(a);
}

function route() {
  if (gated) return;
  // clean up the previous screen
  stopTimer(); cleanupFeed();
  if (view._key) { removeEventListener('keydown', view._key); view._key = null; }
  document.body.classList.remove('immersive', 'hide-tabs');
  $$('.sheet').forEach(s => s.remove());

  const [, page = 'home', arg] = (location.hash || '#/home').split('/');
  const a = arg && decodeURIComponent(arg);
  $$('#tabbar a').forEach(t => t.classList.toggle('on', t.dataset.tab === (page === 'ca' || page === 'pyq' || page === 'saved' ? 'home' : page)));
  scrollTo(0, 0);
  switch (page) {
    case 'feed': return renderFeed(view, a);
    case 'saved': return renderFeed(view, 'saved');
    case 'study': return a ? renderSubject(view, a) : renderStudy(view);
    case 'mock': return a === 'run' ? renderMockRun(view) : a === 'result' ? renderMockResult(view, location.hash.split('/')[3]) : renderMockHome(view);
    case 'ca': return renderCA(view);
    case 'pyq': return a ? renderPaper(view, a) : renderPYQ(view);
    case 'settings': return renderSettings(view);
    default: return renderHome(view);
  }
}

async function start() {
  document.documentElement.style.setProperty('--fs', settings().fontScale || 1);
  if ('serviceWorker' in navigator && location.protocol !== 'file:') navigator.serviceWorker.register('sw.js').catch(() => {});
  try {
    await loadAll();
  } catch (e) {
    view.innerHTML = `<p style="padding:20px">ഡാറ്റ ലോഡ് ചെയ്യാനായില്ല. ഇന്റർനെറ്റ് പരിശോധിച്ച് വീണ്ടും തുറക്കുക.<br><small>${e.message}</small></p>`;
    return;
  }
  addEventListener('hashchange', route);
  if (syncAvailable()) {
    onAccess(onAccessChange);
    if (!cachedAccessOK()) showGate(accessInfo());
  }
  route();
  // Google login + sync (does nothing until js/firebase-config.js is filled in).
  onSyncMerged(() => {
    // Progress from another device arrived: redraw screens that only show numbers (never interrupt a feed or a running mock).
    const [, page = 'home', arg] = (location.hash || '#/home').split('/');
    if (['home', 'study', 'settings', 'pyq', 'ca'].includes(page) || (page === 'mock' && !arg)) route();
  });
  initSync().catch(e => console.warn('sync', e));
}
start();
