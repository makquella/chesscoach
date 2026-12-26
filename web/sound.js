// Звуки доски: настоящие записи шахматных фигур. Файлы грузятся при первом клике или нажатии клавиши,
// раньше браузер звук всё равно не включит. На iOS Safari Ogg Vorbis не декодируется — включается запасной синтез WebAudio.
const FILES = { move: ['move1', 'move2', 'move3'], capture: ['capture1', 'capture2'], castle: ['castle'], check: ['check'], end: ['end'], low: ['low'] };
let ctx = null;
const buf = {}, bad = {}, last = {};

async function load(f) {
  try {
    const r = await fetch(`sound/${f}.ogg`);
    if (!r.ok) { bad[f] = true; return; }
    buf[f] = await ctx.decodeAudioData(await r.arrayBuffer());
  } catch { bad[f] = true; }
}
function wake() {
  try {
    if (!ctx) { ctx = new AudioContext({ latencyHint: 'interactive' }); Object.values(FILES).flat().forEach(load); }
    if (ctx.state !== 'running') ctx.resume().catch(() => {});
  } catch { /* нет звукового устройства */ }
}
for (const e of ['pointerdown', 'keydown']) addEventListener(e, wake, true);

function knock(at, freq, dur, vol, cut) {
  const o = ctx.createOscillator(), g = ctx.createGain();
  o.type = 'triangle'; o.frequency.setValueAtTime(freq, at); o.frequency.exponentialRampToValueAtTime(Math.max(40, freq * 0.45), at + dur);
  g.gain.setValueAtTime(0.0001, at); g.gain.linearRampToValueAtTime(vol, at + 0.003); g.gain.exponentialRampToValueAtTime(0.0001, at + dur);
  o.connect(g); g.connect(ctx.destination); o.start(at); o.stop(at + dur + 0.01);
  if (cut) {
    const n = Math.max(1, Math.floor(ctx.sampleRate * dur)), nb = ctx.createBuffer(1, n, ctx.sampleRate), d = nb.getChannelData(0);
    for (let i = 0; i < n; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / n);
    const ns = ctx.createBufferSource(), f = ctx.createBiquadFilter(), ng = ctx.createGain();
    ns.buffer = nb; f.type = 'bandpass'; f.frequency.value = cut; f.Q.value = 2.2;
    ng.gain.setValueAtTime(vol * 0.9, at); ng.gain.exponentialRampToValueAtTime(0.0001, at + dur);
    ns.connect(f); f.connect(ng); ng.connect(ctx.destination); ns.start(at);
  }
}
function synth(name) {
  const t = ctx.currentTime, v = 0.97 + Math.random() * 0.06;
  if (name === 'move') knock(t, 260 * v, 0.065, 0.16, 1300 * v);
  else if (name === 'capture') knock(t, 190 * v, 0.095, 0.24, 950 * v);
  else if (name === 'castle') { knock(t, 240 * v, 0.06, 0.15, 1250); knock(t + 0.085, 290 * v, 0.065, 0.16, 1400); }
  else if (name === 'check') { knock(t, 520, 0.11, 0.14, 1800); knock(t + 0.055, 660, 0.12, 0.09, 0); }
  else if (name === 'low') knock(t, 760, 0.075, 0.11, 0);
  else if (name === 'end') { knock(t, 392, 0.24, 0.13, 0); knock(t + 0.11, 523.25, 0.34, 0.12, 0); }
}

export const sound = {
  on: true,
  // Вариант случайный, но не тот же, что в прошлый раз, и чуть разной высоты: одинаковый стук быстро надоедает.
  play(name) {
    if (!this.on || !ctx) return;
    if (ctx.state !== 'running') return wake(); // отложенный звук прозвучал бы невпопад
    const files = FILES[name] || [];
    const all = files.filter(f => buf[f]), v = all.length > 1 ? all.filter(f => f !== last[name]) : all, f = v[Math.floor(Math.random() * v.length)];
    if (!f) {
      if (files.length && files.every(x => bad[x])) try { synth(name); } catch { /* звук не важнее хода */ }
      return;
    }
    try {
      const s = ctx.createBufferSource();
      s.buffer = buf[f]; s.playbackRate.value = .97 + Math.random() * .06; s.connect(ctx.destination); s.start();
      last[name] = f;
    } catch { /* звук не важнее хода */ }
  },
  // m — ход chess.js с подробностями.
  move(m) { if (m) this.play(/#$/.test(m.san) ? 'end' : /\+$/.test(m.san) ? 'check' : /^O-O/.test(m.san) ? 'castle' : m.captured ? 'capture' : 'move'); },
};
