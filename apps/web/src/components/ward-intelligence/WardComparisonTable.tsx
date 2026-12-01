import React, { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  ArrowDown,
  ArrowUp,
  ArrowUpDown,
  ChevronLeft,
  ChevronRight,
  Crosshair,
  Download,
  ExternalLink,
  Printer,
  Search,
  X,
} from 'lucide-react';
import { getExportUrl } from '../../lib/api';
import type { WardCoverageState, WardIntelligenceRow } from './types';

export type TableSortField =
  | 'rank'
  | 'wardNumber'
  | 'wardName'
  | 'zoneLabel'
  | 'pm25'
  | 'pm10'
  | 'no2'
  | 'aqi'
  | 'activeSensors'
  | 'completenessPct'
  | 'lastObservedAt'
  | 'alertCount'
  | 'coverageState';

interface WardComparisonTableProps {
  wards: WardIntelligenceRow[];
  selectedWardIds: string[];
  onToggleCompareWard: (wardId: string) => void;
  onClearCompareWards: () => void;
  onFocusWard: (ward: WardIntelligenceRow) => void;
  search: string;
  onSearchChange: (v: string) => void;
  jurisdictionFilter: string;
  onJurisdictionChange: (v: string) => void;
  zoneFilter: string;
  onZoneChange: (v: string) => void;
  statusFilter: string;
  onStatusChange: (v: string) => void;
  zonesList: string[];
  exportQueryString: string;
}

const COVERAGE_BADGE: Record<WardCoverageState, { label: string; cls: string }> = {
  CRITICAL: { label: 'CRITICAL', cls: 'bg-red-100 text-red-900 border-red-300' },
  VALID: { label: 'VALID', cls: 'bg-teal-100 text-teal-900 border-teal-300' },
  INSUFFICIENT: { label: 'INSUFFICIENT', cls: 'bg-amber-100 text-amber-900 border-amber-300' },
  STALE: { label: 'STALE', cls: 'bg-slate-200 text-slate-800 border-slate-400' },
  NO_DATA: { label: 'NO DATA', cls: 'bg-slate-100 text-slate-500 border-slate-300' },
};

