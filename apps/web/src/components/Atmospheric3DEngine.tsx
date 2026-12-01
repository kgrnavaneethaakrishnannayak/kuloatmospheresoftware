import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Map as MapLibreMap,
  NavigationControl,
  ScaleControl,
  type IControl,
  type StyleSpecification,
} from 'maplibre-gl';
import { MapboxOverlay } from '@deck.gl/mapbox';
import { AmbientLight, DirectionalLight, LightingEffect } from '@deck.gl/core';
import { ColumnLayer, GeoJsonLayer, PathLayer, PolygonLayer, ScatterplotLayer } from '@deck.gl/layers';
import { WindParticleCanvas, type WindParticleVector } from './WindParticleCanvas';
import { DELHI_KEY_PLACES } from './DelhiMapCanvas';

export type Engine3DMode =
  | '2D_MAP'
  | '3D_COLUMNS'
  | '3D_WARDS'
  | 'VOLUMETRIC'
  | 'ATMOSPHERE'
  | 'WIND_FLOW'
  | 'DISPERSION';

export type Engine3DBasemap = 'dark' | 'streets' | 'satellite' | 'light';

export interface ColumnDatum {
  id: string;
  label: string;
  lat: number;
  lng: number;
  value: number;
  unit: string;
  color: string;
  pollutant: string;
  observedAt: string;
  sourceName: string;
  classification: string;
  confidence?: string;
}

export interface WardExtrusionDatum {
  wardId: string;
  wardNumber: string;
  wardName: string;
  zoneLabel: string;
  jurisdiction: string;
  value: number | null;
  pm25: number | null;
  pm10: number | null;
  no2: number | null;
  aqi: number | null;
  alertCount: number;
  completenessPct: number;
  sensorCount: number;
  coverageState: string;
  classification: string;
  color: string;
}

export interface PlumeCorridorDatum {
  originId: string;
  originName: string;
  lat?: number;
  lng?: number;
  concentration: number;
  pollutant: string;
  unit: string;
  windSpeedKmh: number;
  downwindBearingDeg: number;
  reachKm: number;
  polygonCoordinates: number[][][];
  assumptions: string;
  exposedWards?: Array<{ wardNumber: string; wardName: string; distanceKm: number }>;
}

export interface TwinBuildingDatum {
  id: string;
  name: string;
  facilityType: string;
  lat: number;
  lng: number;
  floorsCount?: number;
  activeAlerts: number;
}

export interface TwinStationDatum {
  id: string;
  nodeId: string;
  name: string;
  status: string;
  lat: number;
  lng: number;
}

export interface Inspected3DFeature {
  kind: 'COLUMN' | 'WARD' | 'PLUME' | 'VOXEL' | 'STATION' | 'BUILDING';
  title: string;
  subtitle: string;
  valueText: string;
  classification: string;
  source: string;
  timestamp: string;
  confidence: string;
  details: Array<{ label: string; value: string }>;
  wardId?: string;
}

interface Atmospheric3DEngineProps {
  mode: Engine3DMode;
  basemap: Engine3DBasemap;
  pollutant: string;
  unit: string;
  heightClass?: string;
  // Scale & visual controls
  verticalScale: number;
  minHeightM: number;
  maxHeightM: number;
  columnRadiusM: number;
  columnOpacity: number;
  volumeOpacity: number;
  altitudeMeters: number;
  activeVolumeStrata: number[]; // indices 0..3
  wardMetric: 'PM2_5' | 'PM10' | 'NO2' | 'AQI' | 'ALERTS' | 'COVERAGE';
  // Layer visibility
  showWardBoundaries: boolean;
  showBuildings3D: boolean;
  showStations: boolean;
  showPlaces: boolean;
  showWindParticles: boolean;
  showWindVectors: boolean;
  windDensity: number;
  windSpeedMult: number;
  // Data inputs
  columns: ColumnDatum[];
  wardDataMap: Record<string, WardExtrusionDatum>;
  plumes: PlumeCorridorDatum[];
  windVectors: WindParticleVector[];
  boundaryLayerHeightM: number | null;
  buildings: TwinBuildingDatum[];
  stations: TwinStationDatum[];
  selectedWardId?: string | null;
  onInspect?: (feature: Inspected3DFeature) => void;
}

