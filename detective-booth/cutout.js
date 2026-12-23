// ตัดคนออกจากฉากหลังในเครื่อง (MediaPipe Selfie Segmentation) ภาพไม่ถูกส่งไปที่ไหน ไม่มีค่าใช้จ่าย
const DIR = new URL('./vendor/selfie/', import.meta.url).href;
const canvas = (w, h) => Object.assign(document.createElement('canvas'), { width: w, height: h });
let seg = null, onMask = null, chain = Promise.resolve(), loading = null, lastTry = 0;

/** โหลดครั้งเดียว ถ้าโหลดไม่ได้ลองใหม่ได้ทุก 30 วินาที (บูธยังถ่ายแบบฉากจริงได้ตามปกติ) */
export function loadCutout() {
  if (loading) return loading;
  if (Date.now() - lastTry < 30000 && lastTry) return Promise.reject(new Error('ตัวตัดฉากยังไม่พร้อม'));
  lastTry = Date.now();
  loading = (async () => {
    if (!window.SelfieSegmentation) await new Promise((ok, no) => {
      const s = document.createElement('script'); s.src = DIR + 'selfie_segmentation.js'; s.crossOrigin = 'anonymous';
      s.onload = ok; s.onerror = () => { s.remove(); no(new Error('โหลดตัวตัดฉากไม่ได้')); }; document.head.append(s);
    });
    const m = new window.SelfieSegmentation({ locateFile: f => DIR + f });
    m.setOptions({ modelSelection: 0, selfieMode: false });
    m.onResults(r => onMask?.(r.segmentationMask));
    await m.initialize(); seg = m;
    await rawMask(canvas(256, 144));   // อุ่นเครื่อง รอบแรกช้า
  })();
  loading.catch(() => { loading = null; seg = null; });
  return loading;
}
export const cutoutReady = () => !!seg;

const MW = 256, MH = 144;
const feed = canvas(512, 288), fg = feed.getContext('2d');   // ป้อนภาพขนาดเดียวเสมอ ทั้งภาพสดและภาพนิ่ง
const small = canvas(MW, MH), sg = small.getContext('2d', { willReadFrequently: true });
/** ความน่าจะเป็นว่าเป็นคน 0..1 ขนาด 256x144 (เข้าคิวทีละภาพ) */
function rawMask(src) {
  const job = chain.then(async () => {
    let out = null;
    onMask = m => { sg.clearRect(0, 0, MW, MH); sg.drawImage(m, 0, 0, MW, MH); const d = sg.getImageData(0, 0, MW, MH).data; out = new Float32Array(MW * MH); for (let i = 0; i < out.length; i++) out[i] = d[i * 4 + 3] / 255; };
    fg.globalCompositeOperation = 'copy'; fg.drawImage(src, 0, 0, 512, 288);
    await seg.send({ image: feed });
    if (!out) throw new Error('ตัดฉากไม่สำเร็จ');
    return out;
  });
  chain = job.catch(() => {});
  return job;
}
const step = (v, a, b) => { v = Math.min(1, Math.max(0, (v - a) / (b - a))); return v * v * (3 - 2 * v); };
function toCanvas(m, w, h, a, b, out = canvas(w, h)) {
  const g = out.getContext('2d'), im = g.createImageData(w, h);
  for (let i = 0; i < m.length; i++) im.data[i * 4 + 3] = step(m[i], a, b) * 255;
  g.putImageData(im, 0, 0); return out;
}

