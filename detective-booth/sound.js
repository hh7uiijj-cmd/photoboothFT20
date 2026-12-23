// เสียงนับถอยหลังและชัตเตอร์ สร้างด้วยโค้ด ไม่มีไฟล์เสียง
let ctx; export const soundOn = () => localStorage.getItem('sound') !== 'off';
export const setSound = on => localStorage.setItem('sound', on ? 'on' : 'off');
function ac() { try { ctx ??= new AudioContext(); if (ctx.state === 'suspended') ctx.resume().catch(() => {}); return ctx.state === 'running' ? ctx : null; } catch { return null; } }
addEventListener('pointerdown', ac, { passive: true });
export function beep(high) {
  const c = soundOn() && ac(); if (!c) return; const o = c.createOscillator(), g = c.createGain(), t = c.currentTime;
  o.frequency.value = high ? 1180 : 780; g.gain.setValueAtTime(.0001, t); g.gain.exponentialRampToValueAtTime(.22, t + .012); g.gain.exponentialRampToValueAtTime(.0001, t + .16);
  o.connect(g).connect(c.destination); o.start(t); o.stop(t + .18);
}
export function shutter() {
  const c = soundOn() && ac(); if (!c) return; const t = c.currentTime;
  for (const [d, len, v] of [[0, .035, .5], [.075, .06, .35]]) {
    const n = Math.floor(c.sampleRate * len), b = c.createBuffer(1, n, c.sampleRate), a = b.getChannelData(0); for (let i = 0; i < n; i++) a[i] = (Math.random() * 2 - 1) * (1 - i / n) ** 2;
    const s = c.createBufferSource(), g = c.createGain(); s.buffer = b; g.gain.value = v; s.connect(g).connect(c.destination); s.start(t + d);
  }
}
