# KULO CITY AIR INTELLIGENCE — MASTER BUILD SPECIFICATION
## Antigravity / AI Coding Agent Project Brief

**Project:** KULO City Air Intelligence Platform  
**Product type:** City-scale indoor + outdoor environmental monitoring, analytics, operations and decision-support software  
**Initial scope:** One configurable pilot city; architecture must be city-agnostic and scalable to multiple cities later  
**Problem statements:** AQ-01 Ward-Level Air Quality Monitoring + AQ-07 Indoor Air Quality in Public Buildings  
**Status:** Prototype software / MVP development  
**Primary objective:** Build a polished, credible, operationally useful web platform—not a generic AI dashboard.

---

# 0. HOW TO EXECUTE THIS SPECIFICATION

You are the lead product engineer, UX architect, GIS engineer, IoT platform architect, data engineer and frontend/backend developer.

Do not simply produce a design proposal. **Build the working application.**

Before coding:

1. Inspect the existing repository and its current architecture.
2. Preserve useful existing work.
3. Identify the current framework, packages, routes, database, components and deployment configuration.
4. Create `BUILD_PLAN.md` and `PROJECT_STATUS.md`.
5. Break the implementation into phases and execute them sequentially.
6. Do not stop after scaffolding, a static landing page, or a dashboard screenshot.
7. Every major control must work or have a clearly labelled prototype state.
8. Avoid unnecessary questions. Make reasonable, documented decisions and continue.
9. Do not fabricate live sensor readings or represent demo data as real measurements.
10. Use a data-source status label for every dataset: `LIVE`, `DELAYED`, `DEMO`, `SIMULATED`, `UNAVAILABLE`, or `STALE`.
11. If a data API requires keys, create a secure configuration pathway and an honest unavailable state. Never hardcode secrets.
12. Build the system for a single city initially, but make city, ward, building and sensor data configurable.
13. Use realistic seed data only for development/demo mode. Visibly label all simulated values.
14. Prioritize a high-quality usable product over excessive feature breadth.
15. Continuously run the application, test routes and fix errors.

At the end, provide:
- What is implemented
- What is functional
- What is simulated
- Which external APIs are connected
- Which API credentials are still required
- How to run the project
- Remaining limitations
- Recommended next engineering phase

---

# 1. PRODUCT VISION

## Product name

# KULO CITY AIR INTELLIGENCE

Possible interface tagline:

**A living environmental intelligence system for the city.**

Alternative tagline:

**Understand the air. See the city. Act on evidence.**

The product is a unified platform to observe, understand and manage environmental conditions across a city.

It integrates:

- Ward-level outdoor monitoring
- Street/area-level sensor stations
- Indoor public-building monitoring
- Schools and educational institutions
- Hospitals and healthcare facilities
- Municipal buildings
- Public facilities
- Weather and atmospheric conditions
- Sensor health and network status
- Environmental events
- Historical data and trend analysis
- Spatial visualization
- Action and intervention tracking

This is NOT simply an AQI website.

It is a **city environmental monitoring and decision-support system**.

Do not claim that no company or organization globally has built a similar platform. The product differentiation must be established through research and actual implementation—not unsupported superlatives.

---

# 2. INITIAL DEPLOYMENT STRATEGY — ONE CITY

The first version must focus on a single pilot city.

The selected city must be configurable through onboarding/configuration rather than permanently hardcoded into the application.

## City configuration

Create a city configuration object containing:

- City name
- State
- Country
- Timezone
- Geographic boundary
- Latitude/longitude
- Ward boundaries
- Ward names and IDs
- Population data, if sourced
- Municipal/local-government information, if sourced
- Pilot deployment locations
- Supported monitoring parameters

For initial development, allow a demo city to be configured using realistic example geography.

**Do not present an invented city deployment as a real KULO deployment.**

If actual city GIS data is unavailable:
- Use a clearly labelled demo configuration
- Allow GeoJSON upload
- Allow administrators to import ward boundaries
- Support OpenStreetMap-based map rendering
- Keep the GIS architecture replaceable

The pilot city can be selected later without redesigning the system.

---

# 3. PRODUCT USERS

Design role-aware workflows for the following user groups.

## 3.1 City Administrator / Municipal Command User

Needs:
- City-wide overview
- Ward comparison
- Pollution hotspots
- Indoor public-building overview
- Alerts requiring action
- Network status
- Trends
- Reports
- Intervention tracking

