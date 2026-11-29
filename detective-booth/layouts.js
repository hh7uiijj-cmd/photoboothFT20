// เลย์เอาต์มาตรฐาน (หน่วยพิกเซลของไฟล์จริง) แปลงเป็นสัดส่วนอัตโนมัติ
const S26 = [600, 1800], P46 = [1200, 1800], L46 = [1800, 1200];
const raw = {
  A: { label: '2x6 · 3 ท่า', size: S26, slots: [[36, 36, 528, 396], [36, 456, 528, 396], [36, 876, 528, 396]] },
  B: { label: '2x6 · 4 ท่า', size: S26, slots: [[36, 36, 528, 360], [36, 420, 528, 360], [36, 804, 528, 360], [36, 1188, 528, 360]] },
  C: { label: '4x6 · 4 ท่า', size: P46, slots: [[50, 50, 535, 680], [615, 50, 535, 680], [50, 760, 535, 680], [615, 760, 535, 680]] },
  D: { label: '4x6 · 1 ท่า', size: P46, slots: [[50, 50, 1100, 1420]] },
  E: { label: '4x6 · 2 ท่า', size: P46, slots: [[50, 50, 1100, 690], [50, 770, 1100, 690]] },
  F: { label: '6x4 · 1 ท่า', size: L46, slots: [[50, 50, 1700, 950]] },
  G: { label: '6x4 · 2 ท่า', size: L46, slots: [[50, 240, 830, 623], [920, 240, 830, 623]] },
  H: { label: '6x4 · 4 ท่า', size: L46, slots: [[50, 50, 830, 560], [50, 650, 547, 500], [627, 650, 546, 500], [1203, 650, 547, 500]] },
  I: { label: '6x4 · 3 ท่า', size: L46, slots: [[50, 50, 830, 530], [50, 620, 830, 530], [920, 620, 830, 530]] },
  J: { label: '6x4 · 3 ท่า', size: L46, slots: [[50, 50, 830, 530], [920, 50, 830, 530], [50, 620, 830, 530]] },
  K: { label: '6x4 · 2 ท่า', size: L46, slots: [[50, 50, 830, 530], [50, 620, 830, 530]] }
};
export const PRESETS = Object.fromEntries(Object.entries(raw).map(([k, p]) => {
  const [W, H] = p.size;
  return [k, { key: k, label: p.label, width: W, height: H, slots: p.slots.map(([x, y, w, h]) => ({ x: x / W, y: y / H, w: w / W, h: h / H })) }];
}));

