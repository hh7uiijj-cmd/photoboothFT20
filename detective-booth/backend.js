import { CONFIG } from './config.js';
import { DEFAULT_TEMPLATES } from './layouts.js';
export const isDemo = !CONFIG.firebase.apiKey;
const V = '13.4.0';
export const uid = () => Date.now().toString(36) + Array.from(crypto.getRandomValues(new Uint8Array(6)), b => b.toString(16).padStart(2, '0')).join('');

let builtinStickers;
export async function getBuiltinStickers() {
  builtinStickers ??= fetch('assets/stickers.json').then(r => r.json()).catch(() => []);
  return builtinStickers;
}
/** รวมเทมเพลตตั้งต้นกับที่แก้ไว้ในหลังบ้าน (id เดียวกัน = ทับ) */
export function mergeTemplates(stored) {
  const map = new Map(DEFAULT_TEMPLATES.map(t => [t.id, { ...t, builtin: true }]));
  stored.forEach(t => map.set(t.id, { ...map.get(t.id), ...t }));
  return [...map.values()].sort((a, b) => (a.order ?? 99) - (b.order ?? 99));
}

export async function createBackend() { return isDemo ? demoBackend() : firebaseBackend(); }

/* ---------- Firebase ---------- */
async function firebaseBackend() {
  const url = m => `https://www.gstatic.com/firebasejs/${V}/firebase-${m}.js`;
  const [A, au, fs, st] = await Promise.all(['app', 'auth', 'firestore', 'storage'].map(m => import(url(m))));
  const app = A.initializeApp(CONFIG.firebase);
  const auth = au.getAuth(app), db = fs.getFirestore(app), storage = st.getStorage(app);
  await auth.authStateReady();
  const stateRef = fs.doc(db, 'booth', 'state');
  const secretRef = fs.doc(db, 'boothSecret', 'main');
  const cmdRef = fs.doc(db, 'commands', 'main');
  const settingsRef = fs.doc(db, 'settings', 'main');
  const photos = fs.collection(db, 'photos'), templates = fs.collection(db, 'templates'), stickers = fs.collection(db, 'stickers');

  async function withUrls(id, d) {
    const [pngUrl, gifUrl] = await Promise.all([d.pngPath, d.gifPath].map(p => st.getDownloadURL(st.ref(storage, p))));
    return { id, createdAt: d.createdAt?.toMillis?.() ?? Date.now(), pngUrl, gifUrl };
  }
  async function delFile(p) {
    try { await st.deleteObject(st.ref(storage, p)); } catch (e) { if (e.code !== 'storage/object-not-found') throw e; }
  }
  async function removeItem(id, d) {
    await fs.updateDoc(fs.doc(photos, id), { status: 'deleting' });
    for (const p of [d.pngPath, d.gifPath]) await delFile(p);
    await fs.deleteDoc(fs.doc(photos, id));   // ลบ metadata หลังลบไฟล์ครบแล้วเท่านั้น
  }
  let pruning = Promise.resolve();
  async function doPrune() {
    const snap = await fs.getDocs(fs.query(photos, fs.orderBy('createdAt', 'desc')));
    let ready = 0;
    for (const s of snap.docs) {
      const d = s.data();
      const age = Date.now() - (d.createdAt?.toMillis?.() ?? Date.now());
      const extra = d.status === 'ready' && ++ready > CONFIG.maxItems;
      const stale = d.status !== 'ready' && age > 10 * 60 * 1000;
      if (extra || stale || d.status === 'deleting') await removeItem(s.id, d);
    }
  }
  const live = (ref, map, cb) => fs.onSnapshot(ref, s => cb(map(s)), console.error);

  return {
    isBoothSignedIn: () => !!auth.currentUser && !auth.currentUser.isAnonymous,
    signInBooth: (email, pw) => au.signInWithEmailAndPassword(auth, email, pw),
    prune() { pruning = pruning.catch(() => {}).then(doPrune); return pruning; },
    async publish(id, png, gif) {
      const ref = fs.doc(photos, id);
      const pngPath = `sessions/${id}/photo.png`, gifPath = `sessions/${id}/animation.gif`;
      await fs.setDoc(ref, { createdAt: fs.serverTimestamp(), pngPath, gifPath, status: 'uploading' });
      await Promise.all([
        st.uploadBytes(st.ref(storage, pngPath), png, { contentType: 'image/png', cacheControl: 'public,max-age=3600' }),
        st.uploadBytes(st.ref(storage, gifPath), gif, { contentType: 'image/gif', cacheControl: 'public,max-age=3600' })
      ]);
      await fs.updateDoc(ref, { status: 'ready' });
    },
    setToken: token => fs.setDoc(secretRef, { token }),
    setState: s => fs.setDoc(stateRef, { ...s, updatedAt: fs.serverTimestamp() }, { merge: true }),
    onCommand(cb) {
      let first = true, last = '';
      return fs.onSnapshot(cmdRef, s => {
        if (s.metadata.fromCache) return;
        const d = s.data(), key = d ? `${d.uid}|${d.at?.toMillis?.()}` : '';
        if (!first && d && key !== last) cb(d);
        first = false; last = key;
      }, console.error);
    },
    watchPhotos(cb) {
      let seq = 0;
      const q = fs.query(photos, fs.orderBy('createdAt', 'desc'), fs.limit(CONFIG.maxItems + 5));
      return fs.onSnapshot(q, async snap => {
        const n = ++seq;
        const docs = snap.docs.filter(s => s.data().status === 'ready').slice(0, CONFIG.maxItems);
        const items = (await Promise.all(docs.map(s => withUrls(s.id, s.data()).catch(() => null)))).filter(Boolean);
        if (n === seq) cb(items);
      }, console.error);
    },
    async getPhoto(id) {
      const s = await fs.getDoc(fs.doc(photos, id));
      return s.exists() && s.data().status === 'ready' ? withUrls(id, s.data()) : null;
    },
    // ----- ดีไซน์ -----
    watchTemplates: cb => live(templates, s => mergeTemplates(s.docs.map(d => ({ ...d.data(), id: d.id }))), cb),
    saveTemplate: ({ id, builtin, ...t }) => fs.setDoc(fs.doc(templates, id), { ...t, updatedAt: fs.serverTimestamp() }),
    deleteTemplate: id => fs.deleteDoc(fs.doc(templates, id)),
    watchStickers: cb => live(fs.query(stickers, fs.orderBy('createdAt')), s => s.docs.map(d => ({ id: d.id, ...d.data() })), cb),
    async addSticker(file) {
      const { url, path } = await this.uploadAsset(file);
      await fs.addDoc(stickers, { src: url, path, name: file.name, createdAt: fs.serverTimestamp() });
    },
    async deleteSticker(s) { await fs.deleteDoc(fs.doc(stickers, s.id)); if (s.path) await delFile(s.path); },
    async uploadAsset(file) {
      const path = `assets/${uid()}.${file.type === 'image/png' ? 'png' : file.type === 'image/webp' ? 'webp' : 'jpg'}`;
      const r = st.ref(storage, path);
      await st.uploadBytes(r, file, { contentType: file.type, cacheControl: 'public,max-age=86400' });
      return { url: await st.getDownloadURL(r), path };
    },
    watchSettings: cb => live(settingsRef, s => s.data() || {}, cb),
    saveSettings: v => fs.setDoc(settingsRef, v, { merge: true }),
    // ----- มือถือ -----
    async phoneSignIn() { if (!auth.currentUser) await au.signInAnonymously(auth); return auth.currentUser.uid; },
    watchState(cb) {
      return fs.onSnapshot(stateRef, s => {
        const d = s.data();
        cb(d ? { ...d, updatedAt: d.updatedAt?.toMillis?.() ?? Date.now() } : null);
      }, console.error);
    },
    sendCommand: (token, payload) => fs.setDoc(cmdRef, { ...payload, token, uid: auth.currentUser.uid, at: fs.serverTimestamp() }),
    // ----- ภาพร่างให้มือถือแต่ง (path มีรหัสลับของรอบนั้น) -----
    async uploadDraft(token, blob) {
      const path = `drafts/${token}/${uid()}.jpg`, r = st.ref(storage, path);
      await st.uploadBytes(r, blob, { contentType: 'image/jpeg', cacheControl: 'private,max-age=600' });
      return { url: await st.getDownloadURL(r), path };
    },
    deleteDraft: path => path ? delFile(path).catch(() => {}) : Promise.resolve()
  };
}