export function WardComparisonTable({
  wards,
  selectedWardIds,
  onToggleCompareWard,
  onClearCompareWards,
  onFocusWard,
  search,
  onSearchChange,
  jurisdictionFilter,
  onJurisdictionChange,
  zoneFilter,
  onZoneChange,
  statusFilter,
  onStatusChange,
  zonesList,
  exportQueryString,
}: WardComparisonTableProps) {
  const [sortBy, setSortBy] = useState<TableSortField>('pm25');
  const [sortDir, setSortDir] = useState<'asc' | 'desc'>('desc');
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(25);

  const selectedSet = useMemo(() => new Set(selectedWardIds), [selectedWardIds]);

  const sorted = useMemo(() => {
    const dir = sortDir === 'asc' ? 1 : -1;
    return [...wards].sort((a, b) => {
      const av = a[sortBy] ?? null;
      const bv = b[sortBy] ?? null;
      if (av === null && bv === null) return a.wardNumber.localeCompare(b.wardNumber);
      if (av === null) return 1;
      if (bv === null) return -1;
      if (typeof av === 'number' && typeof bv === 'number') return (av - bv) * dir;
      return String(av).localeCompare(String(bv)) * dir;
    });
  }, [wards, sortBy, sortDir]);

  const totalPages = Math.max(1, Math.ceil(sorted.length / pageSize));
  const safePage = Math.min(page, totalPages);
  const rows = sorted.slice((safePage - 1) * pageSize, safePage * pageSize);

  const handleSort = (field: TableSortField) => {
    if (sortBy === field) {
      setSortDir((d) => (d === 'asc' ? 'desc' : 'asc'));
    } else {
      setSortBy(field);
      setSortDir(field === 'wardNumber' || field === 'wardName' || field === 'zoneLabel' || field === 'rank' ? 'asc' : 'desc');
    }
    setPage(1);
  };

  const renderSortIcon = (field: TableSortField) => {
    if (sortBy !== field) return <ArrowUpDown className="w-3 h-3 text-slate-400 inline ml-0.5" />;
    return sortDir === 'asc' ? (
      <ArrowUp className="w-3 h-3 text-kulo-navy inline ml-0.5" />
    ) : (
      <ArrowDown className="w-3 h-3 text-kulo-navy inline ml-0.5" />
    );
  };

  const handlePdfExport = () => {
    const win = window.open('', '_blank', 'width=1100,height=800');
    if (!win) return;
    const esc = (s: unknown) =>
      String(s ?? '—')
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;');
    const htmlRows = sorted
      .map(
        (w) => `<tr>
          <td>${w.rank ?? '—'}</td>
          <td>${esc(w.wardNumber)}</td>
          <td>${esc(w.wardName)}</td>
          <td>${esc(w.zoneLabel)} (${esc(w.jurisdiction)})</td>
          <td>${w.pm25 ?? 'NULL'}</td>
          <td>${w.pm10 ?? 'NULL'}</td>
          <td>${w.no2 ?? 'NULL'}</td>
          <td>${w.aqi ?? 'NULL'}</td>
          <td>${w.activeSensors}/${w.totalOutdoorSensors}</td>
          <td>${w.completenessPct}%</td>
          <td>${w.lastObservedAt ? esc(w.lastObservedAt.slice(0, 16).replace('T', ' ')) : 'NULL'}</td>
          <td>${w.alertCount}</td>
          <td>${esc(w.coverageState)}</td>
        </tr>`
      )
      .join('');
    win.document.write(`<!doctype html><html><head><title>KULO Delhi Ward Intelligence Report</title>
      <style>
        body { font-family: Arial, sans-serif; font-size: 11px; color: #0f172a; margin: 20px; }
        h1 { font-size: 16px; margin: 0 0 4px; }
        p { font-size: 11px; color: #475569; margin: 0 0 12px; }
        table { width: 100%; border-collapse: collapse; }
        th, td { border: 1px solid #cbd5e1; padding: 4px 6px; text-align: left; }
        th { background: #f1f5f9; font-size: 10px; text-transform: uppercase; }
      </style></head><body>
      <h1>KULO City Air Intelligence — Delhi Ward Comparison Report</h1>
      <p>Generated ${new Date().toISOString()} · Wards exported: ${sorted.length} · NULL denotes missing observations (never zero-filled).</p>
      <table><thead><tr>
        <th>Rank</th><th>Ward #</th><th>Ward Name</th><th>Zone</th><th>PM2.5</th><th>PM10</th>
        <th>NO2</th><th>NAQI</th><th>Sensors</th><th>Cov %</th><th>Last Obs UTC</th><th>Alerts</th><th>Status</th>
      </tr></thead><tbody>${htmlRows}</tbody></table>
      <script>window.onload = () => { window.print(); };</script></body></html>`);
    win.document.close();
  };

  return (
    <div className="kulo-panel overflow-hidden">
      {/* Filter & Action Toolbar */}
      <div className="p-3 bg-slate-50 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2">
          <div className="relative">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-2" />
            <input
              type="text"
              value={search}
              onChange={(e) => {
                onSearchChange(e.target.value);
                setPage(1);
              }}
              placeholder="Search ward # or name..."
              className="pl-7 pr-2.5 py-1 border border-slate-300 rounded-sm text-xs bg-white w-48"
            />
          </div>

          <select
            value={jurisdictionFilter}
            onChange={(e) => {
              onJurisdictionChange(e.target.value);
              setPage(1);
            }}
            className="border border-slate-300 rounded-sm px-2 py-1 text-xs bg-white"
          >
            <option value="ALL">All Jurisdictions (267)</option>
            <option value="MCD">MCD 2022 Wards (250)</option>
            <option value="NDMC">NDMC (9)</option>
            <option value="DELHI_CANTONMENT">Delhi Cantt (8)</option>
          </select>

          <select
            value={zoneFilter}
            onChange={(e) => {
              onZoneChange(e.target.value);
              setPage(1);
            }}
            className="border border-slate-300 rounded-sm px-2 py-1 text-xs bg-white max-w-[180px]"
          >
            <option value="ALL">All Municipal Zones</option>
            {zonesList.map((z) => (
              <option key={z} value={z}>
                {z}
              </option>
            ))}
          </select>

          <select
            value={statusFilter}
            onChange={(e) => {
              onStatusChange(e.target.value);
              setPage(1);
            }}
            className="border border-slate-300 rounded-sm px-2 py-1 text-xs bg-white"
          >
            <option value="ALL">All Statuses</option>
            <option value="CRITICAL">Critical Threshold</option>
            <option value="VALID">Valid Data</option>
            <option value="INSUFFICIENT">Insufficient (&lt;50%)</option>
            <option value="STALE">Stale / Offline</option>
            <option value="NO_DATA">No Data (Unmonitored)</option>
          </select>
        </div>

        <div className="flex flex-wrap items-center gap-2 text-xs">
          <span className="font-mono text-[11px] px-2 py-1 rounded-sm bg-white border border-slate-300 text-slate-700">
            Compare: <strong>{selectedWardIds.length}</strong>/10
          </span>
          {selectedWardIds.length > 0 && (
            <button
              type="button"
              onClick={onClearCompareWards}
              className="inline-flex items-center gap-1 px-2 py-1 rounded-sm border border-slate-300 bg-white hover:bg-slate-100 text-slate-700"
            >
              <X className="w-3 h-3" />
              <span>Clear</span>
            </button>
          )}
          <a
            href={getExportUrl(`/ward-intelligence/export?${exportQueryString}`)}
            download
            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-sm border border-slate-300 bg-white hover:bg-slate-100 text-slate-800 font-medium"
          >
            <Download className="w-3.5 h-3.5" />
            <span>CSV ({sorted.length})</span>
          </a>
          <button
            type="button"
            onClick={handlePdfExport}
            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-sm border border-slate-300 bg-white hover:bg-slate-100 text-slate-800 font-medium"
          >
            <Printer className="w-3.5 h-3.5" />
            <span>PDF Report</span>
          </button>
        </div>
      </div>

      {/* Data Table */}
      <div className="overflow-x-auto">
        <table className="w-full text-xs border-collapse">
          <thead className="bg-slate-100 text-[10px] font-semibold uppercase text-slate-600 border-b border-slate-200">
            <tr>
              <th className="py-2 px-2 text-center w-8">Cmp</th>
              <th className="py-2 px-2 text-left cursor-pointer whitespace-nowrap" onClick={() => handleSort('rank')}>
                Rank {renderSortIcon('rank')}
              </th>
              <th className="py-2 px-2 text-left cursor-pointer whitespace-nowrap" onClick={() => handleSort('wardNumber')}>
                Ward # {renderSortIcon('wardNumber')}
              </th>
              <th className="py-2 px-2 text-left cursor-pointer whitespace-nowrap" onClick={() => handleSort('wardName')}>
                Ward Name {renderSortIcon('wardName')}
              </th>
              <th className="py-2 px-2 text-left cursor-pointer whitespace-nowrap" onClick={() => handleSort('zoneLabel')}>
                Zone {renderSortIcon('zoneLabel')}
              </th>
              <th className="py-2 px-2 text-right cursor-pointer whitespace-nowrap" onClick={() => handleSort('pm25')}>
                PM2.5 {renderSortIcon('pm25')}
              </th>
              <th className="py-2 px-2 text-right cursor-pointer whitespace-nowrap" onClick={() => handleSort('pm10')}>
                PM10 {renderSortIcon('pm10')}
              </th>
              <th className="py-2 px-2 text-right cursor-pointer whitespace-nowrap" onClick={() => handleSort('no2')}>
                NO2 {renderSortIcon('no2')}
              </th>
              <th className="py-2 px-2 text-right cursor-pointer whitespace-nowrap" onClick={() => handleSort('aqi')}>
                AQI {renderSortIcon('aqi')}
              </th>
              <th className="py-2 px-2 text-right cursor-pointer whitespace-nowrap" onClick={() => handleSort('activeSensors')}>
                Sensors {renderSortIcon('activeSensors')}
              </th>
              <th className="py-2 px-2 text-right cursor-pointer whitespace-nowrap" onClick={() => handleSort('completenessPct')}>
                Coverage {renderSortIcon('completenessPct')}
              </th>
              <th className="py-2 px-2 text-left cursor-pointer whitespace-nowrap" onClick={() => handleSort('lastObservedAt')}>
                Last Obs {renderSortIcon('lastObservedAt')}
              </th>
              <th className="py-2 px-2 text-right cursor-pointer whitespace-nowrap" onClick={() => handleSort('alertCount')}>
                Alerts {renderSortIcon('alertCount')}
              </th>
              <th className="py-2 px-2 text-left cursor-pointer whitespace-nowrap" onClick={() => handleSort('coverageState')}>
                Status {renderSortIcon('coverageState')}
              </th>
              <th className="py-2 px-2 text-right whitespace-nowrap">Inspect</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {rows.map((w) => {
              const isSelected = selectedSet.has(w.wardId);
              const badge = COVERAGE_BADGE[w.coverageState];
              const disableAdd = !isSelected && selectedWardIds.length >= 10;
              return (
                <tr key={w.wardId} className={`hover:bg-slate-50 transition-colors ${isSelected ? 'bg-teal-50/50' : ''}`}>
                  <td className="py-1.5 px-2 text-center">
                    <input
                      type="checkbox"
                      checked={isSelected}
                      disabled={disableAdd}
                      title={disableAdd ? 'Maximum 10 wards can be selected for comparison' : 'Select for multi-ward comparison'}
                      onChange={() => onToggleCompareWard(w.wardId)}
                      className="rounded-sm accent-teal-700 cursor-pointer"
                    />
                  </td>
                  <td className="py-1.5 px-2 font-mono tabular-nums text-slate-600">{w.rank ?? '—'}</td>
                  <td className="py-1.5 px-2 font-mono font-semibold text-kulo-navy whitespace-nowrap">{w.wardNumber}</td>
                  <td className="py-1.5 px-2 font-medium text-slate-900 max-w-[180px] truncate" title={w.wardName}>
                    {w.wardName}
                  </td>
                  <td className="py-1.5 px-2 text-slate-600 max-w-[150px] truncate" title={`${w.zoneLabel} (${w.jurisdiction})`}>
                    {w.zoneLabel}
                  </td>
                  <td className="py-1.5 px-2 text-right font-mono tabular-nums font-semibold">
                    {w.pm25 !== null ? w.pm25 : <span className="text-slate-400">—</span>}
                  </td>
                  <td className="py-1.5 px-2 text-right font-mono tabular-nums">
                    {w.pm10 !== null ? w.pm10 : <span className="text-slate-400">—</span>}
                  </td>
                  <td className="py-1.5 px-2 text-right font-mono tabular-nums">
                    {w.no2 !== null ? w.no2 : <span className="text-slate-400">—</span>}
                  </td>
                  <td className="py-1.5 px-2 text-right font-mono tabular-nums font-semibold">
                    {w.aqi !== null ? w.aqi : <span className="text-slate-400">—</span>}
                  </td>
                  <td className="py-1.5 px-2 text-right font-mono tabular-nums">
                    {w.totalOutdoorSensors > 0 ? `${w.onlineSensors}/${w.totalOutdoorSensors}` : <span className="text-slate-400">0</span>}
                  </td>
                  <td className="py-1.5 px-2 text-right font-mono tabular-nums">
                    {w.totalOutdoorSensors > 0 ? `${w.completenessPct}%` : <span className="text-slate-400">0%</span>}
                  </td>
                  <td className="py-1.5 px-2 font-mono text-[10px] text-slate-500 whitespace-nowrap">
                    {w.lastObservedAt ? w.lastObservedAt.slice(5, 16).replace('T', ' ') : '—'}
                  </td>
                  <td className="py-1.5 px-2 text-right font-mono tabular-nums">
                    {w.alertCount > 0 ? (
                      <span className="px-1.5 py-0.5 rounded-sm bg-red-100 text-red-800 font-bold">{w.alertCount}</span>
                    ) : (
                      <span className="text-slate-400">0</span>
                    )}
                  </td>
                  <td className="py-1.5 px-2 whitespace-nowrap">
                    <span className={`px-1.5 py-0.5 rounded-sm border font-mono text-[9px] font-bold ${badge.cls}`}>{badge.label}</span>
                  </td>
                  <td className="py-1.5 px-2 text-right whitespace-nowrap space-x-1">
                    <button
                      type="button"
                      onClick={() => onFocusWard(w)}
                      title="Focus ward on GIS map"
                      className="p-1 border border-slate-200 rounded-sm hover:bg-slate-100 text-slate-600 inline-flex"
                    >
                      <Crosshair className="w-3 h-3" />
                    </button>
                    <Link
                      to={`/app/wards/${w.wardId}`}
                      title="Open Ward Detail Page"
                      className="p-1 border border-slate-200 rounded-sm hover:bg-slate-100 text-kulo-navy inline-flex"
                    >
                      <ExternalLink className="w-3 h-3" />
                    </Link>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      {/* Pagination Footer */}
      <div className="px-3 py-2 bg-slate-50 border-t border-slate-200 flex flex-wrap items-center justify-between gap-2 text-xs text-slate-600">
        <div>
          Showing <strong>{sorted.length === 0 ? 0 : (safePage - 1) * pageSize + 1}</strong>–
          <strong>{Math.min(safePage * pageSize, sorted.length)}</strong> of <strong>{sorted.length}</strong> wards (missing metrics displayed as{' '}
          <span className="font-mono">—</span>, never 0)
        </div>
        <div className="flex items-center gap-2">
          <select
            value={pageSize}
            onChange={(e) => {
              setPageSize(Number(e.target.value));
              setPage(1);
            }}
            className="border border-slate-300 rounded-sm px-1.5 py-0.5 text-xs bg-white"
          >
            <option value={25}>25 / page</option>
            <option value={50}>50 / page</option>
            <option value={100}>100 / page</option>
            <option value={300}>All rows</option>
          </select>
          <button
            type="button"
            disabled={safePage <= 1}
            onClick={() => setPage((p) => Math.max(1, p - 1))}
            className="px-2 py-1 border border-slate-300 rounded-sm bg-white disabled:opacity-40"
          >
            <ChevronLeft className="w-3.5 h-3.5" />
          </button>
          <span className="font-mono text-[11px]">
            {safePage}/{totalPages}
          </span>
          <button
            type="button"
            disabled={safePage >= totalPages}
            onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
            className="px-2 py-1 border border-slate-300 rounded-sm bg-white disabled:opacity-40"
          >
            <ChevronRight className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>
    </div>
  );
}
