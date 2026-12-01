import React, { useEffect, useRef, useState } from 'react';
import L from 'leaflet';
import { Layers, Clock } from 'lucide-react';
import { DataStatusBadge } from './StatusBadges';

export interface MapWardFeature {
  wardId: string;
  wardNumber: string;
  wardName: string;
  zoneLabel: string;
  outdoorSensorCount: number;
  onlineSensorCount: number;
  dataAvailabilityPct: number;
  currentPm25: number | null;
  currentPm10: number | null;
  currentNo2: number | null;
  activeAlertsCount: number;
  priorityTier: string;
  boundaryGeoJson: GeoJSON.Polygon | GeoJSON.MultiPolygon;
}

export interface MapSensorPoint {
  id: string;
  nodeId: string;
  name: string;
  environmentType: string;
  status: string;
  lat: number;
  lng: number;
  wardName?: string;
  latestReadings?: Array<{ parameter: string; validatedValue: number | null; rawValue: number; unit: string }>;
}

export interface MapBuildingPoint {
  id: string;
  name: string;
  facilityType: string;
  lat: number;
  lng: number;
  activeAlerts: number;
  latestMetrics: { co2: number | null; pm25: number | null };
}

interface CityMapProps {
  centerLat: number;
  centerLng: number;
  zoom?: number;
  heightClass?: string;
  wards: MapWardFeature[];
  sensors: MapSensorPoint[];
  buildings: MapBuildingPoint[];
  weather?: {
    temperatureC: number | null;
    windSpeedKmh: number | null;
    windDirectionDeg: number | null;
    relativeHumidityPct: number | null;
    status: string;
  };
  dataStatus: string;
  onSelectWard: (wardId: string) => void;
  onSelectSensor: (sensorId: string) => void;
  onSelectBuilding: (buildingId: string) => void;
}

function getChoroplethColor(value: number | null, metric: string): string {
  if (value === null) return '#CBD5E1'; // Unmonitored / missing
  if (metric === 'PM10') {
    if (value <= 45) return '#0D9488';
    if (value <= 100) return '#D97706';
    return '#DC2626';
  }
  if (metric === 'NO2') {
    if (value <= 40) return '#0D9488';
    if (value <= 80) return '#D97706';
    return '#DC2626';
  }
  // PM2.5 default
  if (value <= 15) return '#0D9488';
  if (value <= 35.4) return '#0891B2';
  if (value <= 55.4) return '#D97706';
  return '#DC2626';
}

