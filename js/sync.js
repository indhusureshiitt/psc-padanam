// Google login + progress sync between devices (Firebase, free Spark plan), and phone push reminders.
// Dormant until js/firebase-config.js is filled in. Never runs in the single-file build or from file://.
// Cloud copy: Firestore doc users/{uid} = { state: JSON string, updated, settingsAt, reminders, dailyGoal, tz, tzOffsetMin,
//   pushOn, push: <push subscription or null>, lastSent: {...} (written by tools/send_reminders.py) }.
import { S, save, onSave, replaceState } from './store.js';
import { firebaseConfig, vapidPublicKey } from './firebase-config.js';

const FB_URL = 'https://www.gstatic.com/firebasejs/13.5.0/';
const SYNC_DELAY = 5000; // push changes ~5 s after the last save

export const syncAvailable = () => !!firebaseConfig && /^https?:$/.test(location.protocol) && !window.__PSC_DATA__;
/** Phone notifications can be offered (the browser itself may still lack support, e.g. iPhone Safari before Add to Home Screen). */
export const pushConfigured = () => syncAvailable() && !!vapidPublicKey;
export const pushSupported = () => 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;

// status: off | loading | signedout | syncing | ok | offline | error
const syncSt = { status: 'off', user: null, lastSync: +localStorage.getItem('psc.lastSync') || 0, error: '', push: 'none' };
let fb = null, fbLoading = null, syncStarted = false, syncTimer = null, syncRunning = null, syncAgain = false, lastPushedKey = '';
let syncListener = null;
const mergeListeners = [];

export const syncInfo = () => ({ ...syncSt });
/** One UI listener at a time (the settings account card). */
export function setSyncListener(fn) { syncListener = fn; }
/** Called after cloud data changed the local progress (so screens can re-draw). */
export function onSyncMerged(fn) { mergeListeners.push(fn); }
function setSyncStatus(patch) {
  Object.assign(syncSt, patch);
  try { syncListener && syncListener(syncInfo()); } catch (e) { console.warn(e); }
}

function loadFirebase() {
  if (fb) return Promise.resolve(fb);
  if (!fbLoading) {
    fbLoading = Promise.all(['app', 'auth', 'firestore'].map(m => import(FB_URL + 'firebase-' + m + '.js'))).then(([appM, A, F]) => {
      const app = appM.getApps().length ? appM.getApps()[0] : appM.initializeApp(firebaseConfig);
      fb = { A, F, auth: A.getAuth(app), db: F.getFirestore(app) };
      return fb;
    }).catch(e => { fbLoading = null; throw e; });
  }
  return fbLoading;
}

/** Start sync (called once from app.js). Does nothing when Firebase is not configured. */
export async function initSync() {
  if (!syncAvailable()) return;
  if (!syncStarted) {
    syncStarted = true;
    onSave(() => { if (syncSt.user) { clearTimeout(syncTimer); syncTimer = setTimeout(syncNow, SYNC_DELAY); } });
    addEventListener('visibilitychange', () => {
      if (!syncSt.user) return;
      if (document.visibilityState === 'hidden') { if (cloudKey(S()) !== lastPushedKey) syncNow(); }
      else syncNow(); // back in the app: fetch what other devices did
    });
    addEventListener('online', () => (fb ? syncSt.user && syncNow() : initSync()));
    addEventListener('offline', () => syncSt.user && setSyncStatus({ status: 'offline' }));
  }
  setSyncStatus({ status: 'loading' });
  try {
    await loadFirebase();
  } catch (e) {
    console.warn('Firebase load failed', e);
    return setSyncStatus({ status: 'offline', error: 'sdk' }); // retried on 'online'
  }
  fb.A.getRedirectResult(fb.auth).catch(e => {
    console.warn('redirect sign-in', e);
    setSyncStatus({ error: e.code || e.message });
  });
  fb.A.onAuthStateChanged(fb.auth, async u => {
    syncSt.user = u ? { uid: u.uid, name: u.displayName || '', email: u.email || '', photo: u.photoURL || '' } : null;
    if (!u) { lastPushedKey = ''; setAccess('signedout'); setSyncStatus({ status: 'signedout', push: 'none' }); return; }
    await checkAccess(u);
    if (access.state === 'ok') syncNow();
    else setSyncStatus({ status: 'off' });
  });
}

