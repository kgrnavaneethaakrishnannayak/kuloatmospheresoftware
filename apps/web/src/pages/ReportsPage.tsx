import React, { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Download, FileText, Printer } from 'lucide-react';
import { useAppStore } from '../store/useAppStore';
import { apiFetch, getExportUrl } from '../lib/api';
import { DataStatusBadge, ErrorState, LoadingState } from '../components/StatusBadges';

export function ReportsPage() {
  const { activeCityId } = useAppStore();
  const [reportType, setReportType] = useState<'city' | 'ward' | 'building' | 'sensor'>('city');
  const [entityId, setEntityId] = useState<string>(activeCityId);

  const wardsQuery = useQuery({
    queryKey: ['rep-wards', activeCityId],
    queryFn: () => apiFetch<{ wards: any[] }>(`/wards?cityId=${activeCityId}&includeGeometry=false`),
  });
  const buildingsQuery = useQuery({
    queryKey: ['rep-bldgs', activeCityId],
    queryFn: () => apiFetch<{ buildings: any[] }>(`/buildings?cityId=${activeCityId}`),
  });
  const sensorsQuery = useQuery({
    queryKey: ['rep-sensors', activeCityId],
    queryFn: () => apiFetch<{ sensors: any[] }>(`/sensors?cityId=${activeCityId}`),
  });

  const reportQuery = useQuery({
    queryKey: ['report', reportType, entityId],
    queryFn: () => apiFetch<any>(`/reports/${reportType}?entityId=${entityId}`),
    enabled: Boolean(entityId),
  });

  const handleTypeChange = (nextType: typeof reportType) => {
    setReportType(nextType);
    if (nextType === 'city') setEntityId(activeCityId);
    if (nextType === 'ward') setEntityId(wardsQuery.data?.wards[0]?.wardId || 'delhi-mcd-001');
    if (nextType === 'building') setEntityId(buildingsQuery.data?.buildings[0]?.id || 'bldg-01');
    if (nextType === 'sensor') setEntityId(sensorsQuery.data?.sensors[0]?.id || 'sen-out-01');
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3 no-print">
        <div>
          <h1 className="text-base font-bold text-slate-900">Operational Environmental Reports</h1>
          <p className="text-xs text-slate-500">
            Generate City, Ward, Building, or Sensor reports with explicit coverage, freshness, and data limitations.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <select
            aria-label="Report type"
            value={reportType}
            onChange={(e) => handleTypeChange(e.target.value as typeof reportType)}
            className="text-xs border border-kulo-border rounded-sm px-2.5 py-1.5 bg-white font-medium"
          >
            <option value="city">City Environmental Report</option>
            <option value="ward">Ward Report</option>
            <option value="building">Public Building Indoor Report</option>
            <option value="sensor">Sensor Health & Calibration Report</option>
          </select>

          {reportType === 'ward' && (
            <select value={entityId} onChange={(e) => setEntityId(e.target.value)} className="text-xs border border-kulo-border rounded-sm px-2.5 py-1.5 bg-white">
              {wardsQuery.data?.wards.map((w) => (
                <option key={w.wardId} value={w.wardId}>{w.wardNumber} — {w.wardName}</option>
              ))}
            </select>
          )}
          {reportType === 'building' && (
            <select value={entityId} onChange={(e) => setEntityId(e.target.value)} className="text-xs border border-kulo-border rounded-sm px-2.5 py-1.5 bg-white">
              {buildingsQuery.data?.buildings.map((b) => (
                <option key={b.id} value={b.id}>{b.name}</option>
              ))}
            </select>
          )}
          {reportType === 'sensor' && (
            <select value={entityId} onChange={(e) => setEntityId(e.target.value)} className="text-xs border border-kulo-border rounded-sm px-2.5 py-1.5 bg-white">
              {sensorsQuery.data?.sensors.map((s) => (
                <option key={s.id} value={s.id}>{s.nodeId} — {s.name}</option>
              ))}
            </select>
          )}

          <a
            href={getExportUrl(`/reports/${reportType}?entityId=${entityId}&format=csv`)}
            className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium bg-white border border-kulo-border rounded-sm hover:bg-slate-50"
          >
            <Download className="w-3.5 h-3.5" /> CSV
          </a>
          <button
            onClick={() => window.print()}
            className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium bg-kulo-navy text-white rounded-sm hover:bg-slate-800"
          >
            <Printer className="w-3.5 h-3.5" /> Print / PDF
          </button>
        </div>
      </div>

      {reportQuery.isLoading && <LoadingState label="Compiling operational report..." />}
      {reportQuery.isError && <ErrorState message={(reportQuery.error as Error).message} />}

      {reportQuery.data && (
        <div className="kulo-panel p-6 space-y-5 text-xs max-w-5xl">
          <div className="border-b border-kulo-border pb-4 flex flex-wrap items-start justify-between gap-3">
            <div>
              <div className="flex items-center gap-2">
                <FileText className="w-4 h-4 text-kulo-navy" />
                <span className="font-mono font-bold text-slate-600">{reportQuery.data.reportType}</span>
                <DataStatusBadge status="DEMO" compact />
              </div>
              <h2 className="text-lg font-bold text-slate-900 mt-1">
                KULO City Air Intelligence — Operational Summary
              </h2>
              <p className="text-slate-500">Generated at {reportQuery.data.generatedAt}</p>
            </div>
            <div className="text-right font-mono text-[11px] text-slate-600">
              <div>DEMO DATA — NOT LIVE MEASUREMENTS</div>
            </div>
          </div>

          {reportType === 'city' && reportQuery.data.monitoringCoverage && (
            <>
              <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
                <div className="p-3 bg-slate-50 border border-kulo-border rounded-sm">
                  <div className="text-slate-500">Monitored Wards</div>
                  <div className="text-base font-bold font-mono">{reportQuery.data.monitoringCoverage.monitoredWards}/{reportQuery.data.monitoringCoverage.totalWards}</div>
                </div>
                <div className="p-3 bg-slate-50 border border-kulo-border rounded-sm">
                  <div className="text-slate-500">Online Sensors</div>
                  <div className="text-base font-bold font-mono">{reportQuery.data.monitoringCoverage.onlineSensors}/{reportQuery.data.monitoringCoverage.totalSensors}</div>
                </div>
                <div className="p-3 bg-slate-50 border border-kulo-border rounded-sm">
                  <div className="text-slate-500">Active Alerts</div>
                  <div className="text-base font-bold font-mono">{reportQuery.data.activeAlertsCount}</div>
                </div>
                <div className="p-3 bg-slate-50 border border-kulo-border rounded-sm">
                  <div className="text-slate-500">Coverage Gaps</div>
                  <div className="font-mono font-semibold text-slate-800">
                    {reportQuery.data.monitoringCoverage.unmonitoredWards.join(', ') || 'None'}
                  </div>
                </div>
              </div>

              <div>
                <h3 className="font-bold text-slate-800 mb-2">Ward Comparison Summary</h3>
                <table className="kulo-table border border-kulo-border">
                  <thead>
                    <tr>
                      <th>Ward</th>
                      <th>3h PM2.5</th>
                      <th>PM10</th>
                      <th>Sensors</th>
                      <th>Data Avail</th>
                      <th>Priority</th>
                    </tr>
                  </thead>
                  <tbody>
                    {reportQuery.data.wardComparison.map((w: any) => (
                      <tr key={w.wardId}>
                        <td className="font-medium">{w.wardNumber} · {w.wardName}</td>
                        <td className="font-mono tabular-nums">{w.currentPm25 ?? '—'} µg/m³</td>
                        <td className="font-mono tabular-nums">{w.currentPm10 ?? '—'} µg/m³</td>
                        <td className="font-mono tabular-nums">{w.onlineSensorCount}/{w.outdoorSensorCount}</td>
                        <td className="font-mono tabular-nums">{w.dataAvailabilityPct}%</td>
                        <td className="font-mono">{w.priorityTier}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </>
          )}

          {reportType !== 'city' && (
            <pre className="p-3 bg-slate-50 border border-kulo-border rounded-sm font-mono text-[11px] overflow-x-auto whitespace-pre-wrap">
              {JSON.stringify(reportQuery.data, null, 2)}
            </pre>
          )}

          <div className="p-3 border border-amber-200 bg-amber-50/60 rounded-sm space-y-1">
            <div className="font-bold text-amber-950">Data Limitations & Scientific Caveats</div>
            <ul className="list-disc pl-4 space-y-0.5 text-amber-950">
              {(reportQuery.data.dataLimitations ?? []).map((lim: string, i: number) => (
                <li key={i}>{lim}</li>
              ))}
            </ul>
          </div>
        </div>
      )}
    </div>
  );
}
