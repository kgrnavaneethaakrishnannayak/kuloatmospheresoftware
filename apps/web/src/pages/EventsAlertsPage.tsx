import React, { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useSearchParams } from 'react-router-dom';
import { AlertTriangle, CheckCircle2, ShieldAlert } from 'lucide-react';
import { hasPermission } from '@kulo/shared';
import { useAppStore } from '../store/useAppStore';
import { apiFetch } from '../lib/api';
import {
  DataStatusBadge,
  ErrorState,
  LoadingState,
  SeverityBadge,
  formatRelativeTime,
} from '../components/StatusBadges';

export function EventsAlertsPage() {
  const { activeCityId, activeUserId, activeRole, openDrawer } = useAppStore();
  const queryClient = useQueryClient();
  const [searchParams] = useSearchParams();
  const [tab, setTab] = useState<'events' | 'alerts'>('events');
  const [selectedEventId, setSelectedEventId] = useState<string | null>(searchParams.get('id'));
  const [noteInput, setNoteInput] = useState('');

  const eventsQuery = useQuery({
    queryKey: ['events', activeCityId, activeUserId],
    queryFn: () => apiFetch<{ events: any[] }>(`/events?cityId=${activeCityId}`),
  });

  const alertsQuery = useQuery({
    queryKey: ['alerts', activeCityId, activeUserId],
    queryFn: () => apiFetch<{ alerts: any[] }>(`/alerts?cityId=${activeCityId}`),
  });

  const updateAlertMut = useMutation({
    mutationFn: ({ id, status }: { id: string; status: string }) =>
      apiFetch(`/alerts/${id}`, { method: 'PATCH', body: JSON.stringify({ status }) }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['alerts'] });
      queryClient.invalidateQueries({ queryKey: ['top-alerts'] });
    },
  });

  const updateEventMut = useMutation({
    mutationFn: ({ id, status, operatorNotes }: { id: string; status?: string; operatorNotes?: string }) =>
      apiFetch(`/events/${id}`, { method: 'PATCH', body: JSON.stringify({ status, operatorNotes }) }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['events'] });
      setNoteInput('');
    },
  });

  const evaluateMut = useMutation({
    mutationFn: () => apiFetch<{ evaluatedSensors: number; alertsCreatedOrUpdated: number }>('/alerts/evaluate', { method: 'POST', body: JSON.stringify({ cityId: activeCityId }) }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['alerts'] });
      queryClient.invalidateQueries({ queryKey: ['top-alerts'] });
    },
  });

  const events = eventsQuery.data?.events ?? [];
  const alerts = alertsQuery.data?.alerts ?? [];
  const activeEvent = events.find((e) => e.id === selectedEventId) ?? events[0];
  const canManageAlerts = hasPermission(activeRole, 'MANAGE_ALERTS');
  const canManageEvents = hasPermission(activeRole, 'MANAGE_EVENTS');

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-base font-bold text-slate-900">Environmental Events & Alert Operations</h1>
          <p className="text-xs text-slate-500">
            Transparent rule-based event detection, evidence review, alert triage, assignment, and resolution logging.
          </p>
        </div>

        <div className="flex items-center gap-2">
          {canManageAlerts && (
            <button
              onClick={() => evaluateMut.mutate()}
              disabled={evaluateMut.isPending}
              className="px-2.5 py-1.5 bg-white border border-kulo-border rounded-sm text-xs font-medium hover:bg-slate-50"
            >
              {evaluateMut.isPending ? 'Evaluating...' : 'Run Alert Check'}
            </button>
          )}
          <div className="flex border border-kulo-border rounded-sm bg-white overflow-hidden text-xs">
            <button
              onClick={() => setTab('events')}
              className={`px-3 py-1.5 font-medium ${tab === 'events' ? 'bg-kulo-navy text-white' : 'text-slate-700 hover:bg-slate-50'}`}
            >
              Environmental Events ({events.length})
            </button>
            <button
              onClick={() => setTab('alerts')}
              className={`px-3 py-1.5 font-medium ${tab === 'alerts' ? 'bg-kulo-navy text-white' : 'text-slate-700 hover:bg-slate-50'}`}
            >
              Alert Queue ({alerts.length})
            </button>
          </div>
        </div>
      </div>

      {tab === 'events' && (
        <>
          {eventsQuery.isLoading && <LoadingState label="Loading environmental events..." />}
          {eventsQuery.isError && <ErrorState message={(eventsQuery.error as Error).message} />}

          <div className="grid grid-cols-1 xl:grid-cols-12 gap-4">
            <div className="xl:col-span-5 kulo-panel divide-y divide-slate-100">
              <div className="kulo-panel-header">
                <span className="text-xs font-semibold text-slate-800">Detected Events</span>
              </div>
              {events.map((ev) => (
                <button
                  key={ev.id}
                  onClick={() => setSelectedEventId(ev.id)}
                  className={`w-full p-3 text-left hover:bg-slate-50 space-y-1 ${
                    activeEvent?.id === ev.id ? 'bg-slate-100 border-l-2 border-l-kulo-navy' : ''
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <SeverityBadge severity={ev.severity} />
                    <span className="font-mono text-[10px] text-slate-500">{ev.status} · {formatRelativeTime(ev.startedAt)}</span>
                  </div>
                  <div className="text-xs font-bold text-slate-900">{ev.title}</div>
                  <div className="text-[11px] text-slate-500">{ev.spatialScope}</div>
                </button>
              ))}
            </div>

            <div className="xl:col-span-7">
              {activeEvent && (
                <div className="kulo-panel p-4 space-y-4 text-xs">
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div>
                      <div className="flex items-center gap-2">
                        <SeverityBadge severity={activeEvent.severity} />
                        <span className="font-mono text-[11px] font-semibold text-slate-600">{activeEvent.eventType}</span>
                        <DataStatusBadge status={activeEvent.dataStatus} compact />
                      </div>
                      <h2 className="text-sm font-bold text-slate-900 mt-1.5">{activeEvent.title}</h2>
                      <p className="text-slate-500">{activeEvent.spatialScope} · Started {activeEvent.startedAt.slice(0, 16).replace('T', ' ')} UTC</p>
                    </div>
                    <span className="font-mono text-[11px] px-2 py-0.5 bg-slate-100 border border-kulo-border rounded-sm font-semibold">
                      {activeEvent.status}
                    </span>
                  </div>

                  <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                    <div className="p-3 bg-slate-50 border border-kulo-border rounded-sm space-y-1">
                      <div className="font-semibold text-slate-700">Summary</div>
                      <p className="text-slate-700">{activeEvent.summary}</p>
                    </div>
                    <div className="p-3 bg-slate-50 border border-kulo-border rounded-sm space-y-1">
                      <div className="font-semibold text-slate-700">Triggering Evidence (Confidence: {activeEvent.confidence})</div>
                      <p className="text-slate-700">{activeEvent.evidence}</p>
                    </div>
                  </div>

                  <div className="p-3 border border-teal-200 bg-teal-50/50 rounded-sm">
                    <div className="font-semibold text-teal-900 mb-0.5">Suggested Field Investigation</div>
                    <p className="text-teal-900">{activeEvent.suggestedInvestigation}</p>
                  </div>

                  <div>
                    <div className="font-semibold text-slate-700 mb-1.5">Related Sensors</div>
                    <div className="flex flex-wrap gap-1.5">
                      {activeEvent.relatedSensorIds.map((sid: string) => (
                        <button
                          key={sid}
                          onClick={() => openDrawer({ type: 'sensor', id: sid })}
                          className="px-2 py-1 font-mono text-[11px] border border-kulo-border bg-white rounded-sm hover:bg-slate-50"
                        >
                          Inspect {sid}
                        </button>
                      ))}
                    </div>
                  </div>

                  <div className="border-t border-kulo-border pt-3 space-y-2">
                    <div className="font-semibold text-slate-700">Operator Notes</div>
                    <div className="p-2.5 bg-slate-50 border border-slate-200 rounded-sm text-slate-700">
                      {activeEvent.operatorNotes || 'No operator notes recorded yet.'}
                    </div>

                    {canManageEvents && (
                      <div className="flex flex-wrap items-center gap-2 pt-1">
                        <input
                          type="text"
                          value={noteInput}
                          onChange={(e) => setNoteInput(e.target.value)}
                          placeholder="Update operator investigation note..."
                          className="flex-1 min-w-[200px] px-2.5 py-1.5 border border-kulo-border rounded-sm text-xs"
                        />
                        <button
                          onClick={() =>
                            updateEventMut.mutate({
                              id: activeEvent.id,
                              operatorNotes: noteInput || activeEvent.operatorNotes,
                              status: 'MONITORING',
                            })
                          }
                          className="px-2.5 py-1.5 bg-white border border-kulo-border rounded-sm font-medium hover:bg-slate-50"
                        >
                          Save / Monitoring
                        </button>
                        <button
                          onClick={() =>
                            updateEventMut.mutate({
                              id: activeEvent.id,
                              status: 'RESOLVED',
                              operatorNotes: noteInput || activeEvent.operatorNotes,
                            })
                          }
                          className="px-2.5 py-1.5 bg-kulo-navy text-white rounded-sm font-medium hover:bg-slate-800"
                        >
                          Mark Resolved
                        </button>
                      </div>
                    )}
                  </div>
                </div>
              )}
            </div>
          </div>
        </>
      )}

      {tab === 'alerts' && (
        <div className="kulo-panel overflow-hidden">
          {alertsQuery.isLoading && <LoadingState label="Loading alert queue..." />}
          <div className="overflow-x-auto">
            <table className="kulo-table">
              <thead>
                <tr>
                  <th>Severity</th>
                  <th>Scope / Entity</th>
                  <th>Rule Trigger</th>
                  <th>Reading</th>
                  <th>Status</th>
                  <th>Assigned</th>
                  <th>Started</th>
                  <th>Actions</th>
                </tr>
              </thead>
              <tbody>
                {alerts.map((a) => (
                  <tr key={a.id}>
                    <td><SeverityBadge severity={a.severity} /></td>
                    <td>
                      <div className="font-semibold text-slate-900">{a.entityName}</div>
                      <div className="font-mono text-[10px] text-slate-500">{a.scope} · {a.environmentType}</div>
                    </td>
                    <td className="max-w-xs text-slate-700">{a.triggerRule}</td>
                    <td className="font-mono tabular-nums">
                      {a.currentValue !== null ? `${a.currentValue} ${a.unit ?? ''}` : '—'}
                    </td>
                    <td className="font-mono text-[11px] font-semibold">{a.status}</td>
                    <td className="text-[11px] text-slate-600">{a.assignedUser ?? 'Unassigned'}</td>
                    <td className="text-[11px] text-slate-500 whitespace-nowrap">{formatRelativeTime(a.startTime)}</td>
                    <td>
                      {canManageAlerts ? (
                        <div className="flex items-center gap-1">
                          {a.status === 'OPEN' && (
                            <button
                              onClick={() => updateAlertMut.mutate({ id: a.id, status: 'ACKNOWLEDGED' })}
                              className="px-2 py-0.5 border border-kulo-border bg-white rounded-sm text-[11px] hover:bg-slate-50"
                            >
                              Acknowledge
                            </button>
                          )}
                          {a.status !== 'RESOLVED' && (
                            <button
                              onClick={() => updateAlertMut.mutate({ id: a.id, status: 'RESOLVED' })}
                              className="px-2 py-0.5 bg-teal-700 text-white rounded-sm text-[11px] hover:bg-teal-800 inline-flex items-center gap-1"
                            >
                              <CheckCircle2 className="w-3 h-3" /> Resolve
                            </button>
                          )}
                        </div>
                      ) : (
                        <span className="text-[10px] text-slate-400 inline-flex items-center gap-1">
                          <ShieldAlert className="w-3 h-3" /> Read-only
                        </span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {alerts.length === 0 && (
            <div className="p-6 text-center text-xs text-slate-500 flex items-center justify-center gap-2">
              <AlertTriangle className="w-4 h-4" /> No alerts match this view.
            </div>
          )}
        </div>
      )}
    </div>
  );
}
