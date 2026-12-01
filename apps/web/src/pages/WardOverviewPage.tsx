import React from 'react';
import { useQuery } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import { Radio, ShieldAlert, Wind } from 'lucide-react';
import { CartesianGrid, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { useAppStore } from '../store/useAppStore';
import { apiFetch } from '../lib/api';
import { CommandPageHeader, OperationalKpiCell, TelemetryChartCard } from '../components/CommandUI';
import { DelhiMapCanvas, DEFAULT_DELHI_LAYERS } from '../components/DelhiMapCanvas';
import { ErrorState, LoadingState, SensorHealthBadge, SeverityBadge } from '../components/StatusBadges';

export function WardOverviewPage() {
  const { activeCityId, currentUser } = useAppStore();
  const wardId = currentUser?.assignedWardId;

  const wardQuery = useQuery({
    queryKey: ['ward-scoped-detail', wardId],
    queryFn: () => apiFetch<any>(`/wards/${wardId}?hours=24`),
    enabled: Boolean(wardId),
  });

  const sensorsQuery = useQuery({
    queryKey: ['ward-scoped-sensors', activeCityId, wardId],
    queryFn: () => apiFetch<any>(`/sensors?cityId=${activeCityId}`),
    enabled: Boolean(wardId),
  });

  const alertsQuery = useQuery({
    queryKey: ['ward-scoped-alerts', activeCityId, wardId],
    queryFn: () => apiFetch<any>(`/alerts?cityId=${activeCityId}`),
    enabled: Boolean(wardId),
  });

  const windQuery = useQuery({
    queryKey: ['ward-weather', activeCityId],
    queryFn: () => apiFetch<any>(`/atmospheric/wind?cityId=${activeCityId}`),
  });

  if (!wardId) return <ErrorState message="No ward assignment configured for this Ward Administrator account." />;
  if (wardQuery.isLoading) return <LoadingState label="Loading assigned ward environmental dashboard..." />;
  if (wardQuery.isError) return <ErrorState message={(wardQuery.error as Error).message} />;

  const d = wardQuery.data;
  const ward = d.ward;
  const params = d.parameterSummaries ?? [];
  const getParam = (code: string) => params.find((p: any) => p.parameter === code);
  const pm25 = getParam('PM2_5')?.currentValue ?? null;
  const pm10 = getParam('PM10')?.currentValue ?? null;
  const no2 = getParam('NO2')?.currentValue ?? null;
  const sensors = sensorsQuery.data?.sensors ?? [];
  const alerts = alertsQuery.data?.alerts ?? [];
  const wind = windQuery.data?.current;

  return (
    <div className="space-y-4">
      <CommandPageHeader
        title={`${ward.wardNumber} — ${ward.name}`}
        subtitle={`${ward.zoneLabel} (${ward.jurisdiction}) · Ward Administrator Scoped View · Other wards & city-wide rankings restricted`}
        status={d.dataStatus ?? 'DEMO'}
        rightSlot={
          <Link to="/app/reports" className="px-2.5 py-1 border border-[#D8E0E8] bg-white rounded-sm text-xs font-medium hover:bg-slate-50">
            Ward Report
          </Link>
        }
      />

      <div className="grid grid-cols-2 lg:grid-cols-5 gap-2">
        <OperationalKpiCell label="Ward PM2.5" value={pm25 ?? '—'} unit="µg/m³" freshness="24h window" />
        <OperationalKpiCell label="Ward PM10" value={pm10 ?? '—'} unit="µg/m³" freshness="24h window" />
        <OperationalKpiCell label="Ward NO2" value={no2 ?? '—'} unit="µg/m³" freshness="24h window" />
        <OperationalKpiCell label="Ward Stations" value={sensors.length} unit="assigned" freshness={`${sensors.filter((s: any) => s.status === 'ONLINE').length} online`} tone="teal" />
        <OperationalKpiCell label="Ward Alerts" value={alerts.length} unit="scoped" freshness="Active" tone={alerts.length > 0 ? 'red' : 'default'} />
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
        <div className="lg:col-span-6 kulo-panel overflow-hidden">
          <div className="kulo-panel-header">
            <span className="text-xs font-bold text-[#0B2239] uppercase">Ward Geographic Boundary &amp; Local Stations</span>
          </div>
          <DelhiMapCanvas
            mode="operations"
            heightClass="h-[340px]"
            centerLat={ward.centroidLat}
            centerLng={ward.centroidLng}
            zoom={13.2}
            singleBoundaryGeoJson={ward.boundaryGeoJson}
            sensors={sensors}
            layers={{ ...DEFAULT_DELHI_LAYERS, externalLiveAq: false, indoorBuildings: false }}
          />
        </div>

        <div className="lg:col-span-6 space-y-3">
          <TelemetryChartCard title="Ward 24h Concentration Trends" subtitle="PM2.5 & PM10 (µg/m³)">
            <div className="h-44">
              {d.trendSeries?.length > 0 ? (
                <ResponsiveContainer width="100%" height="100%">
                  <LineChart data={d.trendSeries}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                    <XAxis dataKey="timestamp" tick={{ fontSize: 9 }} tickFormatter={(v: string) => v.slice(11, 16)} />
                    <YAxis tick={{ fontSize: 9 }} width={30} />
                    <Tooltip />
                    <Line type="monotone" dataKey="pm25" name="PM2.5" stroke="#0F2942" strokeWidth={2} dot={false} />
                    <Line type="monotone" dataKey="pm10" name="PM10" stroke="#0D9488" strokeWidth={2} dot={false} />
                  </LineChart>
                </ResponsiveContainer>
              ) : (
                <div className="h-full flex items-center justify-center text-xs text-slate-500">
                  No outdoor ground station time-series available in this ward yet.
                </div>
              )}
            </div>
          </TelemetryChartCard>

          <div className="kulo-panel p-3 flex items-center justify-between text-xs">
            <div className="flex items-center gap-2">
              <Wind className="w-4 h-4 text-sky-700" />
              <span className="font-semibold">Local Meteorological Context:</span>
            </div>
            <span className="font-mono">
              {wind?.avgSpeedKmh ?? '—'} km/h @ {wind?.avgDirectionDeg ?? '—'}° · {wind?.avgTemperatureC ?? '—'}°C
            </span>
          </div>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <div className="kulo-panel overflow-hidden">
          <div className="kulo-panel-header">
            <span className="text-xs font-bold text-[#0B2239] uppercase flex items-center gap-1.5">
              <Radio className="w-3.5 h-3.5 text-teal-700" />
              <span>Ward Sensors ({sensors.length})</span>
            </span>
          </div>
          <div className="divide-y divide-slate-100 text-xs">
            {sensors.map((s: any) => (
              <div key={s.id} className="px-3 py-2 flex items-center justify-between">
                <div>
                  <div className="font-semibold text-slate-900">{s.nodeId} — {s.name}</div>
                  <div className="text-[10px] text-slate-500">{s.environmentType} · {s.dataCompleteness24h}% 24h completeness</div>
                </div>
                <SensorHealthBadge status={s.status} />
              </div>
            ))}
            {sensors.length === 0 && <div className="p-4 text-xs text-slate-500">No sensors currently deployed inside {ward.wardNumber}.</div>}
          </div>
        </div>

        <div className="kulo-panel overflow-hidden">
          <div className="kulo-panel-header">
            <span className="text-xs font-bold text-[#0B2239] uppercase flex items-center gap-1.5">
              <ShieldAlert className="w-3.5 h-3.5 text-red-700" />
              <span>Ward Alerts ({alerts.length})</span>
            </span>
          </div>
          <div className="divide-y divide-slate-100 text-xs">
            {alerts.map((a: any) => (
              <div key={a.id} className="px-3 py-2 flex items-center justify-between gap-2">
                <div>
                  <div className="font-semibold text-slate-900">{a.triggerRule}</div>
                  <div className="text-[10px] text-slate-500">{a.parameter}: {a.currentValue ?? '—'} {a.unit ?? ''}</div>
                </div>
                <SeverityBadge severity={a.severity} />
              </div>
            ))}
            {alerts.length === 0 && <div className="p-4 text-xs text-slate-500">No active alerts in {ward.wardNumber}.</div>}
          </div>
        </div>
      </div>
    </div>
  );
}
