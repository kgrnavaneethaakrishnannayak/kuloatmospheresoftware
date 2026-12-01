import React, { useEffect, useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useSearchParams } from 'react-router-dom';
import { Flame, Layers, MapPin, Navigation, Radio, Search, ShieldAlert, SlidersHorizontal, Wind, X } from 'lucide-react';
import type { HeatmapPollutant } from '@kulo/shared';
import { useAppStore } from '../store/useAppStore';
import { apiFetch } from '../lib/api';
import {
  DEFAULT_DELHI_LAYERS,
  DELHI_KEY_PLACES,
  DelhiMapCanvas,
  type BasemapKey,
  type DelhiMapLayerState,
  type EarlyWarningMapMarker,
  type ExternalAqMarker,
  type HeatmapRenderMode,
} from '../components/DelhiMapCanvas';
import { DataStatusBadge, ErrorState, LoadingState, formatRelativeTime } from '../components/StatusBadges';

export function LiveMapPage() {
  const { activeCityId, activeUserId, openDrawer } = useAppStore();
  const [searchParams] = useSearchParams();
  const viewParam = searchParams.get('view');

  const [basemap, setBasemap] = useState<BasemapKey>('streets');
  const [pollutant, setPollutant] = useState<HeatmapPollutant>('PM2_5');
  const [heatmapMode, setHeatmapMode] = useState<HeatmapRenderMode>(viewParam === '3d' ? 'SURFACE_3D' : 'NONE');
  const [is3D, setIs3D] = useState(viewParam === '3d');

  useEffect(() => {
    if (viewParam === '3d') {
      setIs3D(true);
      setHeatmapMode('SURFACE_3D');
    } else if (viewParam === null) {
      setIs3D(false);
    }
  }, [viewParam]);
  const [verticalExaggeration, setVerticalExaggeration] = useState(1.6);
  const [windParticlesOn, setWindParticlesOn] = useState(true);
  const [windVectorsOn, setWindVectorsOn] = useState(false);
  const [dispersionOn, setDispersionOn] = useState(false);
  const [layers, setLayers] = useState<DelhiMapLayerState>(DEFAULT_DELHI_LAYERS);
  const [searchText, setSearchText] = useState('');
  const [jurisdictionFilter, setJurisdictionFilter] = useState<'ALL' | 'MCD' | 'NDMC' | 'DELHI_CANTONMENT'>('ALL');
  const [facilityFilter, setFacilityFilter] = useState<string>('ALL');
  const [sensorStatusFilter, setSensorStatusFilter] = useState<string>('ALL');
  const [dataSourceFilter, setDataSourceFilter] = useState<string>('ALL');
  const [alertsOnly, setAlertsOnly] = useState(false);
  const [hoursBack, setHoursBack] = useState<number>(0);
  const [selectedWardId, setSelectedWardId] = useState<string | null>(null);
  const [selectedExternalPt, setSelectedExternalPt] = useState<ExternalAqMarker | null>(null);
  const [selectedAlert, setSelectedAlert] = useState<EarlyWarningMapMarker | null>(null);
  const [focusTarget, setFocusTarget] = useState<{ lat: number; lng: number; zoom?: number; seq: number } | null>(null);
  const [layerPanelOpen, setLayerPanelOpen] = useState(true);

  const targetTimestamp = useMemo(() => {
    if (hoursBack === 0) return '';
    return new Date(Date.now() - hoursBack * 3600000).toISOString();
  }, [hoursBack]);

  const overviewQuery = useQuery({
    queryKey: ['city-overview-map', activeCityId, activeUserId],
    queryFn: () => apiFetch<any>(`/cities/${activeCityId}/overview?hours=24`),
  });
  const liveExternalAqQuery = useQuery({
    queryKey: ['live-external-aq', activeCityId],
    queryFn: () => apiFetch<{ status: string; observedAt: string; source: string; attribution: string; note: string; points: ExternalAqMarker[] }>(`/cities/${activeCityId}/live-external-aq`),
    refetchInterval: 300_000,
  });
  const windQuery = useQuery({
    queryKey: ['live-map-wind', activeCityId],
    queryFn: () => apiFetch<any>(`/atmospheric/wind?cityId=${activeCityId}`),
    refetchInterval: 300_000,
  });
  const heatmapQuery = useQuery({
    queryKey: ['live-map-heatmap', activeCityId, pollutant, heatmapMode, hoursBack],
    queryFn: () =>
      apiFetch<any>(
        `/atmospheric/heatmap?cityId=${activeCityId}&pollutant=${pollutant}&mode=${
          heatmapMode === 'NONE' ? 'WARD' : heatmapMode
        }&sourceMode=COMBINED${targetTimestamp ? `&timestamp=${encodeURIComponent(targetTimestamp)}` : ''}`
      ),
  });
  const dispersionQuery = useQuery({
    queryKey: ['live-map-dispersion', activeCityId, pollutant],
    queryFn: () => apiFetch<any>(`/atmospheric/dispersion?cityId=${activeCityId}&level=INDICATIVE&pollutant=${pollutant}`),
    enabled: dispersionOn,
  });
  const alertsQuery = useQuery({
    queryKey: ['live-map-alerts', activeCityId],
    queryFn: () => apiFetch<any>(`/atmospheric/early-warnings?cityId=${activeCityId}`),
  });
  const wardsQuery = useQuery({
    queryKey: ['wards-map-meta', activeCityId],
    queryFn: () => apiFetch<any>(`/wards?cityId=${activeCityId}&includeGeometry=false`),
  });
  const sensorsQuery = useQuery({
    queryKey: ['sensors-map', activeCityId],
    queryFn: () => apiFetch<any>(`/sensors?cityId=${activeCityId}`),
  });
  const buildingsQuery = useQuery({
    queryKey: ['buildings-map', activeCityId, activeUserId],
    queryFn: () => apiFetch<any>(`/buildings?cityId=${activeCityId}`),
  });

  const wards = wardsQuery.data?.wards ?? [];
  const allSensors = sensorsQuery.data?.sensors ?? [];
  const allBuildings = buildingsQuery.data?.buildings ?? [];
  const externalAqPoints = liveExternalAqQuery.data?.points ?? [];
  const windVectors = windQuery.data?.current?.vectors ?? [];
  const earlyWarningAlerts: EarlyWarningMapMarker[] = alertsQuery.data?.alerts ?? [];

  const wardHeatmapMap = useMemo(() => {
    const out: Record<string, { mean: number | null; color: string; sensorCount: number; classification: string }> = {};
    for (const w of heatmapQuery.data?.wardAggregates ?? []) {
      out[w.wardId] = { mean: w.mean, color: w.color, sensorCount: w.sensorCount, classification: w.classification };
    }
    return out;
  }, [heatmapQuery.data]);

  const filteredWards = useMemo(() => {
    return wards.filter((w: any) => {
      if (jurisdictionFilter !== 'ALL' && w.jurisdiction !== jurisdictionFilter) return false;
      if (alertsOnly && w.activeAlertsCount === 0) return false;
      return true;
    });
  }, [wards, jurisdictionFilter, alertsOnly]);

  const filteredSensors = useMemo(() => {
    return allSensors.filter((s: any) => {
      if (jurisdictionFilter !== 'ALL' && s.jurisdiction !== jurisdictionFilter) return false;
      if (sensorStatusFilter !== 'ALL' && s.status !== sensorStatusFilter) return false;
      if (dataSourceFilter !== 'ALL' && s.dataStatus !== dataSourceFilter) return false;
      return true;
    });
  }, [allSensors, jurisdictionFilter, sensorStatusFilter, dataSourceFilter]);

  const filteredBuildings = useMemo(() => {
    return allBuildings.filter((b: any) => {
      if (jurisdictionFilter !== 'ALL' && b.jurisdiction !== jurisdictionFilter) return false;
      if (facilityFilter !== 'ALL' && b.facilityType !== facilityFilter) return false;
      if (dataSourceFilter !== 'ALL' && b.dataStatus !== dataSourceFilter) return false;
      if (alertsOnly && b.activeAlerts === 0) return false;
      return true;
    });
  }, [allBuildings, jurisdictionFilter, facilityFilter, dataSourceFilter, alertsOnly]);

  const searchResults = useMemo(() => {
    const q = searchText.trim().toLowerCase();
    if (q.length < 2) return [];
    const placeMatches = DELHI_KEY_PLACES.filter(
      (pl) => pl.name.toLowerCase().includes(q) || pl.kind.toLowerCase().includes(q)
    )
      .slice(0, 5)
      .map((pl) => ({
        type: 'PLACE' as const,
        id: pl.name,
        title: pl.name,
        subtitle: `Delhi Locality / Landmark · ${pl.kind}`,
        lat: pl.lat,
        lng: pl.lng,
        zoom: 13.8,
      }));
    const wardMatches = wards
      .filter(
        (w: any) =>
          w.wardName.toLowerCase().includes(q) ||
          w.wardNumber.toLowerCase().includes(q) ||
          w.zoneLabel.toLowerCase().includes(q)
      )
      .slice(0, 6)
      .map((w: any) => ({
        type: 'WARD' as const,
        id: w.wardId,
        title: `${w.wardNumber} — ${w.wardName}`,
        subtitle: `${w.jurisdiction} · ${w.zoneLabel}`,
        lat: w.centroidLat,
        lng: w.centroidLng,
        zoom: 13.6,
      }));
    const sensorMatches = allSensors
      .filter((s: any) => s.nodeId.toLowerCase().includes(q) || s.name.toLowerCase().includes(q))
      .slice(0, 4)
      .map((s: any) => ({
        type: 'SENSOR' as const,
        id: s.id,
        title: `${s.nodeId} — ${s.name}`,
        subtitle: `${s.environmentType} · ${s.status}`,
        lat: s.lat,
        lng: s.lng,
        zoom: 14.5,
      }));
    const buildingMatches = allBuildings
      .filter((b: any) => b.name.toLowerCase().includes(q) || b.facilityType.toLowerCase().includes(q))
      .slice(0, 4)
      .map((b: any) => ({
        type: 'BUILDING' as const,
        id: b.id,
        title: b.name,
        subtitle: `${b.facilityType} · ${b.wardName}`,
        lat: b.lat,
        lng: b.lng,
        zoom: 14.5,
      }));
    return [...placeMatches, ...wardMatches, ...buildingMatches, ...sensorMatches].slice(0, 12);
  }, [searchText, wards, allSensors, allBuildings]);

  const effectiveLayers = useMemo<DelhiMapLayerState>(() => ({
    ...layers,
    mcdWards: layers.mcdWards && (jurisdictionFilter === 'ALL' || jurisdictionFilter === 'MCD'),
    ndmc: layers.ndmc && (jurisdictionFilter === 'ALL' || jurisdictionFilter === 'NDMC'),
    cantonment: layers.cantonment && (jurisdictionFilter === 'ALL' || jurisdictionFilter === 'DELHI_CANTONMENT'),
    externalLiveAq: layers.externalLiveAq && (dataSourceFilter === 'ALL' || dataSourceFilter === 'EXTERNAL'),
  }), [layers, jurisdictionFilter, dataSourceFilter]);

  if (overviewQuery.isLoading || wardsQuery.isLoading) {
    return <LoadingState label="Initializing Delhi 2D/3D atmospheric GIS workspace..." />;
  }
  if (overviewQuery.isError) return <ErrorState message={(overviewQuery.error as Error).message} />;

  const ov = overviewQuery.data;
  const hmScale = heatmapQuery.data?.scale;

  const zoomToFeature = (lat: number, lng: number, zoom = 13.5) => {
    setFocusTarget({ lat, lng, zoom, seq: Date.now() });
  };

  return (
    <div className="space-y-3">
      {/* Top Map Workspace Header & Search */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="text-base font-bold text-slate-900">Delhi 2D / 3D Live Atmospheric GIS</h1>
            {liveExternalAqQuery.data?.status === 'EXTERNAL' && <DataStatusBadge status="EXTERNAL" compact />}
            <DataStatusBadge status={ov.dataStatus} compact />
            <span className="font-mono text-[10px] px-2 py-0.5 border border-slate-200 bg-white rounded-sm text-slate-700">
              250 MCD · 9 NDMC · 8 Delhi Cantt
            </span>
          </div>
          <p className="text-xs text-slate-500 mt-0.5">
            2D/3D pollution heatmaps, animated 4×4 live wind flow, indicative downwind corridors, early-warning markers, and verified Delhi boundaries.
          </p>
        </div>

        {/* Unified Spatial Search */}
        <div className="relative w-full sm:w-80">
          <div className="flex items-center border border-kulo-border bg-white rounded-sm px-2.5 py-1.5 gap-2">
            <Search className="w-3.5 h-3.5 text-slate-400 shrink-0" />
            <input
              type="text"
              value={searchText}
              onChange={(e) => setSearchText(e.target.value)}
              placeholder="Search place, ward, school, hospital, sensor..."
              className="w-full text-xs outline-none text-slate-900"
            />
            {searchText && (
              <button onClick={() => setSearchText('')} className="text-slate-400 hover:text-slate-700">
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>

          {searchResults.length > 0 && (
            <div className="absolute right-0 left-0 mt-1 bg-white border border-kulo-border rounded-sm shadow-xl z-50 max-h-72 overflow-y-auto divide-y divide-slate-100">
              {searchResults.map((r) => (
                <button
                  key={`${r.type}-${r.id}`}
                  onClick={() => {
                    zoomToFeature(r.lat, r.lng, r.zoom);
                    if (r.type === 'WARD') {
                      setSelectedWardId(r.id);
                      openDrawer({ type: 'ward', id: r.id });
                    } else if (r.type === 'SENSOR') {
                      openDrawer({ type: 'sensor', id: r.id });
                    } else if (r.type === 'BUILDING') {
                      openDrawer({ type: 'building', id: r.id });
                    }
                    setSearchText('');
                  }}
                  className="w-full px-3 py-2 text-left hover:bg-slate-50 flex items-center justify-between gap-2 text-xs"
                >
                  <div className="min-w-0">
                    <div className="font-semibold text-slate-900 truncate">{r.title}</div>
                    <div className="text-[10px] text-slate-500 truncate">{r.subtitle}</div>
                  </div>
                  <span className="font-mono text-[9px] px-1.5 py-0.5 bg-slate-100 border border-slate-200 rounded-sm shrink-0">
                    {r.type}
                  </span>
                </button>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Quick Delhi Place Jump Chips */}
      <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
        <span className="inline-flex items-center gap-1 text-slate-600 font-semibold mr-1">
          <MapPin className="w-3.5 h-3.5 text-teal-700" />
          Places:
        </span>
        {DELHI_KEY_PLACES.slice(0, 12).map((pl) => (
          <button
            key={pl.name}
            onClick={() => zoomToFeature(pl.lat, pl.lng, 13.5)}
            className="px-2 py-0.5 bg-white border border-kulo-border rounded-sm hover:border-kulo-navy hover:bg-slate-50 text-slate-700"
          >
            {pl.name}
          </button>
        ))}
      </div>

      {/* Atmospheric, Filter & Time Control Bar */}
      <div className="kulo-panel p-2.5 flex flex-wrap items-center justify-between gap-2 text-xs">
        <div className="flex flex-wrap items-center gap-2">
          <span className="inline-flex items-center gap-1 font-semibold text-slate-700">
            <SlidersHorizontal className="w-3.5 h-3.5" />
            Controls:
          </span>

          <select
            aria-label="Pollutant selector"
            value={pollutant}
            onChange={(e) => setPollutant(e.target.value as HeatmapPollutant)}
            className="border border-kulo-border rounded-sm px-2 py-1 bg-white text-xs font-semibold"
          >
            <option value="PM2_5">Pollutant: PM2.5</option>
            <option value="PM10">Pollutant: PM10</option>
            <option value="NO2">Pollutant: NO2</option>
            <option value="SO2">Pollutant: SO2</option>
            <option value="CO">Pollutant: CO</option>
            <option value="O3">Pollutant: O3</option>
            <option value="NH3">Pollutant: NH3</option>
            <option value="AQI">Indian NAQI</option>
          </select>

          <select
            aria-label="Heatmap mode"
            value={heatmapMode}
            onChange={(e) => {
              const m = e.target.value as HeatmapRenderMode;
              setHeatmapMode(m);
              if (m === 'SURFACE_3D') setIs3D(true);
            }}
            className="border border-kulo-border rounded-sm px-2 py-1 bg-white text-xs"
          >
            <option value="NONE">Heatmap: Ward Choropleth</option>
            <option value="POINT">Heatmap: Point Intensity</option>
            <option value="INTERPOLATED">Heatmap: IDW Interpolated</option>
            <option value="WARD">Heatmap: Ward Aggregation</option>
            <option value="SURFACE_3D">Heatmap: 3D Surface &amp; Columns</option>
          </select>

          <select
            aria-label="Jurisdiction filter"
            value={jurisdictionFilter}
            onChange={(e) => setJurisdictionFilter(e.target.value as any)}
            className="border border-kulo-border rounded-sm px-2 py-1 bg-white text-xs"
          >
            <option value="ALL">All Jurisdictions (267)</option>
            <option value="MCD">MCD 2022 Wards (250)</option>
            <option value="NDMC">NDMC (9)</option>
            <option value="DELHI_CANTONMENT">Delhi Cantonment (8)</option>
          </select>

          <select
            aria-label="Facility type filter"
            value={facilityFilter}
            onChange={(e) => setFacilityFilter(e.target.value)}
            className="border border-kulo-border rounded-sm px-2 py-1 bg-white text-xs"
          >
            <option value="ALL">All Facilities</option>
            <option value="SCHOOL">Schools</option>
            <option value="HOSPITAL">Hospitals</option>
            <option value="MUNICIPAL_OFFICE">Municipal Offices</option>
            <option value="GOVERNMENT_BUILDING">Gov Buildings</option>
            <option value="LIBRARY">Libraries</option>
            <option value="COMMUNITY_FACILITY">Community Centres</option>
          </select>

          <select
            aria-label="Sensor status filter"
            value={sensorStatusFilter}
            onChange={(e) => setSensorStatusFilter(e.target.value)}
            className="border border-kulo-border rounded-sm px-2 py-1 bg-white text-xs"
          >
            <option value="ALL">All Sensors</option>
            <option value="ONLINE">ONLINE</option>
            <option value="DELAYED">DELAYED</option>
            <option value="OFFLINE">OFFLINE</option>
            <option value="MAINTENANCE">MAINTENANCE</option>
          </select>

          <label className="inline-flex items-center gap-1 px-2 py-1 border border-kulo-border rounded-sm bg-slate-50 cursor-pointer">
            <input type="checkbox" checked={alertsOnly} onChange={(e) => setAlertsOnly(e.target.checked)} />
            <span>Alerts Only</span>
          </label>
        </div>

        {/* Real Historical Time Window + 3D Exaggeration + Basemap */}
        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center border border-kulo-border rounded-sm overflow-hidden">
            {[
              { h: 0, label: 'Now' },
              { h: 1, label: '1h' },
              { h: 6, label: '6h' },
              { h: 12, label: '12h' },
              { h: 24, label: '24h' },
              { h: 168, label: '7d' },
            ].map((tw) => (
              <button
                key={tw.h}
                onClick={() => setHoursBack(tw.h)}
                className={`px-2 py-1 font-mono text-[10px] ${
                  hoursBack === tw.h ? 'bg-kulo-navy text-white font-semibold' : 'bg-white text-slate-600 hover:bg-slate-50'
                }`}
              >
                {tw.label}
              </button>
            ))}
          </div>

          {is3D && (
            <label className="inline-flex items-center gap-1 text-[11px] bg-slate-50 px-2 py-1 border border-kulo-border rounded-sm">
              <span>3D Scale {verticalExaggeration.toFixed(1)}×</span>
              <input
                type="range"
                min="0.5"
                max="4"
                step="0.2"
                value={verticalExaggeration}
                onChange={(e) => setVerticalExaggeration(Number(e.target.value))}
                className="w-16"
              />
            </label>
          )}

          <select
            aria-label="Basemap style"
            value={basemap}
            onChange={(e) => setBasemap(e.target.value as BasemapKey)}
            className="border border-kulo-border rounded-sm px-2 py-1 bg-white text-xs"
          >
            <option value="streets">Basemap: Street Map</option>
            <option value="hybrid">Basemap: Satellite Hybrid</option>
            <option value="osm">Basemap: OpenStreetMap</option>
            <option value="voyager">Basemap: Light GIS</option>
          </select>

          <button
            onClick={() => zoomToFeature(28.6139, 77.209, 10.6)}
            className="px-2.5 py-1 border border-kulo-border rounded-sm bg-white hover:bg-slate-50 text-xs font-medium"
          >
            Reset Delhi Zoom
          </button>
        </div>
      </div>

      {/* Main GIS Map + Layer Controls + Ward Index */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-4">
        <div className="xl:col-span-9 kulo-panel overflow-hidden">
          {/* Atmospheric Quick-Toggles + Live Weather / External AQ Header */}
          <div className="kulo-panel-header flex-wrap">
            <div className="flex flex-wrap items-center gap-1.5 text-xs">
              <button
                onClick={() => setLayerPanelOpen((v) => !v)}
                className="inline-flex items-center gap-1 px-2 py-1 border border-kulo-border bg-white rounded-sm font-semibold text-slate-700 hover:bg-slate-50"
              >
                <Layers className="w-3.5 h-3.5 text-teal-700" />
                <span>{layerPanelOpen ? 'Hide Layers' : 'Show Layers'}</span>
              </button>

              <button
                onClick={() => setWindParticlesOn((v) => !v)}
                className={`inline-flex items-center gap-1 px-2 py-1 border rounded-sm font-semibold ${
                  windParticlesOn ? 'bg-cyan-700 text-white border-cyan-800' : 'bg-white text-slate-700 border-kulo-border'
                }`}
              >
                <Wind className="w-3.5 h-3.5" />
                <span>Wind Particles</span>
              </button>

              <button
                onClick={() => setWindVectorsOn((v) => !v)}
                className={`inline-flex items-center gap-1 px-2 py-1 border rounded-sm font-semibold ${
                  windVectorsOn ? 'bg-kulo-navy text-white border-kulo-navy' : 'bg-white text-slate-700 border-kulo-border'
                }`}
              >
                <span>Wind Vectors</span>
              </button>

              <button
                onClick={() => setDispersionOn((v) => !v)}
                className={`inline-flex items-center gap-1 px-2 py-1 border rounded-sm font-semibold ${
                  dispersionOn ? 'bg-orange-700 text-white border-orange-800' : 'bg-white text-slate-700 border-kulo-border'
                }`}
              >
                <Navigation className="w-3.5 h-3.5" />
                <span>Downwind Corridors</span>
              </button>

              <button
                onClick={() => setIs3D((v) => !v)}
                className={`inline-flex items-center gap-1 px-2 py-1 border rounded-sm font-mono font-bold ${
                  is3D ? 'bg-teal-700 text-white border-teal-800' : 'bg-white text-slate-700 border-kulo-border'
                }`}
              >
                <Flame className="w-3.5 h-3.5" />
                <span>{is3D ? '3D ON' : '2D'}</span>
              </button>
            </div>

            <div className="flex flex-wrap items-center gap-2 text-[11px]">
              {layers.weatherOverlay && ov.weather && (
                <span className="inline-flex items-center gap-1.5 px-2 py-0.5 bg-white border border-kulo-border rounded-sm text-slate-700">
                  <Wind className="w-3 h-3 text-cyan-700" />
                  <span>
                    {ov.weather.status === 'LIVE'
                      ? `${ov.weather.temperatureC}°C · Wind ${ov.weather.windSpeedKmh} km/h · RH ${ov.weather.relativeHumidityPct}%`
                      : 'Weather UNAVAILABLE'}
                  </span>
                  <DataStatusBadge status={ov.weather.status} compact />
                </span>
              )}
              {liveExternalAqQuery.data?.status === 'EXTERNAL' && (
                <span className="inline-flex items-center gap-1.5 px-2 py-0.5 bg-sky-50 border border-sky-200 rounded-sm text-sky-900">
                  <Radio className="w-3 h-3 text-sky-700" />
                  <span>CAMS AQ ({externalAqPoints.length})</span>
                  <DataStatusBadge status="EXTERNAL" compact />
                </span>
              )}
            </div>
          </div>

          <div className="relative">
            <DelhiMapCanvas
              mode="operations"
              centerLat={ov.city.centerLat}
              centerLng={ov.city.centerLng}
              zoom={10.6}
              heightClass="h-[calc(100vh-14.5rem)] min-h-[580px]"
              selectedWardId={selectedWardId}
              focusTarget={focusTarget}
              wardsData={filteredWards}
              sensors={filteredSensors}
              buildings={filteredBuildings}
              externalAqPoints={externalAqPoints}
              layers={effectiveLayers}
              metric={pollutant === 'PM10' || pollutant === 'NO2' ? pollutant : 'PM2_5'}
              basemap={basemap}
              is3D={is3D}
              verticalExaggeration={verticalExaggeration}
              heatmapMode={heatmapMode}
              heatmapPoints={heatmapQuery.data?.points ?? []}
              interpolatedCells={heatmapQuery.data?.interpolatedCells ?? []}
              wardHeatmapMap={wardHeatmapMap}
              windVectors={windVectors}
              windParticlesEnabled={windParticlesOn}
              windVectorsEnabled={windVectorsOn}
              dispersionCorridors={dispersionOn ? (dispersionQuery.data?.corridors ?? []) : []}
              earlyWarningAlerts={earlyWarningAlerts}
              onToggle3D={setIs3D}
              onSelectWard={(id) => {
                setSelectedWardId(id);
                openDrawer({ type: 'ward', id });
              }}
              onSelectSensor={(id) => openDrawer({ type: 'sensor', id })}
              onSelectBuilding={(id) => openDrawer({ type: 'building', id })}
              onSelectExternalPoint={(pt) => {
                setSelectedAlert(null);
                setSelectedExternalPt(pt);
              }}
              onSelectAlert={(a) => {
                setSelectedExternalPt(null);
                setSelectedAlert(a);
              }}
            />

            {/* Floating 4-Group GIS Layer Panel */}
            {layerPanelOpen && (
              <div className="absolute top-3 left-3 z-20 w-60 bg-white/95 backdrop-blur border border-[#D8E0E8] rounded-sm shadow-lg p-3 text-xs space-y-2.5 max-h-[540px] overflow-y-auto">
                <div className="font-bold text-[#0B2239] border-b border-slate-200 pb-1.5 flex items-center justify-between">
                  <span>GIS Layer Groups</span>
                  <span className="font-mono text-[10px] text-slate-500">267 Units</span>
                </div>

                {/* Group 1: AIR QUALITY */}
                <div className="space-y-1">
                  <div className="text-[10px] font-bold uppercase tracking-wider text-teal-800">Air Quality</div>
                  <select
                    aria-label="Layer panel pollutant"
                    value={pollutant}
                    onChange={(e) => setPollutant(e.target.value as HeatmapPollutant)}
                    className="w-full border border-slate-300 rounded-sm px-2 py-1 text-[11px] font-mono bg-white"
                  >
                    <option value="PM2_5">PM2.5 (µg/m³)</option>
                    <option value="PM10">PM10 (µg/m³)</option>
                    <option value="NO2">NO2 (µg/m³)</option>
                    <option value="SO2">SO2 (µg/m³)</option>
                    <option value="CO">CO (mg/m³)</option>
                    <option value="O3">O3 (µg/m³)</option>
                    <option value="AQI">Indian NAQI</option>
                  </select>
                  <label className="flex items-center gap-2 cursor-pointer text-[11px]">
                    <input
                      type="checkbox"
                      checked={layers.pollutionChoropleth}
                      onChange={(e) => setLayers((p) => ({ ...p, pollutionChoropleth: e.target.checked }))}
                    />
                    <span>Ward Pollution Choropleth</span>
                  </label>
                </div>

                {/* Group 2: ATMOSPHERE */}
                <div className="space-y-1 border-t border-slate-200 pt-2">
                  <div className="text-[10px] font-bold uppercase tracking-wider text-sky-800">Atmosphere</div>
                  <label className="flex items-center gap-2 cursor-pointer text-[11px]">
                    <input type="checkbox" checked={windParticlesOn} onChange={(e) => setWindParticlesOn(e.target.checked)} />
                    <span>Wind Flow Particles</span>
                  </label>
                  <label className="flex items-center gap-2 cursor-pointer text-[11px]">
                    <input type="checkbox" checked={windVectorsOn} onChange={(e) => setWindVectorsOn(e.target.checked)} />
                    <span>Wind Vector Arrows</span>
                  </label>
                  <label className="flex items-center gap-2 cursor-pointer text-[11px]">
                    <input type="checkbox" checked={dispersionOn} onChange={(e) => setDispersionOn(e.target.checked)} />
                    <span>Downwind Corridors (L2)</span>
                  </label>
                  <label className="flex items-center gap-2 cursor-pointer text-[11px]">
                    <input
                      type="checkbox"
                      checked={layers.weatherOverlay}
                      onChange={(e) => setLayers((p) => ({ ...p, weatherOverlay: e.target.checked }))}
                    />
                    <span>Met Telemetry (Temp/RH/BLH)</span>
                  </label>
                </div>

                {/* Group 3: GEOGRAPHY */}
                <div className="space-y-1 border-t border-slate-200 pt-2">
                  <div className="text-[10px] font-bold uppercase tracking-wider text-slate-600">Geography</div>
                  {[
                    { k: 'mcdWards', label: 'MCD 250 Wards (2022)' },
                    { k: 'mcdZones', label: 'MCD 12 Admin Zones' },
                    { k: 'ndmc', label: 'NDMC (9 Wards)' },
                    { k: 'cantonment', label: 'Delhi Cantonment (8)' },
                    { k: 'cityBoundary', label: 'NCT Delhi Outer Boundary' },
                    { k: 'delhiPlaces', label: 'Visible Key Places (24)' },
                    { k: 'indoorBuildings', label: 'Public Facilities' },
                  ].map((item) => (
                    <label key={item.k} className="flex items-center gap-2 cursor-pointer text-[11px]">
                      <input
                        type="checkbox"
                        checked={layers[item.k as keyof DelhiMapLayerState]}
                        onChange={(e) => setLayers((p) => ({ ...p, [item.k]: e.target.checked }))}
                      />
                      <span>{item.label}</span>
                    </label>
                  ))}
                </div>

                {/* Group 4: OPERATIONS */}
                <div className="space-y-1 border-t border-slate-200 pt-2">
                  <div className="text-[10px] font-bold uppercase tracking-wider text-orange-800">Operations</div>
                  {[
                    { k: 'outdoorSensors', label: 'Outdoor Sensors (DEMO)' },
                    { k: 'externalLiveAq', label: 'Live CAMS AQ Grid (EXT)' },
                    { k: 'alerts', label: 'Warning Locations' },
                    { k: 'monitoringCoverage', label: 'Monitoring Coverage Gaps' },
                  ].map((item) => (
                    <label key={item.k} className="flex items-center gap-2 cursor-pointer text-[11px]">
                      <input
                        type="checkbox"
                        checked={layers[item.k as keyof DelhiMapLayerState]}
                        onChange={(e) => setLayers((p) => ({ ...p, [item.k]: e.target.checked }))}
                      />
                      <span>{item.label}</span>
                    </label>
                  ))}
                </div>
              </div>
            )}

            {/* Live External CAMS Point Inspector Popover */}
            {selectedExternalPt && (
              <div className="absolute bottom-14 right-3 z-20 w-72 bg-white border border-sky-300 rounded-sm shadow-xl p-3 text-xs space-y-2">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <div className="flex items-center gap-1.5">
                      <DataStatusBadge status="EXTERNAL" compact />
                      <span className="font-mono text-[10px] text-slate-500">{selectedExternalPt.wardNumber}</span>
                    </div>
                    <div className="font-bold text-slate-900 mt-1">{selectedExternalPt.label}</div>
                    <div className="text-[10px] text-slate-500">{selectedExternalPt.wardName}</div>
                  </div>
                  <button onClick={() => setSelectedExternalPt(null)} className="text-slate-400 hover:text-slate-700">
                    <X className="w-3.5 h-3.5" />
                  </button>
                </div>
                <div className="grid grid-cols-3 gap-1.5 font-mono text-[11px] bg-slate-50 p-2 border border-slate-200 rounded-sm">
                  <div>PM2.5: <strong>{selectedExternalPt.pm25 ?? '—'}</strong></div>
                  <div>PM10: <strong>{selectedExternalPt.pm10 ?? '—'}</strong></div>
                  <div>NO2: <strong>{selectedExternalPt.no2 ?? '—'}</strong></div>
                  <div>O3: <strong>{selectedExternalPt.o3 ?? '—'}</strong></div>
                  <div>SO2: <strong>{selectedExternalPt.so2 ?? '—'}</strong></div>
                  <div>CO: <strong>{selectedExternalPt.co ?? '—'}</strong></div>
                </div>
                <div className="text-[10px] text-slate-500">
                  {selectedExternalPt.attribution} · Observed {formatRelativeTime(selectedExternalPt.observedAt)}
                </div>
              </div>
            )}

            {/* Early Warning Evidence Popover */}
            {selectedAlert && (
              <div className="absolute bottom-14 right-3 z-20 w-80 bg-white border border-red-300 rounded-sm shadow-xl p-3 text-xs space-y-2">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <div className="flex items-center gap-1.5">
                      <ShieldAlert className="w-3.5 h-3.5 text-red-700" />
                      <span className="font-mono text-[10px] font-bold text-red-800">{selectedAlert.severity}</span>
                      <span className="font-mono text-[10px] px-1 bg-slate-100 border border-slate-200 rounded-sm">
                        {selectedAlert.dataClassification}
                      </span>
                    </div>
                    <div className="font-bold text-slate-900 mt-1">{selectedAlert.locationLabel}</div>
                    <div className="text-[10px] text-slate-500">{selectedAlert.category} · {selectedAlert.id}</div>
                  </div>
                  <button onClick={() => setSelectedAlert(null)} className="text-slate-400 hover:text-slate-700">
                    <X className="w-3.5 h-3.5" />
                  </button>
                </div>
                <div className="p-2 bg-slate-50 border border-slate-200 rounded-sm text-[11px] space-y-1">
                  <div><strong>Measured:</strong> {selectedAlert.pollutant} = {selectedAlert.measuredValue ?? '—'} {selectedAlert.unit ?? ''}</div>
                  <div><strong>Rule:</strong> {selectedAlert.thresholdRule}</div>
                  <div className="text-teal-900"><strong>Action:</strong> {selectedAlert.recommendedAction}</div>
                </div>
                <div className="text-[10px] text-slate-500">
                  Source: {selectedAlert.sourceName} · Confidence: {selectedAlert.confidence} · {formatRelativeTime(selectedAlert.observedAt)}
                </div>
              </div>
            )}
          </div>

          {/* Truthful Pollutant-Specific Scale + Legend */}
          <div className="px-3.5 py-2.5 border-t border-kulo-border bg-slate-50 flex flex-wrap items-center justify-between gap-3 text-[11px] text-slate-700">
            <div className="flex flex-wrap items-center gap-3">
              {hmScale && (
                <span className="inline-flex items-center gap-1.5 font-semibold text-slate-900">
                  {hmScale.label} ({hmScale.unit}):
                  {hmScale.bands.map((b: any) => (
                    <span key={b.label} className="inline-flex items-center gap-1 font-normal">
                      <span className="w-2.5 h-2.5 rounded-sm inline-block" style={{ backgroundColor: b.color }} />
                      {b.min}{b.max !== null ? `–${b.max}` : '+'}
                    </span>
                  ))}
                </span>
              )}
              <span className="inline-flex items-center gap-1">
                <span className="w-3 h-3 rounded-full bg-red-700 text-white text-[9px] font-bold inline-flex items-center justify-center">!</span>
                Early Warning
              </span>
            </div>
            <span className="font-mono text-[10px] text-slate-500">
              {hoursBack === 0 ? 'Current' : `-${hoursBack}h`} · CPCB/OpenAQ/MQTT: UNAVAILABLE
            </span>
          </div>
        </div>

        {/* Spatial Quick-Index Sidebar across 267 Delhi Wards */}
        <div className="xl:col-span-3 kulo-panel flex flex-col max-h-[710px]">
          <div className="kulo-panel-header">
            <span className="text-xs font-semibold text-slate-800">
              Ward Spatial Index ({filteredWards.length})
            </span>
            <span className="font-mono text-[10px] text-slate-500">Click to zoom</span>
          </div>
          <div className="flex-1 overflow-y-auto divide-y divide-slate-100">
            {filteredWards.map((w: any) => (
              <button
                key={w.wardId}
                onClick={() => {
                  setSelectedWardId(w.wardId);
                  zoomToFeature(w.centroidLat, w.centroidLng, 13.5);
                  openDrawer({ type: 'ward', id: w.wardId });
                }}
                className={`w-full px-3 py-2 text-left hover:bg-slate-50 text-xs ${
                  selectedWardId === w.wardId ? 'bg-teal-50/70' : ''
                }`}
              >
                <div className="flex items-center justify-between gap-1">
                  <span className="font-semibold text-slate-800 truncate">
                    {w.wardNumber} · {w.wardName}
                  </span>
                  <span
                    className={`font-mono text-[10px] font-bold tabular-nums px-1.5 py-0.5 rounded-sm ${
                      w.currentPm25 !== null ? 'bg-amber-50 text-amber-900 border border-amber-200' : 'text-slate-500'
                    }`}
                  >
                    {w.currentPm25 !== null ? `${w.currentPm25}` : 'GAP'}
                  </span>
                </div>
                <div className="text-[10px] text-slate-500 mt-0.5 flex items-center justify-between">
                  <span className="truncate">{w.jurisdiction} · {w.zoneLabel}</span>
                  <span className="font-mono shrink-0 ml-1">
                    {w.outdoorSensorCount === 0 ? '0 stn' : `${w.onlineSensorCount}/${w.outdoorSensorCount}`}
                  </span>
                </div>
              </button>
            ))}
          </div>
          <div className="p-2.5 border-t border-kulo-border bg-slate-50 text-[10px] text-slate-500">
            250 MCD wards (2022) + 9 NDMC + 8 Delhi Cantonment. No readings are interpolated into unmonitored wards.
          </div>
        </div>
      </div>
    </div>
  );
}
