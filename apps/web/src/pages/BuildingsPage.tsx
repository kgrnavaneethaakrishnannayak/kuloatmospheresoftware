import React, { useEffect, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { Building2, Search } from 'lucide-react';
import { CartesianGrid, Legend, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { useAppStore } from '../store/useAppStore';
import { apiFetch } from '../lib/api';
import {
  DataStatusBadge,
  EmptyState,
  ErrorState,
  LoadingState,
  SensorHealthBadge,
  SeverityBadge,
  formatRelativeTime,
} from '../components/StatusBadges';
import { Building3DTwin } from '../components/Building3DTwin';

export function BuildingsPage() {
  const { buildingId: routeBuildingId } = useParams<{ buildingId?: string }>();
  const navigate = useNavigate();
  const { activeCityId, activeUserId, openDrawer } = useAppStore();
  const [searchParams] = useSearchParams();
  const [search, setSearch] = useState('');
  const [facilityType, setFacilityType] = useState('ALL');

  const dirQuery = useQuery({
    queryKey: ['buildings-dir', activeCityId, activeUserId, facilityType, search],
    queryFn: () =>
      apiFetch<{ buildings: any[] }>(
        `/buildings?cityId=${activeCityId}&facilityType=${facilityType}&search=${encodeURIComponent(search)}`
      ),
  });

  const selectedId = routeBuildingId || searchParams.get('id') || dirQuery.data?.buildings[0]?.id;

  useEffect(() => {
    const legacy = searchParams.get('id');
    if (legacy && !routeBuildingId) {
      navigate(`/app/buildings/${legacy}`, { replace: true });
    }
  }, [searchParams, routeBuildingId, navigate]);

  const detailQuery = useQuery({
    queryKey: ['building-detail', selectedId, activeUserId],
    queryFn: () => apiFetch<any>(`/buildings/${selectedId}`),
    enabled: Boolean(selectedId),
  });

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-base font-bold text-slate-900">Public Buildings & Room Telemetry</h1>
          <p className="text-xs text-slate-500">
            Hierarchy: City → Ward → Building → Floor → Room / Zone → Sensor
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="relative">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Filter buildings..."
              className="pl-8 pr-3 py-1 text-xs border border-kulo-border rounded-sm bg-white"
            />
          </div>
          <select
            aria-label="Filter facility type"
            value={facilityType}
            onChange={(e) => setFacilityType(e.target.value)}
            className="text-xs border border-kulo-border rounded-sm px-2 py-1 bg-white"
          >
            <option value="ALL">All Types</option>
            <option value="SCHOOL">School</option>
            <option value="HOSPITAL">Hospital</option>
            <option value="LIBRARY">Library</option>
            <option value="MUNICIPAL_OFFICE">Municipal Office</option>
            <option value="GOVERNMENT_BUILDING">Government Building</option>
            <option value="COMMUNITY_FACILITY">Community Facility</option>
          </select>
        </div>
      </div>

      <div className="grid grid-cols-1 xl:grid-cols-12 gap-4">
        {/* Directory List */}
        <div className="xl:col-span-4 kulo-panel flex flex-col max-h-[760px]">
          <div className="kulo-panel-header">
            <span className="text-xs font-semibold text-slate-800">
              Directory ({dirQuery.data?.buildings.length ?? 0})
            </span>
          </div>
          <div className="flex-1 overflow-y-auto divide-y divide-slate-100">
            {dirQuery.isLoading && <LoadingState label="Loading directory..." />}
            {dirQuery.data?.buildings.map((b) => (
                <button
                key={b.id}
                onClick={() => navigate(`/app/buildings/${b.id}`)}
                className={`w-full px-3.5 py-2.5 text-left hover:bg-slate-50 ${
                  selectedId === b.id ? 'bg-slate-100 border-l-2 border-l-kulo-navy' : ''
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-semibold text-slate-900 truncate">{b.name}</span>
                  <span className="font-mono text-[10px] text-slate-500">{b.wardNumber}</span>
                </div>
                <div className="text-[11px] text-slate-500 mt-0.5">
                  {b.facilityType} · {b.roomsCount} rooms · {b.sensorsOnline}/{b.sensorsTotal} online
                </div>
              </button>
            ))}
            {dirQuery.data?.buildings.length === 0 && (
              <div className="p-4 text-xs text-slate-500 text-center">No matching buildings accessible for your role.</div>
            )}
          </div>
        </div>

        {/* Building Detail View */}
        <div className="xl:col-span-8 space-y-4">
          {detailQuery.isLoading && <LoadingState label="Loading building floor/room telemetry..." />}
          {detailQuery.isError && <ErrorState message={(detailQuery.error as Error).message} />}
          {!selectedId && !dirQuery.isLoading && (
            <EmptyState title="Select a Building" description="Choose a monitored building from the directory." />
          )}
          {detailQuery.data && (
            <>
              <div className="kulo-panel p-4 flex flex-wrap items-start justify-between gap-3">
                <div className="flex items-start gap-3">
                  <div className="p-2 bg-slate-100 border border-kulo-border rounded-sm">
                    <Building2 className="w-5 h-5 text-kulo-navy" />
                  </div>
                  <div>
                    <div className="flex items-center gap-2">
                      <span className="font-mono text-[10px] font-bold px-1.5 py-0.5 bg-slate-100 border border-kulo-border rounded-sm">
                        {detailQuery.data.building.facilityType}
                      </span>
                      <DataStatusBadge status={detailQuery.data.dataStatus} compact />
                    </div>
                    <h2 className="text-sm font-bold text-slate-900 mt-1">{detailQuery.data.building.name}</h2>
                    <p className="text-xs text-slate-500">
                      {detailQuery.data.building.address} · {detailQuery.data.building.wardNumber} {detailQuery.data.building.wardName}
                    </p>
                  </div>
                </div>
                <div className="text-xs text-right text-slate-600">
                  <div>Hours: {detailQuery.data.building.operatingHours ?? 'N/A'}</div>
                  <div>Floors: {detailQuery.data.building.floorsCount} · Rooms: {detailQuery.data.rooms.length}</div>
                </div>
              </div>

              <Building3DTwin
                buildingName={detailQuery.data.building.name}
                floors={detailQuery.data.floors ?? []}
                rooms={detailQuery.data.rooms ?? []}
                heightClass="h-[340px]"
              />

              {/* Room / Zone Cards */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                {detailQuery.data.rooms.map((rm: any) => (
                  <div key={rm.id} className="kulo-panel p-3.5 space-y-2.5">
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <div className="text-xs font-bold text-slate-900">{rm.name}</div>
                        <div className="text-[11px] text-slate-500">
                          {rm.zoneType} {rm.ventilationType ? `· ${rm.ventilationType}` : ''}
                        </div>
                      </div>
                      {rm.sensor && (
                        <button onClick={() => openDrawer({ type: 'sensor', id: rm.sensor.id })}>
                          <SensorHealthBadge status={rm.sensor.status} />
                        </button>
                      )}
                    </div>

                    <div className="grid grid-cols-3 gap-2 text-[11px] font-mono tabular-nums bg-slate-50 p-2 rounded-sm border border-slate-100">
                      <div>
                        <span className="text-slate-500 block text-[10px]">CO2</span>
                        <strong>{rm.metrics.co2 ?? '—'}</strong> ppm
                      </div>
                      <div>
                        <span className="text-slate-500 block text-[10px]">PM2.5</span>
                        <strong>{rm.metrics.pm25 ?? '—'}</strong> µg/m³
                      </div>
                      <div>
                        <span className="text-slate-500 block text-[10px]">PM10</span>
                        <strong>{rm.metrics.pm10 ?? '—'}</strong> µg/m³
                      </div>
                      <div>
                        <span className="text-slate-500 block text-[10px]">TEMP</span>
                        <strong>{rm.metrics.temperature ?? '—'}</strong> °C
                      </div>
                      <div>
                        <span className="text-slate-500 block text-[10px]">RH</span>
                        <strong>{rm.metrics.humidity ?? '—'}</strong> %
                      </div>
                      <div>
                        <span className="text-slate-500 block text-[10px]">VOC</span>
                        <strong>{rm.metrics.voc ?? '—'}</strong> idx
                      </div>
                    </div>

                    {rm.evaluation.advisories.length > 0 ? (
                      <div className="p-2 border border-amber-200 bg-amber-50/70 rounded-sm text-[11px] text-amber-950 space-y-1">
                        <div className="font-semibold">{rm.evaluation.advisories[0].title}</div>
                        <div>{rm.evaluation.advisories[0].recommendedAction}</div>
                      </div>
                    ) : (
                      <div className="text-[11px] text-teal-800">Ventilation & particulate indicators within configured guidance.</div>
                    )}

                    <div className="text-[10px] text-slate-400 flex justify-between">
                      <span>Node: {rm.sensor?.nodeId ?? 'Unassigned'}</span>
                      <span>Updated {formatRelativeTime(rm.lastObserved)}</span>
                    </div>
                  </div>
                ))}
              </div>

              {/* 24h Indoor Trend */}
              <div className="kulo-panel p-3.5">
                <div className="flex items-center justify-between mb-2">
                  <span className="text-xs font-semibold text-slate-800">24-Hour Building Indoor Trend (CO2 & PM2.5)</span>
                  <DataStatusBadge status="SIMULATED" compact />
                </div>
                <div className="h-56">
                  <ResponsiveContainer width="100%" height="100%">
                    <LineChart data={detailQuery.data.trend24h}>
                      <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                      <XAxis dataKey="timestamp" tickFormatter={(v) => String(v).slice(11, 16)} tick={{ fontSize: 10 }} />
                      <YAxis yAxisId="left" tick={{ fontSize: 10 }} width={36} />
                      <YAxis yAxisId="right" orientation="right" tick={{ fontSize: 10 }} width={36} />
                      <Tooltip />
                      <Legend wrapperStyle={{ fontSize: 11 }} />
                      <Line yAxisId="left" type="monotone" dataKey="co2" name="CO2 (ppm)" stroke="#0F2942" strokeWidth={2} dot={false} />
                      <Line yAxisId="right" type="monotone" dataKey="pm25" name="PM2.5 (µg/m³)" stroke="#0D9488" strokeWidth={1.8} dot={false} />
                    </LineChart>
                  </ResponsiveContainer>
                </div>
              </div>

              {/* Facility Alerts */}
              {detailQuery.data.alerts.length > 0 && (
                <div className="kulo-panel overflow-hidden">
                  <div className="kulo-panel-header">
                    <span className="text-xs font-semibold text-slate-800">Building Alert History</span>
                  </div>
                  <div className="divide-y divide-slate-100">
                    {detailQuery.data.alerts.map((a: any) => (
                      <div key={a.id} className="px-3.5 py-2 text-xs flex items-center justify-between gap-2">
                        <div>
                          <div className="font-medium text-slate-800">{a.trigger_rule}</div>
                          <div className="text-[11px] text-slate-500">Status: {a.status} · Started {formatRelativeTime(a.start_time)}</div>
                        </div>
                        <SeverityBadge severity={a.severity} />
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </>
          )}
        </div>
      </div>
    </div>
  );
}
