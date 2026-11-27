import { expect, test } from 'vitest';
import { parseSymbols, symbolShape, type MapSymbol } from './symbols';

const triangle: MapSymbol = { name: 'triangle', type: 'vector', filled: true, points: [[0, 1], [0.5, 0], [1, 1], [0, 1]] };
const circle: MapSymbol = { name: 'circle', type: 'ellipse', filled: true, points: [[1, 1]] };
const hatch: MapSymbol = { name: 'hatch1', type: 'vector', filled: false, points: [[0, 1], [1, 0]] };
const arrow: MapSymbol = {
  name: 'arrow', type: 'vector', filled: true,
  points: [[0, 0.4], [3, 0.4], [3, 0], [5, 0.8], [3, 1.6], [3, 1.2], [0, 1.2], [0, 0.4]],
  anchorpoint: [0, 0.5],
};

test('parseSymbols reads the list as the API sends it', () => {
  const body = [
    { name: 'triangle', type: 'vector', filled: true, points: [[0, 1], [0.5, 0], [1, 1], [0, 1]] },
    { name: 'circle', type: 'ellipse', filled: true, points: [[1, 1]], anchorpoint: null },
    { name: 'arrow', type: 'vector', filled: true, points: arrow.points, anchorpoint: [0, 0.5] },
  ];
  expect(parseSymbols(body)).toEqual([triangle, circle, arrow]);
});

test.each([[null], [undefined], ['x'], [{ symbols: [] }], [{ name: 'circle' }]])(
  'parseSymbols gives no symbols for a body that is not a list: %j',
  (body) => {
    expect(parseSymbols(body)).toEqual([]);
  },
);

test('parseSymbols keeps a name whose shape it cannot read, without a shape', () => {
  const body = [
    { name: 'odd', type: 'pixmap', filled: 'yes', points: 'x' },
    { name: 'half', type: 'vector', filled: true, points: [[0, 1], ['a', 2], [1]] },
    { name: '' },
    { type: 'vector' },
    7,
  ];
  expect(parseSymbols(body)).toEqual([
    { name: 'odd', type: 'other', filled: false, points: [] },
    { name: 'half', type: 'vector', filled: true, points: [] },
  ]);
});

test('parseSymbols drops a name that is listed twice', () => {
  expect(parseSymbols([{ name: 'a' }, { name: 'a' }, { name: 'b' }]).map((s) => s.name)).toEqual(['a', 'b']);
});

test('a filled vector symbol becomes a closed path that fills the box inside a 1px margin', () => {
  expect(symbolShape(triangle, 14)).toEqual({ kind: 'path', d: 'M1 13L7 1L13 13L1 13Z', filled: true });
});

test('an unfilled vector symbol becomes an open path', () => {
  expect(symbolShape(hatch, 14)).toEqual({ kind: 'path', d: 'M1 13L13 1', filled: false });
});

test('a symbol that is wider than tall keeps its proportions and is centred', () => {
  // 5 wide, 1.6 tall: scale 12/5 = 2.4, height 3.84, top at (14 - 3.84) / 2 = 5.08.
  expect(symbolShape(arrow, 14)).toEqual({
    kind: 'path',
    d: 'M1 6.04L8.2 6.04L8.2 5.08L13 7L8.2 8.92L8.2 7.96L1 7.96L1 6.04Z',
    filled: true,
  });
});

test('circle becomes an ellipse in the middle of the box', () => {
  expect(symbolShape(circle, 14)).toEqual({ kind: 'ellipse', cx: 7, cy: 7, rx: 6, ry: 6, filled: true });
});

// Their shape is a dot or a bar; the dashes come from the style's pattern and gap.
test.each(['dashed1', 'continue', 'dash-dot-dot', 'dot-dot', 'dashed-line-short', 'dashed-line-long', 'dash-dot'])(
  'the line symbol %s gets no drawing',
  (name) => {
    expect(symbolShape({ name, type: 'ellipse', filled: true, points: [[1, 1]] }, 14)).toBeNull();
  },
);

test.each<[string, MapSymbol]>([
  ['no points', { name: 'x', type: 'vector', filled: true, points: [] }],
  ['one point', { name: 'x', type: 'vector', filled: true, points: [[1, 1]] }],
  ['all points the same', { name: 'x', type: 'vector', filled: true, points: [[1, 1], [1, 1]] }],
  ['unknown type', { name: 'x', type: 'other', filled: false, points: [[0, 0], [1, 1]] }],
  ['circle with no size', { name: 'circle', type: 'ellipse', filled: true, points: [[0, 0]] }],
])('a symbol with %s gets no drawing', (_what, sym) => {
  expect(symbolShape(sym, 14)).toBeNull();
});
