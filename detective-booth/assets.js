// อ้างอิงไฟล์ที่เก็บใน Firestore ด้วยรูปแบบ "asset:<id>" แล้วแปลงเป็น URL เมื่อต้องใช้ (มีแคช)
const cache = new Map();
let fetcher = null;
export const setAssetFetcher = f => { fetcher = f; };
export function resolveSrc(u) {
  if (!u || !u.startsWith('asset:')) return Promise.resolve(u);
  if (!fetcher) return Promise.reject(new Error('ยังไม่ได้เชื่อมที่เก็บไฟล์'));
  if (!cache.has(u)) cache.set(u, fetcher(u.slice(6)).catch(e => { cache.delete(u); throw e; }));
  return cache.get(u);
}
/** ใส่ src ให้ <img> รองรับทั้ง URL ปกติและ asset: */
export function setImg(img, u) {
  if (u?.startsWith('asset:')) resolveSrc(u).then(s => { img.src = s; }).catch(() => img.dispatchEvent(new Event('error')));
  else img.src = u;
}

/** ย่อและบีบอัดรูปก่อนเก็บ: มีความโปร่งใส = WebP, ไม่มี = JPEG */
export async function compressImage(file, max = 2000) {
  const bmp = await createImageBitmap(file);
  const s = Math.min(1, max / Math.max(bmp.width, bmp.height));
  const c = Object.assign(document.createElement('canvas'), { width: Math.round(bmp.width * s), height: Math.round(bmp.height * s) });
  const g = c.getContext('2d'); g.drawImage(bmp, 0, 0, c.width, c.height); bmp.close?.();
  const alpha = file.type !== 'image/jpeg' && hasAlpha(g, c.width, c.height);
  const type = alpha ? 'image/webp' : 'image/jpeg';
  const toBlob = q => new Promise(ok => c.toBlob(ok, type, q));
  let blob = await toBlob(.9);
  for (const q of [.8, .7, .6]) { if (blob.size < 900 * 1024) break; blob = await toBlob(q); }
  return blob;
}
function hasAlpha(g, w, h) {
  const d = g.getImageData(0, 0, w, h).data;
  for (let i = 3; i < d.length; i += 4 * 7) if (d[i] < 250) return true;
  return false;
}
