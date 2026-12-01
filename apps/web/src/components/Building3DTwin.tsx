import React, { useEffect, useMemo, useRef, useState } from 'react';
import { COORDINATE_SYSTEM, Deck, OrbitView } from '@deck.gl/core';
import { PolygonLayer, ScatterplotLayer, TextLayer } from '@deck.gl/layers';
import { Box, Layers, Maximize2, Radio, Wind } from 'lucide-react';

export type Building3DMetric = 'co2' | 'pm25' | 'pm10' | 'temperature' | 'humidity' | 'voc';

export interface Building3DFloor {
  id: string;
  name: string;
  level: number;
}

export interface Building3DRoom {
  id: string;
  floorId: string | null;
  name: string;
  zoneType: string;
  capacity: number | null;
  ventilationType: string | null;
  sensor: {
    id: string;
    nodeId: string;
    status: string;
    lastSeen: string | null;
    dataCompleteness24h: number;
  } | null;
  metrics: {
    co2: number | null;
    pm25: number | null;
    pm10: number | null;
    temperature: number | null;
    humidity: number | null;
    voc: number | null;
  };
  evaluation?: {
    ventilationStatus?: string;
    particulateStatus?: string;
    thermalComfortStatus?: string;
  };
}

interface Building3DTwinProps {
  buildingName: string;
  floors: Building3DFloor[];
  rooms: Building3DRoom[];
  selectedRoomId?: string | null;
  onSelectRoom?: (roomId: string) => void;
  heightClass?: string;
}

const METRIC_META: Record<
  Building3DMetric,
  { label: string; unit: string; thresholds: [number, number, number] }
> = {
  co2: { label: 'CO2 (Ventilation)', unit: 'ppm', thresholds: [700, 1000, 1400] },
  pm25: { label: 'Indoor PM2.5', unit: 'µg/m³', thresholds: [15, 35, 60] },
  pm10: { label: 'Indoor PM10', unit: 'µg/m³', thresholds: [45, 75, 120] },
  temperature: { label: 'Temperature', unit: '°C', thresholds: [22, 26, 30] },
  humidity: { label: 'Relative Humidity', unit: '%', thresholds: [45, 60, 75] },
  voc: { label: 'TVOC', unit: 'ppb', thresholds: [150, 300, 500] },
};

function getMetricRgba(metric: Building3DMetric, value: number | null, alpha = 205): [number, number, number, number] {
  if (value === null || value === undefined || Number.isNaN(value)) {
    return [100, 116, 139, 130]; // slate-500 for no data
  }
  const [low, mid, high] = METRIC_META[metric].thresholds;
  if (value <= low) return [13, 148, 136, alpha]; // teal-600
  if (value <= mid) return [217, 119, 6, alpha]; // amber-600
  if (value <= high) return [234, 88, 12, alpha]; // orange-600
  return [220, 38, 38, alpha]; // red-600
}

type CameraPreset = 'ISO' | 'TOP' | 'FRONT';