## 3.2 Environmental Officer

Needs:
- Sensor data
- Parameter analysis
- Quality indicators
- Pollution event investigation
- Spatial comparison
- Time-series analysis
- Exportable reports

## 3.3 Ward Officer

Needs:
- Assigned ward overview
- Local sensors
- Local alerts
- Pollution trends
- Nearby buildings
- Actions and status

## 3.4 School / Building Administrator

Needs:
- Their building only
- Room/classroom environmental conditions
- CO2/ventilation indicators
- Particulate readings
- Environmental alerts
- Simple recommended actions
- History and reports

## 3.5 Researcher / Analyst

Needs:
- Historical data
- Raw/processed data distinction
- Sensor metadata
- Quality flags
- Data export
- Comparison tools
- API access in later versions

## 3.6 Public User

Needs:
- Public map
- City and ward conditions
- Selected public-building status where appropriate
- Plain-language explanation
- Data freshness
- Accessibility
- No private administrative data

---

# 4. PRIMARY NAVIGATION

Create a disciplined navigation system.

Recommended main navigation:

1. **City Overview**
2. **Live Map**
3. **Ward Intelligence**
4. **Indoor Environments**
5. **Buildings**
6. **Sensors & Network**
7. **Environmental Events**
8. **Analytics**
9. **Reports**
10. **Interventions**
11. **Administration / Settings**

The interface must be designed around operational tasks, not a collection of arbitrary cards.

---

# 5. CITY OVERVIEW — COMMAND CENTER

This is the primary landing page after login.

The page must answer within seconds:

- What is the city's current environmental condition?
- Where are the worst conditions?
- Which wards require attention?
- Which public buildings have poor indoor conditions?
- Which sensors are offline?
- Is an environmental event developing?
- What should an operator investigate?

## Layout concept

### Top header

- KULO product mark
- Selected city
- Date/time
- Live-data status
- Search
- Notifications
- User profile
- City selector, initially one city

### Primary city map

Large, central map panel.

Display:
- Ward polygons
- Outdoor sensor locations
- Indoor building locations
- Environmental condition overlays
- Hotspots
- Alert markers
- Sensor status
- Layer controls

Map should be interactive:
- Zoom
- Pan
- Select ward
- Select sensor
- Select building
- Hover for summary
- Click for detailed drawer/panel
- Filter by parameter
- Toggle indoor/outdoor
- Toggle monitoring status
- Toggle alerts
- Time slider for historical views

### Summary indicators

Use a restrained set of high-value metrics:

- City air-quality summary
- PM2.5
- PM10
- CO2 where available
- Active environmental alerts
- Sensors online / total
- Data coverage
- Monitored wards
- Monitored buildings
- Indoor environments requiring attention

Avoid excessive KPI tiles.

### City condition timeline

A city-level 24-hour trend view:
- PM2.5
- PM10
- Temperature
- Humidity
- Selected pollutant

The user must be able to select:
- 1 hour
- 6 hours
- 24 hours
- 7 days
- 30 days
- Custom range

### Ward ranking / attention list

Show wards ranked by:
- Current condition
- Recent deterioration
- Alert level
- Data availability

Clearly explain the ranking methodology.

Do not invent an opaque composite score.

### Indoor building watchlist

Show buildings where:
- CO2 is elevated
- PM2.5 is elevated
- Data is stale
- Sensors are offline
- Environmental conditions have persisted

### Sensor network status

Display:
- Online
- Offline
- Delayed
- Maintenance
- Unknown

Show last-seen time.

### Recent events

Environmental events:
- Elevated PM
- Sudden changes
- Sensor outage
- Prolonged indoor CO2
- Data-quality issue
- Weather-related event, if supported

---

# 6. LIVE MAP — CORE EXPERIENCE

The map is one of the most important features.

Use a professional GIS-style map.

Recommended implementation:
- MapLibre GL JS or Leaflet
- OpenStreetMap-compatible tiles, subject to provider policy
- GeoJSON ward boundaries
- Configurable map provider
- Avoid hardcoded API keys
- Keep map provider abstracted

## Map layers

### Layer A — Ward-level condition

Colour wards according to the selected measurement or an explicitly documented index.

Possible options:
- PM2.5
- PM10
- CO2 only for indoor buildings, not ward outdoor air
- Temperature
- Humidity
- Air-quality category based on a documented standard where applicable

