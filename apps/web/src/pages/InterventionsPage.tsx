import React, { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ClipboardCheck, Info, Plus } from 'lucide-react';
import { hasPermission } from '@kulo/shared';
import { useAppStore } from '../store/useAppStore';
import { apiFetch } from '../lib/api';
import { ErrorState, LoadingState } from '../components/StatusBadges';

export function InterventionsPage() {
  const { activeCityId, activeUserId, activeRole } = useAppStore();
  const queryClient = useQueryClient();
  const [showForm, setShowForm] = useState(false);
  const [form, setForm] = useState({
    locationType: 'BUILDING',
    entityId: 'bldg-01',
    entityName: 'Central Municipal Primary School',
    interventionType: 'VENTILATION_INSPECTION',
    title: '',
    owner: 'Facility Operations',
    scheduledDate: new Date().toISOString().slice(0, 10),
    beforeMetricLabel: 'Occupied Mean CO2',
    beforeMetricValue: '1280',
    metricUnit: 'ppm',
    notes: '',
  });

  const query = useQuery({
    queryKey: ['interventions', activeCityId, activeUserId],
    queryFn: () => apiFetch<{ interventions: any[]; restricted?: boolean }>(`/interventions?cityId=${activeCityId}`),
  });

  const createMut = useMutation({
    mutationFn: () =>
      apiFetch('/interventions', {
        method: 'POST',
        body: JSON.stringify({
          ...form,
          cityId: activeCityId,
          beforeMetricValue: form.beforeMetricValue ? Number(form.beforeMetricValue) : null,
        }),
      }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['interventions'] });
      setShowForm(false);
      setForm((f) => ({ ...f, title: '', notes: '' }));
    },
  });

  const updateMut = useMutation({
    mutationFn: ({ id, status, afterMetricValue, outcome }: { id: string; status: string; afterMetricValue?: number; outcome?: string }) =>
      apiFetch(`/interventions/${id}`, {
        method: 'PATCH',
        body: JSON.stringify({
          status,
          afterMetricLabel: afterMetricValue !== undefined ? 'Post-Intervention Measurement' : undefined,
          afterMetricValue,
          outcome,
        }),
      }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['interventions'] });
    },
  });

  const canManage = hasPermission(activeRole, 'MANAGE_INTERVENTIONS');

  if (query.isLoading) return <LoadingState label="Loading intervention records..." />;
  if (query.isError) return <ErrorState message={(query.error as Error).message} />;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-base font-bold text-slate-900">Action & Intervention Tracking</h1>
          <p className="text-xs text-slate-500">
            Log mitigation actions, equipment maintenance, and before/after measurements.
          </p>
        </div>

        {canManage && (
          <button
            onClick={() => setShowForm((v) => !v)}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-kulo-navy text-white text-xs font-medium rounded-sm hover:bg-slate-800"
          >
            <Plus className="w-3.5 h-3.5" /> Record Intervention
          </button>
        )}
      </div>

      <div className="kulo-panel p-3 bg-slate-50 flex items-start gap-2 text-xs text-slate-700">
        <Info className="w-4 h-4 text-kulo-navy shrink-0 mt-0.5" />
        <span>
          Before/after readings help operators review observed changes alongside ambient trends. Observed reductions do not establish causal proof without controlled verification.
        </span>
      </div>

      {showForm && canManage && (
        <div className="kulo-panel p-4 space-y-3 text-xs">
          <div className="font-bold text-slate-800">New Operational Intervention</div>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
            <input
              type="text"
              placeholder="Intervention title (e.g. HEPA filter replacement)"
              value={form.title}
              onChange={(e) => setForm({ ...form, title: e.target.value })}
              className="px-2.5 py-1.5 border border-kulo-border rounded-sm md:col-span-2"
            />
            <select
              value={form.interventionType}
              onChange={(e) => setForm({ ...form, interventionType: e.target.value })}
              className="px-2.5 py-1.5 border border-kulo-border rounded-sm bg-white"
            >
              <option value="VENTILATION_INSPECTION">Ventilation Inspection</option>
              <option value="AIR_PURIFIER_INSTALLED">Air Purifier Installed</option>
              <option value="MAINTENANCE_COMPLETED">Maintenance Completed</option>
              <option value="SENSOR_REPLACED">Sensor Replaced</option>
              <option value="CONSTRUCTION_DUST_MITIGATION">Construction Dust Mitigation</option>
              <option value="TRAFFIC_MANAGEMENT">Traffic Management Action</option>
              <option value="CLEANING_ACTIVITY">Cleaning Activity</option>
            </select>
            <input
              type="text"
              placeholder="Location / Entity name"
              value={form.entityName}
              onChange={(e) => setForm({ ...form, entityName: e.target.value })}
              className="px-2.5 py-1.5 border border-kulo-border rounded-sm"
            />
            <input
              type="text"
              placeholder="Responsible person / team"
              value={form.owner}
              onChange={(e) => setForm({ ...form, owner: e.target.value })}
              className="px-2.5 py-1.5 border border-kulo-border rounded-sm"
            />
            <input
              type="date"
              value={form.scheduledDate}
              onChange={(e) => setForm({ ...form, scheduledDate: e.target.value })}
              className="px-2.5 py-1.5 border border-kulo-border rounded-sm"
            />
          </div>
          <textarea
            rows={2}
            placeholder="Operational notes..."
            value={form.notes}
            onChange={(e) => setForm({ ...form, notes: e.target.value })}
            className="w-full px-2.5 py-1.5 border border-kulo-border rounded-sm"
          />
          <div className="flex justify-end gap-2">
            <button onClick={() => setShowForm(false)} className="px-3 py-1.5 border border-kulo-border rounded-sm bg-white">
              Cancel
            </button>
            <button
              disabled={!form.title.trim() || createMut.isPending}
              onClick={() => createMut.mutate()}
              className="px-3 py-1.5 bg-teal-700 text-white rounded-sm font-medium disabled:opacity-50"
            >
              Save Intervention
            </button>
          </div>
        </div>
      )}

      <div className="kulo-panel overflow-hidden">
        <div className="kulo-panel-header">
          <span className="text-xs font-semibold text-slate-800 flex items-center gap-1.5">
            <ClipboardCheck className="w-3.5 h-3.5 text-teal-700" />
            Intervention Log ({query.data?.interventions.length ?? 0})
          </span>
        </div>
        <div className="overflow-x-auto">
          <table className="kulo-table">
            <thead>
              <tr>
                <th>Intervention</th>
                <th>Location</th>
                <th>Type</th>
                <th>Owner</th>
                <th>Status</th>
                <th>Before Metric</th>
                <th>After Metric</th>
                <th>Outcome / Notes</th>
              </tr>
            </thead>
            <tbody>
              {(query.data?.interventions ?? []).map((item) => (
                <tr key={item.id}>
                  <td>
                    <div className="font-semibold text-slate-900">{item.title}</div>
                    <div className="text-[10px] text-slate-500">Scheduled {item.scheduledDate.slice(0, 10)}</div>
                  </td>
                  <td className="text-slate-700">{item.entityName}</td>
                  <td className="font-mono text-[10px]">{item.interventionType}</td>
                  <td>{item.owner}</td>
                  <td>
                    <span className="px-1.5 py-0.5 font-mono text-[10px] font-semibold border border-kulo-border rounded-sm bg-slate-50">
                      {item.status}
                    </span>
                  </td>
                  <td className="font-mono tabular-nums">
                    {item.beforeMetricValue !== null ? `${item.beforeMetricValue} ${item.metricUnit ?? ''}` : '—'}
                  </td>
                  <td className="font-mono tabular-nums text-teal-800 font-semibold">
                    {item.afterMetricValue !== null ? `${item.afterMetricValue} ${item.metricUnit ?? ''}` : 'Pending'}
                  </td>
                  <td className="max-w-xs text-[11px] text-slate-600">
                    <div>{item.outcome}</div>
                    {canManage && item.status !== 'COMPLETED' && item.status !== 'VERIFIED' && (
                      <div className="mt-1.5 flex items-center gap-1.5">
                        {item.status === 'PLANNED' && (
                          <button
                            onClick={() => updateMut.mutate({ id: item.id, status: 'IN_PROGRESS', outcome: 'Execution underway.' })}
                            className="px-2 py-0.5 bg-white border border-kulo-border rounded-sm text-[10px] hover:bg-slate-50"
                          >
                            Start
                          </button>
                        )}
                        <button
                          onClick={() => {
                            const valStr = window.prompt(`Enter post-intervention value (${item.metricUnit ?? 'units'}) for ${item.title}:`, '');
                            const parsedVal = valStr !== null && valStr.trim() !== '' && !Number.isNaN(Number(valStr)) ? Number(valStr) : undefined;
                            updateMut.mutate({
                              id: item.id,
                              status: 'COMPLETED',
                              afterMetricValue: parsedVal,
                              outcome: 'Completed — post-intervention observation logged for review.',
                            });
                          }}
                          className="px-2 py-0.5 bg-teal-700 text-white rounded-sm text-[10px] hover:bg-teal-800"
                        >
                          Mark Completed
                        </button>
                      </div>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
