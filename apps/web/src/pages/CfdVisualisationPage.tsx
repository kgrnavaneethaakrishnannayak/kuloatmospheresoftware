import React, { useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Activity, Compass, Flame, Sliders, Wind } from 'lucide-react';
import { useAppStore } from '../store/useAppStore';
import { apiFetch } from '../lib/api';
import { CommandPageHeader, OperationalKpiCell } from '../components/CommandUI';
import { ErrorState, LoadingState } from '../components/StatusBadges';
import {
  CfdFlowEngine,
  type CfdLayerMode,
  type CfdSourceNode,
  type StabilityClass,
} from '../components/CfdFlowEngine';

export function CfdVisualisationPage() {
  const { activeCityId } = useAppStore();
  const [layerMode, setLayerMode] = useState<CfdLayerMode>('STREAMLINES_CONC');
  const [stabilityClass, setStabilityClass] = useState<StabilityClass>('E');
  const [useLiveWind, setUseLiveWind] = useState(true);
  const [customSpeedKmh, setCustomSpeedKmh] = useState(6.5);
  const [customFromDeg, setCustomFromDeg] = useState(295);
  const [customBlhM, setCustomBlhM] = useState(450);
  const [selectedSourceId, setSelectedSourceId] = useState<string | null>(null);

  const windQuery = useQuery({
    queryKey: ['cfd-wind', activeCityId],
    queryFn: () => apiFetch<any>(`/atmospheric/wind?cityId=${activeCityId}`),
  });

  const wiQuery = useQuery({
    queryKey: ['cfd-wards', activeCityId],
    queryFn: () => apiFetch<any>(`/ward-intelligence/overview?cityId=${activeCityId}`),
  });

  const sources: CfdSourceNode[] = useMemo(() => {
    const wards: any[] = wiQuery.data?.wards ?? [];
    return [...wards]
      .filter((w) => w.pm25 !== null && w.centroidLat && w.centroidLng)
      .sort((a, b) => (b.pm25 ?? 0) - (a.pm25 ?? 0))
      .slice(0, 10)
      .map((w) => ({
        id: w.wardId,
        name: `${w.wardName} (${w.wardNumber})`,
        lat: Number(w.centroidLat),
        lng: Number(w.centroidLng),
        emissionStrength: Number(w.pm25),
      }));
  }, [wiQuery.data]);

  if (windQuery.isLoading || wiQuery.isLoading) {
    return <LoadingState label="Initializing Eulerian CFD wind & dispersion solver..." />;
  }
  if (windQuery.isError) return <ErrorState message={(windQuery.error as Error).message} />;
  if (wiQuery.isError) return <ErrorState message={(wiQuery.error as Error).message} />;

  const liveSpeed = Number(windQuery.data?.current?.avgSpeedKmh ?? 6.5);
  const liveDir = Number(windQuery.data?.current?.avgDirectionDeg ?? 295);
  const liveBlh = Number(windQuery.data?.current?.avgBoundaryLayerHeightM ?? 650);

  const activeSpeed = useLiveWind ? liveSpeed : customSpeedKmh;
  const activeDir = useLiveWind ? liveDir : customFromDeg;
  const activeBlh = useLiveWind ? liveBlh : customBlhM;
  const downwindDeg = (activeDir + 180) % 360;
  const ventilationCoeff = Math.round((activeSpeed / 3.6) * activeBlh);

  const activeSource = sources.find((s) => s.id === selectedSourceId) ?? sources[0] ?? null;

  return (
    <div className="space-y-4">
      <CommandPageHeader
        title="CFD Atmospheric Flow & Plume Visualisation"
        subtitle="Eulerian velocity field, RK2 streamlines, urban canopy vorticity/stagnation curl, and vertical boundary-layer dispersion cross-section"
        status={windQuery.data?.status === 'LIVE' ? 'LIVE' : 'DEMO'}
        rightSlot={
          <div className="flex flex-wrap items-center gap-2 text-xs">
            <select
              aria-label="CFD Layer Mode"
              value={layerMode}
              onChange={(e) => setLayerMode(e.target.value as CfdLayerMode)}
              className="border border-[#D8E0E8] bg-white rounded-sm px-2.5 py-1 font-semibold text-[#0B2239]"
            >
              <option value="STREAMLINES_CONC">Streamlines + Plume Concentration</option>
              <option value="VELOCITY_FIELD">Velocity Magnitude |V| &amp; Vectors</option>
              <option value="VORTICITY_EDDY">Vorticity (Curl) &amp; Stagnation Traps</option>
            </select>

            <select
              aria-label="Pasquill Stability Class"
              value={stabilityClass}
              onChange={(e) => setStabilityClass(e.target.value as StabilityClass)}
              className="border border-[#D8E0E8] bg-white rounded-sm px-2.5 py-1 text-[#0B2239]"
            >
              <option value="A">Stability A (Unstable)</option>
              <option value="C">Stability C (Slightly Unstable)</option>
              <option value="D">Stability D (Neutral)</option>
              <option value="E">Stability E (Slightly Stable)</option>
              <option value="F">Stability F (Inversion Trap)</option>
            </select>
          </div>
        }
      />

      {/* CFD KPI Strip */}
      <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-6 gap-2">
        <OperationalKpiCell label="10m Wind Speed" value={activeSpeed.toFixed(1)} unit="km/h" freshness={useLiveWind ? 'Live Meteo' : 'Scenario'} tone={activeSpeed < 6 ? 'amber' : 'teal'} />
        <OperationalKpiCell label="Wind From → Downwind" value={`${Math.round(activeDir)}° → ${Math.round(downwindDeg)}°`} unit="deg" freshness="Meteorological" />
        <OperationalKpiCell label="Boundary Layer (BLH)" value={Math.round(activeBlh)} unit="m" freshness="Mixing cap" tone={activeBlh < 400 ? 'red' : 'default'} />
        <OperationalKpiCell label="Ventilation Coeff" value={ventilationCoeff} unit="m²/s" freshness={ventilationCoeff < 1500 ? 'Poor dispersion' : 'Adequate'} tone={ventilationCoeff < 1500 ? 'red' : 'teal'} />
        <OperationalKpiCell label="Active Hotspots" value={sources.length} unit="wards" freshness="Top PM2.5 nodes" />
        <OperationalKpiCell label="Stability Regime" value={`Class ${stabilityClass}`} unit="" freshness={stabilityClass === 'F' ? 'Severe trapping' : 'Pasquill-Gifford'} tone={stabilityClass === 'F' || stabilityClass === 'E' ? 'amber' : 'teal'} />
      </div>

      {/* Main CFD Viewport + Scenario & Hotspot Sidebar */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-4">
        <div className="xl:col-span-9">
          <CfdFlowEngine
            windSpeedKmh={activeSpeed}
            windFromDeg={activeDir}
            boundaryLayerHeightM={activeBlh}
            stabilityClass={stabilityClass}
            layerMode={layerMode}
            sources={sources}
            selectedSourceId={activeSource?.id ?? null}
            onSelectSource={(id) => setSelectedSourceId(id)}
          />
        </div>

        <div className="xl:col-span-3 space-y-4">
          {/* Scenario Controls */}
          <div className="kulo-panel overflow-hidden">
            <div className="kulo-panel-header">
              <span className="text-xs font-bold text-[#0B2239] uppercase flex items-center gap-1.5">
                <Sliders className="w-3.5 h-3.5 text-teal-700" />
                <span>CFD Boundary Conditions</span>
              </span>
            </div>
            <div className="p-3.5 space-y-3 text-xs">
              <label className="flex items-center justify-between gap-2 cursor-pointer font-semibold text-slate-800">
                <span>Use Live Wind &amp; BLH</span>
                <input
                  type="checkbox"
                  checked={useLiveWind}
                  onChange={(e) => setUseLiveWind(e.target.checked)}
                  className="accent-teal-700"
                />
              </label>

              <div className={useLiveWind ? 'opacity-50 pointer-events-none space-y-2.5' : 'space-y-2.5'}>
                <label className="block">
                  <div className="flex justify-between text-[11px] mb-0.5">
                    <span className="flex items-center gap-1"><Wind className="w-3 h-3" /> Wind Speed</span>
                    <span className="font-mono font-bold">{customSpeedKmh} km/h</span>
                  </div>
                  <input
                    type="range"
                    min={2}
                    max={35}
                    step={0.5}
                    value={customSpeedKmh}
                    onChange={(e) => setCustomSpeedKmh(Number(e.target.value))}
                    className="w-full accent-teal-700"
                  />
                </label>

                <label className="block">
                  <div className="flex justify-between text-[11px] mb-0.5">
                    <span className="flex items-center gap-1"><Compass className="w-3 h-3" /> Wind From Bearing</span>
                    <span className="font-mono font-bold">{customFromDeg}°</span>
                  </div>
                  <input
                    type="range"
                    min={0}
                    max={355}
                    step={5}
                    value={customFromDeg}
                    onChange={(e) => setCustomFromDeg(Number(e.target.value))}
                    className="w-full accent-teal-700"
                  />
                </label>

                <label className="block">
                  <div className="flex justify-between text-[11px] mb-0.5">
                    <span className="flex items-center gap-1"><Activity className="w-3 h-3" /> Mixing Height (BLH)</span>
                    <span className="font-mono font-bold">{customBlhM} m</span>
                  </div>
                  <input
                    type="range"
                    min={180}
                    max={1150}
                    step={25}
                    value={customBlhM}
                    onChange={(e) => setCustomBlhM(Number(e.target.value))}
                    className="w-full accent-teal-700"
                  />
                </label>
              </div>
            </div>
          </div>

          {/* Emission Hotspots */}
          <div className="kulo-panel overflow-hidden">
            <div className="kulo-panel-header">
              <span className="text-xs font-bold text-[#0B2239] uppercase flex items-center gap-1.5">
                <Flame className="w-3.5 h-3.5 text-orange-600" />
                <span>CFD Plume Sources ({sources.length})</span>
              </span>
            </div>
            <div className="divide-y divide-slate-100 max-h-[340px] overflow-y-auto">
              {sources.map((s) => (
                <button
                  key={s.id}
                  type="button"
                  onClick={() => setSelectedSourceId(s.id)}
                  className={`w-full px-3 py-2 text-left text-xs flex items-center justify-between hover:bg-slate-50 ${
                    activeSource?.id === s.id ? 'bg-sky-50 border-l-2 border-l-sky-600' : ''
                  }`}
                >
                  <span className="font-semibold text-slate-800 truncate pr-2">{s.name}</span>
                  <span className="font-mono font-bold text-orange-700 shrink-0">{s.emissionStrength} µg/m³</span>
                </button>
              ))}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
