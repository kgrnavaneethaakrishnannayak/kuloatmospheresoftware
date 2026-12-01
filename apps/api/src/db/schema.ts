import { DatabaseSync } from 'node:sqlite';
import fs from 'node:fs';
import path from 'node:path';

export function createDatabase(dbPath: string): DatabaseSync {
  if (dbPath !== ':memory:') {
    const dir = path.dirname(dbPath);
    if (!fs.existsSync(dir)) {
      fs.mkdirSync(dir, { recursive: true });
    }
  }

  const db = new DatabaseSync(dbPath);
  db.exec('PRAGMA journal_mode = WAL;');
  db.exec('PRAGMA foreign_keys = ON;');

  db.exec(`
    CREATE TABLE IF NOT EXISTS cities (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      state TEXT NOT NULL,
      country TEXT NOT NULL,
      timezone TEXT NOT NULL,
      center_lat REAL NOT NULL,
      center_lng REAL NOT NULL,
      default_zoom INTEGER NOT NULL DEFAULT 12,
      is_demo_city INTEGER NOT NULL DEFAULT 1,
      demo_disclaimer TEXT NOT NULL,
      boundary_geojson TEXT,
      supported_parameters TEXT NOT NULL,
      freshness_rules TEXT NOT NULL,
      population INTEGER,
      population_source TEXT,
      municipal_authority TEXT
    );

    CREATE TABLE IF NOT EXISTS wards (
      id TEXT PRIMARY KEY,
      city_id TEXT NOT NULL REFERENCES cities(id) ON DELETE CASCADE,
      ward_number TEXT NOT NULL,
      name TEXT NOT NULL,
      zone_label TEXT NOT NULL,
      jurisdiction TEXT NOT NULL DEFAULT 'MCD',
      gis_source TEXT,
      boundary_geojson TEXT NOT NULL,
      centroid_lat REAL NOT NULL,
      centroid_lng REAL NOT NULL,
      area_sq_km REAL NOT NULL,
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
      lat REAL NOT NULL,
      lng REAL NOT NULL,
      is_public_access INTEGER NOT NULL DEFAULT 1,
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
      lat REAL NOT NULL,
      lng REAL NOT NULL,
      status TEXT NOT NULL,
      firmware TEXT NOT NULL,
      installation_date TEXT NOT NULL,
      calibration_due_date TEXT NOT NULL,
      last_calibration_date TEXT NOT NULL,
      last_seen TEXT,
      battery_pct REAL,
      power_source TEXT NOT NULL,
      data_completeness_24h REAL NOT NULL DEFAULT 100,
      uptime_7d REAL NOT NULL DEFAULT 100,
      data_source_id TEXT NOT NULL,
      data_status TEXT NOT NULL,
      deployment_type TEXT NOT NULL DEFAULT 'DEPLOYED_DEMO',
      integration_protocol TEXT NOT NULL DEFAULT 'DEMO_SIMULATOR',
      supported_parameters TEXT NOT NULL,
      instrument_class TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS sensor_parameters (
      id TEXT PRIMARY KEY,
      sensor_id TEXT NOT NULL REFERENCES sensors(id) ON DELETE CASCADE,
      parameter TEXT NOT NULL,
      unit TEXT NOT NULL,
      min_range REAL NOT NULL,
      max_range REAL NOT NULL,
      accuracy_spec TEXT NOT NULL,
      calibration_offset REAL NOT NULL DEFAULT 0
    );

    CREATE TABLE IF NOT EXISTS observations (
      id TEXT PRIMARY KEY,
      sensor_id TEXT NOT NULL REFERENCES sensors(id) ON DELETE CASCADE,
      parameter TEXT NOT NULL,
      raw_value REAL NOT NULL,
      validated_value REAL,
      unit TEXT NOT NULL,
      observed_at TEXT NOT NULL,
      received_at TEXT NOT NULL,
      source TEXT NOT NULL,
      quality_flag TEXT NOT NULL,
      quality_reason TEXT,
      status TEXT NOT NULL
    );

    CREATE INDEX IF NOT EXISTS idx_obs_sensor_param_time
      ON observations (sensor_id, parameter, observed_at DESC);
    CREATE INDEX IF NOT EXISTS idx_obs_param_time
      ON observations (parameter, observed_at DESC);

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
      current_value REAL,
      unit TEXT,
      threshold_value REAL,
      start_time TEXT NOT NULL,
      end_time TEXT,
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
      started_at TEXT NOT NULL,
      ended_at TEXT,
      status TEXT NOT NULL,
      severity TEXT NOT NULL,
      summary TEXT NOT NULL,
      evidence TEXT NOT NULL,
      confidence TEXT NOT NULL,
      suggested_investigation TEXT NOT NULL,
      related_sensor_ids TEXT NOT NULL,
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
      scheduled_date TEXT NOT NULL,
      completed_date TEXT,
      before_metric_label TEXT,
      before_metric_value REAL,
      after_metric_label TEXT,
      after_metric_value REAL,
      metric_unit TEXT,
      notes TEXT NOT NULL,
      outcome TEXT NOT NULL,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS data_sources (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      provider TEXT NOT NULL,
      source_type TEXT NOT NULL,
      status TEXT NOT NULL,
      is_configured INTEGER NOT NULL DEFAULT 0,
      requires_key INTEGER NOT NULL DEFAULT 0,
      env_var_name TEXT,
      update_frequency_minutes INTEGER NOT NULL,
      rate_limit_note TEXT NOT NULL,
      licensing_note TEXT NOT NULL,
      last_sync_at TEXT,
      last_error TEXT,
      attribution TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS threshold_rules (
      id TEXT PRIMARY KEY,
      parameter TEXT NOT NULL,
      environment_type TEXT NOT NULL,
      averaging_minutes INTEGER NOT NULL,
      advisory_value REAL NOT NULL,
      attention_value REAL NOT NULL,
      high_value REAL NOT NULL,
      critical_value REAL NOT NULL,
      unit TEXT NOT NULL,
      guidance_source TEXT NOT NULL,
      enabled INTEGER NOT NULL DEFAULT 1
    );

    CREATE TABLE IF NOT EXISTS organisations (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      organisation_type TEXT NOT NULL,
      city_id TEXT NOT NULL REFERENCES cities(id) ON DELETE CASCADE,
      status TEXT NOT NULL DEFAULT 'VERIFIED',
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS users (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      email TEXT NOT NULL UNIQUE,
      password_hash TEXT,
      role TEXT NOT NULL,
      organisation_id TEXT REFERENCES organisations(id) ON DELETE SET NULL,
      account_status TEXT NOT NULL DEFAULT 'ACTIVE',
      assigned_city_id TEXT NOT NULL,
      assigned_zone_label TEXT,
      assigned_ward_id TEXT,
      assigned_building_id TEXT,
      mfa_enabled INTEGER NOT NULL DEFAULT 0,
      mfa_secret TEXT,
      created_at TEXT,
      last_login_at TEXT
    );

    CREATE TABLE IF NOT EXISTS geographic_assignments (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      scope_type TEXT NOT NULL,
      scope_id TEXT NOT NULL,
      access_level TEXT NOT NULL DEFAULT 'READ',
      assigned_by TEXT,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS sessions (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      token_hash TEXT NOT NULL UNIQUE,
      remember_me INTEGER NOT NULL DEFAULT 0,
      expires_at TEXT NOT NULL,
      revoked_at TEXT,
      ip_address TEXT,
      user_agent TEXT,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS auth_tokens (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      token_type TEXT NOT NULL,
      token_hash TEXT NOT NULL UNIQUE,
      expires_at TEXT NOT NULL,
      used_at TEXT,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS login_attempts (
      id TEXT PRIMARY KEY,
      email TEXT NOT NULL,
      ip_address TEXT,
      success INTEGER NOT NULL,
      reason TEXT,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS audit_logs (
      id TEXT PRIMARY KEY,
      actor_id TEXT NOT NULL,
      actor_role TEXT NOT NULL,
      action TEXT NOT NULL,
      target_type TEXT NOT NULL,
      target_id TEXT NOT NULL,
      details TEXT NOT NULL,
      ip_address TEXT,
      outcome TEXT NOT NULL DEFAULT 'SUCCESS',
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS maintenance_logs (
      id TEXT PRIMARY KEY,
      sensor_id TEXT NOT NULL REFERENCES sensors(id) ON DELETE CASCADE,
      action_type TEXT NOT NULL,
      performed_by TEXT NOT NULL,
      notes TEXT NOT NULL,
      next_due_date TEXT,
      performed_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS notification_channels (
      id TEXT PRIMARY KEY,
      city_id TEXT NOT NULL REFERENCES cities(id) ON DELETE CASCADE,
      name TEXT NOT NULL,
      channel_type TEXT NOT NULL,
      endpoint_url TEXT NOT NULL,
      min_severity TEXT NOT NULL DEFAULT 'ATTENTION',
      enabled INTEGER NOT NULL DEFAULT 1,
      last_dispatched_at TEXT,
      last_status TEXT,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS ward_inventory (
      ward_id TEXT PRIMARY KEY REFERENCES wards(id) ON DELETE CASCADE,
      total_houses INTEGER NOT NULL,
      planned_houses INTEGER NOT NULL,
      apartments_flats INTEGER NOT NULL,
      informal_settlements INTEGER NOT NULL,
      commercial_units INTEGER NOT NULL,
      total_parks INTEGER NOT NULL,
      green_cover_pct REAL NOT NULL,
      green_area_sq_km REAL NOT NULL,
      schools_count INTEGER NOT NULL,
      hospitals_count INTEGER NOT NULL,
      markets_count INTEGER NOT NULL,
      waterbodies_count INTEGER NOT NULL,
      data_classification TEXT NOT NULL DEFAULT 'DEMONSTRATION'
    );

    CREATE TABLE IF NOT EXISTS ward_parks (
      id TEXT PRIMARY KEY,
      ward_id TEXT NOT NULL REFERENCES wards(id) ON DELETE CASCADE,
      name TEXT NOT NULL,
      park_type TEXT NOT NULL,
      area_hectares REAL NOT NULL,
      tree_canopy_pct REAL NOT NULL,
      lat REAL,
      lng REAL
    );

    CREATE INDEX IF NOT EXISTS idx_geo_assign_user ON geographic_assignments(user_id);
    CREATE INDEX IF NOT EXISTS idx_sessions_user ON sessions(user_id);
    CREATE INDEX IF NOT EXISTS idx_login_attempts_email ON login_attempts(email, created_at);
  `);

  // Safe migrations for existing SQLite databases
  const ensureCol = (table: string, col: string, ddl: string) => {
    const cols = db.prepare(`PRAGMA table_info(${table})`).all() as Array<{ name: string }>;
    if (!cols.some((c) => c.name === col)) {
      db.exec(`ALTER TABLE ${table} ADD COLUMN ${ddl};`);
    }
  };

  ensureCol('wards', 'jurisdiction', "jurisdiction TEXT NOT NULL DEFAULT 'MCD'");
  ensureCol('wards', 'gis_source', 'gis_source TEXT');

  ensureCol('buildings', 'organisation_id', 'organisation_id TEXT');
  ensureCol('buildings', 'status', "status TEXT NOT NULL DEFAULT 'ACTIVE'");
  ensureCol('sensors', 'organisation_id', 'organisation_id TEXT');
  ensureCol('sensors', 'deployment_type', "deployment_type TEXT NOT NULL DEFAULT 'DEPLOYED_DEMO'");
  ensureCol('sensors', 'integration_protocol', "integration_protocol TEXT NOT NULL DEFAULT 'DEMO_SIMULATOR'");

  ensureCol('users', 'password_hash', 'password_hash TEXT');
  ensureCol('users', 'organisation_id', 'organisation_id TEXT');
  ensureCol('users', 'account_status', "account_status TEXT NOT NULL DEFAULT 'ACTIVE'");
  ensureCol('users', 'assigned_zone_label', 'assigned_zone_label TEXT');
  ensureCol('users', 'mfa_enabled', 'mfa_enabled INTEGER NOT NULL DEFAULT 0');
  ensureCol('users', 'mfa_secret', 'mfa_secret TEXT');
  ensureCol('users', 'created_at', 'created_at TEXT');
  ensureCol('users', 'last_login_at', 'last_login_at TEXT');

  ensureCol('audit_logs', 'ip_address', 'ip_address TEXT');
  ensureCol('audit_logs', 'outcome', "outcome TEXT NOT NULL DEFAULT 'SUCCESS'");

  return db;
}
