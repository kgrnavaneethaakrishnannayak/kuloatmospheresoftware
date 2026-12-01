import React, { useEffect, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Compass, Pause, Play, SkipBack, SkipForward, Wind } from 'lucide-react';
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { useAppStore } from '../store/useAppStore';
import { apiFetch } from '../lib/api';
import { DEFAULT_DELHI_LAYERS, DelhiMapCanvas } from '../components/DelhiMapCanvas';
import { DataStatusBadge, ErrorState, LoadingState } from '../components/StatusBadges';

export function WindPage() {
  const { activeCityId } = useAppStore();
  const [particlesEnabled, setParticlesEnabled] = useState(true);
  const [vectorsEnabled, setVectorsEnabled] = useState(true);
  const [density, setDensity] = useState(300);
  const [speedMult, setSpeedMult] = useState(1.1);
  const [opacity, setOpacity] = useState(0.85);
  const [frameIdx, setFrameIdx] = useState<number | null>(null);
  const [playing, setPlaying] = useState(false);

  const windQuery = useQuery({
    queryKey: ['atmospheric-wind', activeCityId],
    queryFn: () => apiFetch<any>(`/atmospheric/wind?cityId=${activeCityId}`),
    refetchInterval: 300_000,
  });

  const frames = windQuery.data?.frames ?? [];

  // Default frame index to closest current hour
  useEffect(() => {
    if (frames.length > 0 && frameIdx === null) {
      const idx = frames.findIndex((f: any) => f.isForecast);
      setFrameIdx(idx > 0 ? idx - 1 : 0);
    }
  }, [frames, frameIdx]);

  useEffect(() => {
    if (!playing || frames.length === 0) return;
    const id = setInterval(() => {
      setFrameIdx((prev) => {
        const cur = prev ?? 0;
        return cur + 1 >= frames.length ? 0 : cur + 1;
      });
    }, 850);
    return () => clearInterval(id);
  }, [playing, frames.length]);

  if (windQuery.isLoading) return <LoadingState label="Loading 4×4 Delhi wind vector field & boundary-layer meteorology..." />;
  if (windQuery.isError) return <ErrorState message={(windQuery.error as Error).message} />;

  const w = windQuery.data;
  const activeFrame = frameIdx !== null && frames[frameIdx] ? frames[frameIdx] : null;
  const activeVectors = activeFrame ? activeFrame.vectors : w.current.vectors;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <div className="flex items-center gap-2">
            <h1 className="text-base font-bold text-slate-900">Wind Flow &amp; Atmospheric Meteorology</h1>
            <DataStatusBadge status={w.status} compact />
            {activeFrame && (
              <span className={`font-mono text-[10px] px-1.5 py-0.5 border rounded-sm font-semibold ${
                activeFrame.isForecast ? 'bg-indigo-50 text-indigo-800 border-indigo-200' : 'bg-sky-50 text-sky-900 border-sky-200'
              }`}>
                {activeFrame.classification}
              </span>
            )}
          </div>
          <p className="text-xs text-slate-500 mt-0.5">
            {w.resolutionNote}
          </p>
        </div>
      </div>

      {/* Meteorological Variable Strip */}
      <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-7 gap-2.5 text-xs">
        <div className="kulo-panel p-2.5">
          <div className="text-[10px] text-slate-500 uppercase font-semibold">Wind Speed</div>
          <div className="font-mono font-bold text-base text-slate-900 mt-0.5">
            {activeFrame ? activeFrame.avgSpeedKmh : w.current.avgSpeedKmh ?? '—'} <span className="text-[10px] font-normal">km/h</span>
          </div>
        </div>
        <div className="kulo-panel p-2.5">
          <div className="text-[10px] text-slate-500 uppercase font-semibold">From Direction</div>
          <div className="font-mono font-bold text-base text-slate-900 mt-0.5">
            {activeFrame ? activeFrame.avgDirectionDeg : w.current.avgDirectionDeg ?? '—'}°
          </div>
        </div>
        <div className="kulo-panel p-2.5">
          <div className="text-[10px] text-slate-500 uppercase font-semibold">Wind Gusts</div>
          <div className="font-mono font-bold text-base text-slate-900 mt-0.5">
            {activeFrame ? activeFrame.maxGustsKmh : w.current.maxGustsKmh ?? '—'} <span className="text-[10px] font-normal">km/h</span>
          </div>
        </div>
        <div className="kulo-panel p-2.5">
          <div className="text-[10px] text-slate-500 uppercase font-semibold">Boundary Layer</div>
          <div className="font-mono font-bold text-base text-slate-900 mt-0.5">
            {activeFrame ? activeFrame.avgBoundaryLayerHeightM : w.current.avgBoundaryLayerHeightM ?? '—'} <span className="text-[10px] font-normal">m</span>
          </div>
        </div>
        <div className="kulo-panel p-2.5">
          <div className="text-[10px] text-slate-500 uppercase font-semibold">Temperature</div>
          <div className="font-mono font-bold text-base text-slate-900 mt-0.5">
            {w.current.avgTemperatureC ?? '—'} <span className="text-[10px] font-normal">°C</span>
          </div>
        </div>
        <div className="kulo-panel p-2.5">
          <div className="text-[10px] text-slate-500 uppercase font-semibold">Humidity / Rain</div>
          <div className="font-mono font-bold text-base text-slate-900 mt-0.5">
            {w.current.avgHumidityPct ?? '—'}% <span className="text-[10px] font-normal">/ {w.current.precipitationMm ?? 0}mm</span>
          </div>
        </div>
        <div className="kulo-panel p-2.5">
          <div className="text-[10px] text-slate-500 uppercase font-semibold">Surface Pressure</div>
          <div className="font-mono font-bold text-base text-slate-900 mt-0.5">
            {w.current.avgPressureHpa ?? '—'} <span className="text-[10px] font-normal">hPa</span>
          </div>
        </div>
      </div>

      {/* Particle Controls + Time Playback */}
      <div className="kulo-panel p-3 flex flex-wrap items-center justify-between gap-3 text-xs">
        <div className="flex flex-wrap items-center gap-3">
          <label className="inline-flex items-center gap-1.5 cursor-pointer font-medium">
            <input type="checkbox" checked={particlesEnabled} onChange={(e) => setParticlesEnabled(e.target.checked)} />
            <span>Animated Particles</span>
          </label>
          <label className="inline-flex items-center gap-1.5 cursor-pointer font-medium">
            <input type="checkbox" checked={vectorsEnabled} onChange={(e) => setVectorsEnabled(e.target.checked)} />
            <span>Vector Arrows</span>
          </label>
          <label className="flex items-center gap-1.5">
            <span>Density ({density})</span>
            <input type="range" min="100" max="600" step="50" value={density} onChange={(e) => setDensity(Number(e.target.value))} />
          </label>
          <label className="flex items-center gap-1.5">
            <span>Speed ({speedMult.toFixed(1)}×)</span>
            <input type="range" min="0.5" max="2.5" step="0.2" value={speedMult} onChange={(e) => setSpeedMult(Number(e.target.value))} />
          </label>
          <label className="flex items-center gap-1.5">
            <span>Opacity</span>
            <input type="range" min="0.2" max="1" step="0.1" value={opacity} onChange={(e) => setOpacity(Number(e.target.value))} />
          </label>
        </div>

        {frames.length > 0 && (
          <div className="flex flex-wrap items-center gap-2">
            <button onClick={() => setFrameIdx((i) => Math.max(0, (i ?? 0) - 1))} className="p-1 border border-kulo-border rounded-sm bg-white" aria-label="Step backward">
              <SkipBack className="w-3.5 h-3.5" />
            </button>
            <button onClick={() => setPlaying((p) => !p)} className="px-2.5 py-1 bg-kulo-navy text-white rounded-sm inline-flex items-center gap-1 font-medium">
              {playing ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
              <span>{playing ? 'Pause' : 'Play 72h'}</span>
            </button>
            <button onClick={() => setFrameIdx((i) => Math.min(frames.length - 1, (i ?? 0) + 1))} className="p-1 border border-kulo-border rounded-sm bg-white" aria-label="Step forward">
              <SkipForward className="w-3.5 h-3.5" />
            </button>
            <input
              type="range"
              min="0"
              max={frames.length - 1}
              value={frameIdx ?? 0}
              onChange={(e) => setFrameIdx(Number(e.target.value))}
              className="w-36"
            />
            <span className="font-mono text-[11px] text-slate-700">
              {activeFrame?.timestamp.slice(0, 16).replace('T', ' ')} UTC
            </span>
          </div>
        )}
      </div>

      {/* Wind Flow Map + 16-Sector Wind Rose */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-4">
        <div className="xl:col-span-8 kulo-panel overflow-hidden">
          <div className="kulo-panel-header">
            <span className="text-xs font-semibold text-slate-800 flex items-center gap-1.5">
              <Wind className="w-3.5 h-3.5 text-cyan-700" />
              Animated 4×4 Delhi Wind Vector Field
            </span>
            <span className="text-[10px] text-slate-500">{w.attribution}</span>
          </div>
          <DelhiMapCanvas
            mode="operations"
            heightClass="h-[540px]"
            windVectors={activeVectors}
            windParticlesEnabled={particlesEnabled}
            windVectorsEnabled={vectorsEnabled}
            windDensity={density}
            windSpeedMult={speedMult}
            windOpacity={opacity}
            layers={{
              ...DEFAULT_DELHI_LAYERS,
              externalLiveAq: false,
              outdoorSensors: false,
              indoorBuildings: false,
              pollutionChoropleth: false,
            }}
          />
        </div>

        <div className="xl:col-span-4 space-y-4">
          <div className="kulo-panel p-4">
            <div className="flex items-center justify-between mb-2">
              <span className="text-xs font-semibold text-slate-800 flex items-center gap-1.5">
                <Compass className="w-3.5 h-3.5 text-kulo-navy" />
                24-Hour Wind Rose (16 Sectors)
              </span>
              <span className="font-mono text-[10px] text-slate-500">From-Direction %</span>
            </div>
            <div className="h-56">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={w.windRose24h}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                  <XAxis dataKey="sector" tick={{ fontSize: 9 }} />
                  <YAxis tick={{ fontSize: 10 }} width={28} />
                  <Tooltip />
                  <Bar dataKey="pct" name="Frequency (%)" fill="#0891B2" />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </div>

          <div className="kulo-panel overflow-hidden max-h-[265px] flex flex-col">
            <div className="kulo-panel-header">
              <span className="text-xs font-semibold text-slate-800">Grid Vector Samples (16 Points)</span>
            </div>
            <div className="overflow-y-auto">
              <table className="kulo-table">
                <thead>
                  <tr>
                    <th>Grid</th>
                    <th>Speed</th>
                    <th>From</th>
                    <th>BLH</th>
                  </tr>
                </thead>
                <tbody>
                  {activeVectors.map((v: any) => (
                    <tr key={v.id}>
                      <td className="font-mono text-[10px]">{v.lat.toFixed(2)}, {v.lng.toFixed(2)}</td>
                      <td className="font-mono font-semibold">{v.windSpeedKmh} km/h</td>
                      <td className="font-mono">{v.windDirectionDeg}°</td>
                      <td className="font-mono">{v.boundaryLayerHeightM ?? '—'} m</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
