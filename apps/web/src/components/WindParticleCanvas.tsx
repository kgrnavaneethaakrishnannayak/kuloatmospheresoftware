import React, { useEffect, useRef } from 'react';
import type { Map as MapLibreMap } from 'maplibre-gl';

export interface WindParticleVector {
  row: number;
  col: number;
  lat: number;
  lng: number;
  windSpeedKmh: number;
  windDirectionDeg: number;
}

interface WindParticleCanvasProps {
  map: MapLibreMap | null;
  enabled: boolean;
  vectors: WindParticleVector[];
  density?: number; // 100..600
  speedMultiplier?: number; // 0.5..2.5
  opacity?: number; // 0.2..1
}

interface Particle {
  lat: number;
  lng: number;
  age: number;
  maxAge: number;
  prevX: number | null;
  prevY: number | null;
}

const BOUNDS = { minLat: 28.4, maxLat: 28.88, minLng: 76.84, maxLng: 77.35 };

function sampleWindAt(
  lat: number,
  lng: number,
  vectors: WindParticleVector[]
): { uEast: number; vNorth: number; speedKmh: number } {
  if (vectors.length === 0) return { uEast: 0, vNorth: 0, speedKmh: 0 };

  // Inverse-distance weighting over the 4x4 meteorological grid
  let wSum = 0;
  let uSum = 0;
  let vSum = 0;
  let sSum = 0;

  for (const vec of vectors) {
    const dLat = lat - vec.lat;
    const dLng = lng - vec.lng;
    const d2 = dLat * dLat + dLng * dLng + 1e-6;
    const w = 1 / d2;
    // Meteorological windDirectionDeg = direction wind blows FROM; downwind = +180 deg
    const toRad = ((vec.windDirectionDeg + 180) * Math.PI) / 180;
    const u = Math.sin(toRad) * vec.windSpeedKmh;
    const v = Math.cos(toRad) * vec.windSpeedKmh;
    wSum += w;
    uSum += w * u;
    vSum += w * v;
    sSum += w * vec.windSpeedKmh;
  }

  return {
    uEast: uSum / wSum,
    vNorth: vSum / wSum,
    speedKmh: sSum / wSum,
  };
}

function randomParticle(): Particle {
  return {
    lat: BOUNDS.minLat + Math.random() * (BOUNDS.maxLat - BOUNDS.minLat),
    lng: BOUNDS.minLng + Math.random() * (BOUNDS.maxLng - BOUNDS.minLng),
    age: Math.floor(Math.random() * 70),
    maxAge: 65 + Math.floor(Math.random() * 55),
    prevX: null,
    prevY: null,
  };
}

export function WindParticleCanvas({
  map,
  enabled,
  vectors,
  density = 280,
  speedMultiplier = 1,
  opacity = 0.85,
}: WindParticleCanvasProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const vectorsRef = useRef(vectors);
  vectorsRef.current = vectors;
  const optsRef = useRef({ density, speedMultiplier, opacity });
  optsRef.current = { density, speedMultiplier, opacity };

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || !map || !enabled || vectors.length === 0) {
      if (canvas) {
        const ctx = canvas.getContext('2d');
        ctx?.clearRect(0, 0, canvas.width, canvas.height);
      }
      return;
    }

    const reducedMotion = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    if (reducedMotion) return;

    const particles: Particle[] = Array.from({ length: density }, () => randomParticle());
    let rafId = 0;

    const resize = () => {
      const parent = canvas.parentElement;
      if (!parent) return;
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      canvas.width = Math.floor(parent.clientWidth * dpr);
      canvas.height = Math.floor(parent.clientHeight * dpr);
      canvas.style.width = `${parent.clientWidth}px`;
      canvas.style.height = `${parent.clientHeight}px`;
    };
    resize();

    const resetTrails = () => {
      for (const p of particles) {
        p.prevX = null;
        p.prevY = null;
      }
    };
    map.on('move', resetTrails);
    map.on('resize', resize);

    const step = () => {
      const ctx = canvas.getContext('2d');
      if (!ctx) return;
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const w = canvas.width;
      const h = canvas.height;
      const { speedMultiplier: mult, opacity: op, density: targetCount } = optsRef.current;

      while (particles.length < targetCount) particles.push(randomParticle());
      if (particles.length > targetCount) particles.length = targetCount;

      // Subtle fade trail
      ctx.globalCompositeOperation = 'destination-in';
      ctx.fillStyle = 'rgba(0, 0, 0, 0.88)';
      ctx.fillRect(0, 0, w, h);
      ctx.globalCompositeOperation = 'source-over';

      ctx.lineCap = 'round';

      for (let i = 0; i < particles.length; i++) {
        const p = particles[i];
        p.age++;
        if (p.age > p.maxAge) {
          particles[i] = randomParticle();
          continue;
        }

        const { uEast, vNorth, speedKmh } = sampleWindAt(p.lat, p.lng, vectorsRef.current);
        // Scale physical speed (km/h) to subtle geographic step per frame
        const geoScale = 0.00018 * mult;
        p.lng += uEast * geoScale;
        p.lat += vNorth * geoScale;

        if (
          p.lat < BOUNDS.minLat ||
          p.lat > BOUNDS.maxLat ||
          p.lng < BOUNDS.minLng ||
          p.lng > BOUNDS.maxLng
        ) {
          particles[i] = randomParticle();
          continue;
        }

        const pt = map.project([p.lng, p.lat]);
        const sx = pt.x * dpr;
        const sy = pt.y * dpr;

        if (p.prevX !== null && p.prevY !== null) {
          const dx = sx - p.prevX;
          const dy = sy - p.prevY;
          if (dx * dx + dy * dy < 1600) {
            ctx.beginPath();
            ctx.moveTo(p.prevX, p.prevY);
            ctx.lineTo(sx, sy);
            ctx.lineWidth = (speedKmh >= 10 ? 1.8 : 1.3) * dpr;
            ctx.strokeStyle =
              speedKmh >= 12
                ? `rgba(217, 119, 6, ${op})`
                : speedKmh >= 6
                ? `rgba(2, 132, 199, ${op})`
                : `rgba(13, 148, 136, ${op})`;
            ctx.stroke();
          }
        }
        p.prevX = sx;
        p.prevY = sy;
      }

      rafId = requestAnimationFrame(step);
    };

    rafId = requestAnimationFrame(step);

    return () => {
      cancelAnimationFrame(rafId);
      map.off('move', resetTrails);
      map.off('resize', resize);
    };
  }, [map, enabled, vectors.length, density]);

  return (
    <canvas
      ref={canvasRef}
      className="pointer-events-none absolute inset-0 z-10"
      aria-hidden="true"
    />
  );
}
