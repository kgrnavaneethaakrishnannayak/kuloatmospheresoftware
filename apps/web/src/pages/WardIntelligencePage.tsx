import React, { useEffect, useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { ArrowRight, ChevronLeft, ChevronRight, MapPin, Search } from 'lucide-react';
import { useAppStore } from '../store/useAppStore';
import { apiFetch } from '../lib/api';
import { DataStatusBadge, ErrorState, LoadingState } from '../components/StatusBadges';

const PAGE_SIZE = 25;

export function WardIntelligencePage() {
  const { activeCityId } = useAppStore();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const [search, setSearch] = useState('');
  const [jurisdiction, setJurisdiction] = useState('ALL');
  const [zoneFilter, setZoneFilter] = useState('ALL');
  const [coverageFilter, setCoverageFilter] = useState('ALL');
  const [page, setPage] = useState(1);

  // Preserve backward compatibility if someone opens /app/wards?id=...
  useEffect(() => {
    const legacyId = searchParams.get('id');
    if (legacyId) {
      navigate(`/app/wards/${legacyId}`, { replace: true });
    }
  }, [searchParams, navigate]);

  const wardsQuery = useQuery({
    queryKey: ['wards-directory', activeCityId],
    queryFn: () => apiFetch<{ methodology: string; wards: any[] }>(`/wards?cityId=${activeCityId}&includeGeometry=false`),
  });

  const wards = wardsQuery.data?.wards ?? [];

  const zones = useMemo(() => {
    const set = new Set<string>();
    wards.forEach((w) => set.add(w.zoneLabel));
    return Array.from(set).sort();
  }, [wards]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return wards.filter((w) => {
      if (jurisdiction !== 'ALL' && w.jurisdiction !== jurisdiction) return false;
      if (zoneFilter !== 'ALL' && w.zoneLabel !== zoneFilter) return false;
      if (coverageFilter === 'MONITORED' && w.outdoorSensorCount === 0) return false;
      if (coverageFilter === 'UNMONITORED' && w.outdoorSensorCount > 0) return false;
      if (
        q &&
        !w.wardName.toLowerCase().includes(q) &&
        !w.wardNumber.toLowerCase().includes(q) &&
        !w.zoneLabel.toLowerCase().includes(q)
      ) {
        return false;
      }
      return true;
    });
  }, [wards, search, jurisdiction, zoneFilter, coverageFilter]);

  useEffect(() => {
    setPage(1);
  }, [search, jurisdiction, zoneFilter, coverageFilter]);

  if (wardsQuery.isLoading) return <LoadingState label="Loading Delhi 267-ward directory..." />;
  if (wardsQuery.isError) return <ErrorState message={(wardsQuery.error as Error).message} />;

  const mcdCount = wards.filter((w) => w.jurisdiction === 'MCD').length;
  const ndmcCount = wards.filter((w) => w.jurisdiction === 'NDMC').length;
  const cantCount = wards.filter((w) => w.jurisdiction === 'DELHI_CANTONMENT').length;
  const monitoredCount = wards.filter((w) => w.outdoorSensorCount > 0).length;

  const totalPages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  const safePage = Math.min(page, totalPages);
  const pageRows = filtered.slice((safePage - 1) * PAGE_SIZE, safePage * PAGE_SIZE);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <div className="flex items-center gap-2">
            <h1 className="text-base font-bold text-slate-900">Ward Intelligence Directory</h1>
            <DataStatusBadge status="DEMO" compact />
          </div>
          <p className="text-xs text-slate-500 mt-0.5">
            Authentic municipal ward directory: {mcdCount} MCD (2022) + {ndmcCount} NDMC + {cantCount} Delhi Cantonment = {wards.length} total spatial units.
          </p>
        </div>

        <Link
          to="/app/map"
          className="px-3 py-1.5 bg-kulo-navy text-white text-xs font-medium rounded-sm hover:bg-slate-800 inline-flex items-center gap-1.5"
        >
          <MapPin className="w-3.5 h-3.5" />
          <span>Inspect on Live GIS Map</span>
        </Link>
      </div>

      {/* Coverage Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-5 gap-3 text-xs">
        <div className="kulo-panel p-3">
          <div className="text-[10px] font-semibold uppercase text-slate-500">MCD 2022 Wards</div>
          <div className="text-lg font-bold font-mono tabular-nums text-slate-900 mt-0.5">{mcdCount}</div>
        </div>
        <div className="kulo-panel p-3">
          <div className="text-[10px] font-semibold uppercase text-slate-500">NDMC Wards</div>
          <div className="text-lg font-bold font-mono tabular-nums text-cyan-800 mt-0.5">{ndmcCount}</div>
        </div>
        <div className="kulo-panel p-3">
          <div className="text-[10px] font-semibold uppercase text-slate-500">Delhi Cantonment</div>
          <div className="text-lg font-bold font-mono tabular-nums text-slate-700 mt-0.5">{cantCount}</div>
        </div>
        <div className="kulo-panel p-3">
          <div className="text-[10px] font-semibold uppercase text-slate-500">Monitored (Demo)</div>
          <div className="text-lg font-bold font-mono tabular-nums text-teal-800 mt-0.5">{monitoredCount}</div>
        </div>
        <div className="kulo-panel p-3">
          <div className="text-[10px] font-semibold uppercase text-slate-500">Coverage Gaps</div>
          <div className="text-lg font-bold font-mono tabular-nums text-amber-800 mt-0.5">{wards.length - monitoredCount}</div>
        </div>
      </div>

      {/* Search & Filters */}
      <div className="kulo-panel p-3 flex flex-wrap items-center gap-2.5 text-xs">
        <div className="relative flex-1 min-w-[220px]">
          <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-2" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search by ward ID, ward name, or MCD zone..."
            className="w-full pl-8 pr-3 py-1 border border-kulo-border rounded-sm bg-white"
          />
        </div>

        <select
          aria-label="Jurisdiction filter"
          value={jurisdiction}
          onChange={(e) => setJurisdiction(e.target.value)}
          className="border border-kulo-border rounded-sm px-2.5 py-1 bg-white"
        >
          <option value="ALL">All Jurisdictions</option>
          <option value="MCD">MCD (250)</option>
          <option value="NDMC">NDMC (9)</option>
          <option value="DELHI_CANTONMENT">Delhi Cantonment (8)</option>
        </select>

        <select
          aria-label="Zone filter"
          value={zoneFilter}
          onChange={(e) => setZoneFilter(e.target.value)}
          className="border border-kulo-border rounded-sm px-2.5 py-1 bg-white"
        >
          <option value="ALL">All Zones</option>
          {zones.map((z) => (
            <option key={z} value={z}>{z}</option>
          ))}
        </select>

        <select
          aria-label="Monitoring coverage filter"
          value={coverageFilter}
          onChange={(e) => setCoverageFilter(e.target.value)}
          className="border border-kulo-border rounded-sm px-2.5 py-1 bg-white"
        >
          <option value="ALL">All Coverage States</option>
          <option value="MONITORED">Monitored Only</option>
          <option value="UNMONITORED">Unmonitored Gaps Only</option>
        </select>
      </div>

      {/* Ward Directory Table */}
      <div className="kulo-panel overflow-hidden">
        <div className="kulo-panel-header">
          <span className="text-xs font-semibold text-slate-800">
            Showing {pageRows.length} of {filtered.length} matching wards (Page {safePage}/{totalPages})
          </span>
          <div className="flex items-center gap-1.5">
            <button
              disabled={safePage <= 1}
              onClick={() => setPage((p) => Math.max(1, p - 1))}
              className="p-1 border border-kulo-border rounded-sm bg-white disabled:opacity-40"
              aria-label="Previous page"
            >
              <ChevronLeft className="w-3.5 h-3.5" />
            </button>
            <button
              disabled={safePage >= totalPages}
              onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
              className="p-1 border border-kulo-border rounded-sm bg-white disabled:opacity-40"
              aria-label="Next page"
            >
              <ChevronRight className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="kulo-table">
            <thead>
              <tr>
                <th>Ward ID</th>
                <th>Ward Name</th>
                <th>Jurisdiction</th>
                <th>Zone</th>
                <th>Coverage</th>
                <th>Outdoor Sensors</th>
                <th>Public Buildings</th>
                <th>Availability</th>
                <th>3h PM2.5</th>
                <th></th>
              </tr>
            </thead>
            <tbody>
              {pageRows.map((w) => (
                <tr
                  key={w.wardId}
                  onClick={() => navigate(`/app/wards/${w.wardId}`)}
                  className="hover:bg-slate-50 cursor-pointer"
                >
                  <td className="font-mono font-semibold text-kulo-navy">{w.wardNumber}</td>
                  <td>
                    <div className="font-semibold text-slate-900">{w.wardName}</div>
                    <div className="text-[10px] text-slate-500">{w.areaSqKm} km²</div>
                  </td>
                  <td>
                    <span
                      className={`font-mono text-[10px] px-1.5 py-0.5 border rounded-sm ${
                        w.jurisdiction === 'NDMC'
                          ? 'bg-sky-50 text-sky-900 border-sky-200'
                          : w.jurisdiction === 'DELHI_CANTONMENT'
                          ? 'bg-slate-100 text-slate-700 border-slate-300'
                          : 'bg-white text-slate-800 border-slate-200'
                      }`}
                    >
                      {w.jurisdiction === 'DELHI_CANTONMENT' ? 'DELHI CANTT' : w.jurisdiction}
                    </span>
                  </td>
                  <td className="text-slate-600">{w.zoneLabel}</td>
                  <td>
                    {w.outdoorSensorCount > 0 ? (
                      <span className="font-mono text-[10px] px-1.5 py-0.5 bg-teal-50 text-teal-800 border border-teal-200 rounded-sm">
                        MONITORED
                      </span>
                    ) : (
                      <span className="font-mono text-[10px] px-1.5 py-0.5 bg-slate-100 text-slate-600 border border-slate-300 rounded-sm">
                        COVERAGE GAP
                      </span>
                    )}
                  </td>
                  <td className="font-mono tabular-nums">
                    {w.onlineSensorCount}/{w.outdoorSensorCount}
                  </td>
                  <td className="font-mono tabular-nums">{w.indoorBuildingCount ?? 0}</td>
                  <td className="font-mono tabular-nums">{w.outdoorSensorCount > 0 ? `${w.dataAvailabilityPct}%` : '—'}</td>
                  <td className="font-mono tabular-nums font-semibold">
                    {w.currentPm25 !== null ? `${w.currentPm25} µg/m³` : '—'}
                  </td>
                  <td className="text-right">
                    <span className="inline-flex items-center gap-1 text-teal-800 font-medium text-[11px]">
                      Profile <ArrowRight className="w-3 h-3" />
                    </span>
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
