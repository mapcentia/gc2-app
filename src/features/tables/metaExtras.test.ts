import { expect, test } from 'vitest';
import { COLUMN_EXTRAS, RELATION_EXTRAS, bulkValues, invalidKeys, changedValues, readValues, visibleExtras } from './metaExtras';

const keys = (defs: { key: string }[]) => defs.map((d) => d.key);

test('the relation extras: tags first, then the switches, then the texts', () => {
  expect(keys(RELATION_EXTRAS)).toEqual([
    'tags',
    'enable_ows', 'editable', 'base_layer', 'tile_cache', 'not_queryable', 'skip_conflict', 'enable_sql_filter',
    'note', 'meta_url', 'legend_url', 'feature_id', 'wms_source', 'wms_client_epsgs', 'bitmap_source', 'trigger_table',
  ]);
});

test('the column extras: the switches, then the texts, then properties', () => {
  expect(keys(COLUMN_EXTRAS)).toEqual([
    'mouseover', 'searchable', 'filter', 'not_exportable', 'autocomplete', 'conflict', 'link', 'ignore', 'image',
    'desc', 'content', 'link_prefix', 'link_suffix', 'template', 'properties',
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

const props = (value: unknown) => readValues(COLUMN_EXTRAS, { properties: value });

test('properties are shown as text: empty when not set, * as it is, lists and objects as JSON', () => {
  expect(props(null).properties).toBe('');
  expect(props(undefined).properties).toBe('');
  expect(props('*').properties).toBe('*');
  expect(JSON.parse(props(['a', 'b']).properties as string)).toEqual(['a', 'b']);
  expect(JSON.parse(props({ Alias: 'value' }).properties as string)).toEqual({ Alias: 'value' });
});

test('properties are sent as null, "*", a list or an object, and only when the text was changed', () => {
  const before = props({ Alias: 'value' });
  expect(changedValues(COLUMN_EXTRAS, before, { ...before })).toBeNull();
  expect(changedValues(COLUMN_EXTRAS, before, { ...before, desc: 'x' })).toEqual({ desc: 'x' });
  expect(changedValues(COLUMN_EXTRAS, before, { ...before, properties: '  ' })).toEqual({ properties: null });
  expect(changedValues(COLUMN_EXTRAS, before, { ...before, properties: ' * ' })).toEqual({ properties: '*' });
  expect(changedValues(COLUMN_EXTRAS, before, { ...before, properties: '["a","b"]' })).toEqual({ properties: ['a', 'b'] });
  const lookup = { _rel: 'public.types', _value: 'id', _text: 'name' };
  expect(changedValues(COLUMN_EXTRAS, props(null), { ...props(null), properties: JSON.stringify(lookup) })).toEqual({ properties: lookup });
});

test('properties with the same content in another layout are not sent', () => {
  const before = props({ Alias: 'value' });
  expect(changedValues(COLUMN_EXTRAS, before, { ...before, properties: '{"Alias":"value"}' })).toBeNull();
});

test('invalidKeys names properties that are neither empty, *, a JSON list nor a JSON object', () => {
  const before = props(null);
  const bad = (text: string) => invalidKeys(COLUMN_EXTRAS, before, { ...before, properties: text });
  expect(bad('')).toEqual([]);
  expect(bad('*')).toEqual([]);
  expect(bad('["a"]')).toEqual([]);
  expect(bad('{"a":"b"}')).toEqual([]);
  expect(bad('{a:b}')).toEqual(['properties']);
  expect(bad('"text"')).toEqual(['properties']);
  expect(bad('12')).toEqual(['properties']);
  expect(bad('null')).toEqual(['properties']);
});

test('a stored value the field cannot write back does not block saving until it is changed', () => {
  const before = props('odd');
  expect(invalidKeys(COLUMN_EXTRAS, before, { ...before })).toEqual([]);
  expect(changedValues(COLUMN_EXTRAS, before, { ...before, searchable: true })).toEqual({ searchable: true });
});

test('invalid properties are left out of what is sent', () => {
  const before = props(null);
  expect(changedValues(COLUMN_EXTRAS, before, { ...before, properties: '{a', searchable: true })).toEqual({ searchable: true });
});

test('the bulk form sends ticked properties: null when empty, else what the text stands for', () => {
  expect(bulkValues(COLUMN_EXTRAS, { properties: true }, {})).toEqual({ properties: null });
  expect(bulkValues(COLUMN_EXTRAS, { properties: true }, { properties: '*' })).toEqual({ properties: '*' });
  expect(bulkValues(COLUMN_EXTRAS, { properties: true }, { properties: '["a"]' })).toEqual({ properties: ['a'] });
  expect(bulkValues(COLUMN_EXTRAS, { properties: false }, { properties: '["a"]' })).toEqual({});
});

test('invalidKeys works from an empty bulk form', () => {
  expect(invalidKeys(COLUMN_EXTRAS, {}, {})).toEqual([]);
  expect(invalidKeys(COLUMN_EXTRAS, {}, { properties: '{a' })).toEqual(['properties']);
});
