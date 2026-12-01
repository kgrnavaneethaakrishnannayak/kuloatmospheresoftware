import React from 'react';
import { useQuery } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import { Building2, Radio, ShieldAlert, Wind } from 'lucide-react';
import { CartesianGrid, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { ROLE_LABELS } from '@kulo/shared';
import { useAppStore } from '../store/useAppStore';
import { apiFetch } from '../lib/api';
import { CommandPageHeader, OperationalKpiCell, TelemetryChartCard } from '../components/CommandUI';
import { ErrorState, LoadingState, SensorHealthBadge, SeverityBadge } from '../components/StatusBadges';
import { Building3DTwin } from '../components/Building3DTwin';

export function BuildingOverviewPage() {
  const { activeCityId, currentUser, activeRole } = useAppStore();
  const buildingId = currentUser?.assignedBuildingId;

  const detailQuery = useQuery({
    queryKey: ['building-scoped-overview', buildingId],
    queryFn: () => apiFetch<any>(`/buildings/${buildingId}`),
    enabled: Boolean(buildingId),
  });

  const sensorsQuery = useQuery({
    queryKey: ['building-scoped-sensors', activeCityId, buildingId],
    queryFn: () => apiFetch<any>(`/sensors?cityId=${activeCityId}`),
    enabled: Boolean(buildingId),
  });

  if (!buildingId) {
    return <ErrorState message="No facility/school/hospital assignment configured for this account." />;
  }
  if (detailQuery.isLoading) return <LoadingState label="Loading assigned facility indoor air quality..." />;
  if (detailQuery.isError) return <ErrorState message={(detailQuery.error as Error).message} />;

  const d = detailQuery.data;
  const b = d.building;
  const rooms: any[] = d.rooms ?? [];
  const alerts: any[] = d.alerts ?? [];
  const sensors: any[] = sensorsQuery.data?.sensors ?? [];

  const avgMetric = (key: string) => {
    const vals = rooms.map((r) => r.metrics?.[key]).filter((v): v is number => v !== null && v !== undefined);
    return vals.length ? Number((vals.reduce((a, x) => a + x, 0) / vals.length).toFixed(1)) : null;
  };

  const avgCo2 = avgMetric('co2');
  const avgPm25 = avgMetric('pm25');
  const avgPm10 = avgMetric('pm10');
  const avgTemp = avgMetric('temperature');
  const avgRh = avgMetric('humidity');

  const isHospital = b.facilityType === 'HOSPITAL' || activeRole === 'HOSPITAL_ADMIN';
  const facilityTitle = isHospital ? 'Hospital Environmental Overview' : b.facilityType === 'SCHOOL' ? 'School Air Quality Dashboard' : 'Building Air Quality Dashboard';

  return (
    <div className="space-y-4">
      <CommandPageHeader
        title={`${b.name} — ${facilityTitle}`}
        subtitle={`Facility ID: ${b.id} · ${b.address} · Admin: ${currentUser?.name} (${ROLE_LABELS[activeRole]}) · Isolated from other institutions & city rankings`}
        status={d.dataStatus ?? 'DEMO'}
        rightSlot={
          <Link to="/app/reports" className="px-2.5 py-1 border border-[#D8E0E8] bg-white rounded-sm text-xs font-medium hover:bg-slate-50">
            Facility Report
          </Link>
        }
      />

      {/* Building Overview + Indoor Conditions KPI Strip */}
      <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-6 gap-2">
        <OperationalKpiCell
          label="Indoor CO2"
          value={avgCo2 !== null ? Math.round(avgCo2) : '—'}
          unit="ppm"
          freshness="Ventilation proxy"
          tone={avgCo2 !== null && avgCo2 >= 1000 ? 'red' : avgCo2 !== null && avgCo2 >= 800 ? 'amber' : 'teal'}
        />
        <OperationalKpiCell
          label="Indoor PM2.5"
          value={avgPm25 ?? '—'}
          unit="µg/m³"
          freshness={`${rooms.length} room(s)`}
          tone={avgPm25 !== null && avgPm25 >= 35 ? 'red' : 'default'}
        />
        <OperationalKpiCell label="Indoor PM10" value={avgPm10 ?? '—'} unit="µg/m³" freshness="Measured" />
        <OperationalKpiCell label="Temp / RH" value={`${avgTemp ?? '—'}° / ${avgRh ?? '—'}%`} unit="comfort" freshness="ASHRAE band" />
        <OperationalKpiCell
          label="Facility Sensors"
          value={`${sensors.filter((s) => s.status === 'ONLINE').length}/${sensors.length}`}
          unit="online"
          freshness="Assigned only"
          tone="teal"
        />
        <OperationalKpiCell
          label="Facility Alerts"
          value={alerts.length}
          unit="active"
          freshness="Scoped"
          tone={alerts.length > 0 ? 'red' : 'default'}
        />
      </div>

      {/* 3D Building Digital Twin */}
      <Building3DTwin
        buildingName={b.name}
        floors={d.floors ?? []}
        rooms={rooms}
        heightClass="h-[360px]"
      />

      {/* Historical 24h Trend + Room Ventilation Breakdown */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
        <div className="lg:col-span-6">
          <TelemetryChartCard title="Facility 24h Indoor Trend" subtitle="CO2 (ppm) & Indoor PM2.5 (µg/m³)">
            <div className="h-56">
              <ResponsiveContainer width="100%" height="100%">
                <LineChart data={d.trend24h ?? []}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                  <XAxis dataKey="timestamp" tick={{ fontSize: 9 }} tickFormatter={(v: string) => v.slice(11, 16)} />
                  <YAxis yAxisId="left" tick={{ fontSize: 9 }} width={35} />
                  <YAxis yAxisId="right" orientation="right" tick={{ fontSize: 9 }} width={32} />
                  <Tooltip />
                  <Line yAxisId="left" type="monotone" dataKey="co2" name="CO2 (ppm)" stroke="#0F2942" strokeWidth={2} dot={false} />
                  <Line yAxisId="right" type="monotone" dataKey="pm25" name="PM2.5 (µg/m³)" stroke="#0D9488" strokeWidth={2} dot={false} />
                </LineChart>
              </ResponsiveContainer>
            </div>
          </TelemetryChartCard>
        </div>

        <div className="lg:col-span-6 kulo-panel overflow-hidden">
          <div className="kulo-panel-header">
            <span className="text-xs font-bold text-[#0B2239] uppercase flex items-center gap-1.5">
              <Wind className="w-3.5 h-3.5 text-teal-700" />
              <span>Room-by-Room Indoor Zones &amp; Ventilation ({rooms.length})</span>
            </span>
            <Building2 className="w-3.5 h-3.5 text-slate-400" />
          </div>
          <div className="overflow-x-auto max-h-64 overflow-y-auto">
            <table className="kulo-table">
              <thead>
                <tr>
                  <th>Room / Zone</th>
                  <th>Ventilation</th>
                  <th className="text-right">CO2</th>
                  <th className="text-right">PM2.5</th>
                  <th className="text-right">Status</th>
                </tr>
              </thead>
              <tbody>
                {rooms.map((rm) => (
                  <tr key={rm.id}>
                    <td className="font-semibold text-slate-900">{rm.name}</td>
                    <td className="font-mono text-[10px] text-slate-600">{rm.ventilationType ?? 'NATURAL'}</td>
                    <td className="text-right font-mono font-bold">{rm.metrics?.co2 ?? '—'} ppm</td>
                    <td className="text-right font-mono">{rm.metrics?.pm25 ?? '—'} µg/m³</td>
                    <td className="text-right font-mono text-[10px]">{rm.evaluation?.ventilationRisk ?? 'OK'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </div>

      {/* Assigned Indoor Sensors & Building Alerts */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <div className="kulo-panel overflow-hidden">
          <div className="kulo-panel-header">
            <span className="text-xs font-bold text-[#0B2239] uppercase flex items-center gap-1.5">
              <Radio className="w-3.5 h-3.5 text-teal-700" />
              <span>Assigned Indoor Sensors ({sensors.length})</span>
            </span>
          </div>
          <div className="divide-y divide-slate-100 text-xs">
            {sensors.map((s) => (
              <div key={s.id} className="px-3 py-2 flex items-center justify-between">
                <div>
                  <div className="font-semibold text-slate-900">{s.nodeId} — {s.name}</div>
                  <div className="text-[10px] text-slate-500">{s.model} · Completeness {s.dataCompleteness24h}% · Last seen {s.lastSeen ? s.lastSeen.slice(5, 16).replace('T', ' ') : '—'}</div>
                </div>
                <SensorHealthBadge status={s.status} />
              </div>
            ))}
          </div>
        </div>

        <div className="kulo-panel overflow-hidden">
          <div className="kulo-panel-header">
            <span className="text-xs font-bold text-[#0B2239] uppercase flex items-center gap-1.5">
              <ShieldAlert className="w-3.5 h-3.5 text-red-700" />
              <span>Facility Indoor Alerts ({alerts.length})</span>
            </span>
          </div>
          <div className="divide-y divide-slate-100 text-xs">
            {alerts.map((a) => (
              <div key={a.id} className="px-3 py-2 flex items-center justify-between gap-2">
                <div>
                  <div className="font-semibold text-slate-900">{a.trigger_rule}</div>
                  <div className="text-[10px] text-slate-500">{a.parameter}: {a.current_value ?? '—'} {a.unit ?? ''} · {a.status}</div>
                </div>
                <SeverityBadge severity={a.severity} />
              </div>
            ))}
            {alerts.length === 0 && <div className="p-4 text-xs text-slate-500">No active alerts for {b.name}.</div>}
          </div>
        </div>
      </div>
    </div>
  );
}
