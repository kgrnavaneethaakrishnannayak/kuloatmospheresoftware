import React, { useMemo, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ArrowDown, ArrowUp, Bell, CheckCircle2, RefreshCw, Search, ShieldAlert } from 'lucide-react';
import { hasPermission } from '@kulo/shared';
import { useAppStore } from '../store/useAppStore';
import { apiFetch } from '../lib/api';
import { DEFAULT_DELHI_LAYERS, DelhiMapCanvas, type EarlyWarningMapMarker } from '../components/DelhiMapCanvas';
import { CommandPageHeader, OperationalKpiCell } from '../components/CommandUI';
import { DataStatusBadge, ErrorState, LoadingState, formatRelativeTime } from '../components/StatusBadges';

function SeverityPill({ severity }: { severity: string }) {
  const cls =
    severity === 'CRITICAL'
      ? 'bg-red-700 text-white border-red-800'
      : severity === 'WARNING'
      ? 'bg-orange-100 text-orange-900 border-orange-300'
      : severity === 'ADVISORY'
      ? 'bg-amber-50 text-amber-900 border-amber-300'
      : 'bg-sky-50 text-sky-900 border-sky-300';
  return (
    <span className={`px-1.5 py-0.5 border rounded-sm font-mono text-[10px] font-bold uppercase ${cls}`}>
      {severity}
    </span>
  );
}

const SEV_ORDER: Record<string, number> = { CRITICAL: 4, WARNING: 3, ADVISORY: 2, INFORMATIONAL: 1 };

