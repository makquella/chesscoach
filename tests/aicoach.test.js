import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import * as Ai from '../web/aicoach.js';
import * as B from '../web/backup.js';

describe('aicoach: extractMentionedMoves', () => {
  it('extracts RU/EN SAN, castling, and UCI while filtering illegal moves', () => {
    const start = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';
    const mvs = Ai.extractMentionedMoves('А что если Кf3, e2e4, или Фh5 или нелегальный Лh8?', start);
    assert.deepEqual(mvs.map(m => m.uci), ['g1f3', 'e2e4']);

    const cast = 'r1bqk2r/pppp1ppp/2n2n2/2b1p3/2B1P3/5N2/PPPP1PPP/RNBQK2R w KQkq - 4 4';
    const cm = Ai.extractMentionedMoves('Лучше O-O или Сxf7?', cast);
    assert.ok(cm.some(m => m.san === 'O-O'));
    assert.ok(cm.some(m => m.uci === 'c4f7'));
  });
});

describe('aicoach: buildCoachContext', () => {
  it('includes evals, Maia percentages, refutations, and grounding rule', () => {
    const ctx = Ai.buildCoachContext({
      fen: 'rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq - 0 1',
      ply: 1,
      moveSan: 'e4',
      note: { cls: 'book', loss: 0, text: 'Теоретический ход.' },
      evalBefore: { cp: 30, lines: [{ cp: 30, pv: ['e2e4', 'e7e5'] }] },
      evalAfter: { cp: 25 },
      maiaRow: [['e7e5', 34], ['c7c5', 28]],
      refutations: [{ san: 'e5', ev: { cp: 20 }, pvText: 'Nf3 Nc6' }],
    });
    assert.ok(ctx.includes('ТОЛЬКО на факты'));
    assert.ok(ctx.includes('34%'));
    assert.ok(ctx.includes('После e5'));
    assert.ok(ctx.includes('Nf3 Nc6'));
  });
});

describe('backup: strips transient _anSaved and ai.key while keeping g.an', () => {
  it('never leaks API key or internal flags into backup JSON', () => {
    const db = {
      games: [{ id: 'g1', moves: ['e2e4'], an: { v: 3 }, _anSaved: true }],
      srs: {},
      ai: { mode: 'openai', url: 'https://api.openai.com/v1/chat/completions', model: 'gpt-4o-mini', key: 'sk-secret' },
    };
    const raw = B.serialize(db);
    assert.ok(!raw.includes('sk-secret'));
    assert.ok(!raw.includes('_anSaved'));
    const parsed = JSON.parse(raw);
    assert.deepEqual(parsed.games[0].an, { v: 3 });
    assert.equal(parsed.ai.key, '');
  });
});
