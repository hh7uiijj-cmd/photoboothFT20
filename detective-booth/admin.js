import { PRESETS } from './layouts.js';
import { render, layoutOf, guidePNG } from './compose.js';
import { createEditor } from './editor.js';
import { getBuiltinStickers, uid, isDemo } from './backend.js';
import { templateCards, paletteButtons, editTools, ask, shown } from './app.js';
import { setImg, resolveSrc } from './assets.js';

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
  let templates = [], library = [], hidden = [];
  const toast = (m, bad) => { const t = $('#toast'); t.textContent = m; t.className = bad ? 'bad show' : 'show'; clearTimeout(t._h); t._h = setTimeout(() => t.className = '', 3000); };
  const check = f => {
    if (!/^image\/(png|jpeg|webp)$/.test(f.type)) { toast(`${f.name}: ใช้ได้เฉพาะ PNG, JPG, WEBP`, true); return false; }
    if (f.size > MAX_MB * 1024 * 1024) { toast(`${f.name}: ใหญ่เกิน ${MAX_MB} MB`, true); return false; }
    return true;
  };
  const busy = async (btn, fn) => { btn.disabled = true; try { await fn(); } catch (e) { console.error(e); toast('ไม่สำเร็จ: ' + (e.code || e.message), true); } finally { btn.disabled = false; } };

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
    templates = list;
    templateCards($('#aTemplates'), list, t => edit(t));
    $('#aTemplates').querySelectorAll('.tcard').forEach((c, i) => list[i].hidden && c.classList.add('hiddenT'));
  });
  api.watchStickers(list => {
    library = list;
    $('#aStickers').replaceChildren(...list.map(s => {
      const d = document.createElement('div'); d.className = 'lib';
      const img = new Image(); setImg(img, s.src); img.alt = s.name || '';
      const del = document.createElement('button'); del.textContent = 'ลบ';
      del.onclick = () => confirm('ลบสติกเกอร์นี้? (แบบที่วางสติกเกอร์นี้ไว้แล้วจะไม่แสดงตัวนี้)') && busy(del, () => api.deleteSticker(s));
      d.append(img, del); return d;
    }));
    $('#aNoStickers').hidden = list.length > 0;
  });
  const drawBuiltin = () => $('#aBuiltin').replaceChildren(...builtin.map(b => {
    const off = hidden.includes(b.src), d = document.createElement('div'); d.className = 'lib' + (off ? ' off' : '');
    const img = new Image(); img.src = b.src; img.alt = b.name || '';
    const btn = document.createElement('button'); btn.textContent = off ? 'แสดง' : 'ซ่อน';
    btn.onclick = () => busy(btn, () => api.saveSettings({ hiddenStickers: off ? hidden.filter(x => x !== b.src) : [...hidden, b.src] }));
    d.append(img, btn); return d;
  }));
  api.watchSettings(s => {
    hidden = s.hiddenStickers || []; drawBuiltin();
    resolveSrc(s.boardImage).then(u => { $('#aBoard').style.backgroundImage = u ? `url("${u}")` : ''; }).catch(() => {});
    $('#aBoardRemove').hidden = !s.boardImage;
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
  $('#aBoardRemove').onclick = () => api.saveSettings({ boardImage: '' });
  $('#aNew').onclick = () => edit({ id: 'custom-' + uid(), name: 'แบบใหม่', preset: 'C', bg: '#efe6d2', stickers: [], order: templates.length + 1, isNew: true });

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
  function palette() { paletteButtons($('#tPalette'), [...library, ...shown(builtin, hidden)], src => editor.add(src)); }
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
