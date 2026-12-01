import React, { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Building2, CheckCircle2, KeyRound, ShieldOff, UserPlus, Users } from 'lucide-react';
import { ROLE_LABELS, type UserRole } from '@kulo/shared';
import { useAppStore } from '../store/useAppStore';
import { apiFetch } from '../lib/api';
import { CommandPageHeader } from '../components/CommandUI';
import { ErrorState, LoadingState } from '../components/StatusBadges';

const ASSIGNABLE_ROLES: UserRole[] = [
  'PLATFORM_SUPER_ADMIN',
  'CITY_ADMIN',
  'ZONE_ADMIN',
  'ENVIRONMENTAL_OFFICER',
  'WARD_OFFICER',
  'SCHOOL_ADMIN',
  'HOSPITAL_ADMIN',
  'BUILDING_ADMIN',
  'SENSOR_OPERATOR',
  'RESEARCHER',
  'PUBLIC_USER',
];

export function UsersManagementPage() {
  const { activeRole, activeCityId } = useAppStore();
  const queryClient = useQueryClient();
  const [tab, setTab] = useState<'USERS' | 'ORGANISATIONS'>('USERS');
  const [feedback, setFeedback] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [auditUserId, setAuditUserId] = useState<string | null>(null);

  // Create User Form
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [role, setRole] = useState<UserRole>('WARD_OFFICER');
  const [zoneLabel, setZoneLabel] = useState('');
  const [wardId, setWardId] = useState('');
  const [buildingId, setBuildingId] = useState('');

  // Onboard Organisation Form
  const [orgName, setOrgName] = useState('');
  const [orgType, setOrgType] = useState<'SCHOOL' | 'HOSPITAL' | 'PUBLIC_BUILDING' | 'WARD_OFFICE' | 'ZONE_OFFICE' | 'MUNICIPAL'>('SCHOOL');
  const [orgWardId, setOrgWardId] = useState('delhi-mcd-104');
  const [orgBldgName, setOrgBldgName] = useState('');
  const [orgAdminName, setOrgAdminName] = useState('');
  const [orgAdminEmail, setOrgAdminEmail] = useState('');

  const usersQuery = useQuery({
    queryKey: ['admin-users'],
    queryFn: () => apiFetch<{ users: any[] }>('/users'),
  });

  const orgsQuery = useQuery({
    queryKey: ['admin-organisations'],
    queryFn: () => apiFetch<{ organisations: any[] }>('/organisations'),
  });

  const wardsQuery = useQuery({
    queryKey: ['admin-wards-list', activeCityId],
    queryFn: () => apiFetch<{ wards: any[] }>(`/wards?cityId=${activeCityId}&includeGeometry=false`),
  });

  const buildingsQuery = useQuery({
    queryKey: ['admin-buildings-list', activeCityId],
    queryFn: () => apiFetch<{ buildings: any[] }>(`/buildings?cityId=${activeCityId}`),
  });

  const auditQuery = useQuery({
    queryKey: ['user-audit', auditUserId],
    queryFn: () => apiFetch<{ logs: any[] }>(`/users/${auditUserId}/audit`),
    enabled: Boolean(auditUserId),
  });

  const createUserMut = useMutation({
    mutationFn: (payload: any) => apiFetch<any>('/users', { method: 'POST', body: JSON.stringify(payload) }),
    onSuccess: (res) => {
      setErrorMsg(null);
      setFeedback(
        res.devActivationToken
          ? `Created ${res.user.email} (PENDING_ACTIVATION). Activation token: ${res.devActivationToken}`
          : `Created active user ${res.user.email}`
      );
      setName('');
      setEmail('');
      setPassword('');
      queryClient.invalidateQueries({ queryKey: ['admin-users'] });
    },
    onError: (err: Error) => setErrorMsg(err.message),
  });

  const patchUserMut = useMutation({
    mutationFn: ({ id, body }: { id: string; body: any }) =>
      apiFetch<any>(`/users/${id}`, { method: 'PATCH', body: JSON.stringify(body) }),
    onSuccess: () => {
      setErrorMsg(null);
      setFeedback('User updated and sessions synchronized.');
      queryClient.invalidateQueries({ queryKey: ['admin-users'] });
    },
    onError: (err: Error) => setErrorMsg(err.message),
  });

  const revokeMut = useMutation({
    mutationFn: (id: string) => apiFetch<{ revoked: number }>(`/users/${id}/revoke-sessions`, { method: 'POST' }),
    onSuccess: (res) => setFeedback(`Revoked ${res.revoked} active session(s).`),
    onError: (err: Error) => setErrorMsg(err.message),
  });

  const resetPwdMut = useMutation({
    mutationFn: (id: string) => apiFetch<{ generated: boolean; devResetToken?: string }>(`/users/${id}/reset-password`, { method: 'POST' }),
    onSuccess: (res) =>
      setFeedback(res.devResetToken ? `Reset token generated: ${res.devResetToken}` : 'Password reset token generated.'),
    onError: (err: Error) => setErrorMsg(err.message),
  });

  const onboardOrgMut = useMutation({
    mutationFn: (payload: any) => apiFetch<any>('/organisations/onboard', { method: 'POST', body: JSON.stringify(payload) }),
    onSuccess: (res) => {
      setErrorMsg(null);
      setFeedback(
        `Registered ${res.organisation.name} (PENDING_VERIFICATION). Invited ${res.invitedUser?.email}${
          res.devActivationToken ? ` · Activation token: ${res.devActivationToken}` : ''
        }`
      );
      setOrgName('');
      setOrgBldgName('');
      setOrgAdminName('');
      setOrgAdminEmail('');
      queryClient.invalidateQueries({ queryKey: ['admin-organisations'] });
      queryClient.invalidateQueries({ queryKey: ['admin-users'] });
    },
    onError: (err: Error) => setErrorMsg(err.message),
  });

  const verifyOrgMut = useMutation({
    mutationFn: (orgId: string) => apiFetch<any>(`/organisations/${orgId}/verify`, { method: 'PATCH' }),
    onSuccess: () => {
      setFeedback('Organisation verified and linked building activated.');
      queryClient.invalidateQueries({ queryKey: ['admin-organisations'] });
    },
    onError: (err: Error) => setErrorMsg(err.message),
  });

  if (usersQuery.isLoading) return <LoadingState label="Loading identity & geographic access directory..." />;
  if (usersQuery.isError) return <ErrorState message={(usersQuery.error as Error).message} />;

  const users = usersQuery.data?.users ?? [];
  const orgs = orgsQuery.data?.organisations ?? [];
  const wards = wardsQuery.data?.wards ?? [];
  const buildings = buildingsQuery.data?.buildings ?? [];

  const availableRoles = ASSIGNABLE_ROLES.filter((r) => activeRole === 'PLATFORM_SUPER_ADMIN' || r !== 'PLATFORM_SUPER_ADMIN');

  return (
    <div className="space-y-4">
      <CommandPageHeader
        title="User Management, Geographic Scopes & Organisation Onboarding"
        subtitle="Role-hierarchy enforced server-side · Suspending or re-scoping a user revokes active sessions immediately"
        status="LIVE"
        rightSlot={
          <div className="inline-flex border border-[#D8E0E8] rounded-sm overflow-hidden bg-white text-xs">
            <button
              type="button"
              onClick={() => setTab('USERS')}
              className={`px-3 py-1 font-semibold inline-flex items-center gap-1.5 ${
                tab === 'USERS' ? 'bg-[#0B2239] text-white' : 'text-slate-700 hover:bg-slate-50'
              }`}
            >
              <Users className="w-3.5 h-3.5" />
              <span>Users ({users.length})</span>
            </button>
            <button
              type="button"
              onClick={() => setTab('ORGANISATIONS')}
              className={`px-3 py-1 font-semibold inline-flex items-center gap-1.5 ${
                tab === 'ORGANISATIONS' ? 'bg-[#0B2239] text-white' : 'text-slate-700 hover:bg-slate-50'
              }`}
            >
              <Building2 className="w-3.5 h-3.5" />
              <span>Organisations ({orgs.length})</span>
            </button>
          </div>
        }
      />

      {feedback && (
        <div className="kulo-panel p-2.5 bg-teal-50 border-teal-300 text-xs text-teal-900 flex items-center gap-2 break-all">
          <CheckCircle2 className="w-4 h-4 text-teal-700 shrink-0" />
          <span>{feedback}</span>
        </div>
      )}
      {errorMsg && (
        <div className="kulo-panel p-2.5 bg-red-50 border-red-300 text-xs text-red-900">{errorMsg}</div>
      )}

      {tab === 'USERS' && (
        <div className="grid grid-cols-1 xl:grid-cols-12 gap-4">
          {/* Create User Card */}
          <div className="xl:col-span-4 kulo-panel p-4 space-y-3 text-xs">
            <div className="font-bold text-[#0B2239] uppercase tracking-wide flex items-center gap-1.5">
              <UserPlus className="w-4 h-4 text-teal-700" />
              <span>Provision User &amp; Geographic Scope</span>
            </div>
            <form
              onSubmit={(e) => {
                e.preventDefault();
                createUserMut.mutate({
                  name,
                  email,
                  password: password || undefined,
                  role,
                  assignedCityId: activeCityId,
                  assignedZoneLabel: zoneLabel || null,
                  assignedWardId: wardId || null,
                  assignedBuildingId: buildingId || null,
                  sendActivation: !password,
                });
              }}
              className="space-y-2.5"
            >
              <input required value={name} onChange={(e) => setName(e.target.value)} placeholder="Full name" className="w-full border border-[#D8E0E8] rounded-sm px-2.5 py-1.5" />
              <input required type="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="Email address" className="w-full border border-[#D8E0E8] rounded-sm px-2.5 py-1.5" />
              <input type="password" value={password} onChange={(e) => setPassword(e.target.value)} placeholder="Password (leave empty for activation token)" className="w-full border border-[#D8E0E8] rounded-sm px-2.5 py-1.5" />
              <select value={role} onChange={(e) => setRole(e.target.value as UserRole)} className="w-full border border-[#D8E0E8] rounded-sm px-2.5 py-1.5 bg-white font-semibold">
                {availableRoles.map((r) => (
                  <option key={r} value={r}>{ROLE_LABELS[r]}</option>
                ))}
              </select>
              <input value={zoneLabel} onChange={(e) => setZoneLabel(e.target.value)} placeholder="Optional Zone (e.g. West Zone)" className="w-full border border-[#D8E0E8] rounded-sm px-2.5 py-1.5" />
              <select value={wardId} onChange={(e) => setWardId(e.target.value)} className="w-full border border-[#D8E0E8] rounded-sm px-2.5 py-1.5 bg-white">
                <option value="">No Ward Scope (or select Ward)</option>
                {wards.map((w) => (
                  <option key={w.wardId} value={w.wardId}>{w.wardNumber} — {w.wardName}</option>
                ))}
              </select>
              <select value={buildingId} onChange={(e) => setBuildingId(e.target.value)} className="w-full border border-[#D8E0E8] rounded-sm px-2.5 py-1.5 bg-white">
                <option value="">No Building Scope (or select Building)</option>
                {buildings.map((b) => (
                  <option key={b.id} value={b.id}>{b.name}</option>
                ))}
              </select>
              <button type="submit" disabled={createUserMut.isPending} className="w-full py-2 bg-[#0B2239] text-white rounded-sm font-semibold hover:bg-[#0F2942]">
                Create Scoped User
              </button>
            </form>
          </div>

          {/* Users Table */}
          <div className="xl:col-span-8 kulo-panel overflow-hidden">
            <div className="kulo-panel-header">
              <span className="text-xs font-bold text-[#0B2239] uppercase">Authorized Accounts ({users.length})</span>
            </div>
            <div className="overflow-x-auto">
              <table className="kulo-table">
                <thead>
                  <tr>
                    <th>User</th>
                    <th>Role</th>
                    <th>Geographic Scope</th>
                    <th>Status</th>
                    <th>Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {users.map((u) => (
                    <tr key={u.id}>
                      <td>
                        <div className="font-semibold text-slate-900">{u.name}</div>
                        <div className="font-mono text-[10px] text-slate-500">{u.email}</div>
                      </td>
                      <td className="font-mono text-[10px] font-semibold text-[#0B2239]">{ROLE_LABELS[u.role as UserRole] ?? u.role}</td>
                      <td className="font-mono text-[10px] text-slate-600">
                        {u.assignedBuildingId || u.assignedWardId || u.assignedZoneLabel || u.assignedCityId}
                      </td>
                      <td>
                        <span className={`font-mono text-[10px] px-1.5 py-0.5 rounded-sm border ${
                          u.accountStatus === 'ACTIVE'
                            ? 'bg-teal-50 text-teal-800 border-teal-300'
                            : u.accountStatus === 'SUSPENDED'
                            ? 'bg-red-50 text-red-800 border-red-300'
                            : 'bg-amber-50 text-amber-900 border-amber-300'
                        }`}>
                          {u.accountStatus ?? 'ACTIVE'}
                        </span>
                      </td>
                      <td className="whitespace-nowrap space-x-1">
                        <button
                          type="button"
                          onClick={() =>
                            patchUserMut.mutate({
                              id: u.id,
                              body: { accountStatus: u.accountStatus === 'SUSPENDED' ? 'ACTIVE' : 'SUSPENDED' },
                            })
                          }
                          className="px-1.5 py-0.5 border border-slate-300 rounded-sm bg-white hover:bg-slate-50 font-mono text-[10px]"
                          title={u.accountStatus === 'SUSPENDED' ? 'Activate account' : 'Suspend account & revoke sessions'}
                        >
                          {u.accountStatus === 'SUSPENDED' ? 'Activate' : 'Suspend'}
                        </button>
                        <button
                          type="button"
                          onClick={() => revokeMut.mutate(u.id)}
                          className="p-1 border border-slate-300 rounded-sm bg-white hover:bg-slate-50 inline-flex"
                          title="Revoke active sessions"
                        >
                          <ShieldOff className="w-3 h-3 text-slate-700" />
                        </button>
                        <button
                          type="button"
                          onClick={() => resetPwdMut.mutate(u.id)}
                          className="p-1 border border-slate-300 rounded-sm bg-white hover:bg-slate-50 inline-flex"
                          title="Generate password reset token"
                        >
                          <KeyRound className="w-3 h-3 text-slate-700" />
                        </button>
                        <button
                          type="button"
                          onClick={() => setAuditUserId(u.id)}
                          className="px-1.5 py-0.5 border border-slate-300 rounded-sm bg-white hover:bg-slate-50 font-mono text-[10px]"
                        >
                          Audit
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            {auditUserId && (
              <div className="p-3 border-t border-slate-200 bg-slate-50 text-xs space-y-1.5">
                <div className="flex justify-between font-semibold">
                  <span>Access &amp; Security Audit History ({auditUserId})</span>
                  <button type="button" onClick={() => setAuditUserId(null)} className="text-slate-500 hover:underline">Close</button>
                </div>
                <div className="max-h-36 overflow-y-auto divide-y divide-slate-200 font-mono text-[10px]">
                  {(auditQuery.data?.logs ?? []).map((l) => (
                    <div key={l.id} className="py-1 flex justify-between gap-2">
                      <span>{l.created_at?.slice(0, 19)} · {l.action} ({l.target_type} {l.target_id}) — {l.details}</span>
                      <span>{l.outcome}</span>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {tab === 'ORGANISATIONS' && (
        <div className="grid grid-cols-1 xl:grid-cols-12 gap-4">
          <div className="xl:col-span-4 kulo-panel p-4 space-y-3 text-xs">
            <div className="font-bold text-[#0B2239] uppercase tracking-wide">Register &amp; Onboard Organisation</div>
            <form
              onSubmit={(e) => {
                e.preventDefault();
                onboardOrgMut.mutate({
                  organisationName: orgName,
                  organisationType: orgType,
                  cityId: activeCityId,
                  wardId: orgWardId || null,
                  buildingName: orgBldgName || undefined,
                  adminName: orgAdminName,
                  adminEmail: orgAdminEmail,
                });
              }}
              className="space-y-2.5"
            >
              <input required value={orgName} onChange={(e) => setOrgName(e.target.value)} placeholder="Organisation name (e.g. Sarvodaya School)" className="w-full border border-[#D8E0E8] rounded-sm px-2.5 py-1.5" />
              <select value={orgType} onChange={(e) => setOrgType(e.target.value as any)} className="w-full border border-[#D8E0E8] rounded-sm px-2.5 py-1.5 bg-white">
                <option value="SCHOOL">School</option>
                <option value="HOSPITAL">Hospital</option>
                <option value="PUBLIC_BUILDING">Public Building</option>
                <option value="WARD_OFFICE">Ward Office</option>
                <option value="ZONE_OFFICE">Municipal Zone Office</option>
              </select>
              <select value={orgWardId} onChange={(e) => setOrgWardId(e.target.value)} className="w-full border border-[#D8E0E8] rounded-sm px-2.5 py-1.5 bg-white">
                {wards.map((w) => (
                  <option key={w.wardId} value={w.wardId}>{w.wardNumber} — {w.wardName}</option>
                ))}
              </select>
              <input value={orgBldgName} onChange={(e) => setOrgBldgName(e.target.value)} placeholder="Building name (optional for school/hospital)" className="w-full border border-[#D8E0E8] rounded-sm px-2.5 py-1.5" />
              <input required value={orgAdminName} onChange={(e) => setOrgAdminName(e.target.value)} placeholder="Invited admin full name" className="w-full border border-[#D8E0E8] rounded-sm px-2.5 py-1.5" />
              <input required type="email" value={orgAdminEmail} onChange={(e) => setOrgAdminEmail(e.target.value)} placeholder="Invited admin email" className="w-full border border-[#D8E0E8] rounded-sm px-2.5 py-1.5" />
              <button type="submit" disabled={onboardOrgMut.isPending} className="w-full py-2 bg-teal-700 text-white rounded-sm font-semibold hover:bg-teal-800">
                Submit Onboarding &amp; Invite Admin
              </button>
            </form>
          </div>

          <div className="xl:col-span-8 kulo-panel overflow-hidden">
            <div className="kulo-panel-header">
              <span className="text-xs font-bold text-[#0B2239] uppercase">Registered Organisations ({orgs.length})</span>
            </div>
            <table className="kulo-table">
              <thead>
                <tr>
                  <th>Name</th>
                  <th>Type</th>
                  <th>Status</th>
                  <th>Action</th>
                </tr>
              </thead>
              <tbody>
                {orgs.map((o) => (
                  <tr key={o.id}>
                    <td className="font-semibold text-slate-900">{o.name}</td>
                    <td className="font-mono text-[10px]">{o.organisation_type}</td>
                    <td className="font-mono text-[10px]">{o.status}</td>
                    <td>
                      {o.status !== 'VERIFIED' ? (
                        <button
                          type="button"
                          onClick={() => verifyOrgMut.mutate(o.id)}
                          className="px-2 py-0.5 bg-teal-700 text-white rounded-sm font-mono text-[10px] font-semibold"
                        >
                          Verify &amp; Activate
                        </button>
                      ) : (
                        <span className="text-teal-700 font-mono text-[10px]">Verified</span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}
