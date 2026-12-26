// Tiny realtime layer. Firebase Realtime Database in production,
// localStorage + BroadcastChannel when the page is opened with ?local=1 (same-browser testing).
const clean = v => (v === undefined ? null : JSON.parse(JSON.stringify(v)));

export function isConfigured(cfg) {
  return !!(cfg && cfg.apiKey && cfg.databaseURL && !/PASTE|YOUR_/i.test(cfg.apiKey + cfg.databaseURL));
}

export async function initNet(cfg, { local = false } = {}) {
  if (local) return localNet();
  if (!isConfigured(cfg)) return null;
  const V = '10.12.2';
  const [{ initializeApp }, db, auth] = await Promise.all([
    import(`https://www.gstatic.com/firebasejs/${V}/firebase-app.js`),
    import(`https://www.gstatic.com/firebasejs/${V}/firebase-database.js`),
    import(`https://www.gstatic.com/firebasejs/${V}/firebase-auth.js`),
  ]);
  // ?as=2 gives this tab its own player identity, so two players can be tested in one browser
  const as = new URLSearchParams(location.search).get('as');
  const app = as ? initializeApp(cfg, 'as-' + as) : initializeApp(cfg), d = db.getDatabase(app);
  // Anonymous sign-in gives every device a private id. The database rules use it so
  // players can only write their own picks and only the host can write scores.
  const cred = await auth.signInAnonymously(auth.getAuth(app));
  return {
    kind: 'firebase', uid: cred.user.uid,
    set: (p, v) => db.set(db.ref(d, p), clean(v)),
    update: (p, v) => db.update(db.ref(d, p), clean(v)),
    remove: p => db.remove(db.ref(d, p)),
    get: async p => (await db.get(db.ref(d, p))).val(),
    on: (p, cb) => db.onValue(db.ref(d, p), s => cb(s.val()), e => console.warn('listen failed', p, e.message)),   // returns an unsubscribe fn
  };
}

// Test-only stand-in for Firebase: same API, data kept in this browser's localStorage.
// Each "rooms/CODE/<branch>" lives under its own key so two tabs rarely touch the same one.
function localNet() {
  const PRE = 'tdl:', bc = new BroadcastChannel('the-drop-local'), subs = new Set();
  const keys = p => p.split('/').filter(Boolean);
  const read = k => { try { return JSON.parse(localStorage.getItem(k)); } catch { return null; } };
  const allKeys = () => { const a = []; for (let i = 0; i < localStorage.length; i++) { const k = localStorage.key(i); if (k.startsWith(PRE)) a.push(k); } return a; };
  const tree = () => { const t = {}; for (const k of allKeys()) { const v = read(k); if (v == null) continue; const ks = keys(k.slice(PRE.length)); let o = t; for (let j = 0; j < ks.length - 1; j++) { if (typeof o[ks[j]] !== 'object' || !o[ks[j]]) o[ks[j]] = {}; o = o[ks[j]]; } o[ks[ks.length - 1]] = v; } return t; };
  const at = (t, p) => { let o = t; for (const k of keys(p)) { if (o == null || typeof o !== 'object') return null; o = o[k]; } return o ?? null; };
  const fire = () => { const t = tree(); for (const s of [...subs]) { const v = at(t, s.p), j = JSON.stringify(v); if (j !== s.last) { s.last = j; s.cb(v); } } };
  const put = (ks, v, merge) => {
    if (ks.length < 3) {
      const pre = PRE + ks.join('/') + '/';
      if (!merge) for (const k of allKeys()) if (k.startsWith(pre)) localStorage.removeItem(k);
      if (v && typeof v === 'object') for (const c of Object.keys(v)) put([...ks, c], v[c], false);
      return;
    }
    const k = PRE + ks.slice(0, 3).join('/');
    if (ks.length === 3) { if (v === null) localStorage.removeItem(k); else localStorage.setItem(k, JSON.stringify(merge ? { ...(read(k) || {}), ...v } : v)); return; }
    const root = read(k) && typeof read(k) === 'object' ? read(k) : {}; let o = root;
    for (let i = 3; i < ks.length - 1; i++) { if (typeof o[ks[i]] !== 'object' || !o[ks[i]]) o[ks[i]] = {}; o = o[ks[i]]; }
    const last = ks[ks.length - 1];
    if (v === null) delete o[last]; else if (merge) o[last] = { ...(typeof o[last] === 'object' && o[last] ? o[last] : {}), ...v }; else o[last] = v;
    localStorage.setItem(k, JSON.stringify(root));
  };
  const write = (p, v, merge) => { put(keys(p), v, merge); fire(); bc.postMessage(1); return Promise.resolve(); };
  bc.onmessage = fire; window.addEventListener('storage', fire);
  let uid = sessionStorage.getItem('the-drop-uid'); if (!uid) { uid = 'u' + Math.random().toString(36).slice(2, 10); sessionStorage.setItem('the-drop-uid', uid); }
  return {
    kind: 'local', uid,
    set: (p, v) => write(p, clean(v), false),
    update: (p, v) => write(p, clean(v), true),
    remove: p => write(p, null, false),
    get: async p => at(tree(), p),
    on: (p, cb) => { const s = { p, cb, last: undefined }; subs.add(s); queueMicrotask(fire); return () => subs.delete(s); },
  };
}
