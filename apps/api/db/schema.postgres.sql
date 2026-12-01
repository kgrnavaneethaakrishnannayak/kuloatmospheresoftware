-- KULO City Air Intelligence — Production PostgreSQL + PostGIS Schema
CREATE EXTENSION IF NOT EXISTS postgis;

CREATE TABLE IF NOT EXISTS cities (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  state TEXT NOT NULL,
  country TEXT NOT NULL,
  timezone TEXT NOT NULL,
  center_lat DOUBLE PRECISION NOT NULL,
  center_lng DOUBLE PRECISION NOT NULL,
  default_zoom INTEGER NOT NULL DEFAULT 12,
  is_demo_city BOOLEAN NOT NULL DEFAULT TRUE,
  demo_disclaimer TEXT NOT NULL,
  boundary_geom GEOMETRY(MultiPolygon, 4326),
  boundary_geojson JSONB,
  configuration JSONB NOT NULL,
  population INTEGER,
  population_source TEXT,
  municipal_authority TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS wards (
  id TEXT PRIMARY KEY,
  city_id TEXT NOT NULL REFERENCES cities(id) ON DELETE CASCADE,
  ward_number TEXT NOT NULL,
  name TEXT NOT NULL,
  zone_label TEXT NOT NULL,
  jurisdiction TEXT NOT NULL DEFAULT 'MCD',
  gis_source TEXT,
  boundary_geom GEOMETRY(MultiPolygon, 4326),
  boundary_geojson JSONB NOT NULL,
  centroid_lat DOUBLE PRECISION NOT NULL,
  centroid_lng DOUBLE PRECISION NOT NULL,
  area_sq_km DOUBLE PRECISION NOT NULL,
  population INTEGER,
  population_source TEXT
);

CREATE TABLE IF NOT EXISTS buildings (
  id TEXT PRIMARY KEY,
  city_id TEXT NOT NULL REFERENCES cities(id) ON DELETE CASCADE,
  ward_id TEXT NOT NULL REFERENCES wards(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  facility_type TEXT NOT NULL,
  address TEXT NOT NULL,
  coordinates GEOMETRY(Point, 4326),
  lat DOUBLE PRECISION NOT NULL,
  lng DOUBLE PRECISION NOT NULL,
  is_public_access BOOLEAN NOT NULL DEFAULT TRUE,
  sensitivity_note TEXT,
  operating_hours TEXT,
  floors_count INTEGER NOT NULL DEFAULT 1
);

CREATE TABLE IF NOT EXISTS floors (
  id TEXT PRIMARY KEY,
  building_id TEXT NOT NULL REFERENCES buildings(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  level INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS rooms (
  id TEXT PRIMARY KEY,
  building_id TEXT NOT NULL REFERENCES buildings(id) ON DELETE CASCADE,
  floor_id TEXT REFERENCES floors(id) ON DELETE SET NULL,
  name TEXT NOT NULL,
  zone_type TEXT NOT NULL,
  capacity INTEGER,
  ventilation_type TEXT
);

CREATE TABLE IF NOT EXISTS sensors (
  id TEXT PRIMARY KEY,
  node_id TEXT NOT NULL UNIQUE,
  city_id TEXT NOT NULL REFERENCES cities(id) ON DELETE CASCADE,
  ward_id TEXT NOT NULL REFERENCES wards(id) ON DELETE CASCADE,
  building_id TEXT REFERENCES buildings(id) ON DELETE SET NULL,
  room_id TEXT REFERENCES rooms(id) ON DELETE SET NULL,
  name TEXT NOT NULL,
  sensor_type TEXT NOT NULL,
  manufacturer TEXT NOT NULL,
  model TEXT NOT NULL,
  environment_type TEXT NOT NULL,
  lat DOUBLE PRECISION NOT NULL,
  lng DOUBLE PRECISION NOT NULL,
  status TEXT NOT NULL,
  firmware TEXT NOT NULL,
  installation_date TIMESTAMPTZ NOT NULL,
  calibration_due_date TIMESTAMPTZ NOT NULL,
  last_calibration_date TIMESTAMPTZ NOT NULL,
  last_seen TIMESTAMPTZ,
  battery_pct DOUBLE PRECISION,
  power_source TEXT NOT NULL,
  data_completeness_24h DOUBLE PRECISION NOT NULL DEFAULT 100,
  uptime_7d DOUBLE PRECISION NOT NULL DEFAULT 100,
  data_source_id TEXT NOT NULL,
  data_status TEXT NOT NULL,
  supported_parameters JSONB NOT NULL,
  instrument_class TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS observations (
  id TEXT PRIMARY KEY,
  sensor_id TEXT NOT NULL REFERENCES sensors(id) ON DELETE CASCADE,
  parameter TEXT NOT NULL,
  raw_value DOUBLE PRECISION NOT NULL,
  validated_value DOUBLE PRECISION,
  unit TEXT NOT NULL,
  observed_at TIMESTAMPTZ NOT NULL,
  received_at TIMESTAMPTZ NOT NULL,
  source TEXT NOT NULL,
  quality_flag TEXT NOT NULL,
  quality_reason TEXT,
  status TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_observations_sensor_param_time
  ON observations (sensor_id, parameter, observed_at DESC);

CREATE TABLE IF NOT EXISTS alerts (
  id TEXT PRIMARY KEY,
  city_id TEXT NOT NULL REFERENCES cities(id) ON DELETE CASCADE,
  scope TEXT NOT NULL,
  entity_id TEXT NOT NULL,
  entity_name TEXT NOT NULL,
  environment_type TEXT NOT NULL,
  parameter TEXT NOT NULL,
  severity TEXT NOT NULL,
  trigger_rule TEXT NOT NULL,
  current_value DOUBLE PRECISION,
  unit TEXT,
  threshold_value DOUBLE PRECISION,
  start_time TIMESTAMPTZ NOT NULL,
  end_time TIMESTAMPTZ,
  status TEXT NOT NULL,
  assigned_user TEXT,
  resolution_notes TEXT,
  data_status TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS environmental_events (
  id TEXT PRIMARY KEY,
  city_id TEXT NOT NULL REFERENCES cities(id) ON DELETE CASCADE,
  event_type TEXT NOT NULL,
  title TEXT NOT NULL,
  spatial_scope TEXT NOT NULL,
  ward_id TEXT REFERENCES wards(id) ON DELETE SET NULL,
  building_id TEXT REFERENCES buildings(id) ON DELETE SET NULL,
  started_at TIMESTAMPTZ NOT NULL,
  ended_at TIMESTAMPTZ,
  status TEXT NOT NULL,
  severity TEXT NOT NULL,
  summary TEXT NOT NULL,
  evidence TEXT NOT NULL,
  confidence TEXT NOT NULL,
  suggested_investigation TEXT NOT NULL,
  related_sensor_ids JSONB NOT NULL,
  operator_notes TEXT NOT NULL DEFAULT '',
  resolution TEXT,
  data_status TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS interventions (
  id TEXT PRIMARY KEY,
  city_id TEXT NOT NULL REFERENCES cities(id) ON DELETE CASCADE,
  location_type TEXT NOT NULL,
  entity_id TEXT NOT NULL,
  entity_name TEXT NOT NULL,
  intervention_type TEXT NOT NULL,
  title TEXT NOT NULL,
  status TEXT NOT NULL,
  owner TEXT NOT NULL,
  scheduled_date TIMESTAMPTZ NOT NULL,
  completed_date TIMESTAMPTZ,
  before_metric_label TEXT,
  before_metric_value DOUBLE PRECISION,
  after_metric_label TEXT,
  after_metric_value DOUBLE PRECISION,
  metric_unit TEXT,
  notes TEXT NOT NULL,
  outcome TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS data_sources (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  provider TEXT NOT NULL,
  source_type TEXT NOT NULL,
  status TEXT NOT NULL,
  is_configured BOOLEAN NOT NULL DEFAULT FALSE,
  requires_key BOOLEAN NOT NULL DEFAULT FALSE,
  env_var_name TEXT,
  update_frequency_minutes INTEGER NOT NULL,
  rate_limit_note TEXT NOT NULL,
  licensing_note TEXT NOT NULL,
  last_sync_at TIMESTAMPTZ,
  last_error TEXT,
  attribution TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS threshold_rules (
  id TEXT PRIMARY KEY,
  parameter TEXT NOT NULL,
  environment_type TEXT NOT NULL,
  averaging_minutes INTEGER NOT NULL,
  advisory_value DOUBLE PRECISION NOT NULL,
  attention_value DOUBLE PRECISION NOT NULL,
  high_value DOUBLE PRECISION NOT NULL,
  critical_value DOUBLE PRECISION NOT NULL,
  unit TEXT NOT NULL,
  guidance_source TEXT NOT NULL,
  enabled BOOLEAN NOT NULL DEFAULT TRUE
);

CREATE TABLE IF NOT EXISTS users (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  email TEXT NOT NULL UNIQUE,
  role TEXT NOT NULL,
  assigned_city_id TEXT NOT NULL,
  assigned_ward_id TEXT,
  assigned_building_id TEXT
);

CREATE TABLE IF NOT EXISTS audit_logs (
  id TEXT PRIMARY KEY,
  actor_id TEXT NOT NULL,
  actor_role TEXT NOT NULL,
  action TEXT NOT NULL,
  target_type TEXT NOT NULL,
  target_id TEXT NOT NULL,
  details TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS maintenance_logs (
  id TEXT PRIMARY KEY,
  sensor_id TEXT NOT NULL REFERENCES sensors(id) ON DELETE CASCADE,
  action_type TEXT NOT NULL,
  performed_by TEXT NOT NULL,
  notes TEXT NOT NULL,
  next_due_date TIMESTAMPTZ,
  performed_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
