import React, { useMemo } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import { useAppStore } from '../store/useAppStore';
import { apiFetch } from '../lib/api';
import { CommandPageHeader, OperationalKpiCell } from '../components/CommandUI';
import { DEFAULT_DELHI_LAYERS, DelhiMapCanvas } from '../components/DelhiMapCanvas';
import { ErrorState, LoadingState } from '../components/StatusBadges';

export function ZoneOverviewPage() {
  const { activeCityId, currentUser } = useAppStore();

  const intelQuery = useQuery({
    queryKey: ['zone-scoped-intel', activeCityId, currentUser?.id],
    queryFn: () => apiFetch<any>(`/ward-intelligence/overview?cityId=${activeCityId}&window=24H`),
  });

  const alertsQuery = useQuery({
    queryKey: ['zone-alerts', activeCityId, currentUser?.id],
    queryFn: () => apiFetch<any>(`/alerts?cityId=${activeCityId}`),
  });

  const wards: any[] = intelQuery.data?.wards ?? [];
  const zones: any[] = intelQuery.data?.zones ?? [];
  const activeZone = zones[0];

  const wardIntelMap = useMemo(() => {
    const m: Record<string, any> = {};
    for (const w of wards) {
      m[w.wardId] = {
        value: w.pm25,
        unit: 'µg/m³',
        color: w.colorByMetric?.PM2_5 ?? '#E2E8F0',
        coverageState: w.coverageState,
        alertCount: w.alertCount,
        sensorCount: w.totalOutdoorSensors,
        onlineSensors: w.onlineSensors,
        pm25: w.pm25,
        pm10: w.pm10,
        aqi: w.aqi,
        completenessPct: w.completenessPct,
        dataClassification: w.dataClassification,
      };
    }
    return m;
  }, [wards]);

  if (intelQuery.isLoading) return <LoadingState label="Loading authorized municipal zone telemetry..." />;
  if (intelQuery.isError) return <ErrorState message={(intelQuery.error as Error).message} />;

  const zoneName = currentUser?.assignedZoneLabel ?? activeZone?.zoneLabel ?? 'Assigned Municipal Zone';

  return (
    <div className="space-y-4">
      <CommandPageHeader
        title={`${zoneName} — Zone Administrator Dashboard`}
        subtitle={`Strictly scoped to ${wards.length} authorized ward(s) inside ${zoneName}; other municipal zones are blocked server-side`}
        status="DEMO"
        rightSlot={
          <Link to="/app/reports" className="px-2.5 py-1 border border-[#D8E0E8] bg-white rounded-sm text-xs font-medium hover:bg-slate-50">
            Zone Reports
          </Link>
        }
      />

      <div className="grid grid-cols-2 lg:grid-cols-5 gap-2">
        <OperationalKpiCell label="Zone Wards" value={wards.length} unit="authorized" freshness="MCD 2022 GIS" />
        <OperationalKpiCell label="Contributing Wards" value={activeZone?.contributingWards ?? 0} unit="valid obs" freshness={`${activeZone?.wardCoveragePct ?? 0}%`} tone="teal" />
        <OperationalKpiCell label="Zone Mean PM2.5" value={activeZone?.avgPm25 ?? '—'} unit="µg/m³" freshness={`Max ${activeZone?.maxPm25 ?? '—'}`} />
        <OperationalKpiCell label="Zone Mean PM10" value={activeZone?.avgPm10 ?? '—'} unit="µg/m³" freshness="24h mean" />
        <OperationalKpiCell label="Zone Alerts" value={(alertsQuery.data?.alerts ?? []).length} unit="scoped" freshness="Active" tone="red" />
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
        <div className="lg:col-span-7 kulo-panel overflow-hidden">
          <div className="kulo-panel-header">
            <span className="text-xs font-bold text-[#0B2239] uppercase">{zoneName} GIS Map</span>
            <span className="font-mono text-[10px] text-slate-500">Scoped ward choropleth</span>
          </div>
          <DelhiMapCanvas
            mode="operations"
            heightClass="h-[440px]"
            zoneFilter={zoneName}
            wardIntelMap={wardIntelMap}
            layers={{ ...DEFAULT_DELHI_LAYERS, externalLiveAq: false, indoorBuildings: false }}
          />
        </div>

        <div className="lg:col-span-5 kulo-panel overflow-hidden">
          <div className="kulo-panel-header">
            <span className="text-xs font-bold text-[#0B2239] uppercase">Authorized Zone Wards ({wards.length})</span>
          </div>
          <div className="max-h-[440px] overflow-y-auto">
            <table className="kulo-table">
              <thead>
                <tr>
                  <th>Ward</th>
                  <th className="text-right">PM2.5</th>
                  <th className="text-right">NAQI</th>
                  <th>State</th>
                </tr>
              </thead>
              <tbody>
                {wards.map((w) => (
                  <tr key={w.wardId}>
                    <td>
                      <Link to={`/app/wards/${w.wardId}`} className="font-semibold text-[#0B2239] hover:underline">
                        {w.wardNumber} · {w.wardName}
                      </Link>
                    </td>
                    <td className="text-right font-mono">{w.pm25 ?? '—'}</td>
                    <td className="text-right font-mono">{w.aqi ?? '—'}</td>
                    <td className="font-mono text-[10px]">{w.coverageState}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    </div>
  );
}
