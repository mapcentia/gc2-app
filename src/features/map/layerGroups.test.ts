import { expect, test } from 'vitest';
import { groupIsOpen, groupLayers, layerInfoOf, type LayerInfo } from './layerGroups';

const info = (group: string | null): LayerInfo => ({ title: null, group, geomType: null });

test('layerInfoOf reads title, group and geometry type from the metadata', () => {
  expect(layerInfoOf({ title: 'Kommuner', group: 'Grænser', _geom_type: 'MULTIPOLYGON' })).toEqual({
    title: 'Kommuner', group: 'Grænser', geomType: 'MULTIPOLYGON',
  });
});

test.each([[undefined], [{}], [{ title: null, group: null, _geom_type: null }], [{ title: '  ', group: '', _geom_type: 7 }]])(
  'layerInfoOf gives nulls for missing or blank values: %j',
  (rel) => {
    expect(layerInfoOf(rel)).toEqual({ title: null, group: null, geomType: null });
  },
);

test('layerInfoOf trims the group, so " Veje" and "Veje" are one group', () => {
  expect(layerInfoOf({ group: ' Veje ' }).group).toBe('Veje');
});

test('groupLayers: named groups alphabetically, layers without a group last, layer order kept', () => {
  const groups: Record<string, string | null> = { a: 'Veje', b: null, c: 'adresser', d: 'Veje', e: 'Ærø', f: null };
  const out = groupLayers(['a', 'b', 'c', 'd', 'e', 'f'], (l) => info(groups[l]), 'da');
  expect(out).toEqual([
    { name: 'adresser', layers: ['c'] },
    { name: 'Veje', layers: ['a', 'd'] },
    { name: 'Ærø', layers: ['e'] },
    { name: null, layers: ['b', 'f'] },
  ]);
});

test('groupLayers: no layers gives no groups; only ungrouped layers give one group', () => {
  expect(groupLayers([], () => info(null))).toEqual([]);
  expect(groupLayers(['a', 'b'], () => info(null))).toEqual([{ name: null, layers: ['a', 'b'] }]);
});

test.each<[string, boolean | undefined, boolean, boolean, boolean]>([
  ['closed from the start', undefined, false, false, false],
  ['open when it is the only group', undefined, true, false, true],
  ['open when it holds a layer that is on', undefined, false, true, true],
  ['the user closing it wins over a layer that is on', false, false, true, false],
  ['the user closing it wins over being the only group', false, true, false, false],
  ['the user opening it wins', true, false, false, true],
])('groupIsOpen: %s', (_what, chosen, only, hasActive, want) => {
  expect(groupIsOpen(chosen, only, hasActive)).toBe(want);
});
