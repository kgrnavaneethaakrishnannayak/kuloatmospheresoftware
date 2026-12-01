import React, { useEffect, useRef, useState } from 'react';
import {
  Map as MapLibreMap,
  Marker,
  NavigationControl,
  ScaleControl,
  type GeoJSONSource,
  type MapLayerMouseEvent,
  type StyleSpecification,
} from 'maplibre-gl';
import type { GeoJsonPolygon } from '@kulo/shared';
import { WindParticleCanvas, type WindParticleVector } from './WindParticleCanvas';

export interface MapWardOverlay {
  wardId: string;
  wardNumber: string;
  wardName: string;
  zoneLabel: string;
  jurisdiction: string;
  outdoorSensorCount: number;
  onlineSensorCount: number;
  indoorBuildingCount?: number;
  dataAvailabilityPct: number;
  currentPm25: number | null;
  currentPm10: number | null;
  currentNo2: number | null;
  activeAlertsCount: number;
  priorityTier: string;
  centroidLat?: number;
  centroidLng?: number;
  areaSqKm?: number;
}

export interface MapSensorMarker {
  id: string;
  nodeId: string;
  name: string;
  environmentType: string;
  status: string;
  dataStatus?: string;
  dataSourceName?: string;
  lat: number;
  lng: number;
  wardId?: string;
  wardName?: string;
  supportedParameters?: string[];
  latestReadings?: Array<{ parameter: string; validatedValue: number | null; rawValue: number; unit: string }>;
}

export interface MapBuildingMarker {
  id: string;
  name: string;
  facilityType: string;
  lat: number;
  lng: number;
  wardId?: string;
  wardName?: string;
  jurisdiction?: string;
  activeAlerts: number;
  dataStatus?: string;
  latestMetrics?: { co2: number | null; pm25: number | null };
}

export interface ExternalAqMarker {
  id: string;
  label: string;
  wardId: string;
  wardNumber: string;
  wardName: string;
  jurisdiction: string;
  lat: number;
  lng: number;
  pm25: number | null;
  pm10: number | null;
  no2: number | null;
  o3: number | null;
  so2: number | null;
  co: number | null;
  observedAt: string;
  source: string;
  attribution: string;
  status: string;
}

export interface HeatmapPointInput {
  id: string;
  label: string;
  lat: number;
  lng: number;
  value: number | null;
  unit: string;
  color: string;
  observedAt: string;
  sourceName: string;
  classification: string;
}

export interface IdwCellInput {
  id: string;
  minLat: number;
  minLng: number;
  maxLat: number;
  maxLng: number;
  centerLat: number;
  centerLng: number;
  value: number;
  nearestDistanceKm: number;
  contributingStations: number;
  confidence: string;
  color: string;
}