### Layer B — Outdoor sensors

Markers:
- Normal
- Attention
- Alert
- Offline
- Maintenance
- Unknown

Marker shape/colour should also be accessible through labels or patterns.

### Layer C — Indoor buildings

Building icons with:
- Facility type
- Indoor status
- Last update
- Alert status

Facility types:
- School
- Hospital
- Municipal office
- Government building
- Library
- Community facility
- Other public building

### Layer D — Pollution hotspots

Highlight:
- Spatial clusters
- Elevated measurements
- Persistent conditions
- Rapid changes

Do not call a hotspot a confirmed pollution source.

### Layer E — Weather

Where available:
- Temperature
- Wind
- Humidity
- Rain
- Wind direction
- Weather alerts

### Layer F — Data coverage

Show where the city has:
- Active monitoring
- No monitoring
- Poor coverage
- Offline sensors

This is important. The dashboard must communicate monitoring gaps rather than implying that the whole city is measured.

## Map interactions

Click a ward:
- Open ward detail drawer
- Show current conditions
- Trend chart
- Sensors
- Buildings
- Alerts
- Coverage

Click a sensor:
- Sensor detail
- Measurements
- Status
- Last communication
- Data-quality information
- Battery/power where available
- Historical graph

Click a building:
- Indoor dashboard
- Building details
- Room-level sensors
- Current conditions
- Alerts
- Recommendations

---

# 7. WARD INTELLIGENCE

Create a dedicated ward-level page.

## Ward profile

- Ward name and ID
- Boundary map
- Monitoring coverage
- Outdoor sensors
- Nearby public buildings
- Population or demographic information only when reliable data is sourced
- Local environmental trends

## Ward environmental summary

For each supported parameter:
- Current value
- Measurement unit
- Timestamp
- Data source
- Data freshness
- Quality flag
- Trend direction

## Comparison

Compare:
- Selected ward vs city average
- Selected ward vs other wards
- Selected ward vs previous time period

## Ward trends

- 24-hour
- 7-day
- 30-day
- Custom

## Environmental investigation

Allow users to:
- Select date/time
- Compare multiple sensors
- Observe spatial patterns
- Review alert history
- Export data

---

# 8. INDOOR ENVIRONMENT INTELLIGENCE

Create a dedicated Indoor Air Intelligence module.

This must be a first-class product module, not a small section buried in the city dashboard.

## Indoor overview

Display:
- Buildings monitored
- Rooms monitored
- Sensors online
- Buildings with active alerts
- CO2/ventilation conditions
- PM2.5
- PM10
- Temperature
- Relative humidity
- VOCs where supported

## Building directory

Search/filter by:
- Name
- Facility type
- Ward
- Monitoring status
- Alert status

Facility categories:
- Schools
- Hospitals
- Municipal offices
- Government buildings
- Libraries
- Community centres
- Other public facilities

## Building detail page

Header:
- Building name
- Type
- Ward
- Address
- Status
- Last data update

Overview:
- Indoor environmental summary
- Active alerts
- Sensor health
- Building monitoring coverage

## Floor / room model

Support a hierarchy:

City
→ Ward
→ Building
→ Floor (optional)
→ Room / Zone
→ Sensor

For MVP, room-level deployment can be optional.

## Room cards

Each room displays:
- PM2.5
- PM10
- CO2
- Temperature
- Relative humidity
- VOC, if available
- Timestamp
- Sensor health
- Trend

## Indoor recommendations

Use transparent rule-based logic first.

Examples:

### CO2 advisory

If CO2 exceeds a configurable threshold for a sustained period:
- Display ventilation advisory
- Explain the condition
- Show duration
- Recommend checking ventilation

Do not claim CO2 directly measures every pollutant or guarantees safety.

### Particulate advisory

If PM2.5/PM10 exceeds configured thresholds:
- Show elevated particulate alert
- Suggest investigation of possible sources
- Consider ventilation and filtration recommendations based on context

### Temperature/humidity advisory

Use configurable thresholds.

Explain that comfort and health thresholds depend on context and authoritative guidance.

## Optional automation

Architecture should allow future integration with:
- Air purifiers
- HVAC
- Smart ventilation
- Building management systems

For MVP:
- Recommendation and alerting only
- No automatic physical control unless explicitly implemented, tested and authorized

---

