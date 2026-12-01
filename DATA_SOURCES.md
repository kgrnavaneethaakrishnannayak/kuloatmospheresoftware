# Data Sources & Integration Strategy

KULO uses a pluggable data-source architecture and never fabricates live measurements. Every dataset carries a status badge: `LIVE`, `DELAYED`, `STALE`, `DEMO`, `SIMULATED`, `UNAVAILABLE`, or `ESTIMATED`.

## Integrated & Ready Adapters

1. **Open-Meteo Weather API (`src-open-meteo`)**
   - **Type:** Live meteorological API (no API key required).
   - **Parameters:** Temperature, relative humidity, wind speed, wind direction, precipitation, surface pressure.
   - **Attribution:** Weather data by Open-Meteo.com (CC BY 4.0).
   - **Behavior:** Live when `ENABLE_LIVE_WEATHER=true` and internet access is available (`LIVE`); cleanly reports `UNAVAILABLE` if offline or disabled. Kept strictly separate from air-quality sensor observations.

2. **KULO Demo Simulation Engine (`src-demo-sim`)**
   - **Type:** Synthetic development/evaluation generator (`DEMO_MODE=true`).
   - **Behavior:** Generates realistic diurnal outdoor PM/NO2/O3 and school/clinic indoor CO2/PM profiles, plus intentional stuck-value, out-of-range, calibration-due, and outage cases. Always labeled `DEMO` / `SIMULATED`.

3. **OpenAQ Global Air Quality API v3 (`src-openaq`)**
   - **Type:** Public environmental API adapter.
   - **Requirement:** `OPENAQ_API_KEY` environment variable.
   - **Status when unconfigured:** `UNAVAILABLE` (with setup instructions displayed in Administration → Data Sources).

4. **CPCB / Government Reference AQ Feed (`src-cpcb`)**
   - **Type:** Official regulatory data feed adapter (authorized API access only; website scraping is prohibited).
   - **Requirement:** `CPCB_API_KEY` and `CPCB_API_ENDPOINT`.
   - **Status when unconfigured:** `UNAVAILABLE`.

5. **KULO Hardware Network (`src-kulo-mqtt` & `POST /api/ingest`)**
   - **Type:** First-party IoT ingestion via HTTP REST (`/api/ingest`) or MQTT broker (`MQTT_BROKER_URL`).
   - **Behavior:** Every ingested reading runs through `evaluateObservationQuality` before persistence; raw readings are preserved alongside quality flags.
