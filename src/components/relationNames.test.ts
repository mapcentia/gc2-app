import { expect, test } from 'vitest';
import { relationNames } from './relationNames';

const meta = (rels: Record<string, unknown>) => ({ relations: rels });

test('every relation of the schema, from the table list and the metadata together, sorted', () => {
  expect(
    relationNames('dar', [{ name: 'adresse' }, { name: 'adresse_view' }], meta({
      'dar.adresse': {}, 'dar.fremmed': { _rel_type: 'FOREIGN TABLE' }, 'dar.mat': { _rel_type: 'MATERIALIZED VIEW' },
    })),
  ).toEqual(['adresse', 'adresse_view', 'fremmed', 'mat']);
});

test('a relation in both sources is listed once', () => {
  expect(relationNames('dar', [{ name: 'a' }], meta({ 'dar.a': {} }))).toEqual(['a']);
});

test('metadata of other schemas is left out, also when the schema name is a prefix of another', () => {
  expect(relationNames('dar', [], meta({ 'dar.a': {}, 'dar2.b': {}, 'x.dar.c': {} }))).toEqual(['a']);
});

test('a relation name with a dot in it is kept whole', () => {
  expect(relationNames('dar', [], meta({ 'dar.a.b': {} }))).toEqual(['a.b']);
});

test('either source may be missing or empty', () => {
  expect(relationNames('dar', undefined, undefined)).toEqual([]);
  expect(relationNames('dar', [{ name: 'a' }], undefined)).toEqual(['a']);
  expect(relationNames('dar', undefined, meta({ 'dar.b': {} }))).toEqual(['b']);
  // The metadata answers with an empty list, not an object, when nothing matches.
  expect(relationNames('dar', [{ name: 'a' }], { relations: [] })).toEqual(['a']);
});

test('no schema chosen gives nothing', () => {
  expect(relationNames(null, [{ name: 'a' }], meta({ 'dar.b': {} }))).toEqual([]);
});