// ---------- access list ----------
// Only people whose Gmail address is in the Firestore collection "allowed" (document id = the address in small letters)
// can use the app. The list lives in Firebase, not in this public code, so the addresses stay private.
// The last answer is remembered on the device so the app still opens offline.
const ACCESS_KEY = 'psc.access';
const access = { state: 'unknown', email: '' }; // unknown | signedout | checking | ok | denied | error
const accessListeners = [];
export const accessInfo = () => ({ ...access });
export function onAccess(fn) { accessListeners.push(fn); }
/** Remembered from the last check on this device (used to open the app straight away, also offline). */
export function cachedAccessOK() {
  try { return JSON.parse(localStorage.getItem(ACCESS_KEY) || 'null')?.ok === true; } catch { return false; }
}
function setAccess(state, email = access.email) {
  Object.assign(access, { state, email });
  if (state === 'ok') localStorage.setItem(ACCESS_KEY, JSON.stringify({ ok: true, email, at: Date.now() }));
  if (state === 'signedout' || state === 'denied') localStorage.removeItem(ACCESS_KEY);
  accessListeners.forEach(fn => { try { fn(accessInfo()); } catch (e) { console.warn(e); } });
}
async function checkAccess(u) {
  const email = (u.email || '').toLowerCase();
  setAccess('checking', email);
  try {
    const snap = await withTimeout(fb.F.getDoc(fb.F.doc(fb.db, 'allowed', email)), 15000);
    setAccess(snap.exists() ? 'ok' : 'denied', email);
  } catch (e) {
    console.warn('access check', e);
    if (e.code === 'permission-denied') return setAccess('denied', email);
    // Offline or timeout: trust the last answer on this device.
    setAccess(cachedAccessOK() ? 'ok' : 'error', email);
  }
}
/** Try the access check again (button on the "no access" screen). */
export async function recheckAccess() {
  if (fb && fb.auth.currentUser) await checkAccess(fb.auth.currentUser);
}

// ---------- merge ----------
/** Everything that matters for the cloud copy (without timestamps and the unfinished mock run). */
function cloudPayload(st) { return { ...st, mockRun: null }; }
function cloudKey(st) { const { updated, settingsAt, mockRun, ...rest } = st || {}; return JSON.stringify(rest); }

/** Combine progress from two devices. Nothing is lost: the newer record of each question wins. */
export function mergeStates(a, b) {
  if (!b) return a;
  if (!a) return b;
  const out = { ...b, ...a };
  // per question: keep the stats with the later "last answered" time
  out.q = { ...(a.q || {}) };
  for (const [id, s] of Object.entries(b.q || {})) {
    const m = out.q[id];
    if (!m || (s.last || 0) > (m.last || 0)) out.q[id] = s;
  }
  // answers per day: the larger count
  out.days = { ...(a.days || {}) };
  for (const [d, n] of Object.entries(b.days || {})) out.days[d] = Math.max(out.days[d] || 0, n || 0);
  // per subject: the side that has answered more
  out.subj = { ...(a.subj || {}) };
  for (const [s, v] of Object.entries(b.subj || {})) if (!out.subj[s] || (v.n || 0) > (out.subj[s].n || 0)) out.subj[s] = v;
  // bookmarks: both
  out.bookmarks = [...new Set([...(a.bookmarks || []), ...(b.bookmarks || [])])];
  // mock history: both, by id, oldest first, last 50
  const mk = new Map();
  [...(b.mocks || []), ...(a.mocks || [])].forEach(m => mk.set(m.id || String(m.start), m));
  out.mocks = [...mk.values()].sort((x, y) => (x.end || x.start || 0) - (y.end || y.start || 0)).slice(-50);
  // fact cards seen: the larger count
  out.factsSeen = { ...(a.factsSeen || {}) };
  for (const [k, n] of Object.entries(b.factsSeen || {})) out.factsSeen[k] = Math.max(out.factsSeen[k] || 0, n || 0);
  // settings: whichever device changed them last
  const at = a.settingsAt || a.updated || 0, bt = b.settingsAt || b.updated || 0;
  out.settings = bt > at ? b.settings : a.settings;
  out.settingsAt = Math.max(at, bt);
  out.updated = Math.max(a.updated || 0, b.updated || 0);
  out.mockRun = a.mockRun || null; // an unfinished mock stays on its own device
  return out;
}

