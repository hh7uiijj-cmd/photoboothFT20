// ฉากหลังเคลื่อนไหว วาดด้วยโค้ดทั้งหมด (ไม่มีไฟล์วิดีโอ)
// draw(g, w, h, p): p = เฟส 0..1 ทุกการเคลื่อนไหวต้องกลับมาที่เดิมเมื่อ p ครบ 1 เพื่อให้ GIF วนไม่สะดุด
const TAU = Math.PI * 2;
const rnd = seed => () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; };
const fract = v => v - Math.floor(v);
const lin = (g, x0, y0, x1, y1, ...st) => { const k = g.createLinearGradient(x0, y0, x1, y1); st.forEach(([o, c]) => k.addColorStop(o, c)); return k; };
const rad = (g, x, y, r, ...st) => { const k = g.createRadialGradient(x, y, 0, x, y, r); st.forEach(([o, c]) => k.addColorStop(o, c)); return k; };

/** ส่วนที่ไม่ขยับ วาดครั้งเดียวต่อขนาด (เก็บไว้ไม่กี่ขนาด) */
const still = new Map();
function base(id, g, w, h, paint) {
  const key = `${id}|${w}|${h}`;
  let c = still.get(key);
  if (!c) {
    c = Object.assign(document.createElement('canvas'), { width: w, height: h }); paint(c.getContext('2d'));
    still.set(key, c); if (still.size > 24) still.delete(still.keys().next().value);
  }
  g.drawImage(c, 0, 0);
}
function bricks(g, w, h, u, seed, hue, l0) {
  const r = rnd(seed), bw = u * .13, bh = u * .052;
  g.fillStyle = `hsl(${hue} 22% ${l0 * .55}%)`; g.fillRect(0, 0, w, h);
  for (let y = 0, row = 0; y < h; y += bh, row++) for (let x = -(row % 2) * bw / 2; x < w; x += bw) {
    g.fillStyle = `hsl(${hue + r() * 8} ${24 + r() * 10}% ${l0 + r() * 5}%)`; g.fillRect(x + u * .003, y + u * .003, bw - u * .006, bh - u * .006);
  }
}

