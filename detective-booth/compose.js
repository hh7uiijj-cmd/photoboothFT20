import { GIFEncoder, quantize, applyPalette } from './vendor/gifenc.esm.js';
import { PRESETS } from './layouts.js';
import { resolveSrc } from './assets.js';
import { loadThemes, themeOf, sizeKey } from './themes.js';
import { drawScene } from './scenes.js';

const cache = new Map();
export function loadImage(src) {
  if (!src) return Promise.resolve(null);
  if (src.startsWith('asset:')) return resolveSrc(src).then(loadImage);
  if (!cache.has(src)) cache.set(src, new Promise((ok, no) => {
    const i = new Image(); if (/^https?:/.test(src)) i.crossOrigin = 'anonymous';
    i.onload = () => ok(i); i.onerror = () => { cache.delete(src); no(new Error('โหลดรูปไม่ได้: ' + src.slice(0, 80))); }; i.src = src;
  }));
  return cache.get(src);
}
export const layoutOf = t => PRESETS[t.preset] || PRESETS.A;
const newCanvas = (w, h) => Object.assign(document.createElement('canvas'), { width: Math.round(w), height: Math.round(h) });

/**
 * วาดรูปคน (PNG พื้นใส) ลงบนเฟรมกล้อง ในกรอบที่จะถูกครอปไปเป็นช่องรูป (สัดส่วน aspect ครอปกลางภาพ)
 * pose = { src, side: 'left'|'right'|'center', h: สัดส่วนความสูงของช่อง }
 */
export async function drawPerson(canvas, pose, aspect, { clear = false } = {}) {
  const img = pose?.src ? await loadImage(pose.src).catch(() => null) : null;
  const g = canvas.getContext('2d'), W = canvas.width, H = canvas.height;
  if (clear) g.clearRect(0, 0, W, H);   // ล้างหลังโหลดเสร็จ ไม่งั้นสองท่าที่โหลดพร้อมกันจะซ้อนกัน
  if (!img) return;
  let cw = W, ch = H; if (W / H > aspect) cw = H * aspect; else ch = W / aspect;
  const cx = (W - cw) / 2, cy = (H - ch) / 2, m = cw * .03;
  let ph = ch * (pose.h || .85), pw = ph * img.naturalWidth / img.naturalHeight;
  if (pw > cw * .95) { pw = cw * .95; ph = pw * img.naturalHeight / img.naturalWidth; }
  const x = pose.side === 'left' ? cx + m : pose.side === 'center' ? cx + (cw - pw) / 2 : cx + cw - pw - m;
  g.drawImage(img, x, cy + ch - ph, pw, ph);
}
/** ฟิลเตอร์ภาพถ่าย (ใช้กับรูปในช่อง ไม่กระทบกรอบและสติกเกอร์) */
export const FILTERS = [{ id: '', name: 'ปกติ', css: 'none' }, { id: 'bright', name: 'หน้าใส', css: 'brightness(1.1) saturate(1.08) contrast(.97)' }, { id: 'vivid', name: 'สดจัด', css: 'saturate(1.38) contrast(1.08)' },
  { id: 'noir', name: 'นัวร์', css: 'grayscale(1) contrast(1.28) brightness(1.04)' }, { id: 'old', name: 'ฟิล์มเก่า', css: 'sepia(.55) contrast(1.06) brightness(1.03) saturate(1.1)' }, { id: 'night', name: 'เย็น', css: 'saturate(.85) hue-rotate(-8deg) contrast(1.1) brightness(1.02)' }];
export const filterCss = id => FILTERS.find(f => f.id === id)?.css || 'none';
/** ขนาดหลังครอปกลางภาพให้ได้สัดส่วนของช่อง */
export function cropSize(w, h, aspect) { return w / h > aspect ? [Math.round(h * aspect), h] : [w, Math.round(w / aspect)]; }
/**
 * รวมภาพหนึ่งช่อง: ฉากเคลื่อนไหว (เฟส p) > คน > อาจารย์ แล้วใส่ฟิลเตอร์
 * shot = { raw: เฟรมกล้อง, cut: คนที่ตัดฉากแล้ว (ถ้ามี), pose, aspect }
 */
