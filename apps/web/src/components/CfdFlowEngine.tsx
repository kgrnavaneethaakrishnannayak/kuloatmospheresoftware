import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Pause, Play, RotateCcw, Wind } from 'lucide-react';

export type CfdLayerMode = 'STREAMLINES_CONC' | 'VELOCITY_FIELD' | 'VORTICITY_EDDY';
export type StabilityClass = 'A' | 'C' | 'D' | 'E' | 'F';

export interface CfdSourceNode {
  id: string;
  name: string;
  lat: number;
  lng: number;
  emissionStrength: number; // PM2.5 ug/m3 proxy
}

interface CfdFlowEngineProps {
  windSpeedKmh: number;
  windFromDeg: number;
  boundaryLayerHeightM: number;
  stabilityClass: StabilityClass;
  layerMode: CfdLayerMode;
  sources: CfdSourceNode[];
  selectedSourceId?: string | null;
  onSelectSource?: (id: string) => void;
}

const DELHI_BOUNDS = {
  minLat: 28.40,
  maxLat: 28.88,
  minLng: 76.84,
  maxLng: 77.35,
};

// Representative urban canopy roughness / wake obstacles in normalized [0..1, 0..1] Delhi coords
const URBAN_WAKE_CELLS = [
  { name: 'Central / Old Delhi Canopy', nx: 0.72, ny: 0.48, radius: 0.09, drag: 0.58 },
  { name: 'Shahdara / Anand Vihar Corridor', nx: 0.88, ny: 0.47, radius: 0.08, drag: 0.52 },
  { name: 'Rohini / Narela Industrial', nx: 0.45, ny: 0.24, radius: 0.1, drag: 0.45 },
  { name: 'Okhla / South-East Ridge', nx: 0.76, ny: 0.72, radius: 0.085, drag: 0.48 },
];

const STABILITY_SIGMA: Record<StabilityClass, { ay: number; az: number; p: number; label: string }> = {
  A: { ay: 0.22, az: 0.20, p: 0.15, label: 'Class A — Strongly Unstable (High Mixing)' },
  C: { ay: 0.11, az: 0.08, p: 0.20, label: 'Class C — Slightly Unstable (Daytime)' },
  D: { ay: 0.08, az: 0.06, p: 0.25, label: 'Class D — Neutral (Overcast / Moderate Wind)' },
  E: { ay: 0.06, az: 0.03, p: 0.30, label: 'Class E — Slightly Stable (Evening)' },
  F: { ay: 0.04, az: 0.016, p: 0.35, label: 'Class F — Very Stable Inversion (Winter Trapping)' },
};

function latLngToNorm(lat: number, lng: number): { nx: number; ny: number } {
  const nx = (lng - DELHI_BOUNDS.minLng) / (DELHI_BOUNDS.maxLng - DELHI_BOUNDS.minLng);
  const ny = 1 - (lat - DELHI_BOUNDS.minLat) / (DELHI_BOUNDS.maxLat - DELHI_BOUNDS.minLat);
  return { nx: Math.min(0.96, Math.max(0.04, nx)), ny: Math.min(0.96, Math.max(0.04, ny)) };
}

function colorForConcentration(c: number): [number, number, number] {
  if (c < 40) return [13, 148, 136]; // teal
  if (c < 80) return [202, 138, 4]; // yellow-amber
  if (c < 130) return [234, 88, 12]; // orange
  return [220, 38, 38]; // red
}