function alley(g, w, h, p) {
  const u = Math.min(w, h), ground = h * .84;
  base('alley', g, w, h, b => {
    b.fillStyle = lin(b, 0, 0, 0, h, [0, '#0b1424'], [.55, '#23395a'], [.84, '#4a5f78'], [1, '#1a2433']); b.fillRect(0, 0, w, h);
    b.fillStyle = rad(b, w * .5, h * .3, u * .62, [0, 'rgba(214,226,240,.34)'], [1, 'rgba(214,226,240,0)']); b.fillRect(0, 0, w, h);
    b.fillStyle = '#dfe7ee'; b.beginPath(); b.arc(w * .5, h * .2, u * .075, 0, TAU); b.fill();
    const r = rnd(7);
    for (const [n, c, lo, hi] of [[11, '#1c2d47', .34, .56], [8, '#101b2e', .2, .5]]) for (let i = 0; i < n; i++) {
      const x = i * w / n, bw = w / n + 1, mid = 1 - Math.abs((i + .5) / n - .5) * 2, top = h * (lo + (hi - lo) * mid + r() * .06);
      b.fillStyle = c; b.fillRect(x, top, bw, ground - top);
      const cols = 4, cw = bw / (cols + 1), ch = cw * 1.35;
      for (let yy = top + ch; yy < ground - ch; yy += ch * 1.7) for (let k = 0; k < cols; k++) if (r() > .62) {
        b.fillStyle = r() > .35 ? 'rgba(255,203,112,.82)' : 'rgba(160,196,230,.45)'; b.fillRect(x + cw * (.5 + k * 1.05), yy, cw * .6, ch * .8);
      }
    }
    b.fillStyle = lin(b, 0, ground, 0, h, [0, '#27384d'], [1, '#0a1018']); b.fillRect(0, ground, w, h - ground);
  });
  for (const x of [w * .5 - u * .56, w * .5 + u * .56]) {   // โคมไฟถนน + เงาสะท้อนพื้นเปียก
    const top = h * .3, glow = .82 + .1 * Math.sin(TAU * p * 2 + x) + .06 * Math.sin(TAU * p * 5);
    g.fillStyle = '#070b12'; g.fillRect(x - u * .007, top, u * .014, ground - top + u * .02); g.fillRect(x - u * .035, top - u * .012, u * .07, u * .018);
    g.fillStyle = rad(g, x, top + u * .035, u * .36, [0, `rgba(255,214,140,${.8 * glow})`], [.16, `rgba(255,190,100,${.36 * glow})`], [1, 'rgba(255,170,80,0)']); g.fillRect(x - u * .4, top - u * .36, u * .8, u * .8);
    g.fillStyle = `rgba(255,240,205,${glow})`; g.beginPath(); g.ellipse(x, top + u * .03, u * .022, u * .03, 0, 0, TAU); g.fill();
    g.fillStyle = lin(g, 0, ground, 0, h, [0, `rgba(255,196,110,${.42 * glow})`], [1, 'rgba(255,196,110,0)']); g.fillRect(x - u * .03, ground, u * .06, h - ground);
  }
  const f = rnd(3); g.save();   // หมอกลอย
  for (let i = 0; i < 6; i++) {
    const x = f() * w + Math.sin(TAU * p + i) * u * .07, y = ground - f() * u * .12, r = u * (.25 + f() * .2);
    g.fillStyle = rad(g, x, y, r, [0, 'rgba(176,196,216,.17)'], [1, 'rgba(176,196,216,0)']); g.fillRect(x - r, y - r, r * 2, r * 2);
  }
  g.restore(); g.lineCap = 'round';
  const r = rnd(11);
  for (const [n, len, a, wd, sp] of [[70, .05, .26, .0018, 2], [55, .09, .42, .0028, 3]]) {   // ฝน
    g.strokeStyle = `rgba(205,222,240,${a})`; g.lineWidth = Math.max(1, u * wd); g.beginPath();
    for (let i = 0; i < n * Math.max(1, w / h * .8); i++) {
      const y = fract(r() + p * sp) * (h + u * .2) - u * .1, x = r() * (w + u * .2) - u * .02 - y * .1; g.moveTo(x, y); g.lineTo(x - u * len * .1, y + u * len);
    }
    g.stroke();
  }
  g.strokeStyle = 'rgba(205,222,240,.4)'; g.lineWidth = Math.max(1, u * .002);
  for (let i = 0; i < 14; i++) {   // วงน้ำกระเพื่อม
    const k = fract(r() + p * 2), x = r() * w, y = ground + (h - ground) * (.15 + r() * .8); g.globalAlpha = 1 - k;
    g.beginPath(); g.ellipse(x, y, u * .045 * k, u * .012 * k, 0, 0, TAU); g.stroke();
  }
  g.globalAlpha = 1;
}