# 9. SENSOR & PARAMETER CATALOG

Build a flexible sensor catalog.

Do not assume every sensor exists at every station.

Each sensor must have:
- Sensor ID
- Sensor type
- Manufacturer/model, if known
- Measurement parameter
- Unit
- Measurement range
- Accuracy specification
- Calibration information
- Deployment location
- Firmware
- Installation date
- Last communication
- Health state
- Data source
- Data quality status

## OUTDOOR PARAMETERS

Potential supported parameters:

### Particulate matter
- PM1.0
- PM2.5
- PM10

### Gases
Depending on sensor availability and validation:
- CO
- NO2
- SO2
- O3
- CO2
- VOC

### Meteorological
- Temperature
- Relative humidity
- Atmospheric pressure
- Wind speed
- Wind direction
- Rainfall
- Solar radiation, optional

### Other
- Noise level, optional and only if project scope supports it
- Sensor power
- Battery
- Device uptime

## INDOOR PARAMETERS

- PM1.0
- PM2.5
- PM10
- CO2
- Temperature
- Relative humidity
- VOC
- Formaldehyde, only if supported by appropriate sensor and validation
- Occupancy estimation, optional
- Noise, optional

Important:
Do not use consumer sensor readings as equivalent to certified laboratory or regulatory instruments.

Build parameter metadata and units centrally.

---

# 10. LIVE DATA — DATA STRATEGY

The application must support genuine live data, but must not fake it.

Create a pluggable data-source architecture.

## Data source categories

### 1. KULO sensor network

Future/actual sensor data from KULO hardware.

Protocol support should be designed around adapters:
- MQTT
- HTTP REST
- WebSocket
- LoRaWAN network-server integration where appropriate

### 2. Public data APIs

Research and evaluate APIs that can provide genuine data for the selected city.

Potential source categories:
- Government air-quality APIs
- Open environmental datasets
- Weather APIs
- OpenAQ, where relevant data and API access are available
- CPCB data, where accessible through permitted interfaces
- Other officially published sources

Verify current API availability, usage policies, licensing, coverage and rate limits before integrating.

Do not scrape websites where prohibited.

### 3. Weather data

Integrate a real weather provider when configured.

Weather parameters may include:
- Temperature
- Humidity
- Wind
- Pressure
- Precipitation
- Forecast

Weather must be clearly distinguished from sensor measurements.

### 4. Demo/simulation data

Create a separate simulation provider for development.

Use realistic but clearly labelled synthetic data.

Every demo page must display:
**DEMO DATA — NOT LIVE MEASUREMENTS**

Do not hide the demo label.

## Data status

Every data card, map marker and chart must be capable of displaying:

- LIVE
- DELAYED
- STALE
- DEMO
- SIMULATED
- UNAVAILABLE
- ESTIMATED

## Freshness logic

Create configurable freshness rules.

Example:
- Fresh: updated within configured interval
- Delayed: outside normal interval but within grace period
- Stale: beyond grace period
- Offline: device has not communicated for defined period

The intervals must be configurable per sensor type and source.

---

# 11. DATA MODEL

Design a normalized and scalable schema.

Suggested entities:

## City
- id
- name
- state
- country
- timezone
- boundary_geojson
- configuration

## Ward
- id
- city_id
- ward_number
- name
- boundary_geojson
- metadata

## Building
- id
- city_id
- ward_id
- name
- facility_type
- address
- coordinates
- metadata
- public/private classification
- access permissions

## Floor
- id
- building_id
- name
- level

## Room / Zone
- id
- building_id
- floor_id
- name
- zone_type

## Sensor
- id
- node_id
- building_id nullable
- room_id nullable
- ward_id
- coordinates
- environment_type
- status
- sensor_metadata
- installation_date
- last_seen

## Sensor Parameter
- id
- sensor_id
- parameter
- unit
- specifications
- calibration_metadata

## Observation
- id
- sensor_id
- parameter
- value
- unit
- observed_at
- received_at
- source
- quality_flag
- status

## Alert
- id
- scope
- entity_id
- parameter
- severity
- trigger
- start_time
- end_time
- status
- assigned_user
- resolution_notes

## Environmental Event
- id
- event_type
- spatial_scope
- time_range
- severity
- summary
- evidence
- confidence

## Intervention
- id
- location/entity
- intervention_type
- status
- owner
- created_at
- outcome

