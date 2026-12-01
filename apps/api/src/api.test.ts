import test from 'node:test';
import assert from 'node:assert/strict';
import { buildApp } from './app.js';
import { parseMqttTelemetryMessage } from './services/externalAdapters.js';

test('API integration: health, overview, RBAC, ingest quality checks, and GeoJSON onboarding', async () => {
  const { app } = await buildApp({
    dbPath: ':memory:',
    env: { demoMode: true, enableLiveWeather: false },
  });

  // 1. Health check
  const healthRes = await app.inject({ method: 'GET', url: '/api/health' });
  assert.equal(healthRes.statusCode, 200);
  const health = healthRes.json();
  assert.equal(health.status, 'ok');
  assert.equal(health.demoMode, true);
  assert.ok(health.sensors >= 30);

  // 2. City overview separates indoor & outdoor and shows Delhi 267-ward demo status
  const ovRes = await app.inject({ method: 'GET', url: '/api/cities/city-delhi/overview' });
  assert.equal(ovRes.statusCode, 200);
  const ov = ovRes.json();
  assert.equal(ov.city.isDemoCity, true);
  assert.equal(ov.dataStatus, 'DEMO');
  assert.equal(ov.weather.status, 'UNAVAILABLE');
  assert.ok(ov.summary.outdoorPm25 !== null);
  assert.ok(ov.summary.indoorAvgCo2 !== null);
  assert.equal(ov.summary.totalWards, 267);
  assert.equal(ov.wardRanking.wards.filter((w: { jurisdiction: string }) => w.jurisdiction === 'MCD').length, 250);
  assert.equal(ov.wardRanking.wards.filter((w: { jurisdiction: string }) => w.jurisdiction === 'NDMC').length, 9);
  assert.equal(ov.wardRanking.wards.filter((w: { jurisdiction: string }) => w.jurisdiction === 'DELHI_CANTONMENT').length, 8);
  assert.equal(ov.summary.monitoredWards, 267);
  assert.ok(ov.wardRanking.wards.every((w: { outdoorSensorCount: number }) => w.outdoorSensorCount >= 1));

  // 3. PUBLIC_USER cannot access private building or operator notes or configure endpoints
  const pubBldgRes = await app.inject({
    method: 'GET',
    url: '/api/buildings/bldg-03',
    headers: { 'x-kulo-demo-user': 'usr-pub' },
  });
  assert.equal(pubBldgRes.statusCode, 403);

  const pubPatchAlert = await app.inject({
    method: 'PATCH',
    url: '/api/alerts/alt-01',
    headers: { 'x-kulo-demo-user': 'usr-pub' },
    payload: { status: 'RESOLVED' },
  });
  assert.equal(pubPatchAlert.statusCode, 403);

  // 4. Ingestion runs data quality checks without discarding raw out-of-range reading, and triggers alerts for valid exceedances
  const ingestRes = await app.inject({
    method: 'POST',
    url: '/api/ingest',
    headers: { 'x-kulo-demo-user': 'usr-admin' },
    payload: {
      nodeId: 'KULO-OUT-101',
      observedAt: new Date(Date.now() - 60000).toISOString(),
      readings: { PM2_5: 1350, PM10: 190, TEMPERATURE: 24.5 },
    },
  });
  assert.equal(ingestRes.statusCode, 201);
  const ingested = ingestRes.json();
  const pmResult = ingested.results.find((r: { parameter: string }) => r.parameter === 'PM2_5');
  assert.equal(pmResult.qualityFlag, 'OUT_OF_RANGE');
  assert.equal(pmResult.validatedValue, null);
  const pm10Result = ingested.results.find((r: { parameter: string }) => r.parameter === 'PM10');
  assert.equal(pm10Result.qualityFlag, 'VALID');
  assert.ok(pm10Result.alertTriggered?.alertId);

  // 5. GeoJSON ward import + individual ward & building onboarding work
  const importRes = await app.inject({
    method: 'POST',
    url: '/api/onboarding/import-wards',
    headers: { 'x-kulo-demo-user': 'usr-admin' },
    payload: {
      cityId: 'city-delhi',
      featureCollection: {
        type: 'FeatureCollection',
        features: [
          {
            type: 'Feature',
            properties: { id: 'ward-test-99', wardNumber: 'W-99', name: 'Test GeoJSON Ward' },
            geometry: {
              type: 'Polygon',
              coordinates: [[[73.8, 18.5], [73.82, 18.5], [73.82, 18.52], [73.8, 18.52], [73.8, 18.5]]],
            },
          },
        ],
      },
    },
  });
  assert.equal(importRes.statusCode, 201);
  assert.equal(importRes.json().importedCount, 1);

  const wardCreateRes = await app.inject({
    method: 'POST',
    url: '/api/onboarding/wards',
    headers: { 'x-kulo-demo-user': 'usr-admin' },
    payload: {
      cityId: 'city-delhi',
      wardNumber: 'W-10',
      name: 'Riverbank Extension',
      centroidLat: 18.51,
      centroidLng: 73.87,
    },
  });
  assert.equal(wardCreateRes.statusCode, 201);

  const bldgCreateRes = await app.inject({
    method: 'POST',
    url: '/api/onboarding/buildings',
    headers: { 'x-kulo-demo-user': 'usr-admin' },
    payload: {
      cityId: 'city-delhi',
      wardId: wardCreateRes.json().id,
      name: 'Extension Primary School',
      facilityType: 'SCHOOL',
      address: '10 Riverbank Rd',
      lat: 18.51,
      lng: 73.87,
    },
  });
  assert.equal(bldgCreateRes.statusCode, 201);

  // 6. Alert evaluation, notifications, threshold edit, and intervention status update
  const evalRes = await app.inject({
    method: 'POST',
    url: '/api/alerts/evaluate',
    headers: { 'x-kulo-demo-user': 'usr-admin' },
    payload: { cityId: 'city-delhi' },
  });
  assert.equal(evalRes.statusCode, 200);
  assert.ok(evalRes.json().evaluatedSensors >= 30);

  const notifRes = await app.inject({ method: 'GET', url: '/api/notifications?cityId=city-delhi' });
  assert.equal(notifRes.statusCode, 200);
  assert.ok(notifRes.json().channels.some((c: { channel: string; status: string }) => c.channel === 'IN_APP' && c.status === 'ACTIVE'));

  const thrRes = await app.inject({
    method: 'PATCH',
    url: '/api/thresholds/thr-in-co2',
    headers: { 'x-kulo-demo-user': 'usr-admin' },
    payload: { advisoryValue: 800, attentionValue: 1000, highValue: 1500, criticalValue: 2500 },
  });
  assert.equal(thrRes.statusCode, 200);

  const intPatchRes = await app.inject({
    method: 'PATCH',
    url: '/api/interventions/int-02',
    headers: { 'x-kulo-demo-user': 'usr-admin' },
    payload: { status: 'COMPLETED', afterMetricValue: 780, outcome: 'Exhaust fan belt replaced' },
  });
  assert.equal(intPatchRes.statusCode, 200);
  assert.equal(intPatchRes.json().status, 'COMPLETED');

  // 7. Data source connector checks return honest UNAVAILABLE when unconfigured
  const openAqTest = await app.inject({
    method: 'POST',
    url: '/api/data-sources/src-openaq/test',
    headers: { 'x-kulo-demo-user': 'usr-admin' },
  });
  assert.equal(openAqTest.statusCode, 200);
  assert.equal(openAqTest.json().status, 'UNAVAILABLE');

  const openAqSync = await app.inject({
    method: 'POST',
    url: '/api/data-sources/src-openaq/sync',
    headers: { 'x-kulo-demo-user': 'usr-admin' },
    payload: { cityId: 'city-delhi' },
  });
  assert.equal(openAqSync.statusCode, 200);
  assert.equal(openAqSync.json().synced, false);

  // 7b. Sensor maintenance & calibration logging
  const maintRes = await app.inject({
    method: 'POST',
    url: '/api/sensors/sen-out-01/maintenance',
    headers: { 'x-kulo-demo-user': 'usr-admin' },
    payload: {
      actionType: 'CALIBRATION',
      performedBy: 'QA Engineer',
      notes: 'Zero/span check verified',
      nextDueDays: 180,
    },
  });
  assert.equal(maintRes.statusCode, 201);

  const senDetailRes = await app.inject({ method: 'GET', url: '/api/sensors/sen-out-01' });
  assert.equal(senDetailRes.statusCode, 200);
  assert.ok(senDetailRes.json().maintenanceLogs.length >= 2);

  // 8. Reports & CSV / JSON export
  const repRes = await app.inject({ method: 'GET', url: '/api/reports/city?entityId=city-delhi' });
  assert.equal(repRes.statusCode, 200);
  assert.equal(repRes.json().reportType, 'CITY_ENVIRONMENTAL_REPORT');

  const csvRes = await app.inject({ method: 'GET', url: '/api/analytics/export?parameter=PM2_5&hours=24' });
  assert.equal(csvRes.statusCode, 200);
  assert.match(String(csvRes.headers['content-type']), /text\/csv/);

  const jsonExportRes = await app.inject({ method: 'GET', url: '/api/analytics/export?parameter=PM2_5&hours=24&format=json' });
  assert.equal(jsonExportRes.statusCode, 200);
  assert.ok(jsonExportRes.json().count > 0);

  // 9. Atmospheric endpoints: heatmap (POINT/INTERPOLATED/WARD), wind, dispersion, forecast, and early-warnings
  const hmRes = await app.inject({
    method: 'GET',
    url: '/api/atmospheric/heatmap?cityId=city-delhi&pollutant=PM2_5&mode=INTERPOLATED&sourceMode=DEMO',
  });
  assert.equal(hmRes.statusCode, 200);
  const hm = hmRes.json();
  assert.equal(hm.pollutant, 'PM2_5');
  assert.ok(hm.points.length > 0);
  assert.ok(hm.interpolatedCells.length > 0);
  assert.equal(hm.interpolatedCells[0].classification, 'INTERPOLATED');
  assert.ok(hm.wardAggregates.length >= 267);

  const nh3Res = await app.inject({
    method: 'GET',
    url: '/api/atmospheric/heatmap?cityId=city-delhi&pollutant=NH3&mode=POINT&sourceMode=DEMO',
  });
  assert.equal(nh3Res.statusCode, 200);
  assert.equal(nh3Res.json().dataAvailable, false);

  const dispRes = await app.inject({
    method: 'GET',
    url: '/api/atmospheric/dispersion?cityId=city-delhi&level=MODELLED&pollutant=PM2_5&sourceMode=DEMO',
  });
  assert.equal(dispRes.statusCode, 200);
  assert.equal(dispRes.json().level3Architecture.status, 'UNAVAILABLE');

  const warnRes = await app.inject({
    method: 'GET',
    url: '/api/atmospheric/early-warnings?cityId=city-delhi',
  });
  assert.equal(warnRes.statusCode, 200);
  assert.ok(warnRes.json().alerts.length > 0);
  assert.ok(warnRes.json().alerts[0].recommendedAction);

  const alertPatchRes = await app.inject({
    method: 'PATCH',
    url: '/api/alerts/alt-01',
    headers: { 'x-kulo-demo-user': 'usr-admin' },
    payload: { status: 'UNDER_INVESTIGATION' },
  });
  assert.equal(alertPatchRes.statusCode, 200);
  assert.equal(alertPatchRes.json().status, 'UNDER_INVESTIGATION');

  // 10. Integrated Ward Intelligence Centre: 250 MCD KPIs, null missing-data rule, rankings, zones, compare, CSV export
  const wiRes = await app.inject({
    method: 'GET',
    url: '/api/ward-intelligence/overview?cityId=city-delhi&window=24H',
  });
  assert.equal(wiRes.statusCode, 200);
  const wi = wiRes.json();
  assert.ok(wi.kpis.mcdTotalWards >= 250);
  assert.equal(wi.kpis.ndmcWards, 9);
  assert.equal(wi.kpis.cantonmentWards, 8);
  assert.ok(wi.kpis.validObservationWards >= 245);
  assert.ok(wi.kpis.cityWidePm25 !== null);
  assert.ok(wi.rankings.highestPm25.entries.length > 0);
  assert.ok(wi.zones.length >= 14);
  assert.ok(wi.attentionWards.length > 0);

  // 11. Device integration & provisioning -> test-ingest promotion to DEPLOYED_LIVE
  const regDevRes = await app.inject({
    method: 'POST',
    url: '/api/devices/register',
    headers: { 'x-kulo-demo-user': 'usr-admin' },
    payload: {
      nodeId: 'KULO-HW-TEST-99',
      name: 'Test Integration Node',
      wardId: 'delhi-mcd-104',
      protocol: 'HTTP_WEBHOOK',
    },
  });
  assert.equal(regDevRes.statusCode, 201);
  assert.equal(regDevRes.json().deploymentType, 'PROVISIONED_PENDING');

  const testIngestRes = await app.inject({
    method: 'POST',
    url: `/api/devices/${regDevRes.json().sensorId}/test-ingest`,
    headers: { 'x-kulo-demo-user': 'usr-admin' },
  });
  assert.equal(testIngestRes.statusCode, 200);
  assert.equal(testIngestRes.json().deploymentType, 'DEPLOYED_LIVE');

  const cmpIds = wi.rankings.highestPm25.entries.slice(0, 3).map((e: any) => e.wardId).join(',');
  const cmpRes = await app.inject({
    method: 'GET',
    url: `/api/ward-intelligence/compare?cityId=city-delhi&wardIds=${encodeURIComponent(cmpIds)}&window=24H`,
  });
  assert.equal(cmpRes.statusCode, 200);
  const cmp = cmpRes.json();
  assert.equal(cmp.wards.length, 3);
  assert.ok(cmp.hourlySeries.length > 0);
  assert.ok(cmp.pollutantMatrix.length >= 6);
  assert.equal(cmp.periodDeltas.length, 3);

  const wiCsvRes = await app.inject({
    method: 'GET',
    url: '/api/ward-intelligence/export?cityId=city-delhi&jurisdiction=MCD',
  });
  assert.equal(wiCsvRes.statusCode, 200);
  assert.match(String(wiCsvRes.headers['content-type']), /text\/csv/);
  assert.ok(wiCsvRes.body.split('\n').length >= 250);

  await app.close();
});