function interrogation(g, w, h, p) {
  const u = Math.min(w, h), a = Math.sin(TAU * p) * .3, px = w / 2, L = u * .24, lx = px + Math.sin(a) * L, ly = Math.cos(a) * L;
  base('interrogation', g, w, h, b => {
    bricks(b, w, h, u, 5, 18, 21);
    b.fillStyle = lin(b, 0, 0, 0, h, [0, 'rgba(8,6,5,.15)'], [1, 'rgba(8,6,5,.55)']); b.fillRect(0, 0, w, h);
  });
  // เส้นวัดส่วนสูงบนกำแพง
  g.font = `600 ${u * .034}px "IBM Plex Mono","IBM Plex Sans Thai",monospace`; g.textBaseline = 'bottom'; g.fillStyle = 'rgba(240,226,200,.55)';
  for (let i = 0; i < 6; i++) { const y = h * (.2 + i * .13); g.fillRect(0, y, w, Math.max(1, u * .003)); for (const x of [px - u * .6, px + u * .5]) g.fillText(`${190 - i * 10} cm`, x, y - u * .006); }
  g.save(); g.globalCompositeOperation = 'multiply';   // แสงไฟแกว่งบนกำแพง
  const cx = px + Math.sin(a) * u * .95, cy = h * .52;
  g.fillStyle = rad(g, cx, cy, Math.max(w, h) * .62, [0, 'rgb(255,240,205)'], [.4, 'rgb(205,170,120)'], [1, 'rgb(74,55,45)']); g.fillRect(0, 0, w, h); g.restore();
  g.save(); g.globalCompositeOperation = 'screen'; g.translate(lx, ly); g.rotate(-a);
  g.fillStyle = lin(g, 0, 0, 0, h, [0, 'rgba(255,224,150,.5)'], [1, 'rgba(255,210,130,0)']); g.beginPath(); g.moveTo(-u * .07, 0); g.lineTo(u * .07, 0); g.lineTo(u * .62, h); g.lineTo(-u * .62, h); g.fill();
  g.restore();
  const r = rnd(9); g.fillStyle = 'rgba(255,232,180,.65)';   // ฝุ่นลอยในลำแสง
  for (let i = 0; i < 40; i++) { const s = u * (.0015 + r() * .003), x = px + (r() - .5) * u * 1.2 + Math.sin(TAU * (p + r())) * u * .02, y = fract(r() - p * (1 + (i % 2))) * h; g.globalAlpha = Math.sin(Math.PI * y / h) * .7; g.beginPath(); g.arc(x, y, s, 0, TAU); g.fill(); }
  g.globalAlpha = 1; g.strokeStyle = '#0d0a08'; g.lineWidth = u * .008; g.beginPath(); g.moveTo(px, 0); g.lineTo(lx, ly); g.stroke();
  g.save(); g.translate(lx, ly); g.rotate(-a);
  g.fillStyle = rad(g, 0, u * .035, u * .16, [0, 'rgba(255,240,190,.95)'], [1, 'rgba(255,220,140,0)']); g.fillRect(-u * .16, -u * .125, u * .32, u * .32);
  g.fillStyle = '#1f3a34'; g.beginPath(); g.moveTo(-u * .025, -u * .05); g.lineTo(u * .025, -u * .05); g.lineTo(u * .1, u * .022); g.lineTo(-u * .1, u * .022); g.fill();
  g.fillStyle = '#fff3cc'; g.beginPath(); g.ellipse(0, u * .024, u * .04, u * .022, 0, 0, TAU); g.fill(); g.restore();
}

