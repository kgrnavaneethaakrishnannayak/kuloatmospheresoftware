import React, { useEffect, useMemo, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import { ExternalLink, Layers, Plus } from 'lucide-react';
import { POLLUTANT_SCALES, type HeatmapPollutant } from '@kulo/shared';
import { useAppStore } from '../store/useAppStore';
import { apiFetch } from '../lib/api';
import { ErrorState, LoadingState } from '../components/StatusBadges';
import {
  DEFAULT_DELHI_LAYERS,
  DelhiMapCanvas,
  type EarlyWarningMapMarker,
  type MapColorMetric,
  type MapSensorMarker,
  type WardMapIntelligenceState,
} from '../components/DelhiMapCanvas';
import { WardKpiHeader } from '../components/ward-intelligence/WardKpiHeader';
import { WardComparisonTable } from '../components/ward-intelligence/WardComparisonTable';
import { MultiWardComparisonWorkspace } from '../components/ward-intelligence/MultiWardComparisonWorkspace';
import { WardRankingsAndZonesPanel } from '../components/ward-intelligence/WardRankingsAndZonesPanel';
import type {
  MultiWardCompareResponse,
  WardIntelligenceOverviewResponse,
  WardIntelligenceRow,
  WardWindowKey,
} from '../components/ward-intelligence/types';

export function WardIntelligenceCenterPage() {
  const { activeCityId } = useAppStore();
  const queryClient = useQueryClient();

  const [windowKey, setWindowKey] = useState<WardWindowKey>('24H');
  const [customFrom, setCustomFrom] = useState<string>(new Date(Date.now() - 24 * 3600000).toISOString().slice(0, 16));
  const [customTo, setCustomTo] = useState<string>(new Date().toISOString().slice(0, 16));
  const [includeExternalCams, setIncludeExternalCams] = useState(false);

  const [mapMetric, setMapMetric] = useState<MapColorMetric>('PM2_5');
  const [is3D, setIs3D] = useState(false);
  const [showHotspots, setShowHotspots] = useState(true);
  const [showStations, setShowStations] = useState(true);
  const [showNdmc, setShowNdmc] = useState(true);
  const [showCantt, setShowCantt] = useState(true);
  const [showZones, setShowZones] = useState(true);

  const [search, setSearch] = useState('');
  const [jurisdictionFilter, setJurisdictionFilter] = useState('ALL');
  const [zoneFilter, setZoneFilter] = useState('ALL');
  const [statusFilter, setStatusFilter] = useState('ALL');

  const [inspectedWardId, setInspectedWardId] = useState<string | null>(null);
  const [selectedWardIds, setSelectedWardIds] = useState<string[]>([]);
  const [focusTarget, setFocusTarget] = useState<{ lat: number; lng: number; zoom?: number; seq: number } | null>(null);

  // SSE + polling refresh
  const [sseStatus, setSseStatus] = useState<'CONNECTED' | 'CONNECTING' | 'FAILED'>('CONNECTING');
  const [pollingSec, setPollingSec] = useState<number>(30);
  const [lastRefreshIso, setLastRefreshIso] = useState<string | null>(null);

  const queryParams = useMemo(() => {
    const p = new URLSearchParams({
      cityId: activeCityId,
      window: windowKey,
      includeExternalCams: String(includeExternalCams),
    });
    if (windowKey === 'CUSTOM') {
      p.set('from', new Date(customFrom).toISOString());
      p.set('to', new Date(customTo).toISOString());
    }
    return p.toString();
  }, [activeCityId, windowKey, customFrom, customTo, includeExternalCams]);

  const overviewQuery = useQuery({
    queryKey: ['ward-intelligence-overview', queryParams],
    queryFn: () => apiFetch<WardIntelligenceOverviewResponse>(`/ward-intelligence/overview?${queryParams}`),
    refetchInterval: pollingSec > 0 ? pollingSec * 1000 : false,
  });

  const sensorsQuery = useQuery({
    queryKey: ['ward-intel-sensors', activeCityId],
    queryFn: () => apiFetch<{ sensors: MapSensorMarker[] }>(`/sensors?cityId=${activeCityId}&environmentType=OUTDOOR`),
  });

  // Subscribe to SSE heartbeat stream for live status
  useEffect(() => {
    const base = import.meta.env.VITE_API_BASE_URL || '/api';
    const src = new EventSource(`${base}/ward-intelligence/stream?cityId=${encodeURIComponent(activeCityId)}`);
    src.onopen = () => setSseStatus('CONNECTED');
    src.onmessage = (ev) => {
      try {
        const msg = JSON.parse(ev.data) as { serverTime?: string };
        setSseStatus('CONNECTED');
        if (msg.serverTime) setLastRefreshIso(msg.serverTime);
      } catch {
        // ignore parse error
      }
    };
    src.onerror = () => {
      setSseStatus('FAILED');
    };
    return () => {
      src.close();
    };
  }, [activeCityId]);

  const allWards = overviewQuery.data?.wards ?? [];

  // Default initialize multi-ward comparison with top 3 valid monitored wards once loaded
  useEffect(() => {
    if (selectedWardIds.length === 0 && allWards.length > 0) {
      const defaults = allWards
        .filter((w) => (w.coverageState === 'VALID' || w.coverageState === 'CRITICAL') && w.totalOutdoorSensors > 0)
        .sort((a, b) => (b.pm25 ?? 0) - (a.pm25 ?? 0))
        .slice(0, 3)
        .map((w) => w.wardId);
      if (defaults.length > 0) setSelectedWardIds(defaults);
    }
  }, [allWards, selectedWardIds.length]);

  const compareQuery = useQuery({
    queryKey: ['ward-intelligence-compare', activeCityId, selectedWardIds.join(','), windowKey, customFrom, customTo],
    queryFn: () => {
      const p = new URLSearchParams({
        cityId: activeCityId,
        wardIds: selectedWardIds.join(','),
        window: windowKey,
      });
      if (windowKey === 'CUSTOM') {
        p.set('from', new Date(customFrom).toISOString());
        p.set('to', new Date(customTo).toISOString());
      }
      return apiFetch<MultiWardCompareResponse>(`/ward-intelligence/compare?${p.toString()}`);
    },
    enabled: selectedWardIds.length > 0,
  });

  const zonesList = useMemo(() => {
    const s = new Set<string>();
    allWards.forEach((w) => s.add(w.zoneLabel));
    return Array.from(s).sort();
  }, [allWards]);

  // Client-side filtered list synced to table + export query string
  const filteredWards = useMemo(() => {
    const q = search.trim().toLowerCase();
    return allWards.filter((w) => {
      if (jurisdictionFilter !== 'ALL' && w.jurisdiction !== jurisdictionFilter) return false;
      if (zoneFilter !== 'ALL' && w.zoneLabel !== zoneFilter) return false;
      if (statusFilter !== 'ALL' && w.coverageState !== statusFilter) return false;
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
  }, [allWards, search, jurisdictionFilter, zoneFilter, statusFilter]);

  const exportQueryString = useMemo(() => {
    const p = new URLSearchParams({
      cityId: activeCityId,
      window: windowKey,
      includeExternalCams: String(includeExternalCams),
      jurisdiction: jurisdictionFilter,
      zone: zoneFilter,
      status: statusFilter,
      search,
    });
    if (windowKey === 'CUSTOM') {
      p.set('from', new Date(customFrom).toISOString());
      p.set('to', new Date(customTo).toISOString());
    }
    return p.toString();
  }, [activeCityId, windowKey, includeExternalCams, jurisdictionFilter, zoneFilter, statusFilter, search, customFrom, customTo]);

  // Build O(1) WardMapIntelligenceState map for all 267 Delhi boundaries
  const wardIntelMap = useMemo(() => {
    const rec: Record<string, WardMapIntelligenceState> = {};
    for (const w of allWards) {
      let metricVal: number | null = w.pm25;
      let unit = 'µg/m³';
      let color = w.colorByMetric.PM2_5;

      if (mapMetric === 'PM10') {
        metricVal = w.pm10;
        color = w.colorByMetric.PM10;
      } else if (mapMetric === 'NO2') {
        metricVal = w.no2;
        color = w.colorByMetric.NO2;
      } else if (mapMetric === 'SO2') {
        metricVal = w.so2;
        color = w.colorByMetric.SO2;
      } else if (mapMetric === 'CO') {
        metricVal = w.co;
        unit = 'mg/m³';
        color = w.colorByMetric.CO;
      } else if (mapMetric === 'O3') {
        metricVal = w.o3;
        color = w.colorByMetric.O3;
      } else if (mapMetric === 'AQI') {
        metricVal = w.aqi;
        unit = 'NAQI';
        color = w.colorByMetric.AQI;
      } else if (mapMetric === 'COVERAGE') {
        metricVal = w.completenessPct;
        unit = '%';
        color =
          w.coverageState === 'NO_DATA'
            ? '#E2E8F0'
            : w.coverageState === 'STALE'
            ? '#94A3B8'
            : w.coverageState === 'INSUFFICIENT'
            ? '#F59E0B'
            : '#0D9488';
      } else if (mapMetric === 'ALERTS') {
        metricVal = w.alertCount;
        unit = 'alerts';
        color =
          w.criticalAlertCount > 0
            ? '#DC2626'
            : w.alertCount > 0
            ? '#F97316'
            : w.coverageState === 'NO_DATA'
            ? '#E2E8F0'
            : '#99F6E4';
      }

      rec[w.wardId] = {
        value: metricVal,
        unit,
        color,
        coverageState: w.coverageState,
        alertCount: w.alertCount,
        sensorCount: w.totalOutdoorSensors,
        onlineSensors: w.onlineSensors,
        pm25: w.pm25,
        pm10: w.pm10,
        aqi: w.aqi,
        completenessPct: w.completenessPct,
        dataClassification: w.dataClassification,
      };
    }
    return rec;
  }, [allWards, mapMetric]);

  const hotspotMarkers = useMemo<EarlyWarningMapMarker[]>(() => {
    if (!showHotspots) return [];
    return allWards
      .filter((w) => w.coverageState === 'CRITICAL')
      .map((w) => ({
        id: `hotspot-${w.wardId}`,
        category: 'CRITICAL_CONCENTRATION',
        severity: 'CRITICAL',
        lifecycleStatus: 'ACTIVE',
        locationLabel: `${w.wardNumber} — ${w.wardName}`,
        wardName: w.wardName,
        lat: w.centroidLat,
        lng: w.centroidLng,
        pollutant: 'PM2_5',
        measuredValue: w.pm25,
        unit: 'µg/m³',
        thresholdRule: w.evidenceSummary,
        observedAt: w.lastObservedAt ?? new Date().toISOString(),
        sourceName: w.measurementSource,
        dataClassification: w.dataClassification,
        confidence: w.completenessPct >= 80 ? 'HIGH' : 'MEDIUM',
        recommendedAction: 'Inspect ward detail and active sensor warnings',
      }));
  }, [allWards, showHotspots]);

  const inspectedWard = useMemo(
    () => allWards.find((w) => w.wardId === inspectedWardId) ?? allWards.find((w) => w.wardId === selectedWardIds[0]) ?? null,
    [allWards, inspectedWardId, selectedWardIds]
  );

  const toggleCompareWard = (wardId: string) => {
    setSelectedWardIds((prev) => {
      if (prev.includes(wardId)) return prev.filter((id) => id !== wardId);
      if (prev.length >= 10) return prev;
      return [...prev, wardId];
    });
  };

  const focusWardOnMap = (w: WardIntelligenceRow) => {
    setInspectedWardId(w.wardId);
    setFocusTarget({ lat: w.centroidLat, lng: w.centroidLng, zoom: 13.0, seq: Date.now() });
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  if (overviewQuery.isLoading) return <LoadingState label="Computing Delhi 250 MCD ward intelligence & rankings…" />;
  if (overviewQuery.isError || !overviewQuery.data) {
    return <ErrorState message={(overviewQuery.error as Error)?.message ?? 'Unable to load ward intelligence'} />;
  }

  const data = overviewQuery.data;
  const activeScale = mapMetric in POLLUTANT_SCALES ? POLLUTANT_SCALES[mapMetric as HeatmapPollutant] : null;

  return (
    <div className="space-y-4">
      {/* Section 3 & 10: Dynamic City KPIs + Live Feed Metadata */}
      <WardKpiHeader
        kpis={data.kpis}
        sseStatus={sseStatus}
        lastRefreshIso={lastRefreshIso}
        pollingSec={pollingSec}
        onChangePollingSec={setPollingSec}
        onManualRefresh={() => {
          void queryClient.invalidateQueries({ queryKey: ['ward-intelligence-overview'] });
          void queryClient.invalidateQueries({ queryKey: ['ward-intelligence-compare'] });
          setLastRefreshIso(new Date().toISOString());
        }}
        isRefreshing={overviewQuery.isFetching}
      />

      {/* Section 4: Interactive All-Ward GIS Map + Selected Ward Inspector */}
      <div className="kulo-panel p-3 space-y-2.5">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 pb-2.5">
          <div className="flex flex-wrap items-center gap-1.5 text-xs">
            <span className="font-semibold text-slate-700 mr-1">Choropleth Metric:</span>
            {(
              [
                { k: 'PM2_5', label: 'PM2.5' },
                { k: 'PM10', label: 'PM10' },
                { k: 'NO2', label: 'NO2' },
                { k: 'SO2', label: 'SO2' },
                { k: 'CO', label: 'CO' },
                { k: 'O3', label: 'O3' },
                { k: 'AQI', label: 'Indian NAQI' },
                { k: 'COVERAGE', label: 'Monitoring Coverage' },
                { k: 'ALERTS', label: 'Active Alerts' },
              ] as Array<{ k: MapColorMetric; label: string }>
            ).map((m) => (
              <button
                key={m.k}
                type="button"
                onClick={() => setMapMetric(m.k)}
                className={`px-2 py-1 rounded-sm border font-mono text-[11px] font-semibold ${
                  mapMetric === m.k ? 'bg-kulo-navy text-white border-kulo-navy' : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-50'
                }`}
              >
                {m.label}
              </button>
            ))}
          </div>

          <div className="flex flex-wrap items-center gap-2 text-[11px]">
            <label className="inline-flex items-center gap-1 text-slate-700 cursor-pointer">
              <input
                type="checkbox"
                checked={includeExternalCams}
                onChange={(e) => setIncludeExternalCams(e.target.checked)}
                className="accent-teal-700"
              />
              <span>Overlay CAMS Modelled Anchors</span>
            </label>
            <label className="inline-flex items-center gap-1 text-slate-700 cursor-pointer">
              <input type="checkbox" checked={showStations} onChange={(e) => setShowStations(e.target.checked)} className="accent-teal-700" />
              <span>Stations</span>
            </label>
            <label className="inline-flex items-center gap-1 text-slate-700 cursor-pointer">
              <input type="checkbox" checked={showHotspots} onChange={(e) => setShowHotspots(e.target.checked)} className="accent-red-700" />
              <span>Hotspots</span>
            </label>
            <label className="inline-flex items-center gap-1 text-slate-700 cursor-pointer">
              <input type="checkbox" checked={showNdmc} onChange={(e) => setShowNdmc(e.target.checked)} className="accent-sky-700" />
              <span>NDMC (9)</span>
            </label>
            <label className="inline-flex items-center gap-1 text-slate-700 cursor-pointer">
              <input type="checkbox" checked={showCantt} onChange={(e) => setShowCantt(e.target.checked)} className="accent-slate-700" />
              <span>Delhi Cantt (8)</span>
            </label>
            <label className="inline-flex items-center gap-1 text-slate-700 cursor-pointer">
              <input type="checkbox" checked={showZones} onChange={(e) => setShowZones(e.target.checked)} className="accent-slate-700" />
              <span>Zones</span>
            </label>
          </div>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-3">
          <div className="lg:col-span-9 space-y-2">
            <DelhiMapCanvas
              mode="operations"
              heightClass="h-[460px]"
              selectedWardId={inspectedWardId}
              selectedWardIds={selectedWardIds}
              zoneFilter={zoneFilter}
              focusTarget={focusTarget}
              metric={mapMetric}
              is3D={is3D}
              onToggle3D={setIs3D}
              wardIntelMap={wardIntelMap}
              sensors={sensorsQuery.data?.sensors ?? []}
              earlyWarningAlerts={hotspotMarkers}
              layers={{
                ...DEFAULT_DELHI_LAYERS,
                mcdWards: jurisdictionFilter === 'ALL' || jurisdictionFilter === 'MCD',
                ndmc: showNdmc && (jurisdictionFilter === 'ALL' || jurisdictionFilter === 'NDMC'),
                cantonment: showCantt && (jurisdictionFilter === 'ALL' || jurisdictionFilter === 'DELHI_CANTONMENT'),
                mcdZones: showZones,
                outdoorSensors: showStations,
                indoorBuildings: false,
                externalLiveAq: false,
                alerts: showHotspots,
              }}
              onSelectWard={(wardId) => {
                setInspectedWardId(wardId);
              }}
            />

            {/* Numerical Legend & Distinct Missing-Data States */}
            <div className="flex flex-wrap items-center justify-between gap-2 text-[10px] text-slate-600 bg-slate-50 border border-slate-200 rounded-sm px-2.5 py-1.5">
              <div className="flex flex-wrap items-center gap-2">
                {activeScale ? (
                  <>
                    <span className="font-semibold text-slate-800">{activeScale.label} ({activeScale.unit}):</span>
                    {activeScale.bands.map((b) => (
                      <span key={b.label} className="inline-flex items-center gap-1 font-mono">
                        <span className="w-2.5 h-2.5 rounded-sm inline-block" style={{ background: b.color }} />
                        {b.label} ({b.min}{b.max !== null ? `–${b.max}` : '+'})
                      </span>
                    ))}
                  </>
                ) : (
                  <span className="font-semibold text-slate-800">
                    {mapMetric === 'COVERAGE' ? 'Coverage: Teal = Valid >=50%, Amber = Insufficient, Slate = Stale/Unmonitored' : 'Alerts: Red = Critical, Orange = Warning/Advisory'}
                  </span>
                )}
              </div>
              <div className="flex flex-wrap items-center gap-2 font-mono">
                <span className="inline-flex items-center gap-1"><span className="w-2.5 h-2.5 bg-amber-200 border border-amber-600 inline-block" />Insufficient</span>
                <span className="inline-flex items-center gap-1"><span className="w-2.5 h-2.5 bg-slate-300 border border-slate-500 inline-block" />Stale</span>
                <span className="inline-flex items-center gap-1"><span className="w-2.5 h-2.5 bg-slate-200 border border-slate-400 inline-block" />No Data (Never clean green)</span>
              </div>
            </div>
          </div>

          {/* Right Inspector Card for Selected / Clicked Ward */}
          <div className="lg:col-span-3 border border-slate-200 rounded-sm bg-slate-50 p-3 flex flex-col justify-between space-y-3 text-xs">
            {inspectedWard ? (
              <>
                <div className="space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="font-mono text-[11px] font-bold text-kulo-navy">{inspectedWard.wardNumber}</span>
                    <span className="font-mono text-[10px] px-1.5 py-0.5 bg-white border border-slate-300 rounded-sm">
                      {inspectedWard.jurisdiction === 'DELHI_CANTONMENT' ? 'Delhi Cantt' : inspectedWard.jurisdiction}
                    </span>
                  </div>
                  <div>
                    <h3 className="text-sm font-bold text-slate-900">{inspectedWard.wardName}</h3>
                    <div className="text-[11px] text-slate-600">{inspectedWard.zoneLabel}</div>
                  </div>
                  <div className="p-2 bg-white border border-slate-200 rounded-sm grid grid-cols-2 gap-2 font-mono text-[11px]">
                    <div><span className="text-slate-500 block text-[9px]">PM2.5</span><strong>{inspectedWard.pm25 ?? '—'}</strong> µg/m³</div>
                    <div><span className="text-slate-500 block text-[9px]">PM10</span><strong>{inspectedWard.pm10 ?? '—'}</strong> µg/m³</div>
                    <div><span className="text-slate-500 block text-[9px]">NO2</span><strong>{inspectedWard.no2 ?? '—'}</strong> µg/m³</div>
                    <div><span className="text-slate-500 block text-[9px]">NAQI</span><strong>{inspectedWard.aqi ?? '—'}</strong></div>
                  </div>
                  <div className="text-[11px] text-slate-700 space-y-1">
                    <div>State: <strong className="font-mono">{inspectedWard.coverageState}</strong> ({inspectedWard.dataClassification})</div>
                    <div>Sensors: <strong>{inspectedWard.onlineSensors}/{inspectedWard.totalOutdoorSensors}</strong> · Cov: <strong>{inspectedWard.completenessPct}%</strong></div>
                    <div>Source: {inspectedWard.measurementSource}</div>
                    <div className="text-[10px] text-slate-500">{inspectedWard.evidenceSummary}</div>
                  </div>
                </div>

                <div className="space-y-1.5 pt-2 border-t border-slate-200">
                  <button
                    type="button"
                    onClick={() => toggleCompareWard(inspectedWard.wardId)}
                    className="w-full py-1.5 px-2 rounded-sm bg-teal-700 text-white font-semibold hover:bg-teal-800 inline-flex items-center justify-center gap-1"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>{selectedWardIds.includes(inspectedWard.wardId) ? 'Remove from Comparison' : 'Add to Multi-Ward Comparison'}</span>
                  </button>
                  <Link
                    to={`/app/wards/${inspectedWard.wardId}`}
                    className="w-full py-1.5 px-2 rounded-sm border border-slate-300 bg-white hover:bg-slate-100 text-kulo-navy font-semibold inline-flex items-center justify-center gap-1"
                  >
                    <ExternalLink className="w-3.5 h-3.5" />
                    <span>Open Full Ward Profile</span>
                  </Link>
                </div>
              </>
            ) : (
              <div className="text-slate-500 text-center my-auto flex flex-col items-center gap-1.5">
                <Layers className="w-5 h-5 text-slate-400" />
                <span>Click any Delhi ward polygon on the map to inspect its telemetry, data quality, and comparison controls.</span>
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Section 5: All-Ward Sortable Comparison Table */}
      <WardComparisonTable
        wards={filteredWards}
        selectedWardIds={selectedWardIds}
        onToggleCompareWard={toggleCompareWard}
        onClearCompareWards={() => setSelectedWardIds([])}
        onFocusWard={focusWardOnMap}
        search={search}
        onSearchChange={setSearch}
        jurisdictionFilter={jurisdictionFilter}
        onJurisdictionChange={setJurisdictionFilter}
        zoneFilter={zoneFilter}
        onZoneChange={setZoneFilter}
        statusFilter={statusFilter}
        onStatusChange={setStatusFilter}
        zonesList={zonesList}
        exportQueryString={exportQueryString}
      />

      {/* Section 6 & 11: Multi-Ward Analytical Comparison Workspace */}
      <MultiWardComparisonWorkspace
        data={compareQuery.data}
        isLoading={compareQuery.isLoading}
        selectedWardIds={selectedWardIds}
        windowKey={windowKey}
        customFrom={customFrom}
        customTo={customTo}
        onChangeWindow={setWindowKey}
        onChangeCustomRange={(f, t) => {
          setCustomFrom(f);
          setCustomTo(t);
        }}
        onRemoveWard={(wId) => setSelectedWardIds((prev) => prev.filter((id) => id !== wId))}
      />

      {/* Section 7, 8, 9: Automated Rankings, Municipal Zone Comparison, Wards Requiring Attention */}
      <WardRankingsAndZonesPanel
        rankings={data.rankings}
        zones={data.zones}
        attentionWards={data.attentionWards}
        onSelectZoneFilter={(z) => setZoneFilter((prev) => (prev === z ? 'ALL' : z))}
        onAddToCompare={(wId) => {
          if (!selectedWardIds.includes(wId) && selectedWardIds.length < 10) {
            setSelectedWardIds((prev) => [...prev, wId]);
          }
        }}
      />
    </div>
  );
}
