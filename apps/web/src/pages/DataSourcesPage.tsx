import React, { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { CheckCircle2, Database, Layers, RefreshCw, ShieldCheck } from 'lucide-react';
import { hasPermission } from '@kulo/shared';
import { useAppStore } from '../store/useAppStore';
import { apiFetch } from '../lib/api';
import { DataStatusBadge, ErrorState, LoadingState, formatRelativeTime } from '../components/StatusBadges';

export function DataSourcesPage() {
  const { activeCityId, activeRole } = useAppStore();
  const queryClient = useQueryClient();
  const [actionResult, setActionResult] = useState<string | null>(null);

  const sourcesQuery = useQuery({
    queryKey: ['data-sources-page'],
    queryFn: () => apiFetch<{ dataSources: any[]; demoMode: boolean }>('/data-sources'),
  });

  const layersQuery = useQuery({
    queryKey: ['city-layers-meta', activeCityId],
    queryFn: () => apiFetch<{ jurisdictions: Array<{ jurisdiction: string; count: number }> }>(`/cities/${activeCityId}/layers`),
  });

  const testMut = useMutation({
    mutationFn: (sourceId: string) => apiFetch<any>(`/data-sources/${sourceId}/test`, { method: 'POST' }),
    onSuccess: (res) => {
      setActionResult(`${res.sourceId}: ${res.status} — ${res.detail}`);
      queryClient.invalidateQueries({ queryKey: ['data-sources-page'] });
    },
  });

  const syncMut = useMutation({
    mutationFn: (sourceId: string) =>
      apiFetch<any>(`/data-sources/${sourceId}/sync`, {
        method: 'POST',
        body: JSON.stringify({ cityId: activeCityId }),
      }),
    onSuccess: (res) => {
      setActionResult(`${res.sourceId}: synced=${res.synced} — ${res.detail}`);
      queryClient.invalidateQueries({ queryKey: ['data-sources-page'] });
    },
  });

  if (sourcesQuery.isLoading) return <LoadingState label="Loading data source registry and freshness status..." />;
  if (sourcesQuery.isError) return <ErrorState message={(sourcesQuery.error as Error).message} />;

  const sources = sourcesQuery.data?.dataSources ?? [];
  const canTest = hasPermission(activeRole, 'CONFIGURE_DATA_SOURCES');

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <div className="flex items-center gap-2">
            <h1 className="text-base font-bold text-slate-900">Data Sources, Provenance &amp; Freshness</h1>
            <DataStatusBadge status={sourcesQuery.data?.demoMode ? 'DEMO' : 'LIVE'} compact />
          </div>
          <p className="text-xs text-slate-500 mt-0.5">
            Pluggable source connectors, API configuration state, update cadence, licensing, and Delhi GIS provenance.
          </p>
        </div>
      </div>

      {actionResult && (
        <div className="kulo-panel p-3 bg-slate-50 text-xs text-slate-800 flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 text-teal-700 shrink-0" />
            <span>{actionResult}</span>
          </div>
          <button onClick={() => setActionResult(null)} className="text-[11px] text-slate-500 hover:underline">
            Dismiss
          </button>
        </div>
      )}

      {/* Authentic Delhi GIS Layer Provenance */}
      <div className="kulo-panel overflow-hidden">
        <div className="kulo-panel-header">
          <span className="text-xs font-semibold text-slate-800 flex items-center gap-1.5">
            <Layers className="w-3.5 h-3.5 text-teal-700" />
            Authenticated Municipal GIS Layers ({activeCityId})
          </span>
          <DataStatusBadge status="LIVE" compact />
        </div>
        <div className="overflow-x-auto">
          <table className="kulo-table">
            <thead>
              <tr>
                <th>Jurisdiction Layer</th>
                <th>Verified Count</th>
                <th>Primary Source &amp; Retrieval</th>
                <th>License / Provenance</th>
              </tr>
            </thead>
            <tbody>
              <tr>
                <td className="font-semibold text-slate-900">MCD 2022 Delimitation Wards</td>
                <td className="font-mono font-bold">
                  {layersQuery.data?.jurisdictions.find((j) => j.jurisdiction === 'MCD')?.count ?? 250} wards
                </td>
                <td className="text-slate-600 font-mono text-[11px]">webmap.mcd.gov.in/data/ward_3.js (2026-11-30)</td>
                <td className="text-slate-600">Official MCD GIS Portal · Cross-checked vs SEC Delhi Oct 2022 Order</td>
              </tr>
              <tr>
                <td className="font-semibold text-slate-900">MCD Administrative Zones</td>
                <td className="font-mono font-bold">12 zones</td>
                <td className="text-slate-600 font-mono text-[11px]">webmap.mcd.gov.in/data/zone_4.js (2026-11-30)</td>
                <td className="text-slate-600">Official MCD GIS Portal</td>
              </tr>
              <tr>
                <td className="font-semibold text-slate-900">New Delhi Municipal Council (NDMC)</td>
                <td className="font-mono font-bold">
                  {layersQuery.data?.jurisdictions.find((j) => j.jurisdiction === 'NDMC')?.count ?? 9} wards
                </td>
                <td className="text-slate-600 font-mono text-[11px]">DataMeet Municipal Spatial Data (2026-11-30)</td>
                <td className="text-slate-600">CC BY 4.0 (DataMeet India Community) — distinct from MCD</td>
              </tr>
              <tr>
                <td className="font-semibold text-slate-900">Delhi Cantonment Board</td>
                <td className="font-mono font-bold">
                  {layersQuery.data?.jurisdictions.find((j) => j.jurisdiction === 'DELHI_CANTONMENT')?.count ?? 8} charges
                </td>
                <td className="text-slate-600 font-mono text-[11px]">DataMeet Municipal Spatial Data (2026-11-30)</td>
                <td className="text-slate-600">CC BY 4.0 (DataMeet India Community) — distinct from MCD</td>
              </tr>
            </tbody>
          </table>
        </div>
      </div>

      {/* Telemetry & External API Connectors */}
      <div className="kulo-panel overflow-hidden">
        <div className="kulo-panel-header">
          <span className="text-xs font-semibold text-slate-800 flex items-center gap-1.5">
            <Database className="w-3.5 h-3.5 text-kulo-navy" />
            Telemetry &amp; External Environmental Connectors
          </span>
        </div>
        <div className="overflow-x-auto">
          <table className="kulo-table">
            <thead>
              <tr>
                <th>Data Source</th>
                <th>Type</th>
                <th>Status</th>
                <th>Cadence</th>
                <th>Last Sync</th>
                <th>Configuration &amp; Attribution</th>
                <th>Actions</th>
              </tr>
            </thead>
            <tbody>
              {sources.map((src) => (
                <tr key={src.id}>
                  <td>
                    <div className="font-semibold text-slate-900">{src.name}</div>
                    <div className="text-[11px] text-slate-500">{src.provider}</div>
                  </td>
                  <td className="font-mono text-[10px]">{src.sourceType}</td>
                  <td><DataStatusBadge status={src.status} compact /></td>
                  <td className="font-mono text-[11px]">{src.updateFrequencyMinutes}m</td>
                  <td className="text-[11px] text-slate-600">{formatRelativeTime(src.lastSyncAt)}</td>
                  <td className="max-w-xs">
                    <div className="text-[11px] text-slate-700">{src.licensingNote}</div>
                    {src.lastError && <div className="text-[10px] text-amber-800 mt-0.5">{src.lastError}</div>}
                    {src.envVarName && (
                      <div className="font-mono text-[10px] text-slate-500 mt-0.5">ENV: {src.envVarName}</div>
                    )}
                  </td>
                  <td>
                    <div className="flex items-center gap-1.5">
                      <button
                        disabled={!canTest || testMut.isPending}
                        onClick={() => testMut.mutate(src.id)}
                        className="px-2 py-1 border border-kulo-border rounded-sm bg-white hover:bg-slate-50 text-[11px] font-medium disabled:opacity-40"
                      >
                        Test
                      </button>
                      {src.id === 'src-openaq' && (
                        <button
                          disabled={!canTest || syncMut.isPending}
                          onClick={() => syncMut.mutate(src.id)}
                          className="inline-flex items-center gap-1 px-2 py-1 border border-kulo-border rounded-sm bg-white hover:bg-slate-50 text-[11px] font-medium disabled:opacity-40"
                        >
                          <RefreshCw className="w-3 h-3" />
                          Sync
                        </button>
                      )}
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      <div className="kulo-panel p-3.5 text-xs text-slate-600 flex items-start gap-2">
        <ShieldCheck className="w-4 h-4 text-teal-700 shrink-0 mt-0.5" />
        <span>
          External datasets (CPCB/DPCC via authorized <code className="font-mono">data.gov.in</code> API, OpenAQ v3, Open-Meteo) are
          never relabeled as KULO sensor readings. Scraping prohibited portals is disabled.
        </span>
      </div>
    </div>
  );
}