function evidence(g, w, h, p) {
  const u = Math.min(w, h), r = rnd(21), pins = [];
  const cols = Math.max(3, Math.round(w / u * 3)), rows = Math.max(3, Math.round(h / u * 3));
  for (let y = 0; y < rows; y++) for (let x = 0; x < cols; x++) pins.push({ x: (x + .5 + (r() - .5) * .34) * w / cols, y: (y + .42 + (r() - .5) * .3) * h / rows, k: Math.floor(r() * 4), a: (r() - .5) * .26, f: r() });
  base('evidence', g, w, h, b => {
    b.fillStyle = '#a87443'; b.fillRect(0, 0, w, h); const q = rnd(4);
    for (let i = 0; i < 5200; i++) { b.fillStyle = q() > .5 ? 'rgba(66,36,14,.3)' : 'rgba(232,184,122,.26)'; const s = u * (.002 + q() * .006); b.fillRect(q() * w, q() * h, s, s * (.5 + q())); }
  });
  const S = Math.min(w / cols, h / rows);
  for (const n of pins) {   // กระดาษไหวเบา ๆ รอบหมุด
    g.save(); g.translate(n.x, n.y); g.rotate(n.a + Math.sin(TAU * (p + n.f)) * .035);
    const cw = S * (n.k === 1 ? .78 : .62), ch = S * (n.k === 1 ? .5 : .74), x = -cw / 2, y = -S * .05;
    g.fillStyle = 'rgba(30,14,4,.32)'; g.fillRect(x + S * .025, y + S * .035, cw, ch);
    g.fillStyle = ['#f4efe2', '#efe0b4', '#f7f3ea', '#e6dcc6'][n.k]; g.fillRect(x, y, cw, ch);
    if (n.k === 1) { g.fillStyle = '#6a5b45'; for (let i = 0; i < 4; i++) g.fillRect(x + cw * .1, y + ch * (.24 + i * .17), cw * (i === 3 ? .45 : .8), ch * .045); }
    else if (n.k === 3) {   // ลายนิ้วมือ
      g.strokeStyle = '#4b2a22'; g.lineWidth = S * .012; for (let i = 1; i < 6; i++) { g.beginPath(); g.ellipse(0, y + ch * .5, cw * .06 * i, ch * .065 * i, .2, i * .5, i * .5 + 5.2); g.stroke(); }
    } else {   // เงาคนปริศนา
      g.fillStyle = n.k ? '#3b4654' : '#54463b'; g.fillRect(x + cw * .08, y + ch * .07, cw * .84, ch * .7);
      g.fillStyle = '#15120f'; g.beginPath(); g.arc(0, y + ch * .34, cw * .15, 0, TAU); g.fill(); g.beginPath(); g.ellipse(0, y + ch * .77, cw * .3, ch * .24, 0, Math.PI, TAU); g.fill();
      g.fillRect(-cw * .24, y + ch * .245, cw * .48, ch * .04); g.fillRect(-cw * .14, y + ch * .13, cw * .28, ch * .13);
      g.fillStyle = '#9b1c1c'; g.font = `700 ${ch * .15}px "IBM Plex Mono",monospace`; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText('?', 0, y + ch * .89);
    }
    g.restore();
  }
  g.strokeStyle = '#c3161c'; g.lineWidth = Math.max(1, u * .0055); g.shadowColor = 'rgba(40,0,0,.45)'; g.shadowBlur = u * .006; g.shadowOffsetY = u * .006;
  pins.forEach((n, i) => { const m = pins[(i * 5 + 3) % pins.length]; if (m === n) return; g.beginPath(); g.moveTo(n.x, n.y); g.quadraticCurveTo((n.x + m.x) / 2, (n.y + m.y) / 2 + u * (.03 + .014 * Math.sin(TAU * (p + n.f))), m.x, m.y); g.stroke(); });
  for (const n of pins) { g.fillStyle = '#d8262c'; g.beginPath(); g.arc(n.x, n.y, u * .014, 0, TAU); g.fill(); g.fillStyle = 'rgba(255,255,255,.65)'; g.beginPath(); g.arc(n.x - u * .004, n.y - u * .004, u * .004, 0, TAU); g.fill(); }
  g.shadowColor = 'transparent'; g.shadowBlur = 0; g.shadowOffsetY = 0;
  // ไฟฉายกวาด
  const fx = w / 2 + Math.sin(TAU * p) * w * .3, fy = h * .42 + Math.sin(TAU * p * 2) * h * .12;
  g.fillStyle = rad(g, fx, fy, Math.max(w, h) * .72, [0, 'rgba(255,236,180,.2)'], [.3, 'rgba(20,10,4,.12)'], [1, 'rgba(14,7,3,.8)']); g.fillRect(0, 0, w, h);
}