test('MQTT payload parser validates telemetry JSON strictly', () => {
  const valid = parseMqttTelemetryMessage(
    JSON.stringify({ nodeId: 'KULO-OUT-101', observedAt: '2026-11-29T12:00:00Z', readings: { PM2_5: 22.4 } })
  );
  assert.equal(valid.valid, true);
  assert.equal(valid.data?.nodeId, 'KULO-OUT-101');

  const invalid = parseMqttTelemetryMessage('{bad-json');
  assert.equal(invalid.valid, false);
});

test('RBAC, Authentication & Geographic Isolation: Test Cases 1-8', async () => {
  const { app } = await buildApp({
    dbPath: ':memory:',
    env: { demoMode: true, enableLiveWeather: false },
  });
  const devPass = process.env.DEV_TEST_PASSWORD || 'KuloDev#2026!';

  const loginAs = async (email: string, password = devPass) => {
    const res = await app.inject({
      method: 'POST',
      url: '/api/auth/login',
      payload: { email, password },
    });
    return { status: res.statusCode, body: res.json(), setCookie: res.headers['set-cookie'] };
  };

  // Test Case 1: School Administrator (bldg-01 only)
  const schoolLogin = await loginAs('school01@kulo-delhi.demo');
  assert.equal(schoolLogin.status, 200);
  assert.equal(schoolLogin.body.defaultRoute, '/app/building-overview');
  const schHdr = { authorization: `Bearer ${schoolLogin.body.token}` };

  const schBldgs = await app.inject({ method: 'GET', url: '/api/buildings', headers: schHdr });
  assert.equal(schBldgs.statusCode, 200);
  assert.equal(schBldgs.json().buildings.length, 1);
  assert.equal(schBldgs.json().buildings[0].id, 'bldg-01');

  const schOtherBldg = await app.inject({ method: 'GET', url: '/api/buildings/bldg-02', headers: schHdr });
  assert.equal(schOtherBldg.statusCode, 403);

  const schCityOv = await app.inject({ method: 'GET', url: '/api/cities/city-delhi/overview', headers: schHdr });
  assert.equal(schCityOv.statusCode, 403);

  const schWardIntel = await app.inject({ method: 'GET', url: '/api/ward-intelligence/overview', headers: schHdr });
  assert.equal(schWardIntel.statusCode, 403);

  // Test Case 2: Ward 104 Administrator (delhi-mcd-104 only)
  const wardLogin = await loginAs('ward104@kulo-delhi.demo');
  assert.equal(wardLogin.status, 200);
  assert.equal(wardLogin.body.defaultRoute, '/app/ward-overview');
  const wardHdr = { authorization: `Bearer ${wardLogin.body.token}` };

  const w104 = await app.inject({ method: 'GET', url: '/api/wards/delhi-mcd-104', headers: wardHdr });
  assert.equal(w104.statusCode, 200);

  const w206 = await app.inject({ method: 'GET', url: '/api/wards/delhi-mcd-206', headers: wardHdr });
  assert.equal(w206.statusCode, 403);

  const wardCityOv = await app.inject({ method: 'GET', url: '/api/cities/city-delhi/overview', headers: wardHdr });
  assert.equal(wardCityOv.statusCode, 403);

  // Test Case 3: Zone Administrator (West Zone only)
  const zoneLogin = await loginAs('zone.west@kulo-delhi.demo');
  assert.equal(zoneLogin.status, 200);
  assert.equal(zoneLogin.body.defaultRoute, '/app/zone-overview');
  const zoneHdr = { authorization: `Bearer ${zoneLogin.body.token}` };

  const zoneWi = await app.inject({ method: 'GET', url: '/api/ward-intelligence/overview', headers: zoneHdr });
  assert.equal(zoneWi.statusCode, 200);
  assert.ok(zoneWi.json().wards.length > 0);
  assert.ok(zoneWi.json().wards.every((w: any) => w.zoneLabel === 'West Zone'));

  const zoneCrossWard = await app.inject({ method: 'GET', url: '/api/wards/delhi-mcd-206', headers: zoneHdr });
  assert.equal(zoneCrossWard.statusCode, 403);

  // Test Case 4: City Administrator (Full Delhi city, cannot access platform overview or create SUPER_ADMIN)
  const cityLogin = await loginAs('admin@kulo-delhi.demo');
  assert.equal(cityLogin.status, 200);
  assert.equal(cityLogin.body.defaultRoute, '/app/city-overview');
  const cityHdr = { authorization: `Bearer ${cityLogin.body.token}` };

  const cityPlat = await app.inject({ method: 'GET', url: '/api/platform/overview', headers: cityHdr });
  assert.equal(cityPlat.statusCode, 403);

  const escalateRes = await app.inject({
    method: 'POST',
    url: '/api/users',
    headers: cityHdr,
    payload: {
      name: 'Attempted Escalation',
      email: 'esc@kulo-delhi.demo',
      password: 'Password123!',
      role: 'PLATFORM_SUPER_ADMIN',
    },
  });
  assert.equal(escalateRes.statusCode, 403);

  // Test Case 5: Platform Super Admin
  const superLogin = await loginAs('superadmin@kulo-platform.demo');
  assert.equal(superLogin.status, 200);
  assert.equal(superLogin.body.defaultRoute, '/platform/dashboard');
  const superPlat = await app.inject({
    method: 'GET',
    url: '/api/platform/overview',
    headers: { authorization: `Bearer ${superLogin.body.token}` },
  });
  assert.equal(superPlat.statusCode, 200);

  // Test Case 6 & 7: Suspend user -> revokes existing session & blocks login; re-scope -> updates permissions
  const suspRes = await app.inject({
    method: 'PATCH',
    url: '/api/users/usr-bldg',
    headers: cityHdr,
    payload: { accountStatus: 'SUSPENDED' },
  });
  assert.equal(suspRes.statusCode, 200);

  const postSuspApi = await app.inject({ method: 'GET', url: '/api/buildings/bldg-01', headers: schHdr });
  assert.equal(postSuspApi.statusCode, 401);

  const postSuspLogin = await loginAs('school01@kulo-delhi.demo');
  assert.equal(postSuspLogin.status, 403);

  // Reactivate and re-scope usr-bldg from bldg-01 to bldg-02
  await app.inject({
    method: 'PATCH',
    url: '/api/users/usr-bldg',
    headers: cityHdr,
    payload: { accountStatus: 'ACTIVE', assignedBuildingId: 'bldg-02' },
  });
  const reLogin = await loginAs('school01@kulo-delhi.demo');
  assert.equal(reLogin.status, 200);
  const reHdr = { authorization: `Bearer ${reLogin.body.token}` };
  assert.equal((await app.inject({ method: 'GET', url: '/api/buildings/bldg-02', headers: reHdr })).statusCode, 200);
  assert.equal((await app.inject({ method: 'GET', url: '/api/buildings/bldg-01', headers: reHdr })).statusCode, 403);

  // Test Case 8: Password reset & logout revokes session
  const forgotRes = await app.inject({
    method: 'POST',
    url: '/api/auth/forgot-password',
    payload: { email: 'ward104@kulo-delhi.demo' },
  });
  assert.equal(forgotRes.statusCode, 200);
  const token = forgotRes.json().devResetToken;
  assert.ok(token);

  const resetRes = await app.inject({
    method: 'POST',
    url: '/api/auth/reset-password',
    payload: { token, newPassword: 'NewWardPassword#2026' },
  });
  assert.equal(resetRes.statusCode, 200);
  // Old ward104 session was revoked by reset
  assert.equal((await app.inject({ method: 'GET', url: '/api/wards/delhi-mcd-104', headers: wardHdr })).statusCode, 401);
  // New password logs in cleanly
  assert.equal((await loginAs('ward104@kulo-delhi.demo', 'NewWardPassword#2026')).status, 200);

  await app.close();
});

