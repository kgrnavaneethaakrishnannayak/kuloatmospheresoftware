import React from 'react';
import { useQuery } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import { Building2, Globe, ShieldCheck, Users } from 'lucide-react';
import { apiFetch } from '../lib/api';
import { CommandPageHeader, OperationalKpiCell } from '../components/CommandUI';
import { ErrorState, LoadingState } from '../components/StatusBadges';

export function PlatformDashboardPage() {
  const query = useQuery({
    queryKey: ['platform-overview'],
    queryFn: () => apiFetch<any>('/platform/overview'),
  });

  if (query.isLoading) return <LoadingState label="Loading KULO Platform Operations Console..." />;
  if (query.isError) return <ErrorState message={(query.error as Error).message} />;

  const d = query.data;
  const totalUsers = (d.userCounts ?? []).reduce((a: number, r: any) => a + Number(r.count), 0);

  return (
    <div className="space-y-4">
      <CommandPageHeader
        title="KULO Platform Super Admin Console"
        subtitle="Multi-city governance, organisation verification, active sessions, and security audit trail"
        status="LIVE"
        rightSlot={
          <Link
            to="/app/users"
            className="px-3 py-1 bg-[#0B2239] text-white rounded-sm font-medium text-xs hover:bg-[#0F2942] inline-flex items-center gap-1.5"
          >
            <Users className="w-3.5 h-3.5" />
            <span>Manage Users &amp; Organisations</span>
          </Link>
        }
      />

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <OperationalKpiCell label="Registered Cities" value={(d.cities ?? []).length} unit="cities" freshness="Platform DB" />
        <OperationalKpiCell label="Organisations" value={(d.organisations ?? []).length} unit="tenants" freshness="Verified + Pending" />
        <OperationalKpiCell label="Platform Accounts" value={totalUsers} unit="users" freshness="RBAC + ABAC" />
        <OperationalKpiCell label="Active Sessions" value={d.activeSessions ?? 0} unit="HttpOnly" freshness="Revocable" tone="teal" />
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        {/* Registered Organisations */}
        <div className="kulo-panel overflow-hidden">
          <div className="kulo-panel-header">
            <span className="text-xs font-bold text-[#0B2239] uppercase flex items-center gap-1.5">
              <Building2 className="w-3.5 h-3.5 text-teal-700" />
              <span>Organisations Registry</span>
            </span>
            <Link to="/app/users" className="text-[11px] text-teal-700 font-semibold hover:underline">Onboard / Verify →</Link>
          </div>
          <table className="kulo-table">
            <thead>
              <tr>
                <th>Organisation</th>
                <th>Type</th>
                <th>City</th>
                <th>Status</th>
              </tr>
            </thead>
            <tbody>
              {(d.organisations ?? []).map((o: any) => (
                <tr key={o.id}>
                  <td className="font-semibold text-slate-900">{o.name}</td>
                  <td className="font-mono text-[10px]">{o.organisation_type}</td>
                  <td className="font-mono text-[10px]">{o.city_id}</td>
                  <td>
                    <span className={`font-mono text-[10px] px-1.5 py-0.5 rounded-sm border ${
                      o.status === 'VERIFIED' ? 'bg-teal-50 text-teal-800 border-teal-300' : 'bg-amber-50 text-amber-900 border-amber-300'
                    }`}>
                      {o.status}
                    </span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        {/* Security & Access Audit Trail */}
        <div className="kulo-panel overflow-hidden">
          <div className="kulo-panel-header">
            <span className="text-xs font-bold text-[#0B2239] uppercase flex items-center gap-1.5">
              <ShieldCheck className="w-3.5 h-3.5 text-teal-700" />
              <span>Platform Security &amp; Audit Trail</span>
            </span>
            <Globe className="w-3.5 h-3.5 text-slate-400" />
          </div>
          <div className="divide-y divide-slate-100 max-h-80 overflow-y-auto text-xs">
            {(d.recentAudits ?? []).map((a: any) => (
              <div key={a.id} className="px-3 py-2 flex items-center justify-between gap-2">
                <div className="min-w-0">
                  <div className="font-mono text-[11px] font-semibold text-[#0B2239]">
                    {a.action} · {a.target_type} ({a.target_id})
                  </div>
                  <div className="text-[10px] text-slate-500 truncate">
                    Actor: {a.actor_id} ({a.actor_role}) · {a.details}
                  </div>
                </div>
                <span className={`font-mono text-[9px] px-1.5 py-0.5 rounded-sm border shrink-0 ${
                  a.outcome === 'DENIED' ? 'bg-red-50 text-red-800 border-red-300' : 'bg-slate-50 text-slate-700 border-slate-200'
                }`}>
                  {a.outcome ?? 'SUCCESS'}
                </span>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