export async function flatten(shot, { scene = null, filter = '', p = 0 } = {}) {
  const src = scene && shot.cut ? shot.cut : shot.raw, [w, h] = cropSize(src.width, src.height, shot.aspect), c = newCanvas(w, h), g = c.getContext('2d');
  if (scene && shot.cut) drawScene(g, scene, w, h, p);
  g.drawImage(src, (src.width - w) / 2, (src.height - h) / 2, w, h, 0, 0, w, h);
  if (shot.pose) await drawPerson(c, shot.pose, shot.aspect);
  const css = filterCss(filter); if (css === 'none') return c;
  const o = newCanvas(w, h), og = o.getContext('2d'); og.filter = css; og.drawImage(c, 0, 0); return o;
}
/** จับเฟรมเต็มจากวิดีโอ ย่อให้ด้านยาวไม่เกิน max */
export function grabFrame(video, max = 1600, mirror = false) {
  const s = Math.min(1, max / Math.max(video.videoWidth, video.videoHeight));
  const c = newCanvas(video.videoWidth * s, video.videoHeight * s), g = c.getContext('2d');
  if (mirror) { g.translate(c.width, 0); g.scale(-1, 1); }   // ให้รูปที่ได้ตรงกับภาพบนจอ (แบบกระจก)
  g.drawImage(video, 0, 0, c.width, c.height); g.setTransform(1, 0, 0, 1, 0, 0);
  return c;
}
function cover(g, img, x, y, w, h) {
  const iw = img.width || img.naturalWidth, ih = img.height || img.naturalHeight, s = Math.max(w / iw, h / ih);
  const sw = w / s, sh = h / s;
  g.drawImage(img, (iw - sw) / 2, (ih - sh) / 2, sw, sh, x, y, w, h);
}

/**
 * วาดเทมเพลต: พื้นหลัง > รูปในช่อง > กรอบ PNG > สติกเกอร์
 * photos: canvas ตามลำดับช่อง หรือ null = ช่องว่างตัวอย่าง
 */
export async function render(t, photos, stickers = t.stickers || [], scale = 1, { withStickers = true } = {}) {
  const L = layoutOf(t), W = L.width * scale, H = L.height * scale, c = newCanvas(W, H), g = c.getContext('2d');
  if (t.themed) {   // พื้นตามชุดสีของโลโก้ที่วางอยู่
    const th = themeOf(stickers, await loadThemes());
    if (th) t = { ...t, bgImage: `${th.dir}/${sizeKey(L)}.jpg` };
  }
  const [bgImg, overlay, stImgs, paper] = await Promise.all([
    loadImage(t.bgImage).catch(() => null), loadImage(t.overlay).catch(() => null),
    Promise.all((withStickers ? stickers : []).map(s => loadImage(s.src).catch(() => null))),
    t.photoBorder ? loadImage('assets/textures/photo-paper.jpg').catch(() => null) : null
  ]);
  g.fillStyle = t.bg || '#efe6d2'; g.fillRect(0, 0, W, H);
  if (bgImg) cover(g, bgImg, 0, 0, W, H);
  L.slots.forEach((s, i) => {
    const x = s.x * W, y = s.y * H, w = s.w * W, h = s.h * H, p = photos?.[i];
    if (t.photoBorder) {   // ขอบกระดาษอัดรูปจากภาพถ่ายกระดาษจริง + เงา
      const b = Math.min(w, h) * .045;
      g.save(); g.shadowColor = 'rgba(0,0,0,.45)'; g.shadowBlur = b * 1.6; g.shadowOffsetY = b * .5;
      g.fillStyle = '#f1ede4'; g.fillRect(x - b, y - b, w + b * 2, h + b * 2); g.restore();
      if (paper) cover(g, paper, x - b, y - b, w + b * 2, h + b * 2);
    }
    if (p) cover(g, p, x, y, w, h);
    else {
      g.fillStyle = 'rgba(60,48,38,.55)'; g.fillRect(x, y, w, h);
      g.fillStyle = 'rgba(245,236,220,.9)'; g.font = `${Math.min(w, h) * .35}px "Playfair Display",Georgia,serif`;
      g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(i + 1, x + w / 2, y + h / 2);
    }
  });
  if (overlay) {
    if (t.punch === false) g.drawImage(overlay, 0, 0, W, H);
    else {   // เจาะช่องรูปให้อัตโนมัติ: ไม่ว่าไฟล์กรอบจะโปร่งใสหรือไม่ รูปถ่ายก็ไม่ถูกบัง
      const o = newCanvas(W, H), og = o.getContext('2d'); og.drawImage(overlay, 0, 0, W, H);
      L.slots.forEach(s => { const b = t.photoBorder ? Math.min(s.w * W, s.h * H) * .045 : 0; og.clearRect(s.x * W - b, s.y * H - b, s.w * W + b * 2, s.h * H + b * 2); });
      g.drawImage(o, 0, 0);
    }
  }
  stickers.forEach((s, i) => {
    const img = stImgs[i]; if (!img) return;
    const w = s.s * W, h = w * img.naturalHeight / img.naturalWidth;
    g.save(); g.translate(s.x * W, s.y * H); g.rotate((s.r || 0) * Math.PI / 180);
    g.drawImage(img, -w / 2, -h / 2, w, h); g.restore();
  });
  return c;
}

