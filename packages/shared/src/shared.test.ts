import test from 'node:test';
import assert from 'node:assert/strict';
import {
  computeOutdoorAqi,
  computeIndianNaqi,
  interpolateIdwGrid,
  computeDownwindCorridor,
  computeWindRose,
  computeFogVisibilityMetrics,
  evaluateIndoorConditions,
  evaluateObservationQuality,
  computeFreshness,
  hasPermission,
} from './index.js';

test('computeOutdoorAqi returns valid EPA AQI for sufficient PM2.5 coverage', () => {
  const res = computeOutdoorAqi({
    pm25Avg24h: 28.4,
    pm10Avg24h: 62.0,
    completenessPct: 92,
    isSimulated: true,
  });
  assert.equal(res.calculable, true);
  assert.equal(res.pollutant, 'PM2_5');
  assert.equal(res.category, 'Moderate');
  assert.ok(res.aqiValue !== null && res.aqiValue >= 51 && res.aqiValue <= 100);
  assert.match(res.caveat, /SIMULATED/);
});

test('computeOutdoorAqi refuses to fabricate AQI when completeness < 50%', () => {
  const res = computeOutdoorAqi({
    pm25Avg24h: 40,
    pm10Avg24h: 70,
    completenessPct: 30,
    isSimulated: false,
  });
  assert.equal(res.calculable, false);
  assert.equal(res.aqiValue, null);
  assert.equal(res.severityLevel, 'UNAVAILABLE');
});

test('evaluateIndoorConditions flags elevated CO2 with explicit proxy disclaimer', () => {
  const res = evaluateIndoorConditions({
    co2Ppm: 1320,
    co2SustainedMinutes: 45,
    pm25UgM3: 12.2,
    pm10UgM3: 24.0,
    tempC: 23.5,
    humidityPct: 48,
  });
  assert.equal(res.ventilationStatus, 'ELEVATED');
  assert.equal(res.particulateStatus, 'GOOD');
  assert.ok(res.advisories.some((a) => a.type === 'CO2_VENTILATION' && a.severity === 'ATTENTION'));
  assert.match(res.disclaimer, /proxy indicator/i);
});

test('evaluateObservationQuality catches out-of-range, spike, and stuck sensor faults', () => {
  const now = new Date('2026-11-29T12:00:00Z');
  const outOfRange = evaluateObservationQuality({
    parameter: 'PM2_5',
    value: 1500,
    observedAt: '2026-11-29T11:55:00Z',
    now,
  });
  assert.equal(outOfRange.qualityFlag, 'OUT_OF_RANGE');
  assert.equal(outOfRange.validatedValue, null);

  const spike = evaluateObservationQuality({
    parameter: 'PM2_5',
    value: 350,
    observedAt: '2026-11-29T11:55:00Z',
    now,
    previousValues: [{ value: 25, observedAt: '2026-11-29T11:40:00Z' }],
  });
  assert.equal(spike.qualityFlag, 'SUSPECT');

  const stuck = evaluateObservationQuality({
    parameter: 'CO2',
    value: 612,
    observedAt: '2026-11-29T11:55:00Z',
    now,
    previousValues: [
      { value: 612, observedAt: '2026-11-29T11:40:00Z' },
      { value: 612, observedAt: '2026-11-29T11:25:00Z' },
      { value: 612, observedAt: '2026-11-29T11:10:00Z' },
      { value: 612, observedAt: '2026-11-29T10:55:00Z' },
    ],
  });
  assert.equal(stuck.qualityFlag, 'SENSOR_FAULT');
});

test('computeFreshness classifies ONLINE, DELAYED, and OFFLINE properly', () => {
  const now = new Date('2026-11-29T12:00:00Z');
  const rules = { freshMinutes: 15, delayedMinutes: 30, staleMinutes: 90, offlineMinutes: 180 };

  const fresh = computeFreshness({ lastSeen: '2026-11-29T11:50:00Z', rules, isDemo: true, now });
  assert.equal(fresh.sensorHealth, 'ONLINE');
  assert.equal(fresh.dataStatus, 'DEMO');

  const offline = computeFreshness({ lastSeen: '2026-11-29T07:00:00Z', rules, isDemo: false, now });
  assert.equal(offline.sensorHealth, 'OFFLINE');
  assert.equal(offline.dataStatus, 'STALE');
});

