import React, { useEffect, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { ArrowLeft, Download, Home, MapPin, Trees } from 'lucide-react';
import {
  CartesianGrid,
  Legend,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { useAppStore } from '../store/useAppStore';
import { apiFetch, getExportUrl } from '../lib/api';
import { DelhiMapCanvas } from '../components/DelhiMapCanvas';
import {
  DataStatusBadge,
  EmptyState,
  ErrorState,
  LoadingState,
  QualityFlagBadge,
  SensorHealthBadge,
  SeverityBadge,
  formatRelativeTime,
} from '../components/StatusBadges';

export function WardDetailPage() {
  const { wardId } = useParams<{ wardId: string }>();
  const { activeCityId } = useAppStore();
  const navigate = useNavigate();
  const [hours, setHours] = useState(24);
  const [compareSensorIds, setCompareSensorIds] = useState<string[]>([]);

  const wardRangeQuery = `hours=${hours}`;

  const detailQuery = useQuery({
    queryKey: ['ward-detail', wardId, wardRangeQuery],
    queryFn: () => apiFetch<any>(`/wards/${wardId}?${wardRangeQuery}`),
    enabled: Boolean(wardId),
  });

  useEffect(() => {
    const out = (detailQuery.data?.sensors ?? [])
      .filter((s: any) => s.environmentType === 'OUTDOOR')
      .map((s: any) => s.id);
    setCompareSensorIds(out.slice(0, 3));
  }, [detailQuery.data?.ward?.id]);

  const sensorCompareQuery = useQuery({
    queryKey: ['ward-sensor-compare', activeCityId, compareSensorIds.join(','), wardRangeQuery],
    queryFn: () =>
      apiFetch<any>(
        `/analytics/timeseries?cityId=${activeCityId}&entityType=SENSOR&entityIds=${compareSensorIds.join(',')}&parameter=PM2_5&${wardRangeQuery}`
      ),
    enabled: compareSensorIds.length > 0,
  });

  const sensorCompareRows = React.useMemo(() => {
    if (!sensorCompareQuery.data?.series) return [];
    const map = new Map<string, Record<string, string | number>>();
    for (const s of sensorCompareQuery.data.series) {
      for (const pt of s.points) {
        const row: Record<string, string | number> = map.get(pt.timestamp) ?? { timestamp: pt.timestamp };
        row[String(s.entityId)] = pt.value;
        map.set(pt.timestamp, row);
      }
    }
    return Array.from(map.values()).sort((a, b) => String(a.timestamp).localeCompare(String(b.timestamp)));
  }, [sensorCompareQuery.data]);

  if (detailQuery.isLoading) return <LoadingState label="Loading ward geometry and environmental telemetry..." />;
  if (detailQuery.isError) return <ErrorState message={(detailQuery.error as Error).message} />;

  const d = detailQuery.data;
  if (!d) return null;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="space-y-1">
          <Link to="/app/wards" className="inline-flex items-center gap-1 text-xs font-medium text-teal-800 hover:underline">
            <ArrowLeft className="w-3.5 h-3.5" />
            <span>Back to Ward Directory</span>
          </Link>
          <div className="flex flex-wrap items-center gap-2">
            <span className="font-mono text-xs font-bold px-2 py-0.5 bg-kulo-navy text-white rounded-sm">
              {d.ward.wardNumber}
            </span>
            <h1 className="text-base font-bold text-slate-900">{d.ward.name}</h1>
            <DataStatusBadge status="DEMO" compact />
          </div>
          <p className="text-xs text-slate-500">
            {d.ward.jurisdiction} · {d.ward.zoneLabel} · {d.ward.areaSqKm} km² · GIS Source: {d.ward.gisSource ?? 'Verified Delhi GIS'}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {[24, 168, 720].map((h) => (
            <button
              key={h}
              onClick={() => setHours(h)}
              className={`px-2.5 py-1 text-xs font-mono rounded-sm border ${
                hours === h ? 'bg-kulo-navy text-white border-kulo-navy' : 'bg-white text-slate-600 border-kulo-border'
              }`}
            >
              {h === 24 ? '24h' : h === 168 ? '7d' : '30d'}
            </button>
          ))}
          <a
            href={getExportUrl(`/analytics/export?cityId=${activeCityId}&parameter=PM2_5&hours=${hours}`)}
            className="inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-medium bg-white border border-kulo-border rounded-sm hover:bg-slate-50"
          >
            <Download className="w-3.5 h-3.5" />
            <span>CSV Export</span>
          </a>
        </div>
      </div>

      {/* Ward Boundary Map + Metadata */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-4">
        <div className="xl:col-span-5 kulo-panel overflow-hidden">
          <div className="kulo-panel-header">
            <span className="text-xs font-semibold text-slate-800 flex items-center gap-1.5">
              <MapPin className="w-3.5 h-3.5 text-teal-700" />
              Verified Ward Polygon
            </span>
            <span className="font-mono text-[10px] text-slate-500">
              {d.ward.centroidLat.toFixed(4)}, {d.ward.centroidLng.toFixed(4)}
            </span>
          </div>
          <DelhiMapCanvas
            mode="preview"
            centerLat={d.ward.centroidLat}
            centerLng={d.ward.centroidLng}
            zoom={12.8}
            heightClass="h-[260px]"
            selectedWardId={d.ward.id}
            singleBoundaryGeoJson={d.ward.boundaryGeoJson}
          />
          <div className="p-3 border-t border-kulo-border bg-slate-50 text-[11px] text-slate-600 space-y-1">
            <div><strong>Population:</strong> {d.ward.population ? d.ward.population.toLocaleString() : 'Not populated'}</div>
            <div className="text-[10px] text-slate-500">{d.ward.populationSource}</div>
          </div>
        </div>

        <div className="xl:col-span-7 space-y-4">
          <div className="grid grid-cols-3 gap-3 text-xs">
            <div className="kulo-panel p-3">
              <div className="text-[10px] uppercase font-semibold text-slate-500">Coverage State</div>
              <div className="font-mono font-bold text-slate-900 mt-1">{d.coverage.status}</div>
            </div>
            <div className="kulo-panel p-3">
              <div className="text-[10px] uppercase font-semibold text-slate-500">Outdoor Stations</div>
              <div className="font-mono font-bold text-slate-900 mt-1">
                {d.coverage.onlineCount}/{d.coverage.outdoorSensorCount} online
              </div>
            </div>
            <div className="kulo-panel p-3">
              <div className="text-[10px] uppercase font-semibold text-slate-500">Public Buildings</div>
              <div className="font-mono font-bold text-slate-900 mt-1">{d.coverage.indoorBuildingCount}</div>
            </div>
          </div>

          {d.coverage.status === 'NO_OUTDOOR_MONITORING' ? (
            <EmptyState
              title="No Outdoor Stations Deployed (Coverage Gap)"
              description="This ward has verified municipal boundary geometry, but no outdoor air-quality stations are currently connected. Readings are never interpolated from neighboring wards."
            />
          ) : (
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
              {d.parameterSummaries.map((p: any) => (
                <div key={p.parameter} className="kulo-panel p-3 space-y-1">
                  <div className="flex items-center justify-between">
                    <span className="text-[11px] font-semibold text-slate-600">{p.label}</span>
                    <QualityFlagBadge flag={p.qualityFlag} />
                  </div>
                  <div className="text-lg font-bold font-mono tabular-nums text-slate-900">
                    {p.currentValue ?? '—'} <span className="text-[11px] font-normal text-slate-500">{p.unit}</span>
                  </div>
                  <div className="text-[10px] text-slate-500">
                    City avg: {p.cityAverage ?? '—'} {p.unit} · Trend: <strong>{p.trend}</strong>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Charts when monitored */}
      {d.coverage.status !== 'NO_OUTDOOR_MONITORING' && (
        <div className="grid grid-cols-1 xl:grid-cols-2 gap-4">
          <div className="kulo-panel p-4">
            <div className="flex items-center justify-between mb-3">
              <span className="text-xs font-semibold text-slate-800">Ward Outdoor Concentration Trend</span>
              <DataStatusBadge status="SIMULATED" compact />
            </div>
            <div className="h-60">
              <ResponsiveContainer width="100%" height="100%">
                <LineChart data={d.trendSeries}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                  <XAxis dataKey="timestamp" tickFormatter={(v) => String(v).slice(5, 16).replace('T', ' ')} tick={{ fontSize: 10 }} />
                  <YAxis tick={{ fontSize: 10 }} width={35} />
                  <Tooltip />
                  <Legend wrapperStyle={{ fontSize: 11 }} />
                  <Line type="monotone" dataKey="pm25" name="PM2.5 (µg/m³)" stroke="#0D9488" strokeWidth={2} dot={false} />
                  <Line type="monotone" dataKey="pm10" name="PM10 (µg/m³)" stroke="#0F2942" strokeWidth={1.6} dot={false} />
                  <Line type="monotone" dataKey="no2" name="NO2 (µg/m³)" stroke="#D97706" strokeWidth={1.5} dot={false} />
                </LineChart>
              </ResponsiveContainer>
            </div>
          </div>

          <div className="kulo-panel p-4">
            <div className="flex items-center justify-between mb-3">
              <span className="text-xs font-semibold text-slate-800">Intra-Ward Sensor Comparison (PM2.5)</span>
              <span className="text-[10px] font-mono text-slate-500">Validated hourly series</span>
            </div>
            <div className="h-60">
              <ResponsiveContainer width="100%" height="100%">
                <LineChart data={sensorCompareRows}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                  <XAxis dataKey="timestamp" tickFormatter={(v) => String(v).slice(5, 16).replace('T', ' ')} tick={{ fontSize: 10 }} />
                  <YAxis tick={{ fontSize: 10 }} width={35} />
                  <Tooltip />
                  <Legend wrapperStyle={{ fontSize: 11 }} />
                  {compareSensorIds.map((sid, idx) => (
                    <Line
                      key={sid}
                      type="monotone"
                      dataKey={sid}
                      name={sid}
                      stroke={['#0D9488', '#0891B2', '#D97706'][idx % 3]}
                      strokeWidth={1.8}
                      dot={false}
                    />
                  ))}
                </LineChart>
              </ResponsiveContainer>
            </div>
          </div>
        </div>
      )}

      {/* Houses, Parks & Civic Infrastructure */}
      {d.inventory && (
        <div className="grid grid-cols-1 xl:grid-cols-12 gap-4">
          <div className="xl:col-span-6 kulo-panel overflow-hidden">
            <div className="kulo-panel-header">
              <span className="text-xs font-semibold text-slate-800 flex items-center gap-1.5">
                <Home className="w-3.5 h-3.5 text-kulo-navy" />
                Houses, Residential Units &amp; Civic Infrastructure
              </span>
              <DataStatusBadge status="DEMO" compact />
            </div>
            <div className="p-3.5 grid grid-cols-2 sm:grid-cols-4 gap-2.5 text-xs">
              <div className="p-2.5 bg-slate-50 border border-slate-200 rounded-sm">
                <div className="text-[10px] text-slate-500 uppercase">Total Houses</div>
                <div className="text-base font-bold font-mono text-slate-900">{d.inventory.totalHouses.toLocaleString()}</div>
              </div>
              <div className="p-2.5 bg-slate-50 border border-slate-200 rounded-sm">
                <div className="text-[10px] text-slate-500 uppercase">Planned Houses</div>
                <div className="text-base font-bold font-mono text-slate-900">{d.inventory.plannedHouses.toLocaleString()}</div>
              </div>
              <div className="p-2.5 bg-slate-50 border border-slate-200 rounded-sm">
                <div className="text-[10px] text-slate-500 uppercase">Apartments / Flats</div>
                <div className="text-base font-bold font-mono text-slate-900">{d.inventory.apartmentsFlats.toLocaleString()}</div>
              </div>
              <div className="p-2.5 bg-slate-50 border border-slate-200 rounded-sm">
                <div className="text-[10px] text-slate-500 uppercase">Commercial Units</div>
                <div className="text-base font-bold font-mono text-slate-900">{d.inventory.commercialUnits.toLocaleString()}</div>
              </div>
              <div className="p-2.5 bg-emerald-50/60 border border-emerald-200 rounded-sm">
                <div className="text-[10px] text-emerald-700 uppercase">Total Parks</div>
                <div className="text-base font-bold font-mono text-emerald-800">{d.inventory.totalParks}</div>
              </div>
              <div className="p-2.5 bg-emerald-50/60 border border-emerald-200 rounded-sm">
                <div className="text-[10px] text-emerald-700 uppercase">Green Cover</div>
                <div className="text-base font-bold font-mono text-emerald-800">{d.inventory.greenCoverPct}% ({d.inventory.greenAreaSqKm} km²)</div>
              </div>
              <div className="p-2.5 bg-slate-50 border border-slate-200 rounded-sm">
                <div className="text-[10px] text-slate-500 uppercase">Schools / Hospitals</div>
                <div className="text-base font-bold font-mono text-slate-900">{d.inventory.schoolsCount} / {d.inventory.hospitalsCount}</div>
              </div>
              <div className="p-2.5 bg-slate-50 border border-slate-200 rounded-sm">
                <div className="text-[10px] text-slate-500 uppercase">Markets / Water</div>
                <div className="text-base font-bold font-mono text-slate-900">{d.inventory.marketsCount} / {d.inventory.waterbodiesCount}</div>
              </div>
            </div>
          </div>

          <div className="xl:col-span-6 kulo-panel overflow-hidden">
            <div className="kulo-panel-header">
              <span className="text-xs font-semibold text-slate-800 flex items-center gap-1.5">
                <Trees className="w-3.5 h-3.5 text-emerald-700" />
                Parks &amp; Urban Green Spaces ({(d.parks ?? []).length})
              </span>
            </div>
            <table className="kulo-table">
              <thead>
                <tr>
                  <th>Park Name</th>
                  <th>Type</th>
                  <th className="text-right">Area (ha)</th>
                  <th className="text-right">Tree Canopy</th>
                </tr>
              </thead>
              <tbody>
                {(d.parks ?? []).map((pk: any) => (
                  <tr key={pk.id}>
                    <td className="font-semibold text-slate-900">{pk.name}</td>
                    <td className="text-[11px] text-slate-600">{pk.parkType}</td>
                    <td className="text-right font-mono">{pk.areaHectares} ha</td>
                    <td className="text-right font-mono text-emerald-700 font-semibold">{pk.treeCanopyPct}%</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Sensors & Buildings & Alerts */}
      <div className="grid grid-cols-1 xl:grid-cols-3 gap-4">
        <div className="kulo-panel overflow-hidden">
          <div className="kulo-panel-header">
            <span className="text-xs font-semibold text-slate-800">Ward Sensors ({d.sensors.length})</span>
          </div>
          <div className="divide-y divide-slate-100">
            {d.sensors.map((s: any) => (
              <button
                key={s.id}
                onClick={() => navigate(`/app/sensors/${s.id}`)}
                className="w-full px-3.5 py-2.5 text-left hover:bg-slate-50 flex items-center justify-between text-xs"
              >
                <div>
                  <div className="font-semibold text-slate-800">{s.nodeId} · {s.name}</div>
                  <div className="text-[11px] text-slate-500">{s.environmentType} · Last seen {formatRelativeTime(s.lastSeen)}</div>
                </div>
                <SensorHealthBadge status={s.status} />
              </button>
            ))}
            {d.sensors.length === 0 && <div className="p-4 text-xs text-slate-500">No sensors installed in this ward.</div>}
          </div>
        </div>

        <div className="kulo-panel overflow-hidden">
          <div className="kulo-panel-header">
            <span className="text-xs font-semibold text-slate-800">Public Buildings ({d.buildings.length})</span>
          </div>
          <div className="divide-y divide-slate-100">
            {d.buildings.map((b: any) => (
              <button
                key={b.id}
                onClick={() => navigate(`/app/buildings/${b.id}`)}
                className="w-full px-3.5 py-2.5 text-left hover:bg-slate-50 text-xs"
              >
                <div className="font-semibold text-slate-800">{b.name}</div>
                <div className="text-[11px] text-slate-500">{b.facilityType} · {b.address}</div>
              </button>
            ))}
            {d.buildings.length === 0 && <div className="p-4 text-xs text-slate-500">No public buildings registered in this ward.</div>}
          </div>
        </div>

        <div className="kulo-panel overflow-hidden">
          <div className="kulo-panel-header">
            <span className="text-xs font-semibold text-slate-800">Ward Alerts ({d.alerts.length})</span>
          </div>
          <div className="divide-y divide-slate-100">
            {d.alerts.map((a: any) => (
              <div key={a.id} className="px-3.5 py-2.5 flex items-center justify-between gap-2 text-xs">
                <div>
                  <div className="font-semibold text-slate-800">{a.trigger_rule}</div>
                  <div className="text-[11px] text-slate-500">{a.status} · {formatRelativeTime(a.start_time)}</div>
                </div>
                <SeverityBadge severity={a.severity} />
              </div>
            ))}
            {d.alerts.length === 0 && <div className="p-4 text-xs text-slate-500">No alerts recorded for this ward.</div>}
          </div>
        </div>
      </div>
    </div>
  );
}
