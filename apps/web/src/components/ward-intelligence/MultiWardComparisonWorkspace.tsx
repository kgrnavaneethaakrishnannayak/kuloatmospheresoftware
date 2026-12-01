import React, { useState } from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  ComposedChart,
  Legend,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { COMPARISON_PALETTE, type MultiWardCompareResponse, type WardWindowKey } from './types';

interface MultiWardComparisonWorkspaceProps {
  data: MultiWardCompareResponse | undefined;
  isLoading: boolean;
  selectedWardIds: string[];
  windowKey: WardWindowKey;
  customFrom: string;
  customTo: string;
  onChangeWindow: (w: WardWindowKey) => void;
  onChangeCustomRange: (from: string, to: string) => void;
  onRemoveWard: (wardId: string) => void;
}

type CompareViewTab =
  | 'CURRENT_LEVELS'
  | 'HOURLY_TRENDS'
  | 'DAILY_AVG'
  | 'WEEKLY_AVG'
  | 'PM25_VS_PM10'
  | 'POLLUTANT_WISE'
  | 'INDOOR_OUTDOOR'
  | 'WIND_VS_POLLUTION'
  | 'HISTORICAL_DELTA';

export function MultiWardComparisonWorkspace({
  data,
  isLoading,
  selectedWardIds,
  windowKey,
  customFrom,
  customTo,
  onChangeWindow,
  onChangeCustomRange,
  onRemoveWard,
}: MultiWardComparisonWorkspaceProps) {
  const [tab, setTab] = useState<CompareViewTab>('CURRENT_LEVELS');

  const tabs: Array<{ k: CompareViewTab; label: string }> = [
    { k: 'CURRENT_LEVELS', label: 'A. Current Levels' },
    { k: 'HOURLY_TRENDS', label: 'B. Hourly Trends' },
    { k: 'DAILY_AVG', label: 'C. Daily Avg' },
    { k: 'WEEKLY_AVG', label: 'D. Weekly Avg' },
    { k: 'PM25_VS_PM10', label: 'E. PM2.5 vs PM10' },
    { k: 'POLLUTANT_WISE', label: 'F. Pollutant-wise' },
    { k: 'INDOOR_OUTDOOR', label: 'G. Indoor vs Outdoor' },
    { k: 'WIND_VS_POLLUTION', label: 'H. Wind vs Pollution' },
    { k: 'HISTORICAL_DELTA', label: 'I. Period Comparison' },
  ];

  const wards = data?.wards ?? [];

  return (
    <div className="kulo-panel p-4 space-y-3">
      {/* Header + Window Picker */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 pb-3">
        <div>
          <h2 className="text-sm font-bold text-slate-900">Multi-Ward Analytical Comparison Workspace (up to 10 wards)</h2>
          <p className="text-[11px] text-slate-500">
            Synchronized time window and identical aggregation method across all selected wards. Unmonitored wards never fabricated as 0.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-1.5 text-xs">
          {(['1H', '6H', '24H', '7D', 'CUSTOM'] as WardWindowKey[]).map((wk) => (
            <button
              key={wk}
              type="button"
              onClick={() => onChangeWindow(wk)}
              className={`px-2 py-1 rounded-sm border font-mono text-[11px] font-semibold ${
                windowKey === wk
                  ? 'bg-kulo-navy text-white border-kulo-navy'
                  : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-50'
              }`}
            >
              {wk}
            </button>
          ))}
          {windowKey === 'CUSTOM' && (
            <div className="flex items-center gap-1">
              <input
                type="datetime-local"
                value={customFrom}
                onChange={(e) => onChangeCustomRange(e.target.value, customTo)}
                className="border border-slate-300 rounded-sm px-1.5 py-0.5 text-[11px] bg-white"
              />
              <span className="text-slate-400">→</span>
              <input
                type="datetime-local"
                value={customTo}
                onChange={(e) => onChangeCustomRange(customFrom, e.target.value)}
                className="border border-slate-300 rounded-sm px-1.5 py-0.5 text-[11px] bg-white"
              />
            </div>
          )}
        </div>
      </div>

      {/* Selected Wards Pills */}
      {selectedWardIds.length === 0 ? (
        <div className="p-6 text-center bg-slate-50 border border-dashed border-slate-300 rounded-sm text-xs text-slate-600">
          Select 1–10 wards from the GIS map or table checkboxes above to run synchronized multi-ward comparisons.
        </div>
      ) : (
        <>
          <div className="flex flex-wrap items-center gap-1.5">
            {wards.map((w, idx) => (
              <span
                key={w.wardId}
                className="inline-flex items-center gap-1.5 px-2 py-1 rounded-sm border border-slate-300 bg-slate-50 text-[11px]"
              >
                <span className="w-2.5 h-2.5 rounded-full" style={{ background: COMPARISON_PALETTE[idx % COMPARISON_PALETTE.length] }} />
                <strong className="font-mono text-kulo-navy">{w.wardNumber}</strong>
                <span className="font-medium text-slate-800">{w.wardName}</span>
                <span className="font-mono text-[10px] text-slate-500">({w.sampleCount} obs · {w.completenessPct}%)</span>
                <button type="button" onClick={() => onRemoveWard(w.wardId)} className="text-slate-400 hover:text-red-700 font-bold">
                  ×
                </button>
              </span>
            ))}
          </div>

          {/* 9-mode Tabs */}
          <div className="flex flex-wrap gap-1 border-b border-slate-200 pb-2">
            {tabs.map((t) => (
              <button
                key={t.k}
                type="button"
                onClick={() => setTab(t.k)}
                className={`px-2.5 py-1 rounded-sm text-[11px] font-medium border ${
                  tab === t.k ? 'bg-teal-700 text-white border-teal-800' : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-50'
                }`}
              >
                {t.label}
              </button>
            ))}
          </div>

          {isLoading ? (
            <div className="py-8 text-center text-xs text-slate-500">Computing synchronized ward comparisons…</div>
          ) : !data ? null : (
            <div className="space-y-3">
              {/* A. Current Pollution Levels */}
              {tab === 'CURRENT_LEVELS' && (
                <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                  <div className="h-64 border border-slate-200 rounded-sm p-2">
                    <div className="text-[11px] font-semibold text-slate-700 mb-1">Current PM2.5 vs PM10 (µg/m³) across Selected Wards</div>
                    <ResponsiveContainer width="100%" height="90%">
                      <BarChart data={wards}>
                        <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                        <XAxis dataKey="wardNumber" tick={{ fontSize: 10 }} />
                        <YAxis tick={{ fontSize: 10 }} />
                        <Tooltip />
                        <Legend wrapperStyle={{ fontSize: 10 }} />
                        <Bar dataKey="pm25" name="PM2.5 (µg/m³)" fill="#0F2942" />
                        <Bar dataKey="pm10" name="PM10 (µg/m³)" fill="#0D9488" />
                      </BarChart>
                    </ResponsiveContainer>
                  </div>
                  <div className="overflow-x-auto border border-slate-200 rounded-sm">
                    <table className="w-full text-[11px] border-collapse">
                      <thead className="bg-slate-100 text-[10px] uppercase text-slate-600">
                        <tr>
                          <th className="p-2 text-left">Ward</th>
                          <th className="p-2 text-right">PM2.5</th>
                          <th className="p-2 text-right">PM10</th>
                          <th className="p-2 text-right">NAQI</th>
                          <th className="p-2 text-right">Samples</th>
                          <th className="p-2 text-right">Completeness</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {wards.map((w) => (
                          <tr key={w.wardId}>
                            <td className="p-2 font-medium">{w.wardNumber} · {w.wardName}</td>
                            <td className="p-2 text-right font-mono">{w.pm25 ?? '—'}</td>
                            <td className="p-2 text-right font-mono">{w.pm10 ?? '—'}</td>
                            <td className="p-2 text-right font-mono">{w.aqi ?? '—'}</td>
                            <td className="p-2 text-right font-mono">{w.sampleCount}</td>
                            <td className="p-2 text-right font-mono">{w.completenessPct}%</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}

              {/* B. Hourly Trends */}
              {tab === 'HOURLY_TRENDS' && (
                <div className="h-72 border border-slate-200 rounded-sm p-2">
                  <div className="text-[11px] font-semibold text-slate-700 mb-1">
                    Hourly PM2.5 Concentration Trends ({data.windowBounds.label})
                  </div>
                  <ResponsiveContainer width="100%" height="90%">
                    <LineChart data={data.hourlySeries}>
                      <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                      <XAxis dataKey="label" tick={{ fontSize: 10 }} />
                      <YAxis tick={{ fontSize: 10 }} unit=" µg" />
                      <Tooltip />
                      <Legend wrapperStyle={{ fontSize: 10 }} />
                      {wards.map((w, idx) => (
                        <Line
                          key={w.wardId}
                          type="monotone"
                          dataKey={`${w.wardId}__pm25`}
                          name={`${w.wardNumber} ${w.wardName}`}
                          stroke={COMPARISON_PALETTE[idx % COMPARISON_PALETTE.length]}
                          strokeWidth={2}
                          dot={false}
                          connectNulls={false}
                        />
                      ))}
                    </LineChart>
                  </ResponsiveContainer>
                </div>
              )}

              {/* C. Daily Averages */}
              {tab === 'DAILY_AVG' && (
                <div className="h-72 border border-slate-200 rounded-sm p-2">
                  <div className="text-[11px] font-semibold text-slate-700 mb-1">Daily Mean PM2.5 Comparison (7-Day UTC Calendar Buckets)</div>
                  <ResponsiveContainer width="100%" height="90%">
                    <BarChart data={data.dailySeries}>
                      <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                      <XAxis dataKey="label" tick={{ fontSize: 10 }} />
                      <YAxis tick={{ fontSize: 10 }} unit=" µg" />
                      <Tooltip />
                      <Legend wrapperStyle={{ fontSize: 10 }} />
                      {wards.map((w, idx) => (
                        <Bar
                          key={w.wardId}
                          dataKey={w.wardId}
                          name={`${w.wardNumber} ${w.wardName}`}
                          fill={COMPARISON_PALETTE[idx % COMPARISON_PALETTE.length]}
                        />
                      ))}
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              )}

              {/* D. Weekly Averages */}
              {tab === 'WEEKLY_AVG' && (
                <div className="h-72 border border-slate-200 rounded-sm p-2">
                  <div className="text-[11px] font-semibold text-slate-700 mb-1">Weekly Mean PM2.5 Comparison (ISO Weeks Available in Archive)</div>
                  <ResponsiveContainer width="100%" height="90%">
                    <BarChart data={data.weeklySeries}>
                      <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                      <XAxis dataKey="week" tick={{ fontSize: 10 }} />
                      <YAxis tick={{ fontSize: 10 }} unit=" µg" />
                      <Tooltip />
                      <Legend wrapperStyle={{ fontSize: 10 }} />
                      {wards.map((w, idx) => (
                        <Bar
                          key={w.wardId}
                          dataKey={w.wardId}
                          name={`${w.wardNumber} ${w.wardName}`}
                          fill={COMPARISON_PALETTE[idx % COMPARISON_PALETTE.length]}
                        />
                      ))}
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              )}

              {/* E. PM2.5 vs PM10 */}
              {tab === 'PM25_VS_PM10' && (
                <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                  <div className="h-64 border border-slate-200 rounded-sm p-2">
                    <div className="text-[11px] font-semibold text-slate-700 mb-1">PM2.5 vs PM10 Ratio by Ward</div>
                    <ResponsiveContainer width="100%" height="90%">
                      <BarChart data={data.pm25VsPm10}>
                        <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                        <XAxis dataKey="wardNumber" tick={{ fontSize: 10 }} />
                        <YAxis tick={{ fontSize: 10 }} />
                        <Tooltip />
                        <Legend wrapperStyle={{ fontSize: 10 }} />
                        <Bar dataKey="pm25" name="PM2.5 (µg/m³)" fill="#0F2942" />
                        <Bar dataKey="pm10" name="PM10 (µg/m³)" fill="#F97316" />
                      </BarChart>
                    </ResponsiveContainer>
                  </div>
                  <div className="overflow-x-auto border border-slate-200 rounded-sm">
                    <table className="w-full text-[11px]">
                      <thead className="bg-slate-100 text-[10px] uppercase text-slate-600">
                        <tr>
                          <th className="p-2 text-left">Ward</th>
                          <th className="p-2 text-right">PM2.5</th>
                          <th className="p-2 text-right">PM10</th>
                          <th className="p-2 text-right">PM2.5/PM10 Ratio</th>
                          <th className="p-2 text-right">Samples</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {data.pm25VsPm10.map((r) => (
                          <tr key={r.wardId}>
                            <td className="p-2 font-medium">{r.wardNumber} · {r.wardName}</td>
                            <td className="p-2 text-right font-mono">{r.pm25 ?? '—'}</td>
                            <td className="p-2 text-right font-mono">{r.pm10 ?? '—'}</td>
                            <td className="p-2 text-right font-mono">{r.fineFractionRatio ?? '—'}</td>
                            <td className="p-2 text-right font-mono">{r.sampleCount} ({r.completenessPct}%)</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}

              {/* F. Pollutant-wise Matrix */}
              {tab === 'POLLUTANT_WISE' && (
                <div className="overflow-x-auto border border-slate-200 rounded-sm">
                  <table className="w-full text-xs">
                    <thead className="bg-slate-100 text-[10px] uppercase text-slate-600">
                      <tr>
                        <th className="p-2 text-left">Pollutant</th>
                        {wards.map((w) => (
                          <th key={w.wardId} className="p-2 text-right font-mono">
                            {w.wardNumber} ({w.sampleCount} obs)
                          </th>
                        ))}
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {data.pollutantMatrix.map((row) => (
                        <tr key={String(row.pollutant)}>
                          <td className="p-2 font-semibold text-slate-800">{String(row.label)}</td>
                          {wards.map((w) => (
                            <td key={w.wardId} className="p-2 text-right font-mono">
                              {row[w.wardId] !== null && row[w.wardId] !== undefined ? String(row[w.wardId]) : '—'}
                            </td>
                          ))}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}

              {/* G. Indoor vs Outdoor Paired Comparison */}
              {tab === 'INDOOR_OUTDOOR' && (
                <div className="overflow-x-auto border border-slate-200 rounded-sm">
                  <table className="w-full text-xs">
                    <thead className="bg-slate-100 text-[10px] uppercase text-slate-600">
                      <tr>
                        <th className="p-2 text-left">Ward</th>
                        <th className="p-2 text-right">Outdoor PM2.5 (µg/m³)</th>
                        <th className="p-2 text-right">Indoor PM2.5 (µg/m³)</th>
                        <th className="p-2 text-right">I/O Ratio</th>
                        <th className="p-2 text-right">Indoor CO2 (ppm)</th>
                        <th className="p-2 text-right">Paired Status</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {data.indoorOutdoorPairs.map((r) => (
                        <tr key={r.wardId}>
                          <td className="p-2 font-medium">{r.wardNumber} · {r.wardName}</td>
                          <td className="p-2 text-right font-mono">{r.outdoorPm25 ?? '—'} <span className="text-[10px] text-slate-400">({r.outdoorSamples})</span></td>
                          <td className="p-2 text-right font-mono">{r.indoorPm25 ?? '—'} <span className="text-[10px] text-slate-400">({r.indoorSamples})</span></td>
                          <td className="p-2 text-right font-mono font-semibold">{r.ioRatio ?? '—'}</td>
                          <td className="p-2 text-right font-mono">{r.indoorCo2 ?? '—'}</td>
                          <td className="p-2 text-right font-mono text-[10px]">
                            {r.pairedAvailable ? `${r.buildingCount} building(s) paired` : 'No paired indoor+outdoor'}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}

              {/* H. Wind Speed vs Pollution */}
              {tab === 'WIND_VS_POLLUTION' && (
                <div className="h-72 border border-slate-200 rounded-sm p-2">
                  <div className="text-[11px] font-semibold text-slate-700 mb-1">
                    Open-Meteo Delhi Mean Wind Speed (km/h, dashed) vs Ward PM2.5 (µg/m³)
                  </div>
                  <ResponsiveContainer width="100%" height="90%">
                    <ComposedChart data={data.windVsPollution}>
                      <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                      <XAxis dataKey="label" tick={{ fontSize: 10 }} />
                      <YAxis yAxisId="left" tick={{ fontSize: 10 }} unit=" µg" />
                      <YAxis yAxisId="right" orientation="right" tick={{ fontSize: 10 }} unit=" km/h" />
                      <Tooltip />
                      <Legend wrapperStyle={{ fontSize: 10 }} />
                      <Line
                        yAxisId="right"
                        type="monotone"
                        dataKey="windSpeedKmh"
                        name="Wind Speed (km/h)"
                        stroke="#0284C7"
                        strokeDasharray="4 2"
                        strokeWidth={2}
                        dot={false}
                      />
                      {wards.map((w, idx) => (
                        <Line
                          key={w.wardId}
                          yAxisId="left"
                          type="monotone"
                          dataKey={w.wardId}
                          name={`${w.wardNumber} PM2.5`}
                          stroke={COMPARISON_PALETTE[idx % COMPARISON_PALETTE.length]}
                          strokeWidth={2}
                          dot={false}
                        />
                      ))}
                    </ComposedChart>
                  </ResponsiveContainer>
                </div>
              )}

              {/* I. Equivalent Period Historical Comparison */}
              {tab === 'HISTORICAL_DELTA' && (
                <div className="overflow-x-auto border border-slate-200 rounded-sm">
                  <table className="w-full text-xs">
                    <thead className="bg-slate-100 text-[10px] uppercase text-slate-600">
                      <tr>
                        <th className="p-2 text-left">Ward</th>
                        <th className="p-2 text-right">Cur vs Prev 1h Δ</th>
                        <th className="p-2 text-right">Cur vs Prev 24h Δ</th>
                        <th className="p-2 text-right">Cur vs Prev 7d Δ</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {data.periodDeltas.map((r) => {
                        const fmt = (d: { current: number | null; previous: number | null; delta: number | null; samplesCur: number; samplesPrev: number }) => {
                          if (d.delta === null) return <span className="text-slate-400">— ({d.samplesCur}/{d.samplesPrev} obs)</span>;
                          const cls = d.delta > 0 ? 'text-red-700 font-bold' : d.delta < 0 ? 'text-teal-700 font-bold' : 'text-slate-700';
                          return (
                            <span className={`font-mono ${cls}`}>
                              {d.delta >= 0 ? '+' : ''}{d.delta} µg/m³{' '}
                              <span className="text-[10px] font-normal text-slate-500">
                                ({d.previous}→{d.current} · n={d.samplesCur}/{d.samplesPrev})
                              </span>
                            </span>
                          );
                        };
                        return (
                          <tr key={r.wardId}>
                            <td className="p-2 font-medium">{r.wardNumber} · {r.wardName}</td>
                            <td className="p-2 text-right">{fmt(r.hour1)}</td>
                            <td className="p-2 text-right">{fmt(r.hour24)}</td>
                            <td className="p-2 text-right">{fmt(r.day7)}</td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          )}
        </>
      )}
    </div>
  );
}
