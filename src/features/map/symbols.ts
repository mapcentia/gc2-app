// The MapServer symbols a style can name, as listed by GET /api/v4/symbols, and
// the small drawing shown next to a symbol's name.

export interface MapSymbol {
  /** Exactly what a style's `symbol` takes. */
  name: string;
  type: 'vector' | 'ellipse' | 'other';
  filled: boolean;
  /** [x, y] pairs in mapfile order; y grows downwards. Empty when the shape could not be read. */
  points: [number, number][];
  anchorpoint?: [number, number];
}

const isPair = (p: unknown): p is [number, number] =>
  Array.isArray(p) && p.length === 2 && p.every((n) => typeof n === 'number' && Number.isFinite(n));

/**
 * The symbols in a response body. Anything that is not a list gives none, so a
 * server without the endpoint leaves the Symbol box a plain text box. A symbol
 * whose shape cannot be read keeps its name and loses the shape.
 */
export function parseSymbols(body: unknown): MapSymbol[] {
  if (!Array.isArray(body)) return [];
  const seen = new Set<string>();
  const symbols: MapSymbol[] = [];
  for (const item of body) {
    if (item === null || typeof item !== 'object') continue;
    const { name, type, filled, points, anchorpoint } = item as Record<string, unknown>;
    if (typeof name !== 'string' || !name || seen.has(name)) continue;
    seen.add(name);
    const symbol: MapSymbol = {
      name,
      type: type === 'vector' || type === 'ellipse' ? type : 'other',
      filled: filled === true,
      points: Array.isArray(points) && points.every(isPair) ? points : [],
    };
    if (isPair(anchorpoint)) symbol.anchorpoint = anchorpoint;
    symbols.push(symbol);
  }
  return symbols;
}

export type SymbolShape =
  | { kind: 'path'; d: string; filled: boolean }
  | { kind: 'ellipse'; cx: number; cy: number; rx: number; ry: number; filled: boolean };

const MARGIN = 1;
const round = (n: number) => Math.round(n * 100) / 100;

/**
 * What to draw for a symbol in a box of `box` × `box` px, or null for no drawing.
 *
 * Vector symbols are drawn from their points. Of the ellipses only "circle" is
 * drawn: the others (dashed1, dot-dot, dash-dot, …) are the same dot or a bar,
 * and get their look from the style's pattern and gap, so a drawing would mislead.
 */
export function symbolShape(symbol: MapSymbol, box: number): SymbolShape | null {
  const room = box - 2 * MARGIN;
  if (symbol.type === 'ellipse') {
    if (symbol.name !== 'circle' || symbol.points.length !== 1) return null;
    const [w, h] = symbol.points[0];
    const largest = Math.max(w, h);
    if (!(w > 0 && h > 0)) return null;
    return {
      kind: 'ellipse',
      cx: box / 2,
      cy: box / 2,
      rx: round(((w / largest) * room) / 2),
      ry: round(((h / largest) * room) / 2),
      filled: symbol.filled,
    };
  }
  if (symbol.type !== 'vector' || symbol.points.length < 2) return null;
  const xs = symbol.points.map((p) => p[0]);
  const ys = symbol.points.map((p) => p[1]);
  const minX = Math.min(...xs);
  const minY = Math.min(...ys);
  const width = Math.max(...xs) - minX;
  const height = Math.max(...ys) - minY;
  const largest = Math.max(width, height);
  if (largest === 0) return null;
  const scale = room / largest;
  const left = (box - width * scale) / 2;
  const top = (box - height * scale) / 2;
  const d = symbol.points
    .map(([x, y], i) => `${i === 0 ? 'M' : 'L'}${round(left + (x - minX) * scale)} ${round(top + (y - minY) * scale)}`)
    .join('');
  return { kind: 'path', d: symbol.filled ? `${d}Z` : d, filled: symbol.filled };
}
