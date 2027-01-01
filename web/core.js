// Чистая шахматная логика: оценки, классы ходов, точность, подсказки тренера.
import { Chess } from './lib/chess.js';
import { VAL, gainOf, see, fig, uciMove, idea, why } from './explain.js';
import { $t, isEn, isUk } from './i18n.js';
import { classify, STRUCTS } from './struct.js';
export { FIG, fig, uciMove, THEMES, tip, idea, see } from './explain.js';

export const CLS = {
  brilliant:  { g: '!!', name: $t('Бриллиантовый'), many: $t('Бриллиантовые'), c: '#1fd3bd' },
  great:      { g: '!',  name: $t('Отличная находка'), many: $t('Находки'), c: '#6ea8ff' },
  best:       { g: '★',  name: $t('Лучший'), many: $t('Лучшие'), c: '#8fcf4d' },
  excellent:  { g: '✓',  name: $t('Превосходный'), many: $t('Превосходные'), c: '#8fcf4d' },
  good:       { g: '·',  name: $t('Хороший'), many: $t('Хорошие'), c: '#b9bbb8' },
  book:       { g: '≡',  name: $t('Теория'), many: $t('Теория'), c: '#b9bbb8' },
  forced:     { g: '→',  name: $t('Вынужденный'), many: $t('Вынужденные'), c: '#b9bbb8' },
  inaccuracy: { g: '?!', name: $t('Неточность'), many: $t('Неточности'), c: '#ffd21f' },
  mistake:    { g: '?',  name: $t('Ошибка'), many: $t('Ошибки'), c: '#ff9a3d' },
  miss:       { g: '×',  name: $t('Упущенный шанс'), many: $t('Упущенные шансы'), c: '#ff8fc0' },
  blunder:    { g: '??', name: $t('Зевок'), many: $t('Зевки'), c: '#ff4a36' },
};
export const epd = fen => fen.split(' ').slice(0, 4).join(' ');
const clamp = (x, a, b) => Math.min(b, Math.max(a, x));

// Шансы белых в процентах (формула Lichess). Терминальные позиции несут готовое wp.
export function win(ev) {
  if (ev.wp != null) return ev.wp;
  if (ev.mate != null) return ev.mate > 0 ? 100 : 0;
  return 50 + 50 * (2 / (1 + Math.exp(-0.00368208 * ev.cp)) - 1);
}
export const winFor = (ev, color) => color === 'w' ? win(ev) : 100 - win(ev);
export function evText(ev) {
  if (!ev) return '…';
  if (ev.wp != null) return ev.wp === 50 ? '½' : '#';
  if (ev.mate != null) return (ev.mate < 0 ? '−' : '') + 'M' + Math.abs(ev.mate);
  const v = (Math.abs(ev.cp) / 100).toFixed(1);
  return v === '0.0' ? '0.0' : (ev.cp > 0 ? '+' : '−') + v;
}
export function terminal(ch) {
  if (ch.isCheckmate()) return { wp: ch.turn() === 'w' ? 0 : 100 };
  if (ch.isDraw()) return { wp: 50 };
  return null;
}