// ---------- sync ----------
const userDocRef = () => fb.F.doc(fb.db, 'users', syncSt.user.uid);
const withTimeout = (p, ms) => Promise.race([p, new Promise((_, rej) => setTimeout(() => rej(new Error('timeout')), ms))]);
function tzInfo() {
  let tz = '';
  try { tz = Intl.DateTimeFormat().resolvedOptions().timeZone || ''; } catch { /* old browser */ }
  return { tz, tzOffsetMin: -new Date().getTimezoneOffset() }; // minutes to add to UTC to get local time (India: 330)
}

/** Pull the cloud copy, merge with this device, save here, write the result back (one transaction). */
export function syncNow() {
  if (access.state !== 'ok') return Promise.resolve();
  clearTimeout(syncTimer);
  if (!fb || !syncSt.user) return Promise.resolve();
  if (syncRunning) { syncAgain = true; return syncRunning; }
  syncRunning = runSync().finally(() => {
    syncRunning = null;
    if (syncAgain) { syncAgain = false; syncNow(); }
  });
  return syncRunning;
}

async function runSync() {
  if (!navigator.onLine) return setSyncStatus({ status: 'offline' });
  setSyncStatus({ status: 'syncing' });
  const uid = syncSt.user.uid;
  try {
    let merged = null, remotePush = null;
    await withTimeout(fb.F.runTransaction(fb.db, async tx => {
      const ref = userDocRef();
      const snap = await tx.get(ref);
      const data = snap.exists() ? snap.data() : {};
      let remote = null;
      try { remote = data.state ? JSON.parse(data.state) : null; } catch { remote = null; }
      remotePush = data.push || null;
      merged = mergeStates(S(), remote);
      const payload = cloudPayload(merged);
      const r = payload.settings.reminders || {};
      const doc = {
        updated: payload.updated || Date.now(), settingsAt: payload.settingsAt || 0,
        reminders: r, dailyGoal: payload.settings.dailyGoal || 30, ...tzInfo(),
        pushOn: !!(remotePush && r.enabled)
      };
      if (!remote || cloudKey(merged) !== cloudKey(remote)) doc.state = JSON.stringify(payload);
      tx.set(ref, doc, { merge: true });
    }), 20000);
    if (!syncSt.user || syncSt.user.uid !== uid) return; // signed out meanwhile
    // Answers given while we were talking to the cloud are kept too.
    const local = S();
    const final = mergeStates(local, merged);
    const changed = cloudKey(final) !== cloudKey(local);
    if (changed) replaceState(final);
    lastPushedKey = cloudKey(merged);
    if (cloudKey(final) !== lastPushedKey) syncAgain = true;
    const now = Date.now();
    localStorage.setItem('psc.lastSync', now);
    const here = await localPushEndpoint();
    setSyncStatus({
      status: 'ok', lastSync: now, error: '',
      push: !remotePush ? 'none' : here && here === remotePush.endpoint ? 'here' : 'other'
    });
    if (changed) mergeListeners.forEach(fn => { try { fn(); } catch (e) { console.warn(e); } });
  } catch (e) {
    console.warn('sync failed', e);
    setSyncStatus({ status: navigator.onLine ? 'error' : 'offline', error: e.code || e.message || String(e) });
  }
}

