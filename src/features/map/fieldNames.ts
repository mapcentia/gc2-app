// Which of a layer's columns the style editor offers, and how a "[field]" reference
// is put into a label text.
import type { ColumnInfo } from '@mapcentia/gc2-sdk';

const NUMERIC_TYPNAMES = new Set(['int2', 'int4', 'int8', 'numeric', 'float4', 'float8']);
const NUMERIC_TYPE = /^(smallint|integer|bigint|int[248]|numeric|decimal|real|double precision|float[48])(\s*\(|$)/i;
const GEOMETRY_TYPE = /^(geometry|geography|raster)\b/i;

const isArray = (c: ColumnInfo) => c._is_array === true || c.type.trim().endsWith('[]');
const isNumeric = (c: ColumnInfo) =>
  !isArray(c) && (c._typname ? NUMERIC_TYPNAMES.has(c._typname) : NUMERIC_TYPE.test(c.type.trim()));
const isGeometry = (c: ColumnInfo) => GEOMETRY_TYPE.test(c._typname ?? c.type.trim());

const sortedNames = (columns: ColumnInfo[]) => columns.map((c) => c.name).sort((a, b) => a.localeCompare(b));

/** Columns a size, width, angle or offset can be bound to: integers and decimals. */
export function numericFieldNames(columns: ColumnInfo[]): string[] {
  return sortedNames(columns.filter(isNumeric));
}

/** Columns a label text can show: all but the geometry. */
export function labelFieldNames(columns: ColumnInfo[]): string[] {
  return sortedNames(columns.filter((c) => !isGeometry(c)));
}

/** The field names to offer for what is typed. An empty box or a chosen field offers them all. */
export function suggest(names: string[], typed: string): string[] {
  if (!typed || names.includes(typed)) return names;
  const needle = typed.toLowerCase();
  return names.filter((n) => n.toLowerCase().includes(needle));
}

/** What the user has typed after a "[" that is still open before the cursor; null when none is open. */
export function bracketQuery(text: string, cursor: number): string | null {
  const before = text.slice(0, cursor);
  const open = before.lastIndexOf('[');
  if (open < 0 || before.indexOf(']', open) >= 0) return null;
  return before.slice(open + 1);
}

/**
 * Put "[name]" in place of the selection start..end. A "[" the user has started
 * typing before the cursor is completed rather than doubled.
 */
export function insertField(text: string, start: number, end: number, name: string): { text: string; cursor: number } {
  const typed = bracketQuery(text, start);
  const from = typed === null ? start : start - typed.length - 1;
  const head = `${text.slice(0, from)}[${name}]`;
  return { text: head + text.slice(end), cursor: head.length };
}
