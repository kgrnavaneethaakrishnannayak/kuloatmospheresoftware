import React, { useEffect, useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Link, useSearchParams } from 'react-router-dom';
import {
  AlertTriangle,
  Box,
  Layers,
  Pause,
  Play,
  SkipBack,
  SkipForward,
  Sliders,
  Wind,
} from 'lucide-react';
import type { HeatmapPollutant } from '@kulo/shared';
import { useAppStore } from '../store/useAppStore';
import { apiFetch } from '../lib/api';
import {
  Atmospheric3DEngine,
  type ColumnDatum,
  type Engine3DBasemap,
  type Engine3DMode,
  type Inspected3DFeature,
  type WardExtrusionDatum,
} from '../components/Atmospheric3DEngine';
import { DataStatusBadge, ErrorState, LoadingState } from '../components/StatusBadges';

const POLLUTANTS: HeatmapPollutant[] = ['PM2_5', 'PM10', 'NO2', 'SO2', 'CO', 'O3', 'NH3', 'AQI'];

const MODE_BUTTONS: Array<{ id: Engine3DMode; label: string; tag: string }> = [
  { id: '2D_MAP', label: '2D MAP', tag: 'Top-Down' },
  { id: '3D_COLUMNS', label: '3D COLUMNS', tag: 'Stations / Grid' },
  { id: '3D_WARDS', label: '3D WARDS', tag: '267 Polygons' },
  { id: 'VOLUMETRIC', label: 'VOLUMETRIC', tag: '3D Voxels' },
  { id: 'ATMOSPHERE', label: 'ATMOSPHERE', tag: 'Altitude Slice' },
  { id: 'WIND_FLOW', label: 'WIND FLOW', tag: '3D Vectors' },
  { id: 'DISPERSION', label: 'DISPERSION', tag: '3D Plumes' },
];

const ALTITUDE_PRESETS = [0, 50, 100, 250, 500, 1000];

