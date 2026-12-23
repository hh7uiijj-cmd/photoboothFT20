// ชุดสีกรอบ Mission : Mind — สีถูกกำหนดจาก "โลโก้" ที่อยู่ในสติกเกอร์ (ส่งผ่านคำสั่ง sync จากมือถือได้โดยไม่ต้องแก้ rules)
let data;
export const loadThemes = () => (data ??= fetch('assets/themes/themes.json').then(r => { if (!r.ok) throw new Error(r.status); return r.json(); }).catch(() => { data = null; return { default: '', themes: [] }; }));   // เน็ตสะดุดตอนเปิด: ลองใหม่ครั้งหน้า
export const logoSrc = th => `${th.dir}/logo.png`;
export const sizeKey = L => L.width / L.height < .5 ? 'strip' : L.width < L.height ? 'portrait' : 'landscape';
/** หาชุดสีจากสติกเกอร์ (โลโก้ตัวแรกที่เจอ) */
export function themeOf(stickers, d) {
  for (const s of stickers || []) { const th = d.themes.find(t => s.src === logoSrc(t)); if (th) return th; }
  return null;
}
/** เปลี่ยนชุดสี: สลับโลโก้เป็นของสีใหม่ (ตำแหน่ง/ขนาดตั้งต้นของแบบนั้น) */
export function applyTheme(stickers, th, d, preset) {
  const p = th.place[preset] || { x: .5, y: .9, s: .4 };
  const list = stickers.map(s => ({ ...s })), i = list.findIndex(s => d.themes.some(t => s.src === logoSrc(t)));
  const logo = { src: logoSrc(th), x: p.x, y: p.y, s: p.s, r: 0 };
  if (i >= 0) list[i] = logo; else list.unshift(logo);
  return list;
}