// ---------- login ----------
export async function signIn() {
  await loadFirebase();
  const p = new fb.A.GoogleAuthProvider();
  p.setCustomParameters({ prompt: 'select_account' });
  try {
    await fb.A.signInWithPopup(fb.auth, p);
  } catch (e) {
    // Popups do not work everywhere (e.g. iPhone home-screen apps): use a full-page redirect instead.
    if (['auth/popup-blocked', 'auth/operation-not-supported-in-this-environment', 'auth/web-storage-unsupported',
      'auth/internal-error', 'auth/cancelled-popup-request'].includes(e.code)) return fb.A.signInWithRedirect(fb.auth, p);
    if (e.code === 'auth/popup-closed-by-user') return;
    throw e;
  }
}

/** Sign out. Progress stays on this device. */
export async function signOutUser() {
  if (!fb) return;
  try { await withTimeout(syncNow(), 8000); } catch { /* offline: fine */ }
  try {
    if (syncSt.push === 'here') await disablePush();
  } catch { /* ignore */ }
  await fb.A.signOut(fb.auth);
}

// ---------- phone push reminders ----------
async function localPushEndpoint() {
  try {
    if (!pushSupported()) return null;
    const reg = await navigator.serviceWorker.getRegistration();
    const sub = reg && await reg.pushManager.getSubscription();
    return sub ? sub.endpoint : null;
  } catch { return null; }
}

function b64uToBytes(s) {
  const b = atob((s + '='.repeat((4 - s.length % 4) % 4)).replace(/-/g, '+').replace(/_/g, '/'));
  return Uint8Array.from(b, c => c.charCodeAt(0));
}

/** Ask permission, subscribe this device and store the subscription in the user's cloud doc.
 *  Returns 'ok' | 'denied' | 'unsupported'. Reminders go to the device that turned this on last. */
export async function enablePush() {
  if (!pushConfigured() || !syncSt.user) return 'unsupported';
  if (!pushSupported()) return 'unsupported';
  const perm = await Notification.requestPermission();
  if (perm !== 'granted') return 'denied';
  const reg = await withTimeout(navigator.serviceWorker.ready, 10000);
  let sub = await reg.pushManager.getSubscription();
  const key = b64uToBytes(vapidPublicKey);
  const sameKey = sub && sub.options && sub.options.applicationServerKey &&
    new Uint8Array(sub.options.applicationServerKey).join() === key.join();
  if (sub && !sameKey) { await sub.unsubscribe(); sub = null; }
  if (!sub) sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: key });
  const st = S();
  if (!st.settings.reminders.enabled) { st.settings.reminders.enabled = true; save(true); }
  await withTimeout(fb.F.setDoc(userDocRef(), {
    push: sub.toJSON(), pushOn: true, reminders: st.settings.reminders, dailyGoal: st.settings.dailyGoal, ...tzInfo()
  }, { merge: true }), 15000);
  setSyncStatus({ push: 'here' });
  return 'ok';
}

/** Stop phone notifications on this device. */
export async function disablePush() {
  const wasHere = syncSt.push === 'here';
  try {
    const reg = await navigator.serviceWorker.getRegistration();
    const sub = reg && await reg.pushManager.getSubscription();
    if (sub) await sub.unsubscribe();
  } catch { /* ignore */ }
  if (fb && syncSt.user && wasHere) { // only clear the cloud copy if it belongs to this device
    await withTimeout(fb.F.setDoc(userDocRef(), { push: null, pushOn: false }, { merge: true }), 15000);
  }
  setSyncStatus({ push: wasHere ? 'none' : syncSt.push });
}