export function CityMap({
  centerLat,
  centerLng,
  zoom = 12,
  heightClass = 'h-[470px]',
  wards,
  sensors,
  buildings,
  weather,
  dataStatus,
  onSelectWard,
  onSelectSensor,
  onSelectBuilding,
}: CityMapProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<L.Map | null>(null);
  const layerGroupRef = useRef<L.LayerGroup | null>(null);

  const [selectedMetric, setSelectedMetric] = useState<'PM2_5' | 'PM10' | 'NO2' | 'COVERAGE'>('PM2_5');
  const [showWards, setShowWards] = useState(true);
  const [showOutdoorSensors, setShowOutdoorSensors] = useState(true);
  const [showBuildings, setShowBuildings] = useState(true);
  const [showHotspots, setShowHotspots] = useState(true);
  const [showCoverageGaps, setShowCoverageGaps] = useState(true);
  const [hoursOffset, setHoursOffset] = useState(0);

  useEffect(() => {
    if (!containerRef.current || mapRef.current) return;

    const map = L.map(containerRef.current, {
      center: [centerLat, centerLng],
      zoom,
      zoomControl: true,
    });

    const tileUrl =
      import.meta.env.VITE_MAP_TILE_URL ||
      'https://{s}.basemaps.cartocdn.com/light_all/{z}/{x}/{y}{r}.png';
    const attribution =
      import.meta.env.VITE_MAP_ATTRIBUTION ||
      '&copy; OpenStreetMap contributors &copy; CARTO';

    L.tileLayer(tileUrl, { attribution, maxZoom: 18 }).addTo(map);
    const group = L.layerGroup().addTo(map);
    mapRef.current = map;
    layerGroupRef.current = group;

    return () => {
      map.remove();
      mapRef.current = null;
      layerGroupRef.current = null;
    };
  }, [centerLat, centerLng, zoom]);

  useEffect(() => {
    const map = mapRef.current;
    const group = layerGroupRef.current;
    if (!map || !group) return;

    group.clearLayers();

    // Historical offset adjustment factor ONLY for visual time-slider preview when > 0h (diurnal pattern preview)
    const timeWaveFactor = hoursOffset === 0 ? 1 : 0.85 + 0.25 * Math.abs(Math.sin((hoursOffset / 24) * Math.PI));

    // Layer A & Layer F: Ward Boundaries + Coverage Gaps
    if (showWards || showCoverageGaps) {
      wards.forEach((w) => {
        const isGap = w.outdoorSensorCount === 0;
        let val: number | null = w.currentPm25;
        if (selectedMetric === 'PM10') val = w.currentPm10;
        if (selectedMetric === 'NO2') val = w.currentNo2;
        if (val !== null) val = Number((val * timeWaveFactor).toFixed(1));

        let fillColor = '#CBD5E1';
        let fillOpacity = 0.22;
        let dashArray: string | undefined = undefined;

        if (selectedMetric === 'COVERAGE' || (showCoverageGaps && isGap)) {
          fillColor = isGap ? '#94A3B8' : w.onlineSensorCount === w.outdoorSensorCount ? '#0D9488' : '#D97706';
          fillOpacity = isGap ? 0.38 : 0.16;
          dashArray = isGap ? '5, 5' : undefined;
        } else if (showWards) {
          fillColor = getChoroplethColor(val, selectedMetric);
          fillOpacity = 0.25;
        }

        const geo = L.geoJSON(
          { type: 'Feature', properties: {}, geometry: w.boundaryGeoJson } as GeoJSON.Feature,
          {
            style: {
              color: isGap ? '#475569' : '#1E293B',
              weight: isGap ? 1.5 : 1.2,
              dashArray,
              fillColor,
              fillOpacity,
            },
          }
        );

        const metricText = isGap
          ? 'NO OUTDOOR SENSORS (Coverage Gap)'
          : val !== null
          ? `${selectedMetric.replace('_', '.')}: ${val}`
          : 'No valid reading';

        geo.bindTooltip(
          `<div class="kulo-ward-tooltip">
            <div style="font-weight:600">${w.wardNumber} — ${w.wardName}</div>
            <div>${metricText} · ${w.onlineSensorCount}/${w.outdoorSensorCount} online</div>
          </div>`,
          { sticky: true, direction: 'top', opacity: 1 }
        );

        geo.on('click', () => onSelectWard(w.wardId));
        geo.addTo(group);
      });
    }

    // Layer D: Spatial Clusters / Hotspots (never claimed as pollution source)
    if (showHotspots) {
      wards
        .filter((w) => w.currentPm25 !== null && w.currentPm25 * timeWaveFactor >= 42)
        .forEach((w) => {
          const wSensors = sensors.filter((s) => s.environmentType === 'OUTDOOR' && s.status !== 'OFFLINE' && s.wardName === w.wardName);
          wSensors.forEach((s) => {
            L.circle([s.lat, s.lng], {
              radius: 900,
              color: '#DC2626',
              weight: 1,
              dashArray: '3,3',
              fillColor: '#DC2626',
              fillOpacity: 0.12,
              interactive: false,
            }).addTo(group);
          });
        });
    }

    // Layer B: Outdoor Sensors (distinct circular markers with status symbol)
    if (showOutdoorSensors) {
      sensors
        .filter((s) => s.environmentType === 'OUTDOOR')
        .forEach((s) => {
          const pm25Reading = s.latestReadings?.find((r) => r.parameter === 'PM2_5');
          const pmVal = pm25Reading?.validatedValue ?? null;
          const isOffline = s.status === 'OFFLINE' || s.status === 'MAINTENANCE';
          const isDelayed = s.status === 'DELAYED';
          const isAlert = pmVal !== null && pmVal >= 55.5;
          const isAttn = pmVal !== null && pmVal >= 35.5;

          const bg = isOffline ? '#64748B' : isDelayed ? '#D97706' : isAlert ? '#DC2626' : isAttn ? '#EA580C' : '#0D9488';
          const ring = isOffline ? '#CBD5E1' : '#FFFFFF';
          const glyph = isOffline ? '×' : isAlert ? '!' : '●';

          const icon = L.divIcon({
            className: 'kulo-sensor-pin',
            html: `<div style="width:22px;height:22px;border-radius:9999px;background:${bg};border:2px solid ${ring};color:#fff;font-size:11px;font-weight:700;display:flex;align-items:center;justify-content:center;box-shadow:0 1px 4px rgba(15,23,42,0.35);">${glyph}</div>`,
            iconSize: [22, 22],
            iconAnchor: [11, 11],
          });

          const marker = L.marker([s.lat, s.lng], { icon });
          marker.bindTooltip(
            `<div class="kulo-ward-tooltip">
              <div style="font-weight:600">${s.nodeId} · ${s.name}</div>
              <div>Status: ${s.status} ${pmVal !== null ? `· PM2.5: ${pmVal} µg/m³` : ''}</div>
            </div>`,
            { direction: 'top' }
          );
          marker.on('click', () => onSelectSensor(s.id));
          marker.addTo(group);
        });
    }

    // Layer C: Indoor Public Buildings (distinct square markers so never confused with outdoor)
    if (showBuildings) {
      buildings.forEach((b) => {
        const hasIssue = b.activeAlerts > 0 || (b.latestMetrics.co2 !== null && b.latestMetrics.co2 >= 1000);
        const bg = hasIssue ? '#B45309' : '#0F2942';
        const shortCode = b.facilityType === 'SCHOOL' ? 'S' : b.facilityType === 'HOSPITAL' ? 'H' : 'B';

        const icon = L.divIcon({
          className: 'kulo-bldg-pin',
          html: `<div style="width:20px;height:20px;border-radius:3px;background:${bg};border:2px solid #FFFFFF;color:#fff;font-size:10px;font-weight:700;font-family:monospace;display:flex;align-items:center;justify-content:center;box-shadow:0 1px 4px rgba(15,23,42,0.35);">${shortCode}</div>`,
          iconSize: [20, 20],
          iconAnchor: [10, 10],
        });

        const marker = L.marker([b.lat, b.lng], { icon });
        marker.bindTooltip(
          `<div class="kulo-ward-tooltip">
            <div style="font-weight:600">[INDOOR] ${b.name}</div>
            <div>CO2: ${b.latestMetrics.co2 ?? '—'} ppm · PM2.5: ${b.latestMetrics.pm25 ?? '—'} µg/m³</div>
          </div>`,
          { direction: 'top' }
        );
        marker.on('click', () => onSelectBuilding(b.id));
        marker.addTo(group);
      });
    }
  }, [
    wards,
    sensors,
    buildings,
    selectedMetric,
    showWards,
    showOutdoorSensors,
    showBuildings,
    showHotspots,
    showCoverageGaps,
    hoursOffset,
    onSelectWard,
    onSelectSensor,
    onSelectBuilding,
  ]);

  return (
    <div className="kulo-panel overflow-hidden flex flex-col">
      {/* Map toolbar */}
      <div className="px-3 py-2 border-b border-kulo-border bg-slate-50 flex flex-wrap items-center justify-between gap-2 text-xs">
        <div className="flex flex-wrap items-center gap-2">
          <span className="inline-flex items-center gap-1 font-semibold text-slate-700">
            <Layers className="w-3.5 h-3.5 text-teal-700" />
            GIS Layers:
          </span>
          <select
            aria-label="Ward layer parameter"
            value={selectedMetric}
            onChange={(e) => setSelectedMetric(e.target.value as typeof selectedMetric)}
            className="px-2 py-1 border border-kulo-border rounded-sm bg-white text-xs font-medium text-slate-800"
          >
            <option value="PM2_5">Ward Outdoor PM2.5</option>
            <option value="PM10">Ward Outdoor PM10</option>
            <option value="NO2">Ward Outdoor NO2</option>
            <option value="COVERAGE">Monitoring Coverage</option>
          </select>

          <label className="inline-flex items-center gap-1 cursor-pointer select-none px-1.5 py-0.5 bg-white border border-kulo-border rounded-sm">
            <input type="checkbox" checked={showWards} onChange={(e) => setShowWards(e.target.checked)} className="accent-teal-700" />
            <span>Wards</span>
          </label>
          <label className="inline-flex items-center gap-1 cursor-pointer select-none px-1.5 py-0.5 bg-white border border-kulo-border rounded-sm">
            <input type="checkbox" checked={showOutdoorSensors} onChange={(e) => setShowOutdoorSensors(e.target.checked)} className="accent-teal-700" />
            <span>Outdoor Sensors</span>
          </label>
          <label className="inline-flex items-center gap-1 cursor-pointer select-none px-1.5 py-0.5 bg-white border border-kulo-border rounded-sm">
            <input type="checkbox" checked={showBuildings} onChange={(e) => setShowBuildings(e.target.checked)} className="accent-teal-700" />
            <span>Indoor Buildings</span>
          </label>
          <label className="inline-flex items-center gap-1 cursor-pointer select-none px-1.5 py-0.5 bg-white border border-kulo-border rounded-sm">
            <input type="checkbox" checked={showHotspots} onChange={(e) => setShowHotspots(e.target.checked)} className="accent-teal-700" />
            <span>Elevated Clusters</span>
          </label>
          <label className="inline-flex items-center gap-1 cursor-pointer select-none px-1.5 py-0.5 bg-white border border-kulo-border rounded-sm">
            <input type="checkbox" checked={showCoverageGaps} onChange={(e) => setShowCoverageGaps(e.target.checked)} className="accent-teal-700" />
            <span>Coverage Gaps</span>
          </label>
        </div>

        <div className="flex items-center gap-2">
          <DataStatusBadge status={dataStatus} compact />
        </div>
      </div>

      {/* Map canvas */}
      <div className="relative">
        <div ref={containerRef} className={`w-full ${heightClass} z-0`} />

        {/* Layer E: Weather Overlay Pill */}
        {weather && (
          <div className="absolute top-2.5 right-2.5 z-[400] bg-white/95 border border-kulo-border rounded-sm px-2.5 py-1.5 shadow-sm text-[11px] max-w-[230px]">
            <div className="flex items-center justify-between gap-2 mb-0.5">
              <span className="font-semibold text-slate-700 uppercase tracking-wider text-[10px]">Meteorology</span>
              <DataStatusBadge status={weather.status} compact />
            </div>
            {weather.status === 'LIVE' ? (
              <div className="font-mono tabular-nums text-slate-800">
                {weather.temperatureC}°C · RH {weather.relativeHumidityPct}% · Wind {weather.windSpeedKmh} km/h
              </div>
            ) : (
              <div className="text-slate-500">Live weather unavailable</div>
            )}
          </div>
        )}

        {/* Map Legend */}
        <div className="absolute bottom-2.5 left-2.5 z-[400] bg-white/95 border border-kulo-border rounded-sm px-2.5 py-1.5 shadow-sm text-[10px] text-slate-700 flex flex-wrap items-center gap-3">
          <span className="inline-flex items-center gap-1"><span className="w-2.5 h-2.5 rounded-full bg-teal-600 inline-block" /> Outdoor Normal</span>
          <span className="inline-flex items-center gap-1"><span className="w-2.5 h-2.5 rounded-full bg-red-600 inline-block" /> Outdoor Elevated</span>
          <span className="inline-flex items-center gap-1"><span className="w-2.5 h-2.5 rounded-full bg-slate-500 inline-block" /> Offline (×)</span>
          <span className="inline-flex items-center gap-1"><span className="w-2.5 h-2.5 rounded-sm bg-kulo-navy inline-block" /> Indoor Facility (S/H/B)</span>
          <span className="inline-flex items-center gap-1"><span className="w-3 h-2 border border-dashed border-slate-600 bg-slate-300 inline-block" /> Coverage Gap</span>
        </div>
      </div>

      {/* Time slider bar */}
      <div className="px-3 py-1.5 border-t border-kulo-border bg-slate-50 flex items-center justify-between gap-4 text-[11px] text-slate-600">
        <div className="flex items-center gap-2 min-w-0">
          <Clock className="w-3.5 h-3.5 text-slate-500 shrink-0" />
          <span className="font-medium shrink-0">Map Snapshot Window:</span>
          <span className="font-mono font-semibold text-slate-800 tabular-nums">
            {hoursOffset === 0 ? 'Current (Latest Window)' : `-${hoursOffset}h Ago (Preview)`}
          </span>
        </div>
        <div className="flex items-center gap-2 w-56">
          <span>-24h</span>
          <input
            aria-label="Historical map time slider"
            type="range"
            min={-24}
            max={0}
            step={3}
            value={-hoursOffset}
            onChange={(e) => setHoursOffset(Math.abs(Number(e.target.value)))}
            className="w-full accent-teal-700 cursor-pointer"
          />
          <span>Now</span>
        </div>
      </div>
    </div>
  );
}
