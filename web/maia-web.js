// Запуск нейросетей Maia (1200/1500/1800) прямо в браузере через onnxruntime-web (WASM).
// При отсутствии сети до первого кэширования или ошибке возвращает null — приложение мягко откатывается на Stockfish.
import { encodePosition, decodePolicy } from './lc0-codec.js';

export const WEB_LEVELS = [1200, 1500, 1800];
export const nearestWeb = level => WEB_LEVELS.reduce((best, cur) => Math.abs(cur - level) < Math.abs(best - level) ? cur : best, WEB_LEVELS[1]);

const ORT_BASE = 'https://cdn.jsdelivr.net/npm/onnxruntime-web@1.20.1/dist/';
let ortPromise = null;
const sessions = new Map();
// Сеть считает одну позицию за раз: ход соперника и разбор партии могут спросить её одновременно.
let tail = Promise.resolve();
const inTurn = f => tail = tail.then(f, f);

async function loadOrt() {
  if (!ortPromise) {
    ortPromise = import(/* @vite-ignore */ ORT_BASE + 'ort.min.mjs').then(mod => {
      const ort = mod.default || mod;
      if (ort?.env?.wasm) {
        ort.env.wasm.wasmPaths = ORT_BASE;
        ort.env.wasm.numThreads = 1;
      }
      return ort;
    }).catch(err => {
      ortPromise = null;
      throw err;
    });
  }
  return ortPromise;
}

async function getSession(ort, lvl) {
  let p = sessions.get(lvl);
  if (!p) {
    p = ort.InferenceSession.create(`maia/maia-${lvl}.onnx`, { executionProviders: ['wasm'] }).catch(err => {
      sessions.delete(lvl);
      throw err;
    });
    sessions.set(lvl, p);
  }
  return p;
}

// Возвращает [[uci, pct], ...] по убыванию или null, если WASM/ONNX недоступны.
export async function webPolicy(level, posCmd) {
  if (typeof window === 'undefined') return null;
  try {
    const ort = await loadOrt();
    const lvl = nearestWeb(+level || 1500);
    const session = await getSession(ort, lvl);
    const planes = encodePosition(posCmd);
    const inputName = session.inputNames[0];
    const policyName = session.outputNames.find(n => n.includes('policy')) || session.outputNames[0];
    const tensor = new ort.Tensor('float32', planes, [1, 112, 8, 8]);
    const res = await inTurn(() => session.run({ [inputName]: tensor }));
    const out = res[policyName];
    if (!out?.data) return null;
    return decodePolicy(out.data, posCmd);
  } catch {
    return null;
  }
}
