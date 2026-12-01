import React, { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useNavigate } from 'react-router-dom';
import { BellRing, CheckCircle2, Database, KeyRound, Settings, Shield, Upload } from 'lucide-react';
import { hasPermission, ROLE_LABELS, type UserRole } from '@kulo/shared';
import { useAppStore } from '../store/useAppStore';
import { apiFetch } from '../lib/api';
import { DataStatusBadge, ErrorState, LoadingState } from '../components/StatusBadges';

const ONBOARDING_STEPS = [
  '1. City Profile',
  '2. Import Ward GeoJSON',
  '3. Create Ward',
  '4. Register Building',
  '5. Outdoor Sensor',
  '6. Indoor Sensor',
  '7. Data Sources',
  '8. Thresholds',
  '9. Users & Roles',
  '10. Preview City',
];

export function AdminSettingsPage() {
  const { activeCityId, activeRole, setActiveCityId } = useAppStore();
  const queryClient = useQueryClient();
  const navigate = useNavigate();

  const [tab, setTab] = useState<'sources' | 'onboarding' | 'thresholds' | 'notifications' | 'audit'>('sources');
  const [wizardStep, setWizardStep] = useState(0);
  const [testResult, setTestResult] = useState<string | null>(null);
  const [webhookForm, setWebhookForm] = useState({ name: '', channelType: 'WEBHOOK', endpointUrl: '', minSeverity: 'ATTENTION' });
  const [webhookMsg, setWebhookMsg] = useState<string | null>(null);
  const [onboardingMsg, setOnboardingMsg] = useState<string | null>(null);

  const [cityForm, setCityForm] = useState({
    name: '',
    state: '',
    country: '',
    timezone: 'Asia/Kolkata',
    centerLat: '28.6139',
    centerLng: '77.2090',
    municipalAuthority: '',
  });
  const [geoJsonText, setGeoJsonText] = useState('');
  const [wardForm, setWardForm] = useState({ wardNumber: '', name: '', zoneLabel: '', centroidLat: '28.6139', centroidLng: '77.2090' });
  const [bldgForm, setBldgForm] = useState({ wardId: 'delhi-mcd-001', name: '', facilityType: 'SCHOOL', address: '', lat: '28.6139', lng: '77.2090' });
  const [sensorForm, setSensorForm] = useState({ wardId: 'delhi-mcd-001', buildingId: '', nodeId: '', name: '', lat: '28.6139', lng: '77.2090' });

  const [editingThrId, setEditingThrId] = useState<string | null>(null);
  const [thrDraft, setThrDraft] = useState({ advisoryValue: '', attentionValue: '', highValue: '', criticalValue: '' });

  const sourcesQuery = useQuery({
    queryKey: ['data-sources'],
    queryFn: () => apiFetch<{ dataSources: any[]; demoMode: boolean }>('/data-sources'),
  });
  const thresholdsQuery = useQuery({
    queryKey: ['thresholds'],
    queryFn: () => apiFetch<{ thresholds: any[] }>('/thresholds'),
  });
  const wardsQuery = useQuery({
    queryKey: ['admin-wards', activeCityId],
    queryFn: () => apiFetch<{ wards: any[] }>(`/wards?cityId=${activeCityId}&includeGeometry=false`),
  });
  const buildingsQuery = useQuery({
    queryKey: ['admin-buildings', activeCityId],
    queryFn: () => apiFetch<{ buildings: any[] }>(`/buildings?cityId=${activeCityId}`),
  });
  const usersQuery = useQuery({
    queryKey: ['admin-users'],
    queryFn: () => apiFetch<{ users: Array<{ id: string; name: string; email: string; role: UserRole }> }>('/auth/users'),
  });
  const notifQuery = useQuery({
    queryKey: ['admin-notifications', activeCityId],
    queryFn: () => apiFetch<{ notifications: any[]; channels: any[] }>(`/notifications?cityId=${activeCityId}`),
  });
  const auditQuery = useQuery({
    queryKey: ['audit-logs', activeRole],
    queryFn: () => apiFetch<{ logs: any[] }>('/audit-logs'),
    enabled: hasPermission(activeRole, 'VIEW_PRIVATE_OPERATOR_NOTES'),
  });

  const webhookChannelsQuery = useQuery({
    queryKey: ['notification-webhooks', activeCityId],
    queryFn: () => apiFetch<{ channels: any[] }>(`/notifications/channels?cityId=${activeCityId}`),
    enabled: hasPermission(activeRole, 'CONFIGURE_DATA_SOURCES'),
  });

  const createWebhookMut = useMutation({
    mutationFn: () =>
      apiFetch<any>('/notifications/channels', {
        method: 'POST',
        body: JSON.stringify({ cityId: activeCityId, ...webhookForm }),
      }),
    onSuccess: (res) => {
      setWebhookMsg(`Registered ${res.channelType} channel "${res.name}".`);
      setWebhookForm({ name: '', channelType: 'WEBHOOK', endpointUrl: '', minSeverity: 'ATTENTION' });
      queryClient.invalidateQueries({ queryKey: ['notification-webhooks', activeCityId] });
    },
    onError: (err) => setWebhookMsg(`Failed: ${(err as Error).message}`),
  });

  const testWebhookMut = useMutation({
    mutationFn: (channelId: string) =>
      apiFetch<any>('/notifications/test', {
        method: 'POST',
        body: JSON.stringify({ channelId }),
      }),
    onSuccess: (res) => {
      setWebhookMsg(`Test dispatch ${res.delivered ? 'succeeded' : 'failed'} (${res.status}) at ${res.dispatchedAt}.`);
      queryClient.invalidateQueries({ queryKey: ['notification-webhooks', activeCityId] });
    },
  });

  const deleteWebhookMut = useMutation({
    mutationFn: (channelId: string) =>
      apiFetch<any>(`/notifications/channels/${channelId}`, { method: 'DELETE' }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['notification-webhooks', activeCityId] });
    },
  });

  const testSourceMut = useMutation({
    mutationFn: (sourceId: string) => apiFetch<any>(`/data-sources/${sourceId}/test`, { method: 'POST' }),
    onSuccess: (res) => {
      setTestResult(`${res.sourceId}: ${res.status} — ${res.detail}`);
      queryClient.invalidateQueries({ queryKey: ['data-sources'] });
    },
  });

  const createCityMut = useMutation({
    mutationFn: () =>
      apiFetch<{ id: string; name: string }>('/onboarding/city', {
        method: 'POST',
        body: JSON.stringify({
          name: cityForm.name,
          state: cityForm.state,
          country: cityForm.country,
          timezone: cityForm.timezone,
          centerLat: Number(cityForm.centerLat),
          centerLng: Number(cityForm.centerLng),
          municipalAuthority: cityForm.municipalAuthority || undefined,
          isDemoCity: false,
        }),
      }),
    onSuccess: (res) => {
      setOnboardingMsg(`Configured city "${res.name}" (${res.id}).`);
      setActiveCityId(res.id);
      queryClient.invalidateQueries({ queryKey: ['cities'] });
      setWizardStep(1);
    },
  });

  const importGeoMut = useMutation({
    mutationFn: () => {
      const parsed = JSON.parse(geoJsonText);
      return apiFetch<{ importedCount: number }>('/onboarding/import-wards', {
        method: 'POST',
        body: JSON.stringify({ cityId: activeCityId, featureCollection: parsed }),
      });
    },
    onSuccess: (res) => {
      setOnboardingMsg(`Imported ${res.importedCount} ward polygon(s) into ${activeCityId}.`);
      queryClient.invalidateQueries({ queryKey: ['wards-map'] });
      queryClient.invalidateQueries({ queryKey: ['admin-wards'] });
    },
    onError: (err) => setOnboardingMsg(`GeoJSON import failed: ${(err as Error).message}`),
  });

  const createWardMut = useMutation({
    mutationFn: () =>
      apiFetch<{ id: string; name: string }>('/onboarding/wards', {
        method: 'POST',
        body: JSON.stringify({
          cityId: activeCityId,
          wardNumber: wardForm.wardNumber,
          name: wardForm.name,
          zoneLabel: wardForm.zoneLabel || 'Municipal Ward',
          centroidLat: Number(wardForm.centroidLat),
          centroidLng: Number(wardForm.centroidLng),
        }),
      }),
    onSuccess: (res) => {
      setOnboardingMsg(`Created ward "${res.name}" (${res.id}).`);
      queryClient.invalidateQueries({ queryKey: ['admin-wards'] });
      setWardForm({ wardNumber: '', name: '', zoneLabel: '', centroidLat: '18.52', centroidLng: '73.85' });
    },
  });

  const createBldgMut = useMutation({
    mutationFn: () =>
      apiFetch<{ id: string; name: string }>('/onboarding/buildings', {
        method: 'POST',
        body: JSON.stringify({
          cityId: activeCityId,
          wardId: bldgForm.wardId,
          name: bldgForm.name,
          facilityType: bldgForm.facilityType,
          address: bldgForm.address,
          lat: Number(bldgForm.lat),
          lng: Number(bldgForm.lng),
        }),
      }),
    onSuccess: (res) => {
      setOnboardingMsg(`Registered building "${res.name}" (${res.id}) with default floor & room.`);
      queryClient.invalidateQueries({ queryKey: ['admin-buildings'] });
      setBldgForm((f) => ({ ...f, name: '', address: '' }));
    },
  });

  const registerSensorMut = useMutation({
    mutationFn: (environmentType: 'OUTDOOR' | 'INDOOR') =>
      apiFetch<{ id: string; nodeId: string }>('/onboarding/sensors', {
        method: 'POST',
        body: JSON.stringify({
          cityId: activeCityId,
          wardId: sensorForm.wardId,
          buildingId: environmentType === 'INDOOR' && sensorForm.buildingId ? sensorForm.buildingId : null,
          nodeId: sensorForm.nodeId,
          name: sensorForm.name,
          environmentType,
          lat: Number(sensorForm.lat),
          lng: Number(sensorForm.lng),
          supportedParameters: environmentType === 'INDOOR' ? ['PM2_5', 'CO2', 'TEMPERATURE', 'HUMIDITY'] : ['PM2_5', 'PM10', 'NO2', 'TEMPERATURE', 'HUMIDITY'],
        }),
      }),
    onSuccess: (res) => {
      setOnboardingMsg(`Registered sensor ${res.nodeId} (${res.id}) — status UNAVAILABLE until first telemetry arrives.`);
      setSensorForm((f) => ({ ...f, nodeId: '', name: '' }));
    },
  });

  const updateThresholdMut = useMutation({
    mutationFn: (id: string) =>
      apiFetch(`/thresholds/${id}`, {
        method: 'PATCH',
        body: JSON.stringify({
          advisoryValue: Number(thrDraft.advisoryValue),
          attentionValue: Number(thrDraft.attentionValue),
          highValue: Number(thrDraft.highValue),
          criticalValue: Number(thrDraft.criticalValue),
        }),
      }),
    onSuccess: () => {
      setEditingThrId(null);
      queryClient.invalidateQueries({ queryKey: ['thresholds'] });
    },
  });

  const canConfigure = hasPermission(activeRole, 'CONFIGURE_DATA_SOURCES');

  if (!canConfigure && activeRole === 'PUBLIC_USER') {
    return <ErrorState message="Administration & configuration is restricted to authorized municipal administrators." />;
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-base font-bold text-slate-900">Administration, Data Connectors & City Onboarding</h1>
          <p className="text-xs text-slate-500">
            Configure external environmental APIs, GeoJSON ward boundaries, alert thresholds, notifications, and audit logs.
          </p>
        </div>

        <div className="flex flex-wrap border border-kulo-border rounded-sm bg-white overflow-hidden text-xs">
          {[
            { id: 'sources', label: 'Data Sources' },
            { id: 'onboarding', label: 'City Onboarding' },
            { id: 'thresholds', label: 'Thresholds' },
            { id: 'notifications', label: 'Notifications' },
            { id: 'audit', label: 'Audit Log' },
          ].map((t) => (
            <button
              key={t.id}
              onClick={() => setTab(t.id as typeof tab)}
              className={`px-3 py-1.5 font-medium ${tab === t.id ? 'bg-kulo-navy text-white' : 'text-slate-700 hover:bg-slate-50'}`}
            >
              {t.label}
            </button>
          ))}
        </div>
      </div>

      {/* TAB 1: DATA SOURCES */}
      {tab === 'sources' && (
        <div className="space-y-3">
          {testResult && (
            <div className="p-3 bg-teal-50 border border-teal-300 rounded-sm text-xs text-teal-900 font-mono">
              {testResult}
            </div>
          )}

          {sourcesQuery.isLoading && <LoadingState label="Checking connector configurations..." />}
          <div className="kulo-panel overflow-hidden">
            <div className="kulo-panel-header">
              <span className="text-xs font-semibold text-slate-800 flex items-center gap-1.5">
                <Database className="w-3.5 h-3.5 text-teal-700" />
                Configured & Available Data Connectors
              </span>
            </div>
            <div className="divide-y divide-slate-100">
              {(sourcesQuery.data?.dataSources ?? []).map((src) => (
                <div key={src.id} className="p-4 flex flex-wrap items-start justify-between gap-4 text-xs">
                  <div className="space-y-1 max-w-2xl">
                    <div className="flex items-center gap-2">
                      <span className="font-bold text-slate-900">{src.name}</span>
                      <DataStatusBadge status={src.status} compact />
                    </div>
                    <div className="text-slate-600">
                      Provider: <strong>{src.provider}</strong> · Update interval: {src.updateFrequencyMinutes}m · Attribution: {src.attribution}
                    </div>
                    <div className="text-[11px] text-slate-500">
                      Licensing: {src.licensingNote} | Rate limits: {src.rateLimitNote}
                    </div>
                    {src.envVarName && (
                      <div className="inline-flex items-center gap-1 font-mono text-[11px] px-2 py-0.5 bg-slate-100 border border-slate-200 rounded-sm text-slate-700">
                        <KeyRound className="w-3 h-3" />
                        Env variable: {src.envVarName}
                      </div>
                    )}
                    {src.lastError && <div className="text-[11px] text-amber-800 font-medium">{src.lastError}</div>}
                  </div>
                  {canConfigure && (
                    <button
                      onClick={() => testSourceMut.mutate(src.id)}
                      className="px-3 py-1.5 bg-white border border-kulo-border rounded-sm font-medium hover:bg-slate-50"
                    >
                      Test Connection
                    </button>
                  )}
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* TAB 2: 10-STEP CITY ONBOARDING */}
      {tab === 'onboarding' && (
        <div className="kulo-panel p-4 space-y-4 text-xs">
          <div className="flex flex-wrap gap-1.5 border-b border-kulo-border pb-3">
            {ONBOARDING_STEPS.map((label, idx) => (
              <button
                key={label}
                onClick={() => setWizardStep(idx)}
                className={`px-2.5 py-1 rounded-sm border text-[11px] font-medium ${
                  wizardStep === idx
                    ? 'bg-kulo-navy text-white border-kulo-navy'
                    : 'bg-slate-50 text-slate-700 border-kulo-border hover:bg-slate-100'
                }`}
              >
                {label}
              </button>
            ))}
          </div>

          {onboardingMsg && (
            <div className="p-2.5 bg-teal-50 border border-teal-300 text-teal-900 rounded-sm flex items-center gap-2">
              <CheckCircle2 className="w-4 h-4 shrink-0" />
              <span>{onboardingMsg}</span>
            </div>
          )}

          {wizardStep === 0 && (
            <div className="space-y-3 max-w-2xl">
              <h3 className="font-bold text-slate-900">Step 1: Configure Target City</h3>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                <input placeholder="City Name (e.g. Pune Pilot)" value={cityForm.name} onChange={(e) => setCityForm({ ...cityForm, name: e.target.value })} className="px-2.5 py-1.5 border border-kulo-border rounded-sm" />
                <input placeholder="State / Province" value={cityForm.state} onChange={(e) => setCityForm({ ...cityForm, state: e.target.value })} className="px-2.5 py-1.5 border border-kulo-border rounded-sm" />
                <input placeholder="Country" value={cityForm.country} onChange={(e) => setCityForm({ ...cityForm, country: e.target.value })} className="px-2.5 py-1.5 border border-kulo-border rounded-sm" />
                <input placeholder="IANA Timezone" value={cityForm.timezone} onChange={(e) => setCityForm({ ...cityForm, timezone: e.target.value })} className="px-2.5 py-1.5 border border-kulo-border rounded-sm" />
                <input placeholder="Center Latitude" value={cityForm.centerLat} onChange={(e) => setCityForm({ ...cityForm, centerLat: e.target.value })} className="px-2.5 py-1.5 border border-kulo-border rounded-sm font-mono" />
                <input placeholder="Center Longitude" value={cityForm.centerLng} onChange={(e) => setCityForm({ ...cityForm, centerLng: e.target.value })} className="px-2.5 py-1.5 border border-kulo-border rounded-sm font-mono" />
              </div>
              <button
                disabled={!canConfigure || !cityForm.name.trim() || createCityMut.isPending}
                onClick={() => createCityMut.mutate()}
                className="px-3 py-1.5 bg-kulo-navy text-white rounded-sm font-medium disabled:opacity-50"
              >
                Save City & Proceed
              </button>
            </div>
          )}

          {wizardStep === 1 && (
            <div className="space-y-3 max-w-3xl">
              <h3 className="font-bold text-slate-900 flex items-center gap-1.5">
                <Upload className="w-4 h-4 text-teal-700" />
                Step 2: Import Ward Boundaries (GeoJSON FeatureCollection)
              </h3>
              <p className="text-slate-600">
                Upload a `.geojson` file or paste a valid GeoJSON FeatureCollection targeting active city <code className="font-mono">{activeCityId}</code>.
              </p>
              <input
                type="file"
                accept=".geojson,.json"
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  if (file) file.text().then(setGeoJsonText);
                }}
                className="block text-xs"
              />
              <textarea
                rows={6}
                value={geoJsonText}
                onChange={(e) => setGeoJsonText(e.target.value)}
                placeholder='{"type":"FeatureCollection","features":[...]}'
                className="w-full p-2.5 border border-kulo-border rounded-sm font-mono text-[11px]"
              />
              <button
                disabled={!canConfigure || !geoJsonText.trim() || importGeoMut.isPending}
                onClick={() => importGeoMut.mutate()}
                className="px-3 py-1.5 bg-teal-700 text-white rounded-sm font-medium disabled:opacity-50"
              >
                Validate & Import Wards
              </button>
            </div>
          )}

          {wizardStep === 2 && (
            <div className="space-y-3 max-w-2xl">
              <h3 className="font-bold text-slate-900">Step 3: Create Individual Ward ({wardsQuery.data?.wards.length ?? 0} existing)</h3>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                <input placeholder="Ward Number (e.g. W-09)" value={wardForm.wardNumber} onChange={(e) => setWardForm({ ...wardForm, wardNumber: e.target.value })} className="px-2.5 py-1.5 border border-kulo-border rounded-sm" />
                <input placeholder="Ward Name" value={wardForm.name} onChange={(e) => setWardForm({ ...wardForm, name: e.target.value })} className="px-2.5 py-1.5 border border-kulo-border rounded-sm" />
                <input placeholder="Zone Label" value={wardForm.zoneLabel} onChange={(e) => setWardForm({ ...wardForm, zoneLabel: e.target.value })} className="px-2.5 py-1.5 border border-kulo-border rounded-sm" />
                <div className="grid grid-cols-2 gap-2">
                  <input placeholder="Lat" value={wardForm.centroidLat} onChange={(e) => setWardForm({ ...wardForm, centroidLat: e.target.value })} className="px-2.5 py-1.5 border border-kulo-border rounded-sm font-mono" />
                  <input placeholder="Lng" value={wardForm.centroidLng} onChange={(e) => setWardForm({ ...wardForm, centroidLng: e.target.value })} className="px-2.5 py-1.5 border border-kulo-border rounded-sm font-mono" />
                </div>
              </div>
              <button
                disabled={!canConfigure || !wardForm.wardNumber.trim() || !wardForm.name.trim() || createWardMut.isPending}
                onClick={() => createWardMut.mutate()}
                className="px-3 py-1.5 bg-kulo-navy text-white rounded-sm font-medium disabled:opacity-50"
              >
                Create Ward
              </button>
            </div>
          )}

          {wizardStep === 3 && (
            <div className="space-y-3 max-w-2xl">
              <h3 className="font-bold text-slate-900">Step 4: Register Public Building ({buildingsQuery.data?.buildings.length ?? 0} existing)</h3>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                <select value={bldgForm.wardId} onChange={(e) => setBldgForm({ ...bldgForm, wardId: e.target.value })} className="px-2.5 py-1.5 border border-kulo-border rounded-sm bg-white">
                  {(wardsQuery.data?.wards ?? []).map((w) => (
                    <option key={w.wardId} value={w.wardId}>{w.wardNumber} — {w.wardName}</option>
                  ))}
                </select>
                <select value={bldgForm.facilityType} onChange={(e) => setBldgForm({ ...bldgForm, facilityType: e.target.value })} className="px-2.5 py-1.5 border border-kulo-border rounded-sm bg-white">
                  <option value="SCHOOL">School</option>
                  <option value="HOSPITAL">Hospital</option>
                  <option value="MUNICIPAL_OFFICE">Municipal Office</option>
                  <option value="LIBRARY">Library</option>
                  <option value="COMMUNITY_FACILITY">Community Facility</option>
                </select>
                <input placeholder="Building Name" value={bldgForm.name} onChange={(e) => setBldgForm({ ...bldgForm, name: e.target.value })} className="px-2.5 py-1.5 border border-kulo-border rounded-sm" />
                <input placeholder="Street Address" value={bldgForm.address} onChange={(e) => setBldgForm({ ...bldgForm, address: e.target.value })} className="px-2.5 py-1.5 border border-kulo-border rounded-sm" />
              </div>
              <button
                disabled={!canConfigure || !bldgForm.name.trim() || !bldgForm.address.trim() || createBldgMut.isPending}
                onClick={() => createBldgMut.mutate()}
                className="px-3 py-1.5 bg-kulo-navy text-white rounded-sm font-medium disabled:opacity-50"
              >
                Register Building
              </button>
            </div>
          )}

          {(wizardStep === 4 || wizardStep === 5) && (
            <div className="space-y-3 max-w-2xl">
              <h3 className="font-bold text-slate-900">
                {wizardStep === 4 ? 'Step 5: Register Outdoor Station' : 'Step 6: Register Indoor Building Sensor'}
              </h3>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                <input placeholder="Node ID (e.g. KULO-OUT-901)" value={sensorForm.nodeId} onChange={(e) => setSensorForm({ ...sensorForm, nodeId: e.target.value })} className="px-2.5 py-1.5 border border-kulo-border rounded-sm font-mono" />
                <input placeholder="Station / Room Name" value={sensorForm.name} onChange={(e) => setSensorForm({ ...sensorForm, name: e.target.value })} className="px-2.5 py-1.5 border border-kulo-border rounded-sm" />
                <select value={sensorForm.wardId} onChange={(e) => setSensorForm({ ...sensorForm, wardId: e.target.value })} className="px-2.5 py-1.5 border border-kulo-border rounded-sm bg-white">
                  {(wardsQuery.data?.wards ?? []).map((w) => (
                    <option key={w.wardId} value={w.wardId}>{w.wardNumber} — {w.wardName}</option>
                  ))}
                </select>
                {wizardStep === 5 && (
                  <select value={sensorForm.buildingId} onChange={(e) => setSensorForm({ ...sensorForm, buildingId: e.target.value })} className="px-2.5 py-1.5 border border-kulo-border rounded-sm bg-white">
                    <option value="">Select Building...</option>
                    {(buildingsQuery.data?.buildings ?? []).map((b) => (
                      <option key={b.id} value={b.id}>{b.name}</option>
                    ))}
                  </select>
                )}
              </div>
              <button
                disabled={!canConfigure || !sensorForm.nodeId.trim() || !sensorForm.name.trim() || registerSensorMut.isPending}
                onClick={() => registerSensorMut.mutate(wizardStep === 4 ? 'OUTDOOR' : 'INDOOR')}
                className="px-3 py-1.5 bg-teal-700 text-white rounded-sm font-medium disabled:opacity-50"
              >
                Register {wizardStep === 4 ? 'Outdoor' : 'Indoor'} Sensor
              </button>
            </div>
          )}

          {wizardStep === 6 && (
            <div className="space-y-2">
              <div className="font-bold text-slate-900">Step 7: Data Sources Configured</div>
              <p className="text-slate-600">Review active connectors and test API keys in the Data Sources tab.</p>
              <button onClick={() => setTab('sources')} className="px-3 py-1.5 bg-white border border-kulo-border rounded-sm font-medium">
                Open Data Sources Tab
              </button>
            </div>
          )}

          {wizardStep === 7 && (
            <div className="space-y-2">
              <div className="font-bold text-slate-900">Step 8: Configure Alert Thresholds</div>
              <p className="text-slate-600">Customize WHO / EPA / ASHRAE thresholds in the Thresholds tab.</p>
              <button onClick={() => setTab('thresholds')} className="px-3 py-1.5 bg-white border border-kulo-border rounded-sm font-medium">
                Open Thresholds Editor
              </button>
            </div>
          )}

          {wizardStep === 8 && (
            <div className="space-y-2">
              <div className="font-bold text-slate-900">Step 9: Role-Based Users</div>
              <table className="kulo-table border border-kulo-border">
                <thead>
                  <tr><th>Name</th><th>Email</th><th>Role</th></tr>
                </thead>
                <tbody>
                  {(usersQuery.data?.users ?? []).map((u) => (
                    <tr key={u.id}>
                      <td className="font-semibold">{u.name}</td>
                      <td className="font-mono">{u.email}</td>
                      <td className="font-mono">{ROLE_LABELS[u.role]}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          {wizardStep === 9 && (
            <div className="space-y-3">
              <div className="font-bold text-slate-900">Step 10: Preview City Command Center</div>
              <p className="text-slate-600">Active city <code className="font-mono">{activeCityId}</code> is ready for inspection.</p>
              <button onClick={() => navigate('/app')} className="px-3.5 py-2 bg-kulo-navy text-white rounded-sm font-medium">
                Open City Overview
              </button>
            </div>
          )}
        </div>
      )}

      {/* TAB 3: THRESHOLDS (Inline Editable) */}
      {tab === 'thresholds' && (
        <div className="kulo-panel overflow-hidden">
          <div className="kulo-panel-header">
            <span className="text-xs font-semibold text-slate-800 flex items-center gap-1.5">
              <Settings className="w-3.5 h-3.5 text-kulo-navy" />
              Documented Parameter Alert Thresholds
            </span>
          </div>
          {thresholdsQuery.isLoading ? (
            <LoadingState label="Loading thresholds..." />
          ) : (
            <div className="overflow-x-auto">
              <table className="kulo-table">
                <thead>
                  <tr>
                    <th>Env</th>
                    <th>Parameter</th>
                    <th>Avg</th>
                    <th>Advisory</th>
                    <th>Attention</th>
                    <th>High</th>
                    <th>Critical</th>
                    <th>Guidance Source</th>
                    <th>Action</th>
                  </tr>
                </thead>
                <tbody>
                  {(thresholdsQuery.data?.thresholds ?? []).map((t) => {
                    const isEditing = editingThrId === t.id;
                    return (
                      <tr key={t.id}>
                        <td className="font-mono text-[10px]">{t.environmentType}</td>
                        <td className="font-mono font-bold">{t.parameter} ({t.unit})</td>
                        <td className="font-mono tabular-nums">{t.averagingMinutes}m</td>
                        {isEditing ? (
                          <>
                            <td><input className="w-16 px-1 py-0.5 border font-mono" value={thrDraft.advisoryValue} onChange={(e) => setThrDraft({ ...thrDraft, advisoryValue: e.target.value })} /></td>
                            <td><input className="w-16 px-1 py-0.5 border font-mono" value={thrDraft.attentionValue} onChange={(e) => setThrDraft({ ...thrDraft, attentionValue: e.target.value })} /></td>
                            <td><input className="w-16 px-1 py-0.5 border font-mono" value={thrDraft.highValue} onChange={(e) => setThrDraft({ ...thrDraft, highValue: e.target.value })} /></td>
                            <td><input className="w-16 px-1 py-0.5 border font-mono" value={thrDraft.criticalValue} onChange={(e) => setThrDraft({ ...thrDraft, criticalValue: e.target.value })} /></td>
                          </>
                        ) : (
                          <>
                            <td className="font-mono tabular-nums">{t.advisoryValue}</td>
                            <td className="font-mono tabular-nums">{t.attentionValue}</td>
                            <td className="font-mono tabular-nums font-semibold text-amber-800">{t.highValue}</td>
                            <td className="font-mono tabular-nums font-semibold text-red-700">{t.criticalValue}</td>
                          </>
                        )}
                        <td className="text-[11px] text-slate-600">{t.guidanceSource}</td>
                        <td>
                          {canConfigure && (
                            isEditing ? (
                              <div className="flex gap-1">
                                <button onClick={() => updateThresholdMut.mutate(t.id)} className="px-2 py-0.5 bg-teal-700 text-white rounded-sm text-[10px]">Save</button>
                                <button onClick={() => setEditingThrId(null)} className="px-2 py-0.5 border rounded-sm text-[10px]">Cancel</button>
                              </div>
                            ) : (
                              <button
                                onClick={() => {
                                  setEditingThrId(t.id);
                                  setThrDraft({
                                    advisoryValue: String(t.advisoryValue),
                                    attentionValue: String(t.attentionValue),
                                    highValue: String(t.highValue),
                                    criticalValue: String(t.criticalValue),
                                  });
                                }}
                                className="px-2 py-0.5 border border-kulo-border rounded-sm text-[10px] hover:bg-slate-50"
                              >
                                Edit
                              </button>
                            )
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* TAB 4: NOTIFICATIONS ARCHITECTURE */}
      {tab === 'notifications' && (
        <div className="space-y-4">
          <div className="kulo-panel overflow-hidden">
            <div className="kulo-panel-header">
              <span className="text-xs font-semibold text-slate-800 flex items-center gap-1.5">
                <BellRing className="w-3.5 h-3.5 text-kulo-navy" />
                Configured Alert Webhooks &amp; Dispatch Channels
              </span>
            </div>
            {canConfigure && (
              <div className="p-3.5 border-b border-slate-100 bg-slate-50/70 space-y-2.5 text-xs">
                <div className="grid grid-cols-1 md:grid-cols-4 gap-2">
                  <input
                    placeholder="Channel Name (e.g. MCD Ops Slack)"
                    value={webhookForm.name}
                    onChange={(e) => setWebhookForm({ ...webhookForm, name: e.target.value })}
                    className="px-2.5 py-1.5 border border-kulo-border rounded-sm bg-white"
                  />
                  <select
                    aria-label="Channel type"
                    value={webhookForm.channelType}
                    onChange={(e) => setWebhookForm({ ...webhookForm, channelType: e.target.value })}
                    className="px-2.5 py-1.5 border border-kulo-border rounded-sm bg-white"
                  >
                    <option value="WEBHOOK">HTTP Webhook</option>
                    <option value="SLACK">Slack Incoming Webhook</option>
                    <option value="EMAIL_RELAY">Email Relay Webhook</option>
                  </select>
                  <input
                    placeholder="https://hooks.example.org/... or local://test"
                    value={webhookForm.endpointUrl}
                    onChange={(e) => setWebhookForm({ ...webhookForm, endpointUrl: e.target.value })}
                    className="px-2.5 py-1.5 border border-kulo-border rounded-sm bg-white font-mono"
                  />
                  <div className="flex gap-2">
                    <select
                      aria-label="Minimum severity"
                      value={webhookForm.minSeverity}
                      onChange={(e) => setWebhookForm({ ...webhookForm, minSeverity: e.target.value })}
                      className="px-2 py-1.5 border border-kulo-border rounded-sm bg-white flex-1"
                    >
                      <option value="INFO">INFO+</option>
                      <option value="ATTENTION">ATTENTION+</option>
                      <option value="CRITICAL">CRITICAL+</option>
                      <option value="EMERGENCY">EMERGENCY</option>
                    </select>
                    <button
                      type="button"
                      disabled={!webhookForm.name.trim() || !webhookForm.endpointUrl.trim() || createWebhookMut.isPending}
                      onClick={() => createWebhookMut.mutate()}
                      className="px-3 py-1.5 bg-kulo-navy text-white rounded-sm font-medium disabled:opacity-50 shrink-0"
                    >
                      Add Channel
                    </button>
                  </div>
                </div>
                {webhookMsg && <div className="text-[11px] font-medium text-teal-800">{webhookMsg}</div>}
              </div>
            )}
            <div className="divide-y divide-slate-100">
              {(webhookChannelsQuery.data?.channels ?? []).map((ch: any) => (
                <div key={ch.id} className="p-3.5 flex flex-wrap items-center justify-between gap-3 text-xs">
                  <div>
                    <div className="font-bold text-slate-900">
                      {ch.name} <span className="font-mono text-[10px] px-1.5 py-0.5 bg-slate-100 rounded-sm ml-1">{ch.channelType}</span>
                    </div>
                    <div className="font-mono text-[11px] text-slate-500 mt-0.5">
                      {ch.endpointUrl} · Min Severity: {ch.minSeverity}
                      {ch.lastStatus ? ` · Last: ${ch.lastStatus}` : ''}
                    </div>
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      disabled={testWebhookMut.isPending}
                      onClick={() => testWebhookMut.mutate(ch.id)}
                      className="px-2.5 py-1 border border-kulo-border rounded-sm bg-white hover:bg-slate-50 font-medium"
                    >
                      Send Test
                    </button>
                    <button
                      type="button"
                      disabled={deleteWebhookMut.isPending}
                      onClick={() => deleteWebhookMut.mutate(ch.id)}
                      className="px-2.5 py-1 border border-red-200 text-red-700 rounded-sm bg-white hover:bg-red-50 font-medium"
                    >
                      Remove
                    </button>
                  </div>
                </div>
              ))}
              {(webhookChannelsQuery.data?.channels ?? []).length === 0 && (
                <div className="p-4 text-xs text-slate-500">No custom webhook channels configured yet. Add one above to dispatch live threshold or fog alerts.</div>
              )}
            </div>
          </div>

          <div className="kulo-panel overflow-hidden">
            <div className="kulo-panel-header">
              <span className="text-xs font-semibold text-slate-800 flex items-center gap-1.5">
                <BellRing className="w-3.5 h-3.5 text-kulo-navy" />
                System Notification Architecture
              </span>
            </div>
            <div className="divide-y divide-slate-100">
              {(notifQuery.data?.channels ?? []).map((ch: any) => (
                <div key={ch.channel} className="p-3.5 flex items-center justify-between gap-3 text-xs">
                  <div>
                    <div className="font-bold text-slate-900">{ch.channel}</div>
                    <div className="text-slate-600">{ch.note}</div>
                  </div>
                  <DataStatusBadge status={ch.status === 'ACTIVE' ? 'LIVE' : 'UNAVAILABLE'} compact />
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* TAB 5: AUDIT LOG */}
      {tab === 'audit' && (
        <div className="kulo-panel overflow-hidden">
          <div className="kulo-panel-header">
            <span className="text-xs font-semibold text-slate-800 flex items-center gap-1.5">
              <Shield className="w-3.5 h-3.5 text-kulo-navy" />
              Security & Administrative Audit Log
            </span>
          </div>
          <table className="kulo-table">
            <thead>
              <tr>
                <th>Timestamp</th>
                <th>Actor Role</th>
                <th>Action</th>
                <th>Target</th>
                <th>Details</th>
              </tr>
            </thead>
            <tbody>
              {(auditQuery.data?.logs ?? []).map((l: any) => (
                <tr key={l.id}>
                  <td className="font-mono text-[11px]">{String(l.created_at).slice(0, 19).replace('T', ' ')}</td>
                  <td className="font-mono text-[10px]">{l.actor_role}</td>
                  <td className="font-mono font-semibold">{l.action}</td>
                  <td className="font-mono text-[11px]">{l.target_type}:{l.target_id}</td>
                  <td className="text-slate-600">{l.details}</td>
                </tr>
              ))}
              {(auditQuery.data?.logs ?? []).length === 0 && (
                <tr><td colSpan={5} className="text-center text-slate-500 py-4">No administrative mutations recorded in this session yet.</td></tr>
              )}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
