import React, { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Sliders, TrendingUp } from 'lucide-react';
import {
  CartesianGrid,
  Legend,
  Line,
  LineChart,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import type { HeatmapPollutant } from '@kulo/shared';
import { useAppStore } from '../store/useAppStore';
import { apiFetch } from '../lib/api';
import { DataStatusBadge, ErrorState, LoadingState } from '../components/StatusBadges';

export function ForecastPage() {
  const { activeCityId } = useAppStore();
  const [pollutant, setPollutant] = useState<HeatmapPollutant>('PM2_5');
  const [emissionReductionPct, setEmissionReductionPct] = useState(0);

  const forecastQuery = useQuery({
    queryKey: ['atmospheric-forecast', activeCityId, pollutant, emissionReductionPct],
    queryFn: () =>
      apiFetch<any>(
        `/atmospheric/forecast?cityId=${activeCityId}&pollutant=${pollutant}&emissionReductionPct=${emissionReductionPct}`
      ),
  });

  if (forecastQuery.isLoading) return <LoadingState label="Loading 48h CAMS atmospheric forecast & meteorological context..." />;
  if (forecastQuery.isError) return <ErrorState message={(forecastQuery.error as Error).message} />;

  const d = forecastQuery.data;
  const firstForecast = (d.camsSeries ?? []).find((pt: any) => pt.isForecast);
  const chartData = (d.camsSeries ?? []).map((pt: any) => ({
    timestamp: pt.timestamp,
    observedModel: !pt.isForecast ? pt.value : null,
    forecastBaseline: pt.isForecast ? pt.value : null,
    scenarioVal: pt.scenarioValue,
    windSpeedKmh: pt.windSpeedKmh,
    blh: pt.boundaryLayerHeightM,
  }));

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <div className="flex items-center gap-2">
            <h1 className="text-base font-bold text-slate-900">Forecast &amp; Scenario Visualisation</h1>
            <DataStatusBadge status={d.externalStatus} compact />
          </div>
          <p className="text-xs text-slate-500 mt-0.5">
            Past 24h modelled CAMS baseline vs 48h forward forecast, visually separated from historical observations.
          </p>
        </div>

        <select
          aria-label="Forecast pollutant"
          value={pollutant}
          onChange={(e) => setPollutant(e.target.value as HeatmapPollutant)}
          className="border border-kulo-border rounded-sm px-2.5 py-1.5 bg-white text-xs font-semibold"
        >
          <option value="PM2_5">PM2.5 (µg/m³)</option>
          <option value="PM10">PM10 (µg/m³)</option>
          <option value="NO2">NO2 (µg/m³)</option>
          <option value="O3">O3 (µg/m³)</option>
          <option value="SO2">SO2 (µg/m³)</option>
          <option value="CO">CO (mg/m³)</option>
          <option value="AQI">Indian NAQI</option>
        </select>
      </div>

      {/* Scenario Sensitivity Control */}
      <div className="kulo-panel p-3.5 flex flex-wrap items-center justify-between gap-4 text-xs">
        <label className="flex items-center gap-3">
          <Sliders className="w-4 h-4 text-kulo-navy" />
          <span className="font-semibold text-slate-800">Scenario Sensitivity — Local Load Reduction ({emissionReductionPct}%):</span>
          <input
            type="range"
            min="0"
            max="50"
            step="5"
            value={emissionReductionPct}
            onChange={(e) => setEmissionReductionPct(Number(e.target.value))}
          />
        </label>
        <span className="text-[11px] text-slate-500">
          {d.scenarioNote ?? 'Set >0% to inspect an illustrative linear reduction scenario on future forecast hours.'}
        </span>
      </div>

      {/* Main Forecast Chart */}
      <div className="kulo-panel p-4">
        <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
          <span className="text-xs font-semibold text-slate-800 flex items-center gap-1.5">
            <TrendingUp className="w-4 h-4 text-teal-700" />
            {pollutant.replace('_', '.')} ({d.unit}) — 24h Modelled Past vs 48h CAMS Forecast
          </span>
          <div className="flex items-center gap-2 text-[10px] font-mono">
            <span className="px-1.5 py-0.5 bg-sky-50 border border-sky-200 text-sky-900 rounded-sm">Solid: Past MODELLED</span>
            <span className="px-1.5 py-0.5 bg-indigo-50 border border-indigo-200 text-indigo-900 rounded-sm">Dashed: Future FORECAST</span>
          </div>
        </div>

        <div className="h-72">
          <ResponsiveContainer width="100%" height="100%">
            <LineChart data={chartData}>
              <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
              <XAxis dataKey="timestamp" tickFormatter={(v) => String(v).slice(5, 16).replace('T', ' ')} tick={{ fontSize: 10 }} />
              <YAxis tick={{ fontSize: 10 }} width={36} />
              <Tooltip labelFormatter={(v) => String(v).slice(0, 16).replace('T', ' ') + ' UTC'} />
              <Legend wrapperStyle={{ fontSize: 11 }} />
              {firstForecast && (
                <ReferenceLine x={firstForecast.timestamp} stroke="#0F2942" strokeDasharray="4 4" label={{ value: 'Forecast Start', fontSize: 10, fill: '#0F2942' }} />
              )}
              <Line type="monotone" dataKey="observedModel" name="Past Modelled (CAMS)" stroke="#0284C7" strokeWidth={2.2} dot={false} connectNulls={false} />
              <Line type="monotone" dataKey="forecastBaseline" name="48h Forecast (CAMS)" stroke="#7C3AED" strokeWidth={2.2} strokeDasharray="6 3" dot={false} connectNulls={false} />
              {emissionReductionPct > 0 && (
                <Line type="monotone" dataKey="scenarioVal" name={`Scenario (-${emissionReductionPct}%)`} stroke="#0D9488" strokeWidth={2} strokeDasharray="3 3" dot={false} connectNulls={false} />
              )}
            </LineChart>
          </ResponsiveContainer>
        </div>
        <div className="mt-2 pt-2 border-t border-slate-100 text-[11px] text-slate-500 flex flex-wrap justify-between gap-2">
          <span>{d.externalSource} · {d.externalAttribution}</span>
          <span>{d.note}</span>
        </div>
      </div>

      {/* Boundary Layer & Wind Forecast Co-Panel */}
      <div className="kulo-panel p-4">
        <div className="text-xs font-semibold text-slate-800 mb-3">
          Forecast Boundary-Layer Height (m) &amp; 10m Wind Speed (km/h)
        </div>
        <div className="h-52">
          <ResponsiveContainer width="100%" height="100%">
            <LineChart data={chartData}>
              <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
              <XAxis dataKey="timestamp" tickFormatter={(v) => String(v).slice(5, 16).replace('T', ' ')} tick={{ fontSize: 10 }} />
              <YAxis yAxisId="left" tick={{ fontSize: 10 }} width={36} />
              <YAxis yAxisId="right" orientation="right" tick={{ fontSize: 10 }} width={32} />
              <Tooltip />
              <Legend wrapperStyle={{ fontSize: 11 }} />
              <Line yAxisId="left" type="monotone" dataKey="blh" name="Boundary Layer Height (m)" stroke="#0F2942" strokeWidth={1.8} dot={false} />
              <Line yAxisId="right" type="monotone" dataKey="windSpeedKmh" name="Wind Speed (km/h)" stroke="#0891B2" strokeWidth={1.8} dot={false} />
            </LineChart>
          </ResponsiveContainer>
        </div>
      </div>
    </div>
  );
}
