import React from 'react';
import { useQuery } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import { Activity, ArrowRight, Flame, History, ShieldAlert, TrendingUp, Wind } from 'lucide-react';
import { POLLUTANT_SCALES, colorForPollutantValue, type HeatmapPollutant } from '@kulo/shared';
import { useAppStore } from '../store/useAppStore';
import { apiFetch } from '../lib/api';
import { DataStatusBadge, ErrorState, LoadingState, formatRelativeTime } from '../components/StatusBadges';

const POLLUTANT_ORDER: HeatmapPollutant[] = ['PM2_5', 'PM10', 'NO2', 'SO2', 'CO', 'O3', 'NH3'];

export function AirQualityPage() {
  const { activeCityId } = useAppStore();

  const aqQuery = useQuery({
    queryKey: ['air-quality-overview', activeCityId],
    queryFn: () => apiFetch<any>(`/atmospheric/air-quality-overview?cityId=${activeCityId}`),
    refetchInterval: 120_000,
  });

  if (aqQuery.isLoading) return <LoadingState label="Loading Delhi pollutant overview & Indian NAQI..." />;
  if (aqQuery.isError) return <ErrorState message={(aqQuery.error as Error).message} />;

  const d = aqQuery.data;
  const cams = d.externalCams;
  const naqi = cams.naqi;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <div className="flex items-center gap-2">
            <h1 className="text-base font-bold text-slate-900">Air Quality &amp; Pollutant Intelligence</h1>
            <DataStatusBadge status={cams.status} compact />
          </div>
          <p className="text-xs text-slate-500 mt-0.5">
            CPCB Indian National Air Quality Index (NAQI) and pollutant-specific status across Delhi.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 text-xs">
          <Link to="/app/heatmaps" className="px-2.5 py-1.5 bg-kulo-navy text-white rounded-sm font-medium inline-flex items-center gap-1.5 hover:bg-slate-800">
            <Flame className="w-3.5 h-3.5" />
            <span>2D/3D Heatmaps</span>
          </Link>
          <Link to="/app/air-quality/history" className="px-2.5 py-1.5 bg-white border border-kulo-border rounded-sm font-medium inline-flex items-center gap-1.5 hover:bg-slate-50">
            <History className="w-3.5 h-3.5" />
            <span>Historical Analysis</span>
          </Link>
          <Link to="/app/forecast" className="px-2.5 py-1.5 bg-white border border-kulo-border rounded-sm font-medium inline-flex items-center gap-1.5 hover:bg-slate-50">
            <TrendingUp className="w-3.5 h-3.5" />
            <span>48h Forecast</span>
          </Link>
        </div>
      </div>

      {/* Indian NAQI + Meteorological Summary */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
        <div className="lg:col-span-5 kulo-panel p-4 space-y-2">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
              Delhi Regional Indian NAQI (Modelled CAMS)
            </span>
            <span className="font-mono text-[10px] px-1.5 py-0.5 bg-sky-50 text-sky-900 border border-sky-200 rounded-sm">
              MODELLED · EXTERNAL
            </span>
          </div>
          <div className="flex items-baseline gap-3">
            <span className="text-3xl font-bold font-mono tabular-nums text-slate-900">
              {naqi.calculable ? naqi.aqiValue : 'N/A'}
            </span>
            <span className="text-sm font-bold text-slate-800">{naqi.category}</span>
            {naqi.dominantPollutant && (
              <span className="text-xs font-mono text-slate-600">Dominant: {naqi.dominantPollutant}</span>
            )}
          </div>
          <p className="text-[11px] text-slate-600">{naqi.caveat}</p>
          <div className="pt-2 border-t border-slate-100 text-[10px] text-slate-500 flex items-center justify-between">
            <span>{cams.source}</span>
            <span>Updated {formatRelativeTime(cams.observedAt)}</span>
          </div>
        </div>

        <div className="lg:col-span-4 kulo-panel p-4 space-y-2">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
              Dispersion Meteorology (Live NWP)
            </span>
            <Wind className="w-4 h-4 text-cyan-700" />
          </div>
          <div className="grid grid-cols-3 gap-2 pt-1 font-mono text-xs">
            <div className="p-2 bg-slate-50 border border-slate-200 rounded-sm">
              <div className="text-[10px] text-slate-500">Wind Speed</div>
              <div className="font-bold text-slate-900">{d.windSummary.avgSpeedKmh ?? '—'} km/h</div>
            </div>
            <div className="p-2 bg-slate-50 border border-slate-200 rounded-sm">
              <div className="text-[10px] text-slate-500">Direction</div>
              <div className="font-bold text-slate-900">{d.windSummary.avgDirectionDeg ?? '—'}°</div>
            </div>
            <div className="p-2 bg-slate-50 border border-slate-200 rounded-sm">
              <div className="text-[10px] text-slate-500">BLH</div>
              <div className="font-bold text-slate-900">{d.windSummary.avgBoundaryLayerHeightM ?? '—'} m</div>
            </div>
          </div>
          <Link to="/app/wind" className="inline-flex items-center gap-1 text-[11px] font-semibold text-teal-800 hover:underline pt-1">
            Open Wind Flow &amp; Dispersion <ArrowRight className="w-3 h-3" />
          </Link>
        </div>

        <div className="lg:col-span-3 kulo-panel p-4 space-y-2">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">Ground Coverage</span>
            <Activity className="w-4 h-4 text-teal-700" />
          </div>
          <div className="text-2xl font-bold font-mono tabular-nums text-slate-900">
            {d.wardCoverage.monitoredWards}/{d.wardCoverage.totalWards}
          </div>
          <div className="text-[11px] text-slate-600">
            Wards with ground demo nodes or external CAMS anchors. Remaining wards remain explicitly unmonitored.
          </div>
          <Link to="/app/alerts" className="inline-flex items-center gap-1 text-[11px] font-semibold text-red-700 hover:underline pt-1">
            <ShieldAlert className="w-3 h-3" /> Open Early Warning Centre
          </Link>
        </div>
      </div>

      {/* Pollutant-Specific Status Grid */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
        {POLLUTANT_ORDER.map((code) => {
          const scale = POLLUTANT_SCALES[code];
          const val: number | null = cams.summary[code] ?? null;
          const color = colorForPollutantValue(code, val);
          const subIdx = naqi.subIndices?.[code];
          return (
            <div key={code} className="kulo-panel p-3.5 space-y-2">
              <div className="flex items-center justify-between">
                <span className="font-bold text-xs text-slate-900">{scale.label}</span>
                <span
                  className="w-3 h-3 rounded-sm border border-slate-300"
                  style={{ backgroundColor: color }}
                  title={scale.referenceStandard}
                />
              </div>
              <div className="flex items-baseline gap-2">
                <span className="text-xl font-bold font-mono tabular-nums text-slate-900">
                  {val !== null ? val : 'UNAVAILABLE'}
                </span>
                {val !== null && <span className="text-xs text-slate-500">{scale.unit}</span>}
              </div>
              <div className="text-[10px] text-slate-600 flex items-center justify-between">
                <span>{val !== null ? 'MODELLED (CAMS)' : 'No NH3 feed connected'}</span>
                {subIdx !== undefined && <span className="font-mono font-semibold">NAQI: {subIdx}</span>}
              </div>
              <div className="pt-1 border-t border-slate-100 text-[10px] text-slate-500">
                {scale.referenceStandard}
              </div>
            </div>
          );
        })}
      </div>

      {/* Station / Model Grid Breakdown */}
      <div className="kulo-panel overflow-hidden">
        <div className="kulo-panel-header">
          <span className="text-xs font-semibold text-slate-800">
            External CAMS Regional Anchor Points ({cams.points.length}) — MODELLED
          </span>
          <span className="text-[10px] text-slate-500">{cams.attribution}</span>
        </div>
        <div className="overflow-x-auto">
          <table className="kulo-table">
            <thead>
              <tr>
                <th>Location</th>
                <th>Containing Ward</th>
                <th>PM2.5 (µg/m³)</th>
                <th>PM10 (µg/m³)</th>
                <th>NO2 (µg/m³)</th>
                <th>O3 (µg/m³)</th>
                <th>SO2 (µg/m³)</th>
                <th>CO (mg/m³)</th>
                <th>Indian NAQI</th>
              </tr>
            </thead>
            <tbody>
              {cams.points.map((p: any) => (
                <tr key={p.id}>
                  <td className="font-semibold text-slate-900">{p.label}</td>
                  <td className="text-slate-600">{p.wardNumber} · {p.wardName}</td>
                  <td className="font-mono tabular-nums font-bold">{p.pm25 ?? '—'}</td>
                  <td className="font-mono tabular-nums">{p.pm10 ?? '—'}</td>
                  <td className="font-mono tabular-nums">{p.no2 ?? '—'}</td>
                  <td className="font-mono tabular-nums">{p.o3 ?? '—'}</td>
                  <td className="font-mono tabular-nums">{p.so2 ?? '—'}</td>
                  <td className="font-mono tabular-nums">{p.co ?? '—'}</td>
                  <td className="font-mono tabular-nums">
                    {p.aqi ?? '—'} <span className="text-[10px] text-slate-500">({p.aqiCategory})</span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
