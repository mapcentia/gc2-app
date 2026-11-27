import { useState, useEffect, useRef, useCallback } from 'react';
import { useTranslation } from 'react-i18next';
import { formatNumber, lang } from '../../i18n';
import { Spin, Alert, Switch, Typography, Select, Segmented, Button, Tooltip, Modal, Radio, Space, theme } from 'antd';
import { BgColorsOutlined, ClearOutlined, DownOutlined, RightOutlined, SaveOutlined, WarningOutlined } from '@ant-design/icons';
import maplibregl from 'maplibre-gl';
import 'maplibre-gl/dist/maplibre-gl.css';
import { getAdminClient, getErrorMessage } from '../../baas/adminClient';
import { message } from '../../utils/message';
import { Mapcache } from '@mapcentia/gc2-sdk';
import type { MapcacheTilesetWipeCompleted } from '@mapcentia/gc2-sdk';
import { useAuth } from '../../auth/AuthProvider';
import { getSql, getStatus } from '../../baas/client';
import { useQuery } from '@tanstack/react-query';
import {
  mapStore,
  useMapStore,
  addActiveLayer,
  removeActiveLayer,
  setRenderMode,
  openStyleEditor,
  type GeoTable,
  type ActiveLayer,
  type RenderMode,
} from './mapStore';
import { computeWmsViewport, fetchWmsImage, wmsLayerName } from './wmsImage';
import LayerStyleDrawer from './LayerStyleDrawer';
import { useGeoTables } from './geoTables';
import { useLayerOrder } from './layerOrder';
import { groupIsOpen, groupLayers } from './layerGroups';
import { popupThemeCss } from './popupTheme';
import { showsLegend } from './legend';
import LayerLegend from './LayerLegend';
import { useSchemaNames } from '../../hooks/useSchemaNames';
import { clearAgentPageContext, setAgentPageContext } from '../../agent/agentContext';

/** Backends whose full tile cache delete reports how many tiles it removed. */
const COUNTING_BACKENDS = new Set(['sqlite', 'mbtiles']);

const { Text } = Typography;

/** Detect the predominant geometry type from a GeoJSON FeatureCollection. */
function detectGeomType(geojson: GeoJSON.FeatureCollection): string | null {
  for (const f of geojson.features) {
    if (f.geometry) return f.geometry.type;
  }
  return null;
}

/** Compute bounding box from GeoJSON features. */
function computeBounds(geojson: GeoJSON.FeatureCollection): maplibregl.LngLatBoundsLike | null {
  let minLng = Infinity, minLat = Infinity, maxLng = -Infinity, maxLat = -Infinity;
  let hasCoords = false;

  function visit(coords: any) {
    if (typeof coords[0] === 'number') {
      hasCoords = true;
      if (coords[0] < minLng) minLng = coords[0];
      if (coords[0] > maxLng) maxLng = coords[0];
      if (coords[1] < minLat) minLat = coords[1];
      if (coords[1] > maxLat) maxLat = coords[1];
    } else {
      for (const c of coords) visit(c);
    }
  }

  for (const f of geojson.features) {
    if (f.geometry && 'coordinates' in f.geometry) {
      visit(f.geometry.coordinates);
    }
  }

  if (!hasCoords) return null;
  return [[minLng, minLat], [maxLng, maxLat]];
}

function sourceId(gt: GeoTable) {
  return `${gt.schema}.${gt.table}`;
}

function layerId(gt: GeoTable) {
  return `layer-${gt.schema}.${gt.table}`;
}

function wmsSourceId(gt: GeoTable) {
  return `wms-${gt.schema}.${gt.table}`;
}

function tilesSourceId(gt: GeoTable) {
  return `tiles-${gt.schema}.${gt.table}`;
}

function mvtSourceId(gt: GeoTable) {
  return `mvt-${gt.schema}.${gt.table}`;
}

