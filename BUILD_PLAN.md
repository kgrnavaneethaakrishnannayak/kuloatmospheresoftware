# KULO City Air Intelligence — Build Plan

## 1. Repository Audit
- **Initial State:** Greenfield workspace containing only `KULO_CITY_AIR_INTELLIGENCE_ANTIGRAVITY_MASTER_SPEC.md`.
- **Available Runtime:** Node.js v24.15.0, npm 11.12.1, Python 3.12.10, Git 2.54.0, Docker CLI.
- **Architectural Choice:** Modular Monolith using npm workspaces:
  - `packages/shared`: Shared TypeScript domain types, parameter catalog, scientific AQI/guideline thresholds (WHO 2021, US EPA, India CPCB NAQI), data quality validation rules, freshness rules, and RBAC matrix.
  - `apps/api`: Fastify + TypeScript REST & WebSocket API, SQLite persistence (`node:sqlite` for zero-config local execution) + PostgreSQL/PostGIS schema (`schema.postgres.sql`), Open-Meteo live weather connector, pluggable OpenAQ/CPCB/KULO MQTT/HTTP ingestion adapters, CSV/JSON report export, and automated test suite.
  - `apps/web`: React + TypeScript + Vite + Tailwind CSS v3/v4 operational GIS UI, Leaflet + OpenStreetMap/CartoDB GIS maps, Recharts time-series & correlation charts, TanStack Query, Zustand, and 11 primary operational modules plus 10-step City Onboarding wizard.

## 2. Implementation Phases
1. **Phase 1 — Foundation:** Workspace setup, design tokens, `packages/shared` scientific engine, SQLite database + seed data for an explicitly labeled illustrative demo city (*Veridian Metro — Illustrative Demo City*), authentication & 6-role RBAC, global `DEMO DATA — NOT LIVE MEASUREMENTS` indicator.
2. **Phase 2 — Backend Core & Data Connectors:** Fastify REST endpoints (`/api/cities`, `/api/wards`, `/api/buildings`, `/api/sensors`, `/api/observations`, `/api/alerts`, `/api/events`, `/api/interventions`, `/api/analytics`, `/api/reports`, `/api/data-sources`, `/api/onboarding`, `/api/health`, `/api/auth`), WebSocket stream, Open-Meteo live weather integration, OpenAQ/CPCB/MQTT adapter stubs with honest `UNAVAILABLE` states when keys are absent, and rate limiting/validation.
3. **Phase 3 — Frontend Shell & GIS Command Center:** Compact left sidebar (11 modules), operational top bar, global search (`Ctrl+K`), City Overview Command Center, and full Live Map with Layers A–F (Ward Choropleth, Outdoor Sensors, Indoor Buildings, Spatial Hotspots, Weather, Data Coverage Gaps) + detail drawers.
4. **Phase 4 — Ward, Indoor, Building & Sensor Modules:** Ward Intelligence (comparisons, multi-sensor investigation), Indoor Environments (strictly separated from outdoor AQI, CO2/PM/comfort advisories), Building Directory & Floor/Room/Sensor hierarchy, Sensors & Network inventory + device telemetry/calibration detail drawer.
5. **Phase 5 — Events, Analytics, Reports, Interventions & Admin:** Rule-based Environmental Events & operator workflow, Alert acknowledgement/assignment/resolution, Analytics (multi-entity time-series, correlation with non-causation notice, hour-of-day heatmaps, slope trend classification, CSV/JSON export), Reports (City/Ward/Building/Sensor printable PDF + CSV), Interventions (before/after tracking), and Admin/Settings (6-role switcher, Data Sources, Thresholds, 10-step City Onboarding with GeoJSON upload, Audit Log).
6. **Phase 6 — Testing, Documentation & QA:** Automated unit/integration tests for models, data quality checks, AQI/threshold math, RBAC, and API routes; full documentation suite (`README.md`, `ARCHITECTURE.md`, `API.md`, `DATABASE_SCHEMA.md`, `DATA_SOURCES.md`, `DEMO_MODE.md`, `DEPLOYMENT.md`, `ENVIRONMENT_VARIABLES.md`, `TESTING.md`); live browser/API verification.

## 3. Architectural Decisions
- **Database:** `node:sqlite` (`DatabaseSync`) provides zero-dependency local persistence out of the box on Node 24; `apps/api/db/schema.postgres.sql` + `docker-compose.yml` provide the production PostgreSQL + PostGIS target.
- **Map Library:** Leaflet + GeoJSON + configurable OSM-compatible tile URLs (`VITE_MAP_TILE_URL`), avoiding hardcoded commercial API keys and supporting offline/canvas fallback if tile servers are unreachable.
- **Scientific Integrity:** Indoor and outdoor metrics are never blended into a single score. Outdoor AQI uses explicit US EPA / CPCB / WHO sub-index formulas with averaging period & quality caveats; indoor CO2 & PM2.5 use documented ASHRAE/WHO indoor guidance without claiming safety guarantees.
