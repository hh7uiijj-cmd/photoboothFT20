import { PRESETS } from './layouts.js';
import { render, layoutOf, guidePNG, drawPerson } from './compose.js';
import { createEditor } from './editor.js';
import { getBuiltinStickers, uid, isDemo } from './backend.js';
import { templateCards, paletteButtons, editTools, ask, shown, setStickerConfig, allCats, catOf, previewUrl } from './app.js';
import { setImg, resolveSrc } from './assets.js';
import { loadThemes } from './themes.js';
import { SCENES } from './scenes.js';
import { FILTERS } from './compose.js';

const $ = s => document.querySelector(s);
const MAX_MB = 5;
const TEXTURES = [['', 'ไม่ใช้ (สีพื้น / รูปที่อัปเอง)'], ['assets/textures/manila.jpg', 'แฟ้มมะนิลา'], ['assets/textures/kraft.jpg', 'กระดาษคราฟต์'],
  ['assets/textures/cork.jpg', 'ไม้ก๊อก'], ['assets/textures/white-paper.jpg', 'กระดาษขาวเก่า'], ['assets/textures/cardboard.jpg', 'กระดาษลัง'],
  ['assets/textures/wood-dark.jpg', 'โต๊ะไม้เข้ม'], ['assets/textures/wood-red.jpg', 'ไม้มะฮอกกานี']];