/** Every MapLibre layer id a table can render as, bottom to top within the table. */
function mapLayerIds(gt: GeoTable) {
  const mvt = mvtSourceId(gt);
  return [
    wmsSourceId(gt),
    tilesSourceId(gt),
    `${mvt}-fill`, `${mvt}-line`, `${mvt}-circle`,
    layerId(gt), `${layerId(gt)}-outline`,
  ];
}

type TileMode = 'tiles' | 'mvt';

export default function MapPage() {
  const { t } = useTranslation();
  const mapContainer = useRef<HTMLDivElement>(null);
  const mapRef = useRef<maplibregl.Map | null>(null);
  const [mapReady, setMapReady] = useState(false);
  const [layerLoading, setLayerLoading] = useState<Set<string>>(new Set());
  const popupRef = useRef<maplibregl.Popup | null>(null);
  /** Track all interactive layer ids so the click handler can query them. */
  const interactiveLayerIds = useRef<Set<string>>(new Set());
  /** Per-WMS-source abort controllers and object URLs. */
  const wmsAborts = useRef<Map<string, AbortController>>(new Map());
  const wmsUrls = useRef<Map<string, string>>(new Map());
  const [wmsErrors, setWmsErrors] = useState<Map<string, string>>(new Map());
  /** Layer whose tile cache is about to be cleared (modal open state). */
  const [clearCacheTarget, setClearCacheTarget] = useState<GeoTable | null>(null);
  const [clearScope, setClearScope] = useState<'all' | 'viewport'>('all');
  const [clearing, setClearing] = useState(false);

  const { selectedSchema, activeLayers, wmsRefresh } = useMapStore();
  const { token } = theme.useToken();
  const { user } = useAuth();
  const database = (user?.database as string) ?? '';

  const { data: schemaNames = [], isLoading: schemasLoading, error: schemasError } = useSchemaNames();
  const { geoTables: schemaTables, isLoading: tablesLoading, error: tablesError } = useGeoTables(selectedSchema);
  const { compare: compareLayers, infoOf } = useLayerOrder([selectedSchema, ...activeLayers.map((l) => l.schema)]);
  const visibleTables = [...schemaTables].sort(compareLayers);
  const layerGroups = groupLayers(visibleTables, infoOf, lang);
  /** Groups the user has folded or unfolded by hand, keyed by schema and group name. */
  const [chosenOpen, setChosenOpen] = useState<Record<string, boolean>>({});
  const compareRef = useRef(compareLayers);
  compareRef.current = compareLayers;

  /** Stack the active layers so the highest sort_id is drawn on top. */
  const restack = useCallback(() => {
    const map = mapRef.current;
    if (!map) return;
    const bottomToTop = [...mapStore.get().activeLayers].sort(compareRef.current).reverse();
    for (const gt of bottomToTop) {
      for (const id of mapLayerIds(gt)) if (map.getLayer(id)) map.moveLayer(id);
    }
  }, []);
  const loading = schemasLoading || tablesLoading;
  const error = schemasError ?? tablesError;

  const addLayer = useCallback(async (gt: GeoTable, opts: { fit?: boolean } = {}) => {
    const map = mapRef.current;
    if (!map) return;

    const sid = sourceId(gt);
    const lid = layerId(gt);
    // Guard against duplicate adds on rehydrate
    if (map.getSource(sid)) return;

    setLayerLoading((prev) => new Set(prev).add(sid));

    try {
      // SDK types don't include output_format but the API supports it and
      // the SDK passes the body through as-is.
      const geojson = await getSql().exec({
        q: `SELECT * FROM "${gt.schema}"."${gt.table}" LIMIT 5000`,
        output_format: 'geojson',
      } as any) as unknown as GeoJSON.FeatureCollection;

      // Bail if the layer was toggled off or switched away from GeoJSON while the fetch was in flight.
      const current = mapStore
        .get()
        .activeLayers.find((x) => x.schema === gt.schema && x.table === gt.table);
      if (!current || current.renderMode !== 'geojson') return;

      if (!geojson.features?.length) return;

      map.addSource(sid, { type: 'geojson', data: geojson });

      const geomType = detectGeomType(geojson);

      if (geomType === 'Point' || geomType === 'MultiPoint') {
        map.addLayer({
          id: lid,
          type: 'circle',
          source: sid,
          paint: {
            'circle-radius': 5,
            'circle-color': '#1677ff',
            'circle-stroke-color': '#fff',
            'circle-stroke-width': 1,
          },
        });
      } else if (geomType === 'LineString' || geomType === 'MultiLineString') {
        map.addLayer({
          id: lid,
          type: 'line',
          source: sid,
          paint: {
            'line-color': '#1677ff',
            'line-width': 2,
          },
        });
      } else {
        // Polygon / MultiPolygon / GeometryCollection fallback
        map.addLayer({
          id: lid,
          type: 'fill',
          source: sid,
          paint: {
            'fill-color': '#1677ff',
            'fill-opacity': 0.3,
          },
        });
        map.addLayer({
          id: `${lid}-outline`,
          type: 'line',
          source: sid,
          paint: {
            'line-color': '#1677ff',
            'line-width': 1,
          },
        });
      }

      interactiveLayerIds.current.add(lid);
      restack();

      if (opts.fit) {
        const bounds = computeBounds(geojson);
        if (bounds) map.fitBounds(bounds, { padding: 60, maxZoom: 15 });
      }
    } finally {
      setLayerLoading((prev) => {
        const next = new Set(prev);
        next.delete(sid);
        return next;
      });
    }
  }, [restack]);

  const removeLayer = useCallback((gt: GeoTable) => {
    const map = mapRef.current;
    if (!map) return;

    const lid = layerId(gt);
    const sid = sourceId(gt);

    if (map.getLayer(`${lid}-outline`)) map.removeLayer(`${lid}-outline`);
    if (map.getLayer(lid)) map.removeLayer(lid);
    if (map.getSource(sid)) map.removeSource(sid);
    interactiveLayerIds.current.delete(lid);
  }, []);

  /** Fetch a viewport-sized GetMap image and add or update the image source for the layer. */
  const showWms = useCallback(async (gt: GeoTable) => {
    const map = mapRef.current;
    if (!map) return;
    const wid = wmsSourceId(gt);

    wmsAborts.current.get(wid)?.abort();
    const ctrl = new AbortController();
    wmsAborts.current.set(wid, ctrl);

    setLayerLoading((prev) => new Set(prev).add(sourceId(gt)));
    try {
      const viewport = computeWmsViewport(map);
      const url = await fetchWmsImage({
        host: import.meta.env.VITE_GC2_HOST,
        schema: gt.schema,
        database,
        wmsLayer: wmsLayerName(gt),
        token: getStatus().getTokens().accessToken,
        viewport,
        signal: ctrl.signal,
      });
      if (wmsAborts.current.get(wid) !== ctrl) {
        URL.revokeObjectURL(url);
        return;
      }
      const old = wmsUrls.current.get(wid);
      const src = map.getSource(wid) as maplibregl.ImageSource | undefined;
      if (src) {
        src.updateImage({ url, coordinates: viewport.coordinates });
      } else {
        map.addSource(wid, { type: 'image', url, coordinates: viewport.coordinates });
        map.addLayer({ id: wid, type: 'raster', source: wid, paint: { 'raster-fade-duration': 0 } });
        restack();
      }
      wmsUrls.current.set(wid, url);
      if (old) URL.revokeObjectURL(old);
      setWmsErrors((prev) => {
        const next = new Map(prev);
        next.delete(wid);
        return next;
      });
    } catch (e) {
      if (!(e instanceof DOMException && e.name === 'AbortError')) {
        setWmsErrors((prev) => new Map(prev).set(wid, e instanceof Error ? e.message : String(e)));
      }
    } finally {
      if (wmsAborts.current.get(wid) === ctrl) {
        setLayerLoading((prev) => {
          const next = new Set(prev);
          next.delete(sourceId(gt));
          return next;
        });
      }
    }
  }, [database, restack]);

  const removeWms = useCallback((gt: GeoTable) => {
    const map = mapRef.current;
    if (!map) return;
    const wid = wmsSourceId(gt);
    wmsAborts.current.get(wid)?.abort();
    wmsAborts.current.delete(wid);
    if (map.getLayer(wid)) map.removeLayer(wid);
    if (map.getSource(wid)) map.removeSource(wid);
    const url = wmsUrls.current.get(wid);
    if (url) {
      URL.revokeObjectURL(url);
      wmsUrls.current.delete(wid);
    }
    setWmsErrors((prev) => {
      const next = new Map(prev);
      next.delete(wid);
      return next;
    });
    setLayerLoading((prev) => {
      const next = new Set(prev);
      next.delete(sourceId(gt));
      return next;
    });
  }, []);

  /** Add a cached raster-tile or vector-tile rendering for the layer via the MapCache proxy. */
  const showTiles = useCallback(
    (gt: GeoTable, mode: TileMode) => {
      const map = mapRef.current;
      if (!map || !database) return;
      const mc = new Mapcache(getAdminClient().http);
      if (mode === 'tiles') {
        const sid = tilesSourceId(gt);
        if (map.getSource(sid)) return;
        map.addSource(sid, {
          type: 'raster',
          tiles: [mc.mapcacheUrl(database, `tms/1.0.0/${gt.schema}.${gt.table}@g20/{z}/{x}/{y}.png`)],
          tileSize: 256,
          scheme: 'tms',
        });
        map.addLayer({ id: sid, type: 'raster', source: sid });
        restack();
      } else {
        const sid = mvtSourceId(gt);
        if (map.getSource(sid)) return;
        const sourceLayer = `${gt.schema}.${gt.table}`;
        map.addSource(sid, {
          type: 'vector',
          tiles: [mc.mapcacheUrl(database, `tms/1.0.0/${gt.schema}.${gt.table}.mvt@g20/{z}/{x}/{y}.mvt`)],
          scheme: 'tms',
        });
        map.addLayer({
          id: `${sid}-fill`,
          type: 'fill',
          source: sid,
          'source-layer': sourceLayer,
          filter: ['==', ['geometry-type'], 'Polygon'],
          paint: { 'fill-color': '#1677ff', 'fill-opacity': 0.3 },
        });
        map.addLayer({
          id: `${sid}-line`,
          type: 'line',
          source: sid,
          'source-layer': sourceLayer,
          paint: { 'line-color': '#1677ff', 'line-width': 1.5 },
        });
        map.addLayer({
          id: `${sid}-circle`,
          type: 'circle',
          source: sid,
          'source-layer': sourceLayer,
          filter: ['==', ['geometry-type'], 'Point'],
          paint: {
            'circle-radius': 5,
            'circle-color': '#1677ff',
            'circle-stroke-color': '#fff',
            'circle-stroke-width': 1,
          },
        });
        interactiveLayerIds.current.add(`${sid}-fill`);
        interactiveLayerIds.current.add(`${sid}-line`);
        interactiveLayerIds.current.add(`${sid}-circle`);
        restack();
      }
    },
    [database, restack],
  );

  const removeTiles = useCallback((gt: GeoTable, mode: TileMode) => {
    const map = mapRef.current;
    if (!map) return;
    if (mode === 'tiles') {
      const sid = tilesSourceId(gt);
      if (map.getLayer(sid)) map.removeLayer(sid);
      if (map.getSource(sid)) map.removeSource(sid);
    } else {
      const sid = mvtSourceId(gt);
      for (const suffix of ['-fill', '-line', '-circle']) {
        if (map.getLayer(sid + suffix)) map.removeLayer(sid + suffix);
        interactiveLayerIds.current.delete(sid + suffix);
      }
      if (map.getSource(sid)) map.removeSource(sid);
    }
  }, []);

  /** Add the rendering matching the layer's mode. */
  const applyRendering = useCallback(
    (al: ActiveLayer, opts: { fit?: boolean } = {}) => {
      if (al.renderMode === 'wms') showWms(al);
      else if (al.renderMode === 'tiles' || al.renderMode === 'mvt') showTiles(al, al.renderMode);
      else addLayer(al, { fit: opts.fit ?? false });
    },
    [showWms, showTiles, addLayer],
  );

  /** Remove the rendering matching the layer's mode. */
  const removeRendering = useCallback(
    (al: ActiveLayer) => {
      if (al.renderMode === 'wms') removeWms(al);
      else if (al.renderMode === 'tiles' || al.renderMode === 'mvt') removeTiles(al, al.renderMode);
      else removeLayer(al);
    },
    [removeWms, removeTiles, removeLayer],
  );

  // Initialize map (once per mount) — restore camera + rehydrate active layers from store
  useEffect(() => {
    if (!mapContainer.current) return;

    const cam = mapStore.get().camera;
    const map = new maplibregl.Map({
      container: mapContainer.current,
      style: 'https://tiles.openfreemap.org/styles/bright',
      center: cam?.center ?? [10, 56],
      zoom: cam?.zoom ?? 5,
      bearing: cam?.bearing ?? 0,
      pitch: cam?.pitch ?? 0,
      // MapCache tiles are authorized per request; the token cannot live in the URL.
      transformRequest: (url) => {
        if (url.includes('/api/v4/mapcache/')) {
          return { url, headers: { Authorization: `Bearer ${getStatus().getTokens().accessToken}` } };
        }
        return undefined;
      },
    });

    map.addControl(new maplibregl.NavigationControl(), 'top-right');

    map.on('click', (e) => {
      popupRef.current?.remove();

      const ids = [...interactiveLayerIds.current];
      if (ids.length === 0) return;

      const features = map.queryRenderedFeatures(e.point, { layers: ids });
      if (!features.length) return;

      const feat = features[0];
      const props = feat.properties ?? {};
      const rows = Object.entries(props)
        .map(([k, v]) => `<tr><td style="padding:2px 8px 2px 0;font-weight:600;white-space:nowrap;vertical-align:top">${k}</td><td style="padding:2px 0;word-break:break-all">${v}</td></tr>`)
        .join('');
      const html = `<div style="max-height:300px;overflow:auto"><table style="font-size:12px">${rows}</table></div>`;

      popupRef.current = new maplibregl.Popup({ maxWidth: '360px' })
        .setLngLat(e.lngLat)
        .setHTML(html)
        .addTo(map);
    });

    map.on('mousemove', (e) => {
      const ids = [...interactiveLayerIds.current];
      if (ids.length === 0) { map.getCanvas().style.cursor = ''; return; }
      const hits = map.queryRenderedFeatures(e.point, { layers: ids });
      map.getCanvas().style.cursor = hits.length ? 'pointer' : '';
    });

    map.on('moveend', () => {
      const c = map.getCenter();
      mapStore.set({
        camera: {
          center: [c.lng, c.lat],
          zoom: map.getZoom(),
          bearing: map.getBearing(),
          pitch: map.getPitch(),
        },
      });
    });

    const refreshAllWms = () => {
      for (const al of mapStore.get().activeLayers) {
        if (al.renderMode === 'wms') showWms(al);
      }
    };
    map.on('moveend', refreshAllWms);
    map.on('resize', refreshAllWms);

    map.on('load', () => {
      mapRef.current = map;
      setMapReady(true);
      // Rehydrate layers from store without overriding saved camera
      for (const al of mapStore.get().activeLayers) {
        applyRendering(al);
      }
    });

    return () => {
      mapRef.current = null;
      setMapReady(false);
      for (const ctrl of wmsAborts.current.values()) ctrl.abort();
      wmsAborts.current.clear();
      for (const url of wmsUrls.current.values()) URL.revokeObjectURL(url);
      wmsUrls.current.clear();
      map.remove();
    };
  }, [addLayer, showWms, applyRendering]);

  useEffect(() => {
    if (!mapReady || wmsRefresh === 0) return;
    for (const al of mapStore.get().activeLayers) {
      if (al.renderMode === 'wms') showWms(al);
    }
  }, [wmsRefresh, mapReady, showWms]);

  useEffect(() => {
    if (mapReady) restack();
  }, [compareLayers, activeLayers, mapReady, restack]);

  useEffect(() => {
    setAgentPageContext('map', {
      // i18n-ignore
      description: 'Map page: schema and active layers with render modes',
      schema: selectedSchema,
      activeLayers: activeLayers.map((l) => ({
        layer: `${l.schema}.${l.table}`,
        geomColumn: l.geomColumn,
        renderMode: l.renderMode,
      })),
    });
    return () => clearAgentPageContext('map');
  }, [selectedSchema, activeLayers]);

  const handleToggle = useCallback(
    (gt: GeoTable, checked: boolean) => {
      if (checked) {
        addActiveLayer(gt);
        const al = mapStore
          .get()
          .activeLayers.find((x) => x.schema === gt.schema && x.table === gt.table);
        if (al) applyRendering(al, { fit: true });
      } else {
        const al = mapStore
          .get()
          .activeLayers.find((x) => x.schema === gt.schema && x.table === gt.table);
        removeActiveLayer(gt);
        if (al) removeRendering(al);
        else removeLayer(gt);
      }
    },
    [applyRendering, removeLayer, removeRendering],
  );

  const handleModeChange = useCallback(
    (al: ActiveLayer, mode: RenderMode) => {
      if (al.renderMode === mode) return;
      removeRendering(al);
      setRenderMode(al, mode);
      applyRendering({ ...al, renderMode: mode });
    },
    [applyRendering, removeRendering],
  );

  /** Fly to the schema's saved start view (extent wins over center/zoom). All EPSG:4326. */
  const applySchemaView = useCallback(async (schema: string) => {
    const map = mapRef.current;
    if (!map) return;
    try {
      const cfg = await getAdminClient().provisioning.maps.getMap(schema);
      if (cfg.extent) {
        const [minx, miny, maxx, maxy] = cfg.extent;
        map.fitBounds(
          [
            [minx, miny],
            [maxx, maxy],
          ],
          { padding: 0 },
        );
      } else if (cfg.center) {
        map.jumpTo({
          center: [cfg.center[0], cfg.center[1]],
          zoom: cfg.zoom ?? map.getZoom(),
        });
      }
    } catch (e) {
      message.error(getErrorMessage(e));
    }
  }, []);

  /** Start server-side deletion of the layer's cached tiles (both PNG and MVT tilesets). */
  const clearTileCache = useCallback(async () => {
    const gt = clearCacheTarget;
    const map = mapRef.current;
    if (!gt || !database) return;
    const mc = new Mapcache(getAdminClient().http);
    const opts: { bbox?: string } = {};
    if (clearScope === 'viewport' && map) {
      opts.bbox = computeWmsViewport(map).bbox.join(',');
    }
    setClearing(true);
    try {
      const results = await Promise.all([
        mc.deleteMapcacheTileset(database, `${gt.schema}.${gt.table}`, opts),
        mc.deleteMapcacheTileset(database, `${gt.schema}.${gt.table}.mvt`, opts),
      ]);
      const wiped = results.filter((r): r is MapcacheTilesetWipeCompleted => 'removed' in r);
      // sqlite and mbtiles report a tile count; bdb/disk report 1/0 for "the cache existed".
      if (wiped.length < results.length) {
        message.success(t('map.tileCacheStarted'));
      } else if (wiped.every((r) => COUNTING_BACKENDS.has(r.backend))) {
        const [png, mvt] = wiped.map((r) => r.removed);
        message.success(
          t('map.tileCacheDeletedCount', {
            total: formatNumber(png + mvt),
            image: formatNumber(png),
            vector: formatNumber(mvt),
          }),
        );
      } else {
        message.success(t('map.tileCacheDeleted'));
      }
      setClearCacheTarget(null);
    } catch (e) {
      message.error(getErrorMessage(e));
    } finally {
      setClearing(false);
    }
  }, [clearCacheTarget, clearScope, database, t]);

  const handleSchemaChange = useCallback(
    (schema: string) => {
      mapStore.set({ selectedSchema: schema });
      applySchemaView(schema);
    },
    [applySchemaView],
  );

  /** Save the current viewport as the selected schema's start view. All EPSG:4326. */
  const saveSchemaView = useCallback(async () => {
    const map = mapRef.current;
    const schema = mapStore.get().selectedSchema;
    if (!map || !schema) return;
    const c = map.getCenter();
    const b = map.getBounds();
    try {
      await getAdminClient().provisioning.maps.patchMap(schema, {
        center: [c.lng, c.lat],
        zoom: map.getZoom(),
        extent: [b.getWest(), b.getSouth(), b.getEast(), b.getNorth()],
      });
      message.success(t('map.startViewSaved', { schema }));
    } catch (e) {
      message.error(getErrorMessage(e));
    }
  }, [t]);

  const schemas = schemaNames.map((s) => s.name).sort();

  const isActive = (gt: GeoTable) =>
    activeLayers.some((x) => x.schema === gt.schema && x.table === gt.table);

  return (
    <div style={{ display: 'flex', height: '100%', minHeight: 0 }}>
      {/* Layer sidebar */}
      <div
        style={{
          width: 280,
          minWidth: 280,
          borderRight: '1px solid #f0f0f0',
          overflow: 'auto',
          padding: '12px 0',
        }}
      >
        <div style={{ padding: '0 16px 12px' }}>
          <Text strong style={{ fontSize: 16 }}>{t('map.layers')}</Text>
        </div>

        {loading && (
          <div style={{ textAlign: 'center', padding: 24 }}>
            <Spin />
          </div>
        )}

        {error && <Alert type="error" message={String(error)} style={{ margin: '0 12px' }} />}


        {schemas.length > 0 && (
          <>
            <div style={{ display: 'flex', gap: 8, padding: '0 16px 12px' }}>
              <Select
                placeholder={t('map.selectSchema')}
                showSearch
                value={selectedSchema}
                onChange={handleSchemaChange}
                style={{ flex: 1 }}
                options={schemas.map((s) => ({ label: s, value: s }))}
              />
              <Tooltip title={t('map.saveStartView')}>
                <Button
                  icon={<SaveOutlined />}
                  disabled={!selectedSchema || !mapReady}
                  onClick={saveSchemaView}
                />
              </Tooltip>
            </div>

            <div style={{ display: 'flex', flexDirection: 'column', gap: 8, padding: '0 16px' }}>
              {selectedSchema && !tablesLoading && !tablesError && visibleTables.length === 0 && (
                <Text type="secondary">{t('map.noGeoTables')}</Text>
              )}
              {layerGroups.map((group) => {
                const groupKey = `${selectedSchema}/${group.name ?? ''}`;
                const open = groupIsOpen(chosenOpen[groupKey], layerGroups.length === 1, group.layers.some(isActive));
                const setOpen = (v: boolean) => setChosenOpen((c) => ({ ...c, [groupKey]: v }));
                return (
                  <div key={groupKey} style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                    <div
                      role="button"
                      tabIndex={0}
                      aria-expanded={open}
                      style={{ display: 'flex', alignItems: 'center', gap: 6, cursor: 'pointer' }}
                      onClick={() => setOpen(!open)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' || e.key === ' ') {
                          e.preventDefault();
                          setOpen(!open);
                        }
                      }}
                    >
                      {open ? <DownOutlined style={{ fontSize: 10 }} /> : <RightOutlined style={{ fontSize: 10 }} />}
                      <Text strong ellipsis style={{ flex: 1 }} type={group.name === null ? 'secondary' : undefined}>
                        {group.name ?? t('map.ungrouped')}
                      </Text>
                      <Text type="secondary" style={{ fontSize: 12 }}>{group.layers.length}</Text>
                    </div>
                    {open && group.layers.map((gt) => {
                        const sid = sourceId(gt);
                        const al = activeLayers.find((x) => x.schema === gt.schema && x.table === gt.table);
                        const err = wmsErrors.get(wmsSourceId(gt));
                        const info = infoOf(gt);
                        // The table name is only repeated under a title; the geometry type is shown as the server gives it.
                        const secondLine = [info.title ? gt.table : null, info.geomType].filter(Boolean).join(' · ');
                        return (
                          <div key={sid} style={{ display: 'flex', flexDirection: 'column', gap: 4, paddingLeft: 16 }}>
                            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                              <div style={{ flex: 1, minWidth: 0, marginRight: 8, display: 'flex', flexDirection: 'column' }}>
                                <Text ellipsis title={[gt.schema, gt.table].join('.')}>{info.title ?? gt.table}</Text>
                                {secondLine && (
                                  <Text ellipsis type="secondary" style={{ fontSize: 11 }}>{secondLine}</Text>
                                )}
                              </div>
                              {err && (
                                <Tooltip title={err}>
                                  <WarningOutlined style={{ color: '#faad14', marginRight: 4 }} />
                                </Tooltip>
                              )}
                              <Tooltip title={t('map.editWmsStyling')}>
                                <Button
                                  size="small"
                                  type="text"
                                  icon={<BgColorsOutlined />}
                                  onClick={() => openStyleEditor(gt)}
                                />
                              </Tooltip>
                              <Tooltip title={t('map.clearTileCache')}>
                                <Button
                                  size="small"
                                  type="text"
                                  icon={<ClearOutlined />}
                                  onClick={() => {
                                    setClearScope('all');
                                    setClearCacheTarget(gt);
                                  }}
                                />
                              </Tooltip>
                              <Switch
                                size="small"
                                checked={isActive(gt)}
                                loading={layerLoading.has(sid)}
                                disabled={!mapReady}
                                onChange={(checked) => {
                                  // Keep the group unfolded when its last layer is switched off.
                                  setOpen(true);
                                  handleToggle(gt, checked);
                                }}
                              />
                            </div>
                            {al && (
                              <Segmented
                                size="small"
                                block
                                value={al.renderMode}
                                options={[
                                  // i18n-ignore
                                  { label: 'GeoJSON', value: 'geojson' },
                                  // i18n-ignore
                                  { label: 'WMS', value: 'wms' },
                                  // i18n-ignore
                                  { label: 'Tiles', value: 'tiles' },
                                  // i18n-ignore
                                  { label: 'MVT', value: 'mvt' },
                                ]}
                                onChange={(v) => handleModeChange(al, v as RenderMode)}
                              />
                            )}
                            {al && showsLegend(al.renderMode) && <LayerLegend database={database} layer={gt} refresh={wmsRefresh} />}
                          </div>
                        );
                      })}
                  </div>
                );
              })}
            </div>
          </>
        )}
      </div>

      {/* Map area */}
      <div ref={mapContainer} style={{ flex: 1, minHeight: 0 }} />
      <style>
        {popupThemeCss({ background: token.colorBgElevated, text: token.colorText, closeButton: token.colorTextSecondary })}
      </style>

      <LayerStyleDrawer />
      <Modal
        title={
          clearCacheTarget
            ? t('map.clearTileCacheFor', { layer: `${clearCacheTarget.schema}.${clearCacheTarget.table}` })
            : t('map.clearTileCache')
        }
        open={!!clearCacheTarget}
        onOk={clearTileCache}
        okText={t('map.clearCache')}
        confirmLoading={clearing}
        onCancel={() => setClearCacheTarget(null)}
      >
        <Space direction="vertical" size="middle">
          <Text type="secondary">
            {t('map.clearCacheDescription')}
          </Text>
          <Radio.Group value={clearScope} onChange={(e) => setClearScope(e.target.value)}>
            <Space direction="vertical">
              <Radio value="all">{t('map.scopeAll')}</Radio>
              <Radio value="viewport">{t('map.scopeViewport')}</Radio>
            </Space>
          </Radio.Group>
        </Space>
      </Modal>
    </div>
  );
}
