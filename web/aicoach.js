// Опциональный ИИ-тренер (по умолчанию выключен): все ответы строго привязаны к расчётам Stockfish и Maia.
import { Chess } from './lib/chess.js';
import * as C from './core.js';
import { $t } from './i18n.js';

export const DEFAULT_AI = { mode: 'off', url: '', model: '', key: '' };
export const DEFAULTS = {
  ollama: { url: 'http://localhost:11434/api/chat', model: 'llama3.2' },
  openai: { url: 'https://api.openai.com/v1/chat/completions', model: 'gpt-4o-mini' },
};

// Перевод русских обозначений фигур в стандартные английские.
const RU_TO_EN = [
  [/Кр(?=[a-h1-8x×])/g, 'K'],
  [/Ф(?=[a-h1-8x×])/g, 'Q'],
  [/Л(?=[a-h1-8x×])/g, 'R'],
  [/С(?=[a-h1-8x×])/g, 'B'],
  [/К(?=[a-h1-8x×])/g, 'N'],
];

const normalizeCandidate = raw => {
  let s = raw.replace(/[×]/g, 'x').replace(/[–—]/g, '-').replace(/[?!+#]+$/g, '');
  s = s.replace(/^0-0-0$/i, 'O-O-O').replace(/^0-0$/i, 'O-O');
  for (const [re, to] of RU_TO_EN) s = s.replace(re, to);
  return s;
};

// Извлекает из вопроса пользователя упоминания шахматных ходов (RU/EN SAN, рокировка, UCI)
// и оставляет только легальные в указанной позиции FEN (до 4 уникальных ходов).
export function extractMentionedMoves(question, fen) {
  if (!question || !fen) return [];
  let ch;
  try { ch = new Chess(fen); } catch { return []; }
  const text = String(question);
  const tokens = text.match(/(?:O-O-O|O-O|0-0-0|0-0|[a-h][1-8][a-h][1-8][qrbn]?|(?:Кр|[ФЛСКKQRBN])?[a-h]?[1-8]?[x×]?[a-h][1-8](?:=[ФЛСКQRBNqrbn])?[+#?!]*)/g) || [];
  const out = [], seen = new Set();
  for (const raw of tokens) {
    if (out.length >= 4) break;
    const cand = normalizeCandidate(raw);
    if (!cand) continue;
    let m = null;
    try {
      if (/^[a-h][1-8][a-h][1-8][qrbn]?$/.test(cand)) m = ch.move(C.uciMove(cand));
      else m = ch.move(cand);
    } catch { m = null; }
    if (m) {
      ch.undo();
      if (!seen.has(m.lan)) {
        seen.add(m.lan);
        out.push({ san: m.san, uci: m.lan });
      }
    }
  }
  return out;
}

// Формирует строгий фактический контекст для LLM (анти-галлюцинация: только реальные оценки движка и Maia).
export function buildCoachContext({ fen, ply, moveSan, note, evalBefore, evalAfter, fusion, timeNote, maiaRow, refutations = [] }) {
  const lines = [
    $t('Ты — шахматный тренер. Отвечай кратко и по делу на русском языке.'),
    $t('СТРОГОЕ ПРАВИЛО: не выдумывай ходы, оценки и варианты от себя. Опирайся ТОЛЬКО на факты и расчёты движка ниже.'),
    '',
    $t`FEN позиции: ${fen}`,
  ];
  if (ply != null) lines.push($t`Полуход: ${ply}`);
  if (moveSan) lines.push($t`Сыгранный ход: ${moveSan}`);
  if (evalBefore) lines.push($t`Оценка до хода (Stockfish): ${C.evText(evalBefore)}${evalBefore.lines?.[0]?.pv ? $t` (лучшая линия: ${C.pvSans(fen, evalBefore.lines[0].pv, 5).join(' ')})` : ''}`);
  if (evalAfter) lines.push($t`Оценка после хода (Stockfish): ${C.evText(evalAfter)}`);
  if (note) {
    lines.push($t`Вердикт: ${C.CLS[note.cls]?.name || note.cls}${note.loss != null ? $t` (потеря ${Math.round(note.loss)}% шансов)` : ''}`);
    if (note.text) lines.push($t`Объяснение программы: ${note.text}`);
  }
  if (fusion?.label) lines.push($t`Анализ Maia × Stockfish: ${fusion.label} — ${fusion.detail || ''}`);
  if (timeNote) lines.push($t`Контроль времени: ${timeNote}`);
  if (maiaRow?.length) lines.push($t`Частые ходы людей (Maia): ${maiaRow.map(([u, p]) => `${u} (${Math.round(p)}%)`).join(', ')}`);
  if (refutations.length) {
    lines.push('', $t('Проверка ходов из вопроса движком Stockfish:'));
    for (const r of refutations) {
      lines.push($t`- После ${r.san}: оценка ${C.evText(r.ev)}${r.pvText ? $t`, ответ: ${r.pvText}` : ''}`);
    }
  }
  return lines.join('\n');
}

const b64 = s => btoa(String.fromCharCode(...new TextEncoder().encode(s)));

export async function askCoach(cfg, context, question, sendAi) {
  const mode = cfg?.mode;
  if (!mode || mode === 'off') throw new Error($t('ИИ-тренер выключен в настройках'));
  const def = DEFAULTS[mode] || DEFAULTS.ollama;
  const url = (cfg.url || def.url).trim();
  const model = (cfg.model || def.model).trim();
  const messages = [
    { role: 'system', content: context },
    { role: 'user', content: question.trim() },
  ];
  const body = mode === 'ollama'
    ? { model, stream: false, messages }
    : { model, messages, temperature: 0.2, max_tokens: 400 };
  const auth = cfg.key ? b64('Bearer ' + cfg.key.trim()) : '-';
  const res = await sendAi(url, auth, JSON.stringify(body));
  if (res.status < 200 || res.status >= 300) {
    throw new Error(res.status ? $t`Ошибка сервера (${res.status}): ${String(res.body || '').slice(0, 160)}` : $t`Нет связи: ${res.body}`);
  }
  let data;
  try { data = JSON.parse(res.body); } catch { throw new Error($t('Некорректный JSON от сервера')); }
  const text = mode === 'ollama' ? data?.message?.content : data?.choices?.[0]?.message?.content;
  if (!text) throw new Error($t('Сервер вернул пустой ответ'));
  return text.trim();
}