function vault(g, w, h, p) {
  const u = Math.min(w, h), cx = w / 2, cy = h * .46, R = u * .47;
  base('vault', g, w, h, b => {
    b.fillStyle = lin(b, 0, 0, w, h, [0, '#16202b'], [.5, '#2c3b49'], [1, '#101820']); b.fillRect(0, 0, w, h);
    b.strokeStyle = 'rgba(0,0,0,.4)'; b.lineWidth = u * .006; for (let x = cx % (u * .3); x < w; x += u * .3) { b.beginPath(); b.moveTo(x, 0); b.lineTo(x, h); b.stroke(); }
    for (const [r, c1, c2] of [[R * 1.16, '#3d4c59', '#141c23'], [R, '#8d9ba6', '#3a4751'], [R * .82, '#5e6d79', '#27323b']]) { b.fillStyle = lin(b, cx - r, cy - r, cx + r, cy + r, [0, c1], [1, c2]); b.beginPath(); b.arc(cx, cy, r, 0, TAU); b.fill(); }
    for (let i = 0; i < 16; i++) { const a = i / 16 * TAU, x = cx + Math.cos(a) * R * .91, y = cy + Math.sin(a) * R * .91; b.fillStyle = '#1b242b'; b.beginPath(); b.arc(x, y, u * .021, 0, TAU); b.fill(); b.fillStyle = '#aab6bf'; b.beginPath(); b.arc(x - u * .003, y - u * .003, u * .015, 0, TAU); b.fill(); }
  });
  g.save(); g.translate(cx, cy); g.rotate(TAU / 5 * p); g.strokeStyle = '#c0cad1'; g.lineCap = 'round'; g.lineWidth = u * .034;   // พวงมาลัยตู้เซฟหมุน
  for (let i = 0; i < 5; i++) { g.rotate(TAU / 5); g.beginPath(); g.moveTo(0, 0); g.lineTo(0, -R * .6); g.stroke(); g.fillStyle = '#e3e9ed'; g.beginPath(); g.arc(0, -R * .6, u * .034, 0, TAU); g.fill(); }
  g.lineWidth = u * .022; g.beginPath(); g.arc(0, 0, R * .4, 0, TAU); g.stroke(); g.fillStyle = '#39454e'; g.beginPath(); g.arc(0, 0, u * .06, 0, TAU); g.fill(); g.restore();
  g.save(); g.globalCompositeOperation = 'lighter'; g.lineCap = 'butt';   // เลเซอร์กวาด
  for (let i = 0; i < 7; i++) {
    const s = Math.sin(TAU * (p + i / 7)), t = Math.sin(TAU * (p + i / 7) + 1.3), v = i % 2;
    const [x0, y0, x1, y1] = v ? [w * (.5 + s * .42), 0, w * (.5 + t * .42), h] : [0, h * (.5 + s * .42), w, h * (.5 + t * .42)];
    for (const [lw, c] of [[.026, 'rgba(255,20,40,.13)'], [.01, 'rgba(255,30,50,.4)'], [.0032, 'rgba(255,190,190,.95)']]) { g.strokeStyle = c; g.lineWidth = Math.max(1, u * lw); g.beginPath(); g.moveTo(x0, y0); g.lineTo(x1, y1); g.stroke(); }
  }
  g.restore();
}

