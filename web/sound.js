// Звуки доски: настоящие записи шахматных фигур. Файлы грузятся при первом клике или нажатии клавиши,
// раньше браузер звук всё равно не включит.
const FILES = { move: ['move1', 'move2', 'move3'], capture: ['capture1', 'capture2'], castle: ['castle'], check: ['check'], end: ['end'], low: ['low'] };
let ctx = null;
const buf = {}, last = {};

async function load(f) {
  try { const r = await fetch(`sound/${f}.ogg`); if (r.ok) buf[f] = await ctx.decodeAudioData(await r.arrayBuffer()); } catch { /* без этого звука обойдёмся */ }
}
function wake() {
  try {
    if (!ctx) { ctx = new AudioContext({ latencyHint: 'interactive' }); Object.values(FILES).flat().forEach(load); }
    if (ctx.state !== 'running') ctx.resume().catch(() => {});
  } catch { /* нет звукового устройства */ }
}
for (const e of ['pointerdown', 'keydown']) addEventListener(e, wake, true);

export const sound = {
  on: true,
  // Вариант случайный, но не тот же, что в прошлый раз, и чуть разной высоты: одинаковый стук быстро надоедает.
  play(name) {
    if (!this.on || !ctx) return;
    if (ctx.state !== 'running') return wake(); // отложенный звук прозвучал бы невпопад
    const all = (FILES[name] || []).filter(f => buf[f]), v = all.length > 1 ? all.filter(f => f !== last[name]) : all, f = v[Math.floor(Math.random() * v.length)];
    if (!f) return;
    try {
      const s = ctx.createBufferSource();
      s.buffer = buf[f]; s.playbackRate.value = .97 + Math.random() * .06; s.connect(ctx.destination); s.start();
      last[name] = f;
    } catch { /* звук не важнее хода */ }
  },
  // m — ход chess.js с подробностями.
  move(m) { if (m) this.play(/#$/.test(m.san) ? 'end' : /\+$/.test(m.san) ? 'check' : /^O-O/.test(m.san) ? 'castle' : m.captured ? 'capture' : 'move'); },
};