export function CfdFlowEngine({
  windSpeedKmh,
  windFromDeg,
  boundaryLayerHeightM,
  stabilityClass,
  layerMode,
  sources,
  selectedSourceId,
  onSelectSource,
}: CfdFlowEngineProps) {
  const horizCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const vertCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const [isPlaying, setIsPlaying] = useState(true);
  const [particleSeed, setParticleSeed] = useState(0);

  const windSpeedMs = Math.max(0.6, windSpeedKmh / 3.6);
  const downwindRad = (((windFromDeg + 180) % 360) * Math.PI) / 180;
  // In screen coords: +x is East (sin(bearing)), +y is South (-cos(bearing))
  const baseUx = Math.sin(downwindRad) * windSpeedMs;
  const baseVy = -Math.cos(downwindRad) * windSpeedMs;

  const NX = 56;
  const NY = 40;

  // Precompute Eulerian velocity field (u, v), vorticity, and advection-diffusion concentration
  const cfdGrid = useMemo(() => {
    const u = new Float32Array(NX * NY);
    const v = new Float32Array(NX * NY);
    const speed = new Float32Array(NX * NY);
    const vorticity = new Float32Array(NX * NY);
    const conc = new Float32Array(NX * NY);

    const normSources = sources.map((s) => ({
      ...s,
      ...latLngToNorm(s.lat, s.lng),
    }));

    const stab = STABILITY_SIGMA[stabilityClass];
    const blhFactor = Math.max(0.45, Math.min(1.6, 750 / Math.max(150, boundaryLayerHeightM)));

    for (let j = 0; j < NY; j++) {
      const ny = j / (NY - 1);
      for (let i = 0; i < NX; i++) {
        const nx = i / (NX - 1);
        const idx = j * NX + i;

        let ux = baseUx;
        let vy = baseVy;

        // Urban canopy drag + wake recirculation perturbation
        for (const obs of URBAN_WAKE_CELLS) {
          const dx = nx - obs.nx;
          const dy = ny - obs.ny;
          const dist = Math.hypot(dx, dy);
          if (dist < obs.radius * 2.2) {
            const w = Math.exp(-(dist * dist) / (obs.radius * obs.radius));
            // Slow down inside canopy and add tangential shear / eddy curl
            ux *= 1 - obs.drag * w;
            vy *= 1 - obs.drag * w;
            const tang = 0.42 * windSpeedMs * w;
            ux += (-dy / (dist + 0.02)) * tang * 0.35;
            vy += (dx / (dist + 0.02)) * tang * 0.35;
          }
        }

        // Yamuna corridor subtle channeling along nx ~ 0.80
        const yamunaDist = Math.abs(nx - 0.80);
        if (yamunaDist < 0.08) {
          vy += Math.sign(baseVy || 1) * 0.25 * windSpeedMs * (1 - yamunaDist / 0.08);
        }

        u[idx] = ux;
        v[idx] = vy;
        speed[idx] = Math.hypot(ux, vy);

        // Steady-state advection-diffusion plume contribution from all active sources
        let cSum = 22; // urban background
        const flowLen = Math.hypot(ux, vy) + 0.01;
        const fx = ux / flowLen;
        const fy = vy / flowLen;

        for (const src of normSources) {
          const dx = (nx - src.nx) * 45; // km-scale domain width ~45km
          const dy = (ny - src.ny) * 42; // km-scale domain height ~42km
          const along = dx * fx + dy * fy;
          const cross = Math.abs(-dx * fy + dy * fx);

          if (along >= -1.5) {
            const effDist = Math.max(0.4, along + 1.5);
            const sigmaY = stab.ay * effDist * 1.4 + 0.65;
            const plume =
              src.emissionStrength *
              blhFactor *
              Math.exp(-(cross * cross) / (2 * sigmaY * sigmaY)) *
              Math.exp(-Math.max(0, along) / (12 + windSpeedMs * 3.5));
            cSum += plume * 0.72;
          }
        }
        conc[idx] = Math.min(380, cSum);
      }
    }

    // Compute finite-difference vorticity curl = dv/dx - du/dy
    for (let j = 1; j < NY - 1; j++) {
      for (let i = 1; i < NX - 1; i++) {
        const idx = j * NX + i;
        const dvdx = (v[j * NX + (i + 1)] - v[j * NX + (i - 1)]) * 0.5 * NX;
        const dudy = (u[(j + 1) * NX + i] - u[(j - 1) * NX + i]) * 0.5 * NY;
        vorticity[idx] = dvdx - dudy;
      }
    }

    return { u, v, speed, vorticity, conc, normSources };
  }, [baseUx, baseVy, windSpeedMs, boundaryLayerHeightM, stabilityClass, sources]);

  // Animate streamlines on horizontal CFD canvas
  useEffect(() => {
    const canvas = horizCanvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const W = canvas.width;
    const H = canvas.height;
    const cellW = W / NX;
    const cellH = H / NY;

    // Seed Lagrangian tracer particles
    const numParticles = 340;
    const particles = Array.from({ length: numParticles }, () => ({
      x: Math.random() * W,
      y: Math.random() * H,
      px: 0,
      py: 0,
      age: Math.floor(Math.random() * 90),
    }));
    particles.forEach((p) => {
      p.px = p.x;
      p.py = p.y;
    });

    const sampleField = (px: number, py: number) => {
      const gx = Math.min(NX - 1.001, Math.max(0, (px / W) * (NX - 1)));
      const gy = Math.min(NY - 1.001, Math.max(0, (py / H) * (NY - 1)));
      const i0 = Math.floor(gx);
      const j0 = Math.floor(gy);
      const tx = gx - i0;
      const ty = gy - j0;
      const idx00 = j0 * NX + i0;
      const idx10 = j0 * NX + (i0 + 1);
      const idx01 = (j0 + 1) * NX + i0;
      const idx11 = (j0 + 1) * NX + (i0 + 1);

      const ux =
        (1 - tx) * (1 - ty) * cfdGrid.u[idx00] +
        tx * (1 - ty) * cfdGrid.u[idx10] +
        (1 - tx) * ty * cfdGrid.u[idx01] +
        tx * ty * cfdGrid.u[idx11];
      const vy =
        (1 - tx) * (1 - ty) * cfdGrid.v[idx00] +
        tx * (1 - ty) * cfdGrid.v[idx10] +
        (1 - tx) * ty * cfdGrid.v[idx01] +
        tx * ty * cfdGrid.v[idx11];
      return { ux, vy };
    };

    const drawStaticBackdrop = () => {
      ctx.fillStyle = '#07111E';
      ctx.fillRect(0, 0, W, H);

      for (let j = 0; j < NY; j++) {
        for (let i = 0; i < NX; i++) {
          const idx = j * NX + i;
          if (layerMode === 'STREAMLINES_CONC') {
            const c = cfdGrid.conc[idx];
            const [r, g, b] = colorForConcentration(c);
            const alpha = Math.min(0.62, Math.max(0.08, (c - 20) / 260));
            ctx.fillStyle = `rgba(${r},${g},${b},${alpha})`;
          } else if (layerMode === 'VELOCITY_FIELD') {
            const spd = cfdGrid.speed[idx];
            const norm = Math.min(1, spd / Math.max(2, windSpeedMs * 1.25));
            const r = Math.round(14 + norm * 42);
            const g = Math.round(65 + norm * 165);
            const b = Math.round(130 + norm * 115);
            ctx.fillStyle = `rgba(${r},${g},${b},0.55)`;
          } else {
            // VORTICITY_EDDY
            const vort = cfdGrid.vorticity[idx];
            const mag = Math.min(1, Math.abs(vort) / 8);
            ctx.fillStyle =
              vort >= 0 ? `rgba(239,68,68,${0.12 + mag * 0.55})` : `rgba(56,189,248,${0.12 + mag * 0.55})`;
          }
          ctx.fillRect(i * cellW, j * cellH, Math.ceil(cellW), Math.ceil(cellH));
        }
      }

      // Draw subtle grid + urban canopy wake rings
      ctx.strokeStyle = 'rgba(148, 163, 184, 0.12)';
      ctx.lineWidth = 1;
      URBAN_WAKE_CELLS.forEach((obs) => {
        ctx.beginPath();
        ctx.arc(obs.nx * W, obs.ny * H, obs.radius * W, 0, Math.PI * 2);
        ctx.stroke();
      });

      // Velocity arrows in VELOCITY_FIELD mode
      if (layerMode === 'VELOCITY_FIELD') {
        ctx.strokeStyle = 'rgba(226, 232, 240, 0.65)';
        ctx.lineWidth = 1.1;
        for (let j = 2; j < NY - 1; j += 3) {
          for (let i = 2; i < NX - 1; i += 3) {
            const idx = j * NX + i;
            const cx = (i + 0.5) * cellW;
            const cy = (j + 0.5) * cellH;
            const scale = 6.5;
            const ex = cx + cfdGrid.u[idx] * scale;
            const ey = cy + cfdGrid.v[idx] * scale;
            ctx.beginPath();
            ctx.moveTo(cx, cy);
            ctx.lineTo(ex, ey);
            ctx.stroke();
          }
        }
      }
    };

    drawStaticBackdrop();

    let animId = 0;
    const step = () => {
      // Soft fade to create crisp streamline trails
      ctx.fillStyle = 'rgba(7, 17, 30, 0.08)';
      ctx.fillRect(0, 0, W, H);

      // Re-tint subtle field & draw sources on top
      ctx.lineWidth = 1.35;
      for (const p of particles) {
        p.px = p.x;
        p.py = p.y;
        // RK2 midpoint advection
        const k1 = sampleField(p.x, p.y);
        const midX = p.x + k1.ux * 0.8;
        const midY = p.y + k1.vy * 0.8;
        const k2 = sampleField(midX, midY);

        p.x += k2.ux * 1.45;
        p.y += k2.vy * 1.45;
        p.age += 1;

        const spd = Math.hypot(k2.ux, k2.vy);
        ctx.strokeStyle =
          spd < 1.2
            ? 'rgba(251, 191, 36, 0.85)' // slow stagnation pocket
            : 'rgba(103, 232, 249, 0.82)'; // fast advection streamline

        ctx.beginPath();
        ctx.moveTo(p.px, p.py);
        ctx.lineTo(p.x, p.y);
        ctx.stroke();

        if (p.x < 0 || p.x > W || p.y < 0 || p.y > H || p.age > 110) {
          p.x = Math.random() * W;
          p.y = Math.random() * H;
          p.px = p.x;
          p.py = p.y;
          p.age = 0;
        }
      }

      // Draw emission hotspot markers
      for (const src of cfdGrid.normSources) {
        const sx = src.nx * W;
        const sy = src.ny * H;
        const isSel = src.id === selectedSourceId;
        ctx.fillStyle = isSel ? '#38BDF8' : '#F97316';
        ctx.beginPath();
        ctx.arc(sx, sy, isSel ? 6 : 4, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = '#FFFFFF';
        ctx.lineWidth = 1.2;
        ctx.stroke();

        ctx.fillStyle = '#E2E8F0';
        ctx.font = '600 10px Inter, system-ui, sans-serif';
        ctx.fillText(src.name, sx + 8, sy + 3);
      }

      if (isPlaying) {
        animId = requestAnimationFrame(step);
      }
    };

    if (isPlaying) {
      animId = requestAnimationFrame(step);
    } else {
      // Draw static markers once
      for (const src of cfdGrid.normSources) {
        const sx = src.nx * W;
        const sy = src.ny * H;
        ctx.fillStyle = src.id === selectedSourceId ? '#38BDF8' : '#F97316';
        ctx.beginPath();
        ctx.arc(sx, sy, 5, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    return () => cancelAnimationFrame(animId);
  }, [cfdGrid, layerMode, isPlaying, particleSeed, selectedSourceId, windSpeedMs]);

  // Draw Vertical X-Z Cross-Section CFD Plume & Boundary Layer Shear
  useEffect(() => {
    const canvas = vertCanvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const W = canvas.width;
    const H = canvas.height;
    ctx.fillStyle = '#091526';
    ctx.fillRect(0, 0, W, H);

    const maxAltM = 1200;
    const padL = 48;
    const padR = 20;
    const padT = 18;
    const padB = 28;
    const plotW = W - padL - padR;
    const plotH = H - padT - padB;

    const altToY = (alt: number) => padT + plotH * (1 - Math.min(1, alt / maxAltM));

    // Boundary Layer Height cap shading
    const blhY = altToY(boundaryLayerHeightM);
    ctx.fillStyle = 'rgba(239, 68, 68, 0.12)';
    ctx.fillRect(padL, padT, plotW, Math.max(0, blhY - padT));

    ctx.strokeStyle = '#F59E0B';
    ctx.setLineDash([5, 4]);
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(padL, blhY);
    ctx.lineTo(W - padR, blhY);
    ctx.stroke();
    ctx.setLineDash([]);

    ctx.fillStyle = '#FCD34D';
    ctx.font = '600 10px monospace';
    ctx.fillText(`Mixing Layer Cap (BLH: ${Math.round(boundaryLayerHeightM)} m)`, padL + 8, Math.max(padT + 12, blhY - 6));

    // Vertical Gaussian Plume Cross-Section along downwind distance 0..15 km
    const stab = STABILITY_SIGMA[stabilityClass];
    const sourceAltM = 35;
    for (let px = 0; px < plotW; px += 4) {
      const distKm = Math.max(0.2, (px / plotW) * 15);
      const sigmaZ = Math.min(boundaryLayerHeightM * 0.65, stab.az * distKm * 1000 * 0.18 + 18);
      for (let py = 0; py < plotH; py += 4) {
        const alt = ((plotH - py) / plotH) * maxAltM;
        if (alt > boundaryLayerHeightM * 1.06) continue;
        const dz = alt - sourceAltM;
        const refl = alt + sourceAltM;
        const vertFactor =
          Math.exp(-(dz * dz) / (2 * sigmaZ * sigmaZ)) + Math.exp(-(refl * refl) / (2 * sigmaZ * sigmaZ));
        const decay = Math.exp(-distKm / (6 + windSpeedMs * 2.2));
        const concVal = 180 * vertFactor * decay;
        if (concVal < 12) continue;
        const [r, g, b] = colorForConcentration(concVal);
        ctx.fillStyle = `rgba(${r},${g},${b},${Math.min(0.75, concVal / 180)})`;
        ctx.fillRect(padL + px, padT + py, 4, 4);
      }
    }

    // Wind shear profile u(z) = u10 * (z/10)^p on left edge
    ctx.strokeStyle = '#38BDF8';
    ctx.lineWidth = 2;
    ctx.beginPath();
    for (let alt = 10; alt <= maxAltM; alt += 30) {
      const uz = windSpeedMs * Math.pow(alt / 10, stab.p);
      const x = padL + Math.min(90, uz * 14);
      const y = altToY(alt);
      if (alt === 10) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.stroke();

    // Axes & labels
    ctx.strokeStyle = '#475569';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(padL, padT);
    ctx.lineTo(padL, H - padB);
    ctx.lineTo(W - padR, H - padB);
    ctx.stroke();

    ctx.fillStyle = '#94A3B8';
    ctx.font = '10px monospace';
    [0, 300, 600, 900, 1200].forEach((alt) => {
      ctx.fillText(`${alt}m`, 6, altToY(alt) + 3);
    });
    [0, 3, 6, 9, 12, 15].forEach((km) => {
      const x = padL + (km / 15) * plotW;
      ctx.fillText(`${km} km`, x - 10, H - 10);
    });
  }, [boundaryLayerHeightM, stabilityClass, windSpeedMs]);

  const handleCanvasClick = (e: React.MouseEvent<HTMLCanvasElement>) => {
    if (!onSelectSource || !horizCanvasRef.current) return;
    const rect = horizCanvasRef.current.getBoundingClientRect();
    const cx = ((e.clientX - rect.left) / rect.width) * horizCanvasRef.current.width;
    const cy = ((e.clientY - rect.top) / rect.height) * horizCanvasRef.current.height;
    let bestId: string | null = null;
    let bestDist = 26;
    for (const src of cfdGrid.normSources) {
      const sx = src.nx * horizCanvasRef.current.width;
      const sy = src.ny * horizCanvasRef.current.height;
      const d = Math.hypot(cx - sx, cy - sy);
      if (d < bestDist) {
        bestDist = d;
        bestId = src.id;
      }
    }
    if (bestId) onSelectSource(bestId);
  };

  return (
    <div className="space-y-4">
      {/* Horizontal Eulerian CFD Canvas */}
      <div className="kulo-panel overflow-hidden border border-[#1E3A5F]/20">
        <div className="px-3.5 py-2 bg-[#0B192C] text-white flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Wind className="w-4 h-4 text-sky-400" />
            <div>
              <div className="text-xs font-bold uppercase tracking-wide">
                2D Eulerian CFD Velocity, Vorticity &amp; Plume Field (56 × 40 Delhi Domain)
              </div>
              <div className="text-[10px] text-slate-300">
                RK2 streamlines · Urban canopy drag &amp; wake curl · {STABILITY_SIGMA[stabilityClass].label}
              </div>
            </div>
          </div>

          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => setIsPlaying((p) => !p)}
              className="px-2.5 py-1 bg-[#132945] border border-slate-600 rounded-sm text-[11px] font-semibold flex items-center gap-1 hover:bg-slate-700"
            >
              {isPlaying ? <Pause className="w-3 h-3" /> : <Play className="w-3 h-3" />}
              <span>{isPlaying ? 'Pause' : 'Run'}</span>
            </button>
            <button
              type="button"
              onClick={() => setParticleSeed((s) => s + 1)}
              className="px-2 py-1 bg-[#132945] border border-slate-600 rounded-sm text-[11px] font-semibold flex items-center gap-1 hover:bg-slate-700"
            >
              <RotateCcw className="w-3 h-3" />
              <span>Reseed</span>
            </button>
          </div>
        </div>

        <div className="relative bg-[#07111E]">
          <canvas
            ref={horizCanvasRef}
            width={920}
            height={480}
            onClick={handleCanvasClick}
            className="w-full h-auto block cursor-crosshair"
          />
          <div className="px-3 py-1.5 bg-[#091526] border-t border-slate-800 text-[10px] text-slate-300 flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-3">
              <span className="flex items-center gap-1">
                <span className="w-2.5 h-2.5 rounded-full bg-cyan-300 inline-block" /> Fast Advection Streamline
              </span>
              <span className="flex items-center gap-1">
                <span className="w-2.5 h-2.5 rounded-full bg-amber-400 inline-block" /> Stagnation / Canopy Wake
              </span>
              <span className="flex items-center gap-1">
                <span className="w-2.5 h-2.5 rounded-full bg-orange-500 inline-block" /> Emission Hotspot
              </span>
            </div>
            <span className="font-mono text-slate-400">
              Domain: 28.40°–28.88°N, 76.84°–77.35°E · Wind {windSpeedKmh.toFixed(1)} km/h from {Math.round(windFromDeg)}°
            </span>
          </div>
        </div>
      </div>

      {/* Vertical X-Z Cross-Section CFD Canvas */}
      <div className="kulo-panel overflow-hidden border border-[#1E3A5F]/20">
        <div className="px-3.5 py-2 bg-[#0B192C] text-white flex flex-wrap items-center justify-between gap-2">
          <div className="text-xs font-bold uppercase tracking-wide">
            Vertical X–Z CFD Cross-Section: Boundary Layer Cap &amp; Wind Shear Profile u(z)
          </div>
          <span className="text-[10px] font-mono text-sky-300">
            BLH: {Math.round(boundaryLayerHeightM)} m · Stability {stabilityClass}
          </span>
        </div>
        <canvas ref={vertCanvasRef} width={920} height={220} className="w-full h-auto block bg-[#091526]" />
      </div>
    </div>
  );
}