export interface DispersionCorridorInput {
  originId: string;
  originName: string;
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

export interface EarlyWarningMapMarker {
  id: string;
  category: string;
  severity: string;
  lifecycleStatus: string;
  locationLabel: string;
  wardName: string | null;
  lat: number | null;
  lng: number | null;
  pollutant: string;
  measuredValue: number | null;
  unit: string | null;
  thresholdRule: string;
  observedAt: string;
  sourceName: string;
  dataClassification: string;
  confidence: string;
  recommendedAction: string;
}

export interface DelhiMapLayerState {
  mcdWards: boolean;
  mcdZones: boolean;
  ndmc: boolean;
  cantonment: boolean;
  cityBoundary: boolean;
  delhiPlaces: boolean;
  externalLiveAq: boolean;
  outdoorSensors: boolean;
  indoorBuildings: boolean;
  schools: boolean;
  hospitals: boolean;
  governmentBuildings: boolean;
  publicFacilities: boolean;
  alerts: boolean;
  monitoringCoverage: boolean;
  pollutionChoropleth: boolean;
  weatherOverlay: boolean;
}

export interface HoveredWardInfo {
  id: string;
  wardNumber: string;
  name: string;
  zoneLabel: string;
  jurisdiction: string;
  areaSqKm?: number;
  outdoorSensorCount?: number;
  onlineSensorCount?: number;
  currentPm25?: number | null;
  currentPm10?: number | null;
  aqi?: number | null;
  coverageState?: string;
  completenessPct?: number;
  activeAlertsCount?: number;
}

export type BasemapKey = 'streets' | 'hybrid' | 'osm' | 'voyager';
export type HeatmapRenderMode = 'NONE' | 'POINT' | 'INTERPOLATED' | 'WARD' | 'SURFACE_3D';

export interface WardMapIntelligenceState {
  value: number | null;
  unit: string;
  color: string;
  coverageState: 'VALID' | 'INSUFFICIENT' | 'STALE' | 'NO_DATA' | 'CRITICAL';
  alertCount: number;
  sensorCount: number;
  onlineSensors: number;
  pm25: number | null;
  pm10: number | null;
  aqi: number | null;
  completenessPct: number;
  dataClassification: string;
}

export type MapColorMetric = 'PM2_5' | 'PM10' | 'NO2' | 'SO2' | 'CO' | 'O3' | 'AQI' | 'COVERAGE' | 'ALERTS';

interface DelhiMapCanvasProps {
  mode: 'preview' | 'operations';
  centerLat?: number;
  centerLng?: number;
  zoom?: number;
  heightClass?: string;
  selectedWardId?: string | null;
  selectedWardIds?: string[];
  zoneFilter?: string;
  focusTarget?: { lat: number; lng: number; zoom?: number; seq: number } | null;
  wardsData?: MapWardOverlay[];
  sensors?: MapSensorMarker[];
  buildings?: MapBuildingMarker[];
  externalAqPoints?: ExternalAqMarker[];
  layers?: DelhiMapLayerState;
  metric?: MapColorMetric;
  basemap?: BasemapKey;
  timeFactor?: number;
  singleBoundaryGeoJson?: GeoJsonPolygon | null;
  // 3D & Atmospheric capabilities
  is3D?: boolean;
  pitch?: number;
  bearing?: number;
  verticalExaggeration?: number;
  heatmapMode?: HeatmapRenderMode;
  heatmapPoints?: HeatmapPointInput[];
  interpolatedCells?: IdwCellInput[];
  wardHeatmapMap?: Record<string, { mean: number | null; color: string; sensorCount: number; classification: string }>;
  wardIntelMap?: Record<string, WardMapIntelligenceState>;
  windVectors?: Array<
    WindParticleVector & {
      windGustsKmh?: number | null;
      boundaryLayerHeightM?: number | null;
      temperatureC?: number | null;
    }
  >;
  windParticlesEnabled?: boolean;
  windVectorsEnabled?: boolean;
  windDensity?: number;
  windSpeedMult?: number;
  windOpacity?: number;
  dispersionCorridors?: DispersionCorridorInput[];
  earlyWarningAlerts?: EarlyWarningMapMarker[];
  onToggle3D?: (next: boolean) => void;
  onHoverWard?: (ward: HoveredWardInfo | null) => void;
  onSelectWard?: (wardId: string, props?: HoveredWardInfo) => void;
  onSelectSensor?: (sensorId: string) => void;
  onSelectBuilding?: (buildingId: string) => void;
  onSelectExternalPoint?: (pt: ExternalAqMarker) => void;
  onSelectAlert?: (alert: EarlyWarningMapMarker) => void;
  onSelectCorridor?: (corridor: DispersionCorridorInput) => void;
}

export const DEFAULT_DELHI_LAYERS: DelhiMapLayerState = {
  mcdWards: true,
  mcdZones: true,
  ndmc: true,
  cantonment: true,
  cityBoundary: true,
  delhiPlaces: true,
  externalLiveAq: true,
  outdoorSensors: true,
  indoorBuildings: true,
  schools: true,
  hospitals: true,
  governmentBuildings: true,
  publicFacilities: true,
  alerts: true,
  monitoringCoverage: true,
  pollutionChoropleth: true,
  weatherOverlay: true,
};

export const DELHI_KEY_PLACES: Array<{ name: string; kind: string; lat: number; lng: number }> = [
  { name: 'Connaught Place', kind: 'Civic Hub (NDMC)', lat: 28.6315, lng: 77.2167 },
  { name: 'India Gate', kind: 'Central Landmark', lat: 28.6129, lng: 77.2295 },
  { name: 'Chandni Chowk', kind: 'Historic Core', lat: 28.6506, lng: 77.2303 },
  { name: 'ITO Crossing', kind: 'Central Corridor', lat: 28.6289, lng: 77.2435 },
  { name: 'Anand Vihar', kind: 'East Transit Hub', lat: 28.6502, lng: 77.3145 },
  { name: 'Laxmi Nagar', kind: 'East Delhi', lat: 28.6335, lng: 77.2782 },
  { name: 'Shahdara', kind: 'North-East Delhi', lat: 28.6835, lng: 77.3112 },
  { name: 'Civil Lines', kind: 'North Central', lat: 28.6815, lng: 77.2245 },
  { name: 'Karol Bagh', kind: 'Central West', lat: 28.6518, lng: 77.1905 },
  { name: 'Punjabi Bagh', kind: 'West Delhi', lat: 28.6692, lng: 77.1242 },
  { name: 'Janakpuri', kind: 'West Delhi', lat: 28.6219, lng: 77.0878 },
  { name: 'Dwarka Sector 10', kind: 'South-West Delhi', lat: 28.5812, lng: 77.0604 },
  { name: 'IGI Airport', kind: 'Aviation Hub', lat: 28.5562, lng: 77.1000 },
  { name: 'Delhi Cantt', kind: 'Cantonment', lat: 28.5955, lng: 77.1315 },
  { name: 'AIIMS Delhi', kind: 'Medical District', lat: 28.5672, lng: 77.2100 },
  { name: 'R.K. Puram', kind: 'South Delhi', lat: 28.5655, lng: 77.1815 },
  { name: 'Saket', kind: 'South Delhi', lat: 28.5245, lng: 77.2105 },
  { name: 'Okhla Phase II', kind: 'Industrial South-East', lat: 28.5315, lng: 77.2742 },
  { name: 'Rohini Sector 7', kind: 'North-West Delhi', lat: 28.7145, lng: 77.1165 },
  { name: 'Pitampura', kind: 'North-West Delhi', lat: 28.7033, lng: 77.1322 },
  { name: 'Bawana', kind: 'North Industrial', lat: 28.7985, lng: 77.0435 },
  { name: 'Narela', kind: 'North Sub-City', lat: 28.8527, lng: 77.0929 },
  { name: 'Najafgarh', kind: 'South-West Sub-City', lat: 28.6092, lng: 76.9798 },
  { name: 'Nehru Place', kind: 'Commercial Hub', lat: 28.5494, lng: 77.2519 },
];

function getBasemapStyle(basemap: BasemapKey): StyleSpecification {
  if (basemap === 'hybrid') {
    return {
      version: 8,
      glyphs: 'https://tiles.openfreemap.org/fonts/{fontstack}/{range}.pbf',
      sources: {
        esriSat: {
          type: 'raster',
          tiles: ['https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}'],
          tileSize: 256,
          attribution: '© Esri, Maxar, Earthstar Geographics | MCD GIS WebMap | DataMeet CC BY 4.0',
        },
        esriRoads: {
          type: 'raster',
          tiles: ['https://server.arcgisonline.com/ArcGIS/rest/services/Reference/World_Transportation/MapServer/tile/{z}/{y}/{x}'],
          tileSize: 256,
        },
        esriPlaces: {
          type: 'raster',
          tiles: ['https://server.arcgisonline.com/ArcGIS/rest/services/Reference/World_Boundaries_and_Places/MapServer/tile/{z}/{y}/{x}'],
          tileSize: 256,
        },
      },
      layers: [
        { id: 'basemap-sat', type: 'raster', source: 'esriSat' },
        { id: 'basemap-roads', type: 'raster', source: 'esriRoads', paint: { 'raster-opacity': 0.85 } },
        { id: 'basemap-places', type: 'raster', source: 'esriPlaces' },
      ],
    };
  }
  if (basemap === 'streets') {
    return {
      version: 8,
      glyphs: 'https://tiles.openfreemap.org/fonts/{fontstack}/{range}.pbf',
      sources: {
        esriStreets: {
          type: 'raster',
          tiles: ['https://server.arcgisonline.com/ArcGIS/rest/services/World_Street_Map/MapServer/tile/{z}/{y}/{x}'],
          tileSize: 256,
          attribution: '© Esri, HERE, Garmin, OpenStreetMap contributors | MCD GIS WebMap | DataMeet CC BY 4.0',
        },
      },
      layers: [{ id: 'basemap-streets', type: 'raster', source: 'esriStreets' }],
    };
  }
  if (basemap === 'osm') {
    return {
      version: 8,
      glyphs: 'https://tiles.openfreemap.org/fonts/{fontstack}/{range}.pbf',
      sources: {
        osm: {
          type: 'raster',
          tiles: ['https://tile.openstreetmap.org/{z}/{x}/{y}.png'],
          tileSize: 256,
          attribution: '© OpenStreetMap contributors | MCD GIS WebMap | DataMeet CC BY 4.0',
        },
      },
      layers: [{ id: 'basemap-osm', type: 'raster', source: 'osm' }],
    };
  }
  return {
    version: 8,
    glyphs: 'https://tiles.openfreemap.org/fonts/{fontstack}/{range}.pbf',
    sources: {
      voyager: {
        type: 'raster',
        tiles: [
          'https://a.basemaps.cartocdn.com/rastertiles/voyager/{z}/{x}/{y}.png',
          'https://b.basemaps.cartocdn.com/rastertiles/voyager/{z}/{x}/{y}.png',
          'https://c.basemaps.cartocdn.com/rastertiles/voyager/{z}/{x}/{y}.png',
        ],
        tileSize: 256,
        attribution: '© OpenStreetMap contributors © CARTO | MCD GIS WebMap | DataMeet CC BY 4.0',
      },
    },
    layers: [{ id: 'basemap-voyager', type: 'raster', source: 'voyager' }],
  };
}

function computeFillColor(
  ward: MapWardOverlay | undefined,
  jurisdiction: string,
  mode: 'preview' | 'operations',
  layers: DelhiMapLayerState,
  metric: MapColorMetric,
  timeFactor: number
): string {
  if (mode === 'preview') {
    if (jurisdiction === 'NDMC') return '#0284C7';
    if (jurisdiction === 'DELHI_CANTONMENT') return '#475569';
    return '#0F2942';
  }

  const hasSensors = (ward?.outdoorSensorCount ?? 0) > 0;
  if (metric === 'COVERAGE' || (!layers.pollutionChoropleth && layers.monitoringCoverage)) {
    if (!hasSensors) return '#E2E8F0';
    return ward!.onlineSensorCount === ward!.outdoorSensorCount ? '#0D9488' : '#D97706';
  }
  if (metric === 'ALERTS') {
    const cnt = ward?.activeAlertsCount ?? 0;
    if (cnt === 0) return hasSensors ? '#99F6E4' : '#E2E8F0';
    if (cnt === 1) return '#F59E0B';
    return '#DC2626';
  }

  if (!layers.pollutionChoropleth || !hasSensors) {
    if (jurisdiction === 'NDMC') return '#38BDF8';
    if (jurisdiction === 'DELHI_CANTONMENT') return '#CBD5E1';
    return '#E2E8F0';
  }

  let val = ward?.currentPm25 ?? null;
  if (metric === 'PM10') val = ward?.currentPm10 ?? null;
  if (metric === 'NO2') val = ward?.currentNo2 ?? null;
  if (val === null) return '#E2E8F0';
  val = val * timeFactor;

  if (metric === 'PM10') {
    if (val <= 50) return '#0D9488';
    if (val <= 100) return '#EAB308';
    if (val <= 250) return '#F97316';
    if (val <= 350) return '#DC2626';
    return '#7E22CE';
  }
  if (metric === 'NO2') {
    if (val <= 40) return '#0D9488';
    if (val <= 80) return '#EAB308';
    if (val <= 180) return '#F97316';
    return '#DC2626';
  }
  if (val <= 30) return '#0D9488';
  if (val <= 60) return '#EAB308';
  if (val <= 90) return '#F97316';
  if (val <= 120) return '#DC2626';
  return '#7E22CE';
}

function makeColumnSquare(lat: number, lng: number, halfDeg = 0.0042): number[][][] {
  return [[
    [lng - halfDeg, lat - halfDeg],
    [lng + halfDeg, lat - halfDeg],
    [lng + halfDeg, lat + halfDeg],
    [lng - halfDeg, lat + halfDeg],
    [lng - halfDeg, lat - halfDeg],
  ]];
}

export function DelhiMapCanvas({
  mode,
  centerLat = 28.6139,
  centerLng = 77.209,
  zoom = 10.6,
  heightClass = 'h-[560px]',
  selectedWardId = null,
  selectedWardIds = [],
  zoneFilter = 'ALL',
  focusTarget = null,
  wardsData = [],
  sensors = [],
  buildings = [],
  externalAqPoints = [],
  layers = DEFAULT_DELHI_LAYERS,
  metric = 'PM2_5',
  basemap = 'streets',
  timeFactor = 1,
  singleBoundaryGeoJson = null,
  is3D = false,
  pitch,
  bearing,
  verticalExaggeration = 1.6,
  heatmapMode = 'NONE',
  heatmapPoints = [],
  interpolatedCells = [],
  wardHeatmapMap,
  wardIntelMap,
  windVectors = [],
  windParticlesEnabled = false,
  windVectorsEnabled = false,
  windDensity = 280,
  windSpeedMult = 1,
  windOpacity = 0.85,
  dispersionCorridors = [],
  earlyWarningAlerts = [],
  onToggle3D,
  onHoverWard,
  onSelectWard,
  onSelectSensor,
  onSelectBuilding,
  onSelectExternalPoint,
  onSelectAlert,
  onSelectCorridor,
}: DelhiMapCanvasProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<MapLibreMap | null>(null);
  const currentBasemapRef = useRef<BasemapKey>(basemap);
  const markersRef = useRef<Marker[]>([]);
  const placeMarkersRef = useRef<Marker[]>([]);
  const windMarkersRef = useRef<Marker[]>([]);
  const alertMarkersRef = useRef<Marker[]>([]);
  const hoveredIdRef = useRef<string | null>(null);

  const [styleRevision, setStyleRevision] = useState(0);
  const [activeBasemap, setActiveBasemap] = useState<BasemapKey>(basemap);
  const [local3D, setLocal3D] = useState<boolean>(is3D);
  const [mapReadyFlag, setMapReadyFlag] = useState(false);
  const [mapError, setMapError] = useState<string | null>(null);
  const [baseWardsGeo, setBaseWardsGeo] = useState<GeoJSON.FeatureCollection | null>(null);
  const [baseZonesGeo, setBaseZonesGeo] = useState<GeoJSON.FeatureCollection | null>(null);
  const [baseBoundaryGeo, setBaseBoundaryGeo] = useState<GeoJSON.FeatureCollection | null>(null);
  const [popupHover, setPopupHover] = useState<{ x: number; y: number; info: HoveredWardInfo } | null>(null);

  const effective3D = onToggle3D ? is3D : local3D;

  const callbacksRef = useRef({
    onHoverWard,
    onSelectWard,
    onSelectSensor,
    onSelectBuilding,
    onSelectExternalPoint,
    onSelectAlert,
    onSelectCorridor,
  });
  callbacksRef.current = {
    onHoverWard,
    onSelectWard,
    onSelectSensor,
    onSelectBuilding,
    onSelectExternalPoint,
    onSelectAlert,
    onSelectCorridor,
  };

  useEffect(() => {
    setActiveBasemap(basemap);
  }, [basemap]);

  useEffect(() => {
    setLocal3D(is3D);
  }, [is3D]);

  useEffect(() => {
    if (singleBoundaryGeoJson) {
      setBaseWardsGeo({
        type: 'FeatureCollection',
        features: [
          {
            type: 'Feature',
            properties: {
              id: selectedWardId ?? 'ward-single',
              ward_number: '',
              name: '',
              zone_label: '',
              jurisdiction: 'MCD',
            },
            geometry: singleBoundaryGeoJson as unknown as GeoJSON.Geometry,
          },
        ],
      });
      return;
    }

    let cancelled = false;
    Promise.all([
      fetch('/gis/delhi_all_jurisdictions_wards.geojson').then((r) => (r.ok ? r.json() : null)),
      fetch('/gis/delhi_mcd_zones_12.geojson').then((r) => (r.ok ? r.json() : null)),
      fetch('/gis/delhi_boundary.geojson').then((r) => (r.ok ? r.json() : null)),
    ])
      .then(([w, z, b]) => {
        if (cancelled) return;
        if (w) setBaseWardsGeo(w);
        if (z) setBaseZonesGeo(z);
        if (b) setBaseBoundaryGeo(b);
      })
      .catch(() => {});

    return () => {
      cancelled = true;
    };
  }, [singleBoundaryGeoJson, selectedWardId]);

  useEffect(() => {
    if (!containerRef.current || mapRef.current) return;

    currentBasemapRef.current = activeBasemap;
    setMapError(null);
    let map: MapLibreMap;
    try {
      map = new MapLibreMap({
        container: containerRef.current,
        style: getBasemapStyle(activeBasemap),
        center: [centerLng, centerLat],
        zoom,
        pitch: pitch ?? (effective3D ? 50 : 0),
        bearing: bearing ?? (effective3D ? -15 : 0),
        minZoom: 9.2,
        maxZoom: 17.5,
        attributionControl: { compact: true },
      });
    } catch (err) {
      setMapError(err instanceof Error ? err.message : 'Failed to initialize WebGL map');
      return;
    }

    map.addControl(new NavigationControl({ visualizePitch: true }), 'top-right');
    map.addControl(new ScaleControl({ maxWidth: 110, unit: 'metric' }), 'bottom-left');

    const markReady = () => {
      setMapReadyFlag(true);
      setStyleRevision((r) => r + 1);
    };

    map.on('style.load', markReady);
    map.on('load', markReady);
    map.on('error', (ev) => {
      if (ev?.error?.message && ev.error.message.toLowerCase().includes('webgl')) {
        setMapError(ev.error.message);
      }
    });

    queueMicrotask(() => {
      try {
        if (mapRef.current === map && map.getStyle()) {
          markReady();
        }
      } catch {
        // wait for style.load
      }
    });

    mapRef.current = map;
    return () => {
      markersRef.current.forEach((m) => m.remove());
      markersRef.current = [];
      placeMarkersRef.current.forEach((m) => m.remove());
      placeMarkersRef.current = [];
      windMarkersRef.current.forEach((m) => m.remove());
      windMarkersRef.current = [];
      alertMarkersRef.current.forEach((m) => m.remove());
      alertMarkersRef.current = [];
      setMapReadyFlag(false);
      setStyleRevision(0);
      map.remove();
      mapRef.current = null;
    };
  }, []);

  // 2D / 3D pitch & bearing camera transitions
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    const targetPitch = pitch !== undefined ? pitch : effective3D ? 52 : 0;
    const targetBearing = bearing !== undefined ? bearing : effective3D ? -16 : 0;
    map.easeTo({ pitch: targetPitch, bearing: targetBearing, duration: 500 });
  }, [effective3D, pitch, bearing]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map || currentBasemapRef.current === activeBasemap) return;
    currentBasemapRef.current = activeBasemap;
    map.setStyle(getBasemapStyle(activeBasemap));
    map.once('style.load', () => {
      setStyleRevision((r) => r + 1);
    });
  }, [activeBasemap]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map || !focusTarget) return;
    map.flyTo({
      center: [focusTarget.lng, focusTarget.lat],
      zoom: focusTarget.zoom ?? 13.4,
      duration: 700,
    });
  }, [focusTarget]);

  // Synchronize Ward GeoJSON + 2D/3D Atmospheric Surface, Heatmap, Extrusions & Dispersion Layers
  useEffect(() => {
    const map = mapRef.current;
    if (!map || styleRevision === 0 || !baseWardsGeo) return;

    const wardStatsMap = new Map(wardsData.map((w) => [w.wardId, w]));
    const selectedSet = new Set(selectedWardIds);

    const enrichedFeatures = baseWardsGeo.features
      .filter((f) => {
        const j = String(f.properties?.jurisdiction ?? 'MCD');
        if (j === 'MCD' && !layers.mcdWards) return false;
        if (j === 'NDMC' && !layers.ndmc) return false;
        if (j === 'DELHI_CANTONMENT' && !layers.cantonment) return false;
        return true;
      })
      .map((f) => {
        const p = f.properties ?? {};
        const wardId = String(p.id ?? '');
        const stat = wardStatsMap.get(wardId);
        const hmWard = wardHeatmapMap?.[wardId];
        const intel = wardIntelMap?.[wardId];
        const jurisdiction = String(p.jurisdiction ?? stat?.jurisdiction ?? 'MCD');
        const wardZone = String(p.zone_label ?? stat?.zoneLabel ?? '');
        const matchesZone = !zoneFilter || zoneFilter === 'ALL' || wardZone === zoneFilter;

        const fillColor = intel
          ? intel.color
          : heatmapMode === 'WARD' && hmWard
          ? hmWard.color
          : computeFillColor(stat, jurisdiction, mode, layers, metric, timeFactor);

        const hasOutdoor = intel
          ? intel.sensorCount > 0 || intel.coverageState === 'VALID' || intel.coverageState === 'CRITICAL'
          : (hmWard?.sensorCount ?? stat?.outdoorSensorCount ?? 0) > 0;
        const isSelected = selectedWardId === wardId || selectedSet.has(wardId);
        const pm25Display =
          intel?.pm25 !== undefined
            ? intel.pm25
            : hmWard?.mean !== undefined
            ? hmWard.mean
            : stat?.currentPm25 !== null && stat?.currentPm25 !== undefined
            ? Number((stat.currentPm25 * timeFactor).toFixed(1))
            : null;

        let fillOpacity = mode === 'preview' ? 0.12 : hasOutdoor ? 0.3 : 0.08;
        if (intel) {
          if (intel.coverageState === 'CRITICAL') fillOpacity = 0.68;
          else if (intel.coverageState === 'VALID') fillOpacity = 0.52;
          else if (intel.coverageState === 'INSUFFICIENT') fillOpacity = 0.36;
          else if (intel.coverageState === 'STALE') fillOpacity = 0.28;
          else fillOpacity = 0.13;
        } else {
          if (heatmapMode === 'WARD') fillOpacity = hasOutdoor ? 0.56 : 0.08;
          if (heatmapMode === 'INTERPOLATED' || heatmapMode === 'SURFACE_3D') fillOpacity = 0.04;
          if (mode === 'operations' && !hasOutdoor && layers.monitoringCoverage && metric === 'COVERAGE') {
            fillOpacity = 0.2;
          }
        }
        if (!matchesZone) fillOpacity = 0.05;
        if (isSelected) fillOpacity = Math.max(fillOpacity, 0.58);

        // 3D Ward extrusion height in meters (0 for unmonitored gaps so gaps stay flat!)
        const valForHeight = (intel ? intel.value : pm25Display) ?? 0;
        const extrusionHeight =
          effective3D && hasOutdoor && matchesZone && (heatmapMode === 'WARD' || heatmapMode === 'NONE')
            ? Math.max(80, Math.min(4800, valForHeight * 14 * verticalExaggeration))
            : 0;

        const lineColor =
          isSelected
            ? '#0D9488'
            : intel?.coverageState === 'CRITICAL'
            ? '#B91C1C'
            : intel?.coverageState === 'INSUFFICIENT'
            ? '#B45309'
            : activeBasemap === 'hybrid'
            ? jurisdiction === 'NDMC'
              ? '#38BDF8'
              : jurisdiction === 'DELHI_CANTONMENT'
              ? '#E2E8F0'
              : '#FDE047'
            : jurisdiction === 'NDMC'
            ? '#0284C7'
            : jurisdiction === 'DELHI_CANTONMENT'
            ? '#475569'
            : '#0F2942';

        return {
          ...f,
          id: wardId,
          properties: {
            ...p,
            id: wardId,
            wardNumber: String(p.ward_number ?? stat?.wardNumber ?? ''),
            name: String(p.name ?? stat?.wardName ?? ''),
            zoneLabel: wardZone,
            jurisdiction,
            areaSqKm: p.area_sq_km ?? stat?.areaSqKm,
            outdoorSensorCount: intel?.sensorCount ?? hmWard?.sensorCount ?? stat?.outdoorSensorCount ?? 0,
            onlineSensorCount: intel?.onlineSensors ?? stat?.onlineSensorCount ?? 0,
            currentPm25: pm25Display,
            currentPm10: intel?.pm10 ?? null,
            aqi: intel?.aqi ?? null,
            coverageState: intel?.coverageState ?? (hasOutdoor ? 'VALID' : 'NO_DATA'),
            completenessPct: intel?.completenessPct ?? stat?.dataAvailabilityPct ?? 0,
            activeAlertsCount: intel?.alertCount ?? stat?.activeAlertsCount ?? 0,
            fillColor,
            fillOpacity,
            extrusionHeight,
            lineColor,
            lineWidth: isSelected ? 2.8 : intel?.coverageState === 'CRITICAL' ? 2.0 : !matchesZone ? 0.45 : jurisdiction === 'MCD' ? 0.9 : 1.6,
          },
        };
      });

    const wardsFc: GeoJSON.FeatureCollection = {
      type: 'FeatureCollection',
      features: enrichedFeatures as GeoJSON.Feature[],
    };

    try {
      const existingWardsSrc = map.getSource('delhi-wards') as GeoJSONSource | undefined;
      if (existingWardsSrc) {
        existingWardsSrc.setData(wardsFc);
      } else {
        map.addSource('delhi-wards', {
          type: 'geojson',
          data: wardsFc,
          promoteId: 'id',
        });

        map.addLayer({
          id: 'delhi-wards-fill',
          type: 'fill',
          source: 'delhi-wards',
          paint: {
            'fill-color': ['get', 'fillColor'],
            'fill-opacity': [
              'case',
              ['boolean', ['feature-state', 'hover'], false],
              0.42,
              ['get', 'fillOpacity'],
            ],
          },
        });

        map.addLayer({
          id: 'delhi-wards-extrusion',
          type: 'fill-extrusion',
          source: 'delhi-wards',
          paint: {
            'fill-extrusion-color': ['get', 'fillColor'],
            'fill-extrusion-height': ['get', 'extrusionHeight'],
            'fill-extrusion-base': 0,
            'fill-extrusion-opacity': 0.68,
          },
        });

        map.addLayer({
          id: 'delhi-wards-outline',
          type: 'line',
          source: 'delhi-wards',
          paint: {
            'line-color': ['get', 'lineColor'],
            'line-width': [
              'case',
              ['boolean', ['feature-state', 'hover'], false],
              2.2,
              ['get', 'lineWidth'],
            ],
            'line-opacity': 0.8,
          },
        });

        if (!singleBoundaryGeoJson) {
          try {
            map.addLayer({
              id: 'delhi-wards-labels',
              type: 'symbol',
              source: 'delhi-wards',
              minzoom: 11.4,
              layout: {
                'text-field': ['concat', ['get', 'wardNumber'], ' ', ['get', 'name']],
                'text-size': 10,
                'text-font': ['Noto Sans Regular'],
                'text-max-width': 9,
                'text-allow-overlap': false,
              },
              paint: {
                'text-color': '#0F2942',
                'text-halo-color': '#FFFFFF',
                'text-halo-width': 1.5,
              },
            });
          } catch {
            // ignore label error
          }
        }

        map.on('mousemove', 'delhi-wards-fill', (e: MapLayerMouseEvent) => {
          const feat = e.features?.[0];
          if (!feat) return;
          map.getCanvas().style.cursor = 'pointer';
          const fid = String(feat.properties?.id ?? '');
          if (hoveredIdRef.current && hoveredIdRef.current !== fid) {
            map.setFeatureState({ source: 'delhi-wards', id: hoveredIdRef.current }, { hover: false });
          }
          if (fid) {
            hoveredIdRef.current = fid;
            map.setFeatureState({ source: 'delhi-wards', id: fid }, { hover: true });
          }
          const props = feat.properties ?? {};
          const info: HoveredWardInfo = {
            id: fid,
            wardNumber: String(props.wardNumber ?? ''),
            name: String(props.name ?? ''),
            zoneLabel: String(props.zoneLabel ?? ''),
            jurisdiction: String(props.jurisdiction ?? 'MCD'),
            areaSqKm: props.areaSqKm !== undefined ? Number(props.areaSqKm) : undefined,
            outdoorSensorCount: Number(props.outdoorSensorCount ?? 0),
            onlineSensorCount: Number(props.onlineSensorCount ?? 0),
            currentPm25:
              props.currentPm25 !== null && props.currentPm25 !== undefined && props.currentPm25 !== 'null'
                ? Number(props.currentPm25)
                : null,
            currentPm10:
              props.currentPm10 !== null && props.currentPm10 !== undefined && props.currentPm10 !== 'null'
                ? Number(props.currentPm10)
                : null,
            aqi:
              props.aqi !== null && props.aqi !== undefined && props.aqi !== 'null'
                ? Number(props.aqi)
                : null,
            coverageState: props.coverageState ? String(props.coverageState) : undefined,
            completenessPct: props.completenessPct !== undefined ? Number(props.completenessPct) : undefined,
            activeAlertsCount: Number(props.activeAlertsCount ?? 0),
          };
          setPopupHover({ x: e.point.x, y: e.point.y, info });
          callbacksRef.current.onHoverWard?.(info);
        });

        map.on('mouseleave', 'delhi-wards-fill', () => {
          map.getCanvas().style.cursor = '';
          if (hoveredIdRef.current) {
            map.setFeatureState({ source: 'delhi-wards', id: hoveredIdRef.current }, { hover: false });
            hoveredIdRef.current = null;
          }
          setPopupHover(null);
          callbacksRef.current.onHoverWard?.(null);
        });

        map.on('click', 'delhi-wards-fill', (e: MapLayerMouseEvent) => {
          const feat = e.features?.[0];
          if (!feat) return;
          const props = feat.properties ?? {};
          const fid = String(props.id ?? '');
          if (!fid) return;
          callbacksRef.current.onSelectWard?.(fid, {
            id: fid,
            wardNumber: String(props.wardNumber ?? ''),
            name: String(props.name ?? ''),
            zoneLabel: String(props.zoneLabel ?? ''),
            jurisdiction: String(props.jurisdiction ?? 'MCD'),
            areaSqKm: props.areaSqKm !== undefined ? Number(props.areaSqKm) : undefined,
            outdoorSensorCount: Number(props.outdoorSensorCount ?? 0),
            onlineSensorCount: Number(props.onlineSensorCount ?? 0),
            currentPm25:
              props.currentPm25 !== null && props.currentPm25 !== undefined && props.currentPm25 !== 'null'
                ? Number(props.currentPm25)
                : null,
            currentPm10:
              props.currentPm10 !== null && props.currentPm10 !== undefined && props.currentPm10 !== 'null'
                ? Number(props.currentPm10)
                : null,
            aqi:
              props.aqi !== null && props.aqi !== undefined && props.aqi !== 'null'
                ? Number(props.aqi)
                : null,
            coverageState: props.coverageState ? String(props.coverageState) : undefined,
            completenessPct: props.completenessPct !== undefined ? Number(props.completenessPct) : undefined,
            activeAlertsCount: Number(props.activeAlertsCount ?? 0),
          });
        });
      }

      // 1. Interpolated Surface (2D IDW grid + 3D extruded concentration surface)
      const idwFeatures: GeoJSON.Feature[] =
        heatmapMode === 'INTERPOLATED' || heatmapMode === 'SURFACE_3D'
          ? interpolatedCells.map((c) => ({
              type: 'Feature',
              properties: {
                id: c.id,
                value: c.value,
                color: c.color,
                confidence: c.confidence,
                nearestDistanceKm: c.nearestDistanceKm,
                height: Math.max(60, Math.min(4500, c.value * 16 * verticalExaggeration)),
              },
              geometry: {
                type: 'Polygon',
                coordinates: [[
                  [c.minLng, c.minLat],
                  [c.maxLng, c.minLat],
                  [c.maxLng, c.maxLat],
                  [c.minLng, c.maxLat],
                  [c.minLng, c.minLat],
                ]],
              },
            }))
          : [];
      const idwFc: GeoJSON.FeatureCollection = { type: 'FeatureCollection', features: idwFeatures };
      const existingIdw = map.getSource('delhi-idw-surface') as GeoJSONSource | undefined;
      if (existingIdw) {
        existingIdw.setData(idwFc);
      } else {
        map.addSource('delhi-idw-surface', { type: 'geojson', data: idwFc });
        map.addLayer({
          id: 'delhi-idw-fill',
          type: 'fill',
          source: 'delhi-idw-surface',
          paint: {
            'fill-color': ['get', 'color'],
            'fill-opacity': 0.45,
            'fill-outline-color': 'rgba(255,255,255,0.2)',
          },
        });
        map.addLayer({
          id: 'delhi-idw-extrusion',
          type: 'fill-extrusion',
          source: 'delhi-idw-surface',
          paint: {
            'fill-extrusion-color': ['get', 'color'],
            'fill-extrusion-height': ['get', 'height'],
            'fill-extrusion-base': 0,
            'fill-extrusion-opacity': 0.72,
          },
        });
      }
      map.setLayoutProperty('delhi-idw-fill', 'visibility', heatmapMode === 'INTERPOLATED' ? 'visible' : 'none');
      map.setLayoutProperty(
        'delhi-idw-extrusion',
        'visibility',
        heatmapMode === 'SURFACE_3D' && effective3D ? 'visible' : 'none'
      );

      // 2. 3D Hotspot Columns at exact sensor/CAMS points
      const colFeatures: GeoJSON.Feature[] =
        effective3D && (heatmapMode === 'SURFACE_3D' || heatmapMode === 'POINT')
          ? heatmapPoints
              .filter((pt) => pt.value !== null)
              .map((pt) => ({
                type: 'Feature',
                properties: {
                  id: pt.id,
                  label: pt.label,
                  value: pt.value,
                  color: pt.color,
                  height: Math.max(120, Math.min(5500, (pt.value ?? 0) * 20 * verticalExaggeration)),
                },
                geometry: {
                  type: 'Polygon',
                  coordinates: makeColumnSquare(pt.lat, pt.lng, 0.0045),
                },
              }))
          : [];
      const colFc: GeoJSON.FeatureCollection = { type: 'FeatureCollection', features: colFeatures };
      const existingCols = map.getSource('delhi-3d-columns') as GeoJSONSource | undefined;
      if (existingCols) {
        existingCols.setData(colFc);
      } else {
        map.addSource('delhi-3d-columns', { type: 'geojson', data: colFc });
        map.addLayer({
          id: 'delhi-3d-columns-layer',
          type: 'fill-extrusion',
          source: 'delhi-3d-columns',
          paint: {
            'fill-extrusion-color': ['get', 'color'],
            'fill-extrusion-height': ['get', 'height'],
            'fill-extrusion-base': 0,
            'fill-extrusion-opacity': 0.88,
          },
        });
      }

      // 3. Point Heatmap GPU Layer (MapLibre native heatmap)
      const maxPtVal = Math.max(100, ...heatmapPoints.map((p) => p.value ?? 0));
      const hmPointFc: GeoJSON.FeatureCollection = {
        type: 'FeatureCollection',
        features:
          heatmapMode === 'POINT'
            ? heatmapPoints
                .filter((p) => p.value !== null)
                .map((p) => ({
                  type: 'Feature',
                  properties: {
                    weight: Math.min(1, Math.max(0.15, (p.value ?? 0) / maxPtVal)),
                  },
                  geometry: { type: 'Point', coordinates: [p.lng, p.lat] },
                }))
            : [],
      };
      const existingHm = map.getSource('delhi-point-heatmap-src') as GeoJSONSource | undefined;
      if (existingHm) {
        existingHm.setData(hmPointFc);
      } else {
        map.addSource('delhi-point-heatmap-src', { type: 'geojson', data: hmPointFc });
        map.addLayer({
          id: 'delhi-point-heatmap-layer',
          type: 'heatmap',
          source: 'delhi-point-heatmap-src',
          paint: {
            'heatmap-weight': ['get', 'weight'],
            'heatmap-intensity': 1.25,
            'heatmap-radius': 46,
            'heatmap-opacity': 0.78,
            'heatmap-color': [
              'interpolate',
              ['linear'],
              ['heatmap-density'],
              0,
              'rgba(13,148,136,0)',
              0.2,
              'rgba(13,148,136,0.65)',
              0.45,
              'rgba(234,179,8,0.78)',
              0.7,
              'rgba(249,115,22,0.86)',
              0.9,
              'rgba(220,38,38,0.92)',
              1,
              'rgba(126,34,206,0.95)',
            ],
          },
        });
      }

      // 4. Level 2 Indicative Dispersion Corridors
      const dispFc: GeoJSON.FeatureCollection = {
        type: 'FeatureCollection',
        features: dispersionCorridors.map((c, idx) => ({
          type: 'Feature',
          properties: {
            idx,
            originId: c.originId,
            originName: c.originName,
          },
          geometry: {
            type: 'Polygon',
            coordinates: c.polygonCoordinates,
          },
        })),
      };
      const existingDisp = map.getSource('delhi-dispersion') as GeoJSONSource | undefined;
      if (existingDisp) {
        existingDisp.setData(dispFc);
      } else {
        map.addSource('delhi-dispersion', { type: 'geojson', data: dispFc });
        map.addLayer({
          id: 'delhi-dispersion-fill',
          type: 'fill',
          source: 'delhi-dispersion',
          paint: {
            'fill-color': '#F97316',
            'fill-opacity': 0.24,
          },
        });
        map.addLayer({
          id: 'delhi-dispersion-line',
          type: 'line',
          source: 'delhi-dispersion',
          paint: {
            'line-color': '#C2410C',
            'line-width': 2,
            'line-dasharray': [3, 2],
          },
        });
        map.on('click', 'delhi-dispersion-fill', (e: MapLayerMouseEvent) => {
          const idx = Number(e.features?.[0]?.properties?.idx ?? -1);
          if (idx >= 0 && dispersionCorridors[idx]) {
            callbacksRef.current.onSelectCorridor?.(dispersionCorridors[idx]);
          }
        });
      }

      // 5. Public Building 3D Footprints when 3D is active (explicitly footprint-derived, not fabricated skyline)
      const bldg3dFc: GeoJSON.FeatureCollection = {
        type: 'FeatureCollection',
        features:
          effective3D && mode === 'operations' && layers.indoorBuildings
            ? buildings.map((b) => ({
                type: 'Feature',
                properties: {
                  id: b.id,
                  color: b.activeAlerts > 0 ? '#DC2626' : '#0F2942',
                  height: 60 + Math.min(240, (b.latestMetrics?.co2 ?? 600) * 0.08 * verticalExaggeration),
                },
                geometry: {
                  type: 'Polygon',
                  coordinates: makeColumnSquare(b.lat, b.lng, 0.0016),
                },
              }))
            : [],
      };
      const existingB3d = map.getSource('delhi-bldg-3d') as GeoJSONSource | undefined;
      if (existingB3d) {
        existingB3d.setData(bldg3dFc);
      } else {
        map.addSource('delhi-bldg-3d', { type: 'geojson', data: bldg3dFc });
        map.addLayer({
          id: 'delhi-bldg-3d-layer',
          type: 'fill-extrusion',
          source: 'delhi-bldg-3d',
          paint: {
            'fill-extrusion-color': ['get', 'color'],
            'fill-extrusion-height': ['get', 'height'],
            'fill-extrusion-base': 0,
            'fill-extrusion-opacity': 0.85,
          },
        });
      }

      if (baseZonesGeo) {
        const zData: GeoJSON.FeatureCollection = layers.mcdZones
          ? baseZonesGeo
          : { type: 'FeatureCollection', features: [] };
        const existingZones = map.getSource('delhi-mcd-zones') as GeoJSONSource | undefined;
        if (existingZones) {
          existingZones.setData(zData);
        } else {
          map.addSource('delhi-mcd-zones', { type: 'geojson', data: zData });
          map.addLayer({
            id: 'delhi-mcd-zones-line',
            type: 'line',
            source: 'delhi-mcd-zones',
            paint: {
              'line-color': '#0F2942',
              'line-width': 1.8,
              'line-dasharray': [4, 2],
              'line-opacity': 0.72,
            },
          });
        }
      }

      if (baseBoundaryGeo) {
        const bData: GeoJSON.FeatureCollection = layers.cityBoundary
          ? baseBoundaryGeo
          : { type: 'FeatureCollection', features: [] };
        const existingBoundary = map.getSource('delhi-boundary') as GeoJSONSource | undefined;
        if (existingBoundary) {
          existingBoundary.setData(bData);
        } else {
          map.addSource('delhi-boundary', { type: 'geojson', data: bData });
          map.addLayer({
            id: 'delhi-boundary-line',
            type: 'line',
            source: 'delhi-boundary',
            paint: {
              'line-color': '#0F172A',
              'line-width': 2.0,
              'line-opacity': 0.85,
            },
          });
        }
      }
    } catch {
      // Wait for next styleRevision if style is mid-swap
    }
  }, [
    styleRevision,
    baseWardsGeo,
    baseZonesGeo,
    baseBoundaryGeo,
    wardsData,
    wardHeatmapMap,
    wardIntelMap,
    selectedWardIds,
    zoneFilter,
    layers,
    metric,
    timeFactor,
    selectedWardId,
    mode,
    singleBoundaryGeoJson,
    effective3D,
    verticalExaggeration,
    heatmapMode,
    heatmapPoints,
    interpolatedCells,
    dispersionCorridors,
    buildings,
    activeBasemap,
  ]);

  // Visible Delhi Key Places HTML markers
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !mapReadyFlag || singleBoundaryGeoJson) return;

    placeMarkersRef.current.forEach((m) => m.remove());
    placeMarkersRef.current = [];

    if (!layers.delhiPlaces) return;

    DELHI_KEY_PLACES.forEach((pl) => {
      const wrap = document.createElement('button');
      wrap.type = 'button';
      wrap.title = `${pl.name} (${pl.kind})`;
      wrap.style.display = 'inline-flex';
      wrap.style.alignItems = 'center';
      wrap.style.gap = '4px';
      wrap.style.padding = '1px 5px';
      wrap.style.borderRadius = '2px';
      wrap.style.background = 'rgba(255,255,255,0.92)';
      wrap.style.border = '1px solid rgba(15,41,66,0.35)';
      wrap.style.color = '#0F172A';
      wrap.style.fontSize = '10px';
      wrap.style.fontWeight = '600';
      wrap.style.cursor = 'pointer';
      wrap.style.boxShadow = '0 1px 2px rgba(15,23,42,0.18)';
      wrap.style.whiteSpace = 'nowrap';

      const dot = document.createElement('span');
      dot.style.width = '5px';
      dot.style.height = '5px';
      dot.style.borderRadius = '9999px';
      dot.style.background = '#0F2942';
      dot.style.flexShrink = '0';

      const txt = document.createElement('span');
      txt.textContent = pl.name;

      wrap.appendChild(dot);
      wrap.appendChild(txt);
      wrap.addEventListener('click', (ev) => {
        ev.stopPropagation();
        map.flyTo({ center: [pl.lng, pl.lat], zoom: 13.5, duration: 600 });
      });

      const marker = new Marker({ element: wrap, anchor: 'bottom' }).setLngLat([pl.lng, pl.lat]).addTo(map);
      placeMarkersRef.current.push(marker);
    });
  }, [mapReadyFlag, layers.delhiPlaces, singleBoundaryGeoJson]);

  // Directional Wind Vector Arrows
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !mapReadyFlag || singleBoundaryGeoJson) return;

    windMarkersRef.current.forEach((m) => m.remove());
    windMarkersRef.current = [];

    if (!windVectorsEnabled || windVectors.length === 0) return;

    windVectors.forEach((v) => {
      const el = document.createElement('div');
      el.title = `Wind: ${v.windSpeedKmh} km/h from ${v.windDirectionDeg}°${v.boundaryLayerHeightM ? ` · BLH ${v.boundaryLayerHeightM}m` : ''}`;
      el.style.display = 'inline-flex';
      el.style.flexDirection = 'column';
      el.style.alignItems = 'center';
      el.style.pointerEvents = 'none';

      const arrow = document.createElement('div');
      arrow.style.transform = `rotate(${(v.windDirectionDeg + 180) % 360}deg)`;
      arrow.style.fontSize = '16px';
      arrow.style.lineHeight = '1';
      arrow.style.fontWeight = '800';
      arrow.style.color = '#0369A1';
      arrow.style.textShadow = '0 0 3px #FFFFFF, 0 0 3px #FFFFFF';
      arrow.textContent = '↑';

      const lbl = document.createElement('div');
      lbl.style.fontFamily = 'ui-monospace, monospace';
      lbl.style.fontSize = '9px';
      lbl.style.fontWeight = '700';
      lbl.style.color = '#0F2942';
      lbl.style.background = 'rgba(255,255,255,0.82)';
      lbl.style.padding = '0 2px';
      lbl.style.borderRadius = '2px';
      lbl.textContent = `${v.windSpeedKmh}`;

      el.appendChild(arrow);
      el.appendChild(lbl);

      const m = new Marker({ element: el }).setLngLat([v.lng, v.lat]).addTo(map);
      windMarkersRef.current.push(m);
    });
  }, [mapReadyFlag, windVectorsEnabled, windVectors, singleBoundaryGeoJson]);

  // Early Warning Map Alert Markers
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !mapReadyFlag || singleBoundaryGeoJson || mode === 'preview') return;

    alertMarkersRef.current.forEach((m) => m.remove());
    alertMarkersRef.current = [];

    if (!layers.alerts || earlyWarningAlerts.length === 0) return;

    earlyWarningAlerts
      .filter((a) => a.lat !== null && a.lng !== null && a.lifecycleStatus !== 'RESOLVED' && a.lifecycleStatus !== 'ARCHIVED')
      .forEach((a) => {
        const el = document.createElement('button');
        el.type = 'button';
        el.title = `[${a.severity}] ${a.category} — ${a.locationLabel}`;
        const bg =
          a.severity === 'CRITICAL'
            ? '#991B1B'
            : a.severity === 'WARNING'
            ? '#DC2626'
            : a.severity === 'ADVISORY'
            ? '#D97706'
            : '#0284C7';
        el.style.width = '20px';
        el.style.height = '20px';
        el.style.borderRadius = '9999px';
        el.style.background = bg;
        el.style.color = '#FFFFFF';
        el.style.border = '2px solid #FFFFFF';
        el.style.boxShadow = '0 2px 6px rgba(15,23,42,0.5)';
        el.style.fontSize = '11px';
        el.style.fontWeight = '800';
        el.style.cursor = 'pointer';
        el.textContent = '!';
        el.addEventListener('click', (ev) => {
          ev.stopPropagation();
          callbacksRef.current.onSelectAlert?.(a);
        });
        const m = new Marker({ element: el }).setLngLat([a.lng!, a.lat!]).addTo(map);
        alertMarkersRef.current.push(m);
      });
  }, [mapReadyFlag, mode, layers.alerts, earlyWarningAlerts, singleBoundaryGeoJson]);

  // Synchronize Live External AQ Grid + Demo Sensor + Building Markers
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !mapReadyFlag || singleBoundaryGeoJson) return;

    markersRef.current.forEach((m) => m.remove());
    markersRef.current = [];

    if (layers.externalLiveAq && externalAqPoints.length > 0) {
      externalAqPoints.forEach((pt) => {
        const el = document.createElement('button');
        el.type = 'button';
        el.title = `${pt.label} · LIVE External CAMS PM2.5: ${pt.pm25 ?? '—'} µg/m³`;
        const val = pt.pm25 ?? 0;
        const bg = val >= 120 ? '#7E22CE' : val >= 90 ? '#DC2626' : val >= 60 ? '#EA580C' : val >= 30 ? '#CA8A04' : '#0D9488';
        el.style.padding = '2px 6px';
        el.style.borderRadius = '3px';
        el.style.background = bg;
        el.style.color = '#FFFFFF';
        el.style.border = '1.5px solid #FFFFFF';
        el.style.boxShadow = '0 1px 4px rgba(15,23,42,0.45)';
        el.style.fontFamily = 'ui-monospace, monospace';
        el.style.fontSize = '10px';
        el.style.fontWeight = '700';
        el.style.cursor = 'pointer';
        el.style.whiteSpace = 'nowrap';
        el.textContent = pt.pm25 !== null ? `PM ${Math.round(pt.pm25)}` : 'EXT';
        el.addEventListener('click', (ev) => {
          ev.stopPropagation();
          callbacksRef.current.onSelectExternalPoint?.(pt);
        });
        const marker = new Marker({ element: el }).setLngLat([pt.lng, pt.lat]).addTo(map);
        markersRef.current.push(marker);
      });
    }

    if (mode === 'preview') return;

    if (layers.outdoorSensors) {
      sensors
        .filter((s) => s.environmentType === 'OUTDOOR')
        .forEach((s) => {
          const el = document.createElement('button');
          el.type = 'button';
          el.title = `${s.nodeId} — ${s.name} (${s.status} · DEMO)`;
          const color =
            s.status === 'ONLINE'
              ? '#0D9488'
              : s.status === 'DELAYED'
              ? '#D97706'
              : s.status === 'OFFLINE'
              ? '#DC2626'
              : '#64748B';
          el.style.width = '14px';
          el.style.height = '14px';
          el.style.borderRadius = '9999px';
          el.style.background = color;
          el.style.border = '2px solid #FFFFFF';
          el.style.boxShadow = '0 1px 4px rgba(15,23,42,0.5)';
          el.style.cursor = 'pointer';
          el.addEventListener('click', (ev) => {
            ev.stopPropagation();
            callbacksRef.current.onSelectSensor?.(s.id);
          });
          const marker = new Marker({ element: el }).setLngLat([s.lng, s.lat]).addTo(map);
          markersRef.current.push(marker);
        });
    }

    if (layers.indoorBuildings) {
      buildings
        .filter((b) => {
          if (b.facilityType === 'SCHOOL' && !layers.schools) return false;
          if (b.facilityType === 'HOSPITAL' && !layers.hospitals) return false;
          if ((b.facilityType === 'GOVERNMENT_BUILDING' || b.facilityType === 'MUNICIPAL_OFFICE') && !layers.governmentBuildings)
            return false;
          if (['LIBRARY', 'COMMUNITY_FACILITY', 'OTHER_PUBLIC_BUILDING'].includes(b.facilityType) && !layers.publicFacilities)
            return false;
          return true;
        })
        .forEach((b) => {
          const el = document.createElement('button');
          el.type = 'button';
          el.title = `${b.name} (${b.facilityType} · DEMO)`;
          const hasAlert = layers.alerts && b.activeAlerts > 0;
          el.style.width = '16px';
          el.style.height = '16px';
          el.style.borderRadius = '2px';
          el.style.background = hasAlert ? '#B91C1C' : '#0F2942';
          el.style.border = '2px solid #FFFFFF';
          el.style.boxShadow = '0 1px 4px rgba(15,23,42,0.5)';
          el.style.cursor = 'pointer';
          el.style.display = 'flex';
          el.style.alignItems = 'center';
          el.style.justifyContent = 'center';
          el.style.color = '#FFFFFF';
          el.style.fontSize = '9px';
          el.style.fontWeight = '700';
          el.textContent = b.facilityType === 'SCHOOL' ? 'S' : b.facilityType === 'HOSPITAL' ? 'H' : 'B';
          el.addEventListener('click', (ev) => {
            ev.stopPropagation();
            callbacksRef.current.onSelectBuilding?.(b.id);
          });
          const marker = new Marker({ element: el }).setLngLat([b.lng, b.lat]).addTo(map);
          markersRef.current.push(marker);
        });
    }
  }, [mapReadyFlag, mode, sensors, buildings, externalAqPoints, layers, singleBoundaryGeoJson]);

  return (
    <div className={`relative w-full ${heightClass} bg-slate-100 rounded-sm overflow-hidden`}>
      <div ref={containerRef} className="w-full h-full" />

      <WindParticleCanvas
        map={mapRef.current}
        enabled={windParticlesEnabled && mapReadyFlag}
        vectors={windVectors}
        density={windDensity}
        speedMultiplier={windSpeedMult}
        opacity={windOpacity}
      />

      {/* Google-Maps-style Street / Satellite / OSM + 2D/3D Switcher */}
      {!singleBoundaryGeoJson && (
        <div className="absolute bottom-8 right-2.5 z-20 flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => {
              const next = !effective3D;
              if (onToggle3D) onToggle3D(next);
              else setLocal3D(next);
            }}
            className={`px-2.5 py-1 rounded-sm border shadow-md font-mono text-[10px] font-bold transition-colors ${
              effective3D
                ? 'bg-teal-700 text-white border-teal-800'
                : 'bg-white/95 text-slate-800 border-slate-300 hover:bg-slate-100'
            }`}
            title="Toggle 2D / 3D Tilted Atmospheric View"
          >
            {effective3D ? '3D VIEW' : '2D VIEW'}
          </button>

          <div className="inline-flex bg-white/95 backdrop-blur border border-slate-300 rounded-sm shadow-md overflow-hidden text-[10px] font-semibold">
            {(
              [
                { k: 'streets', label: 'Map' },
                { k: 'hybrid', label: 'Satellite' },
                { k: 'osm', label: 'OSM' },
                { k: 'voyager', label: 'Light' },
              ] as const
            ).map((item) => (
              <button
                key={item.k}
                type="button"
                onClick={() => setActiveBasemap(item.k)}
                className={`px-2 py-1 border-r last:border-r-0 border-slate-200 transition-colors ${
                  activeBasemap === item.k ? 'bg-[#0F2942] text-white' : 'text-slate-700 hover:bg-slate-100'
                }`}
              >
                {item.label}
              </button>
            ))}
          </div>
        </div>
      )}

      {mapError && (
        <div className="absolute inset-x-4 top-4 z-30 bg-red-50 border border-red-300 text-red-900 px-3 py-2 rounded-sm text-xs">
          Map rendering issue: {mapError}
        </div>
      )}

      {popupHover && !singleBoundaryGeoJson && (
        <div
          className="pointer-events-none absolute z-20 bg-slate-950/95 text-slate-50 border border-slate-700 rounded-sm px-2.5 py-1.5 text-[11px] shadow-lg max-w-[260px]"
          style={{
            left: Math.min(popupHover.x + 14, 480),
            top: Math.max(popupHover.y - 44, 10),
          }}
        >
          <div className="flex items-center justify-between gap-2">
            <span className="font-mono text-[10px] text-teal-300 font-semibold">{popupHover.info.wardNumber}</span>
            <span className="font-mono text-[9px] uppercase px-1 py-0.5 bg-slate-800 border border-slate-700 rounded-sm text-slate-200">
              {popupHover.info.jurisdiction === 'DELHI_CANTONMENT' ? 'Delhi Cantt' : popupHover.info.jurisdiction}
            </span>
          </div>
          <div className="font-semibold text-white leading-snug mt-0.5">{popupHover.info.name}</div>
          <div className="text-[10px] text-slate-300">{popupHover.info.zoneLabel}</div>
          {mode === 'preview' ? (
            <div className="text-[10px] text-slate-400 mt-1 border-t border-slate-800 pt-1">
              Verified ward polygon · Click to inspect
            </div>
          ) : (
            <div className="text-[10px] text-slate-200 mt-1 border-t border-slate-800 pt-1 space-y-0.5">
              {popupHover.info.outdoorSensorCount === 0 && !wardIntelMap?.[popupHover.info.id]?.value ? (
                <div className="text-slate-400">No monitored sensors in this ward (Coverage Gap)</div>
              ) : (
                <>
                  <div className="font-mono">
                    PM2.5: {popupHover.info.currentPm25 ?? '—'} · PM10: {popupHover.info.currentPm10 ?? '—'} · AQI: {popupHover.info.aqi ?? '—'}
                  </div>
                  <div className="text-slate-300 flex items-center justify-between gap-2">
                    <span>{popupHover.info.outdoorSensorCount} sensor(s) · {popupHover.info.completenessPct ?? 0}% cov</span>
                    {popupHover.info.coverageState && (
                      <span className="text-amber-300 font-mono">{popupHover.info.coverageState}</span>
                    )}
                  </div>
                </>
              )}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