/* ---- ภาพนิ่ง: ปรับขอบตามเส้นผม/ไหล่จริงในภาพ (guided filter) ---- */
function box(src, w, h, r) {
  const t = new Float32Array(w * h), o = new Float32Array(w * h);
  for (let y = 0; y < h; y++) { let s = 0, n = 0; const k = y * w; for (let x = 0; x < Math.min(r, w); x++) { s += src[k + x]; n++; } for (let x = 0; x < w; x++) { if (x + r < w) { s += src[k + x + r]; n++; } if (x - r - 1 >= 0) { s -= src[k + x - r - 1]; n--; } t[k + x] = s / n; } }
  for (let x = 0; x < w; x++) { let s = 0, n = 0; for (let y = 0; y < Math.min(r, h); y++) { s += t[y * w + x]; n++; } for (let y = 0; y < h; y++) { if (y + r < h) { s += t[(y + r) * w + x]; n++; } if (y - r - 1 >= 0) { s -= t[(y - r - 1) * w + x]; n--; } o[y * w + x] = s / n; } }
  return o;
}
function guided(I, P, w, h, r, eps) {
  const mul = (a, b) => { const o = new Float32Array(a.length); for (let i = 0; i < o.length; i++) o[i] = a[i] * b[i]; return o; };
  const mI = box(I, w, h, r), mP = box(P, w, h, r), II = box(mul(I, I), w, h, r), IP = box(mul(I, P), w, h, r), A = new Float32Array(w * h), B = new Float32Array(w * h);
  for (let i = 0; i < A.length; i++) { A[i] = (IP[i] - mI[i] * mP[i]) / (II[i] - mI[i] * mI[i] + eps); B[i] = mP[i] - A[i] * mI[i]; }
  const mA = box(A, w, h, r), mB = box(B, w, h, r), o = new Float32Array(w * h);
  for (let i = 0; i < o.length; i++) o[i] = mA[i] * I[i] + mB[i];
  return o;
}
/** แทบทั้งภาพเป็นคน หรือไม่มีคนเลย = น่าสงสัย ให้ลองซ้ำก่อนเชื่อ */
const odd = m => { let s = 0; for (const v of m) s += v; s /= m.length; return s > .9 || s < .01; };
/** คืน canvas ขนาดเท่าภาพเดิม เหลือเฉพาะคน พื้นหลังโปร่งใส */
export async function cutout(src) {
  await loadCutout();
  let raw = await rawMask(src);
  for (let k = 0; k < 2 && odd(raw); k++) { console.warn('หน้ากากผิดปกติ ตัดใหม่'); await new Promise(r => setTimeout(r, 60)); raw = await rawMask(src); }
  const w = Math.min(640, src.width), h = Math.round(w * src.height / src.width);
  const lo = toCanvas(raw, MW, MH, 0, 1), up = canvas(w, h), ug = up.getContext('2d', { willReadFrequently: true });
  ug.imageSmoothingQuality = 'high'; ug.drawImage(lo, 0, 0, w, h);
  const md = ug.getImageData(0, 0, w, h).data; ug.globalCompositeOperation = 'copy'; ug.drawImage(src, 0, 0, w, h);
  const id = ug.getImageData(0, 0, w, h).data, I = new Float32Array(w * h), P = new Float32Array(w * h);
  for (let i = 0; i < I.length; i++) { I[i] = (id[i * 4] * .3 + id[i * 4 + 1] * .59 + id[i * 4 + 2] * .11) / 255; P[i] = md[i * 4 + 3] / 255; }
  const mask = toCanvas(guided(I, P, w, h, Math.max(2, Math.round(w / 160)), 4e-3), w, h, .43, .85);
  const out = canvas(src.width, src.height), g = out.getContext('2d'); g.imageSmoothingQuality = 'high';
  g.drawImage(mask, 0, 0, out.width, out.height); g.globalCompositeOperation = 'source-in'; g.drawImage(src, 0, 0);
  return out;
}

/* ---- ภาพสดบนจอ: เร็ว + ลดขอบสั่นด้วยค่าเฉลี่ยกับเฟรมก่อน ---- */
export function liveCutter() {
  let prev = null; const mk = canvas(MW, MH); let out = null;
  return async frame => {
    const m = await rawMask(frame);
    if (prev) for (let i = 0; i < m.length; i++) m[i] = prev[i] + (m[i] - prev[i]) * (Math.abs(m[i] - prev[i]) > .5 ? .85 : .55);
    prev = m; toCanvas(m, MW, MH, .35, .75, mk);
    if (!out || out.width !== frame.width || out.height !== frame.height) out = canvas(frame.width, frame.height);
    const g = out.getContext('2d'); g.globalCompositeOperation = 'copy'; g.imageSmoothingQuality = 'high'; g.drawImage(mk, 0, 0, out.width, out.height);
    g.globalCompositeOperation = 'source-in'; g.drawImage(frame, 0, 0); return out;
  };
}