export function AlertsPage() {
  const { activeCityId, activeRole } = useAppStore();
  const queryClient = useQueryClient();

  const [severityFilter, setSeverityFilter] = useState('ALL');
  const [categoryFilter, setCategoryFilter] = useState('ALL');
  const [lifecycleFilter, setLifecycleFilter] = useState('ALL');
  const [search, setSearch] = useState('');
  const [sortField, setSortField] = useState<'severity' | 'observedAt' | 'locationLabel'>('severity');
  const [sortDir, setSortDir] = useState<'asc' | 'desc'>('desc');
  const [selectedAlertId, setSelectedAlertId] = useState<string | null>(null);
  const [focusTarget, setFocusTarget] = useState<{ lat: number; lng: number; zoom?: number; seq: number } | null>(null);
  const [evalMessage, setEvalMessage] = useState<string | null>(null);

  const alertsQuery = useQuery({
    queryKey: ['early-warnings', activeCityId, activeRole],
    queryFn: () => apiFetch<any>(`/atmospheric/early-warnings?cityId=${activeCityId}`),
    refetchInterval: 60_000,
  });

  const patchAlertMut = useMutation({
    mutationFn: ({ id, status }: { id: string; status: string }) =>
      apiFetch(`/alerts/${id}`, {
        method: 'PATCH',
        body: JSON.stringify({ status }),
      }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['early-warnings'] });
      queryClient.invalidateQueries({ queryKey: ['top-alerts'] });
    },
  });

  const evalMut = useMutation({
    mutationFn: () =>
      apiFetch<any>('/alerts/evaluate', {
        method: 'POST',
        body: JSON.stringify({ cityId: activeCityId }),
      }),
    onSuccess: (res) => {
      setEvalMessage(`Evaluated ${res.evaluatedSensors} sensors; created ${res.createdAlerts ?? 0} new alert(s).`);
      queryClient.invalidateQueries({ queryKey: ['early-warnings'] });
    },
  });

  const alerts: any[] = alertsQuery.data?.alerts ?? [];
  const providers: any[] = alertsQuery.data?.notificationProviders ?? [];

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    const rows = alerts.filter((a: any) => {
      if (severityFilter !== 'ALL' && a.severity !== severityFilter) return false;
      if (categoryFilter !== 'ALL' && a.category !== categoryFilter) return false;
      if (lifecycleFilter !== 'ALL' && a.lifecycleStatus !== lifecycleFilter) return false;
      if (
        q &&
        !String(a.locationLabel).toLowerCase().includes(q) &&
        !String(a.wardName ?? '').toLowerCase().includes(q) &&
        !String(a.id).toLowerCase().includes(q) &&
        !String(a.pollutant).toLowerCase().includes(q)
      ) {
        return false;
      }
      return true;
    });

    const dir = sortDir === 'asc' ? 1 : -1;
    return [...rows].sort((a, b) => {
      if (sortField === 'severity') {
        return ((SEV_ORDER[a.severity] ?? 0) - (SEV_ORDER[b.severity] ?? 0)) * dir;
      }
      return String(a[sortField] ?? '').localeCompare(String(b[sortField] ?? '')) * dir;
    });
  }, [alerts, severityFilter, categoryFilter, lifecycleFilter, search, sortField, sortDir]);

  const selectedAlert = useMemo(
    () => filtered.find((a) => a.id === selectedAlertId) ?? filtered[0] ?? null,
    [filtered, selectedAlertId]
  );

  if (alertsQuery.isLoading) return <LoadingState label="Evaluating early-warning rules & evidence..." />;
  if (alertsQuery.isError) return <ErrorState message={(alertsQuery.error as Error).message} />;

  const canManage = hasPermission(activeRole, 'MANAGE_ALERTS');

  const selectAlertRow = (a: any) => {
    setSelectedAlertId(a.id);
    if (a.lat && a.lng) {
      setFocusTarget({ lat: Number(a.lat), lng: Number(a.lng), zoom: 13.0, seq: Date.now() });
    }
  };

  const toggleSort = (f: 'severity' | 'observedAt' | 'locationLabel') => {
    if (sortField === f) setSortDir((d) => (d === 'asc' ? 'desc' : 'asc'));
    else {
      setSortField(f);
      setSortDir('desc');
    }
  };

  return (
    <div className="space-y-3">
      <CommandPageHeader
        title="Early Warning & Environmental Alert Centre"
        subtitle="Evidence-backed alerts organized by severity, location, rule threshold, and lifecycle status"
        status="DEMO"
        rightSlot={
          <button
            disabled={!canManage || evalMut.isPending}
            onClick={() => evalMut.mutate()}
            className="inline-flex items-center gap-1.5 px-3 py-1 bg-[#0B2239] text-white text-xs font-medium rounded-sm hover:bg-[#0F2942] disabled:opacity-40"
          >
            <RefreshCw className="w-3.5 h-3.5" />
            <span>Evaluate Alert Rules</span>
          </button>
        }
      />

      {evalMessage && (
        <div className="kulo-panel p-2.5 bg-teal-50 border-teal-300 text-xs text-teal-900 flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4 text-teal-700" />
          <span>{evalMessage}</span>
        </div>
      )}

      {/* Compact Severity Summary Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-2">
        {(['CRITICAL', 'WARNING', 'ADVISORY', 'INFORMATIONAL'] as const).map((sev) => (
          <OperationalKpiCell
            key={sev}
            label={sev}
            value={alerts.filter((a) => a.severity === sev).length}
            unit="alerts"
            freshness="Rule-verified"
            tone={sev === 'CRITICAL' ? 'red' : sev === 'WARNING' ? 'orange' : sev === 'ADVISORY' ? 'amber' : 'default'}
            onClick={() => setSeverityFilter((prev) => (prev === sev ? 'ALL' : sev))}
          />
        ))}
      </div>

      {/* Filter Toolbar */}
      <div className="kulo-toolbar text-xs">
        <div className="flex flex-wrap items-center gap-2">
          <div className="relative">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2 top-1.5" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search alert ID, ward, pollutant..."
              className="pl-7 pr-2.5 py-1 border border-[#D8E0E8] rounded-sm bg-white w-52 text-xs"
            />
          </div>

          <select
            aria-label="Severity filter"
            value={severityFilter}
            onChange={(e) => setSeverityFilter(e.target.value)}
            className="border border-[#D8E0E8] rounded-sm px-2 py-1 bg-white"
          >
            <option value="ALL">All Severities</option>
            <option value="CRITICAL">Critical</option>
            <option value="WARNING">Warning</option>
            <option value="ADVISORY">Advisory</option>
            <option value="INFORMATIONAL">Informational</option>
          </select>

          <select
            aria-label="Category filter"
            value={categoryFilter}
            onChange={(e) => setCategoryFilter(e.target.value)}
            className="border border-[#D8E0E8] rounded-sm px-2 py-1 bg-white"
          >
            <option value="ALL">All Categories</option>
            <option value="CRITICAL_CONCENTRATION">Critical Concentration</option>
            <option value="PM_EXCEEDANCE">PM2.5 / PM10 Exceedance</option>
            <option value="NO2_EXCEEDANCE">NO2 Exceedance</option>
            <option value="HIGH_OZONE">High Ozone</option>
            <option value="POOR_INDOOR_AQ">Poor Indoor Air Quality</option>
            <option value="SENSOR_MALFUNCTION">Sensor Malfunction</option>
            <option value="SENSOR_UNAVAILABLE">Sensor Unavailable</option>
            <option value="WEATHER_RISK">Weather / Stagnation Risk</option>
            <option value="DOWNWIND_EXPOSURE">Downwind Exposure</option>
          </select>

          <select
            aria-label="Lifecycle filter"
            value={lifecycleFilter}
            onChange={(e) => setLifecycleFilter(e.target.value)}
            className="border border-[#D8E0E8] rounded-sm px-2 py-1 bg-white"
          >
            <option value="ALL">All Lifecycle States</option>
            <option value="ACTIVE">Active</option>
            <option value="ACKNOWLEDGED">Acknowledged</option>
            <option value="UNDER_INVESTIGATION">Under Investigation</option>
            <option value="RESOLVED">Resolved</option>
            <option value="ARCHIVED">Archived</option>
          </select>
        </div>

        <span className="font-mono text-[11px] text-slate-500">{filtered.length} matching alert(s)</span>
      </div>

      {/* Main Split Workspace: Left Sortable Table (7 cols) + Right Geographic Alert Map & Evidence Panel (5 cols) */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-3">
        {/* Left: Operational Alert Table */}
        <div className="xl:col-span-7 kulo-panel overflow-hidden flex flex-col">
          <div className="kulo-panel-header">
            <span className="text-xs font-bold text-[#0B2239] uppercase tracking-wide">Operational Alert Queue</span>
            <span className="text-[10px] font-mono text-slate-500">Click row to inspect evidence &amp; focus map</span>
          </div>
          <div className="overflow-x-auto flex-1">
            <table className="kulo-table">
              <thead>
                <tr>
                  <th className="cursor-pointer" onClick={() => toggleSort('severity')}>
                    Severity {sortField === 'severity' && (sortDir === 'asc' ? <ArrowUp className="w-3 h-3 inline" /> : <ArrowDown className="w-3 h-3 inline" />)}
                  </th>
                  <th>Category</th>
                  <th className="cursor-pointer" onClick={() => toggleSort('locationLabel')}>
                    Location / Ward
                  </th>
                  <th className="text-right">Reading</th>
                  <th>Status</th>
                  <th className="cursor-pointer" onClick={() => toggleSort('observedAt')}>
                    Observed
                  </th>
                </tr>
              </thead>
              <tbody>
                {filtered.map((a: any) => {
                  const isSel = selectedAlert?.id === a.id;
                  return (
                    <tr
                      key={a.id}
                      onClick={() => selectAlertRow(a)}
                      className={`cursor-pointer ${isSel ? 'bg-teal-50/70' : ''}`}
                    >
                      <td><SeverityPill severity={a.severity} /></td>
                      <td className="font-mono text-[10px] text-slate-700">{String(a.category).replace(/_/g, ' ')}</td>
                      <td>
                        <div className="font-semibold text-slate-900 max-w-[180px] truncate">{a.locationLabel}</div>
                        <div className="text-[10px] text-slate-500 truncate">{a.wardName ?? 'Delhi'}</div>
                      </td>
                      <td className="text-right font-mono whitespace-nowrap">
                        <strong>{a.measuredValue ?? '—'}</strong> {a.unit ?? ''}
                        <div className="text-[9px] text-slate-500">{a.pollutant}</div>
                      </td>
                      <td>
                        <span className="font-mono text-[10px] px-1.5 py-0.5 bg-slate-100 border border-slate-200 rounded-sm">
                          {a.lifecycleStatus}
                        </span>
                      </td>
                      <td className="font-mono text-[10px] text-slate-500 whitespace-nowrap">{formatRelativeTime(a.observedAt)}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
            {filtered.length === 0 && (
              <div className="p-6 text-center text-xs text-slate-500">No alerts match the selected filters.</div>
            )}
          </div>
        </div>

        {/* Right: Geographic Alert Map + Selected Evidence & Notification Channels */}
        <div className="xl:col-span-5 space-y-3">
          {/* Geographic Alert Map */}
          <div className="kulo-panel overflow-hidden">
            <div className="kulo-panel-header">
              <span className="text-xs font-bold text-[#0B2239] uppercase tracking-wide">Geographic Alert Map</span>
              <span className="text-[10px] font-mono text-slate-500">
                {filtered.filter((a) => a.lat && a.lng).length} geolocated markers
              </span>
            </div>
            <DelhiMapCanvas
              mode="operations"
              heightClass="h-[290px]"
              focusTarget={focusTarget}
              earlyWarningAlerts={filtered as EarlyWarningMapMarker[]}
              layers={{
                ...DEFAULT_DELHI_LAYERS,
                externalLiveAq: false,
                outdoorSensors: false,
                indoorBuildings: false,
                mcdZones: false,
                delhiPlaces: false,
              }}
              onSelectAlert={(marker) => selectAlertRow(marker)}
            />
          </div>

          {/* Selected Alert Evidence & Lifecycle Panel */}
          {selectedAlert && (
            <div className="kulo-panel p-3 text-xs space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-1.5">
                  <span className="font-mono text-[10px] font-bold text-slate-500">{selectedAlert.id}</span>
                  <SeverityPill severity={selectedAlert.severity} />
                  <span className="font-mono text-[10px] px-1.5 py-0.5 bg-amber-50 border border-amber-200 text-amber-900 rounded-sm">
                    {selectedAlert.dataClassification}
                  </span>
                </div>
                <span className="font-mono text-[10px] text-slate-500">Conf: {selectedAlert.confidence}</span>
              </div>

              <div>
                <div className="text-sm font-bold text-[#0B2239]">{selectedAlert.locationLabel}</div>
                <div className="text-[11px] text-slate-500">
                  {selectedAlert.wardName ?? 'Delhi'} {selectedAlert.buildingName ? `· ${selectedAlert.buildingName}` : ''} · {selectedAlert.sourceName}
                </div>
              </div>

              <div className="p-2.5 bg-slate-50 border border-slate-200 rounded-sm space-y-1">
                <div><strong>Rule:</strong> {selectedAlert.thresholdRule}</div>
                <div className="text-slate-700"><strong>Evidence:</strong> {selectedAlert.traceableEvidence}</div>
                <div className="text-teal-900"><strong>Recommended Action:</strong> {selectedAlert.recommendedAction}</div>
              </div>

              {!String(selectedAlert.id).startsWith('alt-live-') && !String(selectedAlert.id).startsWith('alt-ext-') && canManage && (
                <div className="flex flex-wrap items-center gap-1.5 pt-1">
                  {(['ACKNOWLEDGED', 'UNDER_INVESTIGATION', 'RESOLVED', 'ARCHIVED'] as const).map((next) => (
                    <button
                      key={next}
                      disabled={patchAlertMut.isPending || selectedAlert.lifecycleStatus === next}
                      onClick={() => patchAlertMut.mutate({ id: selectedAlert.id, status: next })}
                      className="px-2 py-1 border border-[#D8E0E8] rounded-sm bg-white hover:bg-slate-50 font-mono text-[10px] font-semibold disabled:opacity-40"
                    >
                      {next.replace(/_/g, ' ')}
                    </button>
                  ))}
                </div>
              )}
            </div>
          )}

          {/* Notification Delivery Architecture */}
          <div className="kulo-panel p-3 space-y-2 text-xs">
            <div className="font-bold text-[#0B2239] uppercase tracking-wide text-[11px] flex items-center gap-1.5">
              <Bell className="w-3.5 h-3.5" />
              <span>Notification Channels</span>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
              {providers.map((p: any) => (
                <div key={p.channel} className="p-2 border border-slate-200 rounded-sm bg-slate-50/70 space-y-0.5">
                  <div className="flex items-center justify-between gap-1">
                    <span className="font-semibold text-slate-800 text-[11px] truncate">{p.channel}</span>
                    <DataStatusBadge status={p.status === 'ACTIVE' ? 'LIVE' : 'UNAVAILABLE'} compact />
                  </div>
                  <div className="text-[10px] text-slate-500 truncate">{p.detail}</div>
                </div>
              ))}
            </div>
            <div className="text-[10px] text-slate-500 flex items-center gap-1">
              <ShieldAlert className="w-3 h-3 text-amber-700 shrink-0" />
              <span>External Email/SMS remain marked UNAVAILABLE until configured.</span>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