/* ---------- โหมดทดลอง (IndexedDB + BroadcastChannel ใช้ได้ในเบราว์เซอร์เดียวกัน) ---------- */
async function demoBackend() {
  const idb = await new Promise((ok, no) => {
    const r = indexedDB.open('detective-booth', 2);
    r.onupgradeneeded = () => ['photos', 'templates', 'stickers', 'settings'].forEach(n => r.result.objectStoreNames.contains(n) || r.result.createObjectStore(n, { keyPath: 'id' }));
    r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error);
  });
  const tx = (store, mode, fn) => new Promise((ok, no) => {
    const t = idb.transaction(store, mode), r = fn(t.objectStore(store));
    t.oncomplete = () => ok(r.result); t.onerror = () => no(t.error);
  });
  const all = s => tx(s, 'readonly', o => o.getAll());
  const ch = new BroadcastChannel('detective-booth');
  const hub = new EventTarget();
  const emit = (type, data) => hub.dispatchEvent(new CustomEvent(type, { detail: data }));
  ch.onmessage = e => emit(e.data.type, e.data.data);
  const send = (type, data) => ch.postMessage({ type, data });
  const changed = type => { emit(type); send(type); };
  const watch = (type, get, cb) => { const run = async () => cb(await get()); hub.addEventListener(type, run); run(); };
  const urls = new Map();
  const toItem = r => {
    if (!urls.has(r.id)) urls.set(r.id, { pngUrl: URL.createObjectURL(r.png), gifUrl: URL.createObjectURL(r.gif) });
    return { id: r.id, createdAt: r.createdAt, ...urls.get(r.id) };
  };
  const list = async () => (await all('photos')).sort((a, b) => b.createdAt - a.createdAt || b.id.localeCompare(a.id));
  const dataUrl = f => new Promise((ok, no) => { const r = new FileReader(); r.onload = () => ok(r.result); r.onerror = no; r.readAsDataURL(f); });
  let state = null, token = '';
  const me = uid();

  return {
    isBoothSignedIn: () => true,
    signInBooth: async () => {},
    async prune() {
      for (const r of (await list()).slice(CONFIG.maxItems)) {
        await tx('photos', 'readwrite', s => s.delete(r.id));
        const u = urls.get(r.id); if (u) { Object.values(u).forEach(x => URL.revokeObjectURL(x)); urls.delete(r.id); }
      }
      changed('photos');
    },
    async publish(id, png, gif) {
      if (!navigator.onLine) throw new Error('offline (จำลองในโหมดทดลอง)');
      await tx('photos', 'readwrite', s => s.put({ id, png, gif, createdAt: Date.now() })); changed('photos');
    },
    async setToken(t) { token = t; },
    async setState(s) { state = { ...state, ...s, updatedAt: Date.now() }; send('state', state); },
    onCommand(cb) {
      hub.addEventListener('command', e => { if (e.detail.token === token) cb(e.detail); });
      hub.addEventListener('hello', () => state && send('state', state));
    },
    watchPhotos: cb => watch('photos', async () => (await list()).slice(0, CONFIG.maxItems).map(toItem), cb),
    async getPhoto(id) { const r = await tx('photos', 'readonly', s => s.get(id)); return r ? toItem(r) : null; },
    watchTemplates: cb => watch('templates', async () => mergeTemplates(await all('templates')), cb),
    async saveTemplate({ builtin, ...t }) { await tx('templates', 'readwrite', s => s.put(t)); changed('templates'); },
    async deleteTemplate(id) { await tx('templates', 'readwrite', s => s.delete(id)); changed('templates'); },
    watchStickers: cb => watch('stickers', async () => (await all('stickers')).sort((a, b) => a.createdAt - b.createdAt), cb),
    async addSticker(file) { const src = await dataUrl(file); await tx('stickers', 'readwrite', s => s.put({ id: uid(), src, name: file.name, createdAt: Date.now() })); changed('stickers'); },
    async deleteSticker(st) { await tx('stickers', 'readwrite', s => s.delete(st.id)); changed('stickers'); },
    async uploadAsset(file) { return { url: await dataUrl(file), path: '' }; },
    watchSettings: cb => watch('settings', async () => (await tx('settings', 'readonly', s => s.get('main'))) || {}, cb),
    async saveSettings(v) { const cur = (await tx('settings', 'readonly', s => s.get('main'))) || { id: 'main' }; await tx('settings', 'readwrite', s => s.put({ ...cur, ...v })); changed('settings'); },
    phoneSignIn: async () => me,
    watchState(cb) { hub.addEventListener('state', e => cb(e.detail)); send('hello'); },
    async sendCommand(t, payload) { send('command', { ...payload, token: t, uid: me, at: Date.now() + Math.random() }); },
    uploadDraft: async (t, blob) => ({ url: await dataUrl(blob), path: '' }),
    deleteDraft: async () => {}
  };
}
