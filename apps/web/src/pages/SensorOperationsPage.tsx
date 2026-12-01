import React from 'react';
import { useQuery } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import { Radio, Wrench } from 'lucide-react';
import { useAppStore } from '../store/useAppStore';
import { apiFetch } from '../lib/api';
import { CommandPageHeader, OperationalKpiCell } from '../components/CommandUI';
import { ErrorState, LoadingState, SensorHealthBadge } from '../components/StatusBadges';

export function SensorOperationsPage() {
  const { activeCityId, currentUser } = useAppStore();
  const sensorsQuery = useQuery({
    queryKey: ['operator-assigned-sensors', activeCityId, currentUser?.id],
    queryFn: () => apiFetch<any>(`/sensors?cityId=${activeCityId}`),
  });

  if (sensorsQuery.isLoading) return <LoadingState label="Loading assigned sensor diagnostics..." />;
  if (sensorsQuery.isError) return <ErrorState message={(sensorsQuery.error as Error).message} />;

  const sensors: any[] = sensorsQuery.data?.sensors ?? [];
  const online = sensors.filter((s) => s.status === 'ONLINE').length;

  return (
    <div className="space-y-4">
      <CommandPageHeader
        title="Sensor Operator Diagnostics Console"
        subtitle={`Scoped strictly to ${sensors.length} assigned sensor node(s) · City-wide analytics and institutional buildings restricted`}
        status="DEMO"
      />

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-2">
        <OperationalKpiCell label="Assigned Sensors" value={sensors.length} unit="nodes" freshness="Scoped" />
        <OperationalKpiCell label="Online Nodes" value={online} unit={`of ${sensors.length}`} freshness="Heartbeat" tone="teal" />
        <OperationalKpiCell
          label="Avg Completeness"
          value={sensors.length ? `${(sensors.reduce((a, s) => a + s.dataCompleteness24h, 0) / sensors.length).toFixed(1)}%` : '—'}
          unit="24h"
          freshness="QC"
        />
        <OperationalKpiCell
          label="Degraded / Offline"
          value={sensors.length - online}
          unit="nodes"
          freshness="Action"
          tone={sensors.length - online > 0 ? 'amber' : 'teal'}
        />
      </div>

      <div className="kulo-panel overflow-hidden">
        <div className="kulo-panel-header">
          <span className="text-xs font-bold text-[#0B2239] uppercase flex items-center gap-1.5">
            <Radio className="w-3.5 h-3.5 text-teal-700" />
            <span>Assigned Hardware Inventory &amp; Calibration</span>
          </span>
          <Wrench className="w-3.5 h-3.5 text-slate-400" />
        </div>
        <table className="kulo-table">
          <thead>
            <tr>
              <th>Node ID</th>
              <th>Location</th>
              <th>Type</th>
              <th>Health</th>
              <th>Battery</th>
              <th>Completeness</th>
              <th>Calibration Due</th>
              <th>Inspect</th>
            </tr>
          </thead>
          <tbody>
            {sensors.map((s) => (
              <tr key={s.id}>
                <td className="font-mono font-bold text-[#0B2239]">{s.nodeId}</td>
                <td>
                  <div className="font-medium text-slate-900">{s.name}</div>
                  <div className="text-[10px] text-slate-500">{s.wardName}</div>
                </td>
                <td className="font-mono text-[10px]">{s.environmentType}</td>
                <td><SensorHealthBadge status={s.status} /></td>
                <td className="font-mono">{s.batteryPct !== null ? `${s.batteryPct}%` : 'Mains'}</td>
                <td className="font-mono">{s.dataCompleteness24h}%</td>
                <td className="font-mono text-[10px]">{s.calibrationDueDate?.slice(0, 10)}</td>
                <td>
                  <Link to={`/app/sensors/${s.id}`} className="text-teal-700 font-semibold hover:underline text-[11px]">
                    Diagnostics →
                  </Link>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
