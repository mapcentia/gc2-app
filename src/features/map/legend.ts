// A layer's legend as the map page shows it: the classes of the layer's saved
// MapServer style, each with the small picture MapServer draws for it.
import { legendImageUrl } from '@mapcentia/gc2-sdk';
import type { Legend } from '@mapcentia/gc2-sdk';
import type { RenderMode } from './mapStore';

export interface LegendRow {
  key: string;
  /** null for a picture that stands alone, e.g. a legend from a QGIS project. */
  name: string | null;
  /** A data: URL, or null when the server could not draw the class. */
  image: string | null;
}

/** The rows for one layer ("schema.table"). Empty when it has no legend or none has loaded. */
export function legendRows(legends: Legend[] | undefined, layerId: string): LegendRow[] {
  const legend = legends?.find((l) => l.id === layerId);
  if (!legend) return [];
  return legend.classes
    .map((c, i) => ({ key: String(i), name: c.name?.trim() || null, image: legendImageUrl(c.img) }))
    .filter((row) => row.name !== null || row.image !== null);
}

/**
 * The legend describes what MapServer draws, so it is shown for WMS and cached
 * tiles. GeoJSON and MVT are drawn by the app in its own colours.
 */
export function showsLegend(mode: RenderMode): boolean {
  return mode === 'wms' || mode === 'tiles';
}
