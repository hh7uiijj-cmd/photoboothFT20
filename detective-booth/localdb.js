// ที่เก็บในเครื่อง: ค่าตั้งและไฟล์ที่เคยโหลดแล้ว ใช้เปิดบูธตอนเน็ตหลุด (คนละที่กับคิวรอส่งใน outbox.js)
const db = new Promise((ok, no) => {
  const r = indexedDB.open('booth-cache', 1);
  r.onupgradeneeded = () => r.result.createObjectStore('kv');
  r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error);
});
db.catch(() => {});
const tx = async (mode, fn) => { const d = await db; return new Promise((ok, no) => {
  const t = d.transaction('kv', mode), r = fn(t.objectStore('kv'));
  t.oncomplete = () => ok(r?.result); t.onerror = t.onabort = () => no(t.error);
}); };
/** อ่าน/เขียนไม่ได้ (เช่น โหมดไม่ระบุตัวตน) ถือว่าไม่มีของในเครื่อง ระบบหลักต้องทำงานต่อได้ */
export const get = k => tx('readonly', s => s.get(k)).catch(() => undefined);
export const set = (k, v) => tx('readwrite', s => s.put(v, k)).catch(e => console.warn('เก็บลงเครื่องไม่ได้', e));
