import { CONFIG } from './config.js';
import { DEFAULT_TEMPLATES } from './layouts.js';
import * as local from './localdb.js';
export const isDemo = !CONFIG.firebase.apiKey;
const V = '13.4.0';
export const uid = () => Date.now().toString(36) + Array.from(crypto.getRandomValues(new Uint8Array(6)), b => b.toString(16).padStart(2, '0')).join('');

let builtinStickers;
export async function getBuiltinStickers() {
  builtinStickers ??= fetch('assets/stickers.json').then(r => { if (!r.ok) throw new Error(r.status); return r.json(); }).catch(() => { builtinStickers = null; return []; });
  return builtinStickers;
}
/** รวมเทมเพลตตั้งต้นกับที่แก้ไว้ในหลังบ้าน (id เดียวกัน = ทับ) */
export function mergeTemplates(stored) {
  const map = new Map(DEFAULT_TEMPLATES.map(t => [t.id, { ...t, builtin: true }]));
  stored.forEach(t => map.set(t.id, { ...map.get(t.id), ...t }));
  return [...map.values()].sort((a, b) => (a.order ?? 99) - (b.order ?? 99));
}

/** นับสถิติหนึ่งรอบถ่าย: { tpl, color, scene, filter, person, via, hour } → ช่องที่ต้องบวก 1 */
const statPatch = (m, one) => Object.fromEntries([['total', one], ...Object.entries(m).map(([k, v]) => [k, { [v || 'none']: one }])]);

export async function createBackend() { return isDemo ? demoBackend() : firebaseBackend(); }