export function Building3DTwin({
  buildingName,
  floors,
  rooms,
  selectedRoomId,
  onSelectRoom,
  heightClass = 'h-[430px]',
}: Building3DTwinProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const deckRef = useRef<Deck<OrbitView> | null>(null);

  const [metric, setMetric] = useState<Building3DMetric>('co2');
  const [explodeGap, setExplodeGap] = useState<number>(4);
  const [activeFloorId, setActiveFloorId] = useState<string>('ALL');
  const [xrayMode, setXrayMode] = useState<boolean>(false);
  const [cameraPreset, setCameraPreset] = useState<CameraPreset>('ISO');
  const [hoveredRoom, setHoveredRoom] = useState<{ room: Building3DRoom; x: number; y: number } | null>(null);

  const normalizedFloors = useMemo(() => {
    if (floors.length > 0) return [...floors].sort((a, b) => a.level - b.level);
    return [{ id: 'floor-0', name: 'Ground Floor', level: 0 }];
  }, [floors]);

  const floorStepZ = 7.5 + explodeGap;
  const zCenter = ((normalizedFloors.length - 1) * floorStepZ) / 2;

  const { slabData, roomVolumes, sensorNodes, labelNodes } = useMemo(() => {
    const slabs: Array<{ id: string; name: string; level: number; polygon: number[][]; height: number }> = [];
    const volumes: Array<{
      room: Building3DRoom;
      level: number;
      polygon: number[][];
      height: number;
      val: number | null;
      color: [number, number, number, number];
    }> = [];
    const sensors: Array<{
      room: Building3DRoom;
      position: [number, number, number];
      color: [number, number, number, number];
      radius: number;
    }> = [];
    const labels: Array<{
      room: Building3DRoom;
      position: [number, number, number];
      text: string;
    }> = [];

    const visibleFloors =
      activeFloorId === 'ALL' ? normalizedFloors : normalizedFloors.filter((f) => f.id === activeFloorId);

    visibleFloors.forEach((floor, fIdx) => {
      const level = floor.level;
      const baseZ = level * floorStepZ;
      const floorRooms = rooms.filter((r) =>
        r.floorId ? r.floorId === floor.id : fIdx === 0
      );

      const count = Math.max(1, floorRooms.length);
      const cols = count <= 2 ? count : count <= 4 ? 2 : 3;
      const rows = Math.ceil(count / cols);
      const cellW = 18;
      const cellD = 14;
      const pad = 2.2;
      const totalW = cols * cellW + (cols + 1) * pad;
      const totalD = rows * cellD + (rows + 1) * pad;
      const halfW = totalW / 2 + 2.5;
      const halfD = totalD / 2 + 2.5;

      slabs.push({
        id: floor.id,
        name: floor.name,
        level,
        height: 0.7,
        polygon: [
          [-halfW, -halfD, baseZ],
          [halfW, -halfD, baseZ],
          [halfW, halfD, baseZ],
          [-halfW, halfD, baseZ],
          [-halfW, -halfD, baseZ],
        ],
      });

      floorRooms.forEach((rm, idx) => {
        const col = idx % cols;
        const row = Math.floor(idx / cols);
        const x0 = -totalW / 2 + pad + col * (cellW + pad);
        const y0 = -totalD / 2 + pad + row * (cellD + pad);
        const x1 = x0 + cellW;
        const y1 = y0 + cellD;
        const cx = (x0 + x1) / 2;
        const cy = (y0 + y1) / 2;
        const roomBaseZ = baseZ + 0.8;
        const roomHeight = 4.8;

        const val = rm.metrics?.[metric] ?? null;
        const color = getMetricRgba(metric, val, xrayMode ? 110 : 195);

        volumes.push({
          room: rm,
          level,
          polygon: [
            [x0, y0, roomBaseZ],
            [x1, y0, roomBaseZ],
            [x1, y1, roomBaseZ],
            [x0, y1, roomBaseZ],
            [x0, y0, roomBaseZ],
          ],
          height: roomHeight,
          val,
          color,
        });

        if (rm.sensor) {
          const sStatus = rm.sensor.status;
          const sColor: [number, number, number, number] =
            sStatus === 'ONLINE'
              ? [16, 185, 129, 255]
              : sStatus === 'DELAYED'
              ? [245, 158, 11, 255]
              : [239, 68, 68, 255];
          sensors.push({
            room: rm,
            position: [cx, cy, roomBaseZ + roomHeight + 0.55],
            color: sColor,
            radius: selectedRoomId === rm.id ? 1.55 : 1.05,
          });
        }

        const unit = METRIC_META[metric].unit;
        const formatted = val !== null ? `${metric === 'co2' || metric === 'voc' ? Math.round(val) : val} ${unit}` : '—';
        labels.push({
          room: rm,
          position: [cx, cy, roomBaseZ + roomHeight + 1.9],
          text: `${rm.name}\n${formatted}`,
        });
      });
    });

    return { slabData: slabs, roomVolumes: volumes, sensorNodes: sensors, labelNodes: labels };
  }, [normalizedFloors, rooms, activeFloorId, floorStepZ, metric, xrayMode, selectedRoomId]);

  const viewStateForPreset = useMemo(() => {
    if (cameraPreset === 'TOP') {
      return { target: [0, 0, zCenter] as [number, number, number], rotationX: 89, rotationOrbit: 0, zoom: 3.1 };
    }
    if (cameraPreset === 'FRONT') {
      return { target: [0, 0, zCenter] as [number, number, number], rotationX: 12, rotationOrbit: 0, zoom: 3.3 };
    }
    return { target: [0, 0, zCenter] as [number, number, number], rotationX: 34, rotationOrbit: -36, zoom: 3.25 };
  }, [cameraPreset, zCenter]);

  useEffect(() => {
    if (!containerRef.current) return;

    const deck = new Deck({
      parent: containerRef.current,
      views: new OrbitView({ id: 'orbit', orbitAxis: 'Z', fovy: 42 }),
      initialViewState: {
        ...viewStateForPreset,
        minZoom: 1.5,
        maxZoom: 5.5,
      },
      controller: true,
      getCursor: ({ isHovering }) => (isHovering ? 'pointer' : 'grab'),
      layers: [],
    });

    deckRef.current = deck;
    return () => {
      deck.finalize();
      deckRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (!deckRef.current) return;
    deckRef.current.setProps({
      initialViewState: {
        ...viewStateForPreset,
        minZoom: 1.5,
        maxZoom: 5.5,
      },
    });
  }, [viewStateForPreset]);

  useEffect(() => {
    if (!deckRef.current) return;

    const layers = [
      new PolygonLayer({
        id: 'building-floor-slabs',
        data: slabData,
        coordinateSystem: COORDINATE_SYSTEM.CARTESIAN,
        extruded: true,
        wireframe: true,
        pickable: false,
        getPolygon: (d) => d.polygon,
        getElevation: (d) => d.height,
        getFillColor: [20, 36, 56, 220],
        getLineColor: [71, 85, 105, 180],
        lineWidthMinPixels: 1,
      }),
      new PolygonLayer({
        id: 'building-room-volumes',
        data: roomVolumes,
        coordinateSystem: COORDINATE_SYSTEM.CARTESIAN,
        extruded: true,
        wireframe: true,
        pickable: true,
        autoHighlight: true,
        highlightColor: [255, 255, 255, 90],
        getPolygon: (d) => d.polygon,
        getElevation: (d) => d.height,
        getFillColor: (d) => d.color,
        getLineColor: (d) =>
          selectedRoomId === d.room.id ? [56, 189, 248, 255] : [226, 232, 240, 140],
        lineWidthMinPixels: 1.5,
        onHover: (info) => {
          if (info.object && info.x !== undefined && info.y !== undefined) {
            setHoveredRoom({ room: info.object.room, x: info.x, y: info.y });
          } else {
            setHoveredRoom(null);
          }
        },
        onClick: (info) => {
          if (info.object?.room?.id && onSelectRoom) {
            onSelectRoom(info.object.room.id);
          }
        },
        updateTriggers: {
          getFillColor: [metric, xrayMode],
          getLineColor: [selectedRoomId],
        },
      }),
      new ScatterplotLayer({
        id: 'building-sensor-nodes',
        data: sensorNodes,
        coordinateSystem: COORDINATE_SYSTEM.CARTESIAN,
        pickable: true,
        radiusUnits: 'common',
        getPosition: (d) => d.position,
        getFillColor: (d) => d.color,
        getLineColor: [255, 255, 255, 230],
        stroked: true,
        lineWidthMinPixels: 1.5,
        getRadius: (d) => d.radius,
        onClick: (info) => {
          if (info.object?.room?.id && onSelectRoom) {
            onSelectRoom(info.object.room.id);
          }
        },
      }),
      new TextLayer({
        id: 'building-room-labels',
        data: labelNodes,
        coordinateSystem: COORDINATE_SYSTEM.CARTESIAN,
        getPosition: (d) => d.position,
        getText: (d) => d.text,
        getSize: 11,
        getColor: [241, 245, 249, 240],
        getTextAnchor: 'middle',
        getAlignmentBaseline: 'center',
        background: true,
        getBackgroundColor: [11, 25, 44, 190],
        backgroundPadding: [4, 2],
        fontFamily: 'Inter, system-ui, sans-serif',
        fontWeight: 600,
      }),
    ];

    deckRef.current.setProps({ layers });
  }, [slabData, roomVolumes, sensorNodes, labelNodes, metric, xrayMode, selectedRoomId, onSelectRoom]);

  const activeMeta = METRIC_META[metric];

  return (
    <div className="kulo-panel overflow-hidden border border-[#1E3A5F]/20">
      {/* Top 3D Control Bar */}
      <div className="px-3.5 py-2.5 bg-[#0B192C] text-white flex flex-wrap items-center justify-between gap-2.5">
        <div className="flex items-center gap-2">
          <Box className="w-4 h-4 text-teal-400" />
          <div>
            <div className="text-xs font-bold tracking-wide uppercase">
              3D Building Digital Twin — {buildingName}
            </div>
            <div className="text-[10px] text-slate-300">
              Drag to orbit 360° · Scroll to zoom · Click any 3D room volume or sensor node to inspect
            </div>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {/* Metric Selector */}
          <select
            aria-label="3D Building Metric"
            value={metric}
            onChange={(e) => setMetric(e.target.value as Building3DMetric)}
            className="text-[11px] bg-[#132945] border border-slate-600 rounded-sm px-2 py-1 text-white font-medium"
          >
            {(Object.keys(METRIC_META) as Building3DMetric[]).map((k) => (
              <option key={k} value={k}>
                {METRIC_META[k].label}
              </option>
            ))}
          </select>

          {/* Floor Selector */}
          <div className="flex items-center bg-[#132945] border border-slate-600 rounded-sm p-0.5 text-[10px]">
            <button
              type="button"
              onClick={() => setActiveFloorId('ALL')}
              className={`px-2 py-0.5 rounded-sm font-semibold ${
                activeFloorId === 'ALL' ? 'bg-teal-600 text-white' : 'text-slate-300 hover:text-white'
              }`}
            >
              All Floors
            </button>
            {normalizedFloors.map((f) => (
              <button
                key={f.id}
                type="button"
                onClick={() => setActiveFloorId(f.id)}
                className={`px-2 py-0.5 rounded-sm font-semibold ${
                  activeFloorId === f.id ? 'bg-teal-600 text-white' : 'text-slate-300 hover:text-white'
                }`}
              >
                L{f.level}
              </button>
            ))}
          </div>

          {/* Explode Floors */}
          <label className="flex items-center gap-1.5 text-[10px] text-slate-200 bg-[#132945] border border-slate-600 rounded-sm px-2 py-1">
            <Layers className="w-3 h-3 text-teal-400" />
            <span>Explode</span>
            <input
              type="range"
              min={0}
              max={10}
              step={1}
              value={explodeGap}
              onChange={(e) => setExplodeGap(Number(e.target.value))}
              className="w-16 accent-teal-400"
            />
          </label>

          {/* X-Ray Toggle */}
          <button
            type="button"
            onClick={() => setXrayMode((v) => !v)}
            className={`px-2 py-1 rounded-sm text-[10px] font-semibold border ${
              xrayMode
                ? 'bg-sky-500/20 border-sky-400 text-sky-200'
                : 'bg-[#132945] border-slate-600 text-slate-300 hover:text-white'
            }`}
          >
            X-Ray
          </button>

          {/* Camera Presets */}
          <div className="flex items-center bg-[#132945] border border-slate-600 rounded-sm p-0.5 text-[10px]">
            {(['ISO', 'FRONT', 'TOP'] as CameraPreset[]).map((p) => (
              <button
                key={p}
                type="button"
                onClick={() => setCameraPreset(p)}
                className={`px-1.5 py-0.5 rounded-sm font-semibold ${
                  cameraPreset === p ? 'bg-slate-600 text-white' : 'text-slate-300 hover:text-white'
                }`}
              >
                {p}
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* 3D WebGL Canvas */}
      <div className={`relative w-full ${heightClass} bg-gradient-to-b from-[#07111E] via-[#0B192C] to-[#10243E]`}>
        <div ref={containerRef} className="w-full h-full" />

        {/* Legend Overlay */}
        <div className="absolute bottom-3 left-3 bg-[#0B192C]/90 border border-slate-700 rounded-sm px-2.5 py-2 text-[10px] text-slate-200 pointer-events-none space-y-1">
          <div className="font-bold text-white uppercase tracking-wider">
            {activeMeta.label} ({activeMeta.unit})
          </div>
          <div className="flex items-center gap-2.5">
            <span className="flex items-center gap-1">
              <span className="w-2.5 h-2.5 rounded-xs bg-teal-600 inline-block" /> ≤ {activeMeta.thresholds[0]}
            </span>
            <span className="flex items-center gap-1">
              <span className="w-2.5 h-2.5 rounded-xs bg-amber-600 inline-block" /> ≤ {activeMeta.thresholds[1]}
            </span>
            <span className="flex items-center gap-1">
              <span className="w-2.5 h-2.5 rounded-xs bg-orange-600 inline-block" /> ≤ {activeMeta.thresholds[2]}
            </span>
            <span className="flex items-center gap-1">
              <span className="w-2.5 h-2.5 rounded-xs bg-red-600 inline-block" /> &gt; {activeMeta.thresholds[2]}
            </span>
          </div>
          <div className="flex items-center gap-3 text-[9px] text-slate-400 pt-0.5 border-t border-slate-700/70">
            <span className="flex items-center gap-1">
              <Radio className="w-2.5 h-2.5 text-emerald-400" /> Sensor Online
            </span>
            <span className="flex items-center gap-1">
              <Wind className="w-2.5 h-2.5 text-sky-400" /> {rooms.length} 3D Zones
            </span>
            <span className="flex items-center gap-1">
              <Maximize2 className="w-2.5 h-2.5 text-slate-400" /> {normalizedFloors.length} Floor(s)
            </span>
          </div>
        </div>

        {/* Hover Tooltip */}
        {hoveredRoom && (
          <div
            className="absolute z-20 pointer-events-none bg-[#0B192C]/95 border border-sky-400/50 text-white rounded-sm px-2.5 py-2 text-[11px] shadow-lg min-w-[180px]"
            style={{
              left: Math.min(hoveredRoom.x + 14, 520),
              top: Math.max(hoveredRoom.y - 20, 12),
            }}
          >
            <div className="font-bold text-sky-300">{hoveredRoom.room.name}</div>
            <div className="text-[10px] text-slate-300 mb-1">
              {hoveredRoom.room.zoneType} · {hoveredRoom.room.ventilationType ?? 'Standard'}
            </div>
            <div className="grid grid-cols-2 gap-x-3 gap-y-0.5 font-mono text-[10px]">
              <span>CO2: {hoveredRoom.room.metrics.co2 ?? '—'} ppm</span>
              <span>PM2.5: {hoveredRoom.room.metrics.pm25 ?? '—'} µg/m³</span>
              <span>Temp: {hoveredRoom.room.metrics.temperature ?? '—'} °C</span>
              <span>RH: {hoveredRoom.room.metrics.humidity ?? '—'} %</span>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