## Data Source
- id
- provider
- source_type
- API configuration
- status
- rate limits
- licensing notes

## User
- id
- role
- permissions
- assigned city/ward/building

---

# 12. DATA QUALITY & SCIENTIFIC INTEGRITY

Create a data-quality engine.

Possible flags:
- VALID
- SUSPECT
- OUT_OF_RANGE
- SENSOR_FAULT
- CALIBRATION_DUE
- DUPLICATE
- MISSING
- STALE
- ESTIMATED
- SIMULATED

## Data checks

- Range checks
- Timestamp checks
- Duplicate detection
- Missing intervals
- Sudden spikes
- Sensor stuck-value detection
- Cross-sensor comparison where appropriate
- Calibration status
- Drift checks

Do not automatically delete suspect readings.

Retain raw data and mark processed data separately.

Use:
- Raw observation
- Validated observation
- Derived metric

Clearly explain data transformation.

---

# 13. AQI AND HEALTH INTERPRETATION

AQI must not be casually calculated.

If displaying AQI:
- Identify the AQI standard
- Identify the pollutant
- Explain calculation
- Use correct averaging period
- Use valid thresholds
- Include data-quality caveats
- Clearly state the data source

If the data cannot support a valid AQI:
Display pollutant concentration and a plain-language status instead.

Do not blend indoor and outdoor measurements into one misleading city AQI.

Indoor indicators should be separately interpreted.

Use official standards or credible scientific guidance and provide references within the product where appropriate.

---

# 14. ENVIRONMENTAL EVENTS

Create an event-monitoring module.

Potential events:
- Sustained elevated PM2.5
- Sustained elevated PM10
- Rapid environmental changes
- Sensor outage
- Data-quality anomaly
- Indoor CO2 advisory
- Indoor particulate advisory
- Weather-related event
- Monitoring coverage loss

Event page:
- Event title
- Location
- Time started
- Current status
- Severity
- Triggering data
- Timeline
- Related sensors
- Related buildings
- Map
- Suggested investigation
- Operator notes
- Resolution

Use transparent event rules.

Do not claim source attribution without evidence.

---

# 15. ALERT SYSTEM

Alert levels:

- Information
- Advisory
- Attention
- High
- Critical

Do not make thresholds arbitrary.

Thresholds must be:
- Configurable
- Based on documented guidance where applicable
- Parameter-specific
- Environment-specific
- Averaging-period-aware

Alert functions:
- In-app alerts
- Alert history
- Acknowledgement
- Assignment
- Resolution
- Notes
- Escalation configuration
- Notifications architecture

Potential future notification integrations:
- Email
- SMS
- WhatsApp, only through compliant authorized providers
- Push notifications

For the MVP, implement in-app notifications and a notification service abstraction.

---

# 16. ANALYTICS

Create a serious analytical workspace.

## Time-series analytics

Compare:
- Sensor
- Ward
- Building
- Room
- Parameter

Periods:
- 1 hour
- 24 hours
- 7 days
- 30 days
- Custom

## Comparison analytics

- Ward vs city average
- Building vs building
- Room vs room
- Outdoor vs indoor
- Sensor vs sensor

## Correlation exploration

Where sufficient data exists:
- PM vs humidity
- PM vs temperature
- Outdoor PM vs indoor PM
- CO2 vs time/occupancy patterns

Avoid claiming causation.

## Heatmaps

- Hour-of-day vs day
- Ward vs time
- Building vs time
- Parameter vs time

## Trend analysis

- Increasing
- Decreasing
- Stable
- Volatile

Explain the algorithm or method.

## Data export

- CSV
- XLSX, if practical
- PDF reports
- JSON/API in future

Include timestamps, units, source, data-quality flags and filters in exports.

---

# 17. REPORTS

Generate useful operational reports.

## City report

- Environmental summary
- Monitoring coverage
- Ward comparison
- Outdoor conditions
- Indoor conditions
- Alerts
- Sensor availability
- Trends
- Data limitations

## Ward report

- Ward conditions
- Sensors
- Trend charts
- Alerts
- Nearby buildings
- Coverage

## Building report

- Building overview
- Room-level conditions
- Indoor parameters
- Ventilation indicators
- Alerts
- Sensor health
- Trend charts

## Sensor report

- Measurements
- Data completeness
- Uptime
- Quality flags
- Calibration history

Reports should be exportable.

---