const st = n => `assets/stickers/${n}.png`, tx = n => `assets/textures/${n}.jpg`;
// x,y = จุดกึ่งกลาง (สัดส่วนของกว้าง/สูง), s = ความกว้าง (สัดส่วนของความกว้างไฟล์), r = องศา
// photoBorder = ขอบกระดาษอัดรูปพร้อมเงา
export const DEFAULT_TEMPLATES = [
  // แบบหลัก Mission : Mind (โลโก้อยู่ในที่ว่าง พื้นแดงไล่เฉด) — แบบเดิมด้านล่างถูกซ่อนไว้ เปิดคืนได้ในหลังบ้าน
  { id: 'mm-a', name: 'Mission Mind · 3 ท่า แถบยาว', preset: 'A', themed: true, bg: '#561719', bgImage: 'assets/themes/mm3/strip.jpg', photoBorder: false, order: 1,
    stickers: [{ src: 'assets/themes/mm3/logo.png', x: 0.5, y: 0.8533, s: 0.9, r: 0 }] },
  { id: 'mm-b', name: 'Mission Mind · 4 ท่า แถบยาว', preset: 'B', themed: true, bg: '#561719', bgImage: 'assets/themes/mm3/strip.jpg', photoBorder: false, order: 2,
    stickers: [{ src: 'assets/themes/mm3/logo.png', x: 0.5, y: 0.93, s: 0.6857, r: 0 }] },
  { id: 'mm-c', name: 'Mission Mind · 4 ท่า ตั้ง', preset: 'C', themed: true, bg: '#561719', bgImage: 'assets/themes/mm3/portrait.jpg', photoBorder: false, order: 3,
    stickers: [{ src: 'assets/themes/mm3/logo.png', x: 0.5, y: 0.9, s: 0.4633, r: 0 }] },
  { id: 'mm-d', name: 'Mission Mind · 1 ท่า ตั้ง', preset: 'D', themed: true, bg: '#561719', bgImage: 'assets/themes/mm3/portrait.jpg', photoBorder: false, order: 4,
    stickers: [{ src: 'assets/themes/mm3/logo.png', x: 0.5, y: 0.9083, s: 0.417, r: 0 }] },
  { id: 'mm-e', name: 'Mission Mind · 2 ท่า ตั้ง', preset: 'E', themed: true, bg: '#561719', bgImage: 'assets/themes/mm3/portrait.jpg', photoBorder: false, order: 5,
    stickers: [{ src: 'assets/themes/mm3/logo.png', x: 0.5, y: 0.9056, s: 0.4325, r: 0 }] },
  { id: 'mm-f', name: 'Mission Mind · 1 ท่า นอน', preset: 'F', themed: true, bg: '#561719', bgImage: 'assets/themes/mm3/landscape.jpg', photoBorder: false, order: 6,
    stickers: [{ src: 'assets/themes/mm3/logo.png', x: 0.5, y: 0.9167, s: 0.1442, r: 0 }] },
  { id: 'mm-g', name: 'Mission Mind · 2 ท่า นอน', preset: 'G', themed: true, bg: '#561719', bgImage: 'assets/themes/mm3/landscape.jpg', photoBorder: false, order: 7,
    stickers: [{ src: 'assets/themes/mm3/logo.png', x: 0.5, y: 0.8596, s: 0.2852, r: 0 }] },
  { id: 'mm-h', name: 'Mission Mind · 4 ท่า นอน', preset: 'H', themed: true, bg: '#561719', bgImage: 'assets/themes/mm3/landscape.jpg', photoBorder: false, order: 8,
    stickers: [{ src: 'assets/themes/mm3/logo.png', x: 0.7444, y: 0.2708, s: 0.4778, r: 0 }] },
  { id: 'mm-i', name: 'Mission Mind · 3 ท่า นอน', preset: 'I', themed: true, bg: '#561719', bgImage: 'assets/themes/mm3/landscape.jpg', photoBorder: false, order: 9,
    stickers: [{ src: 'assets/themes/mm3/logo.png', x: 0.7444, y: 0.2583, s: 0.4778, r: 0 }] },
  { id: 'mm-j', name: 'Mission Mind · 3 ท่า นอน (สลับ)', preset: 'J', themed: true, bg: '#561719', bgImage: 'assets/themes/mm3/landscape.jpg', photoBorder: false, order: 10,
    stickers: [{ src: 'assets/themes/mm3/logo.png', x: 0.7444, y: 0.7417, s: 0.4778, r: 0 }] },
  { id: 'mm-k', name: 'Mission Mind · 2 ท่า นอน (ซ้าย)', preset: 'K', themed: true, bg: '#561719', bgImage: 'assets/themes/mm3/landscape.jpg', photoBorder: false, order: 11,
    stickers: [{ src: 'assets/themes/mm3/logo.png', x: 0.7444, y: 0.5, s: 0.4778, r: 0 }] },
  { id: 'case-strip', name: 'แฟ้มลับ 3 ท่า', preset: 'A', bg: '#c9a46a', bgImage: tx('manila'), photoBorder: true, hidden: true, order: 20,
    stickers: [{ src: st('tape-08'), x: .2, y: .03, s: .38, r: -24 }, { src: st('tape-09'), x: .82, y: .27, s: .34, r: 30 }, { src: st('tape-10'), x: .18, y: .5, s: .34, r: -28 },
      { src: st('stamp-top-secret'), x: .5, y: .79, s: .88, r: -6 }, { src: st('label-case-file'), x: .5, y: .91, s: .78, r: 2 }] },
  { id: 'night-strip', name: 'สายสืบยามค่ำ', preset: 'B', bg: '#2a1d16', bgImage: tx('wood-dark'), photoBorder: true, hidden: true, order: 21,
    stickers: [{ src: st('tape-15'), x: .5, y: .015, s: .5, r: 2 }, { src: st('stamp-classified'), x: .5, y: .9, s: .86, r: -5 }, { src: st('police-line-yellow'), x: .5, y: .955, s: 1.1, r: -4 }] },
  { id: 'evidence-grid', name: 'บอร์ดหลักฐาน', preset: 'C', bg: '#a0703f', bgImage: tx('cork'), photoBorder: true, hidden: true, order: 22,
    stickers: [{ src: st('tape-11'), x: .27, y: .03, s: .2, r: -6 }, { src: st('tape-12'), x: .74, y: .03, s: .2, r: 5 }, { src: st('tape-13'), x: .27, y: .42, s: .18, r: 4 }, { src: st('tape-14'), x: .74, y: .42, s: .18, r: -5 },
      { src: st('tag-evidence'), x: .26, y: .9, s: .34, r: -4 }, { src: st('stamp-evidence'), x: .7, y: .9, s: .44, r: 6 }] },
  { id: 'suspect', name: 'ผู้ต้องสงสัย', preset: 'D', bg: '#e8e2d4', bgImage: tx('white-paper'), photoBorder: false, hidden: true, order: 23,
    stickers: [{ src: st('stamp-wanted'), x: .3, y: .91, s: .44, r: -3 }, { src: st('tag-suspect'), x: .74, y: .9, s: .36, r: 5 }, { src: st('stamp-suspect'), x: .78, y: .1, s: .3, r: 12 }] },
  { id: 'two-clues', name: 'หลักฐานคู่', preset: 'G', bg: '#c9a46a', bgImage: tx('manila'), photoBorder: true, hidden: true, order: 24,
    stickers: [{ src: st('tape-05'), x: .25, y: .2, s: .16, r: -4 }, { src: st('tape-06'), x: .74, y: .2, s: .16, r: 5 },
      { src: st('stamp-th-secret'), x: .3, y: .86, s: .22, r: -7 }, { src: st('label-th-secret'), x: .7, y: .87, s: .24, r: 3 }, { src: st('stamp-confidential'), x: .74, y: .09, s: .22, r: 6 }] },
  { id: 'case-wide', name: 'คดีแนวนอน', preset: 'I', bg: '#a0703f', bgImage: tx('cork'), photoBorder: true, hidden: true, order: 25,
    stickers: [{ src: st('tape-16'), x: .25, y: .05, s: .14, r: -5 }, { src: st('tape-17'), x: .25, y: .52, s: .14, r: 4 }, { src: st('tape-18'), x: .73, y: .52, s: .14, r: -3 },
      { src: st('stamp-th-closed'), x: .72, y: .2, s: .26, r: -9 }, { src: st('tag-suspect'), x: .84, y: .36, s: .16, r: 8 }, { src: st('handprint'), x: .58, y: .32, s: .1, r: 20 }] }
];
