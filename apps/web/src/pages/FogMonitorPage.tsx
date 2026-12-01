import React, { useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { CloudFog, Compass, Droplets, Eye, Search, ShieldAlert, Thermometer, Wind } from 'lucide-react';
import {
  Area,
  Bar,
  BarChart,
  CartesianGrid,
  ComposedChart,
  Line,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { useAppStore } from '../store/useAppStore';
import { apiFetch } from '../lib/api';
import { CommandPageHeader, OperationalKpiCell, TelemetryChartCard } from '../components/CommandUI';
import { ErrorState, LoadingState } from '../components/StatusBadges';

export function FogMonitorPage() {
  const { activeCityId } = useAppStore();
  const [categoryFilter, setCategoryFilter] = useState<string>('ALL');
  const [search, setSearch] = useState('');

  const fogQuery = useQuery({
    queryKey: ['fog-monitor', activeCityId],
    queryFn: () => apiFetch<any>(`/atmospheric/fog-monitor?cityId=${activeCityId}`),
    refetchInterval: 60_000,
  });

  const wards: any[] = fogQuery.data?.wards ?? [];
  const filteredWards = useMemo(() => {
    const q = search.trim().toLowerCase();
    return wards.filter((w) => {
      if (categoryFilter !== 'ALL' && w.category !== categoryFilter) return false;
      if (q && !w.wardName.toLowerCase().includes(q) && !w.wardNumber.toLowerCase().includes(q) && !w.zoneLabel.toLowerCase().includes(q)) {
        return false;
      }
      return true;
    });
  }, [wards, categoryFilter, search]);

  if (fogQuery.isLoading) return <LoadingState label="Computing Delhi fog, dew-point & visibility telemetry..." />;
  if (fogQuery.isError) return <ErrorState message={(fogQuery.error as Error).message} />;

  const d = fogQuery.data;
  const k = d.kpis;
  const corridors: any[] = d.corridors ?? [];
  const trend24h: any[] = d.trend24h ?? [];

  const bandDistribution = [
    { band: 'Very Dense (<200m)', count: k.veryDenseCount, fill: '#7F1D1D' },
    { band: 'Dense (200-500m)', count: k.denseCount, fill: '#DC2626' },
    { band: 'Moderate (500-1000m)', count: k.moderateCount, fill: '#D97706' },
    { band: 'Mist/Haze (1-2km)', count: k.mistHazeCount, fill: '#CA8A04' },
    { band: 'Clear (>2km)', count: k.clearCount, fill: '#0D9488' },
  ];

  return (
    <div className="space-y-4">
      <CommandPageHeader
        title="Fog, Visibility & Smog-Fog Coupling Monitor"
        subtitle={d.methodology}
        status={d.dataStatus ?? 'DEMO'}
        rightSlot={
          <span className="text-[11px] font-mono text-slate-600 bg-white border border-[#D8E0E8] px-2.5 py-1 rounded-sm">
            Observed: {d.observedAt ? new Date(d.observedAt).toLocaleString('en-IN', { timeZone: 'Asia/Kolkata' }) : '—'}
          </span>
        }
      />

      {/* City-Wide Fog & Visibility KPI Strip */}
      <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-6 gap-2">
        <OperationalKpiCell
          label="Mean City Visibility"
          value={k.avgVisibilityM !== null ? (k.avgVisibilityM >= 1000 ? (k.avgVisibilityM / 1000).toFixed(2) : k.avgVisibilityM) : '—'}
          unit={k.avgVisibilityM !== null && k.avgVisibilityM >= 1000 ? 'km' : 'm'}
          freshness={k.minVisibilityM !== null ? `Min ${k.minVisibilityM} m` : 'IMD scale'}
          tone={k.avgVisibilityM !== null && k.avgVisibilityM < 500 ? 'red' : k.avgVisibilityM !== null && k.avgVisibilityM < 1000 ? 'amber' : 'teal'}
        />
        <OperationalKpiCell
          label="Dew Point Spread (ΔT)"
          value={k.avgDewPointSpreadC !== null ? `${k.avgDewPointSpreadC}°` : '—'}
          unit="C"
          freshness={k.avgDewPointC !== null ? `Td ${k.avgDewPointC}°C / T ${k.avgTempC}°C` : 'Magnus-Tetens'}
          tone={k.avgDewPointSpreadC !== null && k.avgDewPointSpreadC <= 2.5 ? 'amber' : 'default'}
        />
        <OperationalKpiCell
          label="Relative Humidity"
          value={k.avgHumidityPct !== null ? `${k.avgHumidityPct}%` : '—'}
          unit="RH"
          freshness="Hygroscopic growth"
          tone={k.avgHumidityPct !== null && k.avgHumidityPct >= 85 ? 'amber' : 'default'}
        />
        <OperationalKpiCell
          label="Fog-Impacted Wards"
          value={k.fogImpactedWards}
          unit={`/ ${k.monitoredWards}`}
          freshness="< 1000m visibility"
          tone={k.fogImpactedWards > 0 ? 'red' : 'teal'}
        />
        <OperationalKpiCell
          label="Smog-Fog Coupling"
          value={k.avgSmogFogCouplingIndex ?? '—'}
          unit="/ 100"
          freshness={`PM2.5 ${k.avgPm25 ?? '—'} µg/m³`}
          tone={k.avgSmogFogCouplingIndex !== null && k.avgSmogFogCouplingIndex >= 65 ? 'red' : 'amber'}
        />
        <OperationalKpiCell
          label="Wind & Mixing Layer"
          value={`${k.windSpeedKmh} km/h`}
          unit={k.boundaryLayerHeightM ? `BLH ${k.boundaryLayerHeightM}m` : ''}
          freshness={`From ${k.windDirectionDeg}°`}
        />
      </div>

      {/* Priority Delhi Fog & Visibility Corridors */}
      <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-3">
        {corridors.map((c) => {
          const isSevere = (c.avgVisibilityM ?? 9999) < 500;
          const isMod = (c.avgVisibilityM ?? 9999) < 1000;
          return (
            <div
              key={c.id}
              className={`kulo-panel p-3.5 border-l-4 ${
                isSevere ? 'border-l-red-600' : isMod ? 'border-l-amber-500' : 'border-l-teal-600'
              }`}
            >
              <div className="flex items-start justify-between gap-2">
                <div>
                  <div className="text-xs font-bold text-[#0B2239]">{c.name}</div>
                  <div className="text-[10px] text-slate-500 mt-0.5">{c.subtitle}</div>
                </div>
                <CloudFog className={`w-4 h-4 shrink-0 ${isSevere ? 'text-red-600' : isMod ? 'text-amber-600' : 'text-teal-600'}`} />
              </div>
              <div className="grid grid-cols-3 gap-2 mt-3 text-[11px] font-mono">
                <div>
                  <span className="text-[9px] text-slate-500 block uppercase">Visibility</span>
                  <strong className="text-slate-900">{c.avgVisibilityM ?? '—'} m</strong>
                </div>
                <div>
                  <span className="text-[9px] text-slate-500 block uppercase">RH / ΔT</span>
                  <strong className="text-slate-900">{c.avgHumidityPct ?? '—'}% / {c.avgDewPointSpreadC ?? '—'}°</strong>
                </div>
                <div>
                  <span className="text-[9px] text-slate-500 block uppercase">PM2.5</span>
                  <strong className="text-slate-900">{c.avgPm25 ?? '—'}</strong>
                </div>
              </div>
              {c.worstWardName && (
                <div className="mt-2 pt-2 border-t border-slate-100 text-[10px] text-slate-600">
                  Lowest pocket: <strong>{c.worstWardName}</strong> ({c.worstVisibilityM} m)
                </div>
              )}
            </div>
          );
        })}
      </div>

      {/* 24h Diurnal Fog Convergence + IMD Visibility Band Distribution */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
        <div className="lg:col-span-7">
          <TelemetryChartCard
            title="24h Temperature vs Dew-Point Convergence & Visibility"
            subtitle="Fog risk spikes when Temperature (°C) converges toward Dew Point (°C)"
          >
            <div className="h-60">
              <ResponsiveContainer width="100%" height="100%">
                <ComposedChart data={trend24h}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                  <XAxis dataKey="timestamp" tick={{ fontSize: 9 }} tickFormatter={(v: string) => v.slice(11, 16)} />
                  <YAxis yAxisId="temp" tick={{ fontSize: 9 }} width={34} unit="°" />
                  <YAxis yAxisId="vis" orientation="right" tick={{ fontSize: 9 }} width={42} />
                  <Tooltip />
                  <Area
                    yAxisId="vis"
                    type="monotone"
                    dataKey="estimatedVisibilityM"
                    name="Visibility (m)"
                    fill="#0D9488"
                    fillOpacity={0.14}
                    stroke="#0D9488"
                    strokeWidth={1.5}
                  />
                  <Line yAxisId="temp" type="monotone" dataKey="tempC" name="Temp (°C)" stroke="#0F2942" strokeWidth={2} dot={false} />
                  <Line yAxisId="temp" type="monotone" dataKey="dewPointC" name="Dew Point (°C)" stroke="#D97706" strokeWidth={2} strokeDasharray="4 2" dot={false} />
                </ComposedChart>
              </ResponsiveContainer>
            </div>
          </TelemetryChartCard>
        </div>

        <div className="lg:col-span-5">
          <TelemetryChartCard
            title="IMD Visibility Band Distribution"
            subtitle={`${k.monitoredWards} monitored wards classified by surface visibility`}
          >
            <div className="h-60">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={bandDistribution} layout="vertical" margin={{ left: 10, right: 16 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                  <XAxis type="number" tick={{ fontSize: 10 }} />
                  <YAxis dataKey="band" type="category" tick={{ fontSize: 10 }} width={130} />
                  <Tooltip />
                  <Bar dataKey="count" name="Wards" radius={[0, 3, 3, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </TelemetryChartCard>
        </div>
      </div>

      {/* Ward-by-Ward Fog & Visibility Intelligence Table */}
      <div className="kulo-panel overflow-hidden">
        <div className="kulo-panel-header flex-wrap gap-2">
          <span className="text-xs font-bold text-[#0B2239] uppercase flex items-center gap-1.5">
            <Eye className="w-3.5 h-3.5 text-teal-700" />
            <span>Ward-Level Fog &amp; Visibility Telemetry ({filteredWards.length})</span>
          </span>

          <div className="flex flex-wrap items-center gap-2">
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2 top-1.5" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search ward or zone..."
                className="pl-7 pr-2.5 py-1 text-xs border border-[#D8E0E8] rounded-sm bg-white"
              />
            </div>
            <select
              aria-label="Filter by fog category"
              value={categoryFilter}
              onChange={(e) => setCategoryFilter(e.target.value)}
              className="text-xs border border-[#D8E0E8] rounded-sm px-2 py-1 bg-white"
            >
              <option value="ALL">All Visibility Bands</option>
              <option value="VERY_DENSE_SMOG_FOG">Very Dense (&lt;200m)</option>
              <option value="DENSE_FOG">Dense Fog (200–500m)</option>
              <option value="MODERATE_FOG">Moderate Fog (500–1000m)</option>
              <option value="MIST_HAZE">Mist / Haze (1–2km)</option>
              <option value="CLEAR">Clear (&gt;2km)</option>
            </select>
          </div>
        </div>

        <div className="overflow-x-auto max-h-[420px] overflow-y-auto">
          <table className="kulo-table">
            <thead>
              <tr>
                <th>Ward</th>
                <th>Zone</th>
                <th className="text-right">Visibility</th>
                <th>IMD Classification</th>
                <th className="text-right">Temp / Td (ΔT)</th>
                <th className="text-right">RH</th>
                <th className="text-right">PM2.5</th>
                <th className="text-right">Smog-Fog Index</th>
              </tr>
            </thead>
            <tbody>
              {filteredWards.slice(0, 120).map((w) => (
                <tr key={w.wardId}>
                  <td className="font-semibold text-[#0B2239]">
                    {w.wardName} <span className="font-mono text-[10px] text-slate-500">({w.wardNumber})</span>
                  </td>
                  <td className="text-[11px] text-slate-600">{w.zoneLabel}</td>
                  <td className="text-right font-mono font-bold">
                    {w.estimatedVisibilityM !== null ? `${w.estimatedVisibilityM} m` : '—'}
                  </td>
                  <td>
                    <span
                      className="inline-flex items-center px-1.5 py-0.5 rounded-sm text-[10px] font-bold text-white"
                      style={{ backgroundColor: w.colorHex }}
                    >
                      {w.categoryLabel}
                    </span>
                  </td>
                  <td className="text-right font-mono text-[11px]">
                    {w.tempC ?? '—'}° / {w.dewPointC ?? '—'}° ({w.dewPointSpreadC ?? '—'}°)
                  </td>
                  <td className="text-right font-mono">{w.humidityPct ?? '—'}%</td>
                  <td className="text-right font-mono">{w.pm25 ?? '—'} µg/m³</td>
                  <td className="text-right font-mono font-semibold">{w.smogFogCouplingIndex ?? '—'}/100</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* Scientific Methodology Note */}
      <div className="kulo-panel p-3 bg-slate-50 flex items-start gap-2.5 text-[11px] text-slate-600">
        <div className="flex items-center gap-1.5 text-[#0B2239] font-semibold shrink-0">
          <Thermometer className="w-3.5 h-3.5" />
          <Droplets className="w-3.5 h-3.5" />
          <Wind className="w-3.5 h-3.5" />
          <Compass className="w-3.5 h-3.5" />
          <ShieldAlert className="w-3.5 h-3.5" />
          <span>Methodology:</span>
        </div>
        <span>
          Dew point (Td) is computed via Magnus-Tetens from ward air temperature and relative humidity. Surface visibility is estimated using a Koschmieder hygroscopic extinction model combining PM2.5/PM10 aerosol loading, relative humidity growth, dew-point convergence, and 10m wind speed, mapped to IMD visibility bands.
        </span>
      </div>
    </div>
  );
}
