// คิวรอส่ง: เก็บไฟล์ไว้ในเครื่องเมื่อเน็ตหลุด แล้วส่งให้อัตโนมัติเมื่อเน็ตกลับ
const db = new Promise((ok, no) => {
  const r = indexedDB.open('booth-outbox', 1);
  r.onupgradeneeded = () => r.result.createObjectStore('q', { keyPath: 'id' });
  r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error);
});
const tx = async (mode, fn) => { const d = await db; return new Promise((ok, no) => {
  const t = d.transaction('q', mode), r = fn(t.objectStore('q'));
  t.oncomplete = () => ok(r?.result); t.onerror = () => no(t.error);
}); };
export const enqueue = item => tx('readwrite', s => s.put({ ...item, queuedAt: Date.now() }));
export const pending = async () => ((await tx('readonly', s => s.getAll())) || []).sort((a, b) => a.queuedAt - b.queuedAt);
export const done = id => tx('readwrite', s => s.delete(id));

/** ส่งทีละรายการตามลำดับ คืนจำนวนที่ส่งสำเร็จ รูปที่ส่งไม่ได้จะข้ามไปส่งรูปถัดไป (รูปเสียใบเดียวต้องไม่ขวางทั้งคิว) หยุดเมื่อพลาดติดกัน 2 รูปเพราะน่าจะเป็นที่เน็ต */
let flushing = null;
export function flush(publish) {
  flushing ??= (async () => {
    let n = 0, miss = 0;
    try {
      for (const it of await pending()) {
        try { await publish(it.id, it.png, it.gif, it.thumb, it.meta); } catch (e) { console.warn('ยังส่งไม่ได้', e); if (++miss >= 2 || !navigator.onLine) break; await enqueue(it); continue; }   // ใส่คิวใหม่ = ไปต่อท้าย
        await done(it.id); n++; miss = 0;
      }
    } finally { flushing = null; }
    return n;
  })();
  return flushing;
}