# 18. INTERVENTION TRACKING

The system should eventually allow an authorized user to record interventions.

Examples:
- Ventilation inspection
- Air purifier installed
- Maintenance completed
- Sensor replaced
- Construction dust mitigation
- Traffic management action
- Cleaning activity

Track:
- Location
- Intervention
- Date
- Responsible person
- Status
- Before data
- After data
- Notes

The platform may help evaluate changes, but must not claim an intervention caused a change without appropriate analysis.

---

# 19. UI / UX DESIGN LANGUAGE — CRITICAL

The UI must NOT look like a typical AI-generated dashboard.

Avoid:
- Every section inside rounded cards
- Excessive glassmorphism
- Purple/blue AI gradients
- Huge decorative numbers
- Generic hero dashboards
- Too many charts
- Excessive empty whitespace
- Emoji icons
- Fake AI assistant buttons everywhere
- Repetitive card grids
- Decorative badges everywhere
- Random gradients
- Excessive animations

## Desired visual direction

Think:
- Professional GIS software
- Bloomberg-style information density, but modern
- Industrial operations control software
- Premium data visualization
- Modern editorial typography
- Municipal command center
- Scientific instrument interface

Use:
- Neutral backgrounds
- White or very light grey content surfaces
- Deep navy/charcoal text
- Restrained teal/cyan for live data
- Meaningful alert colours
- Strong typography hierarchy
- Thin borders
- Structured spacing
- Compact information density
- Large map as a central workspace
- Data tables where tables are better than cards
- Charts with restrained gridlines
- Consistent icons from a single icon library
- Subtle hover states
- Fast transitions only when useful

## Layout

Use a left sidebar with compact navigation.

The main workspace should be:
- Wide
- Map-first where spatial context matters
- Data-dense but readable
- Responsive

The top bar should be thin and operational.

Do not make the dashboard look like a marketing website.

## Typography

Choose a professional font family such as:
- Inter
- IBM Plex Sans
- Geist
- Manrope

Use a consistent typographic scale.

Numerical readings should use tabular numerals.

## Colour system

Develop a design token system.

Suggested:
- Primary: dark navy
- Accent: restrained teal/cyan
- Background: light neutral
- Surface: white
- Border: subtle grey
- Warning: amber
- Critical: red
- Success: restrained green
- Offline: grey

Do not use colour alone to convey status.

## Component rules

Use cards only when they help grouping.

Prefer:
- Tables
- List panels
- Map overlays
- Detail drawers
- Timelines
- Split panels
- Chart panels
- Compact status labels

Build reusable components.

---

# 20. RESPONSIVE DESIGN

Desktop is the primary operational experience.

Support:
- 1440px+
- 1280px
- 1024px
- Tablet
- Mobile

Mobile must prioritize:
- Current conditions
- Alerts
- Ward search
- Building search
- Sensor details
- Map
- Simplified charts

Do not shrink the desktop dashboard blindly.

---

# 21. ACCESSIBILITY

Implement:
- Keyboard navigation
- Focus states
- Accessible labels
- Screen-reader support
- Colour contrast
- Status text
- Map alternatives
- Charts with summaries
- Reduced-motion support

---

# 22. SEARCH

Implement global search.

Search:
- Wards
- Buildings
- Schools
- Hospitals
- Sensors
- Events

Results should show category and location.

Support quick navigation.

---

# 23. TECHNOLOGY ARCHITECTURE

Inspect the repository first.

Do not change technology unnecessarily if a working stack exists.

If building from scratch, use a pragmatic modern stack:

## Frontend

- React
- TypeScript
- Vite
- Tailwind CSS
- A restrained component system
- TanStack Query for server state
- Zustand or another small state manager if needed
- Recharts or a well-supported charting library
- MapLibre GL or Leaflet for GIS

## Backend

Potential:
- Node.js
- TypeScript
- Fastify or Express
- REST API
- WebSocket for live updates

## Database

- PostgreSQL
- PostGIS for spatial data

## Time-series strategy

For MVP:
- PostgreSQL with appropriate indexes and partitioning strategy

Potential future:
- TimescaleDB, if justified and available

## IoT

- MQTT broker architecture
- Sensor ingestion service
- Data validation pipeline
- Device registry

## Deployment

Develop:
- Docker
- Environment variables
- Separate development/production configuration
- Health checks
- Logging

