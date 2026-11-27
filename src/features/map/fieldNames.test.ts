import { expect, test } from 'vitest';
import type { ColumnInfo } from '@mapcentia/gc2-sdk';
import { bracketQuery, insertField, labelFieldNames, numericFieldNames, suggest } from './fieldNames';

const col = (name: string, type: string, extra: Partial<ColumnInfo> = {}): ColumnInfo => ({
  name, type, is_nullable: true, default_value: null, ...extra,
});

const columns: ColumnInfo[] = [
  col('the_geom', 'geometry(Polygon,25832)', { _typname: 'geometry' }),
  col('plannr', 'integer', { _typname: 'int4' }),
  col('plannavn', 'character varying(255)', { _typname: 'varchar' }),
  col('areal', 'double precision', { _typname: 'float8' }),
  col('big', 'bigint', { _typname: 'int8' }),
  col('small', 'smallint', { _typname: 'int2' }),
  col('pris', 'numeric(10,2)', { _typname: 'numeric' }),
  col('vinkel', 'real', { _typname: 'float4' }),
  col('tal_liste', 'integer[]', { _typname: 'int4', _is_array: true }),
  col('aktiv', 'boolean', { _typname: 'bool' }),
  col('dato', 'date', { _typname: 'date' }),
  col('geog', 'geography', { _typname: 'geography' }),
];

test('numericFieldNames: integer and decimal columns, sorted, no arrays', () => {
  expect(numericFieldNames(columns)).toEqual(['areal', 'big', 'plannr', 'pris', 'small', 'vinkel']);
});

test('numericFieldNames works from the type text when the server sends no _typname', () => {
  const plain = [
    col('a', 'integer'), col('b', 'numeric(10,2)'), col('c', 'double precision'), col('d', 'decimal'),
    col('e', 'text'), col('f', 'integer[]'), col('g', 'interval'), col('h', 'int8'), col('i', 'float4'),
  ];
  expect(numericFieldNames(plain)).toEqual(['a', 'b', 'c', 'd', 'h', 'i']);
});

test('labelFieldNames: every column except geometry, sorted', () => {
  expect(labelFieldNames(columns)).toEqual([
    'aktiv', 'areal', 'big', 'dato', 'plannavn', 'plannr', 'pris', 'small', 'tal_liste', 'vinkel',
  ]);
  expect(labelFieldNames([col('g', 'geometry(Point,4326)'), col('n', 'text')])).toEqual(['n']);
});

test.each<[string, string[]]>([
  ['', ['areal', 'plannavn', 'plannr']],
  ['plan', ['plannavn', 'plannr']],
  ['NR', ['plannr']],
  // A chosen field shows the whole list again, so another can be picked without clearing first.
  ['plannr', ['areal', 'plannavn', 'plannr']],
  ['12', []],
  ['x', []],
])('suggest for %j', (typed, want) => {
  expect(suggest(['areal', 'plannavn', 'plannr'], typed)).toEqual(want);
});

test.each<[string, number, string | null]>([
  ['Plan: [', 7, ''],
  ['Plan: [pla', 10, 'pla'],
  ['Plan: [plannr] ', 15, null],
  ['Plan: [plannr] [pl', 18, 'pl'],
  ['Plan: ', 6, null],
  // Only what is before the cursor counts.
  ['[abc', 2, 'a'],
])('bracketQuery(%j, %i) is %j', (text, cursor, want) => {
  expect(bracketQuery(text, cursor)).toBe(want);
});

test('insertField puts [name] at the cursor and leaves the rest', () => {
  expect(insertField('Plan:  slut', 6, 6, 'plannr')).toEqual({ text: 'Plan: [plannr] slut', cursor: 14 });
});

test('insertField into an empty text', () => {
  expect(insertField('', 0, 0, 'plannr')).toEqual({ text: '[plannr]', cursor: 8 });
});

test('insertField replaces the selected text', () => {
  expect(insertField('Plan: XXX!', 6, 9, 'plannr')).toEqual({ text: 'Plan: [plannr]!', cursor: 14 });
});

test('insertField completes a bracket the user has started typing', () => {
  expect(insertField('Plan: [pla', 10, 10, 'plannavn')).toEqual({ text: 'Plan: [plannavn]', cursor: 16 });
  expect(insertField('[ og mere', 1, 1, 'plannr')).toEqual({ text: '[plannr] og mere', cursor: 8 });
});

test('insertField builds the example one field at a time', () => {
  let s = insertField('Plan: ', 6, 6, 'plannr');
  s = insertField(`${s.text} `, s.cursor + 1, s.cursor + 1, 'plannavn');
  expect(s.text).toBe('Plan: [plannr] [plannavn]');
});
