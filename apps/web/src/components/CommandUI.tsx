import React from 'react';
import { Clock, TrendingDown, TrendingUp, Minus } from 'lucide-react';
import { DataStatusBadge } from './StatusBadges';

export function CommandPageHeader({
  title,
  subtitle,
  status,
  rightSlot,
}: {
  title: string;
  subtitle?: string;
  status?: string;
  rightSlot?: React.ReactNode;
}) {
  return (
    <div className="kulo-toolbar">
      <div className="min-w-0">
        <div className="flex flex-wrap items-center gap-2">
          <h1 className="text-[15px] font-bold text-[#0B2239] tracking-tight">{title}</h1>
          {status && <DataStatusBadge status={status} compact />}
        </div>
        {subtitle && <p className="text-[11px] text-slate-500 mt-0.5 truncate">{subtitle}</p>}
      </div>
      {rightSlot && <div className="flex flex-wrap items-center gap-1.5 text-xs">{rightSlot}</div>}
    </div>
  );
}

export function OperationalKpiCell({
  label,
  value,
  unit,
  trendDelta,
  trendUnit,
  freshness,
  sourceLabel,
  tone = 'default',
  onClick,
}: {
  label: string;
  value: string | number;
  unit?: string;
  trendDelta?: number | null;
  trendUnit?: string;
  freshness?: string;
  sourceLabel?: string;
  tone?: 'default' | 'teal' | 'amber' | 'orange' | 'red' | 'muted';
  onClick?: () => void;
}) {
  const toneCls: Record<string, string> = {
    default: 'text-[#0B2239]',
    teal: 'text-teal-700',
    amber: 'text-amber-700',
    orange: 'text-orange-700',
    red: 'text-red-700',
    muted: 'text-slate-500',
  };

  return (
    <div
      onClick={onClick}
      className={`kulo-kpi-cell ${onClick ? 'cursor-pointer hover:border-teal-600' : ''}`}
    >
      <div className="flex items-center justify-between gap-1">
        <span className="text-[10px] font-semibold uppercase tracking-wider text-slate-500 truncate">{label}</span>
        {sourceLabel && (
          <span className="font-mono text-[9px] px-1 py-0.2 bg-slate-100 border border-slate-200 rounded-sm text-slate-600 shrink-0">
            {sourceLabel}
          </span>
        )}
      </div>

      <div className="flex items-baseline gap-1 mt-1">
        <span className={`text-lg font-bold font-mono tabular-nums leading-none ${toneCls[tone]}`}>{value}</span>
        {unit && <span className="text-[10px] font-mono text-slate-500">{unit}</span>}
      </div>

      <div className="mt-1.5 pt-1 border-t border-slate-100 flex items-center justify-between gap-1 text-[10px] font-mono text-slate-500">
        {trendDelta !== undefined && trendDelta !== null ? (
          <span
            className={`inline-flex items-center gap-0.5 font-semibold ${
              trendDelta > 0 ? 'text-red-700' : trendDelta < 0 ? 'text-teal-700' : 'text-slate-500'
            }`}
          >
            {trendDelta > 0 ? <TrendingUp className="w-2.5 h-2.5" /> : trendDelta < 0 ? <TrendingDown className="w-2.5 h-2.5" /> : <Minus className="w-2.5 h-2.5" />}
            {trendDelta > 0 ? '+' : ''}
            {trendDelta}
            {trendUnit ? ` ${trendUnit}` : ''}
          </span>
        ) : (
          <span className="truncate">{freshness ?? '—'}</span>
        )}
        {trendDelta !== undefined && trendDelta !== null && freshness && (
          <span className="inline-flex items-center gap-0.5 text-slate-400 truncate">
            <Clock className="w-2.5 h-2.5" />
            {freshness}
          </span>
        )}
      </div>
    </div>
  );
}

export function TelemetryChartCard({
  title,
  subtitle,
  rightControls,
  children,
  footerNote,
}: {
  title: string;
  subtitle?: string;
  rightControls?: React.ReactNode;
  children: React.ReactNode;
  footerNote?: string;
}) {
  return (
    <div className="kulo-panel overflow-hidden flex flex-col">
      <div className="kulo-panel-header">
        <div className="min-w-0">
          <h2 className="text-xs font-bold text-[#0B2239] uppercase tracking-wide truncate">{title}</h2>
          {subtitle && <p className="text-[10px] text-slate-500 truncate">{subtitle}</p>}
        </div>
        {rightControls && <div className="flex items-center gap-1 shrink-0">{rightControls}</div>}
      </div>
      <div className="p-2.5 flex-1 min-h-0">{children}</div>
      {footerNote && (
        <div className="px-3 py-1.5 bg-slate-50 border-t border-slate-100 text-[10px] text-slate-500">{footerNote}</div>
      )}
    </div>
  );
}
