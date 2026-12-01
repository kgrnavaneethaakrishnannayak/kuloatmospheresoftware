import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import type { GeoJsonPolygon } from '@kulo/shared';

export interface ProcessedDelhiWardFeature {
  type: 'Feature';
  properties: {
    id: string;
    ward_number: string;
    official_ward_no: number | string;
    name: string;
    official_name_raw: string;
    jurisdiction: 'MCD' | 'NDMC' | 'DELHI_CANTONMENT';
    jurisdiction_full: string;
    zone_label: string;
    centroid_lat: number;
    centroid_lng: number;
    area_sq_km: number;
    source: string;
    source_url: string;
  };
  geometry: GeoJsonPolygon;
}

export interface DelhiGisBundle {
  wards: ProcessedDelhiWardFeature[];
  boundary: GeoJsonPolygon | null;
  zonesGeoJson: unknown | null;
}

function resolveProcessedDir(): string {
  const here = path.dirname(fileURLToPath(import.meta.url));
  const candidates = [
    path.resolve(here, '../../../../data/processed/delhi_wards'),
    path.resolve(here, '../../../data/processed/delhi_wards'),
    path.resolve(process.cwd(), 'data/processed/delhi_wards'),
    path.resolve(process.cwd(), '../../data/processed/delhi_wards'),
  ];
  for (const dir of candidates) {
    if (fs.existsSync(path.join(dir, 'delhi_all_jurisdictions_wards.geojson'))) {
      return dir;
    }
  }
  throw new Error(`Could not locate processed Delhi GIS directory in candidates: ${candidates.join(', ')}`);
}

let cachedBundle: DelhiGisBundle | null = null;

export function loadDelhiGisBundle(): DelhiGisBundle {
  if (cachedBundle) return cachedBundle;
  const dir = resolveProcessedDir();
  const wardsRaw = JSON.parse(
    fs.readFileSync(path.join(dir, 'delhi_all_jurisdictions_wards.geojson'), 'utf-8')
  ) as { features: ProcessedDelhiWardFeature[] };

  let boundary: GeoJsonPolygon | null = null;
  const boundaryPath = path.join(dir, 'delhi_boundary.geojson');
  if (fs.existsSync(boundaryPath)) {
    const bRaw = JSON.parse(fs.readFileSync(boundaryPath, 'utf-8')) as {
      features?: Array<{ geometry?: GeoJsonPolygon }>;
    };
    boundary = bRaw.features?.[0]?.geometry ?? null;
  }

  let zonesGeoJson: unknown | null = null;
  const zonesPath = path.join(dir, 'delhi_mcd_zones_12.geojson');
  if (fs.existsSync(zonesPath)) {
    zonesGeoJson = JSON.parse(fs.readFileSync(zonesPath, 'utf-8'));
  }

  cachedBundle = {
    wards: wardsRaw.features ?? [],
    boundary,
    zonesGeoJson,
  };
  return cachedBundle;
}

function pointInRing(lng: number, lat: number, ring: number[][]): boolean {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const xi = ring[i][0];
    const yi = ring[i][1];
    const xj = ring[j][0];
    const yj = ring[j][1];
    const intersect = yi > lat !== yj > lat && lng < ((xj - xi) * (lat - yi)) / (yj - yi + 1e-15) + xi;
    if (intersect) inside = !inside;
  }
  return inside;
}

function pointInPolygonCoords(lng: number, lat: number, rings: number[][][]): boolean {
  if (!rings.length || !pointInRing(lng, lat, rings[0])) return false;
  for (let i = 1; i < rings.length; i++) {
    if (pointInRing(lng, lat, rings[i])) return false;
  }
  return true;
}

export function pointInGeoJsonGeometry(lng: number, lat: number, geom: GeoJsonPolygon): boolean {
  if (geom.type === 'Polygon') {
    return pointInPolygonCoords(lng, lat, geom.coordinates as number[][][]);
  }
  if (geom.type === 'MultiPolygon') {
    const polys = geom.coordinates as number[][][][];
    return polys.some((poly) => pointInPolygonCoords(lng, lat, poly));
  }
  return false;
}

/**
 * Spatial ward containment lookup (point-in-polygon against authentic Delhi boundaries,
 * falling back to nearest ward centroid only if coordinate sits on a boundary edge).
 */
export function findContainingDelhiWard(
  lat: number,
  lng: number,
  wards: ProcessedDelhiWardFeature[]
): ProcessedDelhiWardFeature {
  for (const w of wards) {
    if (pointInGeoJsonGeometry(lng, lat, w.geometry)) {
      return w;
    }
  }
  let best = wards[0];
  let bestDist = Infinity;
  for (const w of wards) {
    const dLat = w.properties.centroid_lat - lat;
    const dLng = w.properties.centroid_lng - lng;
    const d = dLat * dLat + dLng * dLng;
    if (d < bestDist) {
      bestDist = d;
      best = w;
    }
  }
  return best;
}
