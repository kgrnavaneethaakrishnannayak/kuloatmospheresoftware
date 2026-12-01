import React from 'react';
import { RefreshCw, Radio } from 'lucide-react';
import { DataStatusBadge } from '../StatusBadges';
import type { WardKpisSummary } from './types';

interface WardKpiHeaderProps {
  kpis: WardKpisSummary;
  sseStatus: 'CONNECTED' | 'CONNECTING' | 'FAILED';
  lastRefreshIso: string | null;
  pollingSec: number;
  onChangePollingSec: (sec: number) => void;
  onManualRefresh: () => void;
  isRefreshing: boolean;
}

export function WardKpiHeader({
  kpis,
  sseStatus,
  lastRefreshIso,
  pollingSec,
  onChangePollingSec,
  onManualRefresh,
  isRefreshing,
}: WardKpiHeaderProps) {
  const statusChip =
    sseStatus === 'CONNECTED'
      ? { cls: 'bg-emerald-50 text-emerald-800 border-emerald-300', label: `SSE Connected (${kpis.dataClassification === 'DEMONSTRATION' ? 'Demo Feed' : 'Live Feed'})` }
      : sseStatus === 'CONNECTING'
      ? { cls: 'bg-amber-50 text-amber-800 border-amber-300', label: 'SSE Connecting…' }
      : { cls: 'bg-red-50 text-red-800 border-red-300', label: `Stream Error · ${pollingSec}s Poll Fallback` };

  const cards = [
    {
      label: 'Total MCD Wards',
      value: kpis.mcdTotalWards,
      sub: `+ ${kpis.ndmcWards} NDMC · ${kpis.cantonmentWards} Cantt (${kpis.totalSpatialUnits} total)`,
      tone: 'text-slate-900',
    },
    {
      label: 'Valid Observations',
      value: kpis.validObservationWards,
      sub: `${kpis.dataCoveragePct}% of 250 MCD wards`,
      tone: 'text-teal-800',
    },
    {
      label: 'Insufficient / No Data',
      value: kpis.insufficientDataWards + kpis.noDataWards,
      sub: `${kpis.insufficientDataWards} stale/low-cov · ${kpis.noDataWards} unmonitored`,
      tone: 'text-amber-800',
    },
    {
      label: 'Active Stations',
      value: `${kpis.activeMonitoringStations}/${kpis.totalMonitoringStations}`,
      sub: 'Outdoor city network stations',
      tone: 'text-slate-900',
    },
    {
      label: 'Critical Wards',
      value: kpis.criticalWards,
      sub: 'Exceeding severe CPCB / alert thresholds',
      tone: kpis.criticalWards > 0 ? 'text-red-700' : 'text-slate-700',
    },
    {
      label: 'Wards w/ Active Alerts',
      value: kpis.wardsWithActiveAlerts,
      sub: 'Traceable active ward warnings',
      tone: kpis.wardsWithActiveAlerts > 0 ? 'text-orange-700' : 'text-slate-700',
    },
    {
      label: 'City PM2.5 Aggregate',
      value: kpis.cityWidePm25 !== null ? `${kpis.cityWidePm25} µg/m³` : '—',
      sub: 'Mean across valid monitored wards',
      tone: 'text-slate-900',
    },
    {
      label: 'City PM10 Aggregate',
      value: kpis.cityWidePm10 !== null ? `${kpis.cityWidePm10} µg/m³` : '—',
      sub: 'Mean across valid monitored wards',
      tone: 'text-slate-900',
    },
    {
      label: 'City-wide NAQI',
      value: kpis.cityWideAqi !== null ? `${kpis.cityWideAqi}` : 'Unavailable',
      sub: kpis.cityWideAqi !== null ? `${kpis.cityWideAqiCategory} (CPCB)` : 'Insufficient valid wards',
      tone: kpis.cityWideAqi !== null && kpis.cityWideAqi >= 201 ? 'text-red-700' : 'text-slate-900',
    },
  ];

  return (
    <div className="space-y-2.5">
      {/* Live feed & source metadata strip */}
      <div className="kulo-panel px-3 py-2 flex flex-wrap items-center justify-between gap-3 text-xs">
        <div className="flex flex-wrap items-center gap-2">
          <h1 className="text-base font-bold text-slate-900">Delhi Ward Intelligence Centre</h1>
          <DataStatusBadge status={kpis.dataClassification === 'DEMONSTRATION' ? 'DEMO' : 'LIVE'} compact />
          <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-sm border font-mono text-[10px] font-semibold ${statusChip.cls}`}>
            <Radio className="w-3 h-3" />
            <span>{statusChip.label}</span>
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-3 text-[11px] text-slate-600">
          <span>
            Obs Ts: <strong className="font-mono text-slate-800">{kpis.observationTimestamp ? kpis.observationTimestamp.slice(0, 19).replace('T', ' ') + ' UTC' : '—'}</strong>
          </span>
          <span>
            Updated: <strong className="font-mono text-slate-800">{(lastRefreshIso ?? kpis.lastUpdatedAt).slice(11, 19)} UTC</strong>
          </span>
          <label className="inline-flex items-center gap-1">
            <span>Poll:</span>
            <select
              value={pollingSec}
              onChange={(e) => onChangePollingSec(Number(e.target.value))}
              className="border border-slate-300 rounded-sm px-1.5 py-0.5 text-[11px] bg-white font-mono"
            >
              <option value={15}>15s</option>
              <option value={30}>30s</option>
              <option value={60}>60s</option>
              <option value={0}>Manual</option>
            </select>
          </label>
          <button
            type="button"
            onClick={onManualRefresh}
            className="inline-flex items-center gap-1 px-2 py-1 border border-slate-300 rounded-sm bg-white hover:bg-slate-50 text-slate-800 font-medium"
          >
            <RefreshCw className={`w-3 h-3 ${isRefreshing ? 'animate-spin' : ''}`} />
            <span>Refresh</span>
          </button>
        </div>
      </div>

      {/* 9-metric dynamic KPI grid */}
      <div className="grid grid-cols-2 md:grid-cols-3 xl:grid-cols-9 gap-2">
        {cards.map((c) => (
          <div key={c.label} className="kulo-panel px-2.5 py-2 flex flex-col justify-between">
            <div className="text-[10px] font-semibold uppercase tracking-wide text-slate-500 leading-tight">{c.label}</div>
            <div className={`text-base font-bold font-mono tabular-nums mt-1 ${c.tone}`}>{c.value}</div>
            <div className="text-[10px] text-slate-500 mt-0.5 leading-snug">{c.sub}</div>
          </div>
        ))}
      </div>

      <div className="text-[11px] text-slate-500 flex flex-wrap items-center justify-between gap-2 px-0.5">
        <span>Source: <strong className="text-slate-700">{kpis.sourceInfo}</strong> · Window: <strong className="text-slate-700">{kpis.windowLabel}</strong></span>
        <span>{kpis.cityWideAqiNote}</span>
      </div>
    </div>
  );
}
