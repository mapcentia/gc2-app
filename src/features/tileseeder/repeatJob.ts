// Starting a new seed job from an earlier one: as a request body, or as values
// for the "New seed job" form.
import type { SeedJob, SeedJobInput } from '@mapcentia/gc2-sdk';
import type { SeedCapabilities, TileKind } from './capabilities';

/** Layer value for a schema's own tileset, named just "schema". */
export const SCHEMA_TILESET = '*';

export function toTilesetId(schema: string, layer: string): string {
  return layer === SCHEMA_TILESET ? schema : `${schema}.${layer}`;
}

/** "s.t.mvt" -> ["s", "t.mvt"]; "s" -> ["s", "*"]. Schema names hold no dot. */
export function splitTilesetId(id: string): [schema: string, layer: string] {
  const dot = id.indexOf('.');
  return dot < 0 ? [id, SCHEMA_TILESET] : [id.slice(0, dot), id.slice(dot + 1)];
}

/** A job that is over and has its parameters stored (legacy jobs do not). */
export function canRepeat(job: SeedJob): boolean {
  const over = job.status === 'succeeded' || job.status === 'failed' || job.status === 'cancelled';
  return over && job.tileset !== null && job.grid !== null && job.zoom_start !== null && job.zoom_end !== null;
}

/** The request that queues the same job again. Only for a job that passes canRepeat. */
export function jobToInput(job: SeedJob): SeedJobInput {
  const input: SeedJobInput = {
    tileset: job.tileset!,
    grid: job.grid!,
    zoom_start: job.zoom_start!,
    zoom_end: job.zoom_end!,
    name: job.name,
  };
  if (job.extent_layer !== null) input.extent_layer = job.extent_layer;
  if (job.threads !== null) input.threads = job.threads;
  return input;
}

/** Every key is always present: an explicit undefined clears the form field. */
export interface SeedFormValues {
  tileset_schema: string;
  tileset_layer: string;
  grid: string | undefined;
  zoom: [number, number] | undefined;
  extent_schema: string | undefined;
  extent_table: string | undefined;
  threads: number | undefined;
  name: string;
}

export type CopyResult =
  /** The tileset is no longer in the capabilities. */
  | { ok: false }
  /** gridGone: the job's grid or zoom range no longer fits the tileset; both are left empty. */
  | { ok: true; kind: TileKind; gridGone: boolean; values: SeedFormValues };

/** Form values for a job that passes canRepeat. */
export function jobToFormValues(job: SeedJob, caps: SeedCapabilities): CopyResult {
  const tileset = caps.tilesets.find((ts) => ts.id === job.tileset);
  if (!tileset) return { ok: false };
  const [tileset_schema, tileset_layer] = splitTilesetId(tileset.id);

  const levels = tileset.grids.includes(job.grid!) ? caps.grids[job.grid!]?.levels : undefined;
  const from = job.zoom_start!;
  const to = job.zoom_end!;
  const fits = !!levels && levels.length > 0 && from >= levels[0] && to <= levels[levels.length - 1] && from <= to;

  const extentDot = job.extent_layer?.indexOf('.') ?? -1;
  return {
    ok: true,
    kind: tileset.kind,
    gridGone: !fits,
    values: {
      tileset_schema,
      tileset_layer,
      grid: fits ? job.grid! : undefined,
      zoom: fits ? [from, to] : undefined,
      extent_schema: extentDot > 0 ? job.extent_layer!.slice(0, extentDot) : undefined,
      extent_table: extentDot > 0 ? job.extent_layer!.slice(extentDot + 1) : undefined,
      threads: job.threads ?? undefined,
      name: job.name,
    },
  };
}
