"""Партии между уровнями соперника: проверяет, что уровень 1200 сильнее 1000, а 1900 сильнее 1700.

Нужны Python 3 и пакеты chess, numpy, onnxruntime. Числа T берутся из HEAT в web/maia.js, сети из web/maia.
  python tools/bench/foe-arena.py 300 600:800 800:1000 1000:1200      веб-версия, по 300 партий на пару
  python tools/bench/foe-arena.py 300 1100:1300 --nets папка          программа: своя сеть на каждый уровень (maia-1100.onnx …)
  python tools/bench/foe-arena.py 300 1100:1900 --nets папка --raw    как было: T = 1, порог 2%
"""
import argparse, math, os, re
import chess, numpy as np, onnxruntime as ort

ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', '..', 'web')
read = lambda f: open(os.path.join(ROOT, f), encoding='utf8').read()
ap = argparse.ArgumentParser(); ap.add_argument('games', type=int); ap.add_argument('pairs', nargs='+'); ap.add_argument('--nets'); ap.add_argument('--raw', action='store_true'); A = ap.parse_args()
HEAT = {int(l): (float(a), float(b)) for l, a, b in re.findall(r'(\d{3,4}): \[([\d.]+), ([\d.]+)\]', re.search(r'const HEAT = \{(.*?)\};', read('maia.js'), re.S)[1])}
IDX = {m: i for i, m in enumerate(re.findall(r"'([a-h][1-8][a-h][1-8][qrb]?)'", re.search(r'POLICY_MAP = \[(.*?)\];', read('lc0-codec.js'), re.S)[1]))}
rng, opt, NET = np.random.default_rng(7), ort.SessionOptions(), {}
opt.intra_op_num_threads = 1

def net(level):
    n = max(1100, level) if A.nets else min((1200, 1500, 1800), key=lambda x: abs(x - level))
    if n not in NET: NET[n] = ort.InferenceSession(os.path.join(A.nets or os.path.join(ROOT, 'maia'), f'maia-{n}.onnx'), opt)
    return NET[n]

# Вход сети: то же, что encodePosition в web/lc0-codec.js.
TYPES, BIT = (1, 2, 3, 4, 5, 6), np.arange(64, dtype=np.uint64)
snap = lambda b: [[b.pieces_mask(t, c) for t in TYPES] for c in (True, False)]
plane = lambda m: ((np.uint64(m) >> BIT) & np.uint64(1)).astype(np.float32).reshape(8, 8)
def encode(g):
    b, me, o = g['b'], g['b'].turn, np.zeros((112, 8, 8), np.float32)
    for i, h in enumerate(reversed(g['hist'][-8:])):
        for s, c in enumerate((me, not me)):
            for t, m in enumerate(h[0 if c else 1]):
                if m: p = plane(m); o[i * 13 + s * 6 + t] = p if me else p[::-1]
        if g['reps'][-1 - i]: o[i * 13 + 12] = 1
    for k, v in ((104, b.has_queenside_castling_rights(me)), (105, b.has_kingside_castling_rights(me)), (106, b.has_queenside_castling_rights(not me)), (107, b.has_kingside_castling_rights(not me)), (108, not me), (109, b.halfmove_clock), (111, 1)): o[k] = float(v)
    return o
CASTLE = {'e1g1': 'e1h1', 'e1c1': 'e1a1', 'e8g8': 'e8h8', 'e8c8': 'e8a8'}
def key(b, m):
    u = CASTLE[m.uci()] if b.is_castling(m) else m.uci()
    if not b.turn: u = u[0] + str(9 - int(u[1])) + u[2] + str(9 - int(u[3])) + u[4:]
    return u[:4] if u.endswith('n') else u
def choose(b, out, level):
    ms = list(b.legal_moves); p = np.array([out[IDX[key(b, m)]] for m in ms], float); p = np.exp(p - p.max()); p /= p.sum()
    t, cut = (1, .02) if A.raw else (HEAT[level][0 if A.nets else 1], .004)
    q = np.where(p >= cut, p, 0); q = np.where(q > 0, q ** (1 / t), 0) if q.sum() else (p == p.max()) * 1.
    return ms[rng.choice(len(ms), p=q / q.sum())]

def match(x, y):
    G = [{'b': (b := chess.Board()), 'hist': [snap(b)], 'reps': [0], 'seen': {b.epd(): 1}, 'w': (x, y) if i % 2 == 0 else (y, x), 'r': None} for i in range(A.games)]
    while live := [g for g in G if g['r'] is None]:
        for lv in {x, y}:
            T = [g for g in live if g['w'][0 if g['b'].turn else 1] == lv and g['r'] is None]
            if not T: continue
            out = net(lv).run(['/output/policy'], {'/input/planes': np.stack([encode(g) for g in T])})[0]
            for g, o in zip(T, out):
                b = g['b']; b.push(choose(b, o, lv)); e = b.epd(); n = g['seen'].get(e, 0); g['seen'][e] = n + 1; g['reps'].append(n); g['hist'].append(snap(b))
                if b.is_checkmate(): g['r'] = 0 if b.turn else 1
                elif b.is_stalemate() or b.is_insufficient_material() or n >= 2 or b.halfmove_clock >= 100: g['r'] = .5
                elif len(b.move_stack) >= 240:  # долгую партию судим по материалу
                    v = sum((len(b.pieces(t, True)) - len(b.pieces(t, False))) * k for t, k in zip(TYPES, (1, 3, 3, 5, 9, 0))); g['r'] = .5 if abs(v) < 3 else float(v > 0)
    s = np.array([g['r'] if i % 2 == 0 else 1 - g['r'] for i, g in enumerate(G)]); m, se = s.mean(), s.std() / len(s) ** .5
    elo = lambda p: -400 * math.log10(1 / min(max(p, .004), .996) - 1)
    print(f'{x} против {y}: {100 * m:.0f}% ± {100 * se:.0f}, разница {elo(m):+.0f} Эло ({elo(m - se):+.0f}…{elo(m + se):+.0f})', flush=True)

for p in A.pairs: match(*map(int, p.split(':')))
