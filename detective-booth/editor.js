import { layoutOf } from './compose.js';
import { setImg } from './assets.js';

/**
 * ตัวแต่งสติกเกอร์ (ใช้ทั้งจอบูธ มือถือ และหลังบ้าน)
 * - แตะเพื่อเลือก · ลากเพื่อย้าย · ลากจุดมุมเพื่อย่อ/หมุน · กด × เพื่อลบ
 * - สองนิ้ว: จีบย่อขยายและหมุน · เมาส์: ล้อเลื่อน = ย่อขยาย, Shift+ล้อ = หมุน
 * - คีย์บอร์ด: ลูกศรย้าย, Delete ลบ
 */
export function createEditor(root, template, stickers, onChange = () => {}) {
  const L = layoutOf(template);
  root.classList.add('editor'); root.replaceChildren();
  const stage = document.createElement('div'); stage.className = 'ed-stage'; stage.tabIndex = 0;
  stage.setAttribute('aria-label', 'พื้นที่แต่งสติกเกอร์');
  stage.style.setProperty('--ar', L.width / L.height);
  const base = new Image(); base.className = 'ed-base'; base.alt = '';
  stage.append(base); root.append(stage);
  let items = stickers.map(s => ({ ...s })), sel = -1;
  const pts = new Map();          // pointer ที่กดอยู่
  let g = null;                   // ท่าทางปัจจุบัน

  const hist = [];   // ประวัติไว้กดย้อนกลับ
  let last = JSON.stringify(items);
  const changed = () => {
    const now = JSON.stringify(items);
    if (now !== last) { hist.push(last); if (hist.length > 50) hist.shift(); last = now; }
    onChange(items.map(s => ({ ...s })));
  };
  const node = i => stage.querySelector(`.stk[data-i="${i}"]`);
  function place(i) {
    const s = items[i], d = node(i); if (!d) return;
    d.style.left = s.x * 100 + '%'; d.style.top = s.y * 100 + '%'; d.style.width = s.s * 100 + '%';
    d.style.transform = `translate(-50%,-50%) rotate(${s.r || 0}deg)`;
  }
  function draw() {
    stage.querySelectorAll('.stk').forEach(n => n.remove());
    items.forEach((s, i) => {
      const d = document.createElement('div');
      d.className = 'stk' + (i === sel ? ' sel' : ''); d.dataset.i = i;
      const img = new Image(); setImg(img, s.src); img.draggable = false; img.alt = '';
      img.onerror = () => d.classList.add('broken');
      d.append(img);
      if (i === sel) {
        const del = document.createElement('button'); del.type = 'button'; del.className = 'h-del'; del.textContent = '×'; del.ariaLabel = 'ลบสติกเกอร์';
        del.onclick = e => { e.stopPropagation(); remove(i); };
        const rot = document.createElement('div'); rot.className = 'h-rot'; rot.title = 'ลากเพื่อย่อขยายและหมุน';
        d.append(del, rot);
      }
      stage.append(d); place(i);
    });
    stage.classList.toggle('has-sel', sel !== -1);
  }
  function select(i) { if (sel !== i) { sel = i; draw(); } }
  function remove(i) { items.splice(i, 1); sel = -1; draw(); changed(); }
  const rect = () => stage.getBoundingClientRect();
  const center = i => { const r = rect(), s = items[i]; return [r.left + s.x * r.width, r.top + s.y * r.height]; };

  function beginPinch() {
    const [a, b] = [...pts.values()];
    g = { type: 'pinch', d0: Math.hypot(b.x - a.x, b.y - a.y), a0: Math.atan2(b.y - a.y, b.x - a.x), s0: items[sel].s, r0: items[sel].r || 0 };
  }
  stage.addEventListener('pointerdown', e => {
    if (e.target.closest('.h-del')) return;
    try { stage.setPointerCapture(e.pointerId); } catch {}
    pts.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (pts.size === 2 && sel !== -1) return beginPinch();
    if (pts.size > 1) return;
    const hit = e.target.closest('.stk');
    if (!hit) { select(-1); g = null; return; }
    const i = +hit.dataset.i; select(i); e.preventDefault();
    if (e.target.closest('.h-rot')) {
      const [cx, cy] = center(i);
      g = { type: 'rot', cx, cy, d0: Math.max(Math.hypot(e.clientX - cx, e.clientY - cy), 1), a0: Math.atan2(e.clientY - cy, e.clientX - cx), s0: items[i].s, r0: items[i].r || 0 };
    } else g = { type: 'move', sx: e.clientX, sy: e.clientY, ox: items[i].x, oy: items[i].y, r: rect() };
  });
  stage.addEventListener('pointermove', e => {
    if (!pts.has(e.pointerId)) return;
    pts.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (!g || sel === -1) return;
    const s = items[sel];
    if (g.type === 'move') {
      s.x = clamp(g.ox + (e.clientX - g.sx) / g.r.width, 0, 1); s.y = clamp(g.oy + (e.clientY - g.sy) / g.r.height, 0, 1);
    } else if (g.type === 'rot') {
      s.s = clamp(g.s0 * Math.hypot(e.clientX - g.cx, e.clientY - g.cy) / g.d0, .03, 1.2);
      s.r = Math.round(g.r0 + (Math.atan2(e.clientY - g.cy, e.clientX - g.cx) - g.a0) * 180 / Math.PI);
    } else if (g.type === 'pinch' && pts.size >= 2) {
      const [a, b] = [...pts.values()];
      s.s = clamp(g.s0 * Math.hypot(b.x - a.x, b.y - a.y) / Math.max(g.d0, 1), .03, 1.2);
      s.r = Math.round(g.r0 + (Math.atan2(b.y - a.y, b.x - a.x) - g.a0) * 180 / Math.PI);
    }
    place(sel);
  });
  const up = e => {
    if (!pts.delete(e.pointerId)) return;
    if (g?.type === 'pinch' && pts.size === 1) { g = null; return; } // ยกนิ้วเดียว ไม่ให้สติกเกอร์กระโดด
    if (pts.size === 0) { if (g) changed(); g = null; }
  };
  stage.addEventListener('pointerup', up); stage.addEventListener('pointercancel', up);
  stage.addEventListener('wheel', e => {
    if (sel === -1) return; e.preventDefault();
    const s = items[sel];
    if (e.shiftKey) s.r = Math.round((s.r || 0) + Math.sign(e.deltaY) * 5);
    else s.s = clamp(s.s * (e.deltaY < 0 ? 1.06 : 1 / 1.06), .03, 1.2);
    place(sel); clearTimeout(stage._w); stage._w = setTimeout(changed, 250);
  }, { passive: false });
  stage.addEventListener('keydown', e => {
    if (sel === -1) return;
    const s = items[sel], step = e.shiftKey ? .05 : .01, k = { ArrowLeft: [-step, 0], ArrowRight: [step, 0], ArrowUp: [0, -step], ArrowDown: [0, step] }[e.key];
    if (k) { e.preventDefault(); s.x = clamp(s.x + k[0], 0, 1); s.y = clamp(s.y + k[1], 0, 1); place(sel); changed(); }
    else if (e.key === 'Delete' || e.key === 'Backspace') { e.preventDefault(); remove(sel); }
  });
  draw();

  return {
    setBase(url) { base.src = url; },
    add(src) {
      const n = items.length;
      items.push({ src, x: .5 + (n % 3 - 1) * .06, y: .5 + (n % 2) * .05, s: L.width > L.height ? .2 : L.width < L.height / 2 ? .6 : .32, r: Math.round(Math.random() * 10 - 5) });
      sel = items.length - 1; draw(); changed();
    },
    undo() { if (!hist.length) return false; items = JSON.parse(hist.pop()); last = JSON.stringify(items); sel = -1; draw(); onChange(items.map(s => ({ ...s }))); return true; },
    /** เพิ่มหลายชิ้นพร้อมกัน (สูตรสำเร็จ) */
    addMany(list) { if (!list?.length) return; items.push(...list.map(s => ({ ...s }))); sel = -1; draw(); changed(); },
    /** ลบชิ้นที่เลือกอยู่ ถ้าไม่มีที่เลือกให้ลบชิ้นล่าสุด */
    removeSelected() { if (!items.length) return false; remove(sel >= 0 ? sel : items.length - 1); return true; },
    clear() { if (!items.length) return; items = []; sel = -1; draw(); changed(); },
    get canUndo() { return hist.length > 0; },
    get stickers() { return items.map(s => ({ ...s })); },
    set stickers(v) { items = v.map(s => ({ ...s })); last = JSON.stringify(items); sel = Math.min(sel, items.length - 1); if (g) g = null; draw(); }
  };
}
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
