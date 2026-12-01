import React, { useState } from 'react';
import { Link } from 'react-router-dom';
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { AlertTriangle, CheckCircle2, Info, ShieldAlert, TrendingDown, TrendingUp } from 'lucide-react';
import type { AttentionWardItem, RankingRuleResult, ZoneComparisonRow } from './types';

interface WardRankingsAndZonesPanelProps {
  rankings: Record<string, RankingRuleResult>;
  zones: ZoneComparisonRow[];
  attentionWards: AttentionWardItem[];
  onSelectZoneFilter: (zoneLabel: string) => void;
  onAddToCompare: (wardId: string) => void;
}

export function WardRankingsAndZonesPanel({
  rankings,
  zones,
  attentionWards,
  onSelectZoneFilter,
  onAddToCompare,
}: WardRankingsAndZonesPanelProps) {
  const rankingKeys = Object.keys(rankings);
  const [activeRankKey, setActiveRankKey] = useState<string>(rankingKeys[0] ?? 'highestPm25');
  const [attentionFilter, setAttentionFilter] = useState<string>('ALL');

  const activeRanking = rankings[activeRankKey] ?? Object.values(rankings)[0];

  const filteredAttention = attentionWards.filter((a) =>
    attentionFilter === 'ALL' ? true : a.indicatorType === attentionFilter
  );

  const badgeTone = (sev: AttentionWardItem['severity'], type: AttentionWardItem['indicatorType']) => {
    if (type === 'IMPROVING_AIR_QUALITY') return 'bg-teal-50 text-teal-900 border-teal-300';
    if (sev === 'CRITICAL') return 'bg-red-100 text-red-900 border-red-300';
    if (sev === 'WARNING') return 'bg-orange-100 text-orange-900 border-orange-300';
    if (sev === 'ADVISORY') return 'bg-amber-50 text-amber-900 border-amber-300';
    return 'bg-slate-100 text-slate-700 border-slate-300';
  };

  return (
    <div className="space-y-4">
      {/* Row 1: Automated Ward Rankings + Wards Requiring Attention */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
        {/* Section 7: Dynamic Rule-based Ward Rankings (6 cols) */}
        <div className="lg:col-span-6 kulo-panel p-3.5 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-sm font-bold text-slate-900">Automated Ward Rankings</h2>
              <p className="text-[11px] text-slate-500">Metric-specific rules prevent insufficient/unmonitored wards from ranking falsely.</p>
            </div>
            <select
              value={activeRankKey}
              onChange={(e) => setActiveRankKey(e.target.value)}
              className="border border-slate-300 rounded-sm px-2 py-1 text-xs font-semibold bg-white text-kulo-navy"
            >
              {rankingKeys.map((k) => (
                <option key={k} value={k}>
                  {rankings[k].label}
                </option>
              ))}
            </select>
          </div>

          {activeRanking && (
            <>
              <div className="bg-slate-50 border border-slate-200 rounded-sm p-2 text-[11px] text-slate-700 flex items-start gap-1.5">
                <Info className="w-3.5 h-3.5 text-kulo-navy shrink-0 mt-0.5" />
                <div>
                  <strong>Rule:</strong> {activeRanking.ruleDescription}{' '}
                  {activeRanking.excludedWardsCount > 0 && (
                    <span className="text-slate-500">({activeRanking.excludedWardsCount} wards excluded by data-quality gate.)</span>
                  )}
                </div>
              </div>

              {activeRanking.entries.length === 0 ? (
                <div className="p-4 text-center text-xs text-slate-500 border border-dashed border-slate-300 rounded-sm">
                  No wards currently meet the completeness and threshold criteria for <strong>{activeRanking.label}</strong>.
                </div>
              ) : (
                <div className="divide-y divide-slate-100 max-h-[340px] overflow-y-auto">
                  {activeRanking.entries.map((entry) => (
                    <div key={`${activeRanking.key}-${entry.wardId}`} className="py-2 flex items-center justify-between gap-2 text-xs">
                      <div className="min-w-0 flex items-center gap-2">
                        <span className="w-6 h-6 rounded-sm bg-slate-100 border border-slate-200 font-mono text-[11px] font-bold flex items-center justify-center shrink-0">
                          {entry.rank}
                        </span>
                        <div className="min-w-0">
                          <div className="flex items-center gap-1.5">
                            <Link to={`/app/wards/${entry.wardId}`} className="font-semibold text-kulo-navy hover:underline truncate">
                              {entry.wardNumber} · {entry.wardName}
                            </Link>
                            <span className="text-[10px] text-slate-500 hidden sm:inline">({entry.zoneLabel})</span>
                          </div>
                          <div className="text-[10px] text-slate-500 truncate">{entry.detail}</div>
                        </div>
                      </div>
                      <div className="flex items-center gap-2 shrink-0">
                        <div className="text-right font-mono">
                          <div className="font-bold text-slate-900">
                            {entry.metricValue} {entry.unit}
                          </div>
                          <div className="text-[10px] text-slate-500">{entry.coverageState}</div>
                        </div>
                        <button
                          type="button"
                          onClick={() => onAddToCompare(entry.wardId)}
                          className="px-1.5 py-0.5 border border-slate-300 rounded-sm text-[10px] bg-white hover:bg-slate-100"
                          title="Add to Multi-Ward Comparison"
                        >
                          +Cmp
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </>
          )}
        </div>

        {/* Section 9: Wards Requiring Attention (6 cols) */}
        <div className="lg:col-span-6 kulo-panel p-3.5 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-sm font-bold text-slate-900 flex items-center gap-1.5">
                <ShieldAlert className="w-4 h-4 text-red-700" />
                <span>Wards Requiring Attention</span>
              </h2>
              <p className="text-[11px] text-slate-500">Ordered by verifiable severity, paired delta confidence, and outage evidence.</p>
            </div>
            <select
              value={attentionFilter}
              onChange={(e) => setAttentionFilter(e.target.value)}
              className="border border-slate-300 rounded-sm px-2 py-1 text-xs bg-white"
            >
              <option value="ALL">All Evidence Indicators ({attentionWards.length})</option>
              <option value="CRITICAL_POLLUTION">Critical Pollution</option>
              <option value="RAPID_INCREASE">Rapid Increase</option>
              <option value="PERSISTENT_HOTSPOT">Persistent Hotspots</option>
              <option value="DATA_OUTAGE">Data Outages / Stale</option>
              <option value="INADEQUATE_MONITORING">Inadequate Monitoring</option>
              <option value="IMPROVING_AIR_QUALITY">Improving Air Quality</option>
            </select>
          </div>

          <div className="divide-y divide-slate-100 max-h-[385px] overflow-y-auto">
            {filteredAttention.slice(0, 20).map((item, idx) => (
              <div key={`${item.wardId}-${item.indicatorType}-${idx}`} className="py-2 space-y-1 text-xs">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-1.5 min-w-0">
                    <span className={`px-1.5 py-0.5 rounded-sm border font-mono text-[9px] font-bold shrink-0 ${badgeTone(item.severity, item.indicatorType)}`}>
                      {item.indicatorType.replace(/_/g, ' ')}
                    </span>
                    <Link to={`/app/wards/${item.wardId}`} className="font-semibold text-kulo-navy hover:underline truncate">
                      {item.wardNumber} · {item.wardName}
                    </Link>
                  </div>
                  <div className="font-mono font-bold text-slate-900 shrink-0">
                    {item.metricValue !== null ? `${item.metricValue} ${item.unit ?? ''}` : '—'}
                  </div>
                </div>
                <div className="text-[11px] text-slate-700">{item.summary}</div>
                <div className="text-[10px] text-slate-500 flex flex-wrap items-center justify-between gap-2">
                  <span>Rule: {item.thresholdRule}</span>
                  <span className="font-mono">
                    {item.dataClassification} · conf:{item.confidence} · {item.observedAt ? item.observedAt.slice(5, 16).replace('T', ' ') : 'no obs'}
                  </span>
                </div>
              </div>
            ))}
            {filteredAttention.length === 0 && (
              <div className="p-4 text-center text-xs text-slate-500">No attention items match the selected filter.</div>
            )}
          </div>
        </div>
      </div>

      {/* Section 8: Municipal Zone Comparison */}
      <div className="kulo-panel p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-sm font-bold text-slate-900">Municipal Zone & Jurisdiction Comparison (12 MCD Zones + NDMC + Delhi Cantt)</h2>
            <p className="text-[11px] text-slate-500">
              Zone averages, medians, and maxima are computed strictly over valid monitored wards inside each zone; unmonitored wards remain excluded and disclosed.
            </p>
          </div>
        </div>

        {/* Zone Average vs Max PM2.5 Bar Chart */}
        <div className="h-56 border border-slate-200 rounded-sm p-2">
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={zones}>
              <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
              <XAxis dataKey="zoneLabel" tick={{ fontSize: 9 }} interval={0} angle={-18} textAnchor="end" height={54} />
              <YAxis tick={{ fontSize: 10 }} unit=" µg" />
              <Tooltip />
              <Bar dataKey="avgPm25" name="Zone Mean PM2.5 (µg/m³)" fill="#0F2942" />
              <Bar dataKey="maxPm25" name="Zone Max PM2.5 (µg/m³)" fill="#DC2626" />
            </BarChart>
          </ResponsiveContainer>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-xs border-collapse">
            <thead className="bg-slate-100 text-[10px] uppercase text-slate-600 border-b border-slate-200">
              <tr>
                <th className="py-2 px-2 text-left">Municipal Zone</th>
                <th className="py-2 px-2 text-left">Jurisdiction</th>
                <th className="py-2 px-2 text-right">Wards (Valid / Total)</th>
                <th className="py-2 px-2 text-right">Coverage</th>
                <th className="py-2 px-2 text-right">Sensors / 10km²</th>
                <th className="py-2 px-2 text-right">Mean PM2.5</th>
                <th className="py-2 px-2 text-right">Median PM2.5</th>
                <th className="py-2 px-2 text-right">Max PM2.5</th>
                <th className="py-2 px-2 text-right">Mean PM10</th>
                <th className="py-2 px-2 text-right">NAQI</th>
                <th className="py-2 px-2 text-right">Obs</th>
                <th className="py-2 px-2 text-right">Alerts</th>
                <th className="py-2 px-2 text-left">Period Trend</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {zones.map((z) => (
                <tr
                  key={`${z.jurisdiction}-${z.zoneLabel}`}
                  onClick={() => onSelectZoneFilter(z.zoneLabel)}
                  className="hover:bg-slate-50 cursor-pointer"
                  title={z.calculationNote}
                >
                  <td className="py-1.5 px-2 font-semibold text-kulo-navy hover:underline">{z.zoneLabel}</td>
                  <td className="py-1.5 px-2 font-mono text-[10px] text-slate-600">
                    {z.jurisdiction === 'DELHI_CANTONMENT' ? 'Delhi Cantt' : z.jurisdiction}
                  </td>
                  <td className="py-1.5 px-2 text-right font-mono">
                    {z.contributingWards}/{z.totalWards}
                  </td>
                  <td className="py-1.5 px-2 text-right font-mono">{z.wardCoveragePct}%</td>
                  <td className="py-1.5 px-2 text-right font-mono">{z.sensorDensityPer10SqKm} ({z.sensorCount})</td>
                  <td className="py-1.5 px-2 text-right font-mono font-bold">{z.avgPm25 ?? '—'}</td>
                  <td className="py-1.5 px-2 text-right font-mono">{z.medianPm25 ?? '—'}</td>
                  <td className="py-1.5 px-2 text-right font-mono text-red-700">{z.maxPm25 ?? '—'}</td>
                  <td className="py-1.5 px-2 text-right font-mono">{z.avgPm10 ?? '—'}</td>
                  <td className="py-1.5 px-2 text-right font-mono">{z.avgAqi ?? '—'}</td>
                  <td className="py-1.5 px-2 text-right font-mono">{z.totalObservations}</td>
                  <td className="py-1.5 px-2 text-right font-mono">{z.alertCount}</td>
                  <td className="py-1.5 px-2 whitespace-nowrap font-mono text-[10px]">
                    {z.trendDirection === 'DETERIORATING' ? (
                      <span className="inline-flex items-center gap-0.5 text-red-700 font-bold">
                        <TrendingUp className="w-3 h-3" /> +{z.delta24hPm25} µg
                      </span>
                    ) : z.trendDirection === 'IMPROVING' ? (
                      <span className="inline-flex items-center gap-0.5 text-teal-700 font-bold">
                        <TrendingDown className="w-3 h-3" /> {z.delta24hPm25} µg
                      </span>
                    ) : z.trendDirection === 'STABLE' ? (
                      <span className="inline-flex items-center gap-0.5 text-slate-600">
                        <CheckCircle2 className="w-3 h-3" /> Stable ({z.delta24hPm25 ?? 0})
                      </span>
                    ) : (
                      <span className="inline-flex items-center gap-0.5 text-slate-400">
                        <AlertTriangle className="w-3 h-3" /> No history
                      </span>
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