// ---------- PGN ----------
export function splitPgn(text) {
  const out = []; let cur = [], inMoves = false;
  for (const line of text.replace(/^\uFEFF/, '').split(/\r?\n/)) {
    const tag = /^\s*\[\w+\s+"/.test(line);
    if (tag && inMoves) { out.push(cur.join('\n')); cur = []; inMoves = false; }
    if (!tag && line.trim()) inMoves = true;
    cur.push(line);
  }
  if (cur.join('').trim()) out.push(cur.join('\n'));
  return out;
}
const hash = s => { let a = 5381, b = 52711; for (let i = 0; i < s.length; i++) { const c = s.charCodeAt(i); a = (a * 33) ^ c; b = (b * 31) ^ c; } return (a >>> 0).toString(36) + (b >>> 0).toString(36); };

export function parseGame(pgn) {
  const ch = new Chess();
  ch.loadPgn(pgn);
  const h = ch.getHeaders(), mv = ch.history({ verbose: true });
  if (!mv.length) throw new Error($t('в партии нет ходов'));
  if (h.Variant && !/standard|chess$|from position/i.test(h.Variant)) throw new Error($t('вариант «') + h.Variant + $t('» не поддерживается'));
  const clk = {};
  for (const c of ch.getComments()) { const m = /\[%clk ([\d:.]+)\]/.exec(c.comment ?? ''); if (m) clk[c.fen] = m[1]; }
  const v = k => h[k] && !/^\?|^\*$/.test(h[k]) ? h[k] : '';
  const moves = mv.map(m => m.lan);
  const uDate = v('UTCDate') || v('Date'), uTime = v('UTCTime');
  let ts = null;
  if (/^\d{4}\.\d{2}\.\d{2}$/.test(uDate) && /^\d{2}:\d{2}:\d{2}$/.test(uTime)) {
    const d = Date.parse(`${uDate.replace(/\./g, '-')}T${uTime}Z`);
    if (Number.isFinite(d)) ts = d;
  }
  const g = {
    white: v('White') || $t('Белые'), black: v('Black') || $t('Чёрные'), we: v('WhiteElo'), be: v('BlackElo'),
    result: /^(1-0|0-1|1\/2-1\/2)$/.test(h.Result) ? h.Result : '*', date: uDate.replace(/\.\?\?/g, ''), event: v('Event'), tc: v('TimeControl'),
    ts, start: mv[0].before, moves, clocks: Object.keys(clk).length ? mv.map(m => clk[m.after] || '') : null, hero: null, an: null,
  };
  g.id = hash([g.white, g.black, g.date, v('UTCTime') || v('Round'), g.start, moves.join('')].join('|'));
  return g;
}

const replays = new Map();
const REPLAY_CACHE_MAX = 500;
const heads = new Map();
const HEAD_CACHE_MAX = 4000;

function replaySig(g) {
  const m = g.moves || [];
  return (g.start || '') + '|' + m.length + '|' + m.join(',');
}

function headSig(g, n) {
  const m = g.moves || [];
  const lim = Math.min(n, m.length);
  let s = (g.start || '') + '|' + n + '|';
  for (let i = 0; i < lim; i++) s += (i ? ',' : '') + m[i];
  return s;
}

export function replay(g) {
  const sig = replaySig(g);
  const key = g.id || sig;
  const entry = replays.get(key);
  if (entry && entry.sig === sig) {
    replays.delete(key);
    replays.set(key, entry);
    return entry.r;
  }
  const ch = new Chess(g.start);
  for (const u of g.moves) ch.move(uciMove(u));
  const r = ch.history({ verbose: true });
  replays.delete(key);
  replays.set(key, { sig, r });
  if (replays.size > REPLAY_CACHE_MAX) replays.delete(replays.keys().next().value);
  return r;
}

// Первые n полуходов в SAN с пробелом на конце (формат для регэкспов дебютов).
// Отдельный кэш с проверкой сигнатуры: не прогоняет всю партию и не вымывает кэш полных прогонов.
export function replayHead(g, n = 8) {
  const sig = headSig(g, n);
  const key = g.id ? g.id + ':' + n : sig;
  const entry = heads.get(key);
  if (entry && entry.sig === sig) {
    heads.delete(key);
    heads.set(key, entry);
    return entry.head;
  }
  const fullKey = g.id || replaySig(g);
  const full = replays.get(fullKey);
  let head;
  if (full && full.sig === replaySig(g)) {
    head = full.r.slice(0, n).map(m => m.san).join(' ') + ' ';
  } else {
    const ch = new Chess(g.start);
    const m = g.moves || [];
    const lim = Math.min(n, m.length);
    for (let i = 0; i < lim; i++) ch.move(uciMove(m[i]));
    head = ch.history().join(' ') + ' ';
  }
  heads.delete(key);
  heads.set(key, { sig, head });
  if (heads.size > HEAD_CACHE_MAX) heads.delete(heads.keys().next().value);
  return head;
}
export function pvSans(fen, pv, n = 8) {
  const ch = new Chess(fen), out = [];
  try { for (const u of pv.slice(0, n)) out.push(ch.move(uciMove(u)).san); } catch { /* обрезанный вариант */ }
  return out;
}
export function numbered(fen, sans) {
  const p = fen.split(' '); let n = +p[5], w = p[1] === 'w', s = '';
  sans.forEach((m, i) => { s += (w ? n + '. ' : i === 0 ? n + '… ' : '') + fig(m) + ' '; if (!w) n++; w = !w; });
  return s.trim();
}

// Чем соперник наказывает: вариант до его последнего взятия или шаха, чтобы показать на доске.
export function punish(fen, pv, max = 5) {
  const ch = new Chess(fen), out = []; let end = 1;
  for (let i = 0; i < Math.min(max, pv.length); i++) {
    let m; try { m = ch.move(uciMove(pv[i])); } catch { break; }
    out.push({ uci: pv[i], san: m.san, fen: m.after });
    if (i % 2 === 0 && (m.captured || m.promotion || /[+#]/.test(m.san))) end = i + 1;
  }
  return out.slice(0, end);
}

// ---------- жертвы ----------
function bestCapture(ch) {
  let best = 0;
  const seen = new Set();
  for (const m of ch.moves({ verbose: true })) {
    if (!m.captured || seen.has(m.to)) continue;
    seen.add(m.to);
    best = Math.max(best, see(ch, m.to));
  }
  return best;
}
// Какую фигуру соперник может забрать после хода, не отдав взамен равноценное.
export function sacrifice(mv, prevFen) {
  const ch = new Chess(mv.after), before = prevFen && new Chess(prevFen).moves({ verbose: true });
  let best = null;
  for (const c of ch.moves({ verbose: true })) {
    if (!c.captured || c.captured === 'p') continue;
    if (mv.promotion && c.to === mv.to) continue;
    // Соперник мог взять ту же фигуру ходом раньше и отказался — это уже не новая жертва.
    if (c.to !== mv.to && before?.some(b => b.from === c.from && b.to === c.to && b.captured === c.captured)) continue;
    ch.move(c);
    const net = ch.isCheckmate() ? 0 : VAL[c.captured] - bestCapture(ch) - gainOf(mv);
    ch.undo();
    if (net >= 1 && (!best || net > best.net)) best = { net, piece: c.captured, sq: c.to, by: c.san, uci: c.lan };
  }
  return best;
}

// ---------- фазы ----------
export function phases(mvs) {
  let ph = 0;
  return mvs.map((m, i) => {
    const pc = (m.before.split(' ')[0].match(/[nbrq]/gi) || []).length;
    if (pc <= 6) ph = 2; else if (ph < 1 && (pc <= 10 || i >= 24)) ph = 1;
    return ph;
  });
}

// ---------- объяснения ----------
const GEN = isEn ? { p: 'pawn', n: 'knight', b: 'bishop', r: 'rook', q: 'queen' } : isUk ? { p: 'пішака', n: 'коня', b: 'слона', r: 'тури', q: 'ферзя' } : { p: 'пешки', n: 'коня', b: 'слона', r: 'ладьи', q: 'ферзя' };
// Материальный итог варианта для стороны color; вариант обрывается на спокойной позиции. n — сколько полуходов до неё
// меняли материал, big — сколько в итоге пришлось на фигуры (0, если выиграны только пешки).
export function swing(fen, pv, color) {
  const ch = new Chess(fen); let sum = 0, pcs = 0, last = 0, first = null, out = { v: 0, n: 0, big: 0 };
  for (let i = 0; i < Math.min(pv.length, 10); i++) {
    let m; try { m = ch.move(uciMove(pv[i])); } catch { break; }
    const v = gainOf(m) * (m.color === color ? 1 : -1);
    sum += v;
    if (v) { last = i + 1; if (v > 1 || v < -1) pcs += v; }
    if (v && !first) first = m;
    if (!m.captured && !m.promotion && !m.san.includes('+')) { out = { v: sum, n: last, big: pcs }; if (i >= 5) break; }
    else if (i === pv.length - 1 && !m.captured) out = { v: sum, n: last, big: pcs };
  }
  return { ...out, first };
}

const BAD = new Set(['inaccuracy', 'mistake', 'miss', 'blunder']);
export const isBad = c => BAD.has(c);
export const isSerious = c => c === 'mistake' || c === 'miss' || c === 'blunder';

// Разбор одного полухода. ev[i] — оценка позиции до хода i: {cp|mate|wp, lines}.
export function judge(mvs, ev, i, book, prevLoss, inBook, phase) {
  const m = mvs[i], a = ev[i], b = ev[i + 1], me = m.color;
  const top = a.lines?.[0], second = a.lines?.[1];
  // Сыгранный ход мог уже быть оценён среди вариантов до хода: берём более высокую оценку, чтобы не ругать зря.
  const seen = a.lines?.find(l => l.pv[0] === m.lan);
  const wa = winFor(a, me), wb = Math.max(winFor(b, me), seen ? winFor(seen, me) : 0);
  const isBest = !top || top.pv[0] === m.lan || m.san.endsWith('#');
  const loss = isBest ? 0 : Math.max(0, wa - wb);
  const name = book[epd(m.after)];
  const r = { loss: +loss.toFixed(1), cls: '', text: '' };
  const sign = me === 'w' ? 1 : -1;
  const mateFor = x => x?.mate != null ? x.mate * sign : null; // >0 — мат ставим мы
  const bestSan = top ? fig(pvSans(m.before, top.pv, 1)[0] || '') : '';

  if (inBook && name !== undefined && loss < 10) {
    r.cls = 'book'; r.text = name ? $t`Теоретический ход: ${name[1]}.` : $t('Ход из дебютной теории.');
    return r;
  }
  if (new Chess(m.before).moves().length === 1) { r.cls = 'forced'; r.text = $t('Единственный возможный ход.'); return r; }

  if (loss < 2) {
    const secondWin = second ? winFor(second, me) : 0;
    const mated = m.san.endsWith('#');
    // Жертва считается бриллиантом, если она не хуже лучшего хода, позиция после неё в порядке и без неё партия не была выиграна.
    if (!mated && wb >= 50 && (isBest ? secondWin : wa) < 95) {
      const s = sacrifice(m, mvs[i - 1]?.before);
      if (s && (s.net >= 2 || isBest)) {
        r.cls = 'brilliant';
        const mate = mateFor(b);
        const reply = b.lines?.[0]?.pv[0] === s.uci ? pvSans(m.after, b.lines[0].pv, 4) : null;
        r.text = $t`Жертва ${GEN[s.piece]} на ${s.sq}! ` + (mate > 0 ? $t`Соперник не спасается: мат в ${mate}.`
          : reply?.length > 1 ? $t`На ${fig(s.by)} следует ${fig(reply[1])}, и позиция того стоит.` : $t`Брать невыгодно: после ${fig(s.by)} инициатива окупает материал.`);
        if (!(mate > 0) && !(reply?.length > 1)) r.sac = { by: s.by, uci: s.uci, piece: s.piece, sq: s.sq };
        return r;
      }
    }
    const id = idea(m.before, m.lan, phase);
    const prev = mvs[i - 1], recapture = prev?.captured && prev.to === m.to;
    const freebie = m.captured && VAL[m.captured] >= 3 && see(new Chess(m.before), m.to) >= VAL[m.captured];
    if (isBest && second && !mated && !recapture && !freebie && wa - secondWin >= 20 && wa >= 40) {
      r.cls = 'great';
      r.text = $t`Единственный ход, который держит позицию${id ? ': ' + id : ''}. Следующий по силе ${fig(pvSans(m.before, second.pv, 1)[0])} заметно хуже.`;
      return r;
    }
    r.cls = isBest ? 'best' : 'excellent';
    r.text = mated ? $t('Мат!') : isBest ? (id ? $t`Лучший ход: ${id}.` : $t('Лучший ход в позиции.')) : $t`Почти так же хорош, как ${bestSan}.`;
    const ma = mateFor(a), mb = mateFor(b);
    if (!mated && ma > 0 && ma <= 5 && !(mb > 0) && b.wp == null) {
      r.cls = 'miss'; r.theme = 'mateOut';
      r.text = $t`Здесь был мат в ${ma}: ${numbered(m.before, pvSans(m.before, top.pv, ma * 2 - 1))}. Позиция всё ещё выиграна, но можно было закончить сразу.`;
    }
    return r;
  }

  r.cls = loss < 5 ? 'good' : loss < 10 ? 'inaccuracy' : prevLoss >= 10 && wb >= 40 ? 'miss' : loss < 20 ? 'mistake' : 'blunder';
  if (r.cls === 'good') { const id = idea(m.before, top.pv[0], phase); r.text = $t`Нормальный ход. Чуть точнее ${bestSan}${id ? ': ' + id : ''}.`; return r; }

  const pun = b.lines?.[0]?.pv || [], ma = mateFor(a), mb = mateFor(b);
  // К потерям в варианте прибавляем то, что сам ход взял: это части одного размена.
  const lost = swing(m.after, pun, me), won = swing(m.before, top.pv, me), took = gainOf(m), down = lost.v + took, up = won.v;
  // Линия движка до последнего взятия: ею тренер подтверждает слова о потерянном или упущенном материале.
  const upTo = (fen, pv, n) => n && n <= 7 ? numbered(fen, pvSans(fen, pv, n)) : '';
  Object.assign(r, why({ mvs, i, phase, line: pun, best: top.pv, down, up, wa, wb, drawn: b.wp === 50,
    lostLine: upTo(m.after, pun, lost.n), wonLine: upTo(m.before, top.pv, won.n), lostPawn: !(lost.big + (took > 1 ? took : 0)), wonPawn: !won.big,
    mateFor: mb < 0 && !(ma < 0) ? -mb : 0, mateHad: ma > 0 && ma <= 6 ? ma : 0 }));
  // Стратегическая ошибка в знакомой пешечной структуре: добавляем план из «Планов по структурам».
  if (r.fenBest) { if (phase < 2) { const t = planTip(r.fenBest, me, i, r.strat); if (t) r.text += ' ' + t; } delete r.fenBest; }
  return r;
}

// Совет по плану для знакомой структуры: свой, если структура твоя, иначе — как играть против неё.
// Совет даём к ошибкам в структуре (поля, пешки, король); к пассивным фигурам — только в закрытых структурах.
export function planTip(fen, me, seed = 0, kind = 'outpost') {
  const s = classify(fen); if (!s || !STRUCTS[s.key]) return '';
  if (!['outpost', 'weak', 'passer', 'king', 'passive'].includes(kind) || (s.key === 'open' && kind === 'passive')) return '';
  const list = STRUCTS[s.key][s.owner == null || s.owner === me ? 'own' : 'vs'], t = list[seed % list.length];
  return $t`План в структуре «${STRUCTS[s.key].name}»: ${t[0].toLowerCase() + t.slice(1)}`;
}

// Уточняет текст бриллианта: line — ответ движка на принятие жертвы.
export function explainSac(n, fenAfter, line) {
  const ch = new Chess(fenAfter); ch.move(uciMove(n.sac.uci));
  const refut = pvSans(ch.fen(), line.pv, 5);
  if (refut.length) n.text = $t`Жертва ${GEN[n.sac.piece]} на ${n.sac.sq}! Если соперник берёт ${fig(n.sac.by)}, то ${numbered(ch.fen(), refut)} с оценкой ${evText(line)}.`;
  delete n.sac;
}

// ---------- точность (методика Lichess) ----------
const moveAcc = loss => clamp(103.1668 * Math.exp(-0.04354 * loss) - 3.1669 + 1, 0, 100);
export function accuracy(ev, notes, mvs) {
  const w = ev.map(win), n = notes.length, size = clamp(Math.floor(n / 10), 2, 8), out = {};
  const sd = a => { const m = a.reduce((x, y) => x + y, 0) / a.length; return Math.sqrt(a.reduce((x, y) => x + (y - m) ** 2, 0) / a.length); };
  for (const c of ['w', 'b']) {
    let sw = 0, s = 0, inv = 0, k = 0;
    notes.forEach((q, i) => {
      if (mvs[i].color !== c) return;
      const from = clamp(i + 2 - size, 0, Math.max(0, w.length - size)), wt = clamp(sd(w.slice(from, from + size)), 0.5, 12), acc = moveAcc(q.loss);
      sw += wt; s += acc * wt; inv += 1 / Math.max(acc, 1); k++;
    });
    out[c] = k ? +((s / sw + k / inv) / 2).toFixed(1) : null;
  }
  return out;
}

// Меняется, когда меняются тексты или правила оценки: старые разборы пересчитываются по сохранённым оценкам движка.
export const VERSION = 6;
export function refresh(g, book) {
  const old = g.an, an = { ...finish(g, old.ev, book), preset: old.preset, mz: old.mz };
  an.notes.forEach((n, i) => {
    const o = old.notes[i]; if (o.hp != null) Object.assign(n, { hp: o.hp, hb: o.hb, ht: o.ht });
    if (n.sac && o.cls === 'brilliant') { n.text = o.text; delete n.sac; }
  });
  g.an = an;
}

export function finish(g, ev, book) {
  const mvs = replay(g), ph = phases(mvs), notes = [];
  let inBook = true, opening = null;
  mvs.forEach((m, i) => {
    const n = judge(mvs, ev, i, book, notes[i - 1]?.loss ?? 0, inBook, ph[i]);
    if (n.cls !== 'book') inBook = false; else opening = book[epd(m.after)] || opening;
    n.ph = ph[i]; notes.push(n);
  });
  const slim = l => ({ ...(l.mate != null ? { mate: l.mate } : { cp: l.cp }), depth: l.depth, pv: l.pv.slice(0, 10) });
  return {
    ev: ev.map(e => ({ ...(e.wp != null ? { wp: e.wp } : e.mate != null ? { mate: e.mate } : { cp: e.cp }), lines: e.lines?.map(slim) })),
    notes, opening, acc: accuracy(ev, notes, mvs), v: VERSION,
  };
}

// ---------- экспорт комментированного PGN ----------
const NAG = { brilliant: '$3', great: '$1', inaccuracy: '$6', mistake: '$2', blunder: '$4' };
const START_EPD = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq -';
const tagEsc = s => String(s ?? '').replace(/\\/g, '\\\\').replace(/"/g, '\\"');
const cmtEsc = s => String(s ?? '').replace(/\{/g, '(').replace(/\}/g, ')').replace(/\s+/g, ' ').trim();
function evalTag(ev) {
  if (!ev) return '';
  if (ev.mate != null) return `[%eval #${ev.mate}]`;
  if (ev.cp != null) return `[%eval ${(ev.cp / 100).toFixed(2)}]`;
  return '';
}
export function exportPgn(g) {
  const mvs = replay(g), headers = [
    ['Event', g.event || 'Chess Coach'],
    ['Date', g.date || '????.??.??'],
    ['White', g.white || $t('Белые')],
    ['Black', g.black || $t('Чёрные')],
    ['Result', g.result || '*'],
  ];
  if (g.we) headers.push(['WhiteElo', g.we]);
  if (g.be) headers.push(['BlackElo', g.be]);
  if (g.tc) headers.push(['TimeControl', g.tc]);
  if (epd(g.start) !== START_EPD) { headers.push(['SetUp', '1']); headers.push(['FEN', g.start]); }
  const out = headers.map(([k, v]) => `[${k} "${tagEsc(v)}"]`).join('\n');
  let body = '', num = +g.start.split(' ')[5] || 1, w = g.start.split(' ')[1] !== 'b';
  mvs.forEach((m, i) => {
    if (w) body += `${num}. `;
    else if (i === 0) body += `${num}... `;
    body += m.san;
    const n = g.an?.notes?.[i];
    if (n?.cls && NAG[n.cls]) body += ` ${NAG[n.cls]}`;
    const parts = [];
    const ev = g.an?.ev?.[i + 1];
    if (ev) { const et = evalTag(ev); if (et) parts.push(et); }
    const clk = g.clocks?.[i];
    if (clk) parts.push(`[%clk ${clk}]`);
    if (n?.text) parts.push(cmtEsc(n.text));
    if (parts.length) body += ` { ${parts.join(' ')} }`;
    body += ' ';
    if (!w) num++;
    w = !w;
  });
  return `${out}\n\n${body.trim()} ${g.result || '*'}`.trim();
}
