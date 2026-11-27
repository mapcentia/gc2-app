import { expect, test } from 'vitest';
import { COLUMN_EXTRAS, RELATION_EXTRAS, bulkValues, changedValues, readValues, visibleExtras } from './metaExtras';

const keys = (defs: { key: string }[]) => defs.map((d) => d.key);

test('the relation extras: tags first, then the switches, then the texts', () => {
  expect(keys(RELATION_EXTRAS)).toEqual([
    'tags',
    'enable_ows', 'editable', 'base_layer', 'tile_cache', 'not_queryable', 'skip_conflict', 'enable_sql_filter',
    'note', 'meta_url', 'legend_url', 'feature_id', 'wms_source', 'wms_client_epsgs', 'bitmap_source', 'trigger_table',
  ]);
});

test('the column extras: the switches, then the texts', () => {
  expect(keys(COLUMN_EXTRAS)).toEqual([
    'mouseover', 'searchable', 'filter', 'not_exportable', 'autocomplete', 'conflict', 'link', 'ignore', 'image',
    'desc', 'content', 'link_prefix', 'link_suffix', 'template',
  ]);
});

test('visibleExtras hides the four settings only the owner is sent', () => {
  const hidden = ['wms_source', 'wms_client_epsgs', 'bitmap_source', 'trigger_table'];
  expect(keys(visibleExtras(RELATION_EXTRAS, true))).toEqual(keys(RELATION_EXTRAS));
  expect(keys(visibleExtras(RELATION_EXTRAS, false))).toEqual(keys(RELATION_EXTRAS).filter((k) => !hidden.includes(k)));
  expect(keys(visibleExtras(COLUMN_EXTRAS, false))).toEqual(keys(COLUMN_EXTRAS));
});

test('readValues gives every setting a value the inputs can show', () => {
  const v = readValues(RELATION_EXTRAS, { tags: ['a'], editable: true, note: 'x', meta_url: null });
  expect(v.tags).toEqual(['a']);
  expect(v.editable).toBe(true);
  expect(v.enable_ows).toBe(false);
  expect(v.note).toBe('x');
  expect(v.meta_url).toBe('');
  expect(v.legend_url).toBe('');
  expect(Object.keys(v)).toEqual(keys(RELATION_EXTRAS));
});

test('readValues without metadata: empty tags, switches off, empty texts', () => {
  expect(readValues(RELATION_EXTRAS, undefined)).toMatchObject({ tags: [], editable: false, note: '' });
  expect(readValues(RELATION_EXTRAS, { tags: null }).tags).toEqual([]);
});

test('changedValues: only what differs from what was read, empty text and no tags as null', () => {
  const before = readValues(RELATION_EXTRAS, { tags: ['a'], editable: true, note: 'x', meta_url: 'http://m' });
  expect(changedValues(RELATION_EXTRAS, before, before)).toBeNull();
  expect(
    changedValues(RELATION_EXTRAS, before, { ...before, tags: [], editable: false, note: 'y', meta_url: '  ' }),
  ).toEqual({ tags: null, editable: false, note: 'y', meta_url: null });
});

test('changedValues: tags in another order or as a new equal list are not a change', () => {
  const before = readValues(RELATION_EXTRAS, { tags: ['a', 'b'] });
  expect(changedValues(RELATION_EXTRAS, before, { ...before, tags: ['a', 'b'] })).toBeNull();
  expect(changedValues(RELATION_EXTRAS, before, { ...before, tags: ['b', 'a'] })).toEqual({ tags: ['b', 'a'] });
});

test('changedValues: a switch that was never set and is left off is not sent', () => {
  const before = readValues(COLUMN_EXTRAS, {});
  expect(changedValues(COLUMN_EXTRAS, before, { ...before, searchable: false })).toBeNull();
  expect(changedValues(COLUMN_EXTRAS, before, { ...before, searchable: true })).toEqual({ searchable: true });
});

test('bulkValues: the ticked settings only, with the same empties as null', () => {
  expect(
    bulkValues(COLUMN_EXTRAS, { searchable: true, desc: true, link: false, template: true }, { searchable: undefined, desc: ' Beskrivelse ', link: true, template: '' }),
  ).toEqual({ searchable: false, desc: 'Beskrivelse', template: null });
  expect(bulkValues(RELATION_EXTRAS, { tags: true }, { tags: ['x'] })).toEqual({ tags: ['x'] });
  expect(bulkValues(RELATION_EXTRAS, { tags: true }, {})).toEqual({ tags: null });
});

test('bulkValues: nothing ticked gives an empty patch', () => {
  expect(bulkValues(COLUMN_EXTRAS, {}, { desc: 'x' })).toEqual({});
});
