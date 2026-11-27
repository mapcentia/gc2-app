import { expect, test } from 'vitest';
import { DEFAULT_SELECTION, loadSelection, saveSelection, stillThere } from './tileCacheSelection';

function memoryStorage(initial: Record<string, string> = {}) {
  const data = new Map(Object.entries(initial));
  return {
    data,
    getItem: (k: string) => data.get(k) ?? null,
    setItem: (k: string, v: string) => void data.set(k, v),
  };
}

const GRIDS = ['g20', '25832'];

test('what is saved is loaded again', () => {
  const s = memoryStorage();
  saveSelection(s, 'mydb', { schema: 'public', table: 'roads', grid: '25832' });
  expect(loadSelection(s, 'mydb', GRIDS)).toEqual({ schema: 'public', table: 'roads', grid: '25832' });
});

test('nothing saved gives the default', () => {
  expect(loadSelection(memoryStorage(), 'mydb', GRIDS)).toEqual(DEFAULT_SELECTION);
  expect(DEFAULT_SELECTION).toEqual({ schema: null, table: null, grid: 'g20' });
});

test('each database has its own selection', () => {
  const s = memoryStorage();
  saveSelection(s, 'mydb', { schema: 'public', table: null, grid: 'g20' });
  expect(loadSelection(s, 'other', GRIDS)).toEqual(DEFAULT_SELECTION);
});

test('without a database nothing is stored', () => {
  const s = memoryStorage();
  saveSelection(s, '', { schema: 'public', table: null, grid: 'g20' });
  expect(s.data.size).toBe(0);
  expect(loadSelection(s, '', GRIDS)).toEqual(DEFAULT_SELECTION);
});

test.each([
  ['not json', '{'],
  ['not an object', '"x"'],
  ['null', 'null'],
])('stored text that is %s gives the default', (_what, raw) => {
  expect(loadSelection(memoryStorage({ 'gc2app:tilecache:mydb': raw }), 'mydb', GRIDS)).toEqual(DEFAULT_SELECTION);
});

test('wrong field types and an unknown grid fall back per field', () => {
  const raw = JSON.stringify({ schema: 'public', table: 7, grid: 'gone' });
  expect(loadSelection(memoryStorage({ 'gc2app:tilecache:mydb': raw }), 'mydb', GRIDS)).toEqual({
    schema: 'public', table: null, grid: 'g20',
  });
});

test('a table without a schema is dropped', () => {
  const raw = JSON.stringify({ schema: null, table: 'roads', grid: 'g20' });
  expect(loadSelection(memoryStorage({ 'gc2app:tilecache:mydb': raw }), 'mydb', GRIDS).table).toBeNull();
});

test('storage that throws is ignored', () => {
  const broken = {
    getItem: () => { throw new Error('blocked'); },
    setItem: () => { throw new Error('blocked'); },
  };
  expect(loadSelection(broken, 'mydb', GRIDS)).toEqual(DEFAULT_SELECTION);
  expect(() => saveSelection(broken, 'mydb', DEFAULT_SELECTION)).not.toThrow();
});

test('stillThere keeps a name while the list is unknown, and drops one that is not in it', () => {
  expect(stillThere('public', undefined)).toBe('public');
  expect(stillThere('public', ['public', 'geo'])).toBe('public');
  expect(stillThere('gone', ['public'])).toBeNull();
  expect(stillThere(null, ['public'])).toBeNull();
});
