import 'server-only';
import { extractTextItems, getDocumentProxy } from 'unpdf';

/** A statement as lines of text, each row of a table on its own line, read top to bottom and left to right. */
export async function pdfLines(data: Uint8Array, password?: string): Promise<string> {
  const { items } = await extractTextItems(await getDocumentProxy(data, password ? { password } : undefined));
  return items.slice(0, 10).map((page) => {
    const rows: { y: number; cells: { x: number; end: number; str: string }[] }[] = [];
    for (const { str, x, y, width } of page) {
      if (!str.trim()) continue;
      let row = rows.find((r) => Math.abs(r.y - y) < 3);
      if (!row) rows.push((row = { y, cells: [] }));
      row.cells.push({ x, end: x + width, str });
    }
    return rows.sort((a, b) => b.y - a.y).map((r) => {
      let line = '', end = -Infinity;
      for (const c of r.cells.sort((a, b) => a.x - b.x)) { line += (line && c.x - end > 1 ? ' ' : '') + c.str; end = c.end; }
      return line.replace(/\s+/g, ' ').trim();
    }).join('\n');
  }).join('\n');
}
