// Статистика по всем дебютам за один проход по партиям (без повторных полных replay).
import { replayHead } from './core.js';

const GAME_PTS = { d: 0.5, 1: 1, 0: 0 };
const CC_PTS = { 'Победа': 1, 'Поражение': 0, 'Ничья': 0.5 };

export function computeAllOpStats(courses, games, ccCache, scoreOf) {
  const st = new Map(courses.map(c => [c, { n: 0, s: 0 }]));
  const seen = new Map(courses.map(c => [c, new Set()]));
  const bySide = { w: [], b: [] };
  for (const c of courses) if (bySide[c.side]) bySide[c.side].push(c);

  const apply = (side, url, head, pts) => {
    if (pts == null) return;
    const list = bySide[side];
    if (!list || !list.length) return;
    for (const c of list) {
      const sc = seen.get(c);
      if ((url && sc.has(url)) || !c.key.test(head)) continue;
      if (url) sc.add(url);
      const r = st.get(c);
      r.n++;
      r.s += pts;
    }
  };

  for (const g of games || []) {
    if (!g.hero) continue;
    const pts = GAME_PTS[scoreOf(g)];
    if (pts == null) continue;
    apply(g.hero, g.url, replayHead(g, 8), pts);
  }

  for (const months of Object.values(ccCache || {})) {
    for (const list of Object.values(months || {})) {
      for (const g of list || []) {
        const pts = CC_PTS[g.res];
        if (pts == null) continue;
        g.head ??= g.pgn.replace(/^\[.*\]$/gm, '').replace(/\{[^}]*\}/g, '').replace(/\d+\.+/g, ' ').trim().split(/\s+/).slice(0, 8).join(' ') + ' ';
        apply(g.side, g.url, g.head, pts);
      }
    }
  }

  return st;
}

export function pickWeakest(courses, st, isNewLine) {
  return courses
    .filter(c => st.get(c).n >= 3 && c.lines.some((l, k) => isNewLine(c, k)))
    .sort((a, b) => {
      const sa = st.get(a), sb = st.get(b);
      return (sb.n - sb.s) - (sa.n - sa.s);
    })[0];
}
