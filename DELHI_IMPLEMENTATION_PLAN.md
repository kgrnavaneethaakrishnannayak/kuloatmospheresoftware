# Delhi Implementation Plan — KULO City Air Intelligence

**Target City:** National Capital Territory (NCT) of Delhi, India (`city-delhi`)  
**Scope:** Evolve the existing modular monolith (`packages/shared`, `apps/api`, `apps/web`) from the illustrative Veridian Metro demo into a Delhi-first environmental intelligence product with authentic 2022 MCD 250-ward GIS, distinct NDMC and Delhi Cantonment layers, a dedicated public landing page (`/`), and purpose-built operational routes under `/app/*`.

## Architecture & Evolution Strategy
We preserve the working TypeScript monorepo (`packages/shared`, `apps/api`, `apps/web`), Fastify v5 + SQLite (`node:sqlite`) + PostGIS schema, RBAC model, quality engine, and Recharts analytics while upgrading:

1. **Phase 1 — Authentic Delhi GIS Ingestion & Validation**
   - Acquire and preserve untouched official MCD 250-ward 2022 GIS (`webmap.mcd.gov.in/data/ward_3.js`), 12 MCD Zones (`zone_4.js`), SEC Delhi 2022 delimitation reference PDF, and DataMeet NDMC (9) + Delhi Cantonment (8) + NCT Delhi outer boundary (`CC BY 4.0`).
   - Validate all 250 MCD ward IDs (1–250), names, geometry validity, geodesic areas, and CRS (`EPSG:4326`), documenting results in `docs/DELHI_GIS_VALIDATION.md`.
   - Extend SQLite (`wards.jurisdiction`, `wards.gis_source`) and PostgreSQL/PostGIS schema (`schema.postgres.sql`), add spatial point-in-polygon ward lookup (`scripts/import_delhi_gis.ts` + backend helper), and seed `city-delhi` with all 267 authentic spatial units (250 MCD + 9 NDMC + 8 Delhi Cantonment).

2. **Phase 2 — Dedicated Public Landing Page (`/`)**
   - Separate public product narrative at `/` from the operational workspace `/app/*`.
   - Editorial ClimateTech / municipal GIS aesthetic (deep navy/charcoal, restrained teal/cyan, thin borders, zero fake live KPIs).
   - Interactive real Delhi GIS preview map with all 267 real polygons, hover ward inspection, jurisdiction distinction, and truthful sensor status (`Geographic data loaded · Environmental sensors not connected` / `DEMO` toggle notice).

3. **Phase 3 — Flagship Delhi Live Map (`/app/map`)**
   - Upgrade GIS engine to **MapLibre GL JS** (`maplibre-gl`) with configurable OSM/CARTO basemap, proper attribution, Delhi zoom framing, and smooth vector rendering of all 267 ward polygons + 12 MCD zones + NCT boundary.
   - Interactive layer panel (MCD 250 Wards, MCD 12 Zones, NDMC, Delhi Cantonment, Outdoor Sensors, Indoor Public Buildings, Schools, Hospitals, Government Buildings, Public Facilities, Alerts, Monitoring Coverage, Weather overlay when LIVE, Pollution choropleth only where valid data exists).
   - Multi-dimensional filters, unified search (ward name/number, locality/zone, school/hospital/building, sensor ID) with zoom-to-feature, truthful legend, ward click drawer, and honest time controls.

4. **Phase 4–6 — Distinct Operational Modules (`/app/*`)**
   - `/app` — City Environmental Command Center (coverage, sensor health, ward & building watchlists, alerts, source freshness).
   - `/app/wards` & `/app/wards/:wardId` — Ward Intelligence directory (267 spatial units, jurisdiction/zone/coverage filters) and dedicated ward detail pages with individual boundary map, coverage, sensors, buildings, trends, alerts, and CSV export.
   - `/app/indoor`, `/app/buildings`, `/app/buildings/:buildingId` — First-class Indoor Intelligence module with facility-type filtering, floor/room hierarchy, CO2 ventilation & PM advisories, and dedicated building detail pages.
   - `/app/sensors` & `/app/sensors/:sensorId` — Sensor Network operations table and dedicated sensor detail pages (telemetry history, raw vs validated audit, calibration, power/communication, quality flags).

5. **Phase 7–8 — Analytics, Events, Reports, Interventions, Data Sources, Settings**
   - `/app/events`, `/app/analytics`, `/app/reports`, `/app/interventions`, `/app/data-sources` (dedicated Data Sources & Freshness route), `/app/settings` (City configuration & GeoJSON onboarding).
   - Pluggable live/external adapters (Open-Meteo Weather `LIVE` when online, OpenAQ v3, authorized CPCB/data.gov.in, KULO HTTP/MQTT) with strict `LIVE`, `DELAYED`, `STALE`, `EXTERNAL`, `DEMO`, `SIMULATED`, `UNAVAILABLE` provenance.

6. **Phase 9 — Automated QA & Verification**
   - Shared domain tests, API integration tests (verifying 250 MCD + 9 NDMC + 8 Cantonment wards, routes, RBAC, data quality, exports), TypeScript typecheck, production Vite build, and live server verification.