function get3DBasemapStyle(basemap: Engine3DBasemap): StyleSpecification {
  if (basemap === 'satellite') {
    return {
      version: 8,
      sources: {
        sat: {
          type: 'raster',
          tiles: ['https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}'],
          tileSize: 256,
          attribution: '© Esri, Maxar | MCD GIS | DataMeet CC BY 4.0',
        },
        ref: {
          type: 'raster',
          tiles: ['https://server.arcgisonline.com/ArcGIS/rest/services/Reference/World_Boundaries_and_Places/MapServer/tile/{z}/{y}/{x}'],
          tileSize: 256,
        },
      },
      layers: [
        { id: 'sat', type: 'raster', source: 'sat' },
        { id: 'ref', type: 'raster', source: 'ref' },
      ],
    };
  }
  if (basemap === 'streets') {
    return {
      version: 8,
      sources: {
        esri: {
          type: 'raster',
          tiles: ['https://server.arcgisonline.com/ArcGIS/rest/services/World_Street_Map/MapServer/tile/{z}/{y}/{x}'],
          tileSize: 256,
          attribution: '© Esri | MCD GIS | DataMeet CC BY 4.0',
        },
      },
      layers: [{ id: 'esri', type: 'raster', source: 'esri' }],
    };
  }
  if (basemap === 'light') {
    return {
      version: 8,
      sources: {
        voyager: {
          type: 'raster',
          tiles: ['https://a.basemaps.cartocdn.com/rastertiles/voyager/{z}/{x}/{y}@2x.png'],
          tileSize: 256,
          attribution: '© OpenStreetMap © CARTO',
        },
      },
      layers: [{ id: 'voyager', type: 'raster', source: 'voyager' }],
    };
  }
  return {
    version: 8,
    sources: {
      dark: {
        type: 'raster',
        tiles: [
          'https://a.basemaps.cartocdn.com/dark_all/{z}/{x}/{y}@2x.png',
          'https://b.basemaps.cartocdn.com/dark_all/{z}/{x}/{y}@2x.png',
        ],
        tileSize: 256,
        attribution: '© OpenStreetMap © CARTO | MCD 2022 GIS | DataMeet CC BY 4.0',
      },
    },
    layers: [{ id: 'dark', type: 'raster', source: 'dark' }],
  };
}

function hexToRgba(hex: string, alpha = 220): [number, number, number, number] {
  const clean = hex.replace('#', '');
  if (clean.length !== 6) return [13, 148, 136, alpha];
  const r = parseInt(clean.slice(0, 2), 16);
  const g = parseInt(clean.slice(2, 4), 16);
  const b = parseInt(clean.slice(4, 6), 16);
  return [r, g, b, alpha];
}

function makeBuildingFootprint(lat: number, lng: number, halfDeg = 0.0012): [number, number][] {
  return [
    [lng - halfDeg, lat - halfDeg],
    [lng + halfDeg, lat - halfDeg],
    [lng + halfDeg, lat + halfDeg],
    [lng - halfDeg, lat + halfDeg],
    [lng - halfDeg, lat - halfDeg],
  ];
}

function makeElevatedSquare(lat: number, lng: number, halfDeg: number, zBaseM: number): [number, number, number][] {
  return [
    [lng - halfDeg, lat - halfDeg, zBaseM],
    [lng + halfDeg, lat - halfDeg, zBaseM],
    [lng + halfDeg, lat + halfDeg, zBaseM],
    [lng - halfDeg, lat + halfDeg, zBaseM],
    [lng - halfDeg, lat - halfDeg, zBaseM],
  ];
}

function destinationLatLng(lat: number, lng: number, bearingDeg: number, distKm: number): [number, number] {
  const R = 6371;
  const brng = (bearingDeg * Math.PI) / 180;
  const lat1 = (lat * Math.PI) / 180;
  const lng1 = (lng * Math.PI) / 180;
  const dR = distKm / R;
  const lat2 = Math.asin(Math.sin(lat1) * Math.cos(dR) + Math.cos(lat1) * Math.sin(dR) * Math.cos(brng));
  const lng2 =
    lng1 +
    Math.atan2(
      Math.sin(brng) * Math.sin(dR) * Math.cos(lat1),
      Math.cos(dR) - Math.sin(lat1) * Math.sin(lat2)
    );
  return [(lat2 * 180) / Math.PI, (lng2 * 180) / Math.PI];
}

const LIGHTING_EFFECT = new LightingEffect({
  ambient: new AmbientLight({ color: [255, 255, 255], intensity: 1.15 }),
  dir1: new DirectionalLight({ color: [255, 250, 240], intensity: 1.9, direction: [-1, -2, -3] }),
  dir2: new DirectionalLight({ color: [160, 210, 255], intensity: 0.9, direction: [2, 1, -2] }),
});