Do not over-engineer microservices for the initial city MVP.

Prefer a modular monolith with clear boundaries.

---

# 24. API DESIGN

Create documented endpoints.

Potential API groups:

`/api/cities`

`/api/wards`

`/api/buildings`

`/api/sensors`

`/api/observations`

`/api/alerts`

`/api/events`

`/api/analytics`

`/api/reports`

`/api/data-sources`

`/api/health`

Implement pagination, filtering and validation.

Include:
- OpenAPI documentation where practical
- API error standards
- Authentication
- Role-based access
- Rate limiting
- Input validation

---

# 25. SECURITY & PRIVACY

Implement:
- Authentication
- Role-based access control
- Secure sessions or tokens
- Environment-based secrets
- Input validation
- API authorization
- Audit logging
- Data access restrictions

Public users must not access:
- Private building data
- Personal information
- Administrative notes
- Sensitive facility details

Do not collect personal or identifiable occupancy data in the MVP.

Occupancy estimation, if introduced, should be privacy-preserving and aggregated.

---

# 26. DEMO MODE

The software must be demonstrable before KULO's sensor hardware is deployed.

Create a high-quality demo mode.

The demo should include:
- A configurable demo city
- Realistic ward boundaries or illustrative geography
- Demo outdoor stations
- Demo public buildings
- Indoor sensors
- Historical trends
- Alerts
- Events
- Sensor outages
- Dashboard interaction

But:

**Every demo measurement must be clearly marked as simulated.**

Include a global DEMO indicator.

Do not mix demo data with real data.

---

# 27. DATA SOURCE INTEGRATION WORKFLOW

Before implementing external data sources:

1. Research the source.
2. Confirm access method.
3. Confirm API availability.
4. Confirm data coverage for the selected city.
5. Confirm licensing and terms.
6. Confirm rate limits.
7. Confirm update frequency.
8. Confirm parameter units.
9. Confirm quality limitations.
10. Build an adapter.
11. Display source attribution.
12. Show freshness.

If an API is unavailable:
- Do not pretend it is live.
- Use demo data for development.
- Clearly display unavailable status.
- Provide a documented way to connect the source later.

Create a data-source configuration page.

---

# 28. CITY ONBOARDING

Build an administrator setup flow.

Step 1:
City information.

Step 2:
Import ward boundaries:
- GeoJSON upload
- Shapefile support may be deferred
- Validate geometry

Step 3:
Create wards.

Step 4:
Register buildings.

Step 5:
Register outdoor sensors.

Step 6:
Register indoor sensors.

Step 7:
Configure data sources.

Step 8:
Configure thresholds.

Step 9:
Configure users.

Step 10:
Preview city dashboard.

---

# 29. SENSOR MANAGEMENT

Sensor inventory page.

Table fields:
- Sensor ID
- Sensor type
- Environment
- Ward
- Building
- Parameter
- Status
- Last seen
- Data completeness
- Battery/power
- Calibration
- Firmware

Filters:
- Status
- Environment
- Parameter
- Ward
- Building
- Sensor type

Sensor detail:
- Metadata
- Location
- Current measurements
- Time series
- Data quality
- Communication history
- Maintenance history
- Calibration history

---

# 30. REAL-TIME EXPERIENCE

Implement live updates only where genuine data exists.

Possible implementation:
- WebSocket
- Server-Sent Events
- Polling fallback

Display:
- Last update timestamp
- Update indicator
- Connection status

Do not animate values to make stale data appear live.

If using simulated streaming:
- Label it SIMULATED
- Explain the simulation

---

# 31. PRODUCT EXPERIENCE REQUIREMENTS

The application should feel like a real software product.

Implement:
- Loading states
- Empty states
- Error states
- No-data states
- Offline states
- Data freshness
- Search
- Filters
- Pagination
- Detail drawers
- Breadcrumbs
- Consistent page headers
- Responsive tables
- Notifications
- User settings
- Theme consistency

Avoid unfinished pages.

---

# 32. BUILD PRIORITIES

Execute in stages.

## PHASE 1 — FOUNDATION

- Repository audit
- Design system
- Application shell
- Navigation
- Authentication structure
- Demo mode
- City configuration
- Seed database

## PHASE 2 — CITY COMMAND CENTER

- Overview
- City map
- Ward polygons
- Sensor markers
- Building markers
- Filters
- Map detail drawers
- City KPIs

