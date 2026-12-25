// Выполняется в странице приложения: строит web/book.json из openings.tsv (текст передаётся в TSV).
async (tsv) => {
  const { Chess } = await import('./lib/chess.js');
  const book = {}, key = f => f.split(' ').slice(0, 4).join(' ');
  for (const line of tsv.trim().split(/\r?\n/)) {
    const [eco, name, pgn] = line.split('\t'), ch = new Chess();
    for (const t of pgn.split(' ')) if (!/^\d+\./.test(t)) { ch.move(t); const k = key(ch.fen()); if (!(k in book)) book[k] = 0; }
    book[key(ch.fen())] = [eco, name];
  }
  return JSON.stringify(book);
}
