import React from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Clock,
  FlaskConical,
  Info,
  Radio,
  ShieldAlert,
  WifiOff,
  Wrench,
} from 'lucide-react';

export function DataStatusBadge({ status, compact = false }: { status: string; compact?: boolean }) {
  const styles: Record<string, { cls: string; icon: React.ReactNode; label: string }> = {
    LIVE: {
      cls: 'bg-teal-50 text-teal-800 border-teal-300',
      icon: <Radio className="w-3 h-3" />,
      label: 'LIVE',
    },
    DEMO: {
      cls: 'bg-amber-50 text-amber-900 border-amber-300',
      icon: <FlaskConical className="w-3 h-3" />,
      label: 'DEMO',
    },
    SIMULATED: {
      cls: 'bg-amber-50 text-amber-900 border-amber-300',
      icon: <FlaskConical className="w-3 h-3" />,
      label: 'SIMULATED',
    },
    DELAYED: {
      cls: 'bg-yellow-50 text-yellow-800 border-yellow-300',
      icon: <Clock className="w-3 h-3" />,
      label: 'DELAYED',
    },
    STALE: {
      cls: 'bg-slate-100 text-slate-700 border-slate-300',
      icon: <Clock className="w-3 h-3" />,
      label: 'STALE',
    },
    EXTERNAL: {
      cls: 'bg-sky-50 text-sky-900 border-sky-300',
      icon: <Radio className="w-3 h-3" />,
      label: 'EXTERNAL',
    },
    UNAVAILABLE: {
      cls: 'bg-slate-100 text-slate-600 border-slate-300',
      icon: <WifiOff className="w-3 h-3" />,
      label: 'UNAVAILABLE',
    },
    ESTIMATED: {
      cls: 'bg-cyan-50 text-cyan-800 border-cyan-300',
      icon: <Info className="w-3 h-3" />,
      label: 'ESTIMATED',
    },
  };
  const cfg = styles[status] ?? styles.UNAVAILABLE;

  return (
    <span
      className={`inline-flex items-center gap-1 border rounded-sm font-mono font-semibold uppercase tracking-wide ${
        compact ? 'px-1.5 py-0.5 text-[10px]' : 'px-2 py-0.5 text-[11px]'
      } ${cfg.cls}`}
    >
      {cfg.icon}
      <span>{cfg.label}</span>
    </span>
  );
}

export function SensorHealthBadge({ status }: { status: string }) {
  const map: Record<string, { cls: string; icon: React.ReactNode; label: string }> = {
    ONLINE: { cls: 'bg-emerald-50 text-emerald-800 border-emerald-300', icon: <CheckCircle2 className="w-3 h-3" />, label: 'ONLINE' },
    DELAYED: { cls: 'bg-amber-50 text-amber-800 border-amber-300', icon: <Clock className="w-3 h-3" />, label: 'DELAYED' },
    OFFLINE: { cls: 'bg-rose-50 text-rose-800 border-rose-300', icon: <WifiOff className="w-3 h-3" />, label: 'OFFLINE' },
    MAINTENANCE: { cls: 'bg-slate-100 text-slate-700 border-slate-300', icon: <Wrench className="w-3 h-3" />, label: 'MAINT' },
    UNKNOWN: { cls: 'bg-slate-100 text-slate-600 border-slate-300', icon: <Info className="w-3 h-3" />, label: 'UNKNOWN' },
  };
  const cfg = map[status] ?? map.UNKNOWN;
  return (
    <span className={`inline-flex items-center gap-1 px-1.5 py-0.5 border rounded-sm font-mono text-[10px] font-semibold ${cfg.cls}`}>
      {cfg.icon}
      {cfg.label}
    </span>
  );
}

export function SeverityBadge({ severity }: { severity: string }) {
  const map: Record<string, { cls: string; icon: React.ReactNode }> = {
    CRITICAL: { cls: 'bg-red-700 text-white border-red-800', icon: <ShieldAlert className="w-3 h-3" /> },
    HIGH: { cls: 'bg-red-50 text-red-800 border-red-300', icon: <AlertTriangle className="w-3 h-3" /> },
    ATTENTION: { cls: 'bg-amber-50 text-amber-900 border-amber-300', icon: <AlertTriangle className="w-3 h-3" /> },
    ADVISORY: { cls: 'bg-sky-50 text-sky-900 border-sky-300', icon: <Info className="w-3 h-3" /> },
    INFORMATION: { cls: 'bg-slate-100 text-slate-700 border-slate-300', icon: <Info className="w-3 h-3" /> },
  };
  const cfg = map[severity] ?? map.INFORMATION;
  return (
    <span className={`inline-flex items-center gap-1 px-1.5 py-0.5 border rounded-sm text-[10px] font-semibold uppercase tracking-wide ${cfg.cls}`}>
      {cfg.icon}
      {severity}
    </span>
  );
}

export function QualityFlagBadge({ flag }: { flag: string }) {
  const isAnomaly = ['OUT_OF_RANGE', 'SENSOR_FAULT', 'SUSPECT', 'MISSING'].includes(flag);
  const isCaution = ['CALIBRATION_DUE', 'STALE', 'DUPLICATE'].includes(flag);
  const cls = isAnomaly
    ? 'bg-red-50 text-red-800 border-red-300'
    : isCaution
    ? 'bg-amber-50 text-amber-800 border-amber-300'
    : 'bg-slate-50 text-slate-700 border-slate-300';
  return (
    <span className={`inline-flex items-center px-1.5 py-0.5 border rounded-sm font-mono text-[10px] font-medium ${cls}`}>
      {flag}
    </span>
  );
}

export function LoadingState({ label = 'Loading environmental telemetry...' }: { label?: string }) {
  return (
    <div className="kulo-panel p-8 flex items-center justify-center text-slate-500 text-xs gap-2">
      <span className="inline-block w-3.5 h-3.5 border-2 border-teal-600 border-t-transparent rounded-full animate-spin" />
      <span>{label}</span>
    </div>
  );
}

export function ErrorState({ message, onRetry }: { message: string; onRetry?: () => void }) {
  return (
    <div className="kulo-panel border-red-200 bg-red-50/50 p-5 flex items-center justify-between gap-4">
      <div className="flex items-center gap-2.5 text-red-800 text-xs">
        <AlertTriangle className="w-4 h-4 shrink-0" />
        <span>{message}</span>
      </div>
      {onRetry && (
        <button
          onClick={onRetry}
          className="px-3 py-1 text-xs font-medium bg-white border border-red-300 text-red-800 rounded-sm hover:bg-red-50"
        >
          Retry
        </button>
      )}
    </div>
  );
}

export function EmptyState({ title, description }: { title: string; description: string }) {
  return (
    <div className="kulo-panel p-8 text-center">
      <p className="text-xs font-semibold text-slate-700">{title}</p>
      <p className="text-xs text-slate-500 mt-1">{description}</p>
    </div>
  );
}

export function formatRelativeTime(iso: string | null | undefined): string {
  if (!iso) return 'Never';
  const diffMin = Math.round((Date.now() - Date.parse(iso)) / 60000);
  if (Number.isNaN(diffMin)) return 'Unknown';
  if (diffMin < 1) return 'Just now';
  if (diffMin < 60) return `${diffMin}m ago`;
  const hrs = Math.floor(diffMin / 60);
  if (hrs < 24) return `${hrs}h ${diffMin % 60}m ago`;
  return `${Math.floor(hrs / 24)}d ago`;
}
