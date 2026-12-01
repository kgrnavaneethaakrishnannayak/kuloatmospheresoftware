import React, { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { AlertCircle, Compass, Info, Layers, Navigation } from 'lucide-react';
import type { DispersionLevel, HeatmapPollutant } from '@kulo/shared';
import { useAppStore } from '../store/useAppStore';
import { apiFetch } from '../lib/api';
import { DEFAULT_DELHI_LAYERS, DelhiMapCanvas } from '../components/DelhiMapCanvas';
import { DataStatusBadge, ErrorState, LoadingState } from '../components/StatusBadges';

export function DispersionPage() {
  const { activeCityId, openDrawer } = useAppStore();
  const [level, setLevel] = useState<DispersionLevel>('INDICATIVE');
  const [pollutant, setPollutant] = useState<HeatmapPollutant>('PM2_5');
  const [sourceMode, setSourceMode] = useState<'COMBINED' | 'EXTERNAL_CAMS' | 'DEMO'>('COMBINED');
  const [selectedCorridor, setSelectedCorridor] = useState<any | null>(null);

  const dispQuery = useQuery({
    queryKey: ['atmospheric-dispersion', activeCityId, level, pollutant, sourceMode],
    queryFn: () =>
      apiFetch<any>(
        `/atmospheric/dispersion?cityId=${activeCityId}&level=${level}&pollutant=${pollutant}&sourceMode=${sourceMode}`
      ),
  });

  const windQuery = useQuery({
    queryKey: ['dispersion-wind', activeCityId],
    queryFn: () => apiFetch<any>(`/atmospheric/wind?cityId=${activeCityId}`),
  });

  if (dispQuery.isLoading) return <LoadingState label="Evaluating pollution dispersion corridors & wind alignment..." />;
  if (dispQuery.isError) return <ErrorState message={(dispQuery.error as Error).message} />;

  const d = dispQuery.data;
  const windVectors = windQuery.data?.current?.vectors ?? [];

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <div className="flex items-center gap-2">
            <h1 className="text-base font-bold text-slate-900">Wind-Driven Pollution Dispersion Intelligence</h1>
            <DataStatusBadge status={d.windStatus === 'LIVE' ? 'LIVE' : 'UNAVAILABLE'} compact />
          </div>
          <p className="text-xs text-slate-500 mt-0.5">{d.levelDescription}</p>
        </div>

        <div className="flex flex-wrap items-center gap-2 text-xs">
          <select
            aria-label="Dispersion pollutant"
            value={pollutant}
            onChange={(e) => setPollutant(e.target.value as HeatmapPollutant)}
            className="border border-kulo-border rounded-sm px-2.5 py-1.5 bg-white font-semibold"
          >
            <option value="PM2_5">PM2.5</option>
            <option value="PM10">PM10</option>
            <option value="NO2">NO2</option>
            <option value="O3">O3</option>
            <option value="AQI">Indian NAQI</option>
          </select>

          <select
            aria-label="Dispersion source"
            value={sourceMode}
            onChange={(e) => setSourceMode(e.target.value as any)}
            className="border border-kulo-border rounded-sm px-2.5 py-1.5 bg-white"
          >
            <option value="COMBINED">Combined (Demo + CAMS)</option>
            <option value="EXTERNAL_CAMS">External CAMS Only</option>
            <option value="DEMO">Demo Nodes Only</option>
          </select>
        </div>
      </div>

      {/* 3-Level Analytical Selector */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-3 text-xs">
        {(
          [
            {
              key: 'OBSERVATIONAL',
              title: 'Level 1: Observational Overlay',
              desc: 'Actual/demo concentrations alongside live 10m wind vectors without plume projection.',
            },
            {
              key: 'INDICATIVE',
              title: 'Level 2: Indicative Dispersion Analysis',
              desc: 'Downwind directional sectors & potentially exposed wards with explicit assumptions.',
            },
            {
              key: 'MODELLED',
              title: 'Level 3: Atmospheric Dispersion Model',
              desc: 'Extensible HYSPLIT / AERMOD solver architecture (requires meteorological + emissions inputs).',
            },
          ] as const
        ).map((item) => (
          <button
            key={item.key}
            onClick={() => setLevel(item.key)}
            className={`text-left p-3 rounded-sm border transition-colors ${
              level === item.key
                ? 'bg-kulo-navy text-white border-kulo-navy'
                : 'bg-white text-slate-800 border-kulo-border hover:bg-slate-50'
            }`}
          >
            <div className="font-bold flex items-center gap-1.5">
              <Layers className="w-3.5 h-3.5" />
              <span>{item.title}</span>
            </div>
            <p className={`text-[11px] mt-1 ${level === item.key ? 'text-slate-200' : 'text-slate-500'}`}>
              {item.desc}
            </p>
          </button>
        ))}
      </div>

      {level === 'MODELLED' ? (
        <div className="kulo-panel p-5 space-y-3 text-xs">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-bold text-slate-900">Level 3 Atmospheric Dispersion Architecture (HYSPLIT / AERMOD)</h2>
            <DataStatusBadge status="UNAVAILABLE" />
          </div>
          <p className="text-slate-600">{d.level3Architecture.note}</p>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4 pt-2">
            <div className="p-3 bg-slate-50 border border-slate-200 rounded-sm space-y-1.5">
              <div className="font-semibold text-slate-800">Supported External Solvers</div>
              <ul className="list-disc pl-4 text-slate-600 space-y-0.5">
                {d.level3Architecture.supportedEngines.map((e: string) => (
                  <li key={e}>{e}</li>
                ))}
              </ul>
              <div className="font-semibold text-slate-800 pt-2">Mandatory Audit Metadata</div>
              <div className="font-mono text-[11px] text-slate-600">{d.level3Architecture.auditFields.join(' · ')}</div>
            </div>
            <div className="p-3 bg-slate-50 border border-slate-200 rounded-sm space-y-1.5">
              <div className="font-semibold text-slate-800">Required Physical Inputs</div>
              <ul className="list-disc pl-4 text-slate-600 space-y-0.5">
                {d.level3Architecture.requiredInputs.map((inp: string) => (
                  <li key={inp}>{inp}</li>
                ))}
              </ul>
            </div>
          </div>
        </div>
      ) : (
        <div className="grid grid-cols-1 xl:grid-cols-12 gap-4">
          <div className="xl:col-span-8 kulo-panel overflow-hidden">
            <div className="kulo-panel-header">
              <span className="text-xs font-semibold text-slate-800 flex items-center gap-1.5">
                <Navigation className="w-3.5 h-3.5 text-orange-600" />
                {level === 'INDICATIVE'
                  ? `Downwind Exposure Corridors (${d.corridors.length} hotspots ≥ ${d.thresholdUsed} ${d.unit})`
                  : `Hotspot Concentrations & Wind Vectors (${d.hotspots.length} elevated points)`}
              </span>
              <span className="font-mono text-[10px] text-slate-500">
                Wind: {d.avgWindSpeedKmh ?? '—'} km/h from {d.avgWindDirectionDeg ?? '—'}° · BLH {d.avgBoundaryLayerHeightM ?? '—'}m
              </span>
            </div>

            <DelhiMapCanvas
              mode="operations"
              heightClass="h-[540px]"
              windVectors={windVectors}
              windParticlesEnabled={true}
              windVectorsEnabled={true}
              dispersionCorridors={level === 'INDICATIVE' ? d.corridors : []}
              heatmapMode="POINT"
              heatmapPoints={d.hotspots}
              layers={{
                ...DEFAULT_DELHI_LAYERS,
                externalLiveAq: false,
                indoorBuildings: false,
              }}
              onSelectWard={(id) => openDrawer({ type: 'ward', id })}
              onSelectCorridor={(c) => setSelectedCorridor(c)}
            />
          </div>

          <div className="xl:col-span-4 space-y-4">
            <div className="kulo-panel p-3.5 bg-amber-50/70 border-amber-200 text-xs text-amber-950 flex items-start gap-2">
              <AlertCircle className="w-4 h-4 text-amber-700 shrink-0 mt-0.5" />
              <div>
                <strong>Scientific Caveat:</strong> {d.levelDescription}
              </div>
            </div>

            {selectedCorridor && (
              <div className="kulo-panel p-3.5 text-xs space-y-2 border-orange-300">
                <div className="font-bold text-slate-900">{selectedCorridor.originName}</div>
                <div className="font-mono text-[11px] text-orange-800">
                  {selectedCorridor.concentration} {selectedCorridor.unit} · Downwind {selectedCorridor.downwindBearingDeg}° ({selectedCorridor.reachKm} km)
                </div>
                <p className="text-[11px] text-slate-600">{selectedCorridor.assumptions}</p>
              </div>
            )}

            <div className="kulo-panel overflow-hidden max-h-[420px] flex flex-col">
              <div className="kulo-panel-header">
                <span className="text-xs font-semibold text-slate-800 flex items-center gap-1.5">
                  <Compass className="w-3.5 h-3.5 text-kulo-navy" />
                  {level === 'INDICATIVE' ? 'Potentially Exposed Downwind Wards' : 'Elevated Hotspots'}
                </span>
              </div>
              <div className="flex-1 overflow-y-auto divide-y divide-slate-100 text-xs">
                {level === 'INDICATIVE'
                  ? d.corridors.map((c: any) => (
                      <div key={c.originId} className="p-3 space-y-1.5">
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-semibold text-slate-900">{c.originName}</span>
                          <span className="font-mono font-bold text-orange-800">
                            {c.concentration} {c.unit}
                          </span>
                        </div>
                        <div className="text-[10px] text-slate-500">
                          Downwind {c.downwindBearingDeg}° · Reach {c.reachKm} km
                        </div>
                        <div className="flex flex-wrap gap-1 pt-1">
                          {c.exposedWards.length > 0 ? (
                            c.exposedWards.map((w: any) => (
                              <button
                                key={w.wardId}
                                onClick={() => openDrawer({ type: 'ward', id: w.wardId })}
                                className="px-1.5 py-0.5 bg-orange-50 border border-orange-200 rounded-sm text-[10px] text-orange-900 hover:bg-orange-100"
                              >
                                {w.wardNumber} {w.wardName} ({w.distanceKm}km)
                              </button>
                            ))
                          ) : (
                            <span className="text-[10px] text-slate-500 flex items-center gap-1">
                              <Info className="w-3 h-3" /> No downstream ward centroids inside sector
                            </span>
                          )}
                        </div>
                      </div>
                    ))
                  : d.hotspots.map((h: any) => (
                      <div key={h.id} className="p-3 flex items-center justify-between gap-2">
                        <div>
                          <div className="font-semibold text-slate-900">{h.label}</div>
                          <div className="text-[10px] text-slate-500">{h.wardNumber} · {h.classification}</div>
                        </div>
                        <span className="font-mono font-bold text-red-700">{h.value} {h.unit}</span>
                      </div>
                    ))}
                {level === 'INDICATIVE' && d.corridors.length === 0 && (
                  <div className="p-4 text-slate-500 text-center">No hotspots exceed the indicative dispersion threshold ({d.thresholdUsed} {d.unit}).</div>
                )}
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
