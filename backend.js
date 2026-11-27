// Backend-Abstraktion: Firebase Firestore (echtes Spiel) oder lokaler Testmodus.
import { CONFIG } from './config.js';

const params = new URLSearchParams(location.search);
export const IS_LOCAL = !CONFIG.firebase || params.get('local') === '1';

// ---------------------------------------------------------------- Lokal
function makeLocal() {
  const ch = ('BroadcastChannel' in window) ? new BroadcastChannel('quizshow') : null;
  const listeners = new Set();
  const K = (s) => 'qs:' + s;
  const read = (k, d) => { try { const v = localStorage.getItem(K(k)); return v ? JSON.parse(v) : d; } catch { return d; } };
  const write = (k, v) => { localStorage.setItem(K(k), JSON.stringify(v)); notify(k); };
  function notify(k) { ch && ch.postMessage(k); listeners.forEach((fn) => fn(k)); }
  ch && (ch.onmessage = (e) => listeners.forEach((fn) => fn(e.data)));
  window.addEventListener('storage', (e) => { if (e.key && e.key.startsWith('qs:')) listeners.forEach((fn) => fn(e.key.slice(3))); });
  function watch(key, get, cb) {
    const run = () => cb(get());
    const fn = (k) => { if (k === key) run(); };
    listeners.add(fn); setTimeout(run, 0);
    return () => listeners.delete(fn);
  }
  return {
    watchCurrent: (cb) => watch('meta', () => read('meta', {}).code || null, cb),
    setCurrent: async (code) => write('meta', { code }),
    createGame: async (code, data) => { write('answers:' + code, {}); write('players:' + code, {}); write('game:' + code, data); },
    watchGame: (code, cb) => watch('game:' + code, () => read('game:' + code, null), cb),
    getGame: async (code) => read('game:' + code, null),
    updateGame: async (code, patch) => { const g = read('game:' + code, {}); write('game:' + code, { ...g, ...patch }); },
    setPlayer: async (code, pid, data) => { const p = read('players:' + code, {}); p[pid] = { ...(p[pid] || {}), ...data, pid }; write('players:' + code, p); },
    getPlayer: async (code, pid) => read('players:' + code, {})[pid] || null,
    watchPlayer: (code, pid, cb) => watch('players:' + code, () => read('players:' + code, {})[pid] || null, cb),
    watchPlayers: (code, cb) => watch('players:' + code, () => Object.values(read('players:' + code, {})), cb),
    setAnswer: async (code, q, pid, data) => { const a = read('answers:' + code, {}); const id = q + '_' + pid; a[id] = { ...(a[id] || {}), ...data, q, pid }; write('answers:' + code, a); },
    watchAnswers: (code, q, cb) => watch('answers:' + code, () => Object.values(read('answers:' + code, {})).filter((x) => q === null || x.q === q), cb),
    getAnswers: async (code, q) => Object.values(read('answers:' + code, {})).filter((x) => q === null || x.q === q),
    getMyAnswers: async (code, pid) => Object.values(read('answers:' + code, {})).filter((x) => x.pid === pid),
  };
}

// ---------------------------------------------------------------- Firebase
async function makeFirebase() {
  const { initializeApp } = await import('../vendor/firebase-app.js');
  const fs = await import('../vendor/firebase-firestore.js');
  const app = initializeApp(CONFIG.firebase);
  // Bewusst ohne Offline-Speicher: mehrere Tabs im selben Browser (Beamer + Moderation) blockieren sich sonst gegenseitig
  const db = fs.getFirestore(app);
  const { doc, collection, setDoc, updateDoc, getDoc, getDocs, onSnapshot, query, where } = fs;
  const gdoc = (code) => doc(db, 'games', code);
  const fail = (e) => { console.error(e); window.dispatchEvent(new CustomEvent('qs-error', { detail: e && (e.code || e.message) })); };
  return {
    watchCurrent: (cb) => onSnapshot(doc(db, 'meta', 'current'), (s) => cb(s.exists() ? s.data().code : null), fail),
    setCurrent: (code) => setDoc(doc(db, 'meta', 'current'), { code }),
    createGame: (code, data) => setDoc(gdoc(code), data),
    watchGame: (code, cb) => onSnapshot(gdoc(code), (s) => cb(s.exists() ? s.data() : null), fail),
    getGame: async (code) => { const s = await getDoc(gdoc(code)); return s.exists() ? s.data() : null; },
    updateGame: (code, patch) => updateDoc(gdoc(code), patch),
    setPlayer: (code, pid, data) => setDoc(doc(db, 'games', code, 'players', pid), { ...data, pid }, { merge: true }),
    getPlayer: async (code, pid) => { const s = await getDoc(doc(db, 'games', code, 'players', pid)); return s.exists() ? s.data() : null; },
    watchPlayer: (code, pid, cb) => onSnapshot(doc(db, 'games', code, 'players', pid), (s) => cb(s.exists() ? s.data() : null), fail),
    watchPlayers: (code, cb) => onSnapshot(collection(db, 'games', code, 'players'), (s) => cb(s.docs.map((d) => d.data())), fail),
    setAnswer: (code, q, pid, data) => setDoc(doc(db, 'games', code, 'answers', q + '_' + pid), { ...data, q, pid }, { merge: true }),
    watchAnswers: (code, q, cb) => {
      const c = collection(db, 'games', code, 'answers');
      return onSnapshot(q === null ? c : query(c, where('q', '==', q)), (s) => cb(s.docs.map((d) => d.data())), fail);
    },
    getAnswers: async (code, q) => {
      const c = collection(db, 'games', code, 'answers');
      const s = await getDocs(q === null ? c : query(c, where('q', '==', q)));
      return s.docs.map((d) => d.data());
    },
    getMyAnswers: async (code, pid) => {
      const s = await getDocs(query(collection(db, 'games', code, 'answers'), where('pid', '==', pid)));
      return s.docs.map((d) => d.data());
    },
  };
}

let _backend = null;
export async function getBackend() {
  if (!_backend) _backend = IS_LOCAL ? makeLocal() : await makeFirebase();
  return _backend;
}