export function HeatmapsPage() {
  const { activeCityId } = useAppStore();
  const [searchParams, setSearchParams] = useSearchParams();
  const initialMode = (searchParams.get('mode') as Engine3DMode) || '3D_COLUMNS';

  const [mode, setMode] = useState<Engine3DMode>(
    MODE_BUTTONS.some((b) => b.id === initialMode) ? initialMode : '3D_COLUMNS'
  );
  const [pollutant, setPollutant] = useState<HeatmapPollutant>('PM2_5');
  const [sourceMode, setSourceMode] = useState<'COMBINED' | 'EXTERNAL_CAMS' | 'DEMO'>('COMBINED');
  const [basemap, setBasemap] = useState<Engine3DBasemap>('dark');
  const [spatialAgg, setSpatialAgg] = useState<'POINT' | 'IDW_CELL'>('POINT');
  const [wardMetric, setWardMetric] = useState<'PM2_5' | 'PM10' | 'NO2' | 'AQI' | 'ALERTS' | 'COVERAGE'>('PM2_5');

  // 3D Geometry & Scale Controls
  const [verticalScale, setVerticalScale] = useState(1.25);
  const [minHeightM, setMinHeightM] = useState(450);
  const [maxHeightM, setMaxHeightM] = useState(8500);
  const [columnRadiusM, setColumnRadiusM] = useState(550);
  const [columnOpacity, setColumnOpacity] = useState(0.9);
  const [volumeOpacity, setVolumeOpacity] = useState(0.68);
  const [altitudeMeters, setAltitudeMeters] = useState(100);
  const [activeVolumeStrata, setActiveVolumeStrata] = useState<number[]>([0, 1, 2, 3]);

  // Digital Twin Layer Toggles
  const [showWardBoundaries, setShowWardBoundaries] = useState(true);
  const [showBuildings3D, setShowBuildings3D] = useState(true);
  const [showStations, setShowStations] = useState(true);
  const [showPlaces, setShowPlaces] = useState(true);
  const [showWindParticles, setShowWindParticles] = useState(false);
  const [showWindVectors, setShowWindVectors] = useState(false);
  const [windDensity, setWindDensity] = useState(320);
  const [windSpeedMult, setWindSpeedMult] = useState(1.1);

  // Playback Controls (-24h to 0h)
  const [hoursBack, setHoursBack] = useState(0);
  const [isPlaying, setIsPlaying] = useState(false);
  const [playbackSpeedMs, setPlaybackSpeedMs] = useState(1400);

  const [inspected, setInspected] = useState<Inspected3DFeature | null>(null);

  useEffect(() => {
    if (!isPlaying) return;
    const t = setInterval(() => {
      setHoursBack((prev) => (prev <= 0 ? 24 : prev - 1));
    }, playbackSpeedMs);
    return () => clearInterval(t);
  }, [isPlaying, playbackSpeedMs]);

  const targetTs = useMemo(() => {
    if (hoursBack === 0) return '';
    return new Date(Date.now() - hoursBack * 3600000).toISOString();
  }, [hoursBack]);

  const heatmapQuery = useQuery({
    queryKey: ['3d-heatmap', activeCityId, pollutant, sourceMode, hoursBack],
    queryFn: () =>
      apiFetch<any>(
        `/atmospheric/heatmap?cityId=${activeCityId}&pollutant=${pollutant}&mode=INTERPOLATED&sourceMode=${sourceMode}${
          targetTs ? `&timestamp=${encodeURIComponent(targetTs)}` : ''
        }`
      ),
  });

  const wardIntelQuery = useQuery({
    queryKey: ['3d-ward-intel', activeCityId],
    queryFn: () => apiFetch<any>(`/ward-intelligence/overview?cityId=${activeCityId}&window=24H`),
  });

  const windQuery = useQuery({
    queryKey: ['3d-wind', activeCityId],
    queryFn: () => apiFetch<any>(`/atmospheric/wind?cityId=${activeCityId}`),
    refetchInterval: 300_000,
  });

  const dispersionQuery = useQuery({
    queryKey: ['3d-dispersion', activeCityId, pollutant, sourceMode],
    queryFn: () =>
      apiFetch<any>(`/atmospheric/dispersion?cityId=${activeCityId}&level=INDICATIVE&pollutant=${pollutant}&sourceMode=${sourceMode}`),
  });

  const buildingsQuery = useQuery({
    queryKey: ['3d-buildings', activeCityId],
    queryFn: () => apiFetch<any>(`/buildings?cityId=${activeCityId}`),
  });

  const sensorsQuery = useQuery({
    queryKey: ['3d-stations', activeCityId],
    queryFn: () => apiFetch<any>(`/sensors?cityId=${activeCityId}&environmentType=OUTDOOR`),
  });

  const columns = useMemo<ColumnDatum[]>(() => {
    const hm = heatmapQuery.data;
    if (!hm || !hm.dataAvailable) return [];
    if (spatialAgg === 'IDW_CELL') {
      return (hm.interpolatedCells ?? []).map((c: any) => ({
        id: c.id,
        label: `IDW Grid Cell (${c.centerLat.toFixed(3)}°N, ${c.centerLng.toFixed(3)}°E)`,
        lat: c.centerLat,
        lng: c.centerLng,
        value: c.value,
        unit: hm.scale.unit,
        color: c.color,
        pollutant,
        observedAt: hm.timestamp,
        sourceName: hm.interpolationMethod ?? 'IDW Spatial Grid',
        classification: 'INTERPOLATED',
        confidence: c.confidence,
      }));
    }
    return (hm.points ?? [])
      .filter((p: any) => p.value !== null)
      .map((p: any) => ({
        id: p.id,
        label: p.label,
        lat: p.lat,
        lng: p.lng,
        value: p.value,
        unit: p.unit,
        color: p.color,
        pollutant,
        observedAt: p.observedAt,
        sourceName: p.sourceName,
        classification: p.classification,
        confidence: p.classification === 'MODELLED' ? 'MEDIUM' : 'HIGH',
      }));
  }, [heatmapQuery.data, spatialAgg, pollutant]);

  const wardDataMap = useMemo<Record<string, WardExtrusionDatum>>(() => {
    const out: Record<string, WardExtrusionDatum> = {};
    for (const w of wardIntelQuery.data?.wards ?? []) {
      const val =
        wardMetric === 'PM10'
          ? w.pm10
          : wardMetric === 'NO2'
          ? w.no2
          : wardMetric === 'AQI'
          ? w.aqi
          : wardMetric === 'ALERTS'
          ? w.alertCount
          : wardMetric === 'COVERAGE'
          ? w.completenessPct
          : w.pm25;
      const color =
        wardMetric === 'COVERAGE'
          ? w.coverageState === 'NO_DATA'
            ? '#334155'
            : w.completenessPct >= 50
            ? '#0D9488'
            : '#D97706'
          : wardMetric === 'ALERTS'
          ? w.alertCount > 1
            ? '#DC2626'
            : w.alertCount === 1
            ? '#F97316'
            : '#0D9488'
          : w.colorByMetric?.[wardMetric] ?? '#334155';

      out[w.wardId] = {
        wardId: w.wardId,
        wardNumber: w.wardNumber,
        wardName: w.wardName,
        zoneLabel: w.zoneLabel,
        jurisdiction: w.jurisdiction,
        value: val,
        pm25: w.pm25,
        pm10: w.pm10,
        no2: w.no2,
        aqi: w.aqi,
        alertCount: w.alertCount,
        completenessPct: w.completenessPct,
        sensorCount: w.totalOutdoorSensors,
        coverageState: w.coverageState,
        classification: w.dataClassification,
        color,
      };
    }
    return out;
  }, [wardIntelQuery.data, wardMetric]);

  if (heatmapQuery.isLoading) return <LoadingState label="Initializing WebGL 3D atmospheric engine..." />;
  if (heatmapQuery.isError) return <ErrorState message={(heatmapQuery.error as Error).message} />;

  const hm = heatmapQuery.data;
  const scale = hm.scale;
  const windCurrent = windQuery.data?.current;

  const activeModeMeta = MODE_BUTTONS.find((b) => b.id === mode)!;

  return (
    <div className="bg-[#071320] text-slate-100 rounded-sm border border-slate-800 overflow-hidden flex flex-col">
      {/* Top 7-Mode 3D Studio Selector Bar */}
      <div className="px-3 py-2 bg-[#0B1C2E] border-b border-slate-800 flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <Box className="w-4 h-4 text-teal-400" />
          <span className="text-xs font-bold tracking-wider uppercase text-white">KULO 3D Atmospheric Engine</span>
          <DataStatusBadge
            status={hm.dataAvailable ? (sourceMode === 'EXTERNAL_CAMS' ? 'EXTERNAL' : 'DEMO') : 'UNAVAILABLE'}
            compact
          />
        </div>

        <div className="flex flex-wrap items-center gap-1">
          {MODE_BUTTONS.map((b) => (
            <button
              key={b.id}
              type="button"
              onClick={() => {
                setMode(b.id);
                setSearchParams({ mode: b.id }, { replace: true });
              }}
              className={`px-2.5 py-1 rounded-sm font-mono text-[10px] font-bold border transition-colors ${
                mode === b.id
                  ? 'bg-teal-600 text-white border-teal-400 shadow-sm'
                  : 'bg-slate-900/90 text-slate-300 border-slate-700 hover:bg-slate-800 hover:text-white'
              }`}
              title={b.tag}
            >
              [ {b.label} ]
            </button>
          ))}
        </div>
      </div>

      {/* Main 3-Column Dark Geospatial Studio */}
      <div className="grid grid-cols-1 lg:grid-cols-12 flex-1 min-h-0">
        {/* LEFT PANEL: Layers, Pollutant, Visualisation Controls */}
        <div className="lg:col-span-2 bg-[#0B1929] border-b lg:border-b-0 lg:border-r border-slate-800 p-3 space-y-3 text-xs overflow-y-auto max-h-[680px]">
          <div className="space-y-1.5">
            <label className="text-[10px] font-bold uppercase tracking-wider text-slate-400 block">Pollutant</label>
            <select
              aria-label="3D Pollutant"
              value={pollutant}
              onChange={(e) => setPollutant(e.target.value as HeatmapPollutant)}
              className="w-full bg-slate-900 border border-slate-700 rounded-sm px-2 py-1.5 font-mono text-xs text-white"
            >
              {POLLUTANTS.map((p) => (
                <option key={p} value={p}>{p.replace('_', '.')}</option>
              ))}
            </select>
          </div>

          <div className="space-y-1.5">
            <label className="text-[10px] font-bold uppercase tracking-wider text-slate-400 block">Data Classification</label>
            <select
              aria-label="Data Source"
              value={sourceMode}
              onChange={(e) => setSourceMode(e.target.value as any)}
              className="w-full bg-slate-900 border border-slate-700 rounded-sm px-2 py-1.5 text-[11px] text-slate-200"
            >
              <option value="COMBINED">Combined (Demo + CAMS)</option>
              <option value="EXTERNAL_CAMS">CAMS Grid (MODELLED)</option>
              <option value="DEMO">KULO Stations (DEMO)</option>
            </select>
          </div>

          <div className="space-y-1.5">
            <label className="text-[10px] font-bold uppercase tracking-wider text-slate-400 block">Basemap</label>
            <select
              aria-label="3D Basemap"
              value={basemap}
              onChange={(e) => setBasemap(e.target.value as Engine3DBasemap)}
              className="w-full bg-slate-900 border border-slate-700 rounded-sm px-2 py-1.5 text-[11px] text-slate-200"
            >
              <option value="dark">Dark Geospatial</option>
              <option value="satellite">Satellite</option>
              <option value="streets">Streets</option>
              <option value="light">Light</option>
            </select>
          </div>

          {mode === '3D_COLUMNS' && (
            <div className="space-y-1.5 border-t border-slate-800 pt-2">
              <label className="text-[10px] font-bold uppercase tracking-wider text-teal-400 block">Spatial Aggregation</label>
              <select
                value={spatialAgg}
                onChange={(e) => setSpatialAgg(e.target.value as any)}
                className="w-full bg-slate-900 border border-slate-700 rounded-sm px-2 py-1 text-[11px] text-slate-200"
              >
                <option value="POINT">Point Sensors &amp; Anchors</option>
                <option value="IDW_CELL">IDW Spatial Grid (152 cells)</option>
              </select>
              <div className="text-[10px] text-slate-400">Radius: {columnRadiusM} m</div>
              <input
                type="range"
                min={250}
                max={1200}
                step={50}
                value={columnRadiusM}
                onChange={(e) => setColumnRadiusM(Number(e.target.value))}
                className="w-full accent-teal-500"
              />
            </div>
          )}

          {mode === '3D_WARDS' && (
            <div className="space-y-1.5 border-t border-slate-800 pt-2">
              <label className="text-[10px] font-bold uppercase tracking-wider text-teal-400 block">Ward Height Metric</label>
              <select
                value={wardMetric}
                onChange={(e) => setWardMetric(e.target.value as any)}
                className="w-full bg-slate-900 border border-slate-700 rounded-sm px-2 py-1 text-[11px] text-slate-200"
              >
                <option value="PM2_5">PM2.5 (µg/m³)</option>
                <option value="PM10">PM10 (µg/m³)</option>
                <option value="NO2">NO2 (µg/m³)</option>
                <option value="AQI">Indian NAQI</option>
                <option value="ALERTS">Active Alert Count</option>
                <option value="COVERAGE">Monitoring Coverage %</option>
              </select>
            </div>
          )}

          {/* 3D Vertical Scale & Opacity Controls */}
          <div className="space-y-2 border-t border-slate-800 pt-2">
            <div className="text-[10px] font-bold uppercase tracking-wider text-slate-400 flex items-center gap-1">
              <Sliders className="w-3 h-3" />
              <span>3D Geometry Scale</span>
            </div>
            <div>
              <div className="flex justify-between text-[10px] text-slate-300 font-mono">
                <span>Vertical Scale</span>
                <span>{verticalScale.toFixed(2)}×</span>
              </div>
              <input
                type="range"
                min={0.4}
                max={2.6}
                step={0.15}
                value={verticalScale}
                onChange={(e) => setVerticalScale(Number(e.target.value))}
                className="w-full accent-teal-500"
              />
            </div>
            <div>
              <div className="flex justify-between text-[10px] text-slate-300 font-mono">
                <span>Min / Max Height</span>
                <span>{minHeightM}–{maxHeightM}m</span>
              </div>
              <input
                type="range"
                min={3000}
                max={14000}
                step={500}
                value={maxHeightM}
                onChange={(e) => setMaxHeightM(Number(e.target.value))}
                className="w-full accent-teal-500"
              />
            </div>
            <div>
              <div className="flex justify-between text-[10px] text-slate-300 font-mono">
                <span>{mode === 'VOLUMETRIC' || mode === 'ATMOSPHERE' ? 'Volume Opacity' : 'Layer Opacity'}</span>
                <span>{Math.round((mode === 'VOLUMETRIC' || mode === 'ATMOSPHERE' ? volumeOpacity : columnOpacity) * 100)}%</span>
              </div>
              <input
                type="range"
                min={0.2}
                max={1}
                step={0.05}
                value={mode === 'VOLUMETRIC' || mode === 'ATMOSPHERE' ? volumeOpacity : columnOpacity}
                onChange={(e) => {
                  const v = Number(e.target.value);
                  if (mode === 'VOLUMETRIC' || mode === 'ATMOSPHERE') setVolumeOpacity(v);
                  else setColumnOpacity(v);
                }}
                className="w-full accent-teal-500"
              />
            </div>
          </div>

          {/* Digital Twin Layer Visibility */}
          <div className="space-y-1.5 border-t border-slate-800 pt-2 text-[11px]">
            <div className="text-[10px] font-bold uppercase tracking-wider text-slate-400 flex items-center gap-1">
              <Layers className="w-3 h-3" />
              <span>3D Digital Twin Layers</span>
            </div>
            {[
              { label: '267 Ward Boundaries', val: showWardBoundaries, set: setShowWardBoundaries },
              { label: '3D Public Buildings', val: showBuildings3D, set: setShowBuildings3D },
              { label: 'Monitoring Stations', val: showStations, set: setShowStations },
              { label: 'Wind Particles', val: showWindParticles, set: setShowWindParticles },
              { label: '3D Wind Vectors', val: showWindVectors, set: setShowWindVectors },
              { label: 'Delhi Key Places', val: showPlaces, set: setShowPlaces },
            ].map((l) => (
              <label key={l.label} className="flex items-center gap-2 cursor-pointer text-slate-300 hover:text-white">
                <input type="checkbox" checked={l.val} onChange={(e) => l.set(e.target.checked)} className="accent-teal-500" />
                <span>{l.label}</span>
              </label>
            ))}
          </div>
        </div>

        {/* MAIN CANVAS: 3D WebGL Engine (~70%) */}
        <div className="lg:col-span-7 relative">
          {!hm.dataAvailable && (
            <div className="absolute top-14 inset-x-4 z-30 bg-amber-950/95 border border-amber-500 text-amber-100 px-3 py-2 rounded-sm text-xs flex items-center gap-2">
              <AlertTriangle className="w-4 h-4 text-amber-400 shrink-0" />
              <span>{hm.unavailableReason}</span>
            </div>
          )}

          <Atmospheric3DEngine
            mode={mode}
            basemap={basemap}
            pollutant={pollutant}
            unit={scale.unit}
            heightClass="h-[580px] lg:h-[640px]"
            verticalScale={verticalScale}
            minHeightM={minHeightM}
            maxHeightM={maxHeightM}
            columnRadiusM={columnRadiusM}
            columnOpacity={columnOpacity}
            volumeOpacity={volumeOpacity}
            altitudeMeters={altitudeMeters}
            activeVolumeStrata={activeVolumeStrata}
            wardMetric={wardMetric}
            showWardBoundaries={showWardBoundaries}
            showBuildings3D={showBuildings3D}
            showStations={showStations}
            showPlaces={showPlaces}
            showWindParticles={showWindParticles}
            showWindVectors={showWindVectors}
            windDensity={windDensity}
            windSpeedMult={windSpeedMult}
            columns={columns}
            wardDataMap={wardDataMap}
            plumes={dispersionQuery.data?.corridors ?? []}
            windVectors={windCurrent?.vectors ?? []}
            boundaryLayerHeightM={windCurrent?.avgBoundaryLayerHeightM ?? null}
            buildings={buildingsQuery.data?.buildings ?? []}
            stations={sensorsQuery.data?.sensors ?? []}
            selectedWardId={inspected?.wardId ?? null}
            onInspect={setInspected}
          />
        </div>

        {/* RIGHT PANEL: Active Mode Intelligence, Legend & Feature Inspector */}
        <div className="lg:col-span-3 bg-[#0B1929] border-t lg:border-t-0 lg:border-l border-slate-800 p-3 space-y-3 text-xs overflow-y-auto max-h-[680px]">
          <div className="p-2.5 bg-slate-900/90 border border-slate-700 rounded-sm space-y-1">
            <div className="text-[10px] font-mono uppercase text-teal-400 font-bold">Active Mode: {activeModeMeta.label}</div>
            <div className="text-[11px] text-slate-300">
              {mode === '2D_MAP' && 'Top-down geographic view across Delhi 267 ward units.'}
              {mode === '3D_COLUMNS' && `3D vertical concentration columns (${columns.length} ${spatialAgg === 'IDW_CELL' ? 'IDW cells' : 'stations/anchors'}).`}
              {mode === '3D_WARDS' && `3D extruded ward polygons sized by ${wardMetric}; unmonitored wards remain flat.`}
              {mode === 'VOLUMETRIC' && `Multi-altitude 3D voxel stack parameterized by Open-Meteo PBL (${windCurrent?.avgBoundaryLayerHeightM ?? '—'} m).`}
              {mode === 'ATMOSPHERE' && `Elevated atmospheric slice at ${altitudeMeters} m AGL (PBL-modelled attenuation).`}
              {mode === 'WIND_FLOW' && `Animated particle trajectories + 3D surface wind shafts from Open-Meteo 4×4 grid.`}
              {mode === 'DISPERSION' && `Level 2 3D indicative downwind plume cones driven by live wind bearing.`}
            </div>
          </div>

          {/* Scientific Integrity / Altitude Disclosure */}
          {(mode === 'VOLUMETRIC' || mode === 'ATMOSPHERE') && (
            <div className="p-2.5 bg-amber-950/60 border border-amber-700/70 rounded-sm text-[11px] text-amber-100 space-y-1">
              <div className="font-bold text-amber-300">Vertical Data Disclosure (MODELLED)</div>
              <p>
                Ground sensors only measure at street/rooftop level. Upper-altitude layers use exponential mixing attenuation inside the Open-Meteo Boundary Layer ({windCurrent?.avgBoundaryLayerHeightM ?? 650} m) rather than direct aircraft/lidar measurements.
              </p>
            </div>
          )}

          {/* Wind Profile when in WIND_FLOW or DISPERSION */}
          {(mode === 'WIND_FLOW' || mode === 'DISPERSION') && windCurrent && (
            <div className="p-2.5 bg-slate-900/90 border border-slate-700 rounded-sm space-y-1.5">
              <div className="text-[10px] font-bold uppercase text-sky-400 flex items-center gap-1">
                <Wind className="w-3.5 h-3.5" />
                <span>Surface Wind Field (10m AGL)</span>
              </div>
              <div className="grid grid-cols-2 gap-1.5 font-mono text-[11px]">
                <div>Speed: <strong>{windCurrent.avgSpeedKmh ?? '—'} km/h</strong></div>
                <div>Dir: <strong>{windCurrent.avgDirectionDeg ?? '—'}°</strong></div>
                <div>Gusts: <strong>{windCurrent.maxGustsKmh ?? '—'} km/h</strong></div>
                <div>BLH: <strong>{windCurrent.avgBoundaryLayerHeightM ?? '—'} m</strong></div>
              </div>
              {mode === 'WIND_FLOW' && (
                <div className="pt-1 space-y-1">
                  <div className="flex justify-between text-[10px] text-slate-400">
                    <span>Particles: {windDensity}</span>
                    <span>Speed: {windSpeedMult}×</span>
                  </div>
                  <input type="range" min={120} max={700} step={40} value={windDensity} onChange={(e) => setWindDensity(Number(e.target.value))} className="w-full accent-sky-500" />
                  <input type="range" min={0.4} max={2.5} step={0.1} value={windSpeedMult} onChange={(e) => setWindSpeedMult(Number(e.target.value))} className="w-full accent-sky-500" />
                </div>
              )}
            </div>
          )}

          {/* Concentration Scale Legend */}
          <div className="p-2.5 bg-slate-900/90 border border-slate-700 rounded-sm space-y-1.5">
            <div className="text-[10px] font-bold uppercase text-slate-400">
              {scale.label} ({scale.unit}) — {scale.referenceStandard}
            </div>
            <div className="space-y-1">
              {scale.bands.map((b: any) => (
                <div key={b.label} className="flex items-center justify-between text-[11px] font-mono">
                  <span className="inline-flex items-center gap-1.5">
                    <span className="w-3 h-3 rounded-sm inline-block" style={{ background: b.color }} />
                    {b.label}
                  </span>
                  <span className="text-slate-300">
                    {b.min}
                    {b.max !== null ? `–${b.max}` : '+'} {scale.unit}
                  </span>
                </div>
              ))}
            </div>
          </div>

          {/* Inspected 3D Feature Panel */}
          <div className="p-2.5 bg-slate-900/90 border border-slate-700 rounded-sm space-y-2">
            <div className="text-[10px] font-bold uppercase text-slate-400">Inspected 3D Feature</div>
            {inspected ? (
              <div className="space-y-1.5">
                <div className="flex items-center justify-between gap-1">
                  <span className="font-mono text-[10px] px-1.5 py-0.5 bg-teal-900/70 text-teal-200 border border-teal-700 rounded-sm">
                    {inspected.classification}
                  </span>
                  <span className="font-mono text-[10px] text-slate-400">{inspected.confidence}</span>
                </div>
                <div className="font-bold text-white text-sm leading-snug">{inspected.title}</div>
                <div className="text-[11px] text-slate-400">{inspected.subtitle}</div>
                <div className="font-mono text-base font-bold text-teal-300">{inspected.valueText}</div>
                <div className="text-[10px] text-slate-400">Source: {inspected.source}</div>
                <div className="text-[10px] text-slate-400">Obs: {inspected.timestamp}</div>
                <div className="border-t border-slate-800 pt-1.5 space-y-1">
                  {inspected.details.map((d) => (
                    <div key={d.label} className="flex justify-between text-[11px] gap-2">
                      <span className="text-slate-400">{d.label}:</span>
                      <span className="font-mono text-slate-200 text-right">{d.value}</span>
                    </div>
                  ))}
                </div>
                {inspected.wardId && (
                  <Link
                    to={`/app/wards/${inspected.wardId}`}
                    className="mt-1 block text-center py-1 bg-teal-700 hover:bg-teal-600 text-white rounded-sm font-semibold text-[11px]"
                  >
                    Open Full Ward Profile →
                  </Link>
                )}
              </div>
            ) : (
              <div className="text-[11px] text-slate-400">
                Click any 3D column, extruded ward, volumetric voxel, plume cone, or station beacon on the canvas to inspect its telemetry and classification.
              </div>
            )}
          </div>
        </div>
      </div>

      {/* BOTTOM CONTROL BAR: Historical Playback + Altitude Slider */}
      <div className="px-3 py-2 bg-[#0B1C2E] border-t border-slate-800 flex flex-wrap items-center justify-between gap-3 text-xs">
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setIsPlaying((v) => !v)}
            className="inline-flex items-center gap-1 px-2.5 py-1 bg-teal-700 hover:bg-teal-600 text-white rounded-sm font-semibold text-[11px]"
          >
            {isPlaying ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
            <span>{isPlaying ? 'Pause' : 'Play 24h'}</span>
          </button>
          <button
            type="button"
            onClick={() => setHoursBack((h) => Math.min(24, h + 1))}
            className="p-1 bg-slate-900 border border-slate-700 rounded-sm hover:bg-slate-800"
            title="Step back 1 hour"
          >
            <SkipBack className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={() => setHoursBack((h) => Math.max(0, h - 1))}
            className="p-1 bg-slate-900 border border-slate-700 rounded-sm hover:bg-slate-800"
            title="Step forward 1 hour"
          >
            <SkipForward className="w-3.5 h-3.5" />
          </button>
          <input
            type="range"
            min={0}
            max={24}
            value={24 - hoursBack}
            onChange={(e) => setHoursBack(24 - Number(e.target.value))}
            className="w-40 accent-teal-500"
          />
          <span className="font-mono text-[11px] text-teal-300">
            {hoursBack === 0 ? 'CURRENT' : `-${hoursBack}h (${hm.timestamp.slice(11, 16)} UTC)`}
          </span>
          <select
            aria-label="Playback speed"
            value={playbackSpeedMs}
            onChange={(e) => setPlaybackSpeedMs(Number(e.target.value))}
            className="bg-slate-900 border border-slate-700 rounded-sm px-1.5 py-0.5 text-[10px] font-mono text-slate-300"
          >
            <option value={2000}>0.5×</option>
            <option value={1400}>1×</option>
            <option value={700}>2×</option>
          </select>
        </div>

        {/* Altitude Slice or Volumetric Strata Controls */}
        {mode === 'ATMOSPHERE' && (
          <div className="flex flex-wrap items-center gap-1.5 font-mono text-[11px]">
            <span className="text-slate-400">Altitude:</span>
            {ALTITUDE_PRESETS.map((alt) => (
              <button
                key={alt}
                type="button"
                onClick={() => setAltitudeMeters(alt)}
                className={`px-2 py-0.5 rounded-sm border ${
                  altitudeMeters === alt ? 'bg-teal-700 border-teal-500 text-white' : 'bg-slate-900 border-slate-700 text-slate-300'
                }`}
              >
                {alt === 0 ? 'Ground' : `${alt}m`}
              </button>
            ))}
            <input
              type="range"
              min={0}
              max={1200}
              step={25}
              value={altitudeMeters}
              onChange={(e) => setAltitudeMeters(Number(e.target.value))}
              className="w-28 accent-teal-500"
            />
            <span className="text-teal-300 font-bold">{altitudeMeters}m</span>
          </div>
        )}

        {mode === 'VOLUMETRIC' && (
          <div className="flex flex-wrap items-center gap-2 font-mono text-[10px]">
            <span className="text-slate-400">Strata:</span>
            {[
              { idx: 0, label: '0–300m' },
              { idx: 1, label: '300–700m' },
              { idx: 2, label: '700–1200m' },
              { idx: 3, label: '1200–2000m' },
            ].map((s) => (
              <label key={s.idx} className="inline-flex items-center gap-1 cursor-pointer text-slate-200">
                <input
                  type="checkbox"
                  checked={activeVolumeStrata.includes(s.idx)}
                  onChange={(e) =>
                    setActiveVolumeStrata((prev) =>
                      e.target.checked ? [...prev, s.idx].sort() : prev.filter((x) => x !== s.idx)
                    )
                  }
                  className="accent-teal-500"
                />
                <span>{s.label}</span>
              </label>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