test('Fog monitor, building outdoorContext, and notification webhook channels', async () => {
  const { app } = await buildApp({ dbPath: ':memory:' });

  const fogRes = await app.inject({ method: 'GET', url: '/api/atmospheric/fog-monitor?cityId=city-delhi' });
  assert.equal(fogRes.statusCode, 200);
  const fog = fogRes.json();
  assert.ok(fog.kpis.totalWards >= 250);
  assert.ok(fog.corridors.length === 4);
  assert.ok(fog.trend24h.length > 0);
  assert.ok(fog.wards.length >= 250);

  const bldgRes = await app.inject({
    method: 'GET',
    url: '/api/buildings/bldg-01',
    headers: { 'x-kulo-demo-user': 'usr-admin' },
  });
  assert.equal(bldgRes.statusCode, 200);
  const bldg = bldgRes.json();
  assert.ok(bldg.outdoorContext !== undefined);
  assert.ok(bldg.floors.length >= 1);

  const createCh = await app.inject({
    method: 'POST',
    url: '/api/notifications/channels',
    headers: { 'x-kulo-demo-user': 'usr-admin' },
    payload: {
      cityId: 'city-delhi',
      name: 'Ops Alert Relay',
      channelType: 'WEBHOOK',
      endpointUrl: 'local://test',
      minSeverity: 'ATTENTION',
    },
  });
  assert.equal(createCh.statusCode, 201);
  const chId = createCh.json().id;

  const testCh = await app.inject({
    method: 'POST',
    url: '/api/notifications/test',
    headers: { 'x-kulo-demo-user': 'usr-admin' },
    payload: { channelId: chId },
  });
  assert.equal(testCh.statusCode, 200);
  assert.equal(testCh.json().delivered, true);

  const listCh = await app.inject({
    method: 'GET',
    url: '/api/notifications/channels?cityId=city-delhi',
    headers: { 'x-kulo-demo-user': 'usr-admin' },
  });
  assert.equal(listCh.statusCode, 200);
  assert.ok(listCh.json().channels.some((c: { id: string }) => c.id === chId));

  const delCh = await app.inject({
    method: 'DELETE',
    url: `/api/notifications/channels/${chId}`,
    headers: { 'x-kulo-demo-user': 'usr-admin' },
  });
  assert.equal(delCh.statusCode, 200);

  await app.close();
});
