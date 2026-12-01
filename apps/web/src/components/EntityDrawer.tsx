import React from 'react';
import { useQuery } from '@tanstack/react-query';
import { useNavigate } from 'react-router-dom';
import { X, ArrowUpRight, MapPin, Building2, Radio, AlertTriangle, Home, Trees } from 'lucide-react';
import { ResponsiveContainer, AreaChart, Area, XAxis, YAxis, Tooltip } from 'recharts';
import { useAppStore } from '../store/useAppStore';
import { apiFetch } from '../lib/api';
import {
  DataStatusBadge,
  LoadingState,
  QualityFlagBadge,
  SensorHealthBadge,
  SeverityBadge,
  formatRelativeTime,
} from './StatusBadges';

export function EntityDrawer() {
  const { drawer, openDrawer } = useAppStore();
  const navigate = useNavigate();

  const wardQuery = useQuery({
    queryKey: ['drawer-ward', drawer?.id],
    queryFn: () => apiFetch<any>(`/wards/${drawer!.id}?hours=24`),
    enabled: drawer?.type === 'ward',
  });

  const sensorQuery = useQuery({
    queryKey: ['drawer-sensor', drawer?.id],
    queryFn: () => apiFetch<any>(`/sensors/${drawer!.id}?hours=24`),
    enabled: drawer?.type === 'sensor',
  });

  const buildingQuery = useQuery({
    queryKey: ['drawer-building', drawer?.id],
    queryFn: () => apiFetch<any>(`/buildings/${drawer!.id}`),
    enabled: drawer?.type === 'building',
  });

  if (!drawer) return null;

  return (
    <div className="fixed inset-y-0 right-0 z-[1000] w-full max-w-md bg-white border-l border-kulo-border shadow-xl flex flex-col">
      <div className="px-4 py-3 border-b border-kulo-border bg-slate-50 flex items-center justify-between">
        <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-slate-700">
          {drawer.type === 'ward' && <MapPin className="w-4 h-4 text-teal-700" />}
          {drawer.type === 'sensor' && <Radio className="w-4 h-4 text-teal-700" />}
          {drawer.type === 'building' && <Building2 className="w-4 h-4 text-kulo-navy" />}
          <span>{drawer.type} Inspector</span>
        </div>
        <button
          onClick={() => openDrawer(null)}
          aria-label="Close detail drawer"
          className="p-1 text-slate-500 hover:text-slate-900 rounded-sm hover:bg-slate-200/60"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      <div className="flex-1 overflow-y-auto p-4 space-y-4 text-xs">
        {drawer.type === 'ward' && (
          <>
            {wardQuery.isLoading && <LoadingState label="Loading ward telemetry..." />}
            {wardQuery.data && (
              <>
                <div>
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-mono text-[11px] font-semibold text-teal-700">
                      {wardQuery.data.ward.wardNumber}
                    </span>
                    <DataStatusBadge status="DEMO" compact />
                  </div>
                  <h3 className="text-base font-bold text-slate-900 mt-0.5">{wardQuery.data.ward.name}</h3>
                  <p className="text-slate-500">{wardQuery.data.ward.zoneLabel} · {wardQuery.data.ward.areaSqKm} km²</p>
                </div>

                {wardQuery.data.coverage.status === 'NO_OUTDOOR_MONITORING' ? (
                  <div className="p-3 border border-slate-300 bg-slate-50 rounded-sm text-slate-700">
                    <strong>Coverage Gap:</strong> No outdoor monitoring stations are deployed in this ward.
                  </div>
                ) : (
                  <>
                    <div className="grid grid-cols-3 gap-2">
                      {wardQuery.data.parameterSummaries
                        .filter((p: any) => ['PM2_5', 'PM10', 'NO2'].includes(p.parameter))
                        .map((p: any) => (
                          <div key={p.parameter} className="p-2.5 border border-kulo-border rounded-sm bg-slate-50/50">
                            <div className="text-[10px] text-slate-500 font-semibold">{p.label}</div>
                            <div className="text-base font-bold font-mono tabular-nums text-slate-900 mt-0.5">
                              {p.currentValue ?? '—'} <span className="text-[10px] font-normal text-slate-500">{p.unit}</span>
                            </div>
                          </div>
                        ))}
                    </div>

                    {wardQuery.data.trendSeries?.length > 0 && (
                      <div className="border border-kulo-border rounded-sm p-3">
                        <div className="font-semibold text-slate-700 mb-2">24-Hour Outdoor PM2.5 Trend (µg/m³)</div>
                        <div className="h-36">
                          <ResponsiveContainer width="100%" height="100%">
                            <AreaChart data={wardQuery.data.trendSeries}>
                              <XAxis dataKey="timestamp" tickFormatter={(v) => String(v).slice(11, 16)} tick={{ fontSize: 10 }} />
                              <YAxis tick={{ fontSize: 10 }} width={30} />
                              <Tooltip labelFormatter={(v) => String(v).slice(0, 16).replace('T', ' ')} />
                              <Area type="monotone" dataKey="pm25" stroke="#0D9488" fill="#0D9488" fillOpacity={0.14} strokeWidth={1.8} />
                            </AreaChart>
                          </ResponsiveContainer>
                        </div>
                      </div>
                    )}
                  </>
                )}

                {wardQuery.data.inventory && (
                  <div className="border border-kulo-border rounded-sm p-3 space-y-2.5 bg-slate-50/40">
                    <div className="flex items-center justify-between">
                      <span className="font-semibold text-slate-800 flex items-center gap-1.5">
                        <Home className="w-3.5 h-3.5 text-kulo-navy" />
                        Houses, Parks &amp; Civic Inventory
                      </span>
                      <span className="text-[10px] font-mono text-slate-500">DEMO</span>
                    </div>
                    <div className="grid grid-cols-3 gap-2">
                      <div className="p-2 bg-white border border-slate-200 rounded-sm">
                        <span className="text-[10px] text-slate-500 block">Total Houses</span>
                        <strong className="font-mono text-slate-900">{wardQuery.data.inventory.totalHouses.toLocaleString()}</strong>
                      </div>
                      <div className="p-2 bg-white border border-slate-200 rounded-sm">
                        <span className="text-[10px] text-slate-500 block">Parks</span>
                        <strong className="font-mono text-emerald-700">{wardQuery.data.inventory.totalParks}</strong>
                      </div>
                      <div className="p-2 bg-white border border-slate-200 rounded-sm">
                        <span className="text-[10px] text-slate-500 block">Green Cover</span>
                        <strong className="font-mono text-emerald-700">{wardQuery.data.inventory.greenCoverPct}%</strong>
                      </div>
                      <div className="p-2 bg-white border border-slate-200 rounded-sm">
                        <span className="text-[10px] text-slate-500 block">Apartments</span>
                        <strong className="font-mono text-slate-900">{wardQuery.data.inventory.apartmentsFlats.toLocaleString()}</strong>
                      </div>
                      <div className="p-2 bg-white border border-slate-200 rounded-sm">
                        <span className="text-[10px] text-slate-500 block">Schools</span>
                        <strong className="font-mono text-slate-900">{wardQuery.data.inventory.schoolsCount}</strong>
                      </div>
                      <div className="p-2 bg-white border border-slate-200 rounded-sm">
                        <span className="text-[10px] text-slate-500 block">Hospitals</span>
                        <strong className="font-mono text-slate-900">{wardQuery.data.inventory.hospitalsCount}</strong>
                      </div>
                    </div>
                    {wardQuery.data.parks?.length > 0 && (
                      <div className="pt-1 border-t border-slate-200 space-y-1">
                        <div className="text-[10px] font-semibold text-slate-600 flex items-center gap-1">
                          <Trees className="w-3 h-3 text-emerald-700" />
                          <span>Key Parks ({wardQuery.data.parks.length})</span>
                        </div>
                        {wardQuery.data.parks.map((pk: any) => (
                          <div key={pk.id} className="flex items-center justify-between text-[11px]">
                            <span className="text-slate-800 truncate pr-2">{pk.name}</span>
                            <span className="font-mono text-slate-500 shrink-0">{pk.areaHectares} ha</span>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                )}

                <div>
                  <div className="font-semibold text-slate-700 mb-1.5">Ward Sensors ({wardQuery.data.sensors.length})</div>
                  <div className="divide-y divide-slate-100 border border-kulo-border rounded-sm">
                    {wardQuery.data.sensors.map((s: any) => (
                      <button
                        key={s.id}
                        onClick={() => openDrawer({ type: 'sensor', id: s.id })}
                        className="w-full px-3 py-2 flex items-center justify-between text-left hover:bg-slate-50"
                      >
                        <div>
                          <div className="font-medium text-slate-800">{s.nodeId} · {s.name}</div>
                          <div className="text-[10px] text-slate-500">{s.environmentType} · Last seen {formatRelativeTime(s.lastSeen)}</div>
                        </div>
                        <SensorHealthBadge status={s.status} />
                      </button>
                    ))}
                    {wardQuery.data.sensors.length === 0 && (
                      <div className="px-3 py-2 text-slate-500">No sensors assigned to this ward.</div>
                    )}
                  </div>
                </div>

                <button
                  onClick={() => {
                    openDrawer(null);
                    navigate(`/app/wards/${wardQuery.data.ward.id}`);
                  }}
                  className="w-full py-2 px-3 bg-kulo-navy text-white font-medium rounded-sm flex items-center justify-center gap-1.5 hover:bg-slate-800"
                >
                  <span>Open Full Ward Intelligence</span>
                  <ArrowUpRight className="w-3.5 h-3.5" />
                </button>
              </>
            )}
          </>
        )}

        {drawer.type === 'sensor' && (
          <>
            {sensorQuery.isLoading && <LoadingState label="Loading sensor telemetry..." />}
            {sensorQuery.data && (
              <>
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <div className="font-mono text-[11px] font-semibold text-teal-700">{sensorQuery.data.sensor.nodeId}</div>
                    <h3 className="text-base font-bold text-slate-900">{sensorQuery.data.sensor.name}</h3>
                    <p className="text-slate-500">
                      {sensorQuery.data.sensor.wardNumber} {sensorQuery.data.sensor.wardName} · {sensorQuery.data.sensor.environmentType}
                    </p>
                  </div>
                  <SensorHealthBadge status={sensorQuery.data.sensor.status} />
                </div>

                <div className="grid grid-cols-2 gap-2 text-[11px]">
                  <div className="p-2 border border-kulo-border rounded-sm">
                    <div className="text-slate-500">Last Communication</div>
                    <div className="font-mono font-semibold text-slate-800">{formatRelativeTime(sensorQuery.data.sensor.lastSeen)}</div>
                  </div>
                  <div className="p-2 border border-kulo-border rounded-sm">
                    <div className="text-slate-500">24h Completeness</div>
                    <div className="font-mono font-semibold tabular-nums text-slate-800">{sensorQuery.data.sensor.dataCompleteness24h}%</div>
                  </div>
                  <div className="p-2 border border-kulo-border rounded-sm">
                    <div className="text-slate-500">Power / Battery</div>
                    <div className="font-mono font-semibold text-slate-800">
                      {sensorQuery.data.sensor.powerSource}
                      {sensorQuery.data.sensor.batteryPct !== null ? ` (${sensorQuery.data.sensor.batteryPct}%)` : ''}
                    </div>
                  </div>
                  <div className="p-2 border border-kulo-border rounded-sm">
                    <div className="text-slate-500">Calibration Due</div>
                    <div className="font-mono font-semibold text-slate-800">{sensorQuery.data.sensor.calibrationDueDate.slice(0, 10)}</div>
                  </div>
                </div>

                <div>
                  <div className="font-semibold text-slate-700 mb-1.5">Recent Observations & Quality Flags</div>
                  <div className="border border-kulo-border rounded-sm overflow-hidden">
                    <table className="kulo-table">
                      <thead>
                        <tr>
                          <th>Param</th>
                          <th>Raw</th>
                          <th>Validated</th>
                          <th>QA Flag</th>
                        </tr>
                      </thead>
                      <tbody>
                        {sensorQuery.data.observations.slice(0, 10).map((o: any) => (
                          <tr key={o.id}>
                            <td className="font-mono font-medium">{o.parameter}</td>
                            <td className="font-mono tabular-nums">{o.rawValue} {o.unit}</td>
                            <td className="font-mono tabular-nums">{o.validatedValue ?? 'NULL'}</td>
                            <td><QualityFlagBadge flag={o.qualityFlag} /></td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>

                <button
                  onClick={() => {
                    openDrawer(null);
                    navigate(`/app/sensors/${sensorQuery.data.sensor.id}`);
                  }}
                  className="w-full py-2 px-3 bg-kulo-navy text-white font-medium rounded-sm flex items-center justify-center gap-1.5 hover:bg-slate-800"
                >
                  <span>Open Full Device Diagnostics</span>
                  <ArrowUpRight className="w-3.5 h-3.5" />
                </button>
              </>
            )}
          </>
        )}

        {drawer.type === 'building' && (
          <>
            {buildingQuery.isLoading && <LoadingState label="Loading indoor facility..." />}
            {buildingQuery.isError && (
              <div className="p-3 border border-amber-300 bg-amber-50 text-amber-900 rounded-sm">
                {(buildingQuery.error as Error).message}
              </div>
            )}
            {buildingQuery.data && (
              <>
                <div>
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-mono text-[11px] font-semibold text-kulo-navy">
                      INDOOR · {buildingQuery.data.building.facilityType}
                    </span>
                    <DataStatusBadge status={buildingQuery.data.dataStatus} compact />
                  </div>
                  <h3 className="text-base font-bold text-slate-900 mt-0.5">{buildingQuery.data.building.name}</h3>
                  <p className="text-slate-500">{buildingQuery.data.building.address}</p>
                </div>

                <div>
                  <div className="font-semibold text-slate-700 mb-1.5">Monitored Rooms / Zones ({buildingQuery.data.rooms.length})</div>
                  <div className="space-y-2">
                    {buildingQuery.data.rooms.map((rm: any) => (
                      <div key={rm.id} className="p-2.5 border border-kulo-border rounded-sm bg-slate-50/50">
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-semibold text-slate-800">{rm.name}</span>
                          {rm.sensor && <SensorHealthBadge status={rm.sensor.status} />}
                        </div>
                        <div className="grid grid-cols-3 gap-2 mt-2 font-mono tabular-nums text-[11px]">
                          <div>CO2: <strong>{rm.metrics.co2 ?? '—'}</strong> ppm</div>
                          <div>PM2.5: <strong>{rm.metrics.pm25 ?? '—'}</strong> µg/m³</div>
                          <div>Temp: <strong>{rm.metrics.temperature ?? '—'}</strong> °C</div>
                        </div>
                        {rm.evaluation.advisories.length > 0 && (
                          <div className="mt-2 pt-2 border-t border-slate-200 flex items-start gap-1.5 text-[11px] text-amber-900">
                            <AlertTriangle className="w-3.5 h-3.5 shrink-0 mt-0.5 text-amber-600" />
                            <span>{rm.evaluation.advisories[0].title}</span>
                          </div>
                        )}
                      </div>
                    ))}
                  </div>
                </div>

                {buildingQuery.data.alerts?.length > 0 && (
                  <div>
                    <div className="font-semibold text-slate-700 mb-1.5">Facility Alerts</div>
                    <div className="space-y-1.5">
                      {buildingQuery.data.alerts.slice(0, 3).map((a: any) => (
                        <div key={a.id} className="p-2 border border-kulo-border rounded-sm flex items-center justify-between gap-2">
                          <span className="text-[11px] text-slate-800">{a.trigger_rule}</span>
                          <SeverityBadge severity={a.severity} />
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                <button
                  onClick={() => {
                    openDrawer(null);
                    navigate(`/app/buildings/${buildingQuery.data.building.id}`);
                  }}
                  className="w-full py-2 px-3 bg-kulo-navy text-white font-medium rounded-sm flex items-center justify-center gap-1.5 hover:bg-slate-800"
                >
                  <span>Open Building Indoor Dashboard</span>
                  <ArrowUpRight className="w-3.5 h-3.5" />
                </button>
              </>
            )}
          </>
        )}
      </div>
    </div>
  );
}