/* ---------- Firebase (แพ็กเกจฟรี Spark: เก็บไฟล์ใน Firestore แบบหั่นเป็นชิ้น ไม่ใช้ Cloud Storage) ---------- */
const CHUNK = 1000 * 1000;   // เอกสาร Firestore ละไม่เกิน 1 MiB
async function firebaseBackend() {
  const url = m => `https://www.gstatic.com/firebasejs/${V}/firebase-${m}.js`;
  const [A, au, fs] = await Promise.all(['app', 'auth', 'firestore'].map(m => import(url(m))));
  const app = A.initializeApp(CONFIG.firebase);
  const auth = au.getAuth(app), db = fs.getFirestore(app);
  await auth.authStateReady();
  const stateRef = fs.doc(db, 'booth', 'state');
  const secretRef = fs.doc(db, 'boothSecret', 'main');
  const cmdRef = fs.doc(db, 'commands', 'main');
  const settingsRef = fs.doc(db, 'settings', 'main');
  const photos = fs.collection(db, 'photos'), templates = fs.collection(db, 'templates'), stickers = fs.collection(db, 'stickers');
  const assets = fs.collection(db, 'assets');
  const bytes = u8 => fs.Bytes.fromUint8Array(u8);
  const urlOf = (data, type) => URL.createObjectURL(new Blob([data.toUint8Array()], { type }));

  /** เขียนไฟล์เป็นชิ้น ๆ ใน subcollection "chunks" คืนจำนวนชิ้น */
  async function putChunks(parent, prefix, blob) {
    const u8 = new Uint8Array(await blob.arrayBuffer()), n = Math.max(1, Math.ceil(u8.length / CHUNK));
    await Promise.all(Array.from({ length: n }, (_, i) =>
      fs.setDoc(fs.doc(parent, 'chunks', `${prefix}${i}`), { d: bytes(u8.subarray(i * CHUNK, (i + 1) * CHUNK)) })));
    return n;
  }
  async function getBlob(parent, prefix, n, type) {
    const parts = await Promise.all(Array.from({ length: n }, async (_, i) => {
      const s = await fs.getDoc(fs.doc(parent, 'chunks', `${prefix}${i}`));
      if (!s.exists()) throw new Error('ไฟล์ไม่ครบ');
      return s.data().d.toUint8Array();
    }));
    return new Blob(parts, { type });
  }
  const getChunks = async (...a) => URL.createObjectURL(await getBlob(...a));
  async function dropChunks(parent) {
    const snap = await fs.getDocs(fs.collection(parent, 'chunks'));
    await Promise.all(snap.docs.map(d => fs.deleteDoc(d.ref)));
  }

  const full = new Map();   // แคชไฟล์เต็มที่โหลดแล้ว
  function item(id, d) {
    const ref = fs.doc(photos, id);
    const load = () => {
      if (!full.has(id)) full.set(id, Promise.all([getChunks(ref, 'png', d.pngN, 'image/png'), getChunks(ref, 'gif', d.gifN, 'image/gif')])
        .then(([pngUrl, gifUrl]) => ({ pngUrl, gifUrl })).catch(e => { full.delete(id); throw e; }));
      return full.get(id);
    };
    return { id, createdAt: d.createdAt?.toMillis?.() ?? Date.now(), thumbUrl: d.thumb ? urlOf(d.thumb, 'image/jpeg') : '', load };
  }
  async function removeItem(id, d) {
    const ref = fs.doc(photos, id);
    if (d.status !== 'deleting') await fs.updateDoc(ref, { status: 'deleting' });
    await dropChunks(ref);
    await fs.deleteDoc(ref);   // ลบข้อมูลหลักหลังลบไฟล์ครบแล้วเท่านั้น
    const f = full.get(id); full.delete(id);
    f?.then(u => Object.values(u).forEach(x => URL.revokeObjectURL(x))).catch(() => {});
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
  /** ติดตามข้อมูลสด + จำล่าสุดไว้ในเครื่อง: เปิดตอนเน็ตหลุดจะได้ของล่าสุดที่เคยเห็น */
  function live(ref, map, cb, key) {
    let fresh = false; const saved = local.get(key);
    saved.then(v => { if (!fresh && v !== undefined) cb(v); });
    return fs.onSnapshot(ref, async s => {
      const blank = s.metadata.fromCache && (s.docs ? s.empty : !s.exists());   // เน็ตหลุด SDK จะตอบว่า "ว่าง" ห้ามเอาไปทับของที่มี
      if (blank && await saved !== undefined) return;
      fresh = true; const v = map(s); if (!s.metadata.fromCache) local.set(key, v); cb(v);
    }, console.error);
  }

  // ไฟล์ที่อัปจากหลังบ้าน (กรอบ พื้นหลัง สติกเกอร์) อ้างอิงด้วย "asset:<id>"
  const { setAssetFetcher, compressImage } = await import('./assets.js');
  setAssetFetcher(async id => {
    const had = await local.get('asset:' + id); if (had) return URL.createObjectURL(had);   // ไฟล์ไม่เคยถูกแก้ (อัปใหม่ = id ใหม่) ใช้ของในเครื่องได้เลย
    const ref = fs.doc(assets, id), s = await fs.getDoc(ref);
    if (!s.exists()) throw new Error('ไม่พบไฟล์');
    const blob = await getBlob(ref, 'p', s.data().n, s.data().type); local.set('asset:' + id, blob);
    return URL.createObjectURL(blob);
  });

  return {
    isBoothSignedIn: () => !!auth.currentUser && !auth.currentUser.isAnonymous,
    signInBooth: (email, pw) => au.signInWithEmailAndPassword(auth, email, pw),
    async deletePhoto(id) { const ref = fs.doc(photos, id); const sn = await fs.getDoc(ref); if (sn.exists()) await removeItem(id, sn.data()); },
    prune() { pruning = pruning.catch(() => {}).then(doPrune); return pruning; },
    async publish(id, png, gif, thumb) {
      const ref = fs.doc(photos, id);
      const t = thumb ? new Uint8Array(await thumb.arrayBuffer()) : null;
      await fs.setDoc(ref, { createdAt: fs.serverTimestamp(), status: 'uploading', ...(t && t.length < 700 * 1024 ? { thumb: bytes(t) } : {}) });
      const [pngN, gifN] = await Promise.all([putChunks(ref, 'png', png), putChunks(ref, 'gif', gif)]);
      await fs.updateDoc(ref, { pngN, gifN, size: png.size + gif.size + (t?.length || 0), status: 'ready' });
    },
    // เครื่องบูธเข้าแบบไม่ระบุตัวตนอัตโนมัติ (ไม่ต้องล็อกอิน) แล้ว "จับคู่" ตัวเองเป็นเจ้าของรหัสรอบใน boothSecret
    async kioskSignIn() { if (!auth.currentUser) await au.signInAnonymously(auth); return auth.currentUser.uid; },
    setToken: token => fs.setDoc(secretRef, { token, owner: auth.currentUser.uid, at: fs.serverTimestamp() }),
    touch: token => fs.setDoc(secretRef, { token, owner: auth.currentUser.uid, at: fs.serverTimestamp() }),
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
      const q = fs.query(photos, fs.orderBy('createdAt', 'desc'), fs.limit(CONFIG.maxItems + 5));
      const made = new Map();
      return fs.onSnapshot(q, snap => {
        const docs = snap.docs.filter(s => s.data().status === 'ready').slice(0, CONFIG.maxItems);
        const items = docs.map(s => made.get(s.id) || made.set(s.id, item(s.id, s.data())).get(s.id));
        for (const [k, v] of made) if (!docs.some(s => s.id === k)) { if (v.thumbUrl) URL.revokeObjectURL(v.thumbUrl); made.delete(k); }
        cb(items);
      }, console.error);
    },
    async getPhoto(id) {
      const s = await fs.getDoc(fs.doc(photos, id));
      if (!s.exists() || s.data().status !== 'ready') return null;
      const it = item(id, s.data());
      return { ...it, ...(await it.load()) };
    },
    // ----- ดีไซน์ -----
    watchTemplates: cb => live(templates, s => mergeTemplates(s.docs.map(d => ({ ...d.data(), id: d.id }))), cb, 'templates'),
    saveTemplate: ({ id, builtin, ...t }) => fs.setDoc(fs.doc(templates, id), { ...t, updatedAt: fs.serverTimestamp() }),
    deleteTemplate: id => fs.deleteDoc(fs.doc(templates, id)),
    watchStickers: cb => live(fs.query(stickers, fs.orderBy('createdAt')), s => s.docs.map(d => ({ id: d.id, ...d.data() })), cb, 'stickers'),
    async addSticker(file) {
      const { url, path } = await this.uploadAsset(file, 700);
      await fs.addDoc(stickers, { src: url, path, name: file.name, createdAt: fs.serverTimestamp() });
    },
    async deleteSticker(s) {
      await fs.deleteDoc(fs.doc(stickers, s.id));
      if (s.path) { const ref = fs.doc(assets, s.path); await dropChunks(ref); await fs.deleteDoc(ref); }
    },
    async uploadAsset(file, max = 2000) {
      const blob = await compressImage(file, max), id = uid(), ref = fs.doc(assets, id);
      const n = await putChunks(ref, 'p', blob);
      await fs.setDoc(ref, { n, type: blob.type, size: blob.size, createdAt: fs.serverTimestamp() });
      return { url: `asset:${id}`, path: id };
    },
    watchSettings: cb => live(settingsRef, s => s.data() || {}, cb, 'settings'),
    saveSettings: v => fs.setDoc(settingsRef, v, { merge: true }),
    // ----- สถานะและสถิติ (อยู่ใน booth/state จึงไม่ต้องแก้ firestore.rules) -----
    /** ถามเซิร์ฟเวอร์จริงว่าถึงกันไหม (ต่อ Wi-Fi อยู่ไม่ได้แปลว่ามีเน็ต) */
    reachable: () => navigator.onLine ? Promise.race([fs.getDocFromServer(stateRef).then(() => true, () => false), new Promise(r => setTimeout(r, 8000, false))]) : Promise.resolve(false),
    addStats: m => fs.setDoc(stateRef, { stats: statPatch(m, fs.increment(1)) }, { merge: true }),
    resetStats: () => fs.updateDoc(stateRef, { stats: fs.deleteField() }),
    async usage() {
      const [p, a] = await Promise.all([fs.getDocs(photos), fs.getDocs(assets)]);
      const sum = (s, guess) => s.docs.reduce((n, d) => n + (d.data().size || guess(d.data())), 0);
      return { photos: sum(p, d => ((d.pngN || 0) + (d.gifN || 0)) * CHUNK * .75), assets: sum(a, d => (d.n || 1) * CHUNK * .5) };
    },
    // ----- มือถือ -----
    async phoneSignIn() { if (!auth.currentUser) await au.signInAnonymously(auth); return auth.currentUser.uid; },
    watchState(cb) {
      return fs.onSnapshot(stateRef, s => {
        const d = s.data();
        cb(d ? { ...d, updatedAt: d.updatedAt?.toMillis?.() ?? Date.now() } : null);
      }, console.error);
    },
    sendCommand: (token, payload) => fs.setDoc(cmdRef, { ...payload, token, uid: auth.currentUser.uid, at: fs.serverTimestamp() }),
    // ----- ภาพร่างให้มือถือแต่ง: เอกสารชื่อเป็นรหัสลับของรอบนั้น -----
    async uploadDraft(token, blob) {
      const v = uid();
      await fs.setDoc(fs.doc(db, 'drafts', token), { d: bytes(new Uint8Array(await blob.arrayBuffer())), v });
      return { url: `draft:${v}`, path: token };
    },
    deleteDraft: path => path ? fs.deleteDoc(fs.doc(db, 'drafts', path)).catch(() => {}) : Promise.resolve(),
    async draftSrc(token) {
      const s = await fs.getDoc(fs.doc(db, 'drafts', token));
      if (!s.exists()) throw new Error('ไม่พบภาพร่าง');
      return urlOf(s.data().d, 'image/jpeg');
    }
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
  const kv = async k => (await tx('settings', 'readonly', s => s.get(k)));

  return {
    isBoothSignedIn: () => true,
    signInBooth: async () => {},
    async kioskSignIn() { return me; },
    async touch() {},
    async deletePhoto(id) {
      await tx('photos', 'readwrite', s => s.delete(id));
      const u = urls.get(id); if (u) { Object.values(u).forEach(x => URL.revokeObjectURL(x)); urls.delete(id); }
      changed('photos');
    },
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
    reachable: async () => navigator.onLine,
    async addStats(m) {
      const cur = (await kv('stats')) || { id: 'stats' }, add = (o, p) => { for (const [k, v] of Object.entries(p)) if (typeof v === 'object') add(o[k] ??= {}, v); else o[k] = (o[k] || 0) + v; };
      add(cur, statPatch(m, 1)); await tx('settings', 'readwrite', s => s.put(cur)); changed('stats');
    },
    async resetStats() { await tx('settings', 'readwrite', s => s.delete('stats')); changed('stats'); },
    async usage() { return { photos: (await all('photos')).reduce((n, r) => n + r.png.size + r.gif.size, 0), assets: 0 }; },
    phoneSignIn: async () => me,
    watchState(cb) {
      const out = async () => cb({ ...(state || { updatedAt: 0 }), stats: await kv('stats') });
      hub.addEventListener('state', e => { state = e.detail; out(); }); hub.addEventListener('stats', out); out(); send('hello');
    },
    async sendCommand(t, payload) { send('command', { ...payload, token: t, uid: me, at: Date.now() + Math.random() }); },
    uploadDraft: async (t, blob) => ({ url: await dataUrl(blob), path: '' }),
    draftSrc: async (t, key) => key,
    deleteDraft: async () => {}
  };
}
