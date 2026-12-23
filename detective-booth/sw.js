// เก็บไฟล์เว็บไว้ในเครื่องบูธ ให้เปิด/รีเฟรชได้แม้เน็ตหลุด (ลงทะเบียนเฉพาะหน้าบูธ มือถือลูกค้าไม่ต้องโหลดชุดนี้)
// - โค้ดหน้าเว็บ: ใช้ของใหม่จากเน็ตก่อนเสมอ เน็ตช้าเกิน 5 วินาทีหรือหลุดจึงใช้ของในเครื่อง
// - รูป ฟอนต์: ใช้ของในเครื่องทันที แล้วแอบอัปเดตเบื้องหลัง
// - Firebase SDK และตัวตัดฉาก: รุ่นคงที่ ใช้ของในเครื่องเลย
const CACHE = 'booth-1', ROOT = new URL('./', self.location).href;
const SDK = '13.4.0';   // ต้องตรงกับ V ใน backend.js
const CORE = ['./', 'style.css', ...['app', 'backend', 'config', 'layouts', 'themes', 'compose', 'editor', 'assets', 'outbox', 'localdb', 'scenes', 'cutout', 'sound'].map(n => n + '.js'),
  'vendor/qrcode.js', 'vendor/gifenc.esm.js', 'assets/stickers.json', 'assets/themes/themes.json',
  ...['.js', '.binarypb', '.tflite', '_solution_simd_wasm_bin.js', '_solution_simd_wasm_bin.wasm'].map(n => 'vendor/selfie/selfie_segmentation' + n)];
const abs = u => new URL(u, ROOT).href;
const put = async (u, r) => { if (r.ok) await (await caches.open(CACHE)).put(u, r); return r.ok; };
const grab = async u => { if (await caches.match(u)) return true; return put(u, await fetch(u, { cache: 'no-cache' })); };

self.addEventListener('install', e => e.waitUntil((async () => {
  const c = await caches.open(CACHE);
  await c.addAll([...CORE.map(u => new Request(abs(u), { cache: 'no-cache' })), ...['app', 'auth', 'firestore'].map(m => `https://www.gstatic.com/firebasejs/${SDK}/firebase-${m}.js`)]);
  await self.skipWaiting();
})()));
self.addEventListener('activate', e => e.waitUntil((async () => {
  for (const k of await caches.keys()) if (k !== CACHE) await caches.delete(k);
  await self.clients.claim();
})()));
// หน้าบูธสั่งให้เก็บรูปทั้งหมด (สติกเกอร์ ชุดสี ฟอนต์) แล้วตอบกลับว่าครบไหม
self.addEventListener('message', e => {
  if (e.data?.type !== 'warm') return;
  e.waitUntil((async () => {
    let ok = true;
    try {
      const json = async u => (await (await caches.match(abs(u))).json());
      const st = (await json('assets/stickers.json')).map(s => s.src), th = (await json('assets/themes/themes.json')).themes.flatMap(t => ['logo.png', 'strip.jpg', 'portrait.jpg', 'landscape.jpg', 'swatch.jpg'].map(f => `${t.dir}/${f}`));
      const css = await (await caches.match(abs('style.css'))).text(), inCss = [...css.matchAll(/url\((assets\/[^)"']+)\)/g)].map(m => m[1]);
      for (const u of new Set([...st, ...th, ...inCss, ...(e.data.extra || [])])) if (!await grab(abs(u)).catch(() => false)) ok = false;
    } catch { ok = false; }
    e.source?.postMessage({ type: 'warm', ok });
  })());
});
async function networkFirst(req, key) {
  const c = await caches.open(CACHE); let timer;
  const net = fetch(req.mode === 'navigate' ? req : new Request(req, { cache: 'no-cache' })).then(async r => { if (r.ok) await c.put(key, r.clone()); return r; });
  net.catch(() => {});
  try {
    const r = await Promise.race([net, new Promise((_, no) => { timer = setTimeout(no, 5000, new Error('slow')); })]);
    if (r.status < 500) return r; throw new Error(r.status);
  } catch { return await c.match(key) || net; } finally { clearTimeout(timer); }
}
self.addEventListener('fetch', e => {
  const req = e.request, u = req.url.split(/[?#]/)[0]; if (req.method !== 'GET') return;
  if (u.startsWith('https://www.gstatic.com/firebasejs/') || u.startsWith(ROOT + 'vendor/')) return e.respondWith(caches.match(u).then(r => r || fetch(req)));
  if (!u.startsWith(ROOT)) return;
  if (u.startsWith(ROOT + 'assets/')) return e.respondWith((async () => {
    const hit = await caches.match(u), net = fetch(u, { cache: 'no-cache' }).then(async r => { await put(u, r.clone()); return r; });
    if (hit) { e.waitUntil(net.catch(() => {})); return hit; } return net;
  })());
  e.respondWith(networkFirst(req, req.mode === 'navigate' ? ROOT : u));
});