export async function admin(api) {
  if (!api.isBoothSignedIn()) {
    const d = $('#loginDlg'); d.showModal(); d.addEventListener('cancel', e => e.preventDefault());
    await new Promise(ok => $('#loginForm').onsubmit = async e => {
      e.preventDefault(); const f = new FormData(e.target);
      try { await api.signInBooth(f.get('email'), f.get('password')); d.close(); ok(); }
      catch (err) { console.error(err); $('#loginErr').textContent = 'เข้าสู่ระบบไม่สำเร็จ'; }
    });
  }
  $('#admin').hidden = false;
  $('#aDemo').hidden = !isDemo;
  const builtin = await getBuiltinStickers();
  let templates = [], library = [], hidden = [], settings = {};
  const toast = (m, bad) => { const t = $('#toast'); t.textContent = m; t.className = bad ? 'bad show' : 'show'; clearTimeout(t._h); t._h = setTimeout(() => t.className = '', 3000); };
  const check = f => {
    if (!/^image\/(png|jpeg|webp)$/.test(f.type)) { toast(`${f.name}: ใช้ได้เฉพาะ PNG, JPG, WEBP`, true); return false; }
    if (f.size > MAX_MB * 1024 * 1024) { toast(`${f.name}: ใหญ่เกิน ${MAX_MB} MB`, true); return false; }
    return true;
  };
  const busy = async (btn, fn) => { btn.disabled = true; try { await fn(); } catch (e) { console.error(e); toast('ไม่สำเร็จ: ' + (e.code || e.message), true); } finally { btn.disabled = false; } };

  /* ---------- สถานะบูธ + สรุปยอด ---------- */
  let st = null, seen = 0, stamp = 0, usage = '', themeList = [];
  loadThemes().then(d => { themeList = d.themes; drawStats(); });
  const ago = ms => { const m = Math.round(ms / 60000); return m < 1 ? 'เมื่อสักครู่' : m < 60 ? `${m} นาทีที่แล้ว` : m < 1440 ? `${Math.floor(m / 60)} ชั่วโมง ${m % 60} นาทีที่แล้ว` : `${Math.floor(m / 1440)} วันที่แล้ว`; };
  function drawHealth() {
    const h = st?.health, on = st && (Date.now() - st.updatedAt < 90000 || (seen && Date.now() - seen < 90000));
    const last = h?.lastPhotoAt || 0, rows = [];
    rows.push([on ? 'ok' : 'bad', 'การเชื่อมต่อ', on ? 'ออนไลน์อยู่' : st?.updatedAt ? `ไม่มีสัญญาณ เห็นล่าสุด ${ago(Date.now() - st.updatedAt)}` : 'ยังไม่เคยเห็นบูธเปิด', on ? '' : 'เช็กเน็ตและหน้าเว็บที่เครื่องบูธ']);
    if (h) {
      const q = v => on ? v : 'idle';   // บูธหลุดอยู่ ค่าอื่นเป็นของเก่า ไม่ให้สีหลอก
      rows.push([q(h.cam ? 'ok' : 'bad'), 'กล้อง', h.cam ? 'พร้อม' : 'ไม่พบภาพจากกล้อง', h.cam ? '' : 'เช็กสายกล้องและสิทธิ์ใช้กล้องในเบราว์เซอร์']);
      rows.push([q(h.pending ? 'warn' : 'ok'), 'รูปค้างส่ง', h.pending ? `${h.pending} รูป` : 'ไม่มี', h.pending ? 'ส่งเองอัตโนมัติ ห้ามล้างข้อมูลเบราว์เซอร์ที่บูธ' : '']);
      rows.push([q({ ok: 'ok', off: 'idle' }[h.cut] || 'warn'), 'ฉากหลังเคลื่อนไหว', { ok: 'พร้อม', off: 'ปิดอยู่' }[h.cut] || 'กำลังโหลด', '']);
      rows.push([q(h.swReady ? 'ok' : 'warn'), 'เปิดได้ตอนเน็ตหลุด', h.swReady ? 'พร้อม' : 'กำลังเก็บไฟล์ลงเครื่อง', h.swReady ? '' : 'เปิดหน้าบูธทิ้งไว้ 1-2 นาทีตอนมีเน็ต']);
      rows.push(['idle', 'ถ่ายล่าสุด', last ? ago(Date.now() - last) : 'ยังไม่มีตั้งแต่เปิดเครื่องรอบนี้', '']);
    }
    if (usage) rows.push(['idle', 'พื้นที่', usage, '']);
    $('#aHealth').replaceChildren(...rows.map(([k, t, v, tip]) => {
      const d = document.createElement('div'); d.className = k; const a = document.createElement('dt'), b = document.createElement('dd'); a.textContent = t; b.textContent = v; d.append(a, b);
      if (tip) { const s = document.createElement('small'); s.textContent = tip; d.append(s); } return d;
    }));
  }
  /** แปลงตัวนับเป็นหมวดพร้อมชื่อที่อ่านรู้เรื่อง เรียงมากไปน้อย */
  function statGroups() {
    const s = st?.stats || {}, find = (list, id, none) => id === 'none' ? none : list.find(x => x.id === id)?.name || 'ที่ลบไปแล้ว';
    const g = (t, key, name, byKey) => { const rows = Object.entries(s[key] || {}); rows.sort(byKey ? (a, b) => a[0].localeCompare(b[0]) : (a, b) => b[1] - a[1]); return [t, rows.map(([k, n]) => [name(k), n])]; };
    return [g('แบบรูป', 'tpl', k => find(templates, k, '-')), g('สีกรอบ', 'color', k => find(themeList, k, 'ไม่มีชุดสี')), g('ฉากหลัง', 'scene', k => find(SCENES, k, 'ฉากจริง')), g('โทนภาพ', 'filter', k => find(FILTERS, k, 'ปกติ')),
      g('ถ่ายคู่กับ', 'person', k => find(settings.people || [], k, 'ถ่ายเอง')), g('สั่งถ่ายจาก', 'via', k => ({ phone: 'มือถือ', booth: 'จอบูธ' })[k] || k),
      g('ช่วงเวลา', 'hour', k => { const [d, h] = k.split(' '), [, m, day] = d.split('-'); return `${+day}/${+m} เวลา ${h}:00`; }, true)].filter(x => x[1].length);
  }
  function drawStats() {
    const total = st?.stats?.total || 0; $('#aNoStats').hidden = !!total; $('#aStatCsv').disabled = $('#aStatReset').disabled = !total;
    if (!total) return $('#aStats').replaceChildren();
    const head = document.createElement('p'); head.className = 'stat-total'; head.innerHTML = '<b></b> รอบ'; head.firstChild.textContent = total.toLocaleString();
    $('#aStats').replaceChildren(head, ...statGroups().map(([t, rows]) => {
      const d = document.createElement('div'), h = document.createElement('h3'), max = Math.max(...rows.map(r => r[1])); h.textContent = t;
      const ul = document.createElement('ul'); ul.append(...rows.map(([n, v]) => {
        const li = document.createElement('li'), a = document.createElement('span'), b = document.createElement('b'), i = document.createElement('i'); a.textContent = n; b.textContent = v; i.style.width = v / max * 100 + '%'; li.append(a, b, i); return li;
      })); d.append(h, ul); return d;
    }));
  }
  api.watchState(s => { if (s && s.updatedAt !== stamp) { if (stamp) seen = Date.now(); stamp = s.updatedAt; } st = s; drawHealth(); drawStats(); });
  setInterval(drawHealth, 10000); drawHealth(); drawStats();
  $('#aUsage').onclick = e => busy(e.target, async () => { const u = await api.usage(), mb = v => (v / 1048576).toFixed(0); usage = `ประมาณ ${mb(u.photos + u.assets)} MB จาก 1,024 MB ที่ใช้ฟรี (รูปบนบอร์ด ${mb(u.photos)} MB ไฟล์ดีไซน์ ${mb(u.assets)} MB)`; drawHealth(); });
  $('#aStatCsv').onclick = () => {
    const cell = v => `"${String(v).replace(/"/g, '""').replace(/^[=+\-@]/, "'$&")}"`;
    const csv = '\ufeff' + [['หมวด', 'รายการ', 'จำนวนรอบ'], ['รวม', 'ทั้งหมด', st.stats.total], ...statGroups().flatMap(([t, r]) => r.map(([n, v]) => [t, n, v]))].map(r => r.map(cell).join(',')).join('\r\n');
    const u = URL.createObjectURL(new Blob([csv], { type: 'text/csv' })); Object.assign(document.createElement('a'), { href: u, download: `photobooth-stats-${new Date().toISOString().slice(0, 10)}.csv` }).click(); setTimeout(() => URL.revokeObjectURL(u), 5000);
  };
  $('#aStatReset').onclick = async e => { if (await ask('เริ่มนับใหม่?', 'ยอดทั้งหมดจะเป็นศูนย์และกู้คืนไม่ได้ รูปบนบอร์ดไม่ถูกลบ', 'ใช่ เริ่มนับใหม่')) busy(e.target, async () => { await api.resetStats(); toast('เริ่มนับใหม่แล้ว'); }); };

  // รูปบนบอร์ด: ลบทีละรูปหรือทั้งหมด
  let boardPhotos = [];
  api.watchPhotos(items => {
    boardPhotos = items;
    $('#aNoPhotos').hidden = !!items.length; $('#aPhotosClear').hidden = !items.length;
    $('#aPhotos').replaceChildren(...items.map(it => {
      const d = document.createElement('div'); d.className = 'lib ph';
      const im = document.createElement('img'); im.src = it.thumbUrl; im.alt = 'รูปบนบอร์ด';
      const b = document.createElement('button'); b.textContent = 'ลบ';
      b.onclick = async () => {
        if (!await ask('ลบรูปนี้ออกจากบอร์ด?', 'ลบแล้วกู้คืนไม่ได้ (ลิงก์ของรูปนี้จะเปิดไม่ได้อีก)', 'ใช่ ลบ')) return;
        busy(b, async () => { await api.deletePhoto(it.id); toast('ลบรูปแล้ว'); });
      };
      d.append(im, b); return d;
    }));
  });
  $('#aPhotosClear').onclick = async e => {
    if (!boardPhotos.length || !await ask(`ลบรูปทั้ง ${boardPhotos.length} รูป?`, 'ลบแล้วกู้คืนไม่ได้', 'ใช่ ลบทั้งหมด')) return;
    busy(e.target, async () => { for (const it of [...boardPhotos]) await api.deletePhoto(it.id); toast('ลบรูปทั้งหมดแล้ว'); });
  };

  api.watchTemplates(list => {
    templates = list; drawStats();
    templateCards($('#aTemplates'), list, t => edit(t));
    $('#aTemplates').querySelectorAll('.tcard').forEach((c, i) => list[i].hidden && c.classList.add('hiddenT'));
  });
  /** เลือกหมวดของสติกเกอร์ */
  function catSelect(st) {
    const sel = document.createElement('select'); sel.className = 'catsel'; sel.ariaLabel = 'หมวด';
    sel.append(...allCats().map(c => new Option(c.name, c.id, false, c.id === catOf(st))));
    sel.onchange = () => busy(sel, () => api.saveSettings({ stickerCats: { ...(settings.stickerCats || {}), [st.src]: sel.value } }));
    return sel;
  }
  let drawMine = () => {};
  api.watchStickers(list => {
    library = list; 
    drawMine = () => $('#aStickers').replaceChildren(...list.map(s => {
      const d = document.createElement('div'); d.className = 'lib';
      const img = new Image(); setImg(img, s.src); img.alt = s.name || '';
      const del = document.createElement('button'); del.textContent = 'ลบ';
      del.onclick = () => confirm('ลบสติกเกอร์นี้? (แบบที่วางสติกเกอร์นี้ไว้แล้วจะไม่แสดงตัวนี้)') && busy(del, () => api.deleteSticker(s));
      d.append(img, catSelect(s), del); return d;
    }));
    drawMine(); drawCats();
    $('#aNoStickers').hidden = list.length > 0;
  });
  const drawBuiltin = () => $('#aBuiltin').replaceChildren(...builtin.map(b => {
    const off = hidden.includes(b.src), d = document.createElement('div'); d.className = 'lib' + (off ? ' off' : '');
    const img = new Image(); img.src = b.src; img.alt = b.name || '';
    const btn = document.createElement('button'); btn.textContent = off ? 'แสดง' : 'ซ่อน';
    btn.onclick = () => busy(btn, () => api.saveSettings({ hiddenStickers: off ? hidden.filter(x => x !== b.src) : [...hidden, b.src] }));
    d.append(img, catSelect(b), btn); return d;
  }));
  api.watchSettings(s => {
    settings = s; setStickerConfig(s);
    hidden = s.hiddenStickers || []; drawBuiltin(); drawMine(); drawCats(); drawRecipes(); drawPeople();
    resolveSrc(s.boardImage).then(u => { $('#aBoard').style.backgroundImage = u ? `url("${u}")` : ''; }).catch(() => {});
    $('#aBoardRemove').hidden = !s.boardImage;
    $('#aScenes').textContent = s.scenesOff ? 'ปิดอยู่ · กดเพื่อเปิด' : 'เปิดอยู่ · กดเพื่อปิด';
  });
  $('#aStickerFile').onchange = async e => {
    const files = [...e.target.files].filter(check); e.target.value = '';
    for (const [i, f] of files.entries()) { toast(`กำลังอัป ${i + 1}/${files.length}...`); await api.addSticker(f).catch(err => toast('อัปไม่สำเร็จ: ' + (err.code || err.message), true)); }
    if (files.length) toast('อัปสติกเกอร์แล้ว');
  };
  $('#aBoardFile').onchange = async e => {
    const f = e.target.files[0]; e.target.value = ''; if (!f || !check(f)) return;
    toast('กำลังอัป...'); const { url } = await api.uploadAsset(f); await api.saveSettings({ boardImage: url }); toast('เปลี่ยนพื้นบอร์ดแล้ว');
  };
  $('#aScenes').onclick = e => busy(e.target, () => api.saveSettings({ scenesOff: !settings.scenesOff }));
  $('#aBoardRemove').onclick = () => api.saveSettings({ boardImage: '' });
  $('#aNew').onclick = () => edit({ id: 'custom-' + uid(), name: 'แบบใหม่', preset: 'C', bg: '#efe6d2', stickers: [], order: templates.length + 1, isNew: true });

  /* ---------- หมวดสติกเกอร์ ---------- */
  const saveCats = list => api.saveSettings({ catList: list });
  function drawCats() {
    const list = allCats();
    $('#aCats').replaceChildren(...list.map((c, i) => {
      const d = document.createElement('div'); d.className = 'catchip';
      const btn = (t, label, fn, off) => { const b = document.createElement('button'); b.type = 'button'; b.textContent = t; b.ariaLabel = label; b.title = label; b.disabled = !!off; b.onclick = () => fn(b); return b; };
      const move = dir => b => { const l = [...list], j = i + dir; [l[i], l[j]] = [l[j], l[i]]; busy(b, () => saveCats(l)); };
      const n = document.createElement('span'); n.textContent = c.name;
      const k = document.createElement('small'); k.textContent = `${[...builtin, ...library].filter(x => catOf(x) === c.id).length} ชิ้น`;
      d.append(btn('◀', 'เลื่อนไปซ้าย', move(-1), i === 0), n, k,
        btn('เปลี่ยนชื่อ', 'เปลี่ยนชื่อหมวด', b => { const v = prompt('ชื่อหมวดใหม่', c.name)?.trim(); if (v) busy(b, () => saveCats(list.map(x => x.id === c.id ? { ...x, name: v } : x))); }),
        btn('ลบ', 'ลบหมวด', async b => {
          const to = list.find(x => x.id !== c.id);
          if (!await ask(`ลบหมวด "${c.name}"?`, `สติกเกอร์ในหมวดนี้จะย้ายไปอยู่หมวด "${to.name}"`, 'ใช่ ลบหมวด')) return;
          const map = { ...(settings.stickerCats || {}) };
          [...builtin, ...library].forEach(x => { if (catOf(x) === c.id) map[x.src] = to.id; });
          busy(b, () => api.saveSettings({ catList: list.filter(x => x.id !== c.id), stickerCats: map }));
        }, list.length <= 1),
        btn('▶', 'เลื่อนไปขวา', move(1), i === list.length - 1));
      return d;
    }));
  }
  $('#aCatForm').onsubmit = e => {
    e.preventDefault(); const name = $('#aCatName').value.trim(); if (!name) return;
    if (allCats().some(c => c.name === name)) return toast('มีหมวดชื่อนี้แล้ว', true);
    busy($('#aCatAdd'), async () => { await saveCats([...allCats(), { id: 'c' + uid().slice(0, 8), name }]); $('#aCatName').value = ''; toast('เพิ่มหมวดแล้ว เลือกหมวดให้สติกเกอร์ได้ที่ช่องเลือกใต้แต่ละชิ้น'); });
  };

  /* ---------- ถ่ายคู่กับคน (photoboothism): คนละ 3 ท่า ---------- */
  const POSES = 4;   // แบบที่มีมากสุด 4 ช่อง
  const savePeople = list => api.saveSettings({ people: list });
  function drawPeople() {
    const list = settings.people || [];
    $('#aNoPeople').hidden = list.length > 0;
    $('#aPeople').replaceChildren(...list.map((p, pi) => {
      const box = document.createElement('div'); box.className = 'person-row';
      const head = document.createElement('div'); head.className = 'row';
      const name = document.createElement('b'); name.textContent = p.name;
      const acts = document.createElement('span');
      const mk = (t, fn) => { const b = document.createElement('button'); b.type = 'button'; b.textContent = t; b.onclick = () => fn(b); return b; };
      const upd = (b, fn) => busy(b, () => savePeople(list.map((x, i) => i === pi ? fn(structuredClone(x)) : x)));
      acts.append(
        mk('◀', b => { if (pi) { const l = [...list]; [l[pi - 1], l[pi]] = [l[pi], l[pi - 1]]; busy(b, () => savePeople(l)); } }),
        mk('▶', b => { if (pi < list.length - 1) { const l = [...list]; [l[pi + 1], l[pi]] = [l[pi], l[pi + 1]]; busy(b, () => savePeople(l)); } }),
        mk('เปลี่ยนชื่อ', b => { const v = prompt('ชื่อ', p.name)?.trim(); if (v) upd(b, x => (x.name = v, x)); }),
        mk('ลบ', async b => { if (await ask(`ลบ "${p.name}"?`, 'รูปท่าทั้งหมดของคนนี้จะหายไป', 'ใช่ ลบ')) busy(b, () => savePeople(list.filter((_, i) => i !== pi))); }));
      head.append(name, acts);
      const grid = document.createElement('div'); grid.className = 'poses';
      for (let k = 0; k < POSES; k++) {
        const pose = p.poses?.[k] || {}, cell = document.createElement('div'); cell.className = 'pose';
        const prev = document.createElement('canvas'); prev.width = 400; prev.height = 300; prev.className = 'pose-prev';
        const g = prev.getContext('2d'); g.fillStyle = '#cfd6dc'; g.fillRect(0, 0, 400, 300);
        if (pose.src) drawPerson(prev, pose, 4 / 3); else { g.fillStyle = '#6b7a86'; g.font = '600 22px sans-serif'; g.textAlign = 'center'; g.fillText(`ท่าที่ ${k + 1} · ยังไม่มีรูป`, 200, 156); }
        const up = document.createElement('label'); up.className = 'btn'; up.textContent = pose.src ? 'เปลี่ยนรูป' : `อัปท่าที่ ${k + 1}`;
        const inp = document.createElement('input'); inp.type = 'file'; inp.accept = 'image/png,image/webp'; inp.hidden = true; up.append(inp);
        inp.onchange = async e => {
          const f = e.target.files[0]; e.target.value = ''; if (!f || !check(f)) return;
          toast('กำลังอัป...');
          try { const { url } = await api.uploadAsset(f, 1600); await savePeople(list.map((x, i) => { if (i !== pi) return x; const y = structuredClone(x); y.poses ??= []; y.poses[k] = { side: 'right', h: .85, ...(y.poses[k] || {}), src: url }; return y; })); toast('อัปแล้ว'); }
          catch (err) { console.error(err); toast('อัปไม่สำเร็จ', true); }
        };
        const side = document.createElement('select'); side.ariaLabel = 'ตำแหน่ง';
        side.append(...[['left', 'ชิดซ้าย'], ['center', 'ตรงกลาง'], ['right', 'ชิดขวา']].map(([v, l]) => new Option(l, v, false, (pose.side || 'right') === v)));
        side.disabled = !pose.src; side.onchange = () => upd(side, x => (x.poses[k].side = side.value, x));
        const size = document.createElement('input'); size.type = 'range'; size.min = 40; size.max = 100; size.value = Math.round((pose.h || .85) * 100); size.disabled = !pose.src; size.ariaLabel = 'ขนาด';
        size.onchange = () => upd(size, x => (x.poses[k].h = size.value / 100, x));
        const clr = mk('เอาออก', b => upd(b, x => (x.poses[k] = null, x))); clr.hidden = !pose.src;
        const ctl = document.createElement('div'); ctl.className = 'pose-ctl'; ctl.append(up, side, size, clr);
        cell.append(prev, ctl); grid.append(cell);
      }
      box.append(head, grid); return box;
    }));
  }
  $('#aPersonForm').onsubmit = e => {
    e.preventDefault(); const name = $('#aPersonName').value.trim(); if (!name) return;
    busy($('#aPersonAdd'), async () => { await savePeople([...(settings.people || []), { id: 'p' + uid().slice(0, 8), name, poses: [] }]); $('#aPersonName').value = ''; toast('เพิ่มแล้ว อัปรูปท่าได้เลย'); });
  };

  /* ---------- สูตรสำเร็จ (ชุดสติกเกอร์ที่แตะครั้งเดียวได้ทั้งชุด) ---------- */
  function drawRecipes() {
    const list = settings.recipes || [];
    $('#aNoRecipes').hidden = list.length > 0;
    $('#aRecipes').replaceChildren(...list.map(r => {
      const d = document.createElement('div'); d.className = 'lib rec';
      const img = new Image(); img.alt = ''; previewUrl({ preset: r.preset || 'C', bg: '#e9e4da', stickers: r.stickers }, 200).then(u => img.src = u);
      const n = document.createElement('b'); n.textContent = r.name;
      const ed = document.createElement('button'); ed.textContent = 'แก้'; ed.onclick = () => editRecipe(r);
      const del = document.createElement('button'); del.textContent = 'ลบ';
      del.onclick = async () => { if (await ask(`ลบสูตร "${r.name}"?`, 'ลบแล้วกู้คืนไม่ได้', 'ใช่ ลบ')) busy(del, () => api.saveSettings({ recipes: list.filter(x => x.id !== r.id) })); };
      const row = document.createElement('div'); row.className = 'btn2'; row.append(ed, del);
      d.append(img, n, row); return d;
    }));
  }
  const rDlg = $('#recDlg'); let rCur, rEditor;
  $('#rPreset').replaceChildren(...Object.values(PRESETS).map(p => new Option(`Layout ${p.key} — ${p.label}`, p.key)));
  async function rBase() {
    const t = { preset: rCur.preset, bg: '#e9e4da' }, L = layoutOf(t);
    rEditor.setBase((await render(t, null, [], 800 / L.height, { withStickers: false })).toDataURL());
  }
  function rMake() { rEditor = createEditor($('#rEditor'), { preset: rCur.preset }, rCur.stickers || []); rBase(); }
  function editRecipe(r) {
    rCur = structuredClone(r); $('#rName').value = rCur.name || ''; $('#rPreset').value = rCur.preset || 'C';
    $('#rTitle').textContent = r.isNew ? 'สร้างสูตรสำเร็จ' : `แก้สูตร: ${r.name}`;
    rMake(); paletteButtons($('#rPalette'), [...library, ...shown(builtin, hidden)], src => rEditor.add(src));
    editTools($('#rTools'), () => rEditor); rDlg.showModal();
  }
  $('#rPreset').onchange = () => { rCur.stickers = rEditor.stickers; rCur.preset = $('#rPreset').value; rMake(); };
  $('#aNewRecipe').onclick = () => editRecipe({ id: 'r' + uid().slice(0, 10), name: '', preset: 'C', stickers: [], isNew: true });
  $('#rCancel').onclick = () => rDlg.close();
  $('#rSave').onclick = () => {
    const name = $('#rName').value.trim(), stickers = rEditor.stickers;
    if (!name) return toast('ตั้งชื่อสูตรก่อน', true);
    if (!stickers.length) return toast('วางสติกเกอร์อย่างน้อย 1 ชิ้น', true);
    if (stickers.length > 20) return toast('สูตรหนึ่งวางได้ไม่เกิน 20 ชิ้น', true);
    const list = settings.recipes || [], rec = { id: rCur.id, name, preset: $('#rPreset').value, stickers };
    busy($('#rSave'), async () => {
      await api.saveSettings({ recipes: list.some(x => x.id === rec.id) ? list.map(x => x.id === rec.id ? rec : x) : [...list, rec] });
      toast('บันทึกสูตรแล้ว'); rDlg.close();
    });
  };

  /* ---------- หน้าต่างแก้ไขแบบ ---------- */
  const dlg = $('#tplDlg'), form = $('#tplForm'), F = form.elements;
  let cur, editor;
  $('#tTexture').replaceChildren(...TEXTURES.map(([v, l]) => new Option(l, v)));
  $('#tPreset').replaceChildren(...Object.values(PRESETS).map(p => new Option(`Layout ${p.key} — ${p.label}`, p.key)));

  async function refreshBase() {
    const L = layoutOf(cur);
    $('#tEditor').classList.toggle('wide', L.width > L.height);
    editor.setBase((await render(cur, null, [], 900 / L.height, { withStickers: false })).toDataURL());
    $('#tBgImgState').textContent = !cur.bgImage ? 'ไม่มี' : cur.bgImage.startsWith('assets/') ? 'ใช้พื้นผิวสำเร็จรูป' : 'มีรูปที่อัปเอง';
    F.texture.value = TEXTURES.some(([v]) => v === cur.bgImage) ? cur.bgImage : '';
    $('#tOverlayState').textContent = cur.overlay ? 'มีกรอบ PNG' : 'ไม่มี';
    $('#tBgImgRemove').hidden = !cur.bgImage; $('#tOverlayRemove').hidden = !cur.overlay;
  }
  function makeEditor() { editor = createEditor($('#tEditor'), cur, cur.stickers || []); }
  function palette() { paletteButtons($('#tPalette'), [...library, ...shown(builtin, hidden)], src => editor.add(src), list => editor.addMany(list)); }
  function edit(t) {
    cur = structuredClone(t);
    F.tname.value = cur.name || ''; F.preset.value = cur.preset; F.bg.value = cur.bg || '#efe6d2';
    F.order.value = cur.order ?? 1; F.hide.checked = !!cur.hidden; F.border.checked = !!cur.photoBorder; F.punch.checked = cur.punch !== false;
    F.texture.value = TEXTURES.some(([v]) => v === cur.bgImage) ? cur.bgImage : '';
    $('#tDelete').textContent = cur.builtin ? 'คืนค่าเริ่มต้น' : 'ลบแบบนี้';
    $('#tDelete').hidden = !!cur.isNew;
    $('#tDlgTitle').textContent = cur.isNew ? 'เพิ่มแบบใหม่' : `แก้ไข: ${cur.name}`;
    makeEditor(); palette(); refreshBase(); dlg.showModal();
  }
  F.preset.onchange = () => { cur.stickers = editor.stickers; cur.preset = F.preset.value; makeEditor(); refreshBase(); };
  F.bg.oninput = () => { cur.bg = F.bg.value; refreshBase(); };
  F.texture.onchange = () => { cur.bgImage = F.texture.value; refreshBase(); };
  F.punch.onchange = () => { cur.punch = F.punch.checked; refreshBase(); };
  F.border.onchange = () => { cur.photoBorder = F.border.checked; refreshBase(); };
  const upload = (input, key) => input.onchange = async e => {
    const f = e.target.files[0]; e.target.value = ''; if (!f || !check(f)) return;
    toast('กำลังอัป...');
    try { cur[key] = (await api.uploadAsset(f)).url; await refreshBase(); toast('อัปแล้ว (อย่าลืมกดบันทึก)'); }
    catch (err) { console.error(err); toast('อัปไม่สำเร็จ', true); }
  };
  upload($('#tBgImg'), 'bgImage'); upload($('#tOverlay'), 'overlay');
  $('#tBgImgRemove').onclick = () => { cur.bgImage = ''; refreshBase(); };
  $('#tOverlayRemove').onclick = () => { cur.overlay = ''; refreshBase(); };
  $('#tGuide').onclick = async () => {
    const u = URL.createObjectURL(await guidePNG(cur));
    Object.assign(document.createElement('a'), { href: u, download: `guide-layout-${cur.preset}.png` }).click();
    setTimeout(() => URL.revokeObjectURL(u), 5000);
  };
  editTools($('#tTools'), () => editor);
  form.onsubmit = e => {
    e.preventDefault();
    busy($('#tSave'), async () => {
      const { isNew, ...t } = cur;
      await api.saveTemplate({ ...t, name: F.tname.value.trim() || 'ไม่มีชื่อ', preset: F.preset.value, bg: F.bg.value,
        order: Number(F.order.value) || 1, hidden: F.hide.checked, photoBorder: F.border.checked, punch: F.punch.checked, stickers: editor.stickers,
        bgImage: cur.bgImage || '', overlay: cur.overlay || '' });
      toast('บันทึกแล้ว'); dlg.close();
    });
  };
  $('#tDelete').onclick = () => {
    if (!confirm(cur.builtin ? 'คืนค่าแบบนี้เป็นค่าเริ่มต้น?' : 'ลบแบบนี้ถาวร?')) return;
    busy($('#tDelete'), async () => { await api.deleteTemplate(cur.id); toast(cur.builtin ? 'คืนค่าแล้ว' : 'ลบแล้ว'); dlg.close(); });
  };
}