## PHASE 3 — WARD INTELLIGENCE

- Ward pages
- Trends
- Comparison
- Sensor list
- Alerts
- Coverage

## PHASE 4 — INDOOR INTELLIGENCE

- Building directory
- Building detail
- Room model
- Indoor sensors
- CO2 indicators
- Ventilation advisories
- Indoor alerts

## PHASE 5 — SENSOR NETWORK

- Sensor inventory
- Device detail
- Health
- Data-quality flags
- Maintenance

## PHASE 6 — ANALYTICS

- Time series
- Comparison
- Heatmaps
- Historical analysis
- Data exports

## PHASE 7 — DATA CONNECTORS

- Real weather provider
- Public environmental sources
- API adapter architecture
- KULO IoT ingestion architecture
- MQTT/WebSocket

## PHASE 8 — EVENTS & INTERVENTIONS

- Event detection
- Event history
- Alert workflow
- Intervention records

## PHASE 9 — REPORTS

- City report
- Ward report
- Building report
- Sensor report
- PDF/CSV export

## PHASE 10 — POLISH & TESTING

- UI QA
- Responsive QA
- Accessibility
- Performance
- Security
- Error handling
- Documentation

---

# 33. MVP DEFINITION

The first usable MVP must include:

1. City overview
2. Live map interface
3. Ward visualization
4. Outdoor sensor monitoring
5. Public-building directory
6. Indoor monitoring interface
7. Indoor/outdoor separation
8. Sensor status
9. Data freshness
10. Historical charts
11. Alerts
12. Demo mode
13. Data-source architecture
14. Configurable city
15. Responsive UI

A feature is not complete merely because its page exists.

It must have:
- Working navigation
- Working controls
- Data binding
- Loading state
- Error state
- Empty state
- Functional interaction

---

# 34. TESTING

Create automated tests for:

- Data models
- API endpoints
- Threshold logic
- Alert logic
- Data-quality checks
- Access control
- UI routes
- Important interactions

Manual testing checklist:

- City dashboard loads
- Map loads
- Ward selection works
- Sensor selection works
- Building selection works
- Filters work
- Charts change based on selected entity
- Date ranges work
- Indoor and outdoor modules remain distinct
- Search works
- Alerts work
- Reports work
- Data freshness is visible
- Demo label is visible
- No broken buttons
- No console errors
- No overflow
- Responsive layout works

---

# 35. DOCUMENTATION

Create:

- `README.md`
- `BUILD_PLAN.md`
- `PROJECT_STATUS.md`
- `ARCHITECTURE.md`
- `DATA_SOURCES.md`
- `API.md`
- `DATABASE_SCHEMA.md`
- `DEMO_MODE.md`
- `DEPLOYMENT.md`
- `ENVIRONMENT_VARIABLES.md`
- `TESTING.md`

Document how to:
- Install
- Run
- Configure
- Import city data
- Configure data sources
- Register sensors
- Run demo mode
- Deploy

---

# 36. FINAL PRODUCT QUALITY BAR

The finished interface must look and behave like a serious municipal environmental intelligence product.

The evaluator or potential customer should be able to:

1. Open the application.
2. Understand the city environmental status.
3. View a city map.
4. Select a ward.
5. View outdoor conditions.
6. Select a school or public building.
7. View indoor conditions.
8. See sensor health.
9. Review historical trends.
10. Investigate alerts.
11. Compare locations.
12. Understand data freshness.
13. See whether the data is live or simulated.
14. Export a report.

This must be a real working software prototype—not a static mockup.

---

# 37. FINAL INSTRUCTION

Begin by auditing the existing repository.

Then create your build plan.

Then implement the application.

Do not spend the entire session generating plans.

Build the product iteratively, run it, inspect it, test it, and refine the visual design.

Use the strongest engineering judgment.

Where a feature requires unavailable live data or hardware:
- Build the integration interface
- Build the data model
- Build the UI
- Provide a clearly labelled demonstration mode
- Document the missing integration

Do not fabricate live data.

Do not fabricate KULO deployments.

Do not fabricate partnerships.

Do not fabricate sensor performance.

Do not make unsupported claims of being the first or only platform in the world.

The ambition is to create a genuinely differentiated, comprehensive, city-scale indoor and outdoor air intelligence platform with a polished and operationally useful interface.

**Build KULO CITY AIR INTELLIGENCE.**
