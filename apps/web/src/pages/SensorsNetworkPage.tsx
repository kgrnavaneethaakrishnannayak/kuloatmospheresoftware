import React, { useEffect, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { CheckCircle2, ChevronLeft, ChevronRight, Cpu, Play, Plus, Radio, Search, Wrench } from 'lucide-react';
import { hasPermission } from '@kulo/shared';
import { useAppStore } from '../store/useAppStore';
import { apiFetch } from '../lib/api';
import {
  DataStatusBadge,
  ErrorState,
  LoadingState,
  QualityFlagBadge,
  SensorHealthBadge,
  formatRelativeTime,
} from '../components/StatusBadges';

const PAGE_SIZE = 10;

export function SensorsNetworkPage() {
  const { sensorId: routeSensorId } = useParams<{ sensorId?: string }>();
  const navigate = useNavigate();
  const { activeCityId, activeRole } = useAppStore();
  const queryClient = useQueryClient();
  const [searchParams] = useSearchParams();
  const [statusFilter, setStatusFilter] = useState('ALL');
  const [envFilter, setEnvFilter] = useState('ALL');
  const [paramFilter, setParamFilter] = useState('ALL');
  const [wardFilter, setWardFilter] = useState('ALL');
  const [buildingFilter, setBuildingFilter] = useState('ALL');
  const [dataStatusFilter, setDataStatusFilter] = useState('ALL');
  const [deploymentFilter, setDeploymentFilter] = useState('ALL');
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);

  const [showIntegration, setShowIntegration] = useState(false);
  const [newNodeId, setNewNodeId] = useState('KULO-HW-NEW-01');
  const [newName, setNewName] = useState('New Physical Ambient Node');
  const [newWardId, setNewWardId] = useState('delhi-mcd-104');
  const [newEnvType, setNewEnvType] = useState<'OUTDOOR' | 'INDOOR'>('OUTDOOR');
  const [newProtocol, setNewProtocol] = useState<'HTTP_WEBHOOK' | 'MQTT' | 'CPCB_API'>('HTTP_WEBHOOK');
  const [provisionResult, setProvisionResult] = useState<any | null>(null);
  const [integrationError, setIntegrationError] = useState<string | null>(null);

  const [maintAction, setMaintAction] = useState<'CALIBRATION' | 'CLEANING' | 'BATTERY_REPLACEMENT' | 'FIRMWARE_UPDATE' | 'INSPECTION'>('CALIBRATION');
  const [maintBy, setMaintBy] = useState('Field Technician');
  const [maintNotes, setMaintNotes] = useState('');

  const wardsQuery = useQuery({
    queryKey: ['sensors-wards', activeCityId],
    queryFn: () => apiFetch<{ wards: any[] }>(`/wards?cityId=${activeCityId}&includeGeometry=false`),
  });
  const buildingsQuery = useQuery({
    queryKey: ['sensors-bldgs', activeCityId],
    queryFn: () => apiFetch<{ buildings: any[] }>(`/buildings?cityId=${activeCityId}`),
  });

  const sensorsQuery = useQuery({
    queryKey: ['sensors-inv', activeCityId, statusFilter, envFilter, paramFilter, wardFilter, buildingFilter, search],
    queryFn: () =>
      apiFetch<{ sensors: any[] }>(
        `/sensors?cityId=${activeCityId}&status=${statusFilter}&environmentType=${envFilter}&parameter=${paramFilter}&wardId=${wardFilter}&buildingId=${buildingFilter}&search=${encodeURIComponent(search)}`
      ),
  });

  const sensors = (sensorsQuery.data?.sensors ?? []).filter(
    (s) =>
      (dataStatusFilter === 'ALL' || s.dataStatus === dataStatusFilter) &&
      (deploymentFilter === 'ALL' || s.deploymentType === deploymentFilter)
  );
  const totalPages = Math.max(1, Math.ceil(sensors.length / PAGE_SIZE));
  const safePage = Math.min(page, totalPages);
  const pagedSensors = sensors.slice((safePage - 1) * PAGE_SIZE, safePage * PAGE_SIZE);

  const selectedSensorId = routeSensorId || searchParams.get('id') || sensors[0]?.id;

  useEffect(() => {
    setPage(1);
  }, [statusFilter, envFilter, paramFilter, wardFilter, buildingFilter, dataStatusFilter, search]);

  useEffect(() => {
    const legacy = searchParams.get('id');
    if (legacy && !routeSensorId) {
      navigate(`/app/sensors/${legacy}`, { replace: true });
    }
  }, [searchParams, routeSensorId, navigate]);

  const detailQuery = useQuery({
    queryKey: ['sensor-detail', selectedSensorId],
    queryFn: () => apiFetch<any>(`/sensors/${selectedSensorId}?hours=48`),
    enabled: Boolean(selectedSensorId),
  });

  const logMaintMut = useMutation({
    mutationFn: () =>
      apiFetch(`/sensors/${selectedSensorId}/maintenance`, {
        method: 'POST',
        body: JSON.stringify({
          actionType: maintAction,
          performedBy: maintBy,
          notes: maintNotes,
          nextDueDays: maintAction === 'CALIBRATION' ? 180 : undefined,
        }),
      }),
    onSuccess: () => {
      setMaintNotes('');
      queryClient.invalidateQueries({ queryKey: ['sensor-detail', selectedSensorId] });
      queryClient.invalidateQueries({ queryKey: ['sensors-inv'] });
    },
  });

  const canLogMaint = hasPermission(activeRole, 'MANAGE_INTERVENTIONS');
  const canIntegrate = hasPermission(activeRole, 'CONFIGURE_DATA_SOURCES');

  const registerDeviceMut = useMutation({
    mutationFn: () =>
      apiFetch<any>('/devices/register', {
        method: 'POST',
        body: JSON.stringify({
          nodeId: newNodeId,
          name: newName,
          cityId: activeCityId,
          wardId: newWardId,
          environmentType: newEnvType,
          protocol: newProtocol,
        }),
      }),
    onSuccess: (res) => {
      setIntegrationError(null);
      setProvisionResult(res);
      queryClient.invalidateQueries({ queryKey: ['sensors-inv'] });
    },
    onError: (err: Error) => setIntegrationError(err.message),
  });

  const testIngestMut = useMutation({
    mutationFn: (sensorId: string) => apiFetch<any>(`/devices/${sensorId}/test-ingest`, { method: 'POST' }),
    onSuccess: (res) => {
      setIntegrationError(null);
      setProvisionResult((prev: any) => (prev ? { ...prev, verifiedLive: res } : { verifiedLive: res }));
      queryClient.invalidateQueries({ queryKey: ['sensors-inv'] });
      queryClient.invalidateQueries({ queryKey: ['ward-intelligence-overview'] });
    },
    onError: (err: Error) => setIntegrationError(err.message),
  });

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-base font-bold text-slate-900">Sensors & Network Health</h1>
          <p className="text-xs text-slate-500">
            Device inventory, communication freshness, calibration & maintenance history, and raw vs validated data-quality inspection.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="relative">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Node ID or location..."
              className="pl-8 pr-2.5 py-1 text-xs border border-kulo-border rounded-sm bg-white"
            />
          </div>
          <select aria-label="Status filter" value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)} className="text-xs border border-kulo-border rounded-sm px-2 py-1 bg-white">
            <option value="ALL">All Statuses</option>
            <option value="ONLINE">Online</option>
            <option value="DELAYED">Delayed</option>
            <option value="OFFLINE">Offline</option>
            <option value="MAINTENANCE">Maintenance</option>
          </select>
          <select aria-label="Environment filter" value={envFilter} onChange={(e) => setEnvFilter(e.target.value)} className="text-xs border border-kulo-border rounded-sm px-2 py-1 bg-white">
            <option value="ALL">Outdoor + Indoor</option>
            <option value="OUTDOOR">Outdoor</option>
            <option value="INDOOR">Indoor</option>
          </select>
          <select aria-label="Ward filter" value={wardFilter} onChange={(e) => setWardFilter(e.target.value)} className="text-xs border border-kulo-border rounded-sm px-2 py-1 bg-white">
            <option value="ALL">All Wards</option>
            {(wardsQuery.data?.wards ?? []).map((w) => (
              <option key={w.wardId} value={w.wardId}>{w.wardNumber}</option>
            ))}
          </select>
          <select aria-label="Building filter" value={buildingFilter} onChange={(e) => setBuildingFilter(e.target.value)} className="text-xs border border-kulo-border rounded-sm px-2 py-1 bg-white max-w-[160px]">
            <option value="ALL">All Buildings</option>
            {(buildingsQuery.data?.buildings ?? []).map((b) => (
              <option key={b.id} value={b.id}>{b.name}</option>
            ))}
          </select>
          <select aria-label="Parameter filter" value={paramFilter} onChange={(e) => setParamFilter(e.target.value)} className="text-xs border border-kulo-border rounded-sm px-2 py-1 bg-white">
            <option value="ALL">All Parameters</option>
            <option value="PM2_5">PM2.5</option>
            <option value="PM10">PM10</option>
            <option value="CO2">CO2</option>
            <option value="NO2">NO2</option>
            <option value="VOC">VOC</option>
          </select>
          <select aria-label="Deployment filter" value={deploymentFilter} onChange={(e) => setDeploymentFilter(e.target.value)} className="text-xs border border-kulo-border rounded-sm px-2 py-1 bg-white">
            <option value="ALL">All Deployments</option>
            <option value="DEPLOYED_DEMO">Deployed (Demo)</option>
            <option value="DEPLOYED_LIVE">Deployed (Live)</option>
            <option value="PROVISIONED_PENDING">Provisioned (Pending)</option>
          </select>
          <select aria-label="Data provenance filter" value={dataStatusFilter} onChange={(e) => setDataStatusFilter(e.target.value)} className="text-xs border border-kulo-border rounded-sm px-2 py-1 bg-white">
            <option value="ALL">Demo + Live</option>
            <option value="DEMO">DEMO</option>
            <option value="LIVE">LIVE</option>
            <option value="EXTERNAL">EXTERNAL</option>
            <option value="DELAYED">DELAYED</option>
            <option value="STALE">STALE</option>
          </select>
          {canIntegrate && (
            <button
              type="button"
              onClick={() => setShowIntegration((v) => !v)}
              className="inline-flex items-center gap-1 px-2.5 py-1 bg-[#0B2239] text-white text-xs font-semibold rounded-sm hover:bg-[#0F2942]"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Device Integration</span>
            </button>
          )}
        </div>
      </div>

      {showIntegration && canIntegrate && (
        <div className="kulo-panel p-4 space-y-3 border-teal-300 bg-slate-50/60 text-xs">
          <div className="flex items-center justify-between">
            <div className="font-bold text-[#0B2239] uppercase tracking-wide flex items-center gap-1.5">
              <Cpu className="w-4 h-4 text-teal-700" />
              <span>Physical Hardware Device Integration &amp; Provisioning</span>
            </div>
            <button type="button" onClick={() => setShowIntegration(false)} className="text-slate-500 hover:underline">Close</button>
          </div>
          {integrationError && <div className="p-2 bg-red-50 border border-red-300 text-red-900 rounded-sm">{integrationError}</div>}

          <div className="grid grid-cols-1 md:grid-cols-6 gap-2">
            <input value={newNodeId} onChange={(e) => setNewNodeId(e.target.value)} placeholder="Node ID (e.g. KULO-HW-01)" className="border border-[#D8E0E8] rounded-sm px-2 py-1.5 bg-white font-mono" />
            <input value={newName} onChange={(e) => setNewName(e.target.value)} placeholder="Device label" className="border border-[#D8E0E8] rounded-sm px-2 py-1.5 bg-white md:col-span-2" />
            <select value={newWardId} onChange={(e) => setNewWardId(e.target.value)} className="border border-[#D8E0E8] rounded-sm px-2 py-1.5 bg-white">
              {(wardsQuery.data?.wards ?? []).map((w) => (
                <option key={w.wardId} value={w.wardId}>{w.wardNumber} — {w.wardName}</option>
              ))}
            </select>
            <select value={newProtocol} onChange={(e) => setNewProtocol(e.target.value as any)} className="border border-[#D8E0E8] rounded-sm px-2 py-1.5 bg-white font-mono">
              <option value="HTTP_WEBHOOK">HTTP_WEBHOOK</option>
              <option value="MQTT">MQTT Broker</option>
              <option value="CPCB_API">CPCB API Adapter</option>
            </select>
            <button
              type="button"
              disabled={registerDeviceMut.isPending}
              onClick={() => registerDeviceMut.mutate()}
              className="py-1.5 px-3 bg-teal-700 text-white rounded-sm font-semibold hover:bg-teal-800"
            >
              Register Device
            </button>
          </div>

          {provisionResult && (
            <div className="p-3 bg-white border border-slate-200 rounded-sm space-y-2">
              {provisionResult.nodeId && (
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <span className="font-mono font-bold text-[#0B2239]">{provisionResult.nodeId}</span>{' '}
                    <span className="font-mono text-[10px] px-1.5 py-0.5 bg-amber-50 border border-amber-300 rounded-sm">
                      {provisionResult.verifiedLive ? 'DEPLOYED_LIVE' : provisionResult.deploymentType}
                    </span>
                    <span className="ml-2 text-slate-600 font-mono text-[10px]">
                      Endpoint: POST {provisionResult.ingestEndpoint} · Topic: {provisionResult.mqttTopic}
                    </span>
                  </div>
                  {!provisionResult.verifiedLive && provisionResult.sensorId && (
                    <button
                      type="button"
                      onClick={() => testIngestMut.mutate(provisionResult.sensorId)}
                      className="inline-flex items-center gap-1 px-2.5 py-1 bg-[#0B2239] text-white rounded-sm font-mono text-[10px] font-semibold"
                    >
                      <Play className="w-3 h-3" />
                      <span>Simulate Live Ingest &amp; Verify</span>
                    </button>
                  )}
                </div>
              )}
              {provisionResult.samplePayload && (
                <pre className="p-2 bg-slate-900 text-teal-200 rounded-sm text-[10px] font-mono overflow-x-auto">
                  {JSON.stringify(provisionResult.samplePayload, null, 2)}
                </pre>
              )}
              {provisionResult.verifiedLive && (
                <div className="text-teal-800 font-semibold flex items-center gap-1.5">
                  <CheckCircle2 className="w-4 h-4" />
                  <span>
                    Device {provisionResult.verifiedLive.nodeId} accepted {provisionResult.verifiedLive.acceptedParameters} parameter(s) and promoted to DEPLOYED_LIVE.
                  </span>
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {sensorsQuery.isLoading && <LoadingState label="Loading sensor inventory..." />}
      {sensorsQuery.isError && <ErrorState message={(sensorsQuery.error as Error).message} />}

      {/* Sensor Inventory Table with Pagination */}
      <div className="kulo-panel overflow-hidden">
        <div className="kulo-panel-header">
          <span className="text-xs font-semibold text-slate-800">
            Registered Sensor Nodes ({sensors.length})
          </span>
          <div className="flex items-center gap-2 text-xs">
            <span className="text-slate-500 font-mono text-[11px]">
              Page {safePage} / {totalPages}
            </span>
            <button
              aria-label="Previous page"
              disabled={safePage <= 1}
              onClick={() => setPage((p) => Math.max(1, p - 1))}
              className="p-1 border border-kulo-border rounded-sm bg-white disabled:opacity-40"
            >
              <ChevronLeft className="w-3.5 h-3.5" />
            </button>
            <button
              aria-label="Next page"
              disabled={safePage >= totalPages}
              onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
              className="p-1 border border-kulo-border rounded-sm bg-white disabled:opacity-40"
            >
              <ChevronRight className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
        <div className="overflow-x-auto">
          <table className="kulo-table">
            <thead>
              <tr>
                <th>Node ID</th>
                <th>Environment</th>
                <th>Ward / Building</th>
                <th>Parameters</th>
                <th>Deployment Type</th>
                <th>Status</th>
                <th>Last Seen</th>
                <th>Completeness</th>
                <th>Power</th>
                <th>Calibration Due</th>
                <th>Firmware</th>
              </tr>
            </thead>
            <tbody>
              {pagedSensors.map((s) => (
                <tr
                  key={s.id}
                  onClick={() => navigate(`/app/sensors/${s.id}`)}
                  className={`cursor-pointer hover:bg-slate-50 ${
                    selectedSensorId === s.id ? 'bg-teal-50/60' : ''
                  }`}
                >
                  <td>
                    <div className="font-mono font-bold text-slate-900">{s.nodeId}</div>
                    <div className="text-[11px] text-slate-500 truncate max-w-[180px]">{s.name}</div>
                  </td>
                  <td className="font-mono text-[10px]">{s.environmentType}</td>
                  <td>
                    <div className="text-[11px] font-medium text-slate-800">{s.wardNumber}</div>
                    <div className="text-[10px] text-slate-500 truncate max-w-[150px]">{s.buildingName ?? 'Outdoor Station'}</div>
                  </td>
                  <td className="font-mono text-[10px] text-slate-600 max-w-[160px] truncate">
                    {s.supportedParameters.join(', ')}
                  </td>
                  <td>
                    <span className={`font-mono text-[10px] px-1.5 py-0.5 border rounded-sm font-semibold ${
                      s.deploymentType === 'DEPLOYED_LIVE'
                        ? 'bg-teal-50 text-teal-800 border-teal-300'
                        : s.deploymentType === 'PROVISIONED_PENDING'
                        ? 'bg-sky-50 text-sky-900 border-sky-300'
                        : 'bg-amber-50 text-amber-900 border-amber-300'
                    }`}>
                      {s.deploymentType === 'DEPLOYED_LIVE'
                        ? 'DEPLOYED (LIVE)'
                        : s.deploymentType === 'PROVISIONED_PENDING'
                        ? 'PENDING DEVICE'
                        : 'DEPLOYED (DEMO)'}
                    </span>
                  </td>
                  <td><SensorHealthBadge status={s.status} /></td>
                  <td className="text-[11px] text-slate-600 whitespace-nowrap">{formatRelativeTime(s.lastSeen)}</td>
                  <td className="font-mono tabular-nums">{s.dataCompleteness24h}%</td>
                  <td className="font-mono text-[10px]">
                    {s.powerSource}{s.batteryPct !== null ? ` (${s.batteryPct}%)` : ''}
                  </td>
                  <td className="font-mono text-[11px]">{s.calibrationDueDate.slice(0, 10)}</td>
                  <td className="font-mono text-[11px]">{s.firmware}</td>
                </tr>
              ))}
              {pagedSensors.length === 0 && (
                <tr><td colSpan={10} className="text-center text-slate-500 py-5">No sensors match the active filters.</td></tr>
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Selected Sensor Detail, Maintenance History & Raw vs Validated Log */}
      {detailQuery.isLoading && <LoadingState label="Loading device diagnostics..." />}
      {detailQuery.data && (
        <div className="grid grid-cols-1 xl:grid-cols-12 gap-4">
          <div className="xl:col-span-5 space-y-4">
            <div className="kulo-panel p-4 space-y-3 text-xs">
              <div className="flex items-start justify-between gap-2">
                <div className="flex items-center gap-2">
                  <Radio className="w-4 h-4 text-teal-700" />
                  <div>
                    <div className="font-mono font-bold text-slate-900">{detailQuery.data.sensor.nodeId}</div>
                    <div className="font-semibold text-slate-700">{detailQuery.data.sensor.name}</div>
                  </div>
                </div>
                <div className="flex items-center gap-1.5">
                  <SensorHealthBadge status={detailQuery.data.sensor.status} />
                  <DataStatusBadge status={detailQuery.data.sensor.dataStatus} compact />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-2 text-[11px] bg-slate-50 p-2.5 border border-slate-100 rounded-sm">
                <div><span className="text-slate-500">Model:</span> <strong>{detailQuery.data.sensor.model}</strong></div>
                <div><span className="text-slate-500">Class:</span> <strong>{detailQuery.data.sensor.instrumentClass}</strong></div>
                <div><span className="text-slate-500">Installed:</span> <strong>{detailQuery.data.sensor.installationDate.slice(0, 10)}</strong></div>
                <div><span className="text-slate-500">7d Uptime:</span> <strong>{detailQuery.data.sensor.uptime7d}%</strong></div>
                <div><span className="text-slate-500">Last Cal:</span> <strong>{detailQuery.data.sensor.lastCalibrationDate.slice(0, 10)}</strong></div>
                <div><span className="text-slate-500">Cal Due:</span> <strong>{detailQuery.data.sensor.calibrationDueDate.slice(0, 10)}</strong></div>
              </div>

              <div>
                <div className="font-semibold text-slate-700 mb-1">Quality Flag Breakdown (48h)</div>
                <div className="flex flex-wrap gap-1.5">
                  {detailQuery.data.qualitySummary.map((q: any) => (
                    <div key={q.flag} className="inline-flex items-center gap-1.5 px-2 py-1 border border-kulo-border rounded-sm bg-white">
                      <QualityFlagBadge flag={q.flag} />
                      <span className="font-mono font-bold">{q.count}</span>
                    </div>
                  ))}
                </div>
              </div>

              <div>
                <div className="font-semibold text-slate-700 mb-1">Channel Specifications</div>
                <div className="divide-y divide-slate-100 border border-kulo-border rounded-sm">
                  {detailQuery.data.parameterSpecs.map((sp: any) => (
                    <div key={sp.id} className="px-2.5 py-1.5 flex items-center justify-between text-[11px]">
                      <span className="font-mono font-semibold">{sp.parameter} ({sp.unit})</span>
                      <span className="text-slate-600">[{sp.min_range}..{sp.max_range}] · {sp.accuracy_spec}</span>
                    </div>
                  ))}
                </div>
              </div>
            </div>

            {/* Maintenance & Calibration History */}
            <div className="kulo-panel p-4 space-y-3 text-xs">
              <div className="font-semibold text-slate-800 flex items-center gap-1.5">
                <Wrench className="w-3.5 h-3.5 text-kulo-navy" />
                Maintenance & Calibration History
              </div>
              <div className="divide-y divide-slate-100 border border-kulo-border rounded-sm">
                {(detailQuery.data.maintenanceLogs ?? []).map((m: any) => (
                  <div key={m.id} className="p-2.5 text-[11px]">
                    <div className="flex items-center justify-between font-semibold text-slate-800">
                      <span className="font-mono">{m.action_type}</span>
                      <span className="font-mono text-slate-500">{String(m.performed_at).slice(0, 10)}</span>
                    </div>
                    <div className="text-slate-600 mt-0.5">{m.notes}</div>
                    <div className="text-slate-400 mt-0.5">By {m.performed_by}</div>
                  </div>
                ))}
                {(detailQuery.data.maintenanceLogs ?? []).length === 0 && (
                  <div className="p-3 text-slate-500 text-center">No maintenance events logged for this node.</div>
                )}
              </div>

              {canLogMaint && (
                <div className="pt-2 border-t border-slate-100 space-y-2">
                  <div className="font-semibold text-slate-700">Log Calibration / Service Event</div>
                  <div className="grid grid-cols-2 gap-2">
                    <select value={maintAction} onChange={(e) => setMaintAction(e.target.value as typeof maintAction)} className="px-2 py-1 border border-kulo-border rounded-sm bg-white">
                      <option value="CALIBRATION">Calibration</option>
                      <option value="CLEANING">Inlet Cleaning</option>
                      <option value="BATTERY_REPLACEMENT">Battery Replacement</option>
                      <option value="FIRMWARE_UPDATE">Firmware Update</option>
                      <option value="INSPECTION">Field Inspection</option>
                    </select>
                    <input value={maintBy} onChange={(e) => setMaintBy(e.target.value)} placeholder="Performed by" className="px-2 py-1 border border-kulo-border rounded-sm" />
                  </div>
                  <div className="flex gap-2">
                    <input value={maintNotes} onChange={(e) => setMaintNotes(e.target.value)} placeholder="Service notes..." className="flex-1 px-2 py-1 border border-kulo-border rounded-sm" />
                    <button
                      disabled={!maintNotes.trim() || logMaintMut.isPending}
                      onClick={() => logMaintMut.mutate()}
                      className="px-3 py-1 bg-kulo-navy text-white rounded-sm font-medium disabled:opacity-50"
                    >
                      Log
                    </button>
                  </div>
                </div>
              )}
            </div>
          </div>

          <div className="xl:col-span-7 kulo-panel overflow-hidden self-start">
            <div className="kulo-panel-header">
              <span className="text-xs font-semibold text-slate-800">
                Raw vs Validated Observation Log (Raw Data Preserved)
              </span>
            </div>
            <div className="overflow-x-auto max-h-[540px] overflow-y-auto">
              <table className="kulo-table">
                <thead className="sticky top-0">
                  <tr>
                    <th>Observed At</th>
                    <th>Param</th>
                    <th>Raw Value</th>
                    <th>Validated</th>
                    <th>Quality Flag</th>
                    <th>Diagnostic Reason</th>
                  </tr>
                </thead>
                <tbody>
                  {detailQuery.data.observations.slice(0, 40).map((o: any) => (
                    <tr key={o.id}>
                      <td className="font-mono text-[11px] whitespace-nowrap">{o.observedAt.slice(0, 16).replace('T', ' ')}</td>
                      <td className="font-mono font-semibold">{o.parameter}</td>
                      <td className="font-mono tabular-nums">{o.rawValue} {o.unit}</td>
                      <td className="font-mono tabular-nums font-semibold">
                        {o.validatedValue !== null ? `${o.validatedValue} ${o.unit}` : <span className="text-red-700">QUARANTINED</span>}
                      </td>
                      <td><QualityFlagBadge flag={o.qualityFlag} /></td>
                      <td className="text-[11px] text-slate-500 max-w-xs truncate" title={o.qualityReason ?? ''}>
                        {o.qualityReason ?? '—'}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
