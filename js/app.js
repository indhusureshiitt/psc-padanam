import { loadAll } from './data.js';
import { settings } from './store.js';
import { $, $$ } from './util.js';
import { renderHome, renderFeed, cleanupFeed, renderStudy, renderSubject, renderCA, renderPYQ, renderPaper, renderSettings } from './views.js';
import { renderMockHome, renderMockRun, renderMockResult, stopTimer } from './mock.js';
import { initSync, onSyncMerged } from './sync.js';

const view = $('#view');

function route() {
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