export const toBlob = c => new Promise((ok, no) => c.toBlob(b => b ? ok(b) : no(new Error('สร้างไฟล์ภาพไม่สำเร็จ')), 'image/png'));

/**
 * GIF: ทุกช่องเล่นเฟรมต่อเนื่องของท่านั้นแบบเดินหน้า-ถอยหลัง
 * ถ้ามีฉากเคลื่อนไหว คนเล่นไป-กลับ 2 รอบ ส่วนฉากเดินหน้าครบ 1 รอบพอดี (ฝนไม่ไหลย้อนขึ้นฟ้า)
 */
export async function makeGIF(t, bursts, stickers, look = {}) {
  const L = layoutOf(t), scale = 540 / Math.max(L.width, L.height);
  const n = Math.min(...bursts.map(b => b.length));
  let order = n > 2 ? [...Array(n).keys(), ...[...Array(n - 2).keys()].map(i => n - 2 - i)] : [...Array(n).keys()];
  if (look.scene) while (order.length < 12) order = [...order, ...order];
  const gif = GIFEncoder();
  for (const [f, k] of order.entries()) {
    const photos = []; for (const b of bursts) photos.push(await flatten(b[k], { ...look, p: f / order.length }));
    const c = await render(t, photos, stickers, scale);
    const { data, width, height } = c.getContext('2d').getImageData(0, 0, c.width, c.height);
    const palette = quantize(data, 256);
    gif.writeFrame(applyPalette(data, palette), width, height, { palette, delay: 140, repeat: 0 });
    await new Promise(r => setTimeout(r));
  }
  gif.finish();
  return new Blob([gif.bytes()], { type: 'image/gif' });
}

/** ไฟล์แม่แบบตำแหน่งช่อง สำหรับนำไปออกแบบกรอบใน Canva */
export function guidePNG(t) {
  // ช่องถ่ายรูปโปร่งใส (เจาะรู) พื้นที่เหลือเป็นสีเทาให้ออกแบบกรอบทับ
  const L = layoutOf(t), c = newCanvas(L.width, L.height), g = c.getContext('2d');
  g.fillStyle = '#d9d9d9'; g.fillRect(0, 0, L.width, L.height);
  L.slots.forEach(s => g.clearRect(Math.round(s.x * L.width), Math.round(s.y * L.height), Math.round(s.w * L.width), Math.round(s.h * L.height)));
  return toBlob(c);
}
