import type { DatabaseSync } from 'node:sqlite';
import { DEFAULT_THRESHOLDS, PARAMETER_CATALOG, type ParameterCode } from '@kulo/shared';
import { findContainingDelhiWard, loadDelhiGisBundle } from './delhiGisLoader.js';
import { hashPassword } from '../services/auth.js';

function pseudoRandom(seed: number): () => number {
  let s = seed % 2147483647;
  if (s <= 0) s += 2147483646;
  return () => {
    s = (s * 16807) % 2147483647;
    return (s - 1) / 2147483646;
  };
}

export function seedDemoDatabase(db: DatabaseSync, now = new Date()): void {
  const delhiExists = db.prepare("SELECT COUNT(*) as cnt FROM cities WHERE id = 'city-delhi'").get() as { cnt: number };
  if (delhiExists.cnt > 0) {
    seedMaintenanceIfEmpty(db, now);
    seedIdentityAndScopesIfNeeded(db, now);
    seedAllWardDemoCoverageIfNeeded(db, now);
    seedWardInventoryAndParksIfNeeded(db);
    refreshStaleDemoTelemetry(db, now);
    return;
  }

  // Upgrade legacy Veridian-only seed databases cleanly to Delhi
  const anyCity = db.prepare('SELECT COUNT(*) as cnt FROM cities').get() as { cnt: number };
  if (anyCity.cnt > 0) {
    db.exec('BEGIN');
    try {
      db.exec(`
        DELETE FROM audit_logs;
        DELETE FROM maintenance_logs;
        DELETE FROM observations;
        DELETE FROM alerts;
        DELETE FROM environmental_events;
        DELETE FROM interventions;
        DELETE FROM sensor_parameters;
        DELETE FROM sensors;
        DELETE FROM rooms;
        DELETE FROM floors;
        DELETE FROM buildings;
        DELETE FROM wards;
        DELETE FROM cities;
        DELETE FROM users;
        DELETE FROM data_sources;
        DELETE FROM threshold_rules;
      `);
      db.exec('COMMIT');
    } catch (err) {
      db.exec('ROLLBACK');
      throw err;
    }
  }

  const cityId = 'city-delhi';
  const baseLat = 28.6139;
  const baseLng = 77.209;
  const gis = loadDelhiGisBundle();

  const insertCity = db.prepare(`
    INSERT INTO cities (
      id, name, state, country, timezone, center_lat, center_lng, default_zoom,
      is_demo_city, demo_disclaimer, boundary_geojson, supported_parameters, freshness_rules,
      population, population_source, municipal_authority
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);

  const supportedParams: ParameterCode[] = [
    'PM1_0', 'PM2_5', 'PM10', 'CO2', 'NO2', 'CO', 'O3', 'SO2', 'VOC',
    'TEMPERATURE', 'HUMIDITY', 'PRESSURE', 'WIND_SPEED', 'WIND_DIRECTION', 'RAINFALL',
  ];
  const freshnessRules = {
    freshMinutes: 15,
    delayedMinutes: 35,
    staleMinutes: 90,
    offlineMinutes: 180,
  };

  insertCity.run(
    cityId,
    'Delhi (NCT)',
    'Delhi',
    'India',
    'Asia/Kolkata',
    baseLat,
    baseLng,
    11,
    1,
    'DEMO DATA â€” NOT LIVE MEASUREMENTS. Authentic 2022 MCD 250-ward + NDMC + Delhi Cantonment GIS boundaries paired with simulated KULO stations and demo public buildings.',
    gis.boundary ? JSON.stringify(gis.boundary) : null,
    JSON.stringify(supportedParams),
    JSON.stringify(freshnessRules),
    16787941,
    'Census of India 2011 (NCT of Delhi aggregate; ward-level census mapping pending SEC Annexure-1 reconciliation)',
    'Municipal Corporation of Delhi (MCD) Â· NDMC Â· Delhi Cantonment Board'
  );

  // Import all 267 authentic Delhi wards (250 MCD 2022 + 9 NDMC + 8 Delhi Cantonment)
  const insertWard = db.prepare(`
    INSERT INTO wards (
      id, city_id, ward_number, name, zone_label, jurisdiction, gis_source,
      boundary_geojson, centroid_lat, centroid_lng, area_sq_km, population, population_source
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);

  db.exec('BEGIN');
  try {
    for (const f of gis.wards) {
      const p = f.properties;
      insertWard.run(
        p.id,
        cityId,
        p.ward_number,
        p.name,
        p.zone_label,
        p.jurisdiction,
        p.source,
        JSON.stringify(f.geometry),
        p.centroid_lat,
        p.centroid_lng,
        p.area_sq_km,
        null,
        'Ward census mapping pending SEC 2022 Annexure-1 table import'
      );
    }
    db.exec('COMMIT');
  } catch (err) {
    db.exec('ROLLBACK');
    throw err;
  }

  // Demo Public Buildings placed at real Delhi coordinates and assigned to true containing wards
  const buildingDefs = [
    { id: 'bldg-01', name: 'MCD Pratibha Vidyalaya, Laxmi Nagar (Demo)', type: 'SCHOOL', addr: 'Block G, Laxmi Nagar, East Delhi 110092', lat: 28.6335, lng: 77.2782, hours: '07:30â€“16:30', floors: 3, publicAccess: 1 },
    { id: 'bldg-02', name: 'Shahdara District Poly-Clinic (Demo)', type: 'HOSPITAL', addr: 'GTB Enclave, Dilshad Garden, Delhi 110095', lat: 28.6838, lng: 77.3105, hours: '24 Hours', floors: 2, publicAccess: 1 },
    { id: 'bldg-03', name: 'MCD Civic Centre Operations Wing (Demo)', type: 'MUNICIPAL_OFFICE', addr: 'JLN Marg, Minto Road, New Delhi 110002', lat: 28.6415, lng: 77.2325, hours: '09:00â€“18:00', floors: 4, publicAccess: 0 },
    { id: 'bldg-04', name: 'R.K. Puram Sector 5 Public Library (Demo)', type: 'LIBRARY', addr: 'Sector 5, R.K. Puram, New Delhi 110022', lat: 28.5658, lng: 77.1808, hours: '09:00â€“20:00', floors: 2, publicAccess: 1 },
    { id: 'bldg-05', name: 'Sarvodaya Bal Vidyalaya, Karol Bagh (Demo)', type: 'SCHOOL', addr: 'Ajmal Khan Road, Karol Bagh, New Delhi 110005', lat: 28.6515, lng: 77.1912, hours: '08:00â€“17:00', floors: 3, publicAccess: 1 },
    { id: 'bldg-06', name: 'Dwarka Sector 10 Community Centre (Demo)', type: 'COMMUNITY_FACILITY', addr: 'Sector 10, Dwarka, New Delhi 110075', lat: 28.5818, lng: 77.061, hours: '07:00â€“21:00', floors: 2, publicAccess: 1 },
    { id: 'bldg-07', name: 'NDMC Palika Kendra Public Annex (Demo)', type: 'GOVERNMENT_BUILDING', addr: 'Sansad Marg, Connaught Place, New Delhi 110001', lat: 28.6275, lng: 77.2155, hours: '09:00â€“18:00', floors: 3, publicAccess: 0 },
    { id: 'bldg-08', name: 'Okhla Industrial Health Dispensary (Demo)', type: 'HOSPITAL', addr: 'Phase II, Okhla Industrial Area, New Delhi 110020', lat: 28.5322, lng: 77.2748, hours: '08:00â€“20:00', floors: 2, publicAccess: 1 },
    { id: 'bldg-09', name: 'Delhi Cantt General Hospital OPD (Demo)', type: 'HOSPITAL', addr: 'Sadar Bazaar Rd, Delhi Cantonment 110010', lat: 28.5945, lng: 77.133, hours: '24 Hours', floors: 2, publicAccess: 1 },
    { id: 'bldg-10', name: 'Rohini Sector 7 Municipal School (Demo)', type: 'SCHOOL', addr: 'Sector 7, Rohini, Delhi 110085', lat: 28.714, lng: 77.1172, hours: '07:30â€“16:00', floors: 2, publicAccess: 1 },
  ];

  const insertBldg = db.prepare(`
    INSERT INTO buildings (
      id, city_id, ward_id, name, facility_type, address, lat, lng,
      is_public_access, sensitivity_note, operating_hours, floors_count
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);
  const insertFloor = db.prepare('INSERT INTO floors (id, building_id, name, level) VALUES (?, ?, ?, ?)');
  const insertRoom = db.prepare('INSERT INTO rooms (id, building_id, floor_id, name, zone_type, capacity, ventilation_type) VALUES (?, ?, ?, ?, ?, ?, ?)');

  const roomDefs: Array<{ id: string; bldgId: string; wardId: string; name: string; zoneType: string; co2Bias: number; pmBias: number; lat: number; lng: number }> = [];
  const buildingWardMap = new Map<string, string>();

  buildingDefs.forEach((b) => {
    const containingWard = findContainingDelhiWard(b.lat, b.lng, gis.wards);
    const wardId = containingWard.properties.id;
    buildingWardMap.set(b.id, wardId);

    insertBldg.run(
      b.id,
      cityId,
      wardId,
      b.name,
      b.type,
      b.addr,
      b.lat,
      b.lng,
      b.publicAccess,
      b.publicAccess === 0 ? 'Administrative facility â€” detailed room diagnostics restricted to authorized staff.' : null,
      b.hours,
      b.floors
    );

    const f1 = `${b.id}-f1`;
    const f2 = `${b.id}-f2`;
    insertFloor.run(f1, b.id, 'Ground Floor', 0);
    insertFloor.run(f2, b.id, 'First Floor', 1);

    const bRooms =
      b.type === 'SCHOOL'
        ? [
            { suffix: 'r1', floor: f1, name: 'Class 6-A', zone: 'Classroom', cap: 38, vent: 'Natural + Ceiling Fans', co2Bias: b.id === 'bldg-01' ? 1380 : 960, pmBias: b.id === 'bldg-05' ? 42 : 28 },
            { suffix: 'r2', floor: f2, name: 'Computer & Science Lab', zone: 'Laboratory', cap: 28, vent: 'Split AC (Recirculating)', co2Bias: b.id === 'bldg-01' ? 1160 : 890, pmBias: 24 },
            { suffix: 'r3', floor: f1, name: 'Assembly Hall', zone: 'Common Hall', cap: 160, vent: 'Mechanical Exhaust', co2Bias: 740, pmBias: 27 },
          ]
        : b.type === 'HOSPITAL'
        ? [
            { suffix: 'r1', floor: f1, name: 'OPD Waiting Hall', zone: 'Waiting Area', cap: 55, vent: 'HVAC + Portable HEPA', co2Bias: 910, pmBias: b.id === 'bldg-02' ? 38 : 22 },
            { suffix: 'r2', floor: f2, name: 'Pediatric Consultation Ward', zone: 'Clinical Room', cap: 18, vent: 'Filtered Mechanical HVAC', co2Bias: 660, pmBias: 15 },
          ]
        : [
            { suffix: 'r1', floor: f1, name: 'Public Service Lobby', zone: 'Public Lobby', cap: 42, vent: 'Central HVAC', co2Bias: 780, pmBias: b.id === 'bldg-03' ? 19 : 21 },
            { suffix: 'r2', floor: f2, name: 'Reading / Operations Room', zone: 'Work Zone', cap: 24, vent: 'Mixed Mode', co2Bias: 850, pmBias: 20 },
          ];

    bRooms.forEach((rm) => {
      const rmId = `${b.id}-${rm.suffix}`;
      insertRoom.run(rmId, b.id, rm.floor, rm.name, rm.zone, rm.cap, rm.vent);
      roomDefs.push({
        id: rmId,
        bldgId: b.id,
        wardId,
        name: `${b.name} â€” ${rm.name}`,
        zoneType: rm.zone,
        co2Bias: rm.co2Bias,
        pmBias: rm.pmBias,
        lat: b.lat,
        lng: b.lng,
      });
    });
  });

  // Data Sources
  const insertDataSource = db.prepare(`
    INSERT INTO data_sources (
      id, name, provider, source_type, status, is_configured, requires_key,
      env_var_name, update_frequency_minutes, rate_limit_note, licensing_note,
      last_sync_at, last_error, attribution
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);

  const nowIso = now.toISOString();
  insertDataSource.run(
    'src-demo-sim',
    'KULO Demo Simulation Engine (Delhi)',
    'KULO Built-in Simulator',
    'DEMO_SIMULATOR',
    'DEMO',
    1,
    0,
    'DEMO_MODE',
    5,
    'Local synthetic generator â€” no external quota',
    'Synthetic evaluation telemetry placed on verified Delhi ward geometries; never presented as live measurements.',
    nowIso,
    null,
    'DEMO DATA â€” Synthetic Simulation'
  );
  insertDataSource.run(
    'src-open-meteo',
    'Open-Meteo Weather Forecast & Current Conditions (Delhi)',
    'Open-Meteo API',
    'PUBLIC_WEATHER_API',
    'LIVE',
    1,
    0,
    'ENABLE_LIVE_WEATHER',
    15,
    'Non-commercial open access fair-use limit (<10,000 req/day)',
    'CC BY 4.0 Open-Meteo.com; meteorological context only for Delhi (28.6139, 77.2090).',
    null,
    null,
    'Weather data by Open-Meteo.com (CC BY 4.0)'
  );
  insertDataSource.run(
    'src-openaq',
    'OpenAQ Global Air Quality API v3',
    'OpenAQ',
    'PUBLIC_AQ_API',
    'UNAVAILABLE',
    0,
    1,
    'OPENAQ_API_KEY',
    15,
    'Requires registered API key; standard tier rate limits apply',
    'Open data licensing varies by upstream station provider.',
    null,
    'OPENAQ_API_KEY not configured in environment.',
    'OpenAQ Community Air Quality Network'
  );
  insertDataSource.run(
    'src-cpcb',
    'CPCB / DPCC Government Reference AQ Feed (data.gov.in)',
    'Central Pollution Control Board / Open Govt Data India',
    'GOVT_AQ_API',
    'UNAVAILABLE',
    0,
    1,
    'CPCB_API_KEY',
    60,
    'Authorized data.gov.in resource 3b01bcb8-0b14-4abf-b6f2-c1bfd384ba69 requires API key',
    'Government Open Data License â€“ India; scraping is disabled.',
    null,
    'CPCB_API_KEY / CPCB_API_ENDPOINT not configured.',
    'CPCB / DPCC Official Monitoring Feed (Pending Credentials)'
  );
  insertDataSource.run(
    'src-kulo-mqtt',
    'KULO Hardware Network (MQTT / LoRaWAN Gateway)',
    'KULO IoT Ingestion Service',
    'KULO_IOT_MQTT',
    'UNAVAILABLE',
    0,
    1,
    'MQTT_BROKER_URL',
    1,
    'Local/cloud broker throughput dependent',
    'First-party KULO sensor telemetry.',
    null,
    'MQTT_BROKER_URL not configured â€” no physical KULO sensors currently deployed in Delhi.',
    'KULO Field Sensor Fleet'
  );

  // Outdoor Demo Sensors (16 nodes across MCD, NDMC, and Delhi Cantonment; ~251 wards remain unmonitored coverage gaps)
  const insertSensor = db.prepare(`
    INSERT INTO sensors (
      id, node_id, city_id, ward_id, building_id, room_id, name, sensor_type,
      manufacturer, model, environment_type, lat, lng, status, firmware,
      installation_date, calibration_due_date, last_calibration_date, last_seen,
      battery_pct, power_source, data_completeness_24h, uptime_7d, data_source_id,
      data_status, supported_parameters, instrument_class
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);

  const insertSensorParam = db.prepare(`
    INSERT INTO sensor_parameters (id, sensor_id, parameter, unit, min_range, max_range, accuracy_spec, calibration_offset)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?)
  `);

  const outdoorSpecs = [
    { id: 'sen-out-01', node: 'KULO-OUT-101', name: 'Anand Vihar ISBT Corridor Node (Demo)', lat: 28.6502, lng: 77.3145, basePm25: 94, baseNo2: 72, status: 'ONLINE', minsAgo: 4, calDueDays: 90, comp: 99.2, up: 99.8, batt: 94, power: 'SOLAR_BATTERY', stuck: false },
    { id: 'sen-out-02', node: 'KULO-OUT-102', name: 'ITO / Daryaganj Arterial Curb (Demo)', lat: 28.6289, lng: 77.2435, basePm25: 76, baseNo2: 64, status: 'ONLINE', minsAgo: 6, calDueDays: 120, comp: 97.5, up: 98.9, batt: null, power: 'MAINS', stuck: false },
    { id: 'sen-out-03', node: 'KULO-OUT-201', name: 'Okhla Industrial Phase-2 Node (Demo)', lat: 28.5315, lng: 77.2742, basePm25: 88, baseNo2: 69, status: 'ONLINE', minsAgo: 3, calDueDays: 60, comp: 98.8, up: 99.4, batt: null, power: 'MAINS', stuck: false },
    { id: 'sen-out-04', node: 'KULO-OUT-202', name: 'Bawana Industrial Perimeter (Demo)', lat: 28.7985, lng: 77.0435, basePm25: 91, baseNo2: 58, status: 'ONLINE', minsAgo: 5, calDueDays: -14, comp: 96.1, up: 97.2, batt: 78, power: 'SOLAR_BATTERY', stuck: false },
    { id: 'sen-out-05', node: 'KULO-OUT-301', name: 'R.K. Puram Sector 5 School Roof (Demo)', lat: 28.5655, lng: 77.1815, basePm25: 54, baseNo2: 46, status: 'ONLINE', minsAgo: 7, calDueDays: 140, comp: 100.0, up: 100.0, batt: 91, power: 'SOLAR_BATTERY', stuck: false },
    { id: 'sen-out-06', node: 'KULO-OUT-302', name: 'Civil Lines Boulevard Approach (Demo)', lat: 28.6815, lng: 77.2245, basePm25: 58, baseNo2: 49, status: 'DELAYED', minsAgo: 48, calDueDays: 80, comp: 84.0, up: 91.5, batt: 34, power: 'SOLAR_BATTERY', stuck: false },
    { id: 'sen-out-07', node: 'KULO-OUT-401', name: 'Punjabi Bagh West Ring Road (Demo)', lat: 28.6692, lng: 77.1242, basePm25: 72, baseNo2: 61, status: 'ONLINE', minsAgo: 4, calDueDays: 45, comp: 97.9, up: 98.5, batt: null, power: 'MAINS', stuck: false },
    { id: 'sen-out-08', node: 'KULO-OUT-402', name: 'Shahdara GTB Enclave Node (Demo)', lat: 28.6835, lng: 77.3112, basePm25: 68, baseNo2: 52, status: 'OFFLINE', minsAgo: 340, calDueDays: 30, comp: 41.2, up: 76.4, batt: 4, power: 'SOLAR_BATTERY', stuck: false },
    { id: 'sen-out-09', node: 'KULO-OUT-501', name: 'Dwarka Sector 10 Metro Junction (Demo)', lat: 28.5812, lng: 77.0604, basePm25: 48, baseNo2: 39, status: 'ONLINE', minsAgo: 2, calDueDays: 180, comp: 99.6, up: 99.9, batt: 96, power: 'SOLAR_BATTERY', stuck: false },
    { id: 'sen-out-10', node: 'KULO-OUT-502', name: 'Saket District Centre Node (Demo)', lat: 28.5245, lng: 77.2105, basePm25: 44, baseNo2: 38, status: 'MAINTENANCE', minsAgo: 720, calDueDays: 10, comp: 0.0, up: 64.0, batt: null, power: 'MAINS', stuck: false },
    { id: 'sen-out-11', node: 'KULO-OUT-601', name: 'Chandni Chowk Town Hall Curb (Demo)', lat: 28.6562, lng: 77.2272, basePm25: 81, baseNo2: 67, status: 'ONLINE', minsAgo: 5, calDueDays: 75, comp: 98.4, up: 99.1, batt: null, power: 'MAINS', stuck: false },
    { id: 'sen-out-12', node: 'KULO-OUT-602', name: 'Karol Bagh Ajmal Khan Market (Demo)', lat: 28.6518, lng: 77.1905, basePm25: 67, baseNo2: 56, status: 'ONLINE', minsAgo: 8, calDueDays: 95, comp: 94.2, up: 96.8, batt: 66, power: 'SOLAR_BATTERY', stuck: true },
    { id: 'sen-out-13', node: 'KULO-OUT-701', name: 'Rohini Sector 7 Civic Park (Demo)', lat: 28.7145, lng: 77.1165, basePm25: 63, baseNo2: 47, status: 'ONLINE', minsAgo: 3, calDueDays: 150, comp: 99.5, up: 99.7, batt: null, power: 'MAINS', stuck: false },
    { id: 'sen-out-14', node: 'KULO-OUT-702', name: 'Laxmi Nagar Main Road Node (Demo)', lat: 28.6331, lng: 77.2773, basePm25: 79, baseNo2: 60, status: 'ONLINE', minsAgo: 6, calDueDays: 110, comp: 98.9, up: 99.2, batt: 88, power: 'SOLAR_BATTERY', stuck: false },
    { id: 'sen-out-15', node: 'KULO-OUT-801', name: 'NDMC Connaught Place Outer Circle (Demo)', lat: 28.6315, lng: 77.2167, basePm25: 49, baseNo2: 53, status: 'ONLINE', minsAgo: 4, calDueDays: 120, comp: 99.4, up: 99.6, batt: null, power: 'MAINS', stuck: false },
    { id: 'sen-out-16', node: 'KULO-OUT-901', name: 'Delhi Cantt Sadar Bazaar Node (Demo)', lat: 28.5955, lng: 77.1315, basePm25: 42, baseNo2: 34, status: 'ONLINE', minsAgo: 5, calDueDays: 130, comp: 98.7, up: 99.1, batt: 90, power: 'SOLAR_BATTERY', stuck: false },
  ];

  const outParams: ParameterCode[] = ['PM1_0', 'PM2_5', 'PM10', 'NO2', 'CO', 'O3', 'TEMPERATURE', 'HUMIDITY'];
  const inParams: ParameterCode[] = ['PM2_5', 'PM10', 'CO2', 'VOC', 'TEMPERATURE', 'HUMIDITY'];

  const allSensorsForObs: Array<{
    id: string;
    wardId: string;
    env: 'OUTDOOR' | 'INDOOR';
    params: ParameterCode[];
    basePm25: number;
    baseNo2: number;
    baseCo2: number;
    minsAgo: number;
    status: string;
    stuck: boolean;
    calOverdue: boolean;
  }> = [];

  const sensorWardMeta = new Map<string, { wardId: string; wardName: string; wardNumber: string }>();

  outdoorSpecs.forEach((s) => {
    const ward = findContainingDelhiWard(s.lat, s.lng, gis.wards);
    const wardId = ward.properties.id;
    sensorWardMeta.set(s.id, {
      wardId,
      wardName: ward.properties.name,
      wardNumber: ward.properties.ward_number,
    });

    const lastSeen = new Date(now.getTime() - s.minsAgo * 60000).toISOString();
    const calDue = new Date(now.getTime() + s.calDueDays * 86400000).toISOString();
    const calLast = new Date(now.getTime() - (180 - s.calDueDays) * 86400000).toISOString();
    const instDate = new Date(now.getTime() - 210 * 86400000).toISOString();
    const dataStatus = s.status === 'OFFLINE' ? 'STALE' : s.status === 'DELAYED' ? 'DELAYED' : 'DEMO';

    insertSensor.run(
      s.id, s.node, cityId, wardId, null, null, s.name,
      'Multi-Pollutant Outdoor Node', 'KULO Reference Prototype (Demo)', 'KULO-AQX-200',
      'OUTDOOR', s.lat, s.lng, s.status, 'v2.4.1',
      instDate, calDue, calLast, lastSeen, s.batt, s.power, s.comp, s.up,
      'src-demo-sim', dataStatus, JSON.stringify(outParams), 'LOW_COST_OPTICAL'
    );

    outParams.forEach((p) => {
      const meta = PARAMETER_CATALOG[p];
      insertSensorParam.run(
        `${s.id}-${p}`, s.id, p, meta.unit, meta.minValid, meta.maxValid,
        p.startsWith('PM') ? 'Â±10 Âµg/mÂ³ or Â±15% (optical)' : 'Â±10% (electrochemical/MOS)',
        0
      );
    });

    allSensorsForObs.push({
      id: s.id,
      wardId,
      env: 'OUTDOOR',
      params: outParams,
      basePm25: s.basePm25,
      baseNo2: s.baseNo2,
      baseCo2: 420,
      minsAgo: s.minsAgo,
      status: s.status,
      stuck: s.stuck,
      calOverdue: s.calDueDays < 0,
    });
  });

  // Indoor Sensors (one per room)
  roomDefs.forEach((rm, idx) => {
    const sId = `sen-in-${String(idx + 1).padStart(2, '0')}`;
    const node = `KULO-IN-${301 + idx}`;
    const isOffline = idx === 11;
    const isDelayed = idx === 7;
    const minsAgo = isOffline ? 260 : isDelayed ? 42 : 3 + (idx % 5);
    const status = isOffline ? 'OFFLINE' : isDelayed ? 'DELAYED' : 'ONLINE';
    const dataStatus = isOffline ? 'STALE' : isDelayed ? 'DELAYED' : 'DEMO';
    const lastSeen = new Date(now.getTime() - minsAgo * 60000).toISOString();
    const calDue = new Date(now.getTime() + (90 + idx * 5) * 86400000).toISOString();
    const calLast = new Date(now.getTime() - 90 * 86400000).toISOString();
    const instDate = new Date(now.getTime() - 160 * 86400000).toISOString();

    insertSensor.run(
      sId, node, cityId, rm.wardId, rm.bldgId, rm.id,
      `${rm.name} Sensor`, 'Indoor Air & Ventilation Node', 'KULO Indoor Prototype (Demo)', 'KULO-IAQ-110',
      'INDOOR', rm.lat + (idx % 3) * 0.00012, rm.lng + (idx % 2) * 0.00012, status, 'v1.9.4',
      instDate, calDue, calLast, lastSeen, null, 'POE',
      isOffline ? 52.0 : isDelayed ? 88.5 : 99.4, isOffline ? 79.0 : 99.3,
      'src-demo-sim', dataStatus, JSON.stringify(inParams), 'NDIR_INDOOR'
    );

    inParams.forEach((p) => {
      const meta = PARAMETER_CATALOG[p];
      insertSensorParam.run(
        `${sId}-${p}`, sId, p, meta.unit, meta.minValid, meta.maxValid,
        p === 'CO2' ? 'Â±(40 ppm + 3% reading) NDIR' : 'Â±10% optical/CMOS',
        0
      );
    });

    allSensorsForObs.push({
      id: sId,
      wardId: rm.wardId,
      env: 'INDOOR',
      params: inParams,
      basePm25: rm.pmBias,
      baseNo2: 0,
      baseCo2: rm.co2Bias,
      minsAgo,
      status,
      stuck: false,
      calOverdue: false,
    });
  });

  // Seed 7 days (168 hourly points) of realistic Delhi diurnal observations
  const insertObs = db.prepare(`
    INSERT INTO observations (
      id, sensor_id, parameter, raw_value, validated_value, unit,
      observed_at, received_at, source, quality_flag, quality_reason, status
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);

  const rnd = pseudoRandom(4242);
  db.exec('BEGIN');
  try {
    const totalHours = 7 * 24;
    for (const s of allSensorsForObs) {
      if (s.status === 'MAINTENANCE') continue;
      for (let h = totalHours; h >= 0; h--) {
        const obsDate = new Date(now.getTime() - h * 3600 * 1000 - s.minsAgo * 60 * 1000);
        if (s.status === 'OFFLINE' && h < 5) continue;
        const obsIso = obsDate.toISOString();
        const recIso = new Date(obsDate.getTime() + 4000).toISOString();
        const hourOfDay = obsDate.getHours();
        const isRushHour = (hourOfDay >= 8 && hourOfDay <= 10) || (hourOfDay >= 19 && hourOfDay <= 22);
        const isSchoolWorkHours = hourOfDay >= 9 && hourOfDay <= 16;

        const diurnalOut = isRushHour ? 1.28 : hourOfDay >= 13 && hourOfDay <= 16 ? 0.78 : 1.0;
        const diurnalIn = isSchoolWorkHours ? 1.18 : 0.62;

        for (const p of s.params) {
          let val = 0;
          let qFlag = 'SIMULATED';
          let qReason = 'Synthetic Delhi demo observation generated by Demo Mode simulation engine.';

          if (p === 'PM2_5') {
            val = Math.max(8, (s.env === 'OUTDOOR' ? s.basePm25 * diurnalOut : s.basePm25 * (isSchoolWorkHours ? 1.1 : 0.8)) + (rnd() - 0.5) * 11);
            if (s.stuck && h < 6) {
              val = 42.3;
              if (h === 0) {
                qFlag = 'SENSOR_FAULT';
                qReason = 'Sensor stuck-value detected (6 consecutive identical readings of 42.3 Âµg/mÂ³).';
              }
            } else if (s.id === 'sen-out-03' && h === 2) {
              val = 1480;
              qFlag = 'OUT_OF_RANGE';
              qReason = 'Value 1480 Âµg/mÂ³ is outside physical range [0, 1000]. Raw record preserved.';
            } else if (s.calOverdue && h === 0) {
              qFlag = 'CALIBRATION_DUE';
              qReason = 'Sensor calibration overdue; synthetic demo reading flagged for caution.';
            }
          } else if (p === 'PM1_0') {
            val = Math.max(5, s.basePm25 * 0.66 * diurnalOut + (rnd() - 0.5) * 6);
          } else if (p === 'PM10') {
            val = Math.max(15, (s.env === 'OUTDOOR' ? s.basePm25 * 1.95 * diurnalOut : s.basePm25 * 1.45) + (rnd() - 0.5) * 18);
          } else if (p === 'CO2') {
            val = Math.max(410, s.baseCo2 * diurnalIn + (rnd() - 0.5) * 95);
          } else if (p === 'NO2') {
            val = Math.max(8, s.baseNo2 * diurnalOut + (rnd() - 0.5) * 10);
          } else if (p === 'CO') {
            val = Math.max(0.2, (s.baseNo2 / 44) * diurnalOut + (rnd() - 0.5) * 0.25);
          } else if (p === 'O3') {
            const afternoonPeak = hourOfDay >= 12 && hourOfDay <= 16 ? 1.45 : 0.75;
            val = Math.max(12, 44 * afternoonPeak + (rnd() - 0.5) * 12);
          } else if (p === 'VOC') {
            val = Math.max(55, (isSchoolWorkHours ? 148 : 95) + (rnd() - 0.5) * 35);
          } else if (p === 'TEMPERATURE') {
            const tempCycle = 21 + 6 * Math.sin(((hourOfDay - 8) / 24) * 2 * Math.PI);
            val = s.env === 'OUTDOOR' ? tempCycle + (rnd() - 0.5) * 1.2 : 23.5 + (isSchoolWorkHours ? 1.8 : -0.6) + (rnd() - 0.5) * 0.8;
          } else if (p === 'HUMIDITY') {
            val = s.env === 'OUTDOOR' ? 56 - 12 * Math.sin(((hourOfDay - 8) / 24) * 2 * Math.PI) + (rnd() - 0.5) * 5 : 48 + (rnd() - 0.5) * 4;
            val = Math.min(96, Math.max(20, val));
          }

          const meta = PARAMETER_CATALOG[p];
          const rounded = Number(val.toFixed(meta.precision));
          const validated = qFlag === 'OUT_OF_RANGE' || qFlag === 'SENSOR_FAULT' ? null : rounded;

          insertObs.run(
            `obs-${s.id}-${p}-${h}`,
            s.id,
            p,
            rounded,
            validated,
            meta.unit,
            obsIso,
            recIso,
            'KULO Demo Simulation Engine',
            qFlag,
            qReason,
            'SIMULATED'
          );
        }
      }
    }
    db.exec('COMMIT');
  } catch (err) {
    db.exec('ROLLBACK');
    throw err;
  }

  // Alerts anchored to real Delhi ward/building/sensor IDs
  const anandViharWard = sensorWardMeta.get('sen-out-01')!;
  const okhlaWard = sensorWardMeta.get('sen-out-03')!;
  const karolBaghWard = sensorWardMeta.get('sen-out-12')!;
  const shahdaraWard = sensorWardMeta.get('sen-out-08')!;
  const laxmiNagarWardId = buildingWardMap.get('bldg-01')!;

  const insertAlert = db.prepare(`
    INSERT INTO alerts (
      id, city_id, scope, entity_id, entity_name, environment_type, parameter,
      severity, trigger_rule, current_value, unit, threshold_value, start_time,
      end_time, status, assigned_user, resolution_notes, data_status
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);

  insertAlert.run(
    'alt-01', cityId, 'WARD', anandViharWard.wardId, `${anandViharWard.wardNumber} â€” ${anandViharWard.wardName}`, 'OUTDOOR', 'PM2_5',
    'HIGH', 'Outdoor PM2.5 > 55.5 Âµg/mÂ³ (US EPA Unhealthy tier)', 94.2, 'Âµg/mÂ³', 55.5,
    new Date(now.getTime() - 3 * 3600000).toISOString(), null, 'OPEN', 'Env. Officer R. Menon', null, 'DEMO'
  );
  insertAlert.run(
    'alt-02', cityId, 'ROOM', 'bldg-01-r1', 'MCD Pratibha Vidyalaya, Laxmi Nagar (Demo) â€” Class 6-A', 'INDOOR', 'CO2',
    'ATTENTION', 'Indoor CO2 > 1000 ppm sustained > 30 min (Ventilation Proxy)', 1380, 'ppm', 1000,
    new Date(now.getTime() - 95 * 60000).toISOString(), null, 'ACKNOWLEDGED', 'Principal S. Kulkarni', 'Checking classroom window louvers and exhaust fan.', 'DEMO'
  );
  insertAlert.run(
    'alt-03', cityId, 'BUILDING', 'bldg-02', 'Shahdara District Poly-Clinic (Demo)', 'INDOOR', 'PM2_5',
    'ATTENTION', 'Indoor PM2.5 > 25 Âµg/mÂ³ (WHO 2021 indoor reference context)', 38.4, 'Âµg/mÂ³', 25,
    new Date(now.getTime() - 4 * 3600000).toISOString(), null, 'IN_PROGRESS', 'Facility Tech A. Nair', 'Portable HEPA unit inspected; pre-filter replacement scheduled.', 'DEMO'
  );
  insertAlert.run(
    'alt-04', cityId, 'SENSOR', 'sen-out-08', 'Shahdara GTB Enclave Node (KULO-OUT-402)', 'NETWORK', 'CONNECTIVITY',
    'HIGH', 'Sensor offline > 180 minutes (battery critical 4%)', 4, '%', 15,
    new Date(now.getTime() - 340 * 60000).toISOString(), null, 'OPEN', 'Field Ops Team', null, 'STALE'
  );
  insertAlert.run(
    'alt-05', cityId, 'SENSOR', 'sen-out-12', 'Karol Bagh Ajmal Khan Market (KULO-OUT-602)', 'NETWORK', 'QUALITY',
    'ADVISORY', 'Stuck-value fault detected (6 consecutive identical PM2.5 readings)', 42.3, 'Âµg/mÂ³', null,
    new Date(now.getTime() - 5 * 3600000).toISOString(), null, 'OPEN', null, null, 'DEMO'
  );

  // Environmental Events
  const insertEvent = db.prepare(`
    INSERT INTO environmental_events (
      id, city_id, event_type, title, spatial_scope, ward_id, building_id,
      started_at, ended_at, status, severity, summary, evidence, confidence,
      suggested_investigation, related_sensor_ids, operator_notes, resolution, data_status
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);

  insertEvent.run(
    'evt-01', cityId, 'SUSTAINED_ELEVATED_PM25',
    `Sustained Elevated PM2.5 â€” ${anandViharWard.wardName} & ${okhlaWard.wardName}`,
    `${anandViharWard.wardNumber} & ${okhlaWard.wardNumber} (Eastern / South-East Delhi Corridors)`,
    anandViharWard.wardId, null,
    new Date(now.getTime() - 6 * 3600000).toISOString(), null, 'ACTIVE', 'HIGH',
    'Simulated hourly PM2.5 readings at demo stations KULO-OUT-101 and KULO-OUT-201 remained above 85 Âµg/mÂ³ for 6 consecutive hours.',
    'KULO-OUT-101 (94.2 Âµg/mÂ³), KULO-OUT-201 (88.1 Âµg/mÂ³). Cause is not inferred without field inspection or regulatory CPCB co-location.',
    'HIGH',
    'Inspect localized road dust, transport corridor congestion, and compare against official CPCB Anand Vihar / Okhla reference stations when API key is configured.',
    JSON.stringify(['sen-out-01', 'sen-out-03']),
    'Coordinated with ward sanitation team for morning mechanical sweeping check.',
    null, 'DEMO'
  );
  insertEvent.run(
    'evt-02', cityId, 'INDOOR_CO2_ADVISORY',
    'Prolonged Classroom CO2 Elevation â€” MCD Pratibha Vidyalaya (Demo)',
    'MCD Pratibha Vidyalaya, Laxmi Nagar (Class 6-A & Lab)',
    laxmiNagarWardId, 'bldg-01',
    new Date(now.getTime() - 2 * 3600000).toISOString(), null, 'ACTIVE', 'ATTENTION',
    'Simulated NDIR CO2 readings remained above 1,000 ppm (peaking at 1,380 ppm) during occupied instructional periods.',
    'KULO-IN-301 recorded 4 consecutive intervals > 1,150 ppm; outdoor ward PM2.5 is elevated, so filtered ventilation is advised before opening street-facing windows.',
    'HIGH',
    'Check classroom exhaust fan operation and compare indoor/outdoor PM2.5 before advising natural cross-ventilation.',
    JSON.stringify(['sen-in-01', 'sen-in-02']),
    'School administrator notified via building alert panel.',
    null, 'DEMO'
  );
  insertEvent.run(
    'evt-03', cityId, 'SENSOR_OUTAGE',
    `Telemetry Outage â€” ${shahdaraWard.wardName} & Civil Lines Delayed Node`,
    `${shahdaraWard.wardNumber} & Civil Lines Edge Connectivity`,
    shahdaraWard.wardId, null,
    new Date(now.getTime() - 340 * 60000).toISOString(), null, 'MONITORING', 'ATTENTION',
    'KULO-OUT-402 ceased reporting after battery dropped to 4%; KULO-OUT-302 is experiencing 48-minute telemetry delays.',
    'Last telemetry packet received 5h 40m ago for KULO-OUT-402.',
    'HIGH',
    'Dispatch field technician to inspect solar charge controller and cellular SIM signal.',
    JSON.stringify(['sen-out-08', 'sen-out-06']),
    'Spare LiFePO4 battery pack queued in maintenance log.',
    null, 'STALE'
  );
  insertEvent.run(
    'evt-04', cityId, 'DATA_QUALITY_ANOMALY',
    `Automated QA Flagged Stuck-Value & Out-of-Range Readings (${karolBaghWard.wardName})`,
    `${karolBaghWard.wardNumber} & ${okhlaWard.wardNumber}`,
    karolBaghWard.wardId, null,
    new Date(now.getTime() - 5 * 3600000).toISOString(), null, 'MONITORING', 'ADVISORY',
    'Data quality engine quarantined 1 out-of-range PM2.5 spike (1480 Âµg/mÂ³ on KULO-OUT-201) and flagged 6 identical values on KULO-OUT-602.',
    'Raw measurements retained in database; validated_value set to NULL per scientific integrity policy.',
    'MEDIUM',
    'Clean optical laser chamber on KULO-OUT-602 during next scheduled route.',
    JSON.stringify(['sen-out-12', 'sen-out-03']),
    'Raw audit records preserved.',
    null, 'DEMO'
  );

  // Interventions
  const insertIntervention = db.prepare(`
    INSERT INTO interventions (
      id, city_id, location_type, entity_id, entity_name, intervention_type, title,
      status, owner, scheduled_date, completed_date, before_metric_label,
      before_metric_value, after_metric_label, after_metric_value, metric_unit,
      notes, outcome, created_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);

  insertIntervention.run(
    'int-01', cityId, 'BUILDING', 'bldg-02', 'Shahdara District Poly-Clinic (Demo)',
    'AIR_PURIFIER_INSTALLED', 'Deploy Medical-Grade HEPA Filtration in OPD Waiting Hall',
    'COMPLETED', 'Facility Ops A. Nair',
    new Date(now.getTime() - 5 * 86400000).toISOString(),
    new Date(now.getTime() - 3 * 86400000).toISOString(),
    '7d Pre-Intervention Mean PM2.5', 49.6,
    '3d Post-Intervention Mean PM2.5', 36.8, 'Âµg/mÂ³',
    'Installed two portable HEPA-13 units; entrance vestibule doors require closer adjustment.',
    'Observed indoor PM2.5 reduction (~25.8% lower average), while outdoor ambient PM2.5 remained elevated; continued monitoring required.',
    new Date(now.getTime() - 6 * 86400000).toISOString()
  );
  insertIntervention.run(
    'int-02', cityId, 'BUILDING', 'bldg-01', 'MCD Pratibha Vidyalaya, Laxmi Nagar (Demo)',
    'VENTILATION_INSPECTION', 'Classroom Exhaust Fan & Louver Inspection',
    'IN_PROGRESS', 'Principal S. Kulkarni',
    new Date(now.getTime() + 86400000).toISOString(), null,
    'Occupied Mean CO2', 1320, null, null, 'ppm',
    'Triggered by sustained >1000 ppm CO2 advisories in Class 6-A.',
    'Pending technician sign-off.',
    new Date(now.getTime() - 12 * 3600000).toISOString()
  );
  insertIntervention.run(
    'int-03', cityId, 'WARD', anandViharWard.wardId, `${anandViharWard.wardNumber} â€” ${anandViharWard.wardName}`,
    'CONSTRUCTION_DUST_MITIGATION', 'Arterial Road Mechanical Sweeping & Dust Audit',
    'PLANNED', 'Ward Officer M. Deshmukh',
    new Date(now.getTime() + 2 * 86400000).toISOString(), null,
    '24h Ward Mean PM10', 174.5, null, null, 'Âµg/mÂ³',
    'Scheduled municipal road sweeper pass along ISBT approach.',
    'Awaiting execution.',
    new Date(now.getTime() - 6 * 3600000).toISOString()
  );

  // Threshold Rules
  const insertThreshold = db.prepare(`
    INSERT INTO threshold_rules (
      id, parameter, environment_type, averaging_minutes, advisory_value,
      attention_value, high_value, critical_value, unit, guidance_source, enabled
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);
  for (const t of DEFAULT_THRESHOLDS) {
    insertThreshold.run(
      t.id, t.parameter, t.environmentType, t.averagingMinutes,
      t.advisoryValue, t.attentionValue, t.highValue, t.criticalValue,
      t.unit, t.guidanceSource, t.enabled ? 1 : 0
    );
  }

  // 6 Role-based Demo Users
  const insertUser = db.prepare(`
    INSERT INTO users (id, name, email, role, assigned_city_id, assigned_ward_id, assigned_building_id)
    VALUES (?, ?, ?, ?, ?, ?, ?)
  `);
  insertUser.run('usr-admin', 'Dr. Kavita Rao', 'admin@kulo-delhi.demo', 'CITY_ADMIN', cityId, null, null);
  insertUser.run('usr-env', 'Rohan Menon', 'env.officer@kulo-delhi.demo', 'ENVIRONMENTAL_OFFICER', cityId, null, null);
  insertUser.run('usr-ward', 'Meera Deshmukh', 'ward.officer@kulo-delhi.demo', 'WARD_OFFICER', cityId, anandViharWard.wardId, null);
  insertUser.run('usr-bldg', 'Sunita Kulkarni', 'school01@kulo-delhi.demo', 'BUILDING_ADMIN', cityId, laxmiNagarWardId, 'bldg-01');
  insertUser.run('usr-res', 'Prof. Arvind Iyer', 'research@kulo-delhi.demo', 'RESEARCHER', cityId, null, null);
  insertUser.run('usr-pub', 'Public Resident View', 'public@kulo-delhi.demo', 'PUBLIC_USER', cityId, null, null);

  seedMaintenanceIfEmpty(db, now);
  seedIdentityAndScopesIfNeeded(db, now);
  seedAllWardDemoCoverageIfNeeded(db, now);
  seedWardInventoryAndParksIfNeeded(db);
}

function seedIdentityAndScopesIfNeeded(db: DatabaseSync, now: Date): void {
  // Never seed development test credentials in production
  if (process.env.NODE_ENV === 'production') return;

  const isoNow = now.toISOString();
  const insertOrg = db.prepare(
    'INSERT OR IGNORE INTO organisations (id, name, organisation_type, city_id, status, created_at) VALUES (?, ?, ?, ?, ?, ?)'
  );
  insertOrg.run('org-kulo-platform', 'KULO Platform Operations', 'PLATFORM', 'city-delhi', 'VERIFIED', isoNow);
  insertOrg.run('org-mcd-delhi', 'Municipal Corporation of Delhi (NCT)', 'MUNICIPAL', 'city-delhi', 'VERIFIED', isoNow);
  insertOrg.run('org-west-zone', 'MCD West Zone Administration', 'ZONE_OFFICE', 'city-delhi', 'VERIFIED', isoNow);
  insertOrg.run('org-ward-104', 'MCD Ward 104 â€” Janak Puri South', 'WARD_OFFICE', 'city-delhi', 'VERIFIED', isoNow);
  insertOrg.run('org-school-01', 'MCD Pratibha Vidyalaya, Laxmi Nagar', 'SCHOOL', 'city-delhi', 'VERIFIED', isoNow);
  insertOrg.run('org-hospital-02', 'Shahdara District Poly-Clinic', 'HOSPITAL', 'city-delhi', 'VERIFIED', isoNow);
  insertOrg.run('org-research-01', 'Delhi Urban Atmospheric Research Group', 'RESEARCH', 'city-delhi', 'VERIFIED', isoNow);

  db.prepare("UPDATE buildings SET organisation_id = 'org-school-01' WHERE id = 'bldg-01' AND organisation_id IS NULL").run();
  db.prepare("UPDATE buildings SET organisation_id = 'org-hospital-02' WHERE id = 'bldg-02' AND organisation_id IS NULL").run();

  const devPass = process.env.DEV_TEST_PASSWORD || 'KuloDev#2026!';
  const passHash = hashPassword(devPass);

  const upsertUser = db.prepare(`
    INSERT INTO users (
      id, name, email, password_hash, role, organisation_id, account_status,
      assigned_city_id, assigned_zone_label, assigned_ward_id, assigned_building_id, created_at
    ) VALUES (?, ?, ?, ?, ?, ?, 'ACTIVE', ?, ?, ?, ?, ?)
    ON CONFLICT(id) DO UPDATE SET
      email = CASE WHEN users.id = 'usr-ward' THEN 'ward104@kulo-delhi.demo' ELSE users.email END,
      password_hash = COALESCE(users.password_hash, excluded.password_hash),
      organisation_id = COALESCE(users.organisation_id, excluded.organisation_id),
      role = CASE WHEN users.id = 'usr-bldg' AND users.role = 'BUILDING_ADMIN' THEN 'SCHOOL_ADMIN' ELSE users.role END,
      assigned_zone_label = COALESCE(users.assigned_zone_label, excluded.assigned_zone_label),
      assigned_ward_id = CASE WHEN users.id = 'usr-ward' THEN 'delhi-mcd-104' ELSE users.assigned_ward_id END
  `);

  upsertUser.run('usr-super', 'Aarav Sen (Platform)', 'superadmin@kulo-platform.demo', passHash, 'PLATFORM_SUPER_ADMIN', 'org-kulo-platform', 'city-delhi', null, null, null, isoNow);
  upsertUser.run('usr-admin', 'Dr. Kavita Rao', 'admin@kulo-delhi.demo', passHash, 'CITY_ADMIN', 'org-mcd-delhi', 'city-delhi', null, null, null, isoNow);
  upsertUser.run('usr-zone', 'Vikram Malhotra (West Zone)', 'zone.west@kulo-delhi.demo', passHash, 'ZONE_ADMIN', 'org-west-zone', 'city-delhi', 'West Zone', null, null, isoNow);
  upsertUser.run('usr-ward', 'Meera Deshmukh (Ward 104)', 'ward104@kulo-delhi.demo', passHash, 'WARD_OFFICER', 'org-ward-104', 'city-delhi', 'West Zone', 'delhi-mcd-104', null, isoNow);
  upsertUser.run('usr-bldg', 'Sunita Kulkarni (Principal)', 'school01@kulo-delhi.demo', passHash, 'SCHOOL_ADMIN', 'org-school-01', 'city-delhi', null, 'delhi-mcd-203', 'bldg-01', isoNow);
  upsertUser.run('usr-hosp', 'Dr. Rajeev Khanna (Med Sup)', 'hospital02@kulo-delhi.demo', passHash, 'HOSPITAL_ADMIN', 'org-hospital-02', 'city-delhi', null, 'delhi-mcd-220', 'bldg-02', isoNow);
  upsertUser.run('usr-op', 'Karan Verma (Field Ops)', 'operator@kulo-delhi.demo', passHash, 'SENSOR_OPERATOR', 'org-mcd-delhi', 'city-delhi', null, null, null, isoNow);
  upsertUser.run('usr-res', 'Prof. Arvind Iyer', 'research@kulo-delhi.demo', passHash, 'RESEARCHER', 'org-research-01', 'city-delhi', null, 'delhi-mcd-104', null, isoNow);
  upsertUser.run('usr-pub', 'Public Resident View', 'public@kulo-delhi.demo', passHash, 'PUBLIC_USER', 'org-mcd-delhi', 'city-delhi', null, null, null, isoNow);

  const insertGeo = db.prepare(
    'INSERT OR IGNORE INTO geographic_assignments (id, user_id, scope_type, scope_id, access_level, assigned_by, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)'
  );
  insertGeo.run('ga-super', 'usr-super', 'PLATFORM', 'ALL', 'ADMIN', 'system', isoNow);
  insertGeo.run('ga-admin', 'usr-admin', 'CITY', 'city-delhi', 'ADMIN', 'usr-super', isoNow);
  insertGeo.run('ga-zone', 'usr-zone', 'ZONE', 'West Zone', 'ADMIN', 'usr-admin', isoNow);
  insertGeo.run('ga-ward104', 'usr-ward', 'WARD', 'delhi-mcd-104', 'ADMIN', 'usr-admin', isoNow);
  insertGeo.run('ga-sch01', 'usr-bldg', 'BUILDING', 'bldg-01', 'ADMIN', 'usr-admin', isoNow);
  insertGeo.run('ga-hosp02', 'usr-hosp', 'BUILDING', 'bldg-02', 'ADMIN', 'usr-admin', isoNow);
  insertGeo.run('ga-op-1', 'usr-op', 'SENSOR', 'sen-out-01', 'WRITE', 'usr-admin', isoNow);
  insertGeo.run('ga-op-2', 'usr-op', 'SENSOR', 'sen-out-02', 'WRITE', 'usr-admin', isoNow);
  insertGeo.run('ga-op-3', 'usr-op', 'SENSOR', 'sen-in-01', 'WRITE', 'usr-admin', isoNow);
  insertGeo.run('ga-res-w1', 'usr-res', 'WARD', 'delhi-mcd-104', 'READ', 'usr-admin', isoNow);
  insertGeo.run('ga-pub', 'usr-pub', 'CITY', 'city-delhi', 'READ', 'system', isoNow);
}

function seedMaintenanceIfEmpty(db: DatabaseSync, now: Date): void {
  const cnt = (db.prepare('SELECT COUNT(*) as c FROM maintenance_logs').get() as { c: number }).c;
  if (cnt > 0) return;

  const insertMaint = db.prepare(
    'INSERT INTO maintenance_logs (id, sensor_id, action_type, performed_by, notes, next_due_date, performed_at) VALUES (?, ?, ?, ?, ?, ?, ?)'
  );
  insertMaint.run(
    'mnt-01', 'sen-out-01', 'CALIBRATION', 'Field Tech V. Joshi',
    'Co-location zero/span verification completed; optical chamber cleaned.',
    new Date(now.getTime() + 90 * 86400000).toISOString(),
    new Date(now.getTime() - 90 * 86400000).toISOString()
  );
  insertMaint.run(
    'mnt-02', 'sen-out-03', 'CLEANING', 'Field Tech V. Joshi',
    'Removed roadside dust buildup from PM inlet screen.',
    new Date(now.getTime() + 60 * 86400000).toISOString(),
    new Date(now.getTime() - 30 * 86400000).toISOString()
  );
  insertMaint.run(
    'mnt-03', 'sen-out-10', 'INSPECTION', 'Maintenance Crew B',
    'Station placed in MAINTENANCE mode for enclosure seal replacement.',
    null,
    new Date(now.getTime() - 12 * 3600000).toISOString()
  );
  insertMaint.run(
    'mnt-04', 'sen-in-01', 'CALIBRATION', 'Facility Eng. S. Patel',
    'NDIR CO2 400ppm outdoor baseline check completed.',
    new Date(now.getTime() + 90 * 86400000).toISOString(),
    new Date(now.getTime() - 90 * 86400000).toISOString()
  );
}

function seedAllWardDemoCoverageIfNeeded(db: DatabaseSync, now: Date): void {
  const uncovered = db
    .prepare(
      `SELECT w.id, w.ward_number, w.name, w.zone_label, w.jurisdiction, w.centroid_lat, w.centroid_lng
       FROM wards w
       WHERE w.city_id = 'city-delhi'
         AND NOT EXISTS (
           SELECT 1 FROM sensors s WHERE s.ward_id = w.id AND s.environment_type = 'OUTDOOR'
         )
       ORDER BY w.ward_number ASC`
    )
    .all() as Array<{
    id: string;
    ward_number: string;
    name: string;
    zone_label: string;
    jurisdiction: string;
    centroid_lat: number;
    centroid_lng: number;
  }>;

  if (uncovered.length === 0) return;

  const insertSensor = db.prepare(`
    INSERT OR IGNORE INTO sensors (
      id, node_id, city_id, ward_id, building_id, room_id, name, sensor_type,
      manufacturer, model, environment_type, lat, lng, status, firmware,
      installation_date, calibration_due_date, last_calibration_date, last_seen,
      battery_pct, power_source, data_completeness_24h, uptime_7d, data_source_id,
      data_status, deployment_type, integration_protocol, supported_parameters, instrument_class
    ) VALUES (?, ?, 'city-delhi', ?, NULL, NULL, ?, 'MULTI_POLLUTANT_OUTDOOR',
      'KULO Environmental', 'KULO-AQM-Pro', 'OUTDOOR', ?, ?, ?, 'v2.4.1-demo',
      ?, ?, ?, ?, ?, 'SOLAR_BATTERY', ?, ?, 'src-demo-sim',
      'DEMO', 'DEPLOYED_DEMO', 'DEMO_SIMULATOR', ?, 'LOW_COST_OPTICAL')
  `);

  const insertObs = db.prepare(`
    INSERT INTO observations (
      id, sensor_id, parameter, raw_value, validated_value, unit,
      observed_at, received_at, source, quality_flag, quality_reason, status
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'KULO Demo Simulation Engine', 'SIMULATED', 'Full-city synthetic demonstration baseline', 'DEMO')
  `);

  const paramsList: ParameterCode[] = ['PM2_5', 'PM10', 'NO2', 'SO2', 'CO', 'O3', 'TEMPERATURE', 'HUMIDITY'];
  const paramsJson = JSON.stringify(paramsList);
  const instIso = new Date(now.getTime() - 120 * 86400000).toISOString();
  const calIso = new Date(now.getTime() - 45 * 86400000).toISOString();
  const calDueIso = new Date(now.getTime() + 135 * 86400000).toISOString();
  const lastSeenIso = new Date(now.getTime() - 5 * 60000).toISOString();

  // Sample hourly timestamps over past 48h (every 2 hours = 24 points/ward for compact fast seeding)
  const hourOffsets = Array.from({ length: 24 }, (_, idx) => (23 - idx) * 2);

  db.exec('BEGIN');
  try {
    uncovered.forEach((w, idx) => {
      const rand = pseudoRandom(7000 + idx * 31);
      const sensorId = `sen-ward-${w.id}`;
      const nodeId = `KULO-${w.ward_number.toUpperCase()}`;

      // Realistic Delhi spatial baseline: Shahdara / Narela / Rohini / Okhla higher than NDMC / Cantt / South
      const isEastOrNorthInd =
        w.zone_label.includes('Shahdara') ||
        w.zone_label.includes('Narela') ||
        w.zone_label.includes('Rohini') ||
        w.zone_label.includes('Najafgarh');
      const isCentralOrWest =
        w.zone_label.includes('Central') || w.zone_label.includes('West') || w.zone_label.includes('Karol Bagh');
      const basePm25 = isEastOrNorthInd ? 82 + rand() * 34 : isCentralOrWest ? 64 + rand() * 26 : 44 + rand() * 22;

      const health = idx % 45 === 0 ? 'DELAYED' : 'ONLINE';
      const completeness = health === 'ONLINE' ? Number((94 + rand() * 6).toFixed(1)) : 82.0;
      const uptime = health === 'ONLINE' ? Number((96 + rand() * 4).toFixed(1)) : 86.5;

      insertSensor.run(
        sensorId,
        nodeId,
        w.id,
        `${w.name} Ambient Node (Demo)`,
        w.centroid_lat,
        w.centroid_lng,
        health,
        instIso,
        calDueIso,
        calIso,
        lastSeenIso,
        Math.round(78 + rand() * 22),
        completeness,
        uptime,
        paramsJson
      );

      for (const hBack of hourOffsets) {
        const obsDate = new Date(now.getTime() - hBack * 3600000);
        const obsIso = obsDate.toISOString();
        const recIso = new Date(obsDate.getTime() + 15000).toISOString();
        const hourOfDay = obsDate.getUTCHours();
        // Morning & evening traffic/inversion peaks
        const diurnal = 1 + 0.22 * Math.sin(((hourOfDay - 3) / 24) * Math.PI * 2);
        const pm25 = Number(Math.max(18, basePm25 * diurnal + (rand() - 0.5) * 9).toFixed(1));
        const pm10 = Number((pm25 * (1.85 + rand() * 0.35)).toFixed(1));
        const no2 = Number((28 + (basePm25 - 40) * 0.48 + (rand() - 0.5) * 8).toFixed(1));
        const so2 = Number((9 + rand() * 14).toFixed(1));
        const co = Number((0.7 + (basePm25 / 120) * 1.1 + rand() * 0.3).toFixed(2));
        const o3 = Number((32 + Math.max(0, Math.sin(((hourOfDay - 6) / 24) * Math.PI * 2)) * 38 + rand() * 8).toFixed(1));
        const temp = Number((19 + Math.sin(((hourOfDay - 5) / 24) * Math.PI * 2) * 5 + (rand() - 0.5) * 1.2).toFixed(1));
        const rh = Number((62 - Math.sin(((hourOfDay - 5) / 24) * Math.PI * 2) * 14 + (rand() - 0.5) * 4).toFixed(1));

        const pairs: Array<[ParameterCode, number, string]> = [
          ['PM2_5', pm25, 'Âµg/mÂ³'],
          ['PM10', pm10, 'Âµg/mÂ³'],
          ['NO2', no2, 'Âµg/mÂ³'],
          ['SO2', so2, 'Âµg/mÂ³'],
          ['CO', co, 'mg/mÂ³'],
          ['O3', o3, 'Âµg/mÂ³'],
          ['TEMPERATURE', temp, 'Â°C'],
          ['HUMIDITY', rh, '%'],
        ];

        for (const [param, val, unit] of pairs) {
          insertObs.run(`obs-${sensorId}-${hBack}-${param}`, sensorId, param, val, val, unit, obsIso, recIso);
        }
      }
    });
    db.exec('COMMIT');
  } catch (err) {
    db.exec('ROLLBACK');
    throw err;
  }
}

/**
 * Populates deterministic ward-level housing, parks, green cover, and civic infrastructure
 * inventory for every Delhi ward so clicking any ward displays complete neighbourhood context.
 */
export function seedWardInventoryAndParksIfNeeded(db: DatabaseSync): void {
  const existing = db.prepare('SELECT COUNT(*) as cnt FROM ward_inventory').get() as { cnt: number };
  const wards = db
    .prepare(
      `SELECT id, ward_number, name, zone_label, jurisdiction, area_sq_km, population, centroid_lat, centroid_lng
       FROM wards
       WHERE id NOT IN (SELECT ward_id FROM ward_inventory)`
    )
    .all() as Array<{
    id: string;
    ward_number: string;
    name: string;
    zone_label: string;
    jurisdiction: string;
    area_sq_km: number;
    population: number | null;
    centroid_lat: number;
    centroid_lng: number;
  }>;

  if (existing.cnt > 0 && wards.length === 0) return;
  if (wards.length === 0) return;

  const insertInv = db.prepare(`
    INSERT OR IGNORE INTO ward_inventory (
      ward_id, total_houses, planned_houses, apartments_flats, informal_settlements,
      commercial_units, total_parks, green_cover_pct, green_area_sq_km,
      schools_count, hospitals_count, markets_count, waterbodies_count, data_classification
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'DEMONSTRATION')
  `);

  const insertPark = db.prepare(`
    INSERT OR IGNORE INTO ward_parks (
      id, ward_id, name, park_type, area_hectares, tree_canopy_pct, lat, lng
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)
  `);

  const parkTemplates: Array<{ suffix: string; type: string; minHa: number; maxHa: number }> = [
    { suffix: 'District Park', type: 'District Park', minHa: 3.2, maxHa: 11.5 },
    { suffix: 'Neighbourhood Vatika', type: 'Neighbourhood Park', minHa: 0.6, maxHa: 2.4 },
    { suffix: 'Green Belt & Walkway', type: 'Linear Green Belt', minHa: 1.1, maxHa: 4.0 },
    { suffix: 'Community Children Park', type: 'Community Park', minHa: 0.4, maxHa: 1.5 },
  ];

  db.exec('BEGIN');
  try {
    wards.forEach((w, idx) => {
      const rand = pseudoRandom(9100 + idx * 17);
      const pop = w.population ?? Math.round(48000 + rand() * 38000);
      const area = Math.max(0.8, w.area_sq_km || 3.5);
      const isLeafy =
        w.jurisdiction === 'NDMC' ||
        w.jurisdiction === 'DELHI_CANTONMENT' ||
        w.zone_label.includes('South') ||
        w.zone_label.includes('Civil Lines');

      const avgHouseholdSize = isLeafy ? 4.1 : 4.6;
      const totalHouses = Math.round(pop / avgHouseholdSize);
      const plannedShare = isLeafy ? 0.52 + rand() * 0.16 : 0.34 + rand() * 0.18;
      const aptShare = isLeafy ? 0.32 + rand() * 0.12 : 0.24 + rand() * 0.16;
      const plannedHouses = Math.round(totalHouses * plannedShare);
      const apartmentsFlats = Math.round(totalHouses * aptShare);
      const informalSettlements = Math.max(0, totalHouses - plannedHouses - apartmentsFlats);
      const commercialUnits = Math.round(totalHouses * (0.09 + rand() * 0.08));

      const totalParks = isLeafy ? Math.round(9 + rand() * 11) : Math.round(4 + rand() * 8);
      const greenCoverPct = Number((isLeafy ? 24 + rand() * 18 : 8 + rand() * 12).toFixed(1));
      const greenAreaSqKm = Number(((area * greenCoverPct) / 100).toFixed(2));

      const schoolsCount = Math.round(3 + rand() * 7);
      const hospitalsCount = Math.round(1 + rand() * 4);
      const marketsCount = Math.round(1 + rand() * 5);
      const waterbodiesCount = rand() > 0.65 ? Math.round(1 + rand() * 2) : 0;

      insertInv.run(
        w.id,
        totalHouses,
        plannedHouses,
        apartmentsFlats,
        informalSettlements,
        commercialUnits,
        totalParks,
        greenCoverPct,
        greenAreaSqKm,
        schoolsCount,
        hospitalsCount,
        marketsCount,
        waterbodiesCount
      );

      const parksToCreate = isLeafy ? 4 : 3;
      for (let p = 0; p < parksToCreate; p++) {
        const tpl = parkTemplates[p % parkTemplates.length];
        const ha = Number((tpl.minHa + rand() * (tpl.maxHa - tpl.minHa)).toFixed(2));
        const canopy = Number((isLeafy ? 48 + rand() * 34 : 26 + rand() * 32).toFixed(1));
        const dLat = (rand() - 0.5) * 0.014;
        const dLng = (rand() - 0.5) * 0.014;
        insertPark.run(
          `park-${w.id}-${p + 1}`,
          w.id,
          `${w.name} ${tpl.suffix}`,
          tpl.type,
          ha,
          canopy,
          Number((w.centroid_lat + dLat).toFixed(5)),
          Number((w.centroid_lng + dLng).toFixed(5))
        );
      }
    });
    db.exec('COMMIT');
  } catch (err) {
    db.exec('ROLLBACK');
    throw err;
  }
}

/**
 * Keeps DEPLOYED_DEMO sensor time-series fresh relative to `now` across server restarts/days
 * so live 3h/24h/7d dashboard windows never go empty while leaving DEPLOYED_LIVE and
 * PROVISIONED_PENDING real devices completely untouched.
 */
export function refreshStaleDemoTelemetry(db: DatabaseSync, now = new Date()): void {
  const staleRows = db
    .prepare(
      `
      SELECT s.id, s.status, MAX(o.observed_at) AS max_obs
      FROM sensors s
      JOIN observations o ON o.sensor_id = s.id
      WHERE s.deployment_type = 'DEPLOYED_DEMO'
        AND s.status IN ('ONLINE', 'DELAYED')
      GROUP BY s.id, s.status
    `
    )
    .all() as Array<{ id: string; status: string; max_obs: string }>;

  const staleThresholdMs = 45 * 60000;
  const toShift = staleRows.filter((row) => {
    const maxMs = Date.parse(row.max_obs);
    return Number.isFinite(maxMs) && now.getTime() - maxMs > staleThresholdMs;
  });

  if (toShift.length === 0) return;

  const updateObs = db.prepare(`
    UPDATE observations
    SET observed_at = strftime('%Y-%m-%dT%H:%M:%fZ', julianday(observed_at) + ?),
        received_at = strftime('%Y-%m-%dT%H:%M:%fZ', julianday(received_at) + ?)
    WHERE sensor_id = ?
  `);
  const updateSensorLastSeen = db.prepare(`UPDATE sensors SET last_seen = ? WHERE id = ?`);

  db.exec('BEGIN');
  try {
    for (const row of toShift) {
      const targetOffsetMs = row.status === 'DELAYED' ? 45 * 60000 : 5 * 60000;
      const targetMs = now.getTime() - targetOffsetMs;
      const deltaDays = (targetMs - Date.parse(row.max_obs)) / 86400000;
      if (deltaDays <= 0) continue;

      updateObs.run(deltaDays, deltaDays, row.id);
      updateSensorLastSeen.run(new Date(targetMs).toISOString(), row.id);
    }
    db.exec('COMMIT');
  } catch (err) {
    db.exec('ROLLBACK');
    throw err;
  }
}
