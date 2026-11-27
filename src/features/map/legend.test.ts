import { expect, test } from 'vitest';
import type { Legend } from '@mapcentia/gc2-sdk';
import { legendRows, showsLegend } from './legend';

const PNG = 'iVBORw0KGgo=';

const legends: Legend[] = [
  {
    id: 'dagi.kommune',
    title: 'Kommuner',
    classes: [
      { name: 'Nord', expression: "[region]='1081'", img: PNG },
      { name: 'Syd', expression: null, img: null },
    ],
  },
  { id: 'dagi.qgis', title: 'QGIS', classes: [{ name: null, expression: null, img: PNG }] },
  { id: 'dagi.tom', title: 'Tom', classes: [] },
  { id: 'dagi.rod', title: 'Rod', classes: [{ name: null, expression: null, img: null }, { name: '  ', expression: null, img: PNG }] },
];

test('legendRows: one row per class with name and a data URL for the picture', () => {
  expect(legendRows(legends, 'dagi.kommune')).toEqual([
    { key: '0', name: 'Nord', image: `data:image/png;base64,${PNG}` },
    { key: '1', name: 'Syd', image: null },
  ]);
});

test('legendRows: an external legend is a picture without a name', () => {
  expect(legendRows(legends, 'dagi.qgis')).toEqual([{ key: '0', name: null, image: `data:image/png;base64,${PNG}` }]);
});

test('legendRows: a class with neither name nor picture is left out; a blank name counts as none', () => {
  expect(legendRows(legends, 'dagi.rod')).toEqual([{ key: '1', name: null, image: `data:image/png;base64,${PNG}` }]);
});

test.each([['dagi.tom'], ['dagi.findes_ikke']])('legendRows: nothing for %s', (id) => {
  expect(legendRows(legends, id)).toEqual([]);
});

test('legendRows: nothing while the legends have not loaded', () => {
  expect(legendRows(undefined, 'dagi.kommune')).toEqual([]);
});

// The legend shows the layer's saved MapServer style; GeoJSON and MVT are drawn by the app.
test.each<[Parameters<typeof showsLegend>[0], boolean]>([
  ['wms', true], ['tiles', true], ['geojson', false], ['mvt', false],
])('showsLegend(%s) is %s', (mode, want) => {
  expect(showsLegend(mode)).toBe(want);
});
