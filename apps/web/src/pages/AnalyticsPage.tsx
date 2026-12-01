import React, { useEffect, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Download, Info } from 'lucide-react';
import {
  CartesianGrid,
  Legend,
  Line,
  LineChart,
  ResponsiveContainer,
  Scatter,
  ScatterChart,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { useAppStore } from '../store/useAppStore';
import { apiFetch, getExportUrl } from '../lib/api';
import { DataStatusBadge, LoadingState } from '../components/StatusBadges';

const LINE_COLORS = ['#0D9488', '#0F2942', '#D97706', '#DC2626'];

export function AnalyticsPage() {
  const { activeCityId } = useAppStore();
  const [entityType, setEntityType] = useState<'WARD' | 'BUILDING'>('WARD');
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [parameter, setParameter] = useState<'PM2_5' | 'PM10' | 'NO2' | 'CO2'>('PM2_5');
  const [hours, setHours] = useState<number>(72);
  const [customFrom, setCustomFrom] = useState('');
  const [customTo, setCustomTo] = useState('');
  const [corrPair, setCorrPair] = useState<'PM_VS_HUMIDITY' | 'PM_VS_TEMP' | 'OUTDOOR_VS_INDOOR_PM'>('PM_VS_HUMIDITY');

  const wardsQuery = useQuery({
    queryKey: ['analytics-wards', activeCityId],
    queryFn: () => apiFetch<{ wards: any[] }>(`/wards?cityId=${activeCityId}&includeGeometry=false`),
  });

  const buildingsQuery = useQuery({
    queryKey: ['analytics-buildings', activeCityId],
    queryFn: () => apiFetch<{ buildings: any[] }>(`/buildings?cityId=${activeCityId}`),
  });

  useEffect(() => {
    if (entityType === 'WARD' && wardsQuery.data?.wards?.length && selectedIds.length === 0) {
      const monitored = wardsQuery.data.wards.filter((w) => w.outdoorSensorCount > 0).slice(0, 3);
      if (monitored.length > 0) {
        setSelectedIds(monitored.map((w) => w.wardId));
      }
    }
  }, [entityType, wardsQuery.data, selectedIds.length]);

  const rangeParams =
    customFrom && customTo
      ? `from=${encodeURIComponent(new Date(customFrom).toISOString())}&to=${encodeURIComponent(new Date(customTo).toISOString())}`
      : `hours=${hours}`;

  const tsQuery = useQuery({
    queryKey: ['analytics-ts', activeCityId, entityType, selectedIds.join(','), parameter, rangeParams],
    queryFn: () =>
      apiFetch<any>(
        `/analytics/timeseries?cityId=${activeCityId}&entityType=${entityType}&entityIds=${selectedIds.join(',')}&parameter=${parameter}&${rangeParams}`
      ),
    enabled: selectedIds.length > 0,
  });

  const corrQuery = useQuery({
    queryKey: ['analytics-corr', activeCityId, corrPair, hours],
    queryFn: () => apiFetch<any>(`/analytics/correlation?cityId=${activeCityId}&pair=${corrPair}&hours=${Math.max(48, hours)}`),
  });

  const heatmapQuery = useQuery({
    queryKey: ['analytics-heatmap', activeCityId, parameter],
    queryFn: () => apiFetch<any>(`/analytics/heatmap?cityId=${activeCityId}&parameter=${parameter}&hours=168`),
  });

  // Merge time-series into Recharts rows keyed by timestamp
  const mergedRows = React.useMemo(() => {
    if (!tsQuery.data?.series) return [];
    const map = new Map<string, Record<string, string | number>>();
    for (const s of tsQuery.data.series) {
      for (const pt of s.points) {
        const row: Record<string, string | number> = map.get(pt.timestamp) ?? { timestamp: pt.timestamp };
        row[String(s.entityId)] = pt.value;
        map.set(pt.timestamp, row);
      }
    }
    return Array.from(map.values()).sort((a, b) => String(a.timestamp).localeCompare(String(b.timestamp)));
  }, [tsQuery.data]);

  const toggleEntity = (id: string) => {
    setSelectedIds((prev) =>
      prev.includes(id) ? (prev.length > 1 ? prev.filter((x) => x !== id) : prev) : [...prev.slice(0, 3), id]
    );
  };

  const options =
    entityType === 'WARD'
      ? (wardsQuery.data?.wards ?? [])
          .filter((w) => w.outdoorSensorCount > 0)
          .map((w) => ({ id: w.wardId, label: `${w.wardNumber} ${w.wardName}` }))
      : (buildingsQuery.data?.buildings ?? []).map((b) => ({ id: b.id, label: b.name }));

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <div className="flex items-center gap-2">
            <h1 className="text-base font-bold text-slate-900">Environmental Analytics Workspace</h1>
            <DataStatusBadge status="SIMULATED" />
          </div>
          <p className="text-xs text-slate-500">
            Multi-entity time-series comparison, OLS trend classification, correlation exploration, and diurnal heatmaps.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <a
            href={getExportUrl(`/analytics/export?parameter=${parameter}&${rangeParams}&format=csv`)}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-kulo-navy text-white rounded-sm text-xs font-medium hover:bg-slate-800"
          >
            <Download className="w-3.5 h-3.5" />
            Export CSV
          </a>
          <a
            href={getExportUrl(`/analytics/export?parameter=${parameter}&${rangeParams}&format=json`)}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-white border border-kulo-border text-slate-800 rounded-sm text-xs font-medium hover:bg-slate-50"
          >
            <Download className="w-3.5 h-3.5" />
            JSON
          </a>
        </div>
      </div>

      {/* Controls Bar */}
      <div className="kulo-panel p-3 flex flex-wrap items-center gap-3 text-xs">
        <select
          aria-label="Entity comparison type"
          value={entityType}
          onChange={(e) => {
            const next = e.target.value as 'WARD' | 'BUILDING';
            setEntityType(next);
            if (next === 'BUILDING') {
              setSelectedIds(['bldg-01', 'bldg-02']);
              setParameter('CO2');
            } else {
              setSelectedIds(['ward-01', 'ward-02', 'ward-06']);
              setParameter('PM2_5');
            }
          }}
          className="border border-kulo-border rounded-sm px-2 py-1 bg-white font-medium"
        >
          <option value="WARD">Compare Wards (Outdoor)</option>
          <option value="BUILDING">Compare Buildings (Indoor)</option>
        </select>

        <select
          aria-label="Select parameter"
          value={parameter}
          onChange={(e) => setParameter(e.target.value as typeof parameter)}
          className="border border-kulo-border rounded-sm px-2 py-1 bg-white font-medium"
        >
          <option value="PM2_5">PM2.5 (µg/m³)</option>
          <option value="PM10">PM10 (µg/m³)</option>
          {entityType === 'WARD' && <option value="NO2">NO2 (µg/m³)</option>}
          {entityType === 'BUILDING' && <option value="CO2">CO2 (ppm)</option>}
        </select>

        <div className="flex flex-wrap items-center gap-1.5">
          {[24, 72, 168].map((h) => (
            <button
              key={h}
              onClick={() => {
                setCustomFrom('');
                setCustomTo('');
                setHours(h);
              }}
              className={`px-2 py-1 font-mono text-[11px] border rounded-sm ${
                hours === h && !customFrom ? 'bg-kulo-navy text-white border-kulo-navy' : 'bg-white text-slate-700 border-kulo-border'
              }`}
            >
              {h === 24 ? '24h' : h === 72 ? '3d' : '7d'}
            </button>
          ))}
          <input
            aria-label="Custom range start"
            type="datetime-local"
            value={customFrom}
            onChange={(e) => setCustomFrom(e.target.value)}
            className="px-1.5 py-0.5 text-[11px] border border-kulo-border rounded-sm bg-white"
          />
          <span className="text-slate-400">to</span>
          <input
            aria-label="Custom range end"
            type="datetime-local"
            value={customTo}
            onChange={(e) => setCustomTo(e.target.value)}
            className="px-1.5 py-0.5 text-[11px] border border-kulo-border rounded-sm bg-white"
          />
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          {options.slice(0, 7).map((opt) => (
            <button
              key={opt.id}
              onClick={() => toggleEntity(opt.id)}
              className={`px-2 py-1 rounded-sm border text-[11px] ${
                selectedIds.includes(opt.id)
                  ? 'bg-teal-50 border-teal-600 text-teal-900 font-semibold'
                  : 'bg-white border-kulo-border text-slate-600'
              }`}
            >
              {opt.label}
            </button>
          ))}
        </div>
      </div>

      {/* Multi-Entity Time-Series */}
      <div className="kulo-panel p-3.5 space-y-3">
        <div className="flex items-center justify-between">
          <span className="text-xs font-semibold text-slate-800">Multi-Entity Time-Series Comparison</span>
          <span className="text-[11px] text-slate-500">Algorithm: Hourly validated mean · OLS slope trend classification</span>
        </div>
        {tsQuery.isLoading ? (
          <LoadingState label="Computing time-series..." />
        ) : (
          <div className="h-64">
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={mergedRows}>
                <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                <XAxis dataKey="timestamp" tickFormatter={(v) => String(v).slice(5, 16).replace('T', ' ')} tick={{ fontSize: 10 }} />
                <YAxis tick={{ fontSize: 10 }} width={40} />
                <Tooltip />
                <Legend wrapperStyle={{ fontSize: 11 }} />
                {(tsQuery.data?.series ?? []).map((s: any, idx: number) => (
                  <Line
                    key={s.entityId}
                    type="monotone"
                    dataKey={s.entityId}
                    name={s.label}
                    stroke={LINE_COLORS[idx % LINE_COLORS.length]}
                    strokeWidth={1.8}
                    dot={false}
                  />
                ))}
              </LineChart>
            </ResponsiveContainer>
          </div>
        )}

        {/* Trend Summary Strip */}
        <div className="grid grid-cols-1 md:grid-cols-3 gap-2 pt-2 border-t border-slate-100 text-[11px]">
          {(tsQuery.data?.series ?? []).map((s: any) => (
            <div key={s.entityId} className="p-2 bg-slate-50 border border-slate-200 rounded-sm">
              <div className="font-semibold text-slate-800">{s.label} — <span className="font-mono text-teal-800">{s.trend.direction}</span></div>
              <div className="text-slate-500 mt-0.5">{s.trend.explanation}</div>
            </div>
          ))}
        </div>
      </div>

      {/* Correlation Explorer + Hour-of-Day Heatmap */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-4">
        <div className="xl:col-span-5 kulo-panel p-3.5 space-y-2.5">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-semibold text-slate-800">Correlation Explorer</span>
            <select
              aria-label="Correlation pair"
              value={corrPair}
              onChange={(e) => setCorrPair(e.target.value as typeof corrPair)}
              className="text-[11px] border border-kulo-border rounded-sm px-2 py-1 bg-white"
            >
              <option value="PM_VS_HUMIDITY">PM2.5 vs Humidity</option>
              <option value="PM_VS_TEMP">PM2.5 vs Temperature</option>
              <option value="OUTDOOR_VS_INDOOR_PM">Outdoor PM2.5 vs Indoor PM2.5</option>
            </select>
          </div>

          {corrQuery.data && (
            <>
              <div className="h-56">
                <ResponsiveContainer width="100%" height="100%">
                  <ScatterChart>
                    <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                    <XAxis type="number" dataKey="x" name={corrQuery.data.xLabel} tick={{ fontSize: 10 }} />
                    <YAxis type="number" dataKey="y" name={corrQuery.data.yLabel} tick={{ fontSize: 10 }} width={35} />
                    <Tooltip cursor={{ strokeDasharray: '3 3' }} />
                    <Scatter name="Hourly Pair" data={corrQuery.data.points} fill="#0891B2" />
                  </ScatterChart>
                </ResponsiveContainer>
              </div>
              <div className="p-2.5 bg-slate-50 border border-slate-200 rounded-sm text-[11px] space-y-1">
                <div className="font-semibold text-slate-800">{corrQuery.data.stats.interpretation}</div>
                <div className="text-slate-500 flex items-center gap-1">
                  <Info className="w-3.5 h-3.5 shrink-0" />
                  <span>{corrQuery.data.stats.disclaimer}</span>
                </div>
              </div>
            </>
          )}
        </div>

        {/* Hour-of-Day vs Ward Heatmap */}
        <div className="xl:col-span-7 kulo-panel p-3.5 space-y-2.5">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-slate-800">
              Diurnal Heatmap: Hour-of-Day (UTC) × Ward Mean ({parameter})
            </span>
          </div>
          {heatmapQuery.data && (
            <div className="overflow-x-auto">
              <table className="w-full text-[10px] font-mono border-collapse">
                <thead>
                  <tr>
                    <th className="text-left py-1 pr-2 font-sans text-slate-600 min-w-[140px]">Ward</th>
                    {Array.from({ length: 24 }, (_, h) => (
                      <th key={h} className="text-center py-1 px-0.5 text-slate-500 font-normal">
                        {String(h).padStart(2, '0')}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {heatmapQuery.data.matrix.map((row: any) => (
                    <tr key={row.wardId}>
                      <td className="py-1 pr-2 font-sans font-medium text-slate-800 truncate max-w-[160px]">{row.wardLabel}</td>
                      {row.hours.map((cell: any) => {
                        const v = cell.value;
                        const bg =
                          v === null
                            ? 'bg-slate-100 text-slate-400'
                            : v > 55
                            ? 'bg-red-600 text-white'
                            : v > 35
                            ? 'bg-amber-400 text-slate-900'
                            : v > 20
                            ? 'bg-teal-500 text-white'
                            : 'bg-teal-100 text-teal-900';
                        return (
                          <td
                            key={cell.hour}
                            title={`${row.wardLabel} @ ${cell.hour}:00 UTC — ${v ?? 'No data'}`}
                            className={`text-center py-1.5 border border-white tabular-nums ${bg}`}
                          >
                            {v !== null ? Math.round(v) : '·'}
                          </td>
                        );
                      })}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
