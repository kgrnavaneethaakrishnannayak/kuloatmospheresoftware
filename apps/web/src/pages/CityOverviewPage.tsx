import React, { useMemo, useRef, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Link, useNavigate } from 'react-router-dom';
import {
  Activity,
  AlertTriangle,
  ArrowUpRight,
  Compass,
  ExternalLink,
  Layers,
  Maximize2,
  Minimize2,
  Ruler,
  Search,
  ShieldAlert,
  Wind,
  X,
} from 'lucide-react';
import {
  CartesianGrid,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { haversineKm } from '@kulo/shared';
import { useAppStore } from '../store/useAppStore';
import { apiFetch } from '../lib/api';
import {
  DEFAULT_DELHI_LAYERS,
  DelhiMapCanvas,
  type BasemapKey,
  type MapColorMetric,
} from '../components/DelhiMapCanvas';
import { CommandPageHeader, OperationalKpiCell, TelemetryChartCard } from '../components/CommandUI';
import { ErrorState, LoadingState, SeverityBadge, formatRelativeTime } from '../components/StatusBadges';

export function CityOverviewPage() {
  const { activeCityId, activeUserId, openDrawer } = useAppStore();
  const navigate = useNavigate();
  const mapWrapRef = useRef<HTMLDivElement | null>(null);

  const [timelineHours, setTimelineHours] = useState<number>(24);
  const [timelineParam, setTimelineParam] = useState<'pm25' | 'pm10' | 'no2' | 'temperature'>('pm25');
  const [mapMetric, setMapMetric] = useState<MapColorMetric>('PM2_5');
  const [basemap, setBasemap] = useState<BasemapKey>('streets');
  const [is3D, setIs3D] = useState(false);
  const [windParticlesOn, setWindParticlesOn] = useState(true);
  const [showLayerMenu, setShowLayerMenu] = useState(false);
  const [layerToggles, setLayerToggles] = useState({
    wards: true,
    zones: true,
    stations: true,
    buildings: false,
    hotspots: true,
  });

  const [selectedWardId, setSelectedWardId] = useState<string | null>(null);
  const [sidePanelOpen, setSidePanelOpen] = useState(true);
  const [focusTarget, setFocusTarget] = useState<{ lat: number; lng: number; zoom?: number; seq: number } | null>(null);
  const [wardSearch, setWardSearch] = useState('');
  const [measureMode, setMeasureMode] = useState(false);
  const [measureAnchorId, setMeasureAnchorId] = useState<string | null>(null);
  const [isFullscreen, setIsFullscreen] = useState(false);

  const overviewQuery = useQuery({
    queryKey: ['city-overview', activeCityId, activeUserId, timelineHours],
    queryFn: () => apiFetch<any>(`/cities/${activeCityId}/overview?hours=${timelineHours}`),
    refetchInterval: 60_000,
  });

  const wardIntelQuery = useQuery({
    queryKey: ['overview-ward-intel', activeCityId],
    queryFn: () => apiFetch<any>(`/ward-intelligence/overview?cityId=${activeCityId}&window=24H`),
    refetchInterval: 60_000,
  });

  const sensorsQuery = useQuery({
    queryKey: ['sensors-map', activeCityId],
    queryFn: () => apiFetch<any>(`/sensors?cityId=${activeCityId}`),
  });

  const buildingsQuery = useQuery({
    queryKey: ['buildings-map', activeCityId, activeUserId],
    queryFn: () => apiFetch<any>(`/buildings?cityId=${activeCityId}`),
  });

  const windQuery = useQuery({
    queryKey: ['overview-wind', activeCityId],
    queryFn: () => apiFetch<any>(`/atmospheric/wind?cityId=${activeCityId}`),
    refetchInterval: 300_000,
  });

  const earlyWarningsQuery = useQuery({
    queryKey: ['overview-early-warnings', activeCityId],
    queryFn: () => apiFetch<any>(`/atmospheric/early-warnings?cityId=${activeCityId}`),
  });

  const wardIntelRows: any[] = wardIntelQuery.data?.wards ?? [];
  const allSensors: any[] = sensorsQuery.data?.sensors ?? [];

  const wardIntelMap = useMemo(() => {
    const map: Record<string, any> = {};
    for (const w of wardIntelRows) {
      map[w.wardId] = {
        value:
          mapMetric === 'PM10'
            ? w.pm10
            : mapMetric === 'NO2'
            ? w.no2
            : mapMetric === 'AQI'
            ? w.aqi
            : mapMetric === 'COVERAGE'
            ? w.completenessPct
            : w.pm25,
        unit: mapMetric === 'COVERAGE' ? '%' : mapMetric === 'AQI' ? 'NAQI' : 'µg/m³',
        color:
          mapMetric === 'COVERAGE'
            ? w.coverageState === 'NO_DATA'
              ? '#E2E8F0'
              : w.coverageState === 'VALID' || w.coverageState === 'CRITICAL'
              ? '#0D9488'
              : '#F59E0B'
            : w.colorByMetric?.[mapMetric] ?? w.colorByMetric?.PM2_5 ?? '#E2E8F0',
        coverageState: w.coverageState,
        alertCount: w.alertCount,
        sensorCount: w.totalOutdoorSensors,
        onlineSensors: w.onlineSensors,
        pm25: w.pm25,
        pm10: w.pm10,
        aqi: w.aqi,
        completenessPct: w.completenessPct,
        dataClassification: w.dataClassification,
      };
    }
    return map;
  }, [wardIntelRows, mapMetric]);

  const rankedWards = useMemo(() => {
    return wardIntelRows
      .filter((w) => w.coverageState === 'VALID' || w.coverageState === 'CRITICAL')
      .sort((a, b) => (b.pm25 ?? 0) - (a.pm25 ?? 0));
  }, [wardIntelRows]);

  const selectedWard = useMemo(
    () => wardIntelRows.find((w) => w.wardId === selectedWardId) ?? null,
    [wardIntelRows, selectedWardId]
  );

  const measureAnchorWard = useMemo(
    () => wardIntelRows.find((w) => w.wardId === measureAnchorId) ?? null,
    [wardIntelRows, measureAnchorId]
  );

  const measuredDistanceKm = useMemo(() => {
    if (!measureMode || !selectedWard || !measureAnchorWard || selectedWard.wardId === measureAnchorWard.wardId) return null;
    return Number(
      haversineKm(
        measureAnchorWard.centroidLat,
        measureAnchorWard.centroidLng,
        selectedWard.centroidLat,
        selectedWard.centroidLng
      ).toFixed(2)
    );
  }, [measureMode, selectedWard, measureAnchorWard]);

  const searchMatches = useMemo(() => {
    const q = wardSearch.trim().toLowerCase();
    if (q.length < 2) return [];
    return wardIntelRows
      .filter((w) => w.wardName.toLowerCase().includes(q) || w.wardNumber.toLowerCase().includes(q))
      .slice(0, 6);
  }, [wardIntelRows, wardSearch]);

  if (overviewQuery.isLoading) return <LoadingState label="Initializing Environmental Command Centre..." />;
  if (overviewQuery.isError) {
    return <ErrorState message={(overviewQuery.error as Error).message} onRetry={() => overviewQuery.refetch()} />;
  }

  const ov = overviewQuery.data;
  const s = ov.summary;
  const wiKpis = wardIntelQuery.data?.kpis;
  const windCurrent = windQuery.data?.current;
  const earlyWarnings: any[] = earlyWarningsQuery.data?.alerts ?? [];
  const criticalAlerts = earlyWarnings.filter((a) => a.severity === 'CRITICAL' || a.severity === 'WARNING');

  const focusWard = (w: any) => {
    if (measureMode && selectedWard && selectedWard.wardId !== w.wardId && !measureAnchorId) {
      setMeasureAnchorId(selectedWard.wardId);
    } else if (measureMode && !measureAnchorId) {
      setMeasureAnchorId(w.wardId);
    }
    setSelectedWardId(w.wardId);
    setSidePanelOpen(true);
    setFocusTarget({ lat: w.centroidLat, lng: w.centroidLng, zoom: 13.0, seq: Date.now() });
  };

  const toggleFullscreen = () => {
    const el = mapWrapRef.current;
    if (!el) return;
    if (!document.fullscreenElement) {
      void el.requestFullscreen?.();
      setIsFullscreen(true);
    } else {
      void document.exitFullscreen?.();
      setIsFullscreen(false);
    }
  };

  // Chronological city event stream combining verified events + warnings + weather context
  const eventStream = [
    ...(ov.recentEvents ?? []).map((e: any) => ({
      id: `evt-${e.id}`,
      time: e.startedAt,
      kind: e.eventType,
      severity: e.severity,
      title: e.title,
      detail: e.summary,
      to: '/app/events',
    })),
    ...earlyWarnings.slice(0, 5).map((a: any) => ({
      id: `alt-${a.id}`,
      time: a.observedAt,
      kind: a.category,
      severity: a.severity,
      title: `${a.locationLabel}: ${a.pollutant} ${a.measuredValue ?? '—'} ${a.unit ?? ''}`,
      detail: a.thresholdRule,
      to: '/app/alerts',
    })),
  ]
    .sort((a, b) => String(b.time).localeCompare(String(a.time)))
    .slice(0, 8);

  const selectedWardSensors = selectedWard ? allSensors.filter((sn) => sn.wardId === selectedWard.wardId) : [];

  return (
    <div className="space-y-3">
      <CommandPageHeader
        title={`${ov.city.name} — Environmental Intelligence Command Centre`}
        subtitle={`${wiKpis ? `${wiKpis.mcdTotalWards} MCD + ${wiKpis.ndmcWards} NDMC + ${wiKpis.cantonmentWards} Cantt` : `${s.totalWards} wards`} · Outdoor & indoor air indices strictly separated`}
        status={ov.dataStatus}
        rightSlot={
          <>
            <button
              onClick={() => navigate('/app/ward-intelligence')}
              className="px-2.5 py-1 bg-white border border-[#D8E0E8] rounded-sm font-medium text-slate-700 hover:bg-slate-50"
            >
              Ward Intelligence (250)
            </button>
            <button
              onClick={() => navigate('/app/reports')}
              className="px-2.5 py-1 bg-white border border-[#D8E0E8] rounded-sm font-medium text-slate-700 hover:bg-slate-50"
            >
              Export Report
            </button>
            <button
              onClick={() => navigate('/app/map')}
              className="px-2.5 py-1 bg-[#0B2239] text-white rounded-sm font-medium hover:bg-[#0F2942]"
            >
              Full GIS Console
            </button>
          </>
        }
      />

      {/* A. Operational Status Strip (8 compact institutional KPI cells) */}
      <div className="grid grid-cols-2 sm:grid-cols-4 xl:grid-cols-8 gap-2">
        <OperationalKpiCell
          label="City NAQI"
          value={wiKpis?.cityWideAqi ?? s.aqi?.aqiValue ?? '—'}
          unit={wiKpis?.cityWideAqiCategory ?? s.aqi?.category ?? 'CPCB'}
          freshness={wiKpis?.observationTimestamp ? formatRelativeTime(wiKpis.observationTimestamp) : '24h avg'}
          sourceLabel={ov.dataStatus}
          tone={(wiKpis?.cityWideAqi ?? 0) >= 201 ? 'red' : (wiKpis?.cityWideAqi ?? 0) >= 101 ? 'orange' : 'teal'}
          onClick={() => navigate('/app/air-quality')}
        />
        <OperationalKpiCell
          label="Outdoor PM2.5"
          value={wiKpis?.cityWidePm25 ?? s.outdoorPm25 ?? '—'}
          unit="µg/m³"
          freshness={wiKpis?.observationTimestamp ? formatRelativeTime(wiKpis.observationTimestamp) : '3h mean'}
          sourceLabel={ov.dataStatus}
          tone={(wiKpis?.cityWidePm25 ?? s.outdoorPm25 ?? 0) >= 90 ? 'red' : (wiKpis?.cityWidePm25 ?? 0) >= 60 ? 'orange' : 'default'}
        />
        <OperationalKpiCell
          label="Outdoor PM10"
          value={wiKpis?.cityWidePm10 ?? s.outdoorPm10 ?? '—'}
          unit="µg/m³"
          freshness={wiKpis?.observationTimestamp ? formatRelativeTime(wiKpis.observationTimestamp) : '3h mean'}
          sourceLabel={ov.dataStatus}
        />
        <OperationalKpiCell
          label="Wards Reporting"
          value={`${wiKpis?.validObservationWards ?? s.monitoredWards}/${wiKpis?.mcdTotalWards ?? 250}`}
          unit="MCD"
          freshness={`${wiKpis?.noDataWards ?? 0} unmonitored`}
          sourceLabel="GIS"
          tone="amber"
          onClick={() => navigate('/app/ward-intelligence')}
        />
        <OperationalKpiCell
          label="Active Sensors"
          value={`${s.sensors.online}/${s.sensors.total}`}
          unit="nodes"
          freshness={`${s.sensors.offline} offline · ${s.sensors.delayed} delayed`}
          sourceLabel={ov.dataStatus}
          tone={s.sensors.offline > 0 ? 'amber' : 'teal'}
          onClick={() => navigate('/app/sensors')}
        />
        <OperationalKpiCell
          label="Data Coverage"
          value={`${s.dataCoveragePct}%`}
          unit="24h SLA"
          freshness={`${wiKpis?.dataCoveragePct ?? 0}% ward spatial`}
          sourceLabel="QC"
        />
        <OperationalKpiCell
          label="Active Alerts"
          value={earlyWarnings.length}
          unit="warnings"
          freshness={`${criticalAlerts.length} critical/warn`}
          sourceLabel="RULES"
          tone={criticalAlerts.length > 0 ? 'red' : 'default'}
          onClick={() => navigate('/app/alerts')}
        />
        <OperationalKpiCell
          label="Indoor Attention"
          value={s.indoorAttentionCount}
          unit={`of ${s.monitoredBuildings} bldg`}
          freshness={`Avg CO2 ${s.indoorAvgCo2 ?? '—'} ppm`}
          sourceLabel="INDOOR"
          tone={s.indoorAttentionCount > 0 ? 'orange' : 'teal'}
          onClick={() => navigate('/app/indoor')}
        />
      </div>

      {/* B + C. Main Geospatial Workspace (Left 8 cols) + Live City Intelligence Panel (Right 4 cols) */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-3">
        {/* B. Map-First Geospatial Workspace */}
        <div ref={mapWrapRef} className="xl:col-span-8 kulo-panel overflow-hidden flex flex-col">
          {/* Floating / Integrated Professional Map Toolbar */}
          <div className="px-3 py-2 bg-slate-50 border-b border-[#D8E0E8] flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
              {/* Pollutant / Metric Selector */}
              <div className="inline-flex border border-[#D8E0E8] rounded-sm overflow-hidden bg-white">
                {(
                  [
                    { k: 'PM2_5', label: 'PM2.5' },
                    { k: 'PM10', label: 'PM10' },
                    { k: 'NO2', label: 'NO2' },
                    { k: 'AQI', label: 'NAQI' },
                    { k: 'COVERAGE', label: 'Coverage' },
                  ] as Array<{ k: MapColorMetric; label: string }>
                ).map((m) => (
                  <button
                    key={m.k}
                    type="button"
                    onClick={() => setMapMetric(m.k)}
                    className={`px-2 py-1 font-mono font-semibold border-r last:border-r-0 border-slate-200 ${
                      mapMetric === m.k ? 'bg-[#0B2239] text-white' : 'text-slate-700 hover:bg-slate-50'
                    }`}
                  >
                    {m.label}
                  </button>
                ))}
              </div>

              {/* Layer Dropdown */}
              <div className="relative">
                <button
                  type="button"
                  onClick={() => setShowLayerMenu((v) => !v)}
                  className="inline-flex items-center gap-1 px-2 py-1 border border-[#D8E0E8] rounded-sm bg-white hover:bg-slate-50 font-medium text-slate-700"
                >
                  <Layers className="w-3.5 h-3.5 text-teal-700" />
                  <span>Layers</span>
                </button>
                {showLayerMenu && (
                  <div className="absolute left-0 mt-1 w-52 bg-white border border-[#D8E0E8] rounded-sm shadow-lg z-30 p-2 space-y-1 text-xs">
                    {[
                      { k: 'wards', label: 'Delhi 267 Ward Boundaries' },
                      { k: 'zones', label: 'MCD 12 Admin Zones' },
                      { k: 'stations', label: 'Monitoring Stations' },
                      { k: 'buildings', label: 'Public Facilities' },
                      { k: 'hotspots', label: 'Early Warning Hotspots' },
                    ].map((l) => (
                      <label key={l.k} className="flex items-center gap-2 px-1 py-0.5 hover:bg-slate-50 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={layerToggles[l.k as keyof typeof layerToggles]}
                          onChange={(e) => setLayerToggles((prev) => ({ ...prev, [l.k]: e.target.checked }))}
                          className="accent-teal-700"
                        />
                        <span>{l.label}</span>
                      </label>
                    ))}
                    <label className="flex items-center gap-2 px-1 py-0.5 hover:bg-slate-50 cursor-pointer border-t border-slate-100 pt-1">
                      <input
                        type="checkbox"
                        checked={windParticlesOn}
                        onChange={(e) => setWindParticlesOn(e.target.checked)}
                        className="accent-sky-700"
                      />
                      <span>Animated Wind Flow</span>
                    </label>
                  </div>
                )}
              </div>

              {/* Measure Distance Toggle */}
              <button
                type="button"
                onClick={() => {
                  setMeasureMode((v) => !v);
                  setMeasureAnchorId(selectedWardId);
                }}
                className={`inline-flex items-center gap-1 px-2 py-1 border rounded-sm font-medium ${
                  measureMode
                    ? 'bg-teal-700 text-white border-teal-800'
                    : 'bg-white text-slate-700 border-[#D8E0E8] hover:bg-slate-50'
                }`}
                title="Click two wards on the map to measure geodesic centroid distance"
              >
                <Ruler className="w-3.5 h-3.5" />
                <span>Measure</span>
              </button>

              {/* Time Selector */}
              <select
                aria-label="Map and timeline window"
                value={timelineHours}
                onChange={(e) => setTimelineHours(Number(e.target.value))}
                className="border border-[#D8E0E8] rounded-sm px-2 py-1 bg-white font-mono text-[11px] text-slate-700"
              >
                <option value={1}>1H Window</option>
                <option value={6}>6H Window</option>
                <option value={24}>24H Window</option>
                <option value={168}>7D Window</option>
              </select>
            </div>

            {/* Right: Search + Basemap + 2D/3D + Fullscreen */}
            <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
              <div className="relative">
                <Search className="w-3 h-3 text-slate-400 absolute left-2 top-2" />
                <input
                  type="text"
                  value={wardSearch}
                  onChange={(e) => setWardSearch(e.target.value)}
                  placeholder="Jump to ward..."
                  className="pl-6 pr-2 py-1 border border-[#D8E0E8] rounded-sm bg-white w-36 text-[11px]"
                />
                {searchMatches.length > 0 && (
                  <div className="absolute right-0 mt-1 w-60 bg-white border border-[#D8E0E8] rounded-sm shadow-lg z-30 divide-y divide-slate-100">
                    {searchMatches.map((m) => (
                      <button
                        key={m.wardId}
                        type="button"
                        onClick={() => {
                          focusWard(m);
                          setWardSearch('');
                        }}
                        className="w-full px-2.5 py-1.5 text-left hover:bg-slate-50 flex items-center justify-between text-xs"
                      >
                        <span className="font-medium truncate">{m.wardNumber} · {m.wardName}</span>
                        <span className="font-mono text-[10px] text-slate-500">{m.pm25 ?? '—'}</span>
                      </button>
                    ))}
                  </div>
                )}
              </div>

              <select
                aria-label="Basemap"
                value={basemap}
                onChange={(e) => setBasemap(e.target.value as BasemapKey)}
                className="border border-[#D8E0E8] rounded-sm px-2 py-1 bg-white text-[11px]"
              >
                <option value="streets">Streets</option>
                <option value="hybrid">Satellite</option>
                <option value="osm">OSM</option>
                <option value="voyager">Light</option>
              </select>

              <button
                type="button"
                onClick={toggleFullscreen}
                className="p-1.5 border border-[#D8E0E8] rounded-sm bg-white hover:bg-slate-50 text-slate-700"
                title="Toggle Fullscreen"
              >
                {isFullscreen ? <Minimize2 className="w-3.5 h-3.5" /> : <Maximize2 className="w-3.5 h-3.5" />}
              </button>
            </div>
          </div>

          {measureMode && (
            <div className="px-3 py-1 bg-teal-50 border-b border-teal-200 text-[11px] text-teal-900 flex items-center justify-between">
              <span>
                <strong>Measurement Tool:</strong>{' '}
                {!measureAnchorWard
                  ? 'Click a starting ward on the map.'
                  : !measuredDistanceKm
                  ? `Origin: ${measureAnchorWard.wardNumber} ${measureAnchorWard.wardName}. Click a second ward.`
                  : `${measureAnchorWard.wardNumber} ${measureAnchorWard.wardName} ↔ ${selectedWard?.wardNumber} ${selectedWard?.wardName}: ${measuredDistanceKm} km`}
              </span>
              <button
                type="button"
                onClick={() => {
                  setMeasureMode(false);
                  setMeasureAnchorId(null);
                }}
                className="font-semibold underline"
              >
                Close
              </button>
            </div>
          )}

          {/* Map + Collapsible Ward Information Side Panel */}
          <div className="relative flex flex-col lg:flex-row flex-1">
            <div className="flex-1 min-w-0">
              <DelhiMapCanvas
                mode="operations"
                heightClass={isFullscreen ? 'h-[calc(100vh-44px)]' : 'h-[520px]'}
                selectedWardId={selectedWardId}
                focusTarget={focusTarget}
                metric={mapMetric}
                basemap={basemap}
                is3D={is3D}
                onToggle3D={setIs3D}
                wardIntelMap={wardIntelMap}
                sensors={allSensors}
                buildings={buildingsQuery.data?.buildings ?? []}
                earlyWarningAlerts={layerToggles.hotspots ? earlyWarnings : []}
                windVectors={windCurrent?.vectors ?? []}
                windParticlesEnabled={windParticlesOn}
                layers={{
                  ...DEFAULT_DELHI_LAYERS,
                  mcdWards: layerToggles.wards,
                  ndmc: layerToggles.wards,
                  cantonment: layerToggles.wards,
                  mcdZones: layerToggles.zones,
                  outdoorSensors: layerToggles.stations,
                  indoorBuildings: layerToggles.buildings,
                  alerts: layerToggles.hotspots,
                  externalLiveAq: false,
                }}
                onSelectWard={(wId) => {
                  const found = wardIntelRows.find((w) => w.wardId === wId);
                  if (found) focusWard(found);
                  else setSelectedWardId(wId);
                }}
                onSelectSensor={(sId) => openDrawer({ type: 'sensor', id: sId })}
                onSelectBuilding={(bId) => openDrawer({ type: 'building', id: bId })}
              />
            </div>

            {selectedWard && sidePanelOpen && (
              <div className="w-full lg:w-72 border-t lg:border-t-0 lg:border-l border-[#D8E0E8] bg-white p-3 flex flex-col justify-between space-y-3 text-xs">
                <div className="space-y-2.5">
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <span className="font-mono text-[10px] font-bold text-teal-700">{selectedWard.wardNumber}</span>
                      <h3 className="text-sm font-bold text-[#0B2239] leading-snug">{selectedWard.wardName}</h3>
                      <div className="text-[11px] text-slate-500">{selectedWard.zoneLabel}</div>
                    </div>
                    <button
                      type="button"
                      onClick={() => setSidePanelOpen(false)}
                      className="p-1 text-slate-400 hover:text-slate-700"
                      title="Collapse ward panel"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  </div>

                  <div className="grid grid-cols-3 gap-1.5 bg-slate-50 border border-slate-200 rounded-sm p-2 font-mono text-center">
                    <div>
                      <div className="text-[9px] text-slate-500">PM2.5</div>
                      <div className="font-bold text-slate-900">{selectedWard.pm25 ?? '—'}</div>
                    </div>
                    <div>
                      <div className="text-[9px] text-slate-500">PM10</div>
                      <div className="font-bold text-slate-900">{selectedWard.pm10 ?? '—'}</div>
                    </div>
                    <div>
                      <div className="text-[9px] text-slate-500">NAQI</div>
                      <div className="font-bold text-slate-900">{selectedWard.aqi ?? '—'}</div>
                    </div>
                  </div>

                  <div className="space-y-1 text-[11px] text-slate-700">
                    <div className="flex justify-between">
                      <span className="text-slate-500">vs City Mean:</span>
                      <span className="font-mono font-semibold">
                        {selectedWard.pm25 !== null && wiKpis?.cityWidePm25 !== null
                          ? `${(selectedWard.pm25 - wiKpis.cityWidePm25) >= 0 ? '+' : ''}${(selectedWard.pm25 - wiKpis.cityWidePm25).toFixed(1)} µg/m³`
                          : '—'}
                      </span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-slate-500">24h Trend:</span>
                      <span className="font-mono font-semibold">
                        {selectedWard.deltaPm25 !== null
                          ? `${selectedWard.deltaPm25 >= 0 ? '+' : ''}${selectedWard.deltaPm25} µg/m³`
                          : '—'}
                      </span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-slate-500">Coverage:</span>
                      <span className="font-mono">{selectedWard.completenessPct}% ({selectedWard.coverageState})</span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-slate-500">Active Alerts:</span>
                      <span className="font-mono font-bold text-red-700">{selectedWard.alertCount}</span>
                    </div>
                  </div>

                  <div className="border-t border-slate-100 pt-2">
                    <div className="text-[10px] font-semibold uppercase text-slate-500 mb-1">
                      Ward Stations ({selectedWardSensors.length})
                    </div>
                    {selectedWardSensors.length === 0 ? (
                      <div className="text-[11px] text-slate-500">No physical stations deployed in this ward.</div>
                    ) : (
                      <div className="space-y-1 max-h-28 overflow-y-auto">
                        {selectedWardSensors.map((sn) => (
                          <button
                            key={sn.id}
                            type="button"
                            onClick={() => openDrawer({ type: 'sensor', id: sn.id })}
                            className="w-full text-left px-2 py-1 rounded-sm border border-slate-200 hover:bg-slate-50 flex items-center justify-between text-[11px]"
                          >
                            <span className="font-mono truncate">{sn.nodeId}</span>
                            <span className="text-[10px] text-teal-700 font-semibold">{sn.status}</span>
                          </button>
                        ))}
                      </div>
                    )}
                  </div>
                </div>

                <div className="space-y-1.5 pt-2 border-t border-slate-200">
                  <Link
                    to={`/app/wards/${selectedWard.wardId}`}
                    className="w-full py-1.5 px-2 bg-[#0B2239] text-white rounded-sm font-semibold hover:bg-[#0F2942] inline-flex items-center justify-center gap-1"
                  >
                    <span>Open Ward Detail &amp; History</span>
                    <ArrowUpRight className="w-3.5 h-3.5" />
                  </Link>
                  <Link
                    to="/app/ward-intelligence"
                    className="w-full py-1.5 px-2 border border-[#D8E0E8] bg-slate-50 hover:bg-slate-100 text-slate-800 rounded-sm font-medium inline-flex items-center justify-center gap-1"
                  >
                    <span>Compare in Ward Intelligence</span>
                    <ExternalLink className="w-3 h-3" />
                  </Link>
                </div>
              </div>
            )}
          </div>
        </div>

        {/* C. Live City Intelligence Panel (Right 4 cols) */}
        <div className="xl:col-span-4 space-y-3">
          {/* City Pollution Timeline */}
          <TelemetryChartCard
            title="City Pollution Timeline"
            subtitle={`${timelineHours}h outdoor trend (${ov.dataStatus})`}
            rightControls={
              <select
                aria-label="Timeline parameter"
                value={timelineParam}
                onChange={(e) => setTimelineParam(e.target.value as any)}
                className="border border-[#D8E0E8] rounded-sm px-1.5 py-0.5 text-[10px] font-mono bg-white"
              >
                <option value="pm25">PM2.5</option>
                <option value="pm10">PM10</option>
                <option value="no2">NO2</option>
                <option value="temperature">Temp</option>
              </select>
            }
          >
            <div className="h-44">
              <ResponsiveContainer width="100%" height="100%">
                <LineChart data={ov.timeline}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                  <XAxis dataKey="timestamp" tick={{ fontSize: 9 }} tickFormatter={(v: string) => v.slice(11, 16)} />
                  <YAxis tick={{ fontSize: 9 }} width={30} />
                  <Tooltip labelFormatter={(v) => String(v).slice(0, 16).replace('T', ' ') + ' UTC'} />
                  <Line
                    type="monotone"
                    dataKey={timelineParam}
                    stroke="#0D9488"
                    strokeWidth={2}
                    dot={false}
                    connectNulls={false}
                  />
                </LineChart>
              </ResponsiveContainer>
            </div>
          </TelemetryChartCard>

          {/* Current Wind Conditions (Live Open-Meteo) */}
          <div className="kulo-panel p-3 space-y-2">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-1.5 text-xs font-bold text-[#0B2239] uppercase tracking-wide">
                <Wind className="w-3.5 h-3.5 text-sky-700" />
                <span>Live Wind &amp; Boundary Layer</span>
              </div>
              <Link to="/app/wind" className="text-[11px] text-teal-700 font-semibold hover:underline">
                Wind Console →
              </Link>
            </div>
            <div className="grid grid-cols-4 gap-1.5 text-center font-mono text-[11px]">
              <div className="bg-slate-50 border border-slate-200 rounded-sm p-1.5">
                <div className="text-[9px] text-slate-500">Speed</div>
                <div className="font-bold text-slate-900">{windCurrent?.avgSpeedKmh ?? '—'} km/h</div>
              </div>
              <div className="bg-slate-50 border border-slate-200 rounded-sm p-1.5">
                <div className="text-[9px] text-slate-500">Dir</div>
                <div className="font-bold text-slate-900">{windCurrent?.avgDirectionDeg ?? '—'}°</div>
              </div>
              <div className="bg-slate-50 border border-slate-200 rounded-sm p-1.5">
                <div className="text-[9px] text-slate-500">BLH</div>
                <div className="font-bold text-slate-900">{windCurrent?.avgBoundaryLayerHeightM ?? '—'} m</div>
              </div>
              <div className="bg-slate-50 border border-slate-200 rounded-sm p-1.5">
                <div className="text-[9px] text-slate-500">Temp</div>
                <div className="font-bold text-slate-900">{windCurrent?.avgTemperatureC ?? '—'} °C</div>
              </div>
            </div>
          </div>

          {/* Highest & Lowest Monitored Wards */}
          <div className="kulo-panel p-3 space-y-2 text-xs">
            <div className="flex items-center justify-between">
              <span className="font-bold text-[#0B2239] uppercase tracking-wide text-[11px]">Monitored Ward Extremes</span>
              <Link to="/app/ward-intelligence" className="text-[11px] text-teal-700 font-semibold hover:underline">
                All 250 Wards →
              </Link>
            </div>
            <div className="grid grid-cols-2 gap-2">
              <div className="space-y-1">
                <div className="text-[10px] font-semibold text-red-700 uppercase">Highest PM2.5</div>
                {rankedWards.slice(0, 3).map((w) => (
                  <button
                    key={w.wardId}
                    type="button"
                    onClick={() => focusWard(w)}
                    className="w-full text-left px-2 py-1 bg-red-50/60 border border-red-200 rounded-sm hover:bg-red-50 flex items-center justify-between gap-1"
                  >
                    <span className="truncate font-medium text-slate-800">{w.wardName}</span>
                    <span className="font-mono font-bold text-red-800 shrink-0">{w.pm25}</span>
                  </button>
                ))}
              </div>
              <div className="space-y-1">
                <div className="text-[10px] font-semibold text-teal-700 uppercase">Lowest PM2.5</div>
                {rankedWards.slice(-3).reverse().map((w) => (
                  <button
                    key={w.wardId}
                    type="button"
                    onClick={() => focusWard(w)}
                    className="w-full text-left px-2 py-1 bg-teal-50/60 border border-teal-200 rounded-sm hover:bg-teal-50 flex items-center justify-between gap-1"
                  >
                    <span className="truncate font-medium text-slate-800">{w.wardName}</span>
                    <span className="font-mono font-bold text-teal-800 shrink-0">{w.pm25}</span>
                  </button>
                ))}
              </div>
            </div>
          </div>

          {/* Active Critical Warnings */}
          <div className="kulo-panel p-3 space-y-2 text-xs">
            <div className="flex items-center justify-between">
              <span className="font-bold text-[#0B2239] uppercase tracking-wide text-[11px] flex items-center gap-1">
                <ShieldAlert className="w-3.5 h-3.5 text-red-700" />
                Active Warnings ({earlyWarnings.length})
              </span>
              <Link to="/app/alerts" className="text-[11px] text-teal-700 font-semibold hover:underline">
                Warning Centre →
              </Link>
            </div>
            <div className="space-y-1.5 max-h-36 overflow-y-auto">
              {earlyWarnings.slice(0, 4).map((a) => (
                <Link
                  key={a.id}
                  to="/app/alerts"
                  className="block p-1.5 border border-slate-200 rounded-sm hover:bg-slate-50"
                >
                  <div className="flex items-center justify-between gap-1">
                    <span className="font-semibold text-slate-800 truncate">{a.locationLabel}</span>
                    <SeverityBadge severity={a.severity} />
                  </div>
                  <div className="text-[10px] text-slate-500 truncate mt-0.5">{a.thresholdRule}</div>
                </Link>
              ))}
            </div>
          </div>
        </div>
      </div>

      {/* D. Scrollable Ward Ranking Strip */}
      <div className="kulo-panel p-3 space-y-2">
        <div className="flex items-center justify-between text-xs">
          <div className="flex items-center gap-2">
            <Compass className="w-4 h-4 text-teal-700" />
            <h2 className="font-bold text-[#0B2239] uppercase tracking-wide text-xs">Monitored Ward Ranking Strip (Click to Focus Map)</h2>
          </div>
          <span className="text-[11px] text-slate-500">{rankedWards.length} valid monitored wards · unmonitored wards excluded from ranking</span>
        </div>

        <div className="flex gap-2 overflow-x-auto pb-1">
          {rankedWards.map((w, idx) => (
            <button
              key={w.wardId}
              type="button"
              onClick={() => focusWard(w)}
              className={`min-w-[185px] text-left p-2 rounded-sm border transition-colors shrink-0 ${
                selectedWardId === w.wardId
                  ? 'border-teal-600 bg-teal-50/70'
                  : 'border-[#D8E0E8] bg-slate-50/60 hover:bg-white'
              }`}
            >
              <div className="flex items-center justify-between text-[10px] font-mono">
                <span className="font-bold text-[#0B2239]">#{idx + 1} · {w.wardNumber}</span>
                <span className={w.alertCount > 0 ? 'text-red-700 font-bold' : 'text-slate-400'}>
                  {w.alertCount > 0 ? `${w.alertCount} alert` : 'OK'}
                </span>
              </div>
              <div className="text-xs font-semibold text-slate-900 truncate mt-0.5">{w.wardName}</div>
              <div className="flex items-center justify-between mt-1 font-mono text-[11px]">
                <span className="font-bold text-slate-900">{w.pm25 ?? '—'} µg/m³</span>
                <span className={w.deltaPm25 !== null && w.deltaPm25 > 0 ? 'text-red-700' : 'text-teal-700'}>
                  {w.deltaPm25 !== null ? `${w.deltaPm25 >= 0 ? '+' : ''}${w.deltaPm25}` : '—'}
                </span>
              </div>
              <div className="text-[10px] text-slate-500 mt-0.5">QC {w.completenessPct}% · {w.onlineSensors}/{w.totalOutdoorSensors} online</div>
            </button>
          ))}
        </div>
      </div>

      {/* E. Chronological City Event Stream */}
      <div className="kulo-panel overflow-hidden">
        <div className="kulo-panel-header">
          <div className="flex items-center gap-2">
            <Activity className="w-3.5 h-3.5 text-teal-700" />
            <h2 className="text-xs font-bold text-[#0B2239] uppercase tracking-wide">City Environmental Event Stream</h2>
          </div>
          <Link to="/app/events" className="text-[11px] font-semibold text-teal-700 hover:underline">
            Full Events Log →
          </Link>
        </div>
        <div className="divide-y divide-slate-100">
          {eventStream.map((ev) => (
            <Link key={ev.id} to={ev.to} className="px-3 py-2 flex flex-wrap items-center justify-between gap-2 hover:bg-slate-50 text-xs">
              <div className="flex items-center gap-2 min-w-0">
                <span className="font-mono text-[10px] text-slate-500 shrink-0">
                  {String(ev.time).slice(5, 16).replace('T', ' ')}
                </span>
                <SeverityBadge severity={ev.severity} />
                <span className="font-semibold text-slate-900 truncate">{ev.title}</span>
                <span className="text-[11px] text-slate-500 hidden md:inline truncate">— {ev.detail}</span>
              </div>
              <span className="font-mono text-[10px] text-teal-700 shrink-0 inline-flex items-center gap-0.5">
                Evidence <AlertTriangle className="w-3 h-3" />
              </span>
            </Link>
          ))}
        </div>
      </div>
    </div>
  );
}