function siren(g, w, h, p) {
  const u = Math.min(w, h);
  base('siren', g, w, h, b => { b.fillStyle = lin(b, 0, 0, 0, h, [0, '#080b18'], [.7, '#1a2038'], [1, '#090b14']); b.fillRect(0, 0, w, h); });
  g.save(); g.globalCompositeOperation = 'lighter';
  // ไฟแดง/น้ำเงินหมุนนุ่ม ๆ (ช้ากว่า 3 ครั้ง/วินาที ไม่กะพริบแรง)
  for (const [x, c, o] of [[.2, '255,30,45', 0], [.8, '40,95,255', .5]]) { const k = .3 + .7 * (.5 + .5 * Math.cos(TAU * (p + o))), X = w * x, R = Math.max(w, h) * .75; g.fillStyle = rad(g, X, h * .55, R, [0, `rgba(${c},${.75 * k})`], [.35, `rgba(${c},${.3 * k})`], [1, `rgba(${c},0)`]); g.fillRect(0, 0, w, h); }
  const r = rnd(17);
  for (let i = 0; i < 46; i++) { const red = i % 2, x = r() * w, y = h * (.12 + r() * .66), s = u * (.012 + r() * .042), k = .35 + .65 * (.5 + .5 * Math.cos(TAU * (p + (red ? 0 : .5) + r() * .2))); g.fillStyle = i % 5 ? `rgba(${red ? '255,70,80' : '90,140,255'},${.42 * k})` : `rgba(255,214,150,${.3 + .16 * k})`; g.beginPath(); g.arc(x, y, s, 0, TAU); g.fill(); }
  g.restore();
  for (const [y, a, dir, th] of [[.17, -.07, 1, .085], [.33, .06, -1, .075]]) {   // เทปกั้นที่เกิดเหตุเลื่อน
    g.save(); g.translate(w / 2, h * y); g.rotate(a + Math.sin(TAU * p) * .006); const H = u * th, W = Math.hypot(w, h) * 1.1;
    g.fillStyle = 'rgba(0,0,0,.4)'; g.fillRect(-W / 2, -H / 2 + u * .012, W, H); g.fillStyle = '#f2c011'; g.fillRect(-W / 2, -H / 2, W, H);
    g.fillStyle = '#17130a'; g.font = `700 ${H * .5}px "IBM Plex Sans Thai",sans-serif`; g.textBaseline = 'middle'; g.textAlign = 'left';
    const txt = dir > 0 ? 'ห้ามเข้า  ·  CRIME SCENE  ·  ' : 'พื้นที่เกิดเหตุ  ·  DO NOT CROSS  ·  ', tw = Math.max(20, g.measureText(txt).width);
    for (let x = -W / 2 - tw + (dir > 0 ? p : 1 - p) * tw; x < W / 2; x += tw) g.fillText(txt, x, 0);
    g.restore();
  }
}

function mind(g, w, h, p) {
  const u = Math.min(w, h), cx = w / 2, cy = h * .44, R = Math.hypot(w, h) * .62;
  g.fillStyle = '#4a0f13'; g.fillRect(0, 0, w, h);
  g.save(); g.translate(cx, cy); g.rotate(TAU / 6 * p); g.fillStyle = '#8f1f22';   // เกลียวสะกดจิต
  for (let i = 0; i < 6; i++) {
    g.rotate(TAU / 6); g.beginPath();
    for (let k = 0; k <= 40; k++) { const q = k / 40, a = q * 2.6; g.lineTo(Math.cos(a) * R * q, Math.sin(a) * R * q); }
    for (let k = 40; k >= 0; k--) { const q = k / 40, a = q * 2.6 + TAU / 12; g.lineTo(Math.cos(a) * R * q, Math.sin(a) * R * q); }
    g.fill();
  }
  g.restore();
  g.fillStyle = rad(g, cx, cy, R, [0, 'rgba(255,190,120,.42)'], [.28, 'rgba(160,40,30,.12)'], [1, 'rgba(20,2,4,.82)']); g.fillRect(0, 0, w, h);
  const r = rnd(31); g.textAlign = 'center'; g.textBaseline = 'middle';
  for (let i = 0; i < 18; i++) {   // ? ลอยขึ้น
    const y0 = r(), y = 1.1 - fract(y0 + p) * 1.2, x = r() * w + Math.sin(TAU * (p + y0)) * u * .03, s = u * (.05 + r() * .1);
    g.save(); g.translate(x, y * h); g.rotate(Math.sin(TAU * (p + r())) * .25); g.globalAlpha = Math.max(0, Math.min(1, Math.sin(Math.PI * Math.min(1, Math.max(0, y))) * 1.4)) * .85;
    g.fillStyle = i % 3 ? '#f1cf8f' : '#fff4dc'; g.font = `600 ${s}px "Playfair Display",Georgia,serif`; g.fillText('?', 0, 0); g.restore();
  }
}

