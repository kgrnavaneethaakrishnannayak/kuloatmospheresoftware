import React, { useEffect, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Download, History, Pause, Play, SkipBack, SkipForward } from 'lucide-react';
import { CartesianGrid, Legend, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { useAppStore } from '../store/useAppStore';
import { apiFetch, getExportUrl } from '../lib/api';
import { DataStatusBadge, ErrorState, LoadingState } from '../components/StatusBadges';

export function AirQualityHistoryPage() {
  const { activeCityId } = useAppStore();
  const [hours, setHours] = useState(24);
  const [customFrom, setCustomFrom] = useState('');
  const [customTo, setCustomTo] = useState('');
  const [parameter, setParameter] = useState<'PM2_5' | 'PM10' | 'NO2' | 'O3'>('PM2_5');
  const [playbackIdx, setPlaybackIdx] = useState(0);
  const [playing, setPlaying] = useState(false);

  const rangeQuery =
    customFrom && customTo
      ? `from=${encodeURIComponent(new Date(customFrom).toISOString())}&to=${encodeURIComponent(new Date(customTo).toISOString())}`
      : `hours=${hours}`;

  const wardsQuery = useQuery({
    queryKey: ['hist-wards', activeCityId],
    queryFn: () => apiFetch<{ wards: any[] }>(`/wards?cityId=${activeCityId}&includeGeometry=false`),
  });

  const monitoredIds = (wardsQuery.data?.wards ?? [])
    .filter((w) => w.outdoorSensorCount > 0)
    .slice(0, 4)
    .map((w) => w.wardId);

  const tsQuery = useQuery({
    queryKey: ['hist-ts', activeCityId, monitoredIds.join(','), parameter, rangeQuery],
    queryFn: () =>
      apiFetch<any>(
        `/analytics/timeseries?cityId=${activeCityId}&entityType=WARD&entityIds=${monitoredIds.join(',')}&parameter=${parameter}&${rangeQuery}`
      ),
    enabled: monitoredIds.length > 0,
  });

  const rows = React.useMemo(() => {
    if (!tsQuery.data?.series) return [];
    const map = new Map<string, Record<string, string | number>>();
    for (const s of tsQuery.data.series) {
      for (const pt of s.points) {
        const r: Record<string, string | number> = map.get(pt.timestamp) ?? { timestamp: pt.timestamp };
        r[String(s.entityId)] = pt.value;
        map.set(pt.timestamp, r);
      }
    }
    return Array.from(map.values()).sort((a, b) => String(a.timestamp).localeCompare(String(b.timestamp)));
  }, [tsQuery.data]);

  useEffect(() => {
    if (rows.length > 0 && playbackIdx >= rows.length) {
      setPlaybackIdx(rows.length - 1);
    }
  }, [rows.length, playbackIdx]);

  useEffect(() => {
    if (!playing || rows.length === 0) return;
    const id = setInterval(() => {
      setPlaybackIdx((i) => (i + 1 >= rows.length ? 0 : i + 1));
    }, 650);
    return () => clearInterval(id);
  }, [playing, rows.length]);

  if (wardsQuery.isLoading || tsQuery.isLoading) return <LoadingState label="Loading timestamped historical air-quality records..." />;
  if (tsQuery.isError) return <ErrorState message={(tsQuery.error as Error).message} />;

  const curRow = rows[playbackIdx];

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <div className="flex items-center gap-2">
            <h1 className="text-base font-bold text-slate-900">Historical Pollution Playback &amp; Comparison</h1>
            <DataStatusBadge status="DEMONSTRATION" compact />
          </div>
          <p className="text-xs text-slate-500 mt-0.5">
            Real timestamped hourly observations across monitored Delhi wards (1h, 6h, 12h, 24h, 7d, or custom date range).
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 text-xs">
          <select aria-label="Historical parameter" value={parameter} onChange={(e) => setParameter(e.target.value as any)} className="border border-kulo-border rounded-sm px-2 py-1 bg-white font-semibold">
            <option value="PM2_5">PM2.5 (µg/m³)</option>
            <option value="PM10">PM10 (µg/m³)</option>
            <option value="NO2">NO2 (µg/m³)</option>
            <option value="O3">O3 (µg/m³)</option>
          </select>

          {[1, 6, 12, 24, 168].map((h) => (
            <button
              key={h}
              onClick={() => {
                setCustomFrom('');
                setCustomTo('');
                setHours(h);
              }}
              className={`px-2 py-1 font-mono text-[11px] rounded-sm border ${
                !customFrom && hours === h ? 'bg-kulo-navy text-white border-kulo-navy' : 'bg-white text-slate-600 border-kulo-border'
              }`}
            >
              {h === 168 ? '7d' : `${h}h`}
            </button>
          ))}

          <a
            href={getExportUrl(`/analytics/export?cityId=${activeCityId}&parameter=${parameter}&hours=${hours}`)}
            className="inline-flex items-center gap-1 px-2.5 py-1 bg-white border border-kulo-border rounded-sm hover:bg-slate-50"
          >
            <Download className="w-3.5 h-3.5" />
            <span>CSV</span>
          </a>
        </div>
      </div>

      {/* Custom Date Range + Playback Controls */}
      <div className="kulo-panel p-3 flex flex-wrap items-center justify-between gap-3 text-xs">
        <div className="flex flex-wrap items-center gap-2">
          <span className="font-semibold text-slate-700">Custom Range:</span>
          <input type="datetime-local" value={customFrom} onChange={(e) => setCustomFrom(e.target.value)} className="border border-kulo-border rounded-sm px-2 py-1 bg-white" />
          <span>to</span>
          <input type="datetime-local" value={customTo} onChange={(e) => setCustomTo(e.target.value)} className="border border-kulo-border rounded-sm px-2 py-1 bg-white" />
        </div>

        {rows.length > 0 && (
          <div className="flex flex-wrap items-center gap-2">
            <button onClick={() => setPlaybackIdx((i) => Math.max(0, i - 1))} className="p-1 border border-kulo-border rounded-sm bg-white" aria-label="Step back">
              <SkipBack className="w-3.5 h-3.5" />
            </button>
            <button onClick={() => setPlaying((p) => !p)} className="px-2.5 py-1 bg-kulo-navy text-white rounded-sm inline-flex items-center gap-1 font-medium">
              {playing ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
              <span>{playing ? 'Pause' : 'Play'}</span>
            </button>
            <button onClick={() => setPlaybackIdx((i) => Math.min(rows.length - 1, i + 1))} className="p-1 border border-kulo-border rounded-sm bg-white" aria-label="Step forward">
              <SkipForward className="w-3.5 h-3.5" />
            </button>
            <input type="range" min="0" max={Math.max(0, rows.length - 1)} value={playbackIdx} onChange={(e) => setPlaybackIdx(Number(e.target.value))} className="w-36" />
            <span className="font-mono text-[11px] text-slate-800">
              {curRow ? String(curRow.timestamp).slice(0, 16).replace('T', ' ') + ' UTC' : '—'}
            </span>
          </div>
        )}
      </div>

      {/* Playback Snapshot Cards */}
      {curRow && (
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 text-xs">
          {(tsQuery.data?.series ?? []).map((s: any) => (
            <div key={s.entityId} className="kulo-panel p-3">
              <div className="text-[11px] font-semibold text-slate-600 truncate">{s.entityName}</div>
              <div className="text-xl font-bold font-mono tabular-nums text-slate-900 mt-1">
                {curRow[s.entityId] ?? '—'} <span className="text-xs font-normal text-slate-500">{tsQuery.data.unit}</span>
              </div>
              <div className="text-[10px] text-slate-500 mt-0.5">Trend: {s.trend.direction}</div>
            </div>
          ))}
        </div>
      )}

      {/* Multi-Ward Time Series Chart */}
      <div className="kulo-panel p-4">
        <div className="flex items-center justify-between mb-3">
          <span className="text-xs font-semibold text-slate-800 flex items-center gap-1.5">
            <History className="w-3.5 h-3.5 text-teal-700" />
            Timestamped Ward Comparison ({parameter.replace('_', '.')})
          </span>
        </div>
        <div className="h-72">
          <ResponsiveContainer width="100%" height="100%">
            <LineChart data={rows}>
              <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
              <XAxis dataKey="timestamp" tickFormatter={(v) => String(v).slice(5, 16).replace('T', ' ')} tick={{ fontSize: 10 }} />
              <YAxis tick={{ fontSize: 10 }} width={36} />
              <Tooltip labelFormatter={(v) => String(v).slice(0, 16).replace('T', ' ') + ' UTC'} />
              <Legend wrapperStyle={{ fontSize: 11 }} />
              {(tsQuery.data?.series ?? []).map((s: any, idx: number) => (
                <Line
                  key={s.entityId}
                  type="monotone"
                  dataKey={s.entityId}
                  name={s.entityName}
                  stroke={['#0D9488', '#0F2942', '#D97706', '#DC2626'][idx % 4]}
                  strokeWidth={2}
                  dot={false}
                />
              ))}
            </LineChart>
          </ResponsiveContainer>
        </div>
      </div>
    </div>
  );
}
