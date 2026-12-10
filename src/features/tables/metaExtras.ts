// The metadata settings that sit behind the "More" button of a table row and of
// a column row: which they are, and how they are read from and written to
// patchMetaData. The same definitions drive the single and the bulk forms.

/** 'json' is a text holding nothing, `*`, a JSON list or a JSON object. */
export type ExtraKind = 'switch' | 'text' | 'textarea' | 'tags' | 'json';

export interface ExtraDef<K extends string = string> {
  key: K;
  kind: ExtraKind;
  /** The server sends the value to the database owner only. */
  ownerOnly?: boolean;
}

const def = <K extends string>(key: K, kind: ExtraKind, ownerOnly = false): ExtraDef<K> => ({ key, kind, ownerOnly });

/** Settings of a relation, in the order shown. */
export const RELATION_EXTRAS = [
  def('tags', 'tags'),
  def('enable_ows', 'switch'),
  def('editable', 'switch'),
  def('base_layer', 'switch'),
  def('tile_cache', 'switch'),
  def('not_queryable', 'switch'),
  def('skip_conflict', 'switch'),
  def('enable_sql_filter', 'switch'),
  def('note', 'textarea'),
  def('meta_url', 'text'),
  def('legend_url', 'text'),
  def('feature_id', 'text'),
  def('wms_source', 'text', true),
  def('wms_client_epsgs', 'text', true),
  def('bitmap_source', 'text', true),
  def('trigger_table', 'text', true),
];

/** Settings of a column, in the order shown. */
export const COLUMN_EXTRAS = [
  def('mouseover', 'switch'),
  def('searchable', 'switch'),
  def('filter', 'switch'),
  def('not_exportable', 'switch'),
  def('autocomplete', 'switch'),
  def('conflict', 'switch'),
  def('link', 'switch'),
  def('ignore', 'switch'),
  def('image', 'switch'),
  def('desc', 'textarea'),
  def('content', 'text'),
  def('link_prefix', 'text'),
  def('link_suffix', 'text'),
  def('template', 'textarea'),
  def('properties', 'json'),
];

export type RelationExtraKey = (typeof RELATION_EXTRAS)[number]['key'];
export type ColumnExtraKey = (typeof COLUMN_EXTRAS)[number]['key'];
export type ExtraKey = RelationExtraKey | ColumnExtraKey;

export type ExtraValues = Record<string, unknown>;

/** The settings a user may see: the owner-only ones are not sent to sub-users. */
export function visibleExtras<D extends ExtraDef>(defs: D[], isOwner: boolean): D[] {
  return isOwner ? defs : defs.filter((d) => !d.ownerOnly);
}

/** What a 'json' text stands for; `undefined` when it is neither empty, `*`, a JSON list nor a JSON object. */
function parseJson(text: string): unknown {
  const trimmed = text.trim();
  if (!trimmed) return null;
  if (trimmed === '*') return '*';
  try {
    const parsed: unknown = JSON.parse(trimmed);
    return typeof parsed === 'object' && parsed !== null ? parsed : undefined;
  } catch {
    return undefined;
  }
}

/** A value as the inputs show it: a boolean, a string, or a list of tags. */
function shown(kind: ExtraKind, value: unknown): unknown {
  if (kind === 'json') {
    if (typeof value === 'string') return value;
    return value === null || value === undefined ? '' : JSON.stringify(value, null, 2);
  }
  if (kind === 'switch') return value === true;
  if (kind === 'tags') return Array.isArray(value) ? value.filter((v): v is string => typeof v === 'string') : [];
  return typeof value === 'string' ? value : '';
}

/** A value as patchMetaData takes it: an empty text or no tags is null. */
function stored(kind: ExtraKind, value: unknown): unknown {
  const v = shown(kind, value);
  if (kind === 'json') return parseJson(v as string);
  if (kind === 'switch') return v;
  if (kind === 'tags') return (v as string[]).length ? v : null;
  return (v as string).trim() || null;
}

/** Every setting with a value the inputs can show, from a relation's or a column's metadata. */
export function readValues(defs: ExtraDef[], meta: Record<string, unknown> | undefined): ExtraValues {
  return Object.fromEntries(defs.map((d) => [d.key, shown(d.kind, meta?.[d.key])]));
}

/** What to send for the settings that differ from what was read; null when none does. */
export function changedValues(defs: ExtraDef[], before: ExtraValues, after: ExtraValues): ExtraValues | null {
  const patch: ExtraValues = {};
  for (const d of defs) {
    // A text that was not touched is not sent, whatever it holds.
    if (d.kind === 'json' && before[d.key] === after[d.key]) continue;
    const was = stored(d.kind, before[d.key]);
    const is = stored(d.kind, after[d.key]);
    if (is === undefined) continue;
    if (JSON.stringify(was) !== JSON.stringify(is)) patch[d.key] = is;
  }
  return Object.keys(patch).length ? patch : null;
}

/** The changed 'json' settings whose text cannot be sent. */
export function invalidKeys(defs: ExtraDef[], before: ExtraValues, after: ExtraValues): string[] {
  return defs
    .filter((d) => d.kind === 'json' && before[d.key] !== after[d.key] && stored(d.kind, after[d.key]) === undefined)
    .map((d) => d.key);
}

/** What to send for the settings ticked in a bulk form. */
export function bulkValues(defs: ExtraDef[], ticked: Record<string, boolean>, values: ExtraValues): ExtraValues {
  return Object.fromEntries(defs.filter((d) => ticked[d.key]).map((d) => [d.key, stored(d.kind, values[d.key])]));
}