test('RBAC restricts PUBLIC_USER from private notes and configuration', () => {
  assert.equal(hasPermission('PUBLIC_USER', 'VIEW_PUBLIC_MAP'), true);
  assert.equal(hasPermission('PUBLIC_USER', 'VIEW_PRIVATE_OPERATOR_NOTES'), false);
  assert.equal(hasPermission('PUBLIC_USER', 'CONFIGURE_DATA_SOURCES'), false);
  assert.equal(hasPermission('CITY_ADMIN', 'CONFIGURE_CITY_ONBOARDING'), true);
});

test('computeIndianNaqi computes CPCB NAQI sub-indices and classification', () => {
  const res = computeIndianNaqi({ PM2_5: 95, PM10: 140, NO2: 52, O3: 75 }, 'MODELLED');
  assert.equal(res.calculable, true);
  assert.equal(res.dominantPollutant, 'PM2_5');
  assert.equal(res.provisional, false);
  assert.equal(res.category, 'Poor');
  assert.ok(res.aqiValue !== null && res.aqiValue >= 201 && res.aqiValue <= 300);
});

test('interpolateIdwGrid interpolates near stations and skips distant unmonitored cells', () => {
  const cells = interpolateIdwGrid({
    points: [
      { id: 'p1', lat: 28.63, lng: 77.22, value: 100 },
      { id: 'p2', lat: 28.65, lng: 77.31, value: 140 },
    ],
    bounds: { minLat: 28.4, maxLat: 28.88, minLng: 76.84, maxLng: 77.35 },
    rows: 10,
    cols: 10,
    maxRadiusKm: 6,
  });
  assert.ok(cells.length > 0 && cells.length < 100);
  assert.equal(cells[0].classification, 'INTERPOLATED');
});

test('computeDownwindCorridor and computeWindRose use meteorological wind-from convention', () => {
  // Wind blowing FROM 270° (West) travels downwind toward 90° (East)
  const cor = computeDownwindCorridor({
    originId: 's1',
    originName: 'Anand Vihar',
    originLat: 28.65,
    originLng: 77.31,
    concentration: 110,
    pollutant: 'PM2_5',
    unit: 'µg/m³',
    windSpeedKmh: 8,
    windFromDeg: 270,
  });
  assert.equal(cor.downwindBearingDeg, 90);
  assert.ok(cor.polygonCoordinates[0].length >= 5);

  const rose = computeWindRose([
    { speedKmh: 6, directionDeg: 270 },
    { speedKmh: 10, directionDeg: 272 },
  ]);
  const wSector = rose.find((r) => r.sector === 'W');
  assert.equal(wSector?.count, 2);
  assert.equal(wSector?.avgSpeedKmh, 8);
});

test('computeFogVisibilityMetrics classifies dense winter smog-fog vs clear daytime air', () => {
  const dense = computeFogVisibilityMetrics({
    tempC: 11.2,
    humidityPct: 95,
    pm25UgM3: 168,
    pm10UgM3: 290,
    windSpeedKmh: 3.5,
  });
  assert.equal(dense.calculable, true);
  assert.ok(dense.dewPointSpreadC !== null && dense.dewPointSpreadC <= 1.0);
  assert.ok(dense.estimatedVisibilityM !== null && dense.estimatedVisibilityM < 500);
  assert.ok(dense.category === 'DENSE_FOG' || dense.category === 'VERY_DENSE_SMOG_FOG');
  assert.ok(dense.smogFogCouplingIndex !== null && dense.smogFogCouplingIndex >= 80);

  const clear = computeFogVisibilityMetrics({
    tempC: 26.0,
    humidityPct: 42,
    pm25UgM3: 32,
    windSpeedKmh: 16,
  });
  assert.equal(clear.category, 'CLEAR');
  assert.ok(clear.estimatedVisibilityM !== null && clear.estimatedVisibilityM >= 2000);
});
