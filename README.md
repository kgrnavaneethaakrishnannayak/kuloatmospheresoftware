# KULO City Air Intelligence

City-scale indoor and outdoor environmental monitoring, analytics, GIS spatial visualization, and municipal operations software (AQ-01 Ward-Level Air Quality Monitoring + AQ-07 Indoor Air Quality in Public Buildings).

## Key Capabilities
- **City Environmental Command Center:** Interactive GIS map (Leaflet + GeoJSON), restrained outdoor AQI summary (US EPA 2024 24h sub-index with explicit completeness & quality caveats), separate indoor building watchlist, transparent ward attention ranking, and sensor network health.
- **Live Spatial GIS Workspace:** Six toggleable map layers (Ward Conditions, Outdoor Sensors, Indoor Buildings, Spatial Hotspots, Live Weather Overlay, and Monitoring Coverage Gaps) with click-to-inspect detail drawers and a 24h time slider.
- **Ward Intelligence:** Ward-level parameter summaries compared against city baselines, OLS linear trend classification, multi-sensor inspection, alert history, and CSV export.
- **Indoor Environments & Public Buildings:** First-class indoor module (strictly separated from outdoor city AQI) with `City → Ward → Building → Floor → Room / Zone → Sensor` hierarchy, CO2 ventilation proxy advisories, particulate/thermal advisories, and role-based restriction of sensitive facilities.
- **Sensors & Network Health:** Inventory filters, calibration due dates, power/battery status, and raw-vs-validated observation audit log (raw records are retained; anomalous readings are flagged, not silently deleted).
- **Analytics, Events, Interventions & Reports:** Multi-entity time-series comparison, correlation explorer (with non-causation caveats), diurnal heatmaps, event/alert operator workflows, intervention before/after tracking, and printable/CSV reports.
- **Configurable City Onboarding:** 10-step administrator onboarding wizard supporting live GeoJSON ward boundary upload and validation.

## Quick Start (Local Development)

Prerequisites: **Node.js 22+** (verified on Node.js v24.15.0) and **npm**.

```bash
# 1. Install dependencies
npm install

# 2. Run both API (http://localhost:4000) and Web UI (http://localhost:5175)
npm run dev
```

Or run them separately:
```bash
npm run dev -w apps/api
npm run dev -w apps/web
```

Open `http://localhost:5175` in your browser.

## Demo Mode & Data Honesty
By default (`DEMO_MODE=true`), the platform seeds an illustrative pilot city (**Veridian Metro (Demo Pilot — Illustrative Geography)**) and displays a persistent **`DEMO DATA — NOT LIVE MEASUREMENTS`** banner across the interface. Weather conditions are fetched live from Open-Meteo (`LIVE`) when online and `ENABLE_LIVE_WEATHER=true`; unconfigured external feeds (OpenAQ, CPCB, KULO MQTT) honestly show `UNAVAILABLE`.

## Scripts
- `npm run dev` — Start Fastify API and Vite React frontend concurrently
- `npm run build` — Build `packages/shared`, `apps/api`, and `apps/web`
- `npm run typecheck` — TypeScript check across all workspaces
- `npm test` — Run unit and API integration tests
