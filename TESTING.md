# Testing Guide — KULO City Air Intelligence

## Automated Tests
Run all workspace unit and API integration tests:
```bash
npm test
```

### Coverage
- **`packages/shared/src/shared.test.ts`:**
  - US EPA 24h AQI computation and refusal when data completeness is <50%
  - Indoor CO2 ventilation proxy advisories and non-safety-guarantee disclaimer
  - Data quality engine checks (`OUT_OF_RANGE`, spike `SUSPECT`, stuck-value `SENSOR_FAULT`)
  - Sensor freshness classification (`ONLINE`, `DELAYED`, `OFFLINE`)
  - RBAC permission enforcement across roles
- **`apps/api/src/api.test.ts`:**
  - `/api/health` and `/api/cities/:cityId/overview` (indoor/outdoor separation, coverage gaps, weather unavailable state)
  - Server-side RBAC enforcement (`PUBLIC_USER` blocked from private buildings and alert mutations)
  - `POST /api/ingest` preserving raw out-of-range measurements while setting `validatedValue = null`
  - `POST /api/onboarding/import-wards` GeoJSON FeatureCollection import
  - `/api/reports/city` and `/api/analytics/export` CSV output

## Type Checking & Production Build
```bash
npm run typecheck
npm run build
```
