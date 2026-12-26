// Каждое имя, которое модуль берёт из соседнего файла, там действительно экспортируется.
// После разбивки app.js на модули такая ошибка всплывает только в браузере, поэтому ловим её заранее.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync, existsSync } from 'node:fs';

const dir = new URL('../web/', import.meta.url);
const read = f => readFileSync(new URL(f, dir), 'utf8');
const files = readdirSync(dir).filter(f => f.endsWith('.js'));
const exported = (src, name) =>
  new RegExp(`export\\s+(async\\s+)?(function\\*?|const|let|var|class)\\s+${name}\\b`).test(src) ||
  [...src.matchAll(/export\s*\{([^}]*)\}/g)].some(m => m[1].split(',').some(x => x.trim().split(/\s+as\s+/).at(-1) === name));

test('импорты между модулями web/ сходятся с экспортами', () => {
  const bad = [];
  for (const f of files) {
    const src = read(f);
    for (const m of src.matchAll(/import\s*\{([^}]*)\}\s*from\s*'\.\/([\w./-]+\.js)'/g)) {
      if (!existsSync(new URL(m[2], dir))) { bad.push(`${f}: нет файла ${m[2]}`); continue; }
      const t = read(m[2]);
      for (const part of m[1].split(',')) {
        const name = part.trim().split(/\s+as\s+/)[0];
        if (name && !exported(t, name)) bad.push(`${f}: ${m[2]} не экспортирует ${name}`);
      }
    }
    for (const m of src.matchAll(/import\s+\*\s+as\s+(\w+)\s+from\s*'\.\/([\w./-]+\.js)'/g)) {
      if (!existsSync(new URL(m[2], dir))) { bad.push(`${f}: нет файла ${m[2]}`); continue; }
      const t = read(m[2]);
      for (const u of new Set([...src.matchAll(new RegExp(`\\b${m[1]}\\.(\\w+)`, 'g'))].map(x => x[1])))
        if (!exported(t, u)) bad.push(`${f}: ${m[2]} не экспортирует ${m[1]}.${u}`);
    }
  }
  assert.deepEqual(bad, []);
});