function closed(g, w, h, p) {
  const u = Math.min(w, h), cx = w / 2, cy = h * .42, R = Math.hypot(w, h);
  base('closed', g, w, h, b => { b.fillStyle = rad(b, cx, cy, R * .62, [0, '#f7d57c'], [.45, '#d79a35'], [1, '#7c4412']); b.fillRect(0, 0, w, h); });
  g.save(); g.translate(cx, cy); g.rotate(TAU / 14 * p); g.fillStyle = 'rgba(255,246,214,.34)';
  for (let i = 0; i < 14; i++) { g.rotate(TAU / 14); g.beginPath(); g.moveTo(0, 0); g.lineTo(R, -R * .11); g.lineTo(R, R * .11); g.fill(); }
  g.restore();
  const r = rnd(41), col = ['#b3202a', '#fff6de', '#1f3b63', '#2f7a5b', '#f3b61f'];
  for (let i = 0; i < 95; i++) {   // กระดาษสี
    const sp = 1 + (i % 2), y = fract(r() + p * sp) * 1.16 - .08, x = r() * w + Math.sin(TAU * (p + r())) * u * .045, s = u * (.014 + r() * .02);
    g.save(); g.translate(x, y * h); g.rotate(TAU * (r() + p * (i % 3 ? 1 : -1))); g.scale(1, .25 + .75 * Math.abs(Math.cos(TAU * (p + r())))); g.fillStyle = col[i % 5]; g.fillRect(-s / 2, -s, s, s * 2); g.restore();
  }
}

export const SCENES = [
  { id: 'alley', name: 'ตรอกฝนยามดึก', draw: alley }, { id: 'room', name: 'ห้องสอบสวน', draw: interrogation },
  { id: 'board', name: 'บอร์ดหลักฐาน', draw: evidence }, { id: 'vault', name: 'ตู้นิรภัยเลเซอร์', draw: vault },
  { id: 'siren', name: 'ที่เกิดเหตุ', draw: siren }, { id: 'mind', name: 'สะกดจิต', draw: mind }, { id: 'closed', name: 'ปิดคดี!', draw: closed }
];
export const sceneOf = id => SCENES.find(s => s.id === id) || null;
export const LOOP = 3400;   // มิลลิวินาทีต่อรอบบนจอ
export function drawScene(g, scene, w, h, p) { g.save(); scene.draw(g, w, h, fract(p)); g.restore(); }

/** แถบเลือกฉาก ภาพย่อขยับจริง (หยุดวาดเองเมื่อถูกซ่อนหรือถอดออก) */
export function sceneStrip(box, current, onPick) {
  const mk = (id, name) => {
    const b = document.createElement('button'); b.type = 'button'; b.className = 'scene'; b.dataset.id = id; b.setAttribute('aria-pressed', id === current);
    const c = Object.assign(document.createElement('canvas'), { width: 144, height: 96 }), s = document.createElement('span'); s.textContent = name;
    b.append(c, s); b.onclick = () => onPick(id); return b;
  };
  const none = mk('', 'ฉากจริง'), g0 = none.firstChild.getContext('2d');
  g0.fillStyle = '#e6dfd2'; g0.fillRect(0, 0, 144, 96); g0.strokeStyle = '#8c7f6e'; g0.lineWidth = 5; g0.strokeRect(46, 34, 52, 34); g0.beginPath(); g0.arc(72, 51, 10, 0, TAU); g0.stroke();
  const list = SCENES.map(s => [s, mk(s.id, s.name)]);
  box.replaceChildren(none, ...list.map(x => x[1]));
  const token = box._run = {}; const calm = matchMedia('(prefers-reduced-motion:reduce)').matches;
  const tick = () => {
    if (box._run !== token || !none.isConnected) return;
    if (box.offsetParent) for (const [s, b] of list) drawScene(b.firstChild.getContext('2d'), s, 144, 96, calm ? .2 : performance.now() / LOOP);
    if (!calm) setTimeout(tick, box.offsetParent ? 90 : 500);
  };
  tick();
}
export const markScene = (box, id) => box.querySelectorAll('.scene').forEach(b => {
  const on = b.dataset.id === id; b.setAttribute('aria-pressed', on);
  if (on && box.offsetParent) box.scrollLeft = b.offsetLeft - box.offsetLeft - (box.clientWidth - b.offsetWidth) / 2;   // ฉากที่เลือกต้องมองเห็นเสมอ
});
