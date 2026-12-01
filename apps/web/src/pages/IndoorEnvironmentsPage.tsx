import React, { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useNavigate } from 'react-router-dom';
import { AlertTriangle, Building2, Info, Wind } from 'lucide-react';
import { useAppStore } from '../store/useAppStore';
import { apiFetch } from '../lib/api';
import { DataStatusBadge, ErrorState, LoadingState, SeverityBadge } from '../components/StatusBadges';

export function IndoorEnvironmentsPage() {
  const { activeCityId, activeUserId } = useAppStore();
  const navigate = useNavigate();
  const [facilityFilter, setFacilityFilter] = useState('ALL');

  const buildingsQuery = useQuery({
    queryKey: ['indoor-overview', activeCityId, activeUserId, facilityFilter],
    queryFn: () => apiFetch<{ buildings: any[] }>(`/buildings?cityId=${activeCityId}&facilityType=${facilityFilter}`),
  });

  if (buildingsQuery.isLoading) return <LoadingState label="Loading indoor public-building intelligence..." />;
  if (buildingsQuery.isError) return <ErrorState message={(buildingsQuery.error as Error).message} />;

  const buildings = buildingsQuery.data?.buildings ?? [];
  const totalRooms = buildings.reduce((acc, b) => acc + b.roomsCount, 0);
  const totalOnline = buildings.reduce((acc, b) => acc + b.sensorsOnline, 0);
  const totalSensors = buildings.reduce((acc, b) => acc + b.sensorsTotal, 0);
  const alertBuildings = buildings.filter((b) => b.activeAlerts > 0 || b.evaluation.advisories.length > 0);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <div className="flex items-center gap-2">
            <h1 className="text-base font-bold text-slate-900">Indoor Environment Intelligence</h1>
            <DataStatusBadge status="DEMO" />
          </div>
          <p className="text-xs text-slate-500 mt-0.5">
            Dedicated indoor public-building monitoring (Schools, Hospitals, Municipal Offices, Libraries). Never merged into outdoor city AQI.
          </p>
        </div>

        <select
          aria-label="Filter by facility type"
          value={facilityFilter}
          onChange={(e) => setFacilityFilter(e.target.value)}
          className="text-xs border border-kulo-border rounded-sm px-2.5 py-1.5 bg-white font-medium"
        >
          <option value="ALL">All Facility Types</option>
          <option value="SCHOOL">Schools</option>
          <option value="HOSPITAL">Hospitals & Clinics</option>
          <option value="MUNICIPAL_OFFICE">Municipal Offices</option>
          <option value="GOVERNMENT_BUILDING">Government Buildings</option>
          <option value="LIBRARY">Libraries</option>
          <option value="COMMUNITY_FACILITY">Community Centres</option>
        </select>
      </div>

      {/* Indoor Summary Metrics */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="kulo-panel p-3">
          <div className="text-[11px] font-semibold uppercase text-slate-500">Monitored Buildings</div>
          <div className="text-xl font-bold font-mono tabular-nums text-slate-900 mt-1">{buildings.length}</div>
        </div>
        <div className="kulo-panel p-3">
          <div className="text-[11px] font-semibold uppercase text-slate-500">Monitored Rooms / Zones</div>
          <div className="text-xl font-bold font-mono tabular-nums text-slate-900 mt-1">{totalRooms}</div>
        </div>
        <div className="kulo-panel p-3">
          <div className="text-[11px] font-semibold uppercase text-slate-500">Indoor Sensors Online</div>
          <div className="text-xl font-bold font-mono tabular-nums text-slate-900 mt-1">{totalOnline}/{totalSensors}</div>
        </div>
        <div className="kulo-panel p-3">
          <div className="text-[11px] font-semibold uppercase text-slate-500">Facilities With Advisories</div>
          <div className="text-xl font-bold font-mono tabular-nums text-amber-700 mt-1">{alertBuildings.length}</div>
        </div>
      </div>

      {/* Scientific CO2 & Indoor Proxy Guidance Banner */}
      <div className="kulo-panel p-3 bg-slate-50 flex items-start gap-2.5 text-xs text-slate-700">
        <Info className="w-4 h-4 text-kulo-navy shrink-0 mt-0.5" />
        <div>
          <strong>Transparent Rule-Based Indoor Advisories:</strong> CO2 is evaluated as a ventilation adequacy proxy relative to room occupancy (ASHRAE 62.1 / REHVA context: ≥1000 ppm check ventilation, ≥1500 ppm action recommended). CO2 does not directly measure all pollutants or guarantee safety.
        </div>
      </div>

      {/* Active Indoor Advisories */}
      <div className="kulo-panel overflow-hidden">
        <div className="kulo-panel-header">
          <span className="text-xs font-semibold text-slate-800 flex items-center gap-1.5">
            <Wind className="w-3.5 h-3.5 text-kulo-navy" />
            Indoor Ventilation & Particulate Advisories
          </span>
        </div>
        <div className="divide-y divide-slate-100">
          {alertBuildings.map((b) =>
            b.evaluation.advisories.map((adv: any, i: number) => (
              <div key={`${b.id}-${i}`} className="p-3.5 flex flex-wrap items-start justify-between gap-3 text-xs">
                <div className="space-y-1 max-w-2xl">
                  <div className="flex items-center gap-2">
                    <SeverityBadge severity={adv.severity} />
                    <span className="font-bold text-slate-900">{b.name}</span>
                    <span className="font-mono text-[10px] text-slate-500">({b.wardNumber})</span>
                  </div>
                  <div className="font-semibold text-slate-800">{adv.title}</div>
                  <p className="text-slate-600">{adv.explanation}</p>
                  <p className="text-teal-800 font-medium">Recommended action: {adv.recommendedAction}</p>
                </div>
                <button
                  onClick={() => navigate(`/app/buildings/${b.id}`)}
                  className="px-2.5 py-1.5 bg-kulo-navy text-white rounded-sm font-medium hover:bg-slate-800 shrink-0"
                >
                  Inspect Rooms
                </button>
              </div>
            ))
          )}
          {alertBuildings.length === 0 && (
            <div className="p-6 text-center text-xs text-slate-500">All visible buildings are currently within configured indoor guidance bands.</div>
          )}
        </div>
      </div>

      {/* Building Comparison Table */}
      <div className="kulo-panel overflow-hidden">
        <div className="kulo-panel-header">
          <span className="text-xs font-semibold text-slate-800 flex items-center gap-1.5">
            <Building2 className="w-3.5 h-3.5 text-kulo-navy" />
            Facility Indoor Telemetry Matrix
          </span>
        </div>
        <div className="overflow-x-auto">
          <table className="kulo-table">
            <thead>
              <tr>
                <th>Facility</th>
                <th>Type</th>
                <th>Ward</th>
                <th>CO2 (ppm)</th>
                <th>PM2.5 (µg/m³)</th>
                <th>PM10</th>
                <th>Temp / RH</th>
                <th>VOC</th>
                <th>Ventilation</th>
                <th>Sensors</th>
              </tr>
            </thead>
            <tbody>
              {buildings.map((b) => (
                <tr
                  key={b.id}
                  onClick={() => navigate(`/app/buildings/${b.id}`)}
                  className="hover:bg-slate-50 cursor-pointer"
                >
                  <td>
                    <div className="font-semibold text-slate-800">{b.name}</div>
                    <div className="text-[10px] text-slate-500">{b.roomsCount} monitored rooms</div>
                  </td>
                  <td className="font-mono text-[10px]">{b.facilityType}</td>
                  <td className="font-mono text-[11px]">{b.wardNumber}</td>
                  <td className="font-mono tabular-nums font-semibold">
                    <span className={(b.latestMetrics.co2 ?? 0) >= 1000 ? 'text-amber-800' : 'text-slate-900'}>
                      {b.latestMetrics.co2 ?? '—'}
                    </span>
                  </td>
                  <td className="font-mono tabular-nums">{b.latestMetrics.pm25 ?? '—'}</td>
                  <td className="font-mono tabular-nums">{b.latestMetrics.pm10 ?? '—'}</td>
                  <td className="font-mono tabular-nums">
                    {b.latestMetrics.temperature ?? '—'}°C / {b.latestMetrics.humidity ?? '—'}%
                  </td>
                  <td className="font-mono tabular-nums">{b.latestMetrics.voc ?? '—'}</td>
                  <td>
                    <span
                      className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded-sm border text-[10px] font-mono font-semibold ${
                        b.evaluation.ventilationStatus === 'ELEVATED' || b.evaluation.ventilationStatus === 'HIGH'
                          ? 'bg-amber-50 text-amber-900 border-amber-300'
                          : 'bg-emerald-50 text-emerald-800 border-emerald-300'
                      }`}
                    >
                      {b.evaluation.ventilationStatus === 'ELEVATED' && <AlertTriangle className="w-3 h-3" />}
                      {b.evaluation.ventilationStatus}
                    </span>
                  </td>
                  <td className="font-mono tabular-nums">{b.sensorsOnline}/{b.sensorsTotal}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
