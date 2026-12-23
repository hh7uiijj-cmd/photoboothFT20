import { CONFIG } from './config.js';
import { createBackend, isDemo, uid, getBuiltinStickers } from './backend.js';
import { grabFrame, render, makeGIF, toBlob, layoutOf, drawPerson, flatten, cropSize, FILTERS, filterCss } from './compose.js';
import { sceneOf, drawScene, sceneStrip, markScene, LOOP } from './scenes.js';
import { loadCutout, cutout, liveCutter } from './cutout.js';
import { beep, shutter, soundOn, setSound } from './sound.js';
import { createEditor } from './editor.js';
import { loadThemes, themeOf, applyTheme, logoSrc } from './themes.js';
import * as outbox from './outbox.js';
import { setImg, resolveSrc } from './assets.js';

const $ = s => document.querySelector(s);
const sleep = ms => new Promise(r => setTimeout(r, ms));
const params = new URLSearchParams(location.search);
const base = location.href.split(/[?#]/)[0];
const viewUrl = (id, f) => `${base}?view=${encodeURIComponent(id)}${f ? `&f=${f}` : ''}`;
const fanUrl = /^https:\/\//.test(CONFIG.fanpageUrl) ? CONFIG.fanpageUrl : '';
let api;
const withTimeout = (p, ms) => Promise.race([p, new Promise((_, no) => setTimeout(() => no(new Error('timeout')), ms))]);
/** ถามยืนยันก่อนทำสิ่งที่ทำให้รูปหาย */
export function ask(title, text, yes) {
  const d = $('#askDlg'); $('#askTitle').textContent = title; $('#askText').textContent = text; $('#askYes').textContent = yes;
  d.showModal();
  return new Promise(ok => {
    const done = v => { d.close(); ok(v); };
    $('#askYes').onclick = () => done(true); $('#askNo').onclick = () => done(false);
    d.oncancel = e => { e.preventDefault(); done(false); };
  });
}
/** หมวดตั้งต้น (แอดมินเพิ่มหมวดเอง ย้ายหมวด และทำสูตรสำเร็จได้ เก็บใน settings) */
export const BASE_CATS = [{ id: 'stamp', name: 'ตรายาง' }, { id: 'label', name: 'ป้าย' }, { id: 'tape', name: 'เทปกาว' }, { id: 'mark', name: 'รอย/เทปกั้น' }, { id: 'mine', name: 'ของฉัน' }];
let stickerCfg = { cats: [], map: {}, recipes: [] };
export function setStickerConfig(s = {}) {
  // catList = รายการหมวดทั้งหมดตามลำดับที่แอดมินจัด (ถ้ายังไม่เคยจัด ใช้หมวดตั้งต้น + หมวดที่เพิ่มเอง)
  const cats = s.catList?.length ? s.catList : [...BASE_CATS, ...(s.stickerCatList || []).filter(c => !BASE_CATS.some(b => b.id === c.id))];
  stickerCfg = { cats, map: s.stickerCats || {}, recipes: s.recipes || [] };
}
export const allCats = () => stickerCfg.cats.length ? stickerCfg.cats : BASE_CATS;
/** หมวดของสติกเกอร์ (ถ้าหมวดเดิมถูกลบ ไปอยู่หมวดแรก) */
export function catOf(s) {
  const c = stickerCfg.map[s.src] || s.cat || 'mine', list = allCats();
  return list.some(x => x.id === c) ? c : list[0].id;
}
/** สติกเกอร์สำเร็จรูปที่แอดมินไม่ได้ซ่อนไว้ */
export const shown = (builtin, hidden = []) => builtin.filter(b => !hidden.includes(b.src));

/** คลังของตกแต่งแบบแบ่งหมวด (แท็บ) + แท็บสูตรสำเร็จ (แตะครั้งเดียวได้ทั้งชุด) */
export function paletteButtons(box, list, onPick, onRecipe) {
  const items = list.map(s => ({ ...s, cat: catOf(s) }));
  const recipes = onRecipe ? stickerCfg.recipes.filter(r => r.stickers?.length) : [];
  const cats = [...(recipes.length ? [{ id: '_recipe', name: 'สูตรสำเร็จ' }] : []), ...allCats().filter(c => items.some(s => s.cat === c.id))];
  let cur = box.dataset.cat && cats.some(c => c.id === box.dataset.cat) ? box.dataset.cat : cats[0]?.id;
  box.classList.add('palbox');
  const tabs = document.createElement('div'); tabs.className = 'paltabs'; tabs.setAttribute('role', 'tablist');
  const grid = document.createElement('div'); grid.className = 'palette';
  function show() {
    box.dataset.cat = cur; grid.classList.toggle('wide', !['tape', 'mine', '_recipe'].includes(cur)); grid.classList.toggle('recipes', cur === '_recipe');
    tabs.querySelectorAll('button').forEach(b => b.setAttribute('aria-selected', b.dataset.c === cur));
    if (cur === '_recipe') {
      grid.replaceChildren(...recipes.map(r => {
        const b = document.createElement('button'); b.type = 'button'; b.title = r.name || '';
        const img = new Image(); img.alt = ''; previewUrl({ preset: r.preset || 'C', bg: '#e9e4da', stickers: r.stickers }, 160).then(u => img.src = u).catch(() => {});
        const cap = document.createElement('span'); cap.textContent = r.name || 'สูตร';
        b.append(img, cap); b.onclick = () => onRecipe(r.stickers); return b;
      }));
      return;
    }
    grid.replaceChildren(...items.filter(s => s.cat === cur).map(s => {
      const b = document.createElement('button'); b.type = 'button'; b.title = s.name || '';
      const img = new Image(); setImg(img, s.src); img.alt = s.name || 'ของตกแต่ง'; img.loading = 'lazy';
      b.append(img); b.onclick = () => onPick(s.src); return b;
    }));
  }
  tabs.append(...cats.map(c => {
    const b = document.createElement('button'); b.type = 'button'; b.role = 'tab'; b.dataset.c = c.id; b.textContent = c.name;
    b.onclick = () => { cur = c.id; show(); }; return b;
  }));
  box.replaceChildren(tabs, grid); show();
}
let themeLogos = [];
loadThemes().then(d => { themeLogos = d.themes.map(t => ({ src: logoSrc(t) })); });
/** ปุ่มเลือกสีกรอบ (เฉพาะแบบ Mission : Mind) */
export async function themeButtons(box, tpl, getEditor, onPick) {
  const d = await loadThemes();
  box.hidden = !tpl?.themed || !d.themes.length; if (box.hidden) return;
  const mark = () => { const cur = themeOf(getEditor()?.stickers, d)?.id; box.querySelectorAll('button').forEach(b => b.setAttribute('aria-pressed', b.dataset.id === cur)); };
  const row = document.createElement('div'); row.className = 'swatches';
  row.append(...d.themes.map(th => {
    const b = document.createElement('button'); b.type = 'button'; b.dataset.id = th.id; b.title = th.name; b.ariaLabel = 'สีกรอบ ' + th.name;
    const img = new Image(); img.src = `${th.dir}/swatch.jpg`; img.alt = ''; b.append(img);
    b.onclick = () => { const e = getEditor(); if (!e) return; e.stickers = applyTheme(e.stickers, th, d, tpl.preset); mark(); onPick?.(e.stickers); };
    return b;
  }));
  const h = document.createElement('h3'); h.textContent = 'สีกรอบ';
  box.replaceChildren(h, row); mark(); box._mark = mark;
}
/** ปุ่มย้อนกลับ/ล้าง ใต้ตัวแต่ง */
export function editTools(box, getEditor) {
  box.innerHTML = '<button type="button" data-t="undo">↶ ย้อนกลับ</button><button type="button" data-t="del">ลบชิ้นที่เลือก</button><button type="button" data-t="clear">ล้างทั้งหมด</button>';
  box.querySelector('[data-t=del]').onclick = () => getEditor()?.removeSelected();
  box.querySelector('[data-t=undo]').onclick = () => getEditor()?.undo();
  box.querySelector('[data-t=clear]').onclick = () => getEditor()?.clear();
}

export function drawQR(el, value) {
  const q = window.qrcode(0, 'M'); q.addData(value); q.make();
  el.innerHTML = q.createSvgTag({ cellSize: 4, margin: 8, scalable: true });
}
async function download(url, name) {
  try {
    const res = await fetch(url); if (!res.ok) throw new Error(res.status);
    const u = URL.createObjectURL(await res.blob());
    Object.assign(document.createElement('a'), { href: u, download: name }).click();
    setTimeout(() => URL.revokeObjectURL(u), 5000);
  } catch { window.open(url, '_blank', 'noopener'); }
}
function wireDownloads(root, item) {
  const get = async k => item[k] || (await item.load())[k];   // ไฟล์เต็มโหลดเมื่อกดเท่านั้น
  root.querySelector('[data-dl=png]').onclick = async () => download(await get('pngUrl'), `case-${item.id}.png`);
  root.querySelector('[data-dl=gif]').onclick = async () => download(await get('gifUrl'), `case-${item.id}.gif`);
}
function setupFanLinks() {
  document.querySelectorAll('[data-fan]').forEach(a => {
    a.textContent = `ไปที่ ${CONFIG.fanpageName}`;
    if (fanUrl) a.href = fanUrl;
    else { a.textContent += ' (ยังไม่ได้ใส่ลิงก์)'; a.classList.add('off'); }
  });
}

/* ---------- ตัวอย่างเทมเพลต (แคชตามเนื้อหา) ---------- */
const previews = new Map();
export async function previewUrl(t, h = 260) {
  const key = JSON.stringify([t.preset, t.bg, t.bgImage, t.overlay, t.stickers, h]);
  if (!previews.has(key)) { const p = render(t, null, t.stickers, h / layoutOf(t).height).then(c => c.toDataURL('image/png')); p.catch(() => previews.delete(key)); previews.set(key, p); }
  return previews.get(key);
}
/** การ์ดเลือกสีกรอบ พร้อมภาพตัวอย่างของแบบนั้นในแต่ละสี */
export async function colorCards(box, t, onPick, selectedId) {
  const d = await loadThemes();
  box.replaceChildren(...d.themes.map(th => {
    const v = { ...t, stickers: applyTheme(t.stickers || [], th, d, t.preset) };
    const b = document.createElement('button'); b.type = 'button';
    b.className = 'tcard' + (th.id === selectedId ? ' on' : '') + (layoutOf(t).width > layoutOf(t).height ? ' wide' : '');
    b.setAttribute('aria-pressed', th.id === selectedId);
    const img = new Image(); img.alt = ''; previewUrl(v).then(u => img.src = u).catch(console.error);
    const cap = document.createElement('span'); cap.innerHTML = '<b></b>'; cap.querySelector('b').textContent = th.name;
    b.append(img, cap); b.onclick = () => onPick(v, th); return b;
  }));
}
/** การ์ดเลือก "ถ่ายคู่กับ" (photoboothism) */
export const readyPeople = s => (s?.people || []).filter(p => p.poses?.some(x => x?.src));
export function personCards(box, people, onPick, selectedId = '') {
  const card = (id, name, src) => {
    const b = document.createElement('button'); b.type = 'button'; b.className = 'tcard person' + (id === selectedId ? ' on' : '');
    b.setAttribute('aria-pressed', id === selectedId);
    const img = new Image(); img.alt = ''; if (src) setImg(img, src); else img.classList.add('none');
    const cap = document.createElement('span'); cap.innerHTML = '<b></b>'; cap.querySelector('b').textContent = name;
    b.append(img, cap); b.onclick = () => onPick(id); return b;
  };
  box.replaceChildren(card('', 'ถ่ายเอง ไม่มีคนร่วม', ''), ...people.map(p => card(p.id, p.name, p.poses.find(x => x?.src).src)));
}
/** ใส่สีให้แบบ (จากสติกเกอร์ที่ส่งมา หรือสีตั้งต้น) */
async function withTheme(t, stickers) {
  if (!t?.themed) return t;
  const d = await loadThemes(), th = themeOf(stickers, d) || d.themes.find(x => x.id === d.default) || d.themes[0];
  return th ? { ...t, stickers: applyTheme(t.stickers || [], th, d, t.preset), colored: true } : t;
}
/** การ์ดเลือกแบบ */
export function templateCards(box, list, onPick, selectedId) {
  box.replaceChildren(...list.map(t => {
    const b = document.createElement('button');
    b.className = 'tcard' + (t.id === selectedId ? ' on' : '') + (layoutOf(t).width > layoutOf(t).height ? ' wide' : ''); b.type = 'button';
    b.setAttribute('aria-pressed', t.id === selectedId);
    const img = new Image(); img.alt = '';
    previewUrl(t).then(u => img.src = u).catch(console.error);
    const L = layoutOf(t), cap = document.createElement('span');
    cap.innerHTML = `<b></b><small>${L.slots.length} ท่า · ${L.label.split(' ·')[0]}</small>`;
    cap.querySelector('b').textContent = t.name || 'ไม่มีชื่อ';
    b.append(img, cap); b.onclick = () => onPick(t);
    return b;
  }));
}

/* ================= หน้าบูธ ================= */
async function kiosk() {
  $('#kiosk').hidden = false;
  $('#title').textContent = CONFIG.boothTitle;
  $('#title').oncontextmenu = e => e.preventDefault();
  $('#demo').hidden = !isDemo;
  const video = $('#video'), dlg = $('#camDlg');
  let stream, phase = 'idle', token = '', tpl, shots = [], bursts = [], result, run = 0, idleTimer, editor, remoteUid = '', draftPath = '';
  let templates = [], library = [], deviceId = localStorage.getItem('cam') || '';
  const builtin = await getBuiltinStickers();
  let health = {}, lastPhotoAt = 0;
  let hidden = [], people = [], person = null, scene = null, filter = '', scenesOff = false, canCut = false;
  const active = () => templates.filter(t => !t.hidden);
  const layer = $('#personLayer');   // ไม่กลับด้าน: คนบนจอ = คนในรูป
  video.classList.toggle('mirror', CONFIG.mirrorPreview);

  api.watchTemplates(list => { templates = list; if (phase === 'choose') showChooser(); });
  api.watchStickers(list => { library = list; if (phase === 'decorate') showPalette(); });
  api.watchSettings(async s => {
    setStickerConfig(s); people = readyPeople(s); scenesOff = !!s.scenesOff; if (scenesOff) { scene = null; } else warmCutout(); syncSceneUi();
    hidden = s.hiddenStickers || []; if (phase === 'decorate') showPalette();
    const u = s.boardImage ? await resolveSrc(s.boardImage).catch(() => '') : '';
    $('#cork').style.backgroundImage = u ? `url("${u}")` : ''; $('#cork').classList.toggle('custom', !!u);
  });
  /* ----- รูปร่วงลงมาแปะบนบอร์ด ----- */
  const pins = new Map(); let waiting = [];
  /** ร่วงเหมือนกระดาษ: แกว่งซ้ายขวา กระแทกเบา ๆ แล้วเทปแปะ รูปข้าง ๆ สั่นตาม */
  function drop(el, delay = 0, quake = true) {
    const r = parseFloat(el.style.getPropertyValue('--r')) * .3, side = r < 0 ? -1 : 1, up = -(el.getBoundingClientRect().bottom + 60);
    const at = (x, y, deg, s = 1) => `translate(${x}%,${y}px) rotate(${deg}deg) scale(${s})`;
    el.classList.remove('waiting'); el.classList.add('dropping');
    const a = el.animate([
      { transform: at(side * 26, up, side * 24, 1.18), easing: 'ease-in-out' }, { offset: .24, transform: at(-side * 18, up * .68, -side * 17, 1.15), easing: 'ease-in-out' },
      { offset: .48, transform: at(side * 12, up * .34, side * 12, 1.12), easing: 'ease-in' }, { offset: .74, transform: at(0, 0, r - side * 2, 1), easing: 'ease-out' },
      { offset: .84, transform: at(0, -14, r + side * 2.5, 1.02), easing: 'ease-in' }, { offset: .93, transform: at(0, 0, r - side, 1) }, { transform: at(0, 0, r, 1) }
    ], { duration: 1500, delay, fill: 'backwards' });
    if (quake) setTimeout(() => pins.forEach(p => { if (p !== el && !p.matches('.waiting,.dropping')) p.animate([{ rotate: '0deg' }, { rotate: '1.6deg' }, { rotate: '-1.2deg' }, { rotate: '.6deg' }, { rotate: '0deg' }], { duration: 420, easing: 'ease-out' }); }), delay + 1110);
    a.onfinish = a.oncancel = () => el.classList.remove('dropping');
  }
  /** รอให้จอถ่ายปิดก่อน ลูกค้าจะได้เห็นรูปตัวเองร่วงลงมา */
  function dropWaiting() {
    if (phase !== 'idle' || document.hidden) return;
    const list = waiting.filter(el => el.isConnected); waiting = [];
    list.reverse().forEach((el, i) => {   // เก่าสุดร่วงก่อน ใบใหม่สุดปิดท้าย
      const go = () => drop(el, 250 + i * 130, list.length === 1); const im = el.firstChild;
      im.complete ? go() : im.decode().then(go, go);   // รอรูปโหลด ไม่งั้นกรอบเปล่าร่วง
    });
  }
  document.addEventListener('visibilitychange', dropWaiting);
  api.watchPhotos(items => {
    for (const id of pins.keys()) if (!items.some(it => it.id === id)) pins.delete(id);
    $('#board').replaceChildren(...items.map(it => {
      if (pins.has(it.id)) return pins.get(it.id);   // ใช้ชิ้นเดิม รูปเก่าไม่กะพริบเมื่อมีรูปใหม่
      const b = document.createElement('button');
      b.className = 'pinned';
      let h = 0; for (const ch of it.id) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
      b.style.setProperty('--r', `${(h % 90) / 10 - 4.5}deg`);
      const img = new Image(); img.src = it.thumbUrl || it.pngUrl; img.alt = 'แฟ้มผู้ต้องสงสัย';
      b.append(img); b.onclick = e => { e.stopPropagation(); openItem(it); };
      b.classList.add('waiting'); waiting.push(b); pins.set(it.id, b);
      return b;
    }));
    $('#empty').hidden = items.length > 0;
    $('#count').textContent = `${items.length}/${CONFIG.maxItems} แฟ้ม`;
    // ขนาดรูปตามจำนวนจริง: รูปน้อย = รูปใหญ่ บอร์ดไม่ดูร้าง
    const n = Math.max(items.length, 1), portrait = innerHeight > innerWidth;
    let cols = Math.min(portrait ? 3 : 5, Math.max(portrait ? 1 : 2, Math.ceil(Math.sqrt(n * (portrait ? .7 : 1.7)))));
    $('#board').style.gridTemplateColumns = `repeat(${cols},1fr)`;
    $('#board').style.gridTemplateRows = `repeat(${Math.ceil(n / cols)},1fr)`;
    dropWaiting();
  });
  function openItem(it) {
    const d = $('#itemDlg');
    const big = d.querySelector('.big'); big.src = it.thumbUrl || it.pngUrl;
    if (!it.pngUrl) it.load().then(f => { if (d.open) big.src = f.pngUrl; }).catch(console.error);
    drawQR(d.querySelector('.qr'), viewUrl(it.id));
    wireDownloads(d, it); d.showModal();
  }

  let starting = null;   // กันเปิดกล้องซ้อนสองครั้งพร้อมกัน (กล้องตัวแรกจะค้างไม่ถูกปิด)
  function startCamera() { return starting ??= openCamera().finally(() => { starting = null; }); }
  async function openCamera() {
    if (stream?.active) return;
    const want = { width: { ideal: 1920 }, height: { ideal: 1080 } };
    try { stream = await navigator.mediaDevices.getUserMedia({ video: deviceId ? { ...want, deviceId: { exact: deviceId } } : want }); }
    catch (e) { if (!deviceId) throw e; stream = await navigator.mediaDevices.getUserMedia({ video: want }); }
    video.srcObject = stream; await video.play();
    stream.getVideoTracks()[0].onended = () => { stream = null; report(); };
    report();
    const cams = (await navigator.mediaDevices.enumerateDevices()).filter(d => d.kind === 'videoinput');
    const current = stream.getVideoTracks()[0].getSettings().deviceId;
    $('#camSelect').replaceChildren(...cams.map((d, i) => new Option(d.label || `กล้อง ${i + 1}`, d.deviceId, false, d.deviceId === current)));
  }
  async function newToken() {
    token = uid();
    await api.setToken(token);
    const u = `${base}?remote=${token}`;
    drawQR($('#remoteQr'), u); $('#remoteQr').dataset.url = u;
  }
  /** สถานะเครื่องสำหรับหน้าหลังบ้าน ส่งทันทีเมื่อเปลี่ยน และแนบไปกับสัญญาณทุก 30 วินาที */
  function report(patch = {}) {
    const old = JSON.stringify(health);
    health = { ...health, cam: !!stream?.active, cut: scenesOff ? 'off' : canCut ? 'ok' : 'wait', lastPhotoAt, ...patch };
    if (started && JSON.stringify(health) !== old) api.setState({ health }).catch(console.error);
  }
  const publishState = extra => api.setState({ status: phase === 'idle' ? 'idle' : 'busy', ...extra }).catch(console.error);

  function ui(next, msg = '') {
    phase = next; dlg.dataset.phase = next; $('#msg').textContent = msg;
    $('#confirmBtn').disabled = next !== 'decorate';
    bumpIdle();
  }
  // ไม่มีใครกดต่อ ให้ปิดเองและทิ้งรูป (ไม่เผยแพร่โดยไม่ได้ยืนยัน) และเตือนก่อน 15 วินาที
  let deadline = 0;
  function bumpIdle() {
    clearTimeout(idleTimer);
    const wait = { choose: 60, color: 60, person: 60, opening: 60, ready: 60, decorate: 180, done: 45, error: 60 }[phase];
    deadline = wait ? Date.now() + wait * 1000 : 0;
    if (wait) idleTimer = setTimeout(close, wait * 1000);
    tickIdle();
  }
  function tickIdle() {
    const left = deadline ? Math.ceil((deadline - Date.now()) / 1000) : 0, w = $('#idleWarn');
    if (phase === 'done' && left > 0) { w.hidden = false; w.className = 'soft'; w.textContent = `หน้าจอนี้จะปิดเองใน ${left} วินาที`; }
    else if (left > 0 && left <= 15) { w.hidden = false; w.className = ''; w.textContent = `ไม่มีการใช้งาน จะยกเลิกและลบรูปใน ${left} วินาที · แตะหน้าจอเพื่อใช้งานต่อ`; }
    else w.hidden = true;
  }
  setInterval(tickIdle, 1000);
  dlg.addEventListener('pointerdown', bumpIdle);

  function showChooser() {
    templateCards($('#chooser'), active(), t => pick(t));
  }
  async function open(templateId, requester = '', stickers) {
    if (phase !== 'idle') return false;
    remoteUid = requester;
    dlg.showModal(); publishState({ requestUid: requester, lastSessionId: '', step: 'choose', draftUrl: '' });
    startCamera().catch(() => {});
    person = null; scene = null; filter = '';
    const [tid, pid, sid] = String(templateId || '').split('~');
    if (sid && !scenesOff) scene = sceneOf(sid);
    const t = tid && active().find(x => x.id === tid);
    if (t) { person = pid !== undefined ? (people.find(p => p.id === pid) || false) : null; return pick(t.themed ? await withTheme(t, stickers) : t); }
    ui('choose'); showChooser(); return false;
  }
  async function pick(t) {
    if (t.themed && !t.colored) {   // ขั้นเลือกสีกรอบ (มีภาพตัวอย่าง)
      tpl = t; ui('color', `แบบ "${t.name}" เลือกสีกรอบที่ชอบ`);
      colorCards($('#colorCards'), t, v => pick({ ...v, colored: true }));
      return false;
    }
    if (person === null && people.length) {   // ขั้นเลือกคนถ่ายคู่ (photoboothism)
      tpl = t; ui('person', 'เลือกคนที่อยากถ่ายคู่ ภาพจะซ้อนบนกล้องให้จัดท่าตาม');
      personCards($('#personCards'), people, id => { person = people.find(p => p.id === id) || false; pick(t); });
      return false;
    }
    tpl = t; const n = layoutOf(t).slots.length;
    ui('opening', 'กำลังเปิดกล้อง...');
    try { await startCamera(); }
    catch (e) { ui('error', `เปิดกล้องไม่ได้ (${e.name}) ตรวจการอนุญาตและสายกล้อง`); return false; }
    if (phase !== 'opening') return false;
    $('#thumbs').replaceChildren(); ui('ready', `แบบ "${t.name}" ถ่าย ${n} ท่า จัดท่าให้พร้อมแล้วกดเริ่มถ่าย`);
    showPose(0); syncSceneUi(); liveLoop();
    publishState({ step: 'ready' });
    return true;
  }
  const poseFor = i => { const l = person ? person.poses.filter(x => x?.src) : []; return l.length ? l[i % l.length] : null; };
  const slotAspect = i => { const L = layoutOf(tpl), sl = L.slots[i] || L.slots[0]; return (sl.w * L.width) / (sl.h * L.height); };
  let poseNow = 0;
  async function showPose(i) {
    poseNow = i;   // ภาพคนซ้อนบนกล้อง ตำแหน่งเดียวกับในรูปจริง
    const p = poseFor(i);
    $('.view').style.setProperty('--va', slotAspect(i));   // จอพอดีช่องจริง คนที่ยืนริมจะรู้ทันทีว่าหลุดเฟรม
    layer.hidden = !p; if (!p || !video.videoWidth) return;
    layer.width = video.videoWidth; layer.height = video.videoHeight;
    await drawPerson(layer, p, slotAspect(i), { clear: true });
  }
  const snap = (max, i) => ({ raw: grabFrame(video, max, CONFIG.mirrorPreview), cut: null, pose: poseFor(i), aspect: slotAspect(i) });

  /* ----- ฉากหลังเคลื่อนไหว ----- */
  const sceneLayer = $('#sceneLayer');
  function warmCutout() { if (!canCut) loadCutout().then(() => { canCut = true; syncSceneUi(); if (phase === 'ready') liveLoop(); }).catch(e => { console.warn('ตัดฉากไม่พร้อม', e); setTimeout(() => scenesOff || warmCutout(), 31000); }); }
  function syncSceneUi() {
    const on = canCut && !scenesOff; report();
    $('#bgSec').hidden = !on; $('#bgBox').hidden = !on; dlg.classList.toggle('scenes-on', on);
    for (const b of [$('#bgLive'), $('#bgPick')]) { if (on && !b.childElementCount) sceneStrip(b, scene?.id || '', id => setScene(id)); markScene(b, scene?.id || ''); }
    if (!on) sceneLayer.hidden = true;
  }
  async function setScene(id) {
    scene = sceneOf(id); syncSceneUi(); bumpIdle();
    if (phase === 'ready') liveLoop(); else if (phase === 'decorate') { baseTheme = null; await rebase(); }
  }
  let looping = false;
  async function liveLoop() {   // ภาพสดบนจอ: ฉาก + คนที่ตัดแล้ว
    if (looping) return; looping = true;
    const cutLive = liveCutter(), g = sceneLayer.getContext('2d'); let frames = 0, t0 = performance.now(), bad = 0;
    try {
      while (scene && canCut && !scenesOff && ['ready', 'shooting'].includes(phase)) {
        if (!video.videoWidth || !stream?.active) { await sleep(200); continue; }
        try {
          const f = grabFrame(video, 960, CONFIG.mirrorPreview), cut = await cutLive(f), [w, h] = cropSize(f.width, f.height, slotAspect(poseNow));
          if (!scene || !['ready', 'shooting'].includes(phase)) break;
          if (sceneLayer.width !== w || sceneLayer.height !== h) { sceneLayer.width = w; sceneLayer.height = h; }
          drawScene(g, scene, w, h, performance.now() / LOOP); g.drawImage(cut, (f.width - w) / 2, (f.height - h) / 2, w, h, 0, 0, w, h);
          sceneLayer.hidden = false; bad = 0;
        } catch (e) { console.error(e); if (++bad > 5) { canCut = false; scene = null; syncSceneUi(); break; } }
        if (++frames === 40) { const fps = 40000 / (performance.now() - t0); sceneLayer.dataset.fps = fps.toFixed(1); $('#bgNote').textContent = fps < 7 ? 'ภาพสดอาจกระตุก แต่รูปที่ได้คมปกติ' : ''; }
        await new Promise(requestAnimationFrame);
      }
    } finally { looping = false; sceneLayer.hidden = true; }
  }
  /** ตัดฉากเฉพาะเมื่อเลือกฉาก และทำครั้งเดียวต่อภาพ */
  async function ensureCut(list, tell) {
    if (!scene) return;
    let n = 0; for (const s of list) { if (!s.cut) { tell?.(++n); s.cut = await cutout(s.raw); } }
  }
  const look = p => ({ scene, filter, p });
  /** only = ถ่ายซ่อมเฉพาะท่านั้น (เก็บท่าอื่นและสติกเกอร์ไว้) */
  async function shoot(only) {
    if (!['ready', 'decorate'].includes(phase)) return;
    const fix = Number.isInteger(only) && phase === 'decorate' && shots.length > only, keep = fix ? editor.stickers : null;
    if (!stream?.active) { try { await startCamera(); } catch (e) { return ui(fix ? 'decorate' : 'error', `เปิดกล้องไม่ได้ (${e.name}) ตรวจการอนุญาตและสายกล้อง`); } }
    const mine = ++run, n = layoutOf(tpl).slots.length; result = null; if (!fix) { shots = []; bursts = []; }
    $('#thumbs').replaceChildren();
    ui('shooting'); publishState({ step: 'shooting' }); liveLoop();
    for (let i = fix ? only : 0; i < (fix ? only + 1 : n); i++) {
      showPose(i);
      for (let c = CONFIG.countdown + (i === 0 || fix ? 2 : 0); c > 0; c--) {
        $('#count3').textContent = c; beep(c === 1); $('#msg').textContent = `ท่าที่ ${i + 1}/${n}`;
        await sleep(1000); if (mine !== run) return;
      }
      $('#count3').textContent = '';
      if (!stream?.active || !video.videoWidth) return fix ? decorate(keep, 'สัญญาณกล้องหลุด ใช้รูปเดิมให้ก่อน ตรวจสายกล้องแล้วลองใหม่') : ui('error', 'สัญญาณกล้องหลุด ตรวจสายแล้วลองใหม่');
      shots[i] = snap(1600, i); shutter();
      $('#flash').classList.remove('go'); void $('#flash').offsetWidth; $('#flash').classList.add('go');
      $('#flash').onanimationend = () => $('#flash').classList.remove('go');
      const b = [];   // เฟรมต่อเนื่องสำหรับ GIF
      for (let k = 0; k < 4; k++) { b.push(snap(640, i)); await sleep(150); }
      if (mine !== run) return;
      bursts[i] = b;
      const th = new Image(); th.src = b[0].raw.toDataURL('image/jpeg', .6); $('#thumbs').append(th);
    }
    if (mine !== run) return;
    layer.hidden = true;
    await decorate(keep);
  }
  let baseTheme = '';
  async function decorate(keep, note = '') {
    ui('decorate', note);
    publishState({ step: 'review' });
    editor = createEditor($('#editor'), tpl, keep || tpl.stickers || [], () => { bumpIdle(); rebase(); });
    syncSceneUi(); showFilters(); showFix(); decTab('look');
    baseTheme = null; const first = rebase();
    showPalette();
    themeButtons($('#themes'), tpl, () => editor, () => rebase());
    await first;
    if (remoteUid && phase === 'decorate') $('#msg').textContent = 'แต่งบนจอนี้ หรือบนมือถือที่สั่งถ่ายก็ได้';
  }
  function decTab(k) { $('#decor').dataset.tab = k; $('#decTabs').querySelectorAll('button').forEach(b => b.setAttribute('aria-selected', b.dataset.tab === k)); $('#decor aside').scrollTop = 0; markScene($('#bgPick'), scene?.id || ''); }
  $('#decTabs').onclick = e => { const k = e.target.dataset.tab; if (k) decTab(k); };
  function showFilters() {
    $('#filters').replaceChildren(...FILTERS.map(f => {
      const b = document.createElement('button'); b.type = 'button'; b.setAttribute('aria-pressed', f.id === filter);
      const src = bursts[0]?.[0]?.raw, c = Object.assign(document.createElement('canvas'), { width: 96, height: 96 });
      if (src) { const g = c.getContext('2d'), s = Math.min(src.width, src.height); g.filter = filterCss(f.id); g.drawImage(src, (src.width - s) / 2, (src.height - s) / 2, s, s, 0, 0, 96, 96); }
      const t = document.createElement('span'); t.textContent = f.name; b.append(c, t);
      b.onclick = () => { filter = f.id; showFilters(); baseTheme = null; rebase(); }; return b;
    }));
  }
  function showFix() {   // รอบที่สั่งจากมือถือ ใช้ปุ่มถ่ายใหม่ทั้งหมด (สติกเกอร์อยู่บนมือถือ)
    $('#fixBox').hidden = !!remoteUid || shots.length < 2;
    $('#fixShots').replaceChildren(...bursts.map((b, i) => {
      const x = document.createElement('button'); x.type = 'button'; x.title = `ถ่ายท่าที่ ${i + 1} ใหม่`; x.ariaLabel = x.title;
      const im = new Image(); im.alt = ''; im.src = b[0].raw.toDataURL('image/jpeg', .6); const t = document.createElement('span'); t.textContent = `↻ ท่า ${i + 1}`;
      x.append(im, t); x.onclick = () => shoot(i); return x;
    }));
  }
  /** วาดพื้น+รูปใหม่เมื่อสีกรอบ ฉาก หรือโทนภาพเปลี่ยน แล้วส่งภาพร่างให้มือถือ */
  let baseJob = 0;
  async function rebase() {
    if (!editor || phase !== 'decorate') return;
    const st = editor.stickers, key = tpl.themed ? (themeOf(st, await loadThemes())?.id || '') : '';
    $('#themes')._mark?.();
    if (key === baseTheme) return; baseTheme = key;
    const L = layoutOf(tpl), mine = run, job = ++baseJob, stale = () => mine !== run || job !== baseJob || !editor;
    let photos;
    try {
      await ensureCut(shots, i => { if (!stale()) $('#msg').textContent = `กำลังใส่ฉากหลัง ${i}/${shots.length}...`; });
      if (stale()) return;
      photos = await Promise.all(shots.map(s => flatten(s, look(0))));
    } catch (e) {
      console.error(e); if (stale()) return;
      scene = null; syncSceneUi(); $('#msg').textContent = 'ใส่ฉากหลังไม่สำเร็จ ใช้ฉากจริงให้แทน';
      photos = await Promise.all(shots.map(s => flatten(s, look(0))));
    }
    if (stale()) return;
    if ($('#msg').textContent.startsWith('กำลังใส่ฉากหลัง')) $('#msg').textContent = '';
    const c = await render(tpl, photos, st, Math.min(1, 1100 / L.height), { withStickers: false });
    if (stale()) return;
    editor.setBase(c.toDataURL('image/jpeg', .9));
    if (!remoteUid) return;
    try {   // ส่งภาพร่างให้คนที่สั่งจากมือถือแต่งต่อได้
      const small = await render(tpl, photos, st, Math.min(1, 900 / L.height), { withStickers: false });
      const old = draftPath, d = await api.uploadDraft(token, await new Promise(r => small.toBlob(r, 'image/jpeg', .82)));
      draftPath = d.path; if (old && old !== d.path) api.deleteDraft(old);
      if (phase === 'decorate') publishState({ step: 'review', draftUrl: d.url, templateId: tpl.id });
      else { api.deleteDraft(draftPath); draftPath = ''; }
    } catch (e) { console.error('ส่งภาพร่างไม่สำเร็จ', e); }
  }
  function showPalette() { paletteButtons($('#palette'), [...library, ...shown(builtin, hidden)], src => editor?.add(src), list => editor?.addMany(list)); }
  editTools($('#edTools'), () => editor);
  /** รับเฉพาะสติกเกอร์ที่มีในคลังหรือในแบบ และตัวเลขอยู่ในช่วงที่ถูกต้อง */
  function cleanStickers(list) {
    if (!Array.isArray(list)) return null;
    const ok = new Set([...library, ...builtin, ...(tpl?.stickers || []), ...themeLogos].map(s => s.src));
    const num = (v, a, b, d) => Number.isFinite(v) ? Math.min(b, Math.max(a, v)) : d;
    return list.slice(0, 40).filter(s => s && ok.has(s.src))
      .map(s => ({ src: s.src, x: num(s.x, 0, 1, .5), y: num(s.y, 0, 1, .5), s: num(s.s, .03, 1.2, .2), r: num(s.r, -3600, 3600, 0) }));
  }
  async function confirmShot() {
    if (phase !== 'decorate') return;
    const mine = run, stickers = editor.stickers;
    ui('processing', 'กำลังจัดแฟ้มคดี...');
    try {
      await ensureCut(shots);
      const photos = await Promise.all(shots.map(s => flatten(s, look(0))));
      const png = await toBlob(await render(tpl, photos, stickers));
      let gif;   // GIF พลาดต้องไม่ทำให้รูปหลักหาย
      try { const all = bursts.flat(); await ensureCut(all, i => { $('#msg').textContent = `กำลังทำภาพเคลื่อนไหว ${i}/${all.length}...`; }); gif = await makeGIF(tpl, bursts, stickers, look(0)); }
      catch (e) { console.error('GIF แบบมีฉากไม่สำเร็จ ใช้แบบธรรมดา', e); gif = await makeGIF(tpl, bursts.map(b => b.slice(0, 1)), stickers, { filter }); }
      if (mine !== run) return;
      const L = layoutOf(tpl), small = await render(tpl, photos, stickers, 480 / Math.max(L.width, L.height));
      const thumb = await new Promise(r => small.toBlob(r, 'image/jpeg', .82));
      const now = new Date(), two = v => String(v).padStart(2, '0');
      const meta = { tpl: tpl.id, color: tpl.themed ? themeOf(stickers, await loadThemes())?.id : '', scene: scene?.id, filter, person: person?.id, via: remoteUid ? 'phone' : 'booth',
        hour: `${now.getFullYear()}-${two(now.getMonth() + 1)}-${two(now.getDate())} ${two(now.getHours())}` };
      result = { id: uid(), png, gif, thumb, meta }; lastPhotoAt = Date.now();
    } catch (e) { console.error(e); return ui('decorate', 'ประมวลผลภาพไม่สำเร็จ ลองกดยืนยันอีกครั้ง'); }
    // เก็บลงเครื่องก่อน (เร็ว) แล้วโชว์หน้าเสร็จทันที ส่งขึ้นบอร์ดเบื้องหลัง ถ้าส่งไม่สำเร็จจะลองใหม่เองทุก 20 วินาที
    let queued = true;
    try { await outbox.enqueue(result); } catch (e) { console.error(e); queued = false; await publishOne(result.id, result.png, result.gif, result.thumb, result.meta).catch(console.error); }
    api.deleteDraft(draftPath); draftPath = '';
    drawQR($('#doneQrPng'), viewUrl(result.id, 'png')); drawQR($('#doneQrGif'), viewUrl(result.id, 'gif'));
    URL.revokeObjectURL($('#doneImg').src); $('#doneImg').src = URL.createObjectURL(scene ? result.gif : result.png);
    $('#doneNote').textContent = queued ? 'กำลังปักรูปขึ้นบอร์ดเบื้องหลัง สแกนเก็บรูปได้เลย ถ้าเน็ตช้า รูปจะขึ้นเองภายหลัง' : '';
    ui('done');
    api.setState({ status: 'busy', step: 'done', lastSessionId: result.id }).catch(console.error);
    if (queued) { refreshOutbox(); flushOutbox(); } else api.prune().catch(e => console.error('FIFO จะลองใหม่รอบหน้า', e));
  }
  async function refreshOutbox() {
    const n = (await outbox.pending()).length;
    $('#outbox').hidden = !n; $('#outbox').textContent = `รอส่ง ${n} รูป`; report({ pending: n });
  }
  async function publishOne(id, png, gif, thumb, meta) {
    await withTimeout(api.publish(id, png, gif, thumb), 45000);
    if (meta) api.addStats(meta).catch(console.error);   // นับเมื่อส่งสำเร็จเท่านั้น รูปเดียวไม่ถูกนับซ้ำ
  }
  let checking = false;
  async function flushOutbox() {
    if (checking || !navigator.onLine || !(await outbox.pending()).length) return refreshOutbox();
    checking = true; let ok; try { ok = await api.reachable(); } finally { checking = false; }
    if (!ok) return;   // ต่อ Wi-Fi แต่ไม่มีเน็ต: อย่าเพิ่งส่ง ไม่งั้นไฟล์ค้างในคิวของ SDK ซ้ำ ๆ
    const n = await outbox.flush(publishOne);
    if (n) api.prune().catch(console.error);
    refreshOutbox();
  }
  async function close() {
    if (['uploading', 'processing', 'idle'].includes(phase)) return;
    const wasDone = phase === 'done';
    run++; phase = 'idle'; dlg.dataset.phase = 'idle'; clearTimeout(idleTimer); $('#count3').textContent = '';
    dlg.close(); dropWaiting(); result = null; shots = []; bursts = []; editor = null; remoteUid = ''; person = null; scene = null; filter = ''; layer.hidden = true; sceneLayer.hidden = true;
    $('#doneNote').textContent = '';
    api.deleteDraft(draftPath); draftPath = '';
    try { await newToken(); } catch (e) { console.error(e); }
    publishState(wasDone ? { draftUrl: '' } : { step: 'cancelled', draftUrl: '' });
  }

  $('#tapHint').onclick = () => open();
  $('#startBtn').onclick = () => shoot();
  const hasPhotos = () => phase === 'decorate' && shots.length > 0;
  const sure = (title, yes) => hasPhotos() ? ask(title, 'รูปที่ถ่ายและของตกแต่งที่วางไว้จะหายทั้งหมด', yes) : Promise.resolve(true);
  $('#retakeBtn').onclick = async () => { if (await sure('ถ่ายใหม่ทั้งหมด?', 'ใช่ ถ่ายใหม่')) shoot(); };
  $('#confirmBtn').onclick = confirmShot;
  $('#backBtn').onclick = async () => {
    if (!await sure('เปลี่ยนแบบรูป?', 'ใช่ เปลี่ยนแบบ')) return;
    run++; person = null; scene = null; filter = ''; layer.hidden = true;
    ui('choose'); showChooser(); publishState({ step: 'choose' });
  };
  const safeClose = async () => { if (phase === 'done' || await sure('ยกเลิกรอบนี้?', 'ใช่ ยกเลิกและลบรูป')) close(); };
  $('#cancelBtn').onclick = safeClose; $('#finishBtn').onclick = close;
  dlg.addEventListener('cancel', e => { e.preventDefault(); safeClose(); });
  dlg.addEventListener('close', () => { if (phase !== 'idle') dlg.showModal(); });   // Chrome ปิดหน้าต่างเองเมื่อกด Esc ซ้ำ ทำให้บูธค้าง
  // เมนูผู้ดูแล: กดค้างที่ชื่อบูธ 1 วินาที (หรือกดปุ่ม S)
  let pressT, navT;
  const showStaff = () => { $('header').classList.add('staff'); clearTimeout(navT); navT = setTimeout(() => $('header').classList.remove('staff'), 15000); };
  $('#title').addEventListener('pointerdown', () => { pressT = setTimeout(showStaff, 1000); });
  ['pointerup', 'pointerleave', 'pointercancel'].forEach(ev => $('#title').addEventListener(ev, () => clearTimeout(pressT)));
  addEventListener('keydown', e => { if (e.key.toLowerCase() === 's' && phase === 'idle') showStaff(); });
  $('#fullBtn').onclick = () => document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen();
  $('#gearBtn').onclick = () => { $('#soundChk').checked = soundOn(); $('#setDlg').showModal(); };
  $('#soundChk').onchange = e => setSound(e.target.checked);
  $('#camSelect').onchange = async e => {
    deviceId = e.target.value; localStorage.setItem('cam', deviceId);
    stream?.getTracks().forEach(t => t.stop()); stream = null; await startCamera().catch(console.error);
  };

  let started = false;
  async function startBooth() {
    if (started) return;
    await newToken();   // ตอนเน็ตหลุดจะรออยู่ตรงนี้จนเน็ตกลับ ระหว่างนั้นถ่ายที่จอได้ปกติ
    started = true;
    await api.setState({ status: 'idle', step: 'ready', requestUid: '', lastSessionId: '' });
    api.onCommand(async cmd => {
      if (cmd.token !== token) return;
      const action = cmd.action || 'shoot';
      if (action === 'shoot') {
        if (phase !== 'idle') return;
        const [tid, pid, sid] = String(cmd.templateId || '').split('~');
        const id = (active().some(t => t.id === tid) ? tid : active()[0]?.id) + (pid !== undefined ? '~' + pid : '') + (sid ? '~' + sid : '');
        if (await open(id, cmd.uid, cmd.stickers) && phase === 'ready') shoot();
        return;
      }
      if (!remoteUid || cmd.uid !== remoteUid || phase !== 'decorate' || !editor) return;  // สั่งได้เฉพาะคนที่เริ่มรอบนี้
      const list = cleanStickers(cmd.stickers);
      if (list) { editor.stickers = list; rebase(); }
      if (action === 'confirm') confirmShot();
      else if (action === 'retake') shoot();
    });
    report({ since: Date.now(), swReady: health.swReady || false });
    setInterval(() => { report(); publishState({ health }); api.touch(token).catch(console.error); }, 30000);
    api.prune().catch(console.error);
    flushOutbox();
    setInterval(flushOutbox, 20000);
    addEventListener('online', flushOutbox);
  }
  /** ส่วนที่ไม่ต้องใช้เน็ต: ทำได้ทันทีที่เปิดหน้า */
  function startLocal() {
    refreshOutbox().catch(console.error);
    startCamera().catch(() => {});
    navigator.storage?.persist?.().catch(() => {});   // ขอไม่ให้เบราว์เซอร์ลบคิวรอส่งเอง
    navigator.serviceWorker?.register('sw.js').then(() => navigator.serviceWorker.ready).then(r => {
      navigator.serviceWorker.addEventListener('message', e => { if (e.data?.type === 'warm') report({ swReady: e.data.ok }); });
      r.active.postMessage({ type: 'warm' });
    }).catch(e => console.warn('เปิดแบบออฟไลน์ไม่ได้', e));
    const awake = () => { if (document.visibilityState === 'visible') navigator.wakeLock?.request('screen').catch(() => {}); };
    awake(); document.addEventListener('visibilitychange', awake);   // สลับหน้าจอแล้วกลับมา ต้องขอใหม่ ไม่งั้นจอดับ
  }
  // เครื่องบูธไม่ต้องล็อกอิน: เข้าแบบไม่ระบุตัวตนแล้วจับคู่เอง (หน้าหลังบ้าน ?admin ยังต้องล็อกอิน)
  const pair = $('#pairDlg'); startLocal();
  for (;;) {
    try { await api.kioskSignIn(); await startBooth(); pair.close(); break; }
    catch (err) {
      console.error(err); started = false;
      if (!pair.open) pair.showModal();
      await sleep(10000);
    }
  }
}

/* ================= หน้ามือถือ (รีโมตชัตเตอร์ + แต่งสติกเกอร์) ================= */
async function phone(token) {
  $('#phone').hidden = false;
  const btn = $('#shutter'), status = $('#pStatus');
  let me, state, sent = false, mineSeen = false, finished = false, timer, templates = [], chosen, chosenTheme, people = [], chosenPerson = '', chosenScene = '', scenesOff = false, seen = 0, stamp = 0, library = [], editor, draftKey = '', syncT;
  const builtin = await getBuiltinStickers();
  let hidden = [];
  try { me = await api.phoneSignIn(); }
  catch (e) { console.error(e); status.textContent = 'เชื่อมต่อไม่ได้ ตรวจเน็ตแล้วสแกนใหม่'; return; }
  api.watchSettings(v => { setStickerConfig(v); people = readyPeople(v); scenesOff = !!v.scenesOff; if (!editor) drawCards(); hidden = v.hiddenStickers || []; if (editor) paletteButtons($('#pPalette'), [...library, ...shown(builtin, hidden)], src => editor.add(src), list => editor.addMany(list)); });
  api.watchStickers(l => { library = l; if (editor) paletteButtons($('#pPalette'), [...library, ...shown(builtin, hidden)], src => editor.add(src), list => editor.addMany(list)); });
  api.watchTemplates(list => {
    templates = list.filter(t => !t.hidden);
    if (!templates.some(t => t.id === chosen)) chosen = templates[0]?.id;
    drawCards(); render_();
  });
  function drawCards() {
    $('#pChoose').hidden = $('#pShoot').hidden = sent || finished;
    $('#pChosen').textContent = templates.find(t => t.id === chosen)?.name ? `· ${templates.find(t => t.id === chosen).name}` : '';
    templateCards($('#pCards'), templates, t => { chosen = t.id; drawCards(); render_(); }, chosen);
    const t = templates.find(x => x.id === chosen), box = $('#pColorBox');
    box.hidden = !t?.themed || sent || finished;
    const pb = $('#pPersonBox'); pb.hidden = !people.length || sent || finished;
    $('#pPersonNo').textContent = box.hidden ? '2' : '3';
    const sb = $('#pSceneBox'); sb.hidden = scenesOff || sent || finished; if (scenesOff) chosenScene = '';
    $('#pSceneNo').textContent = 2 + !box.hidden + !pb.hidden; $('#pShootNo').textContent = 2 + !box.hidden + !pb.hidden + !scenesOff;
    if (!sb.hidden && !$('#pScenes').childElementCount) sceneStrip($('#pScenes'), chosenScene, id => { chosenScene = id; markScene($('#pScenes'), id); });
    if (!pb.hidden) { if (!people.some(p => p.id === chosenPerson)) chosenPerson = ''; personCards($('#pPeople'), people, id => { chosenPerson = id; drawCards(); }, chosenPerson); }
    if (!box.hidden) loadThemes().then(d => {
      if (!d.themes.some(x => x.id === chosenTheme)) chosenTheme = d.default;
      colorCards($('#pColors'), t, (v, th) => { chosenTheme = th.id; drawCards(); }, chosenTheme);
    });
  }
  const send = payload => api.sendCommand(token, payload).catch(e => { console.error(e); status.textContent = 'ส่งคำสั่งไม่สำเร็จ ตรวจเน็ตแล้วลองอีกครั้ง'; throw e; });
  const STEP = { choose: 'บูธกำลังเตรียมกล้อง', ready: 'เตรียมตัว มองกล้องที่บูธ', shooting: 'กำลังถ่าย มองกล้องไว้!', review: 'แต่งสติกเกอร์ได้ที่นี่ หรือที่จอบูธ', uploading: 'กำลังปักขึ้นบอร์ด...' };

  function showDecor() {
    const t = templates.find(x => x.id === state.templateId) || templates.find(x => x.id === chosen);
    const key = state.draftUrl;
    if (!t || !key || key === draftKey) return;
    if (editor && !$('#pDecor').hidden) {   // ภาพร่างใหม่ของรอบเดิม (เช่น เปลี่ยนสีกรอบ) เปลี่ยนแค่พื้น
      draftKey = key; api.draftSrc(token, key).then(u => { if (draftKey === key) editor?.setBase(u); }).catch(console.error); return;
    }
    draftKey = key; $('#pDecor').hidden = false;
    editor = createEditor($('#pEditor'), t, t.stickers || [], list => {
      clearTimeout(syncT); syncT = setTimeout(() => send({ action: 'sync', stickers: list }).catch(() => {}), 700);
    });
    api.draftSrc(token, key).then(u => { if (draftKey === key) editor?.setBase(u); }).catch(e => { console.error(e); status.textContent = 'โหลดภาพร่างไม่ได้ แต่งที่จอบูธแทนได้'; });
    paletteButtons($('#pPalette'), [...library, ...shown(builtin, hidden)], src => editor.add(src), list => editor.addMany(list));
    editTools($('#pTools'), () => editor);
    themeButtons($('#pThemes'), t, () => editor, list => send({ action: 'sync', stickers: list }).catch(() => {}));
    $('#pConfirm').disabled = $('#pRetake').disabled = false;
  }
  function hideDecor() { $('#pDecor').hidden = true; editor = null; draftKey = ''; clearTimeout(syncT); }
  $('#pConfirm').onclick = async () => {
    clearTimeout(syncT); $('#pConfirm').disabled = $('#pRetake').disabled = true;
    try { await send({ action: 'confirm', stickers: editor.stickers }); status.textContent = 'ส่งแล้ว กำลังปักขึ้นบอร์ด...'; }
    catch { $('#pConfirm').disabled = $('#pRetake').disabled = false; }
  };
  $('#pRetake').onclick = async () => {
    if (!await ask('ถ่ายใหม่ทั้งหมด?', 'รูปที่ถ่ายและของตกแต่งที่วางไว้จะหายทั้งหมด', 'ใช่ ถ่ายใหม่')) return;
    $('#pConfirm').disabled = $('#pRetake').disabled = true;
    try { await send({ action: 'retake' }); hideDecor(); } catch { $('#pConfirm').disabled = $('#pRetake').disabled = false; }
  };

  function render_() {
    if (finished) return;
    // จับเวลาจากตอนที่ได้รับสัญญาณ ไม่เทียบนาฬิกามือถือกับเซิร์ฟเวอร์ตรง ๆ (มือถือเวลาเพี้ยนจะขึ้นว่าบูธออฟไลน์)
    const online = state && Date.now() - seen < 90000;
    const mine = sent && state?.requestUid === me;
    if (mine) { mineSeen = true; clearTimeout(timer); }
    if (mine && state.step === 'done' && state.lastSessionId) { finished = true; hideDecor(); $('#pChoose').hidden = true; return showResult(state.lastSessionId); }
    if (mineSeen && (!mine || state.step === 'cancelled')) { finished = true; hideDecor(); $('#pShoot').hidden = true; $('#pChoose').hidden = true; status.textContent = 'รอบนี้จบแล้ว สแกน QR ที่บูธใหม่เพื่อถ่ายอีกครั้ง'; return; }
    if (mine && state.step === 'review' && state.draftUrl) showDecor();
    if (mine && state.step !== 'review') hideDecor();
    btn.disabled = !online || sent || state.status !== 'idle' || !chosen;
    status.textContent = mine ? (STEP[state.step] || '') : sent ? 'ส่งคำสั่งแล้ว รอบูธตอบรับ...' : !online ? 'บูธยังไม่ออนไลน์' : state.status !== 'idle' ? 'มีคนใช้บูธอยู่ รอสักครู่' : 'เลือกแบบ ยืนหน้ากล้อง แล้วกดปุ่ม';
  }
  api.watchState(s => {
    if (s && s.updatedAt !== stamp) { const first = !stamp; stamp = s.updatedAt; if (!first || Math.abs(Date.now() - stamp) < 15 * 60000) seen = Date.now(); }
    state = s; render_();
  });
  setInterval(render_, 5000); render_();
  btn.onclick = async () => {
    sent = true; drawCards(); render_();
    const fail = () => { if (mineSeen) return; sent = false; drawCards(); render_(); status.textContent = 'บูธไม่รับคำสั่ง QR อาจหมดอายุ ให้สแกนใหม่'; };
    timer = setTimeout(fail, 12000);
    const t = templates.find(x => x.id === chosen), d = await loadThemes(), th = d.themes.find(x => x.id === chosenTheme);
    const extra = t?.themed && th ? { stickers: applyTheme(t.stickers || [], th, d, t.preset) } : {};
    const tid = people.length || chosenScene ? `${chosen}~${chosenPerson}${chosenScene ? '~' + chosenScene : ''}` : chosen;
    try { await send({ action: 'shoot', templateId: tid, ...extra }); } catch { clearTimeout(timer); fail(); }
  };
  async function showResult(id) {
    $('#pShoot').hidden = true; status.textContent = 'ปิดคดีแล้ว! โหลดรูปเก็บไว้ได้เลย';
    await renderResult($('#pResult'), id);
  }
}

/** แสดงผลลัพธ์ ถ้ายังไม่พร้อม (เช่นบูธรอเน็ต) จะลองใหม่ทุก 10 วินาที นานสุด 15 นาที */
async function renderResult(box, id, only) {
  box.hidden = false;
  for (let i = 0; i < 90; i++) {
    const item = await api.getPhoto(id).catch(() => null);
    if (item) {
      box.replaceChildren($('#resultTpl').content.cloneNode(true));
      box.querySelector('.big').src = item.pngUrl;
      box.querySelector('.anim').src = item.gifUrl;
      wireDownloads(box, item); setupFanLinks();
      if (only === 'png' || only === 'gif') {   // สแกนจาก QR เฉพาะไฟล์: แสดงไฟล์นั้นอย่างเดียวแล้วโหลดให้ทันที
        box.querySelector('.big').src = only === 'gif' ? item.gifUrl : item.pngUrl;
        box.querySelector('.gifbox').remove();
        box.querySelector(`[data-dl=${only === 'gif' ? 'png' : 'gif'}]`).remove();
        const b = box.querySelector(`[data-dl=${only}]`); b.classList.add('primary'); b.textContent = only === 'gif' ? 'บันทึกภาพเคลื่อนไหว GIF' : 'บันทึกรูป PNG';
        const tip = document.createElement('p'); tip.className = 'hint'; tip.textContent = 'ถ้าไฟล์ไม่โหลดเอง กดปุ่มด้านบน หรือกดค้างที่รูปแล้วเลือกบันทึกรูปภาพ';
        b.parentElement.after(tip);
        setTimeout(() => b.click(), 600);
      }
      return;
    }
    box.innerHTML = '<p class="wait">กำลังรอรูปขึ้นระบบ... ถ้าบูธเน็ตหลุด รูปจะมาเองเมื่อเน็ตกลับ เปิดหน้านี้ค้างไว้ได้</p>';
    await sleep(10000);
  }
  box.innerHTML = '<p class="wait">ไม่พบแฟ้มนี้ อาจถูกลบเพราะหลุดจากรายการล่าสุดแล้ว</p>';
}

(async () => {
  setupFanLinks();
  await Promise.race([Promise.all(['600 40px "Playfair Display"', '400 40px "IBM Plex Sans Thai"', '600 40px "IBM Plex Sans Thai"'].map(f => document.fonts.load(f, 'Aก'))).catch(() => {}), sleep(3000)]);
  try { api = await createBackend(); }
  catch (e) { console.error(e); document.body.innerHTML = '<p style="padding:2rem;color:#fff">เชื่อมต่อระบบไม่ได้ ตรวจเน็ตและ config.js</p>'; return; }
  if (params.has('admin')) return (await import('./admin.js')).admin(api);
  if (params.has('remote')) return phone(params.get('remote'));
  if (params.has('view')) {
    $('#phone').hidden = false; $('#pShoot').hidden = true; $('#pChoose').hidden = true; $('#pStatus').textContent = { png: 'รูปของคุณ (PNG)', gif: 'ภาพเคลื่อนไหวของคุณ (GIF)' }[params.get('f')] || 'แฟ้มคดีของคุณ';
    return renderResult($('#pResult'), params.get('view'), params.get('f'));
  }
  return kiosk();
})();
