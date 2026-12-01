import React, { useEffect, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import { ArrowRight, Building2, Radio, ShieldAlert, Wind } from 'lucide-react';
import { CartesianGrid, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { useAppStore } from '../store/useAppStore';
import { apiFetch } from '../lib/api';
import { CommandPageHeader, OperationalKpiCell, TelemetryChartCard } from '../components/CommandUI';
import { ErrorState, LoadingState, SensorHealthBadge, SeverityBadge } from '../components/StatusBadges';
import { Building3DTwin, type Building3DRoom } from '../components/Building3DTwin';

export function Buildings3DPage() {
  const { activeCityId, activeUserId, currentUser } = useAppStore();
  const [selectedBuildingId, setSelectedBuildingId] = useState<string>(currentUser?.assignedBuildingId ?? '');
  const [selectedRoomId, setSelectedRoomId] = useState<string | null>(null);

  const dirQuery = useQuery({
    queryKey: ['buildings-3d-dir', activeCityId, activeUserId],
    queryFn: () => apiFetch<{ buildings: any[] }>(`/buildings?cityId=${activeCityId}`),
  });

  const buildings = dirQuery.data?.buildings ?? [];

  useEffect(() => {
    if (!selectedBuildingId && buildings.length > 0) {
      setSelectedBuildingId(currentUser?.assignedBuildingId || buildings[0].id);
    }
  }, [buildings, selectedBuildingId, currentUser?.assignedBuildingId]);

  const activeId = selectedBuildingId || buildings[0]?.id;

  const detailQuery = useQuery({
    queryKey: ['building-3d-detail', activeId, activeUserId],
    queryFn: () => apiFetch<any>(`/buildings/${activeId}`),
    enabled: Boolean(activeId),
  });

  if (dirQuery.isLoading) return <LoadingState label="Loading 3D building digital twin directory..." />;
  if (dirQuery.isError) return <ErrorState message={(dirQuery.error as Error).message} />;

  const d = detailQuery.data;
  const b = d?.building;
  const floors = d?.floors ?? [];
  const rooms: Building3DRoom[] = d?.rooms ?? [];
  const alerts: any[] = d?.alerts ?? [];
  const outdoor = d?.outdoorContext;

  const avgMetric = (key: keyof Building3DRoom['metrics']) => {
    const vals = rooms.map((r) => r.metrics?.[key]).filter((v): v is number => v !== null && v !== undefined);
    return vals.length ? Number((vals.reduce((a, x) => a + x, 0) / vals.length).toFixed(1)) : null;
  };

  const avgCo2 = avgMetric('co2');
  const avgPm25 = avgMetric('pm25');
  const avgTemp = avgMetric('temperature');
  const avgRh = avgMetric('humidity');
  const ioRatio =
    avgPm25 !== null && outdoor?.pm25 && outdoor.pm25 > 0
      ? Number((avgPm25 / outdoor.pm25).toFixed(2))
      : null;

  const activeRoom = rooms.find((r) => r.id === selectedRoomId) ?? rooms[0] ?? null;

  return (
    <div className="space-y-4">
      <CommandPageHeader
        title="3D Building Monitoring & Indoor Digital Twin"
        subtitle={
          b
            ? `${b.name} · ${b.wardNumber} (${b.wardName}) · ${b.floorsCount} Floor(s) · ${rooms.length} Monitored Zone(s)`
            : 'Select a monitored facility to inspect floor-by-floor 3D indoor telemetry'
        }
        status={d?.dataStatus ?? 'DEMO'}
        rightSlot={
          <div className="flex flex-wrap items-center gap-2">
            {buildings.length > 1 && (
              <select
                aria-label="Select facility for 3D twin"
                value={activeId ?? ''}
                onChange={(e) => {
                  setSelectedBuildingId(e.target.value);
                  setSelectedRoomId(null);
                }}
                className="text-xs border border-[#D8E0E8] bg-white rounded-sm px-2.5 py-1 font-medium text-[#0B2239]"
              >
                {buildings.map((item) => (
                  <option key={item.id} value={item.id}>
                    {item.name} ({item.wardNumber})
                  </option>
                ))}
              </select>
            )}
            {b && (
              <Link
                to={`/app/buildings/${b.id}`}
                className="px-2.5 py-1 border border-[#D8E0E8] bg-white rounded-sm text-xs font-medium hover:bg-slate-50 flex items-center gap-1"
              >
                <span>2D Facility Detail</span>
                <ArrowRight className="w-3 h-3" />
              </Link>
            )}
          </div>
        }
      />

      {detailQuery.isLoading && <LoadingState label="Constructing 3D floor & room telemetry..." />}
      {detailQuery.isError && <ErrorState message={(detailQuery.error as Error).message} />}

      {b && (
        <>
          {/* KPI Strip */}
          <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-6 gap-2">
            <OperationalKpiCell
              label="Facility CO2"
              value={avgCo2 !== null ? Math.round(avgCo2) : '—'}
              unit="ppm"
              freshness="Ventilation proxy"
              tone={avgCo2 !== null && avgCo2 >= 1000 ? 'red' : avgCo2 !== null && avgCo2 >= 800 ? 'amber' : 'teal'}
            />
            <OperationalKpiCell
              label="Indoor PM2.5"
              value={avgPm25 ?? '—'}
              unit="µg/m³"
              freshness={`${rooms.length} 3D zone(s)`}
              tone={avgPm25 !== null && avgPm25 >= 35 ? 'red' : 'default'}
            />
            <OperationalKpiCell
              label="Host Ward Outdoor PM2.5"
              value={outdoor?.pm25 ?? '—'}
              unit="µg/m³"
              freshness={ioRatio !== null ? `I/O Ratio ${ioRatio}` : 'Ambient context'}
              tone={ioRatio !== null && ioRatio > 0.7 ? 'amber' : 'teal'}
            />
            <OperationalKpiCell
              label="Temp / RH"
              value={`${avgTemp ?? '—'}° / ${avgRh ?? '—'}%`}
              unit="comfort"
              freshness="ASHRAE band"
            />
            <OperationalKpiCell
              label="Online Nodes"
              value={`${rooms.filter((r) => r.sensor?.status === 'ONLINE').length}/${rooms.length}`}
              unit="active"
              freshness="3D Telemetry"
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

          {/* 3D Interactive Building Twin */}
          <Building3DTwin
            buildingName={b.name}
            floors={floors}
            rooms={rooms}
            selectedRoomId={activeRoom?.id ?? null}
            onSelectRoom={(id) => setSelectedRoomId(id)}
            heightClass="h-[460px]"
          />

          {/* Selected Room Inspector + 24h Trend */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
            <div className="lg:col-span-5 kulo-panel overflow-hidden">
              <div className="kulo-panel-header">
                <span className="text-xs font-bold text-[#0B2239] uppercase flex items-center gap-1.5">
                  <Building2 className="w-3.5 h-3.5 text-teal-700" />
                  <span>Selected 3D Zone Inspector</span>
                </span>
                {activeRoom?.sensor && <SensorHealthBadge status={activeRoom.sensor.status as any} />}
              </div>
              {activeRoom ? (
                <div className="p-3.5 space-y-3 text-xs">
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <div className="text-sm font-bold text-slate-900">{activeRoom.name}</div>
                      <div className="text-[11px] text-slate-500">
                        {activeRoom.zoneType} · Capacity {activeRoom.capacity ?? '—'} · {activeRoom.ventilationType ?? 'Standard'}
                      </div>
                    </div>
                    {activeRoom.sensor && (
                      <span className="font-mono text-[10px] px-2 py-0.5 bg-slate-100 rounded-sm text-slate-700">
                        {activeRoom.sensor.nodeId}
                      </span>
                    )}
                  </div>

                  <div className="grid grid-cols-3 gap-2">
                    <div className="p-2 bg-slate-50 border border-slate-200 rounded-sm">
                      <div className="text-[10px] text-slate-500 uppercase">CO2</div>
                      <div className="text-sm font-bold font-mono text-slate-900">{activeRoom.metrics.co2 ?? '—'} ppm</div>
                    </div>
                    <div className="p-2 bg-slate-50 border border-slate-200 rounded-sm">
                      <div className="text-[10px] text-slate-500 uppercase">PM2.5</div>
                      <div className="text-sm font-bold font-mono text-slate-900">{activeRoom.metrics.pm25 ?? '—'} µg/m³</div>
                    </div>
                    <div className="p-2 bg-slate-50 border border-slate-200 rounded-sm">
                      <div className="text-[10px] text-slate-500 uppercase">PM10</div>
                      <div className="text-sm font-bold font-mono text-slate-900">{activeRoom.metrics.pm10 ?? '—'} µg/m³</div>
                    </div>
                    <div className="p-2 bg-slate-50 border border-slate-200 rounded-sm">
                      <div className="text-[10px] text-slate-500 uppercase">Temp</div>
                      <div className="text-sm font-bold font-mono text-slate-900">{activeRoom.metrics.temperature ?? '—'} °C</div>
                    </div>
                    <div className="p-2 bg-slate-50 border border-slate-200 rounded-sm">
                      <div className="text-[10px] text-slate-500 uppercase">Humidity</div>
                      <div className="text-sm font-bold font-mono text-slate-900">{activeRoom.metrics.humidity ?? '—'} %</div>
                    </div>
                    <div className="p-2 bg-slate-50 border border-slate-200 rounded-sm">
                      <div className="text-[10px] text-slate-500 uppercase">TVOC</div>
                      <div className="text-sm font-bold font-mono text-slate-900">{activeRoom.metrics.voc ?? '—'} ppb</div>
                    </div>
                  </div>

                  <div className="flex flex-wrap gap-2 text-[10px]">
                    <span className="px-2 py-0.5 rounded-sm bg-slate-100 text-slate-700 font-semibold">
                      Ventilation: {activeRoom.evaluation?.ventilationStatus ?? 'OK'}
                    </span>
                    <span className="px-2 py-0.5 rounded-sm bg-slate-100 text-slate-700 font-semibold">
                      Particulate: {activeRoom.evaluation?.particulateStatus ?? 'OK'}
                    </span>
                    <span className="px-2 py-0.5 rounded-sm bg-slate-100 text-slate-700 font-semibold">
                      Thermal: {activeRoom.evaluation?.thermalComfortStatus ?? 'OK'}
                    </span>
                  </div>
                </div>
              ) : (
                <div className="p-6 text-xs text-slate-500 text-center">No rooms available for this facility.</div>
              )}
            </div>

            <div className="lg:col-span-7">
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
          </div>

          {/* Alerts + Room Table */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
            <div className="lg:col-span-7 kulo-panel overflow-hidden">
              <div className="kulo-panel-header">
                <span className="text-xs font-bold text-[#0B2239] uppercase flex items-center gap-1.5">
                  <Wind className="w-3.5 h-3.5 text-teal-700" />
                  <span>All Monitored 3D Zones ({rooms.length})</span>
                </span>
                <Radio className="w-3.5 h-3.5 text-slate-400" />
              </div>
              <div className="overflow-x-auto">
                <table className="kulo-table">
                  <thead>
                    <tr>
                      <th>Room / Zone</th>
                      <th>Ventilation</th>
                      <th className="text-right">CO2</th>
                      <th className="text-right">PM2.5</th>
                      <th className="text-right">Temp / RH</th>
                    </tr>
                  </thead>
                  <tbody>
                    {rooms.map((rm) => (
                      <tr
                        key={rm.id}
                        onClick={() => setSelectedRoomId(rm.id)}
                        className={`cursor-pointer ${activeRoom?.id === rm.id ? 'bg-sky-50/70' : ''}`}
                      >
                        <td className="font-semibold text-[#0B2239]">{rm.name}</td>
                        <td className="text-[11px] text-slate-600">{rm.ventilationType ?? '—'}</td>
                        <td className="text-right font-mono">{rm.metrics.co2 ?? '—'} ppm</td>
                        <td className="text-right font-mono">{rm.metrics.pm25 ?? '—'} µg/m³</td>
                        <td className="text-right font-mono">
                          {rm.metrics.temperature ?? '—'}° / {rm.metrics.humidity ?? '—'}%
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>

            <div className="lg:col-span-5 kulo-panel overflow-hidden">
              <div className="kulo-panel-header">
                <span className="text-xs font-bold text-[#0B2239] uppercase flex items-center gap-1.5">
                  <ShieldAlert className="w-3.5 h-3.5 text-rose-600" />
                  <span>Facility Indoor Alerts ({alerts.length})</span>
                </span>
              </div>
              <div className="divide-y divide-slate-100">
                {alerts.map((a) => (
                  <div key={a.id} className="p-3 text-xs space-y-1">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-semibold text-slate-900">{a.trigger_rule}</span>
                      <SeverityBadge severity={a.severity} />
                    </div>
                    <div className="text-[11px] text-slate-500">
                      {a.parameter}: {a.current_value} {a.unit} · {a.status}
                    </div>
                  </div>
                ))}
                {alerts.length === 0 && (
                  <div className="p-4 text-xs text-slate-500 text-center">No active indoor alerts for this building.</div>
                )}
              </div>
            </div>
          </div>
        </>
      )}
    </div>
  );
}