export function Atmospheric3DEngine({
  mode,
  basemap,
  pollutant,
  unit,
  heightClass = 'h-[620px]',
  verticalScale,
  minHeightM,
  maxHeightM,
  columnRadiusM,
  columnOpacity,
  volumeOpacity,
  altitudeMeters,
  activeVolumeStrata,
  wardMetric,
  showWardBoundaries,
  showBuildings3D,
  showStations,
  showPlaces,
  showWindParticles,
  showWindVectors,
  windDensity,
  windSpeedMult,
  columns,
  wardDataMap,
  plumes,
  windVectors,
  boundaryLayerHeightM,
  buildings,
  stations,
  selectedWardId,
  onInspect,
}: Atmospheric3DEngineProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<MapLibreMap | null>(null);
  const overlayRef = useRef<MapboxOverlay | null>(null);
  const currentBasemapRef = useRef<Engine3DBasemap>(basemap);
  const inspectRef = useRef(onInspect);
  inspectRef.current = onInspect;

  const [mapReady, setMapReady] = useState(false);
  const [wardsGeo, setWardsGeo] = useState<GeoJSON.FeatureCollection | null>(null);
  const [zonesGeo, setZonesGeo] = useState<GeoJSON.FeatureCollection | null>(null);
  const [cameraReadout, setCameraReadout] = useState({ pitch: mode === '2D_MAP' ? 0 : 58, bearing: mode === '2D_MAP' ? 0 : -24, zoom: 10.8 });
  const [mapError, setMapError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    Promise.all([
      fetch('/gis/delhi_all_jurisdictions_wards.geojson').then((r) => (r.ok ? r.json() : null)),
      fetch('/gis/delhi_mcd_zones_12.geojson').then((r) => (r.ok ? r.json() : null)),
    ])
      .then(([w, z]) => {
        if (cancelled) return;
        if (w) setWardsGeo(w);
        if (z) setZonesGeo(z);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, []);

  // Initialize MapLibre + deck.gl MapboxOverlay
  useEffect(() => {
    if (!containerRef.current || mapRef.current) return;
    currentBasemapRef.current = basemap;
    setMapError(null);

    const initialPitch = mode === '2D_MAP' ? 0 : 58;
    const initialBearing = mode === '2D_MAP' ? 0 : -24;

    let map: MapLibreMap;
    try {
      map = new MapLibreMap({
        container: containerRef.current,
        style: get3DBasemapStyle(basemap),
        center: [77.209, 28.6139],
        zoom: 10.8,
        pitch: initialPitch,
        bearing: initialBearing,
        maxPitch: 78,
        minZoom: 9.2,
        maxZoom: 17.5,
        attributionControl: { compact: true },
      });
    } catch (err) {
      setMapError(err instanceof Error ? err.message : 'Failed to initialize WebGL 3D context');
      return;
    }

    const overlay = new MapboxOverlay({
      interleaved: false,
      layers: [],
      effects: [LIGHTING_EFFECT],
    });

    map.addControl(new NavigationControl({ visualizePitch: true }), 'top-right');
    map.addControl(new ScaleControl({ maxWidth: 110, unit: 'metric' }), 'bottom-left');
    map.addControl(overlay as unknown as IControl);

    map.on('load', () => {
      setMapReady(true);
    });
    map.on('move', () => {
      setCameraReadout({
        pitch: Math.round(map.getPitch()),
        bearing: Math.round(map.getBearing()),
        zoom: Number(map.getZoom().toFixed(1)),
      });
    });

    mapRef.current = map;
    overlayRef.current = overlay;

    return () => {
      try {
        map.removeControl(overlay as unknown as IControl);
      } catch {
        // ignore
      }
      overlay.finalize();
      map.remove();
      mapRef.current = null;
      overlayRef.current = null;
      setMapReady(false);
    };
  }, []);

  // Basemap change
  useEffect(() => {
    const map = mapRef.current;
    if (!map || currentBasemapRef.current === basemap) return;
    currentBasemapRef.current = basemap;
    map.setStyle(get3DBasemapStyle(basemap));
  }, [basemap]);

  // Automatic 2D <-> 3D camera transition when switching between 2D_MAP and any 3D mode
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    if (mode === '2D_MAP') {
      map.easeTo({ pitch: 0, bearing: 0, duration: 550 });
    } else if (map.getPitch() < 25) {
      map.easeTo({ pitch: 58, bearing: -24, zoom: Math.max(map.getZoom(), 10.8), duration: 650 });
    }
  }, [mode]);

  // Normalized concentration -> height helper
  const maxColVal = useMemo(() => Math.max(1, ...columns.map((c) => c.value)), [columns]);
  const normalizeHeight = (val: number) => {
    const ratio = Math.min(1, Math.max(0, val / maxColVal));
    return (minHeightM + ratio * (maxHeightM - minHeightM)) * verticalScale;
  };

  const pblH = boundaryLayerHeightM ?? 650;

  // Build GPU deck.gl layers dynamically for the active mode
  useEffect(() => {
    const overlay = overlayRef.current;
    if (!overlay || !mapReady) return;

    const deckLayers: any[] = [];

    // 1. Ward Boundaries & 3D Ward Extrusion
    if (wardsGeo && (showWardBoundaries || mode === '3D_WARDS' || mode === '2D_MAP')) {
      const is3DWardMode = mode === '3D_WARDS';
      const maxMetricVal =
        wardMetric === 'PM10'
          ? 350
          : wardMetric === 'NO2'
          ? 200
          : wardMetric === 'AQI'
          ? 400
          : wardMetric === 'ALERTS'
          ? 5
          : wardMetric === 'COVERAGE'
          ? 100
          : 150;

      deckLayers.push(
        new GeoJsonLayer({
          id: 'kulo-3d-wards',
          data: wardsGeo,
          pickable: true,
          autoHighlight: true,
          highlightColor: [20, 184, 166, 120],
          extruded: is3DWardMode,
          wireframe: is3DWardMode,
          filled: is3DWardMode || mode === '2D_MAP',
          stroked: true,
          lineWidthMinPixels: is3DWardMode ? 1.1 : 0.8,
          material: is3DWardMode ? { ambient: 0.38, diffuse: 0.72, shininess: 24 } : false,
          getLineColor: (f: any) => {
            const wid = String(f.properties?.id ?? '');
            if (wid === selectedWardId) return [45, 212, 191, 255];
            return basemap === 'dark' ? [100, 116, 139, 145] : [15, 41, 66, 140];
          },
          getFillColor: (f: any) => {
            const wid = String(f.properties?.id ?? '');
            const w = wardDataMap[wid];
            if (!w || w.value === null) {
              return is3DWardMode ? [30, 41, 59, 95] : [30, 41, 59, 30];
            }
            return hexToRgba(w.color, is3DWardMode ? 215 : 155);
          },
          getElevation: (f: any) => {
            if (!is3DWardMode) return 0;
            const wid = String(f.properties?.id ?? '');
            const w = wardDataMap[wid];
            if (!w || w.value === null || w.value <= 0) return 0;
            const ratio = Math.min(1, w.value / maxMetricVal);
            return (minHeightM + ratio * (maxHeightM - minHeightM)) * verticalScale;
          },
          updateTriggers: {
            getFillColor: [wardDataMap, is3DWardMode, mode],
            getElevation: [wardDataMap, is3DWardMode, verticalScale, minHeightM, maxHeightM, wardMetric],
            getLineColor: [selectedWardId, basemap],
          },
          onClick: (info: any) => {
            const props = info.object?.properties;
            if (!props) return;
            const wid = String(props.id ?? '');
            const w = wardDataMap[wid];
            inspectRef.current?.({
              kind: 'WARD',
              title: `${props.ward_number ?? ''} · ${props.name ?? 'Delhi Ward'}`,
              subtitle: `${props.zone_label ?? ''} (${props.jurisdiction ?? 'MCD'})`,
              valueText: w?.value !== null && w?.value !== undefined ? `${w.value} ${wardMetric === 'COVERAGE' ? '%' : wardMetric === 'ALERTS' ? 'alerts' : unit}` : 'NO DATA',
              classification: w?.classification ?? 'UNAVAILABLE',
              source: w && w.sensorCount > 0 ? 'KULO Ward Aggregation' : 'Unmonitored Ward',
              timestamp: new Date().toISOString().slice(0, 16).replace('T', ' ') + ' UTC',
              confidence: w && w.completenessPct >= 50 ? 'HIGH' : 'LOW',
              wardId: wid,
              details: [
                { label: 'PM2.5', value: w?.pm25 !== null && w?.pm25 !== undefined ? `${w.pm25} µg/m³` : '—' },
                { label: 'PM10', value: w?.pm10 !== null && w?.pm10 !== undefined ? `${w.pm10} µg/m³` : '—' },
                { label: 'NAQI', value: w?.aqi !== null && w?.aqi !== undefined ? `${w.aqi}` : '—' },
                { label: 'Coverage', value: `${w?.completenessPct ?? 0}% (${w?.coverageState ?? 'NO_DATA'})` },
                { label: 'Active Alerts', value: `${w?.alertCount ?? 0}` },
              ],
            });
          },
        })
      );
    }

    // MCD 12 Zones Subtle Reference Outline
    if (zonesGeo && showWardBoundaries) {
      deckLayers.push(
        new GeoJsonLayer({
          id: 'kulo-3d-zones',
          data: zonesGeo,
          filled: false,
          stroked: true,
          lineWidthMinPixels: 1.4,
          getLineColor: basemap === 'dark' ? [56, 189, 248, 90] : [15, 41, 66, 110],
          pickable: false,
        })
      );
    }

    // 2. Mode 1: 3D Pollution Column Map
    if (mode === '3D_COLUMNS' && columns.length > 0) {
      deckLayers.push(
        new ColumnLayer({
          id: 'kulo-3d-columns',
          data: columns,
          diskResolution: 20,
          radius: columnRadiusM,
          extruded: true,
          pickable: true,
          autoHighlight: true,
          highlightColor: [255, 255, 255, 140],
          elevationScale: 1,
          material: { ambient: 0.35, diffuse: 0.78, shininess: 32 },
          getPosition: (d: ColumnDatum) => [d.lng, d.lat],
          getFillColor: (d: ColumnDatum) => hexToRgba(d.color, Math.round(columnOpacity * 255)),
          getElevation: (d: ColumnDatum) => normalizeHeight(d.value),
          updateTriggers: {
            getElevation: [verticalScale, minHeightM, maxHeightM, columns],
            getFillColor: [columnOpacity, columns],
          },
          onClick: (info: any) => {
            const d: ColumnDatum | undefined = info.object;
            if (!d) return;
            inspectRef.current?.({
              kind: 'COLUMN',
              title: d.label,
              subtitle: `${d.lat.toFixed(4)}°N, ${d.lng.toFixed(4)}°E`,
              valueText: `${d.value} ${d.unit}`,
              classification: d.classification,
              source: d.sourceName,
              timestamp: d.observedAt,
              confidence: d.confidence ?? 'MEDIUM',
              details: [
                { label: 'Pollutant', value: d.pollutant },
                { label: '3D Height', value: `${Math.round(normalizeHeight(d.value))} m (visual)` },
                { label: 'Classification', value: d.classification },
              ],
            });
          },
        })
      );
    }

    // 3. Mode 3: 3D Volumetric Pollution Field (Multi-Strata Floating 3D Voxels)
    if (mode === 'VOLUMETRIC' && columns.length > 0) {
      const strata = [
        { idx: 0, label: 'Surface (0–300m)', baseM: 0, heightM: 750, factor: 1.0 },
        { idx: 1, label: 'Lower PBL (300–700m)', baseM: 950, heightM: 850, factor: 0.78 },
        { idx: 2, label: 'Mid PBL (700–1200m)', baseM: 2050, heightM: 950, factor: 0.54 },
        { idx: 3, label: 'Upper PBL (1200–2000m)', baseM: 3300, heightM: 1050, factor: 0.32 },
      ].filter((s) => activeVolumeStrata.includes(s.idx));

      const voxelData: Array<ColumnDatum & { stratumLabel: string; baseZ: number; thickZ: number; stratumVal: number; halfDeg: number }> = [];
      for (const st of strata) {
        for (const c of columns) {
          const stratumVal = Number((c.value * st.factor * Math.min(1.25, pblH / 650)).toFixed(1));
          voxelData.push({
            ...c,
            id: `${c.id}-s${st.idx}`,
            stratumLabel: st.label,
            baseZ: st.baseM * verticalScale,
            thickZ: st.heightM * verticalScale * Math.max(0.45, c.value / maxColVal),
            stratumVal,
            halfDeg: 0.011,
          });
        }
      }

      deckLayers.push(
        new PolygonLayer({
          id: 'kulo-3d-volumetric-voxels',
          data: voxelData,
          extruded: true,
          wireframe: true,
          pickable: true,
          autoHighlight: true,
          material: { ambient: 0.45, diffuse: 0.7, shininess: 20 },
          getPolygon: (d: any) => makeElevatedSquare(d.lat, d.lng, d.halfDeg, d.baseZ),
          getElevation: (d: any) => d.thickZ,
          getFillColor: (d: any) => hexToRgba(d.color, Math.round(volumeOpacity * 195)),
          getLineColor: (d: any) => hexToRgba(d.color, Math.round(volumeOpacity * 240)),
          updateTriggers: {
            getPolygon: [verticalScale, activeVolumeStrata, columns],
            getElevation: [verticalScale, columns],
            getFillColor: [volumeOpacity, columns],
          },
          onClick: (info: any) => {
            const d = info.object;
            if (!d) return;
            inspectRef.current?.({
              kind: 'VOXEL',
              title: `${d.label} · ${d.stratumLabel}`,
              subtitle: `PBL-parameterized vertical stratum (H_pbl = ${pblH} m)`,
              valueText: `${d.stratumVal} ${d.unit}`,
              classification: 'MODELLED',
              source: `${d.sourceName} + Open-Meteo PBL`,
              timestamp: d.observedAt,
              confidence: 'LOW (Vertical Decay Model)',
              details: [
                { label: 'Surface Input', value: `${d.value} ${d.unit}` },
                { label: 'Stratum Est.', value: `${d.stratumVal} ${d.unit}` },
                { label: 'Vertical Method', value: 'Exponential PBL attenuation (no direct upper-air sensor)' },
              ],
            });
          },
        })
      );
    }

    // 4. Mode 4: Atmospheric Altitude Slice (Floating Elevated Layer at Selected Altitude)
    if (mode === 'ATMOSPHERE' && columns.length > 0) {
      const atten = Math.exp(-altitudeMeters / Math.max(250, pblH * 1.15));
      const zVisual = altitudeMeters * 4.5 * verticalScale;
      const sliceData = columns.map((c) => ({
        ...c,
        altVal: Number((c.value * atten).toFixed(1)),
        zBase: zVisual,
      }));

      // Reference ground shadow footprints + elevated floating altitude slice
      deckLayers.push(
        new PolygonLayer({
          id: 'kulo-atmo-slice',
          data: sliceData,
          extruded: true,
          wireframe: true,
          pickable: true,
          autoHighlight: true,
          getPolygon: (d: any) => makeElevatedSquare(d.lat, d.lng, 0.013, d.zBase),
          getElevation: (d: any) => Math.max(220, (d.altVal / maxColVal) * 2400 * verticalScale),
          getFillColor: (d: any) => hexToRgba(d.color, Math.round(volumeOpacity * 225)),
          getLineColor: [226, 232, 240, 150],
          updateTriggers: {
            getPolygon: [altitudeMeters, verticalScale, columns],
            getElevation: [altitudeMeters, verticalScale, columns, pblH],
            getFillColor: [volumeOpacity],
          },
          onClick: (info: any) => {
            const d = info.object;
            if (!d) return;
            inspectRef.current?.({
              kind: 'VOXEL',
              title: `${d.label} @ ${altitudeMeters} m AGL`,
              subtitle: `Vertical slice inside Boundary Layer (BLH = ${pblH} m)`,
              valueText: `${d.altVal} ${d.unit}`,
              classification: 'MODELLED',
              source: `${d.sourceName} + PBL Vertical Attenuation`,
              timestamp: d.observedAt,
              confidence: 'LOW (Modelled Altitude)',
              details: [
                { label: 'Selected Altitude', value: `${altitudeMeters} m` },
                { label: 'Attenuation Factor', value: `${(atten * 100).toFixed(0)}% of surface` },
                { label: 'Caveat', value: 'Ground sensors do not measure directly at this altitude.' },
              ],
            });
          },
        })
      );
    }

    // 5. Mode 5: 3D Pollution Plume (Elevated Segmented 3D Plume Cones)
    if (mode === 'DISPERSION' && plumes.length > 0) {
      const plumeSegments: Array<PlumeCorridorDatum & { segIdx: number; zBase: number; segHeight: number; coords: [number, number, number][]; alpha: number }> = [];
      for (const p of plumes) {
        const ring = p.polygonCoordinates?.[0];
        if (!ring || ring.length < 3) continue;
        // Build 3 ascending plume segments from origin along downwind axis
        const originLng = p.lng ?? ring[0][0];
        const originLat = p.lat ?? ring[0][1];
        for (let seg = 0; seg < 3; seg++) {
          const d0 = seg * (p.reachKm / 3);
          const d1 = (seg + 1) * (p.reachKm / 3);
          const spread0 = 0.35 + seg * 0.85;
          const spread1 = 0.35 + (seg + 1) * 0.95;
          const zBase = seg * 480 * verticalScale;
          const segHeight = (720 + seg * 450) * verticalScale;
          const [latA, lngA] = destinationLatLng(originLat, originLng, p.downwindBearingDeg, d0);
          const [latB, lngB] = destinationLatLng(originLat, originLng, p.downwindBearingDeg, d1);
          const [latAL, lngAL] = destinationLatLng(latA, lngA, p.downwindBearingDeg - 90, spread0);
          const [latAR, lngAR] = destinationLatLng(latA, lngA, p.downwindBearingDeg + 90, spread0);
          const [latBL, lngBL] = destinationLatLng(latB, lngB, p.downwindBearingDeg - 90, spread1);
          const [latBR, lngBR] = destinationLatLng(latB, lngB, p.downwindBearingDeg + 90, spread1);
          plumeSegments.push({
            ...p,
            segIdx: seg,
            zBase,
            segHeight,
            alpha: 215 - seg * 55,
            coords: [
              [lngAL, latAL, zBase],
              [lngAR, latAR, zBase],
              [lngBR, latBR, zBase],
              [lngBL, latBL, zBase],
              [lngAL, latAL, zBase],
            ],
          });
        }
      }

      deckLayers.push(
        new PolygonLayer({
          id: 'kulo-3d-plumes',
          data: plumeSegments,
          extruded: true,
          wireframe: true,
          pickable: true,
          autoHighlight: true,
          material: { ambient: 0.4, diffuse: 0.75, shininess: 24 },
          getPolygon: (d: any) => d.coords,
          getElevation: (d: any) => d.segHeight,
          getFillColor: (d: any) => (d.segIdx === 0 ? [220, 38, 38, d.alpha] : d.segIdx === 1 ? [249, 115, 22, d.alpha] : [234, 179, 8, d.alpha]),
          getLineColor: [255, 237, 213, 180],
          updateTriggers: {
            getPolygon: [plumes, verticalScale],
            getElevation: [verticalScale],
          },
          onClick: (info: any) => {
            const d: PlumeCorridorDatum | undefined = info.object;
            if (!d) return;
            inspectRef.current?.({
              kind: 'PLUME',
              title: `3D Indicative Plume: ${d.originName}`,
              subtitle: `Bearing ${d.downwindBearingDeg}° · Wind ${d.windSpeedKmh} km/h · Reach ${d.reachKm} km`,
              valueText: `${d.concentration} ${d.unit}`,
              classification: 'MODELLED (Level 2 Indicative)',
              source: 'Open-Meteo 4×4 Wind + Hotspot Corridor',
              timestamp: new Date().toISOString().slice(0, 16).replace('T', ' ') + ' UTC',
              confidence: 'MEDIUM (Indicative Sector)',
              details: [
                { label: 'Downwind Wards', value: d.exposedWards?.map((w) => w.wardName).slice(0, 4).join(', ') || 'None matched' },
                { label: 'Assumptions', value: d.assumptions },
              ],
            });
          },
        })
      );
    }

    // 6. Mode 6: 3D Wind Vectors
    if ((mode === 'WIND_FLOW' || showWindVectors) && windVectors.length > 0) {
      const vectorPaths = windVectors.map((v) => {
        const downwind = (v.windDirectionDeg + 180) % 360;
        const lenKm = Math.max(2.2, Math.min(8.5, v.windSpeedKmh * 0.55));
        const [lat2, lng2] = destinationLatLng(v.lat, v.lng, downwind, lenKm);
        const z = 350 * verticalScale;
        return {
          ...v,
          downwind,
          path: [
            [v.lng, v.lat, z],
            [lng2, lat2, z],
          ],
        };
      });

      deckLayers.push(
        new PathLayer({
          id: 'kulo-3d-wind-vectors',
          data: vectorPaths,
          widthMinPixels: 3,
          getPath: (d: any) => d.path,
          getColor: (d: any) => (d.windSpeedKmh >= 15 ? [249, 115, 22, 235] : d.windSpeedKmh >= 8 ? [56, 189, 248, 235] : [45, 212, 191, 220]),
          pickable: true,
        })
      );
    }

    // 7. 3D Digital Twin Public Buildings (real floors_count * 4.5m visual height)
    if (showBuildings3D && buildings.length > 0) {
      deckLayers.push(
        new PolygonLayer({
          id: 'kulo-3d-buildings',
          data: buildings,
          extruded: true,
          wireframe: true,
          pickable: true,
          material: { ambient: 0.45, diffuse: 0.7, shininess: 30 },
          getPolygon: (b: TwinBuildingDatum) => makeBuildingFootprint(b.lat, b.lng, 0.0014),
          getElevation: (b: TwinBuildingDatum) => Math.max(40, (b.floorsCount ?? 3) * 28 * Math.min(2.2, verticalScale)),
          getFillColor: (b: TwinBuildingDatum) => (b.activeAlerts > 0 ? [220, 38, 38, 225] : [148, 163, 184, 210]),
          getLineColor: [248, 250, 252, 160],
          onClick: (info: any) => {
            const b: TwinBuildingDatum | undefined = info.object;
            if (!b) return;
            inspectRef.current?.({
              kind: 'BUILDING',
              title: b.name,
              subtitle: b.facilityType,
              valueText: `${b.floorsCount ?? 3} floor(s)`,
              classification: 'DEMONSTRATION',
              source: 'KULO Public Facility Digital Twin',
              timestamp: new Date().toISOString().slice(0, 16).replace('T', ' ') + ' UTC',
              confidence: 'HIGH',
              details: [{ label: 'Active Indoor Alerts', value: `${b.activeAlerts}` }],
            });
          },
        })
      );
    }

    // 8. Monitoring Station Beacons
    if (showStations && stations.length > 0) {
      deckLayers.push(
        new ScatterplotLayer({
          id: 'kulo-3d-stations',
          data: stations,
          pickable: true,
          radiusMinPixels: 5,
          radiusMaxPixels: 11,
          stroked: true,
          lineWidthMinPixels: 1.5,
          getPosition: (s: TwinStationDatum) => [s.lng, s.lat, 40],
          getFillColor: (s: TwinStationDatum) => (s.status === 'ONLINE' ? [20, 184, 166, 255] : s.status === 'OFFLINE' ? [239, 68, 68, 255] : [245, 158, 11, 255]),
          getLineColor: [255, 255, 255, 240],
          onClick: (info: any) => {
            const s: TwinStationDatum | undefined = info.object;
            if (!s) return;
            inspectRef.current?.({
              kind: 'STATION',
              title: `${s.nodeId} — ${s.name}`,
              subtitle: `${s.lat.toFixed(4)}°N, ${s.lng.toFixed(4)}°E`,
              valueText: s.status,
              classification: 'DEMONSTRATION',
              source: 'KULO Outdoor Station Network',
              timestamp: new Date().toISOString().slice(0, 16).replace('T', ' ') + ' UTC',
              confidence: 'HIGH',
              details: [{ label: 'Operational Status', value: s.status }],
            });
          },
        })
      );
    }

    // 9. Visible Delhi Key Places Reference Pins
    if (showPlaces) {
      deckLayers.push(
        new ScatterplotLayer({
          id: 'kulo-places-pts',
          data: DELHI_KEY_PLACES,
          radiusMinPixels: 3,
          radiusMaxPixels: 5,
          getPosition: (p: any) => [p.lng, p.lat, 15],
          getFillColor: [226, 232, 240, 180],
          pickable: false,
        })
      );
    }

    overlay.setProps({ layers: deckLayers });
  }, [
    mapReady,
    mode,
    basemap,
    wardsGeo,
    zonesGeo,
    showWardBoundaries,
    showBuildings3D,
    showStations,
    showPlaces,
    showWindVectors,
    columns,
    wardDataMap,
    plumes,
    windVectors,
    buildings,
    stations,
    selectedWardId,
    verticalScale,
    minHeightM,
    maxHeightM,
    columnRadiusM,
    columnOpacity,
    volumeOpacity,
    altitudeMeters,
    activeVolumeStrata,
    wardMetric,
    pblH,
    unit,
  ]);

  const setCameraPreset = (preset: 'PERSPECTIVE' | 'LOW' | 'TOPDOWN' | 'ROTATE_LEFT' | 'ROTATE_RIGHT' | 'RESET') => {
    const map = mapRef.current;
    if (!map) return;
    if (preset === 'PERSPECTIVE') map.easeTo({ pitch: 58, bearing: -24, zoom: 10.9, duration: 500 });
    else if (preset === 'LOW') map.easeTo({ pitch: 72, bearing: 18, zoom: 11.4, duration: 500 });
    else if (preset === 'TOPDOWN') map.easeTo({ pitch: 0, bearing: 0, zoom: 10.6, duration: 500 });
    else if (preset === 'ROTATE_LEFT') map.easeTo({ bearing: map.getBearing() - 45, duration: 400 });
    else if (preset === 'ROTATE_RIGHT') map.easeTo({ bearing: map.getBearing() + 45, duration: 400 });
    else map.easeTo({ center: [77.209, 28.6139], zoom: 10.8, pitch: mode === '2D_MAP' ? 0 : 58, bearing: mode === '2D_MAP' ? 0 : -24, duration: 550 });
  };

  return (
    <div className={`relative w-full ${heightClass} bg-[#071320] rounded-sm overflow-hidden border border-slate-800`}>
      <div ref={containerRef} className="w-full h-full" />

      <WindParticleCanvas
        map={mapRef.current}
        enabled={mapReady && (mode === 'WIND_FLOW' || showWindParticles)}
        vectors={windVectors}
        density={windDensity}
        speedMultiplier={windSpeedMult}
        opacity={0.9}
      />

      {/* Floating 3D Camera Control Bar */}
      <div className="absolute top-3 left-3 z-20 flex flex-wrap items-center gap-1 bg-slate-950/90 backdrop-blur border border-slate-700 rounded-sm p-1 text-[10px] font-mono text-slate-200 shadow-lg">
        <button type="button" onClick={() => setCameraPreset('PERSPECTIVE')} className="px-2 py-1 hover:bg-slate-800 rounded-sm">
          3D Perspective
        </button>
        <button type="button" onClick={() => setCameraPreset('LOW')} className="px-2 py-1 hover:bg-slate-800 rounded-sm">
          Low Horizon
        </button>
        <button type="button" onClick={() => setCameraPreset('TOPDOWN')} className="px-2 py-1 hover:bg-slate-800 rounded-sm">
          Top-Down
        </button>
        <span className="text-slate-600 px-0.5">|</span>
        <button type="button" onClick={() => setCameraPreset('ROTATE_LEFT')} className="px-1.5 py-1 hover:bg-slate-800 rounded-sm" title="Rotate -45°">
          ↺ 45°
        </button>
        <button type="button" onClick={() => setCameraPreset('ROTATE_RIGHT')} className="px-1.5 py-1 hover:bg-slate-800 rounded-sm" title="Rotate +45°">
          ↻ 45°
        </button>
        <button type="button" onClick={() => setCameraPreset('RESET')} className="px-2 py-1 bg-teal-800/80 hover:bg-teal-700 text-teal-100 rounded-sm">
          Reset
        </button>
        <span className="hidden sm:inline text-slate-400 px-2">
          Pitch {cameraReadout.pitch}° · Brg {cameraReadout.bearing}° · Z{cameraReadout.zoom}
        </span>
      </div>

      {mapError && (
        <div className="absolute inset-x-4 top-14 z-30 bg-red-950/95 border border-red-600 text-red-100 px-3 py-2 rounded-sm text-xs">
          WebGL 3D Error: {mapError}
        </div>
      )}
    </div>
  );
}
