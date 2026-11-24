import { expect, test } from 'vitest';
import type { SeedJob, SeedJobStatus } from '@mapcentia/gc2-sdk';
import type { SeedCapabilities } from './capabilities';
import { canRepeat, jobToFormValues, jobToInput, splitTilesetId, toTilesetId } from './repeatJob';

function job(over: Partial<SeedJob>): SeedJob {
  return {
    uuid: 'u',
    name: 'roads',
    status: 'succeeded',
    stale: false,
    username: null,
    tileset: 'public.roads',
    grid: 'g20',
    zoom_start: 3,
    zoom_end: 9,
    extent_layer: null,
    threads: null,
    host: null,
    pid: null,
    created: '',
    started: null,
    finished: null,
    heartbeat: null,
    cancel_requested: null,
    error: null,
    _links: { self: '' },
    ...over,
  };
}

const levels = (max: number) => Array.from({ length: max + 1 }, (_, i) => i);
const caps: SeedCapabilities = {
  tilesets: [
    { id: 'public.roads', title: 'roads', grids: ['g20'], kind: 'raster' },
    { id: 'public.roads.mvt', title: 'roads', grids: ['g20'], kind: 'mvt' },
    { id: 'public', title: 'public', grids: ['g20', 'dk'], kind: 'raster' },
  ],
  grids: {
    g20: { id: 'g20', crs: null, levels: levels(20), tilesPerLevel: levels(20) },
    dk: { id: 'dk', crs: null, levels: levels(5), tilesPerLevel: levels(5) },
  },
};

test.each<[SeedJobStatus | null, boolean]>([
  ['succeeded', true], ['failed', true], ['cancelled', true], ['pending', false], ['running', false], [null, false],
])('canRepeat for status %s is %s', (status, want) => {
  expect(canRepeat(job({ status }))).toBe(want);
});

test('canRepeat is false for a legacy job without parameters', () => {
  expect(canRepeat(job({ tileset: null, grid: null, zoom_start: null, zoom_end: null }))).toBe(false);
});

test('jobToInput carries the seven values', () => {
  expect(jobToInput(job({ extent_layer: 'public.area', threads: 4 }))).toEqual({
    tileset: 'public.roads', grid: 'g20', zoom_start: 3, zoom_end: 9, name: 'roads', extent_layer: 'public.area', threads: 4,
  });
});

test('jobToInput omits extent_layer and threads when null', () => {
  expect(jobToInput(job({}))).toEqual({ tileset: 'public.roads', grid: 'g20', zoom_start: 3, zoom_end: 9, name: 'roads' });
});

test.each<[string, [string, string]]>([
  ['public.roads', ['public', 'roads']],
  ['public.roads.mvt', ['public', 'roads.mvt']],
  ['public.mvt', ['public', 'mvt']],
  ['public', ['public', '*']],
])('splitTilesetId(%s) round-trips through toTilesetId', (id, want) => {
  expect(splitTilesetId(id)).toEqual(want);
  expect(toTilesetId(...splitTilesetId(id))).toBe(id);
});

test('jobToFormValues fills every field, clearing the optional ones', () => {
  const r = jobToFormValues(job({}), caps);
  expect(r).toEqual({
    ok: true, kind: 'raster', gridGone: false,
    values: {
      tileset_schema: 'public', tileset_layer: 'roads', grid: 'g20', zoom: [3, 9],
      extent_schema: undefined, extent_table: undefined, threads: undefined, name: 'roads',
    },
  });
  // toEqual ignores undefined keys; the keys must be there so setFieldsValue clears the fields.
  expect(r.ok && Object.keys(r.values).sort()).toEqual(
    ['extent_schema', 'extent_table', 'grid', 'name', 'threads', 'tileset_layer', 'tileset_schema', 'zoom'],
  );
});

test('jobToFormValues: extent, threads and an mvt tileset', () => {
  const r = jobToFormValues(job({ tileset: 'public.roads.mvt', extent_layer: 'geo.area', threads: 2 }), caps);
  expect(r).toMatchObject({
    ok: true, kind: 'mvt',
    values: { tileset_layer: 'roads.mvt', extent_schema: 'geo', extent_table: 'area', threads: 2 },
  });
});

test('jobToFormValues: schema tileset', () => {
  expect(jobToFormValues(job({ tileset: 'public' }), caps)).toMatchObject({ ok: true, values: { tileset_layer: '*' } });
});

test('jobToFormValues: tileset gone', () => {
  expect(jobToFormValues(job({ tileset: 'public.gone' }), caps)).toEqual({ ok: false });
});

test.each<[Partial<SeedJob>]>([
  [{ grid: 'old' }],
  [{ tileset: 'public', grid: 'dk', zoom_end: 9 }],
])('jobToFormValues: grid or zoom no longer valid %j', (over) => {
  const r = jobToFormValues(job(over), caps);
  expect(r).toMatchObject({ ok: true, gridGone: true });
  expect(r.ok && [r.values.grid, r.values.zoom, 'grid' in r.values, 'zoom' in r.values]).toEqual([undefined, undefined, true, true]);
});
