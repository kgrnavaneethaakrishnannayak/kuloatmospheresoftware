import React, { useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import { ArrowRight, Box, Layers, MapPin, Sliders, Wind } from 'lucide-react';
import { useAppStore } from '../store/useAppStore';
import { apiFetch } from '../lib/api';
import { CommandPageHeader, OperationalKpiCell } from '../components/CommandUI';
import { ErrorState, LoadingState } from '../components/StatusBadges';
import {
  Atmospheric3DEngine,
  type Engine3DBasemap,
  type Inspected3DFeature,
  type WardExtrusionDatum,
} from '../components/Atmospheric3DEngine';

type WardMetric = 'PM2_5' | 'PM10' | 'NO2' | 'AQI' | 'ALERTS' | 'COVERAGE';

function metricColor(metric: WardMetric, value: number | null): string {
  if (value === null || value === undefined) return '#475569';
  if (metric === 'COVERAGE') {
    if (value >= 90) return '#0D9488';
    if (value >= 70) return '#D97706';
    return '#DC2626';
  }
  if (metric === 'ALERTS') {
    if (value >= 2) return '#DC2626';
    if (value >= 1) return '#D97706';
    return '#0D9488';
  }
  if (metric === 'AQI') {
    if (value <= 100) return '#0D9488';
    if (value <= 200) return '#CA8A04';
    if (value <= 300) return '#EA580C';
    return '#DC2626';
  }
  if (metric === 'PM10') {
    if (value <= 100) return '#0D9488';
    if (value <= 200) return '#CA8A04';
    if (value <= 300) return '#EA580C';
    return '#DC2626';
  }
  if (metric === 'NO2') {
    if (value <= 40) return '#0D9488';
    if (value <= 80) return '#CA8A04';
    return '#DC2626';
  }
  // PM2_5
  if (value <= 60) return '#0D9488';
  if (value <= 90) return '#CA8A04';
  if (value <= 120) return '#EA580C';
  return '#DC2626';
}

export function Ward3DMapPage() {
  const { activeCityId } = useAppStore();
  const [wardMetric, setWardMetric] = useState<WardMetric>('PM2_5');
  const [zoneFilter, setZoneFilter] = useState<string>('ALL');
  const [basemap, setBasemap] = useState<Engine3DBasemap>('dark');
  const [verticalScale, setVerticalScale] = useState<number>(1.45);
  const [showBuildings3D, setShowBuildings3D] = useState<boolean>(true);
  const [showStations, setShowStations] = useState<boolean>(false);
  const [showWindParticles, setShowWindParticles] = useState<boolean>(true);
  const [selectedWardId, setSelectedWardId] = useState<string | null>(null);
  const [inspected, setInspected] = useState<Inspected3DFeature | null>(null);

  const wiQuery = useQuery({
    queryKey: ['ward-3d-overview', activeCityId],
    queryFn: () => apiFetch<any>(`/ward-intelligence/overview?cityId=${activeCityId}`),
    refetchInterval: 60_000,
  });

  const windQuery = useQuery({
    queryKey: ['ward-3d-wind', activeCityId],
    queryFn: () => apiFetch<any>(`/atmospheric/wind?cityId=${activeCityId}`),
  });

  const buildingsQuery = useQuery({
    queryKey: ['ward-3d-buildings', activeCityId],
    queryFn: () => apiFetch<{ buildings: any[] }>(`/buildings?cityId=${activeCityId}`),
  });

  const selectedWardDetailQuery = useQuery({
    queryKey: ['ward-3d-detail', selectedWardId],
    queryFn: () => apiFetch<any>(`/wards/${selectedWardId}?hours=24`),
    enabled: Boolean(selectedWardId),
  });

  const wards: any[] = wiQuery.data?.wards ?? [];

  const zones = useMemo(() => {
    const set = new Set<string>();
    wards.forEach((w) => {
      if (w.zoneLabel) set.add(String(w.zoneLabel));
    });
    return Array.from(set).sort();
  }, [wards]);

  const filteredWards = useMemo(
    () => (zoneFilter === 'ALL' ? wards : wards.filter((w) => w.zoneLabel === zoneFilter)),
    [wards, zoneFilter]
  );

  const wardDataMap = useMemo(() => {
    const map: Record<string, WardExtrusionDatum> = {};
    for (const w of filteredWards) {
      const val =
        wardMetric === 'PM2_5'
          ? w.pm25
          : wardMetric === 'PM10'
          ? w.pm10
          : wardMetric === 'NO2'
          ? w.no2
          : wardMetric === 'AQI'
          ? w.aqi
          : wardMetric === 'ALERTS'
          ? w.activeAlertsCount ?? 0
          : w.completenessPct ?? 0;

      map[w.wardId] = {
        wardId: w.wardId,
        wardNumber: w.wardNumber,
        wardName: w.wardName,
        zoneLabel: w.zoneLabel,
        jurisdiction: w.jurisdiction,
        value: val,
        pm25: w.pm25,
        pm10: w.pm10,
        no2: w.no2,
        aqi: w.aqi,
        alertCount: w.activeAlertsCount ?? 0,
        completenessPct: w.completenessPct ?? 0,
        sensorCount: w.sensorCount ?? 0,
        coverageState: w.coverageState ?? 'VALID',
        classification: w.dataClassification ?? 'DEMONSTRATION',
        color: metricColor(wardMetric, val),
      };
    }
    return map;
  }, [filteredWards, wardMetric]);

  const rankedWards = useMemo(() => {
    return [...filteredWards]
      .sort((a, b) => {
        const va = wardDataMap[a.wardId]?.value ?? -1;
        const vb = wardDataMap[b.wardId]?.value ?? -1;
        return vb - va;
      })
      .slice(0, 20);
  }, [filteredWards, wardDataMap]);

  if (wiQuery.isLoading) return <LoadingState label="Extruding 267 Delhi municipal wards in 3D..." />;
  if (wiQuery.isError) return <ErrorState message={(wiQuery.error as Error).message} />;

  const kpis = wiQuery.data?.kpis;
  const windVectors = windQuery.data?.current?.vectors ?? [];
  const buildings = (buildingsQuery.data?.buildings ?? []).map((b: any) => ({
    id: b.id,
    name: b.name,
    facilityType: b.facilityType,
    lat: b.lat,
    lng: b.lng,
    floorsCount: b.floorsCount ?? 3,
    activeAlerts: b.activeAlerts ?? 0,
  }));

  const metricUnit =
    wardMetric === 'COVERAGE' ? '%' : wardMetric === 'ALERTS' ? 'alerts' : wardMetric === 'AQI' ? 'NAQI' : 'µg/m³';

  return (
    <div className="space-y-4">
      <CommandPageHeader
        title="3D Municipal Ward Map — Delhi (267 Spatial Units)"
        subtitle="Real-time 3D extruded ward polygons (250 MCD + 9 NDMC + 8 Delhi Cantonment) colored & elevated by live atmospheric telemetry"
        status="DEMO"
        rightSlot={
          <div className="flex flex-wrap items-center gap-2 text-xs">
            <select
              aria-label="3D Ward Extrusion Metric"
              value={wardMetric}
              onChange={(e) => setWardMetric(e.target.value as WardMetric)}
              className="border border-[#D8E0E8] bg-white rounded-sm px-2.5 py-1 font-semibold text-[#0B2239]"
            >
              <option value="PM2_5">Extrude by PM2.5 (µg/m³)</option>
              <option value="PM10">Extrude by PM10 (µg/m³)</option>
              <option value="NO2">Extrude by NO2 (µg/m³)</option>
              <option value="AQI">Extrude by Indian NAQI</option>
              <option value="ALERTS">Extrude by Active Alerts</option>
              <option value="COVERAGE">Extrude by Sensor Coverage (%)</option>
            </select>

            <select
              aria-label="Filter by Municipal Zone"
              value={zoneFilter}
              onChange={(e) => setZoneFilter(e.target.value)}
              className="border border-[#D8E0E8] bg-white rounded-sm px-2.5 py-1 text-[#0B2239]"
            >
              <option value="ALL">All Zones ({wards.length})</option>
              {zones.map((z) => (
                <option key={z} value={z}>
                  {z}
                </option>
              ))}
            </select>
          </div>
        }
      />

      {/* Compact KPI Bar */}
      <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-6 gap-2">
        <OperationalKpiCell label="Total Spatial Units" value={kpis?.totalSpatialUnits ?? 267} unit="wards" freshness="MCD 250 + NDMC 9 + Cantt 8" />
        <OperationalKpiCell label="Monitored Wards" value={kpis?.validAllJurisdictionsWards ?? 0} unit={`/ ${kpis?.totalSpatialUnits ?? 267}`} freshness={`${kpis?.dataCoveragePct ?? 0}% coverage`} tone="teal" />
        <OperationalKpiCell label="City Mean PM2.5" value={kpis?.cityWidePm25 ?? '—'} unit="µg/m³" freshness="24h/current" tone={(kpis?.cityWidePm25 ?? 0) > 90 ? 'red' : 'amber'} />
        <OperationalKpiCell label="City Mean PM10" value={kpis?.cityWidePm10 ?? '—'} unit="µg/m³" freshness="24h/current" />
        <OperationalKpiCell label="City NAQI" value={kpis?.cityWideAqi ?? '—'} unit={kpis?.cityWideAqiCategory ?? ''} freshness="CPCB NAQI" tone={(kpis?.cityWideAqi ?? 0) > 200 ? 'red' : 'amber'} />
        <OperationalKpiCell label="Active Ward Alerts" value={kpis?.wardsWithActiveAlerts ?? 0} unit="wards" freshness="Threshold rules" tone={(kpis?.wardsWithActiveAlerts ?? 0) > 0 ? 'red' : 'default'} />
      </div>

      {/* Control Strip */}
      <div className="kulo-panel px-3.5 py-2 flex flex-wrap items-center justify-between gap-3 text-xs">
        <div className="flex flex-wrap items-center gap-3">
          <label className="flex items-center gap-1.5 font-medium text-slate-700">
            <Sliders className="w-3.5 h-3.5 text-teal-700" />
            <span>3D Elevation Scale: {verticalScale.toFixed(2)}x</span>
            <input
              type="range"
              min={0.5}
              max={3.0}
              step={0.1}
              value={verticalScale}
              onChange={(e) => setVerticalScale(Number(e.target.value))}
              className="w-24 accent-teal-700"
            />
          </label>

          <select
            aria-label="Basemap style"
            value={basemap}
            onChange={(e) => setBasemap(e.target.value as Engine3DBasemap)}
            className="border border-[#D8E0E8] rounded-sm px-2 py-1 bg-white text-xs"
          >
            <option value="dark">Dark Command</option>
            <option value="streets">Streets GIS</option>
            <option value="satellite">Satellite</option>
            <option value="light">Light Clean</option>
          </select>
        </div>

        <div className="flex flex-wrap items-center gap-3 text-[11px]">
          <label className="flex items-center gap-1.5 cursor-pointer">
            <input type="checkbox" checked={showBuildings3D} onChange={(e) => setShowBuildings3D(e.target.checked)} className="accent-teal-700" />
            <Box className="w-3.5 h-3.5 text-slate-500" />
            <span>3D Buildings</span>
          </label>
          <label className="flex items-center gap-1.5 cursor-pointer">
            <input type="checkbox" checked={showWindParticles} onChange={(e) => setShowWindParticles(e.target.checked)} className="accent-teal-700" />
            <Wind className="w-3.5 h-3.5 text-slate-500" />
            <span>Wind Flow</span>
          </label>
          <label className="flex items-center gap-1.5 cursor-pointer">
            <input type="checkbox" checked={showStations} onChange={(e) => setShowStations(e.target.checked)} className="accent-teal-700" />
            <Layers className="w-3.5 h-3.5 text-slate-500" />
            <span>Stations</span>
          </label>
        </div>
      </div>

      {/* Main 3D Ward Map + Inspector/Leaderboard */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-4">
        <div className="xl:col-span-8 kulo-panel overflow-hidden">
          <Atmospheric3DEngine
            mode="3D_WARDS"
            basemap={basemap}
            pollutant={wardMetric === 'ALERTS' || wardMetric === 'COVERAGE' ? 'PM2_5' : wardMetric}
            unit={metricUnit}
            heightClass="h-[580px]"
            verticalScale={verticalScale}
            minHeightM={250}
            maxHeightM={7500}
            columnRadiusM={550}
            columnOpacity={0.9}
            volumeOpacity={0.65}
            altitudeMeters={100}
            activeVolumeStrata={[0, 1, 2, 3]}
            wardMetric={wardMetric}
            showWardBoundaries={true}
            showBuildings3D={showBuildings3D}
            showStations={showStations}
            showPlaces={true}
            showWindParticles={showWindParticles}
            showWindVectors={false}
            windDensity={280}
            windSpeedMult={1.1}
            columns={[]}
            wardDataMap={wardDataMap}
            plumes={[]}
            windVectors={windVectors}
            boundaryLayerHeightM={windQuery.data?.current?.avgBoundaryLayerHeightM ?? null}
            buildings={buildings}
            stations={[]}
            selectedWardId={selectedWardId}
            onInspect={(feature) => {
              setInspected(feature);
              if (feature.wardId) setSelectedWardId(feature.wardId);
            }}
          />
        </div>

        <div className="xl:col-span-4 space-y-4">
          {/* Selected Ward Inspector */}
          <div className="kulo-panel overflow-hidden">
            <div className="kulo-panel-header">
              <span className="text-xs font-bold text-[#0B2239] uppercase flex items-center gap-1.5">
                <MapPin className="w-3.5 h-3.5 text-teal-700" />
                <span>3D Ward Inspector</span>
              </span>
              {selectedWardId && (
                <Link
                  to={`/app/wards/${selectedWardId}`}
                  className="text-[11px] font-semibold text-teal-700 hover:underline flex items-center gap-0.5"
                >
                  <span>Full Ward</span>
                  <ArrowRight className="w-3 h-3" />
                </Link>
              )}
            </div>
            {inspected ? (
              <div className="p-3.5 space-y-2.5 text-xs">
                <div>
                  <div className="text-sm font-bold text-[#0B2239]">{inspected.title}</div>
                  <div className="text-[11px] text-slate-500">{inspected.subtitle}</div>
                </div>
                <div className="text-lg font-bold font-mono text-teal-800">{inspected.valueText}</div>
                <div className="grid grid-cols-2 gap-1.5 text-[11px]">
                  {inspected.details.map((d) => (
                    <div key={d.label} className="bg-slate-50 border border-slate-200 rounded-sm px-2 py-1">
                      <span className="text-[10px] text-slate-500 block">{d.label}</span>
                      <strong className="font-mono text-slate-900">{d.value}</strong>
                    </div>
                  ))}
                </div>

                {selectedWardDetailQuery.data?.inventory && (
                  <div className="pt-2 border-t border-slate-200 space-y-2">
                    <div className="text-[10px] font-bold uppercase text-slate-600">
                      Houses, Parks &amp; Civic Inventory
                    </div>
                    <div className="grid grid-cols-3 gap-1.5 text-[11px]">
                      <div className="bg-slate-50 border border-slate-200 rounded-sm px-2 py-1">
                        <span className="text-[9px] text-slate-500 block">Houses</span>
                        <strong className="font-mono">{selectedWardDetailQuery.data.inventory.totalHouses.toLocaleString()}</strong>
                      </div>
                      <div className="bg-emerald-50/60 border border-emerald-200 rounded-sm px-2 py-1">
                        <span className="text-[9px] text-emerald-700 block">Parks</span>
                        <strong className="font-mono text-emerald-800">{selectedWardDetailQuery.data.inventory.totalParks}</strong>
                      </div>
                      <div className="bg-emerald-50/60 border border-emerald-200 rounded-sm px-2 py-1">
                        <span className="text-[9px] text-emerald-700 block">Green</span>
                        <strong className="font-mono text-emerald-800">{selectedWardDetailQuery.data.inventory.greenCoverPct}%</strong>
                      </div>
                    </div>
                    {selectedWardDetailQuery.data.parks?.length > 0 && (
                      <div className="space-y-1 text-[11px]">
                        {selectedWardDetailQuery.data.parks.slice(0, 3).map((pk: any) => (
                          <div key={pk.id} className="flex items-center justify-between text-slate-700">
                            <span className="truncate pr-2">{pk.name}</span>
                            <span className="font-mono text-[10px] text-slate-500 shrink-0">{pk.areaHectares} ha</span>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                )}
              </div>
            ) : (
              <div className="p-4 text-xs text-slate-500">
                Click any 3D extruded ward polygon on the map or select a ward below to inspect its telemetry.
              </div>
            )}
          </div>

          {/* Top Extruded Wards Leaderboard */}
          <div className="kulo-panel overflow-hidden">
            <div className="kulo-panel-header">
              <span className="text-xs font-bold text-[#0B2239] uppercase">
                Highest {wardMetric} Wards ({rankedWards.length})
              </span>
            </div>
            <div className="max-h-[340px] overflow-y-auto divide-y divide-slate-100">
              {rankedWards.map((w, idx) => {
                const val = wardDataMap[w.wardId]?.value;
                return (
                  <button
                    key={w.wardId}
                    type="button"
                    onClick={() => {
                      setSelectedWardId(w.wardId);
                      setInspected({
                        kind: 'WARD',
                        wardId: w.wardId,
                        title: `${w.wardName} (${w.wardNumber})`,
                        subtitle: `${w.zoneLabel} · ${w.jurisdiction}`,
                        valueText: val !== null && val !== undefined ? `${val} ${metricUnit}` : '—',
                        classification: w.dataClassification ?? 'DEMONSTRATION',
                        source: 'KULO Ward Telemetry',
                        timestamp: new Date().toISOString(),
                        confidence: `${w.completenessPct ?? 0}%`,
                        details: [
                          { label: 'PM2.5', value: `${w.pm25 ?? '—'} µg/m³` },
                          { label: 'PM10', value: `${w.pm10 ?? '—'} µg/m³` },
                          { label: 'NO2', value: `${w.no2 ?? '—'} µg/m³` },
                          { label: 'NAQI', value: `${w.aqi ?? '—'}` },
                        ],
                      });
                    }}
                    className={`w-full px-3 py-2 text-left text-xs flex items-center justify-between hover:bg-slate-50 ${
                      selectedWardId === w.wardId ? 'bg-sky-50 border-l-2 border-l-teal-700' : ''
                    }`}
                  >
                    <div className="truncate pr-2">
                      <span className="font-mono text-[10px] text-slate-400 mr-1.5">#{idx + 1}</span>
                      <span className="font-semibold text-slate-900">{w.wardName}</span>
                      <span className="text-[10px] text-slate-500 ml-1">({w.wardNumber})</span>
                    </div>
                    <span className="font-mono font-bold text-[#0B2239] shrink-0">
                      {val !== null && val !== undefined ? `${val} ${metricUnit}` : '—'}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
