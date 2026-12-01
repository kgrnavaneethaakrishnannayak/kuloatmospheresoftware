#!/usr/bin/env node
/**
 * Standalone Delhi GIS Import Script
 * Imports validated Delhi 2022 MCD 250 wards + NDMC (9) + Delhi Cantonment (8)
 * into SQLite (data/kulo.db or DATABASE_PATH) without inventing geometries.
 *
 * Usage: node scripts/import_delhi_gis.mjs [dbPath]
 */
import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';

const root = path.resolve(import.meta.dirname, '..');
const dbPath = process.argv[2] || process.env.DATABASE_PATH || path.join(root, 'apps/api/data/kulo.db');
const wardsPath = path.join(root, 'data/processed/delhi_wards/delhi_all_jurisdictions_wards.geojson');
const boundaryPath = path.join(root, 'data/processed/delhi_wards/delhi_boundary.geojson');

if (!fs.existsSync(wardsPath)) {
  console.error('Processed Delhi GIS file missing:', wardsPath);
  process.exit(1);
}

const wardsFc = JSON.parse(fs.readFileSync(wardsPath, 'utf-8'));
const boundaryFc = JSON.parse(fs.readFileSync(boundaryPath, 'utf-8'));

const db = new DatabaseSync(dbPath);
db.exec('PRAGMA foreign_keys = ON;');

const cols = new Set(db.prepare('PRAGMA table_info(wards)').all().map((c) => c.name));
if (!cols.has('jurisdiction')) db.exec("ALTER TABLE wards ADD COLUMN jurisdiction TEXT NOT NULL DEFAULT 'MCD';");
if (!cols.has('gis_source')) db.exec('ALTER TABLE wards ADD COLUMN gis_source TEXT;');

db.prepare('UPDATE cities SET boundary_geojson = ? WHERE id = ?').run(
  JSON.stringify(boundaryFc.features[0].geometry),
  'city-delhi'
);

const upsert = db.prepare(`
  INSERT INTO wards (
    id, city_id, ward_number, name, zone_label, jurisdiction, gis_source,
    boundary_geojson, centroid_lat, centroid_lng, area_sq_km, population, population_source
  ) VALUES (?, 'city-delhi', ?, ?, ?, ?, ?, ?, ?, ?, ?, NULL, NULL)
  ON CONFLICT(id) DO UPDATE SET
    ward_number = excluded.ward_number,
    name = excluded.name,
    zone_label = excluded.zone_label,
    jurisdiction = excluded.jurisdiction,
    gis_source = excluded.gis_source,
    boundary_geojson = excluded.boundary_geojson,
    centroid_lat = excluded.centroid_lat,
    centroid_lng = excluded.centroid_lng,
    area_sq_km = excluded.area_sq_km
`);

db.exec('BEGIN');
for (const f of wardsFc.features) {
  const p = f.properties;
  upsert.run(
    p.id,
    p.ward_number,
    p.name,
    p.zone_label,
    p.jurisdiction,
    p.source,
    JSON.stringify(f.geometry),
    p.centroid_lat,
    p.centroid_lng,
    p.area_sq_km
  );
}
db.exec('COMMIT');

const summary = db
  .prepare("SELECT jurisdiction, COUNT(*) as count FROM wards WHERE city_id = 'city-delhi' GROUP BY jurisdiction")
  .all();
console.log('Imported Delhi GIS layers into', dbPath, summary);
db.close();
