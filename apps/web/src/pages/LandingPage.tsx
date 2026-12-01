import React, { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  Activity,
  AlertTriangle,
  ArrowRight,
  BarChart3,
  Building2,
  CheckCircle2,
  Database,
  Layers,
  MapPin,
  Radio,
  ShieldCheck,
  Wind,
} from 'lucide-react';
import {
  DEFAULT_DELHI_LAYERS,
  DelhiMapCanvas,
  type DelhiMapLayerState,
  type HoveredWardInfo,
} from '../components/DelhiMapCanvas';

export function LandingPage() {
  const navigate = useNavigate();
  const [hoveredWard, setHoveredWard] = useState<HoveredWardInfo | null>(null);
  const [selectedPreviewWard, setSelectedPreviewWard] = useState<HoveredWardInfo | null>(null);
  const [previewLayers, setPreviewLayers] = useState<DelhiMapLayerState>({
    ...DEFAULT_DELHI_LAYERS,
    mcdZones: true,
    delhiPlaces: true,
    externalLiveAq: false,
    outdoorSensors: false,
    indoorBuildings: false,
    pollutionChoropleth: false,
    monitoringCoverage: false,
  });

  const inspected = selectedPreviewWard ?? hoveredWard;

  return (
    <div className="min-h-screen bg-[#F7F8FA] text-slate-900 flex flex-col">
      {/* Top Navigation */}
      <header className="sticky top-0 z-40 bg-white/95 backdrop-blur border-b border-slate-200">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 h-14 flex items-center justify-between gap-4">
          <Link to="/" className="flex items-center gap-2.5 shrink-0">
            <div className="w-7 h-7 bg-[#0F2942] text-white rounded-sm flex items-center justify-center font-mono font-bold text-xs">
              K
            </div>
            <div className="leading-tight">
              <span className="font-bold tracking-tight text-sm text-[#0F2942]">KULO</span>
              <span className="hidden sm:inline text-xs text-slate-500 ml-2 font-medium">City Air Intelligence</span>
            </div>
          </Link>

          <nav className="hidden lg:flex items-center gap-6 text-xs font-medium text-slate-600" aria-label="Landing navigation">
            <a href="#platform" className="hover:text-slate-950 transition-colors">Platform</a>
            <Link to="/app/map" className="hover:text-slate-950 transition-colors">City Map</Link>
            <Link to="/app/indoor" className="hover:text-slate-950 transition-colors">Indoor Intelligence</Link>
            <Link to="/app/analytics" className="hover:text-slate-950 transition-colors">Analytics</Link>
            <Link to="/app/data-sources" className="hover:text-slate-950 transition-colors">Data Sources</Link>
            <a href="#about" className="hover:text-slate-950 transition-colors">About</a>
          </nav>

          <div className="flex items-center gap-2.5">
            <Link
              to="/app/map"
              className="hidden sm:inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 border border-slate-300 rounded-sm hover:bg-slate-50"
            >
              View Interactive Map
            </Link>
            <Link
              to="/app"
              className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold bg-[#0F2942] text-white rounded-sm hover:bg-slate-800 transition-colors"
            >
              <span>Open Delhi Dashboard</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </Link>
          </div>
        </div>
      </header>

      {/* Hero + Authentic Delhi GIS Map Preview */}
      <section className="border-b border-slate-200 bg-white">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 py-10 lg:py-14 grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
          {/* Editorial Copy */}
          <div className="lg:col-span-5 space-y-5 pt-2">
            <div className="inline-flex items-center gap-2 px-2.5 py-1 border border-slate-200 bg-slate-50 rounded-sm text-[11px] font-mono text-slate-700">
              <span className="w-2 h-2 rounded-full bg-teal-600" />
              <span>DELHI WORKSPACE · 2022 MCD 250-WARD GIS</span>
            </div>

            <h1 className="text-3xl sm:text-4xl lg:text-[42px] font-bold tracking-tight text-[#0F2942] leading-[1.12]">
              See Delhi&apos;s air. Ward by ward. Building by building.
            </h1>

            <p className="text-sm sm:text-base text-slate-600 leading-relaxed max-w-xl">
              KULO City Air Intelligence brings outdoor urban monitoring and indoor environmental intelligence into one
              geospatial platform.
            </p>

            <div className="flex flex-wrap items-center gap-3 pt-1">
              <Link
                to="/app"
                className="inline-flex items-center gap-2 px-4 py-2.5 text-xs font-semibold bg-[#0F2942] text-white rounded-sm hover:bg-slate-800 transition-colors"
              >
                <span>Explore Delhi</span>
                <ArrowRight className="w-4 h-4" />
              </Link>
              <Link
                to="/app/map"
                className="inline-flex items-center gap-2 px-4 py-2.5 text-xs font-semibold bg-white text-[#0F2942] border border-slate-300 rounded-sm hover:bg-slate-50 transition-colors"
              >
                <Layers className="w-4 h-4 text-teal-700" />
                <span>View Interactive Map</span>
              </Link>
            </div>

            {/* Verified Geographic Coverage Summary (no fabricated AQI numbers) */}
            <div className="pt-4 border-t border-slate-200 grid grid-cols-3 gap-4 text-xs">
              <div>
                <div className="font-mono text-lg font-bold text-[#0F2942] tabular-nums">250</div>
                <div className="text-slate-600">MCD Wards (2022)</div>
              </div>
              <div>
                <div className="font-mono text-lg font-bold text-[#0891B2] tabular-nums">9 + 8</div>
                <div className="text-slate-600">NDMC &amp; Delhi Cantt</div>
              </div>
              <div>
                <div className="font-mono text-lg font-bold text-slate-800 tabular-nums">12</div>
                <div className="text-slate-600">MCD Admin Zones</div>
              </div>
            </div>

            <div className="p-3 border border-slate-200 bg-slate-50 rounded-sm text-xs text-slate-600 space-y-1">
              <div className="font-mono text-[11px] font-semibold text-slate-800 flex items-center gap-1.5">
                <CheckCircle2 className="w-3.5 h-3.5 text-teal-700 shrink-0" />
                <span>Geographic data loaded · Environmental sensors not connected</span>
              </div>
              <p className="text-[11px] text-slate-500 leading-relaxed">
                This public map renders verified Delhi municipal polygons. Hardware KULO sensors are not yet deployed;
                the operational workspace includes a clearly labeled <span className="font-mono">DEMO / SIMULATED</span> evaluation mode.
              </p>
            </div>
          </div>

          {/* Interactive Real Delhi Ward Map Preview */}
          <div className="lg:col-span-7 border border-slate-200 rounded-sm bg-white shadow-sm overflow-hidden">
            <div className="px-3.5 py-2.5 border-b border-slate-200 bg-slate-50 flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-xs">
                <MapPin className="w-3.5 h-3.5 text-teal-700" />
                <span className="font-semibold text-slate-800">Delhi Municipal Ward Preview</span>
                <span className="font-mono text-[10px] px-1.5 py-0.5 bg-teal-50 text-teal-800 border border-teal-200 rounded-sm">
                  REAL GIS
                </span>
              </div>

              <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
                {[
                  { key: 'mcdWards', label: 'MCD (250)' },
                  { key: 'ndmc', label: 'NDMC (9)' },
                  { key: 'cantonment', label: 'Cantt (8)' },
                  { key: 'mcdZones', label: '12 Zones' },
                ].map((item) => {
                  const k = item.key as keyof DelhiMapLayerState;
                  const active = previewLayers[k];
                  return (
                    <button
                      key={item.key}
                      type="button"
                      onClick={() => setPreviewLayers((prev) => ({ ...prev, [k]: !prev[k] }))}
                      className={`px-2 py-0.5 rounded-sm border font-mono text-[10px] transition-colors ${
                        active
                          ? 'bg-[#0F2942] text-white border-[#0F2942]'
                          : 'bg-white text-slate-600 border-slate-300 hover:bg-slate-100'
                      }`}
                    >
                      {item.label}
                    </button>
                  );
                })}
                <Link
                  to="/app/map"
                  className="ml-1 inline-flex items-center gap-1 px-2 py-0.5 rounded-sm border border-teal-700 text-teal-800 font-semibold hover:bg-teal-50 text-[10px]"
                >
                  Open Full Map
                  <ArrowRight className="w-3 h-3" />
                </Link>
              </div>
            </div>

            <DelhiMapCanvas
              mode="preview"
              basemap="streets"
              heightClass="h-[430px] sm:h-[470px]"
              layers={previewLayers}
              selectedWardId={selectedPreviewWard?.id ?? null}
              onHoverWard={setHoveredWard}
              onSelectWard={(_id, info) => {
                if (info) setSelectedPreviewWard(info);
              }}
            />

            {/* Bottom Inspector Strip */}
            <div className="px-3.5 py-2.5 border-t border-slate-200 bg-slate-50 flex flex-wrap items-center justify-between gap-2 text-xs">
              {inspected ? (
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-mono font-bold text-[#0F2942]">{inspected.wardNumber}</span>
                  <span className="font-semibold text-slate-900">{inspected.name}</span>
                  <span className="text-slate-500">· {inspected.zoneLabel}</span>
                  <span className="font-mono text-[10px] px-1.5 py-0.5 bg-white border border-slate-300 rounded-sm text-slate-700">
                    {inspected.jurisdiction === 'DELHI_CANTONMENT' ? 'Delhi Cantonment Board' : inspected.jurisdiction}
                  </span>
                  {inspected.areaSqKm && (
                    <span className="font-mono text-[11px] text-slate-500">{inspected.areaSqKm} km²</span>
                  )}
                </div>
              ) : (
                <span className="text-slate-500">
                  Hover or click any of the 267 polygons to inspect verified Delhi ward ID, name, and municipal jurisdiction.
                </span>
              )}

              {selectedPreviewWard && (
                <button
                  type="button"
                  onClick={() => navigate(`/app/wards/${selectedPreviewWard.id}`)}
                  className="text-[11px] font-semibold text-teal-800 hover:underline inline-flex items-center gap-1"
                >
                  Open Ward Profile <ArrowRight className="w-3 h-3" />
                </button>
              )}
            </div>
          </div>
        </div>
      </section>

      {/* Capability Architecture */}
      <section id="platform" className="max-w-7xl mx-auto px-4 sm:px-6 py-14 space-y-8">
        <div className="max-w-2xl space-y-2">
          <div className="font-mono text-[11px] font-semibold uppercase tracking-wider text-teal-800">
            Platform Architecture
          </div>
          <h2 className="text-2xl font-bold tracking-tight text-[#0F2942]">
            Purpose-built geospatial &amp; operational modules
          </h2>
          <p className="text-sm text-slate-600">
            Each municipal workflow has a dedicated route, data model, and quality-aware interface — separating outdoor ambient
            conditions from indoor public-building microenvironments.
          </p>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
          {[
            {
              icon: MapPin,
              title: 'Ward-level outdoor intelligence',
              desc: '250 MCD 2022 wards plus distinct NDMC and Delhi Cantonment layers with transparent attention ordering and baseline comparison.',
              to: '/app/wards',
            },
            {
              icon: Building2,
              title: 'Indoor public-building intelligence',
              desc: 'First-class hierarchy (Ward → Building → Floor → Room → Sensor) for schools, hospitals, offices, and libraries with CO₂ ventilation advisories.',
              to: '/app/indoor',
            },
            {
              icon: Layers,
              title: 'Interactive GIS',
              desc: 'Vector MapLibre workspace with jurisdiction toggles, facility filters, search-to-zoom, ward drawers, and honest coverage gap overlays.',
              to: '/app/map',
            },
            {
              icon: Radio,
              title: 'Sensor network',
              desc: 'Node uptime, battery/power telemetry, calibration schedules, and raw-vs-validated observation audit logs.',
              to: '/app/sensors',
            },
            {
              icon: AlertTriangle,
              title: 'Environmental events',
              desc: 'Structured operator workflows for sustained PM episodes, indoor CO₂ advisories, sensor outages, and QA anomalies without unverified blame.',
              to: '/app/events',
            },
            {
              icon: BarChart3,
              title: 'Analytics',
              desc: 'Multi-entity time-series, indoor/outdoor comparison, diurnal heatmaps, Pearson correlation with non-causation caveats, and CSV/JSON export.',
              to: '/app/analytics',
            },
            {
              icon: Activity,
              title: 'Monitoring coverage',
              desc: 'Explicitly highlights unmonitored wards rather than interpolating fake readings across uninstrumented neighborhoods.',
              to: '/app',
            },
            {
              icon: ShieldCheck,
              title: 'Data integrity',
              desc: 'Automated physical-range, spike, stuck-value, and staleness checks preserve raw measurements while quarantining invalid values.',
              to: '/app/data-sources',
            },
          ].map((cap) => {
            const Icon = cap.icon;
            return (
              <Link
                key={cap.title}
                to={cap.to}
                className="group bg-white border border-slate-200 rounded-sm p-4 hover:border-[#0F2942] transition-colors flex flex-col justify-between gap-3"
              >
                <div className="space-y-2">
                  <div className="w-8 h-8 rounded-sm bg-slate-100 border border-slate-200 flex items-center justify-center text-[#0F2942] group-hover:bg-[#0F2942] group-hover:text-white transition-colors">
                    <Icon className="w-4 h-4" />
                  </div>
                  <h3 className="text-sm font-semibold text-slate-900">{cap.title}</h3>
                  <p className="text-xs text-slate-600 leading-relaxed">{cap.desc}</p>
                </div>
                <div className="text-[11px] font-semibold text-teal-800 inline-flex items-center gap-1">
                  <span>Open module</span>
                  <ArrowRight className="w-3 h-3 group-hover:translate-x-0.5 transition-transform" />
                </div>
              </Link>
            );
          })}
        </div>
      </section>

      {/* Data Transparency Matrix */}
      <section className="border-y border-slate-200 bg-white">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 py-12 space-y-6">
          <div className="flex flex-wrap items-end justify-between gap-4">
            <div className="space-y-1 max-w-2xl">
              <div className="font-mono text-[11px] font-semibold uppercase tracking-wider text-teal-800">
                Data Provenance &amp; Honesty Standard
              </div>
              <h2 className="text-xl font-bold text-[#0F2942]">
                Every measurement carries its source, freshness, and quality state
              </h2>
            </div>
            <Link
              to="/app/data-sources"
              className="text-xs font-semibold text-[#0F2942] border border-slate-300 px-3 py-1.5 rounded-sm hover:bg-slate-50"
            >
              Inspect Data Sources &amp; Freshness
            </Link>
          </div>

          <div className="overflow-x-auto border border-slate-200 rounded-sm">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 text-[11px] uppercase tracking-wider text-slate-600">
                  <th className="px-4 py-2.5">Classification</th>
                  <th className="px-4 py-2.5">Badge</th>
                  <th className="px-4 py-2.5">Meaning &amp; Safeguard</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                <tr>
                  <td className="px-4 py-3 font-semibold text-slate-900">Live measurements</td>
                  <td className="px-4 py-3 font-mono text-[10px]"><span className="px-2 py-0.5 bg-teal-50 text-teal-800 border border-teal-300 rounded-sm font-semibold">LIVE</span></td>
                  <td className="px-4 py-3 text-slate-600">Telemetry received within configured freshness window from authenticated hardware or active API (e.g. Open-Meteo weather).</td>
                </tr>
                <tr>
                  <td className="px-4 py-3 font-semibold text-slate-900">External datasets</td>
                  <td className="px-4 py-3 font-mono text-[10px]"><span className="px-2 py-0.5 bg-sky-50 text-sky-900 border border-sky-300 rounded-sm font-semibold">EXTERNAL</span></td>
                  <td className="px-4 py-3 text-slate-600">Authorized third-party feeds such as CPCB/DPCC via data.gov.in or OpenAQ v3; attributed separately and never presented as KULO hardware.</td>
                </tr>
                <tr>
                  <td className="px-4 py-3 font-semibold text-slate-900">Simulated demo data</td>
                  <td className="px-4 py-3 font-mono text-[10px]"><span className="px-2 py-0.5 bg-amber-50 text-amber-900 border border-amber-300 rounded-sm font-semibold">DEMO / SIMULATED</span></td>
                  <td className="px-4 py-3 text-slate-600">Synthetic evaluation streams anchored to authentic Delhi wards and sample buildings when physical nodes are not yet connected.</td>
                </tr>
                <tr>
                  <td className="px-4 py-3 font-semibold text-slate-900">Stale / unavailable data</td>
                  <td className="px-4 py-3 font-mono text-[10px]"><span className="px-2 py-0.5 bg-slate-100 text-slate-700 border border-slate-300 rounded-sm font-semibold">STALE · UNAVAILABLE</span></td>
                  <td className="px-4 py-3 text-slate-600">Automatically flagged when heartbeat ages exceed thresholds or API credentials are absent — never backfilled with guessed values.</td>
                </tr>
                <tr>
                  <td className="px-4 py-3 font-semibold text-slate-900">Sensor quality flags</td>
                  <td className="px-4 py-3 font-mono text-[10px]"><span className="px-2 py-0.5 bg-red-50 text-red-800 border border-red-300 rounded-sm font-semibold">OUT_OF_RANGE · SENSOR_FAULT</span></td>
                  <td className="px-4 py-3 text-slate-600">Raw values are preserved for auditability while validated aggregates exclude out-of-range spikes, stuck readings, and uncalibrated drift.</td>
                </tr>
              </tbody>
            </table>
          </div>
        </div>
      </section>

      {/* Delhi First City Workspace Launch Section */}
      <section id="about" className="max-w-7xl mx-auto px-4 sm:px-6 py-12">
        <div className="bg-[#0F2942] text-white rounded-sm p-6 sm:p-8 grid grid-cols-1 lg:grid-cols-12 gap-6 items-center">
          <div className="lg:col-span-8 space-y-3">
            <div className="inline-flex items-center gap-2 text-[11px] font-mono text-teal-300 uppercase tracking-wider">
              <Database className="w-3.5 h-3.5" />
              <span>Initial City Workspace — NCT of Delhi, India</span>
            </div>
            <h2 className="text-xl sm:text-2xl font-bold">
              Built for municipal operations across MCD, NDMC, and Delhi Cantonment
            </h2>
            <p className="text-xs sm:text-sm text-slate-300 leading-relaxed max-w-3xl">
              Geographic coverage includes all <strong className="text-white">250 MCD wards</strong> from the 2022 Delimitation
              (<code className="font-mono text-teal-200">webmap.mcd.gov.in</code> / SEC Delhi 2022 order),
              <strong className="text-white"> 9 NDMC wards</strong>, and <strong className="text-white">8 Delhi Cantonment Board</strong> charges
              (DataMeet CC BY 4.0). Live Open-Meteo meteorological telemetry is active when online; KULO IoT, CPCB, and OpenAQ
              connectors remain cleanly gated until credentials and hardware are attached.
            </p>
          </div>
          <div className="lg:col-span-4 flex flex-col sm:flex-row lg:flex-col gap-2.5 lg:items-end">
            <Link
              to="/app"
              className="inline-flex items-center justify-center gap-2 px-4 py-2.5 bg-teal-600 hover:bg-teal-500 text-white text-xs font-semibold rounded-sm transition-colors"
            >
              <span>Open Delhi Command Center</span>
              <ArrowRight className="w-4 h-4" />
            </Link>
            <Link
              to="/app/reports"
              className="inline-flex items-center justify-center gap-2 px-4 py-2.5 bg-slate-800 hover:bg-slate-700 text-slate-100 border border-slate-700 text-xs font-medium rounded-sm transition-colors"
            >
              <Wind className="w-3.5 h-3.5 text-teal-300" />
              <span>View Audit &amp; Reports</span>
            </Link>
          </div>
        </div>
      </section>

      {/* Footer */}
      <footer className="mt-auto border-t border-slate-200 bg-white">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 py-8 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-6 text-xs text-slate-600">
          <div className="space-y-2">
            <div className="font-bold text-[#0F2942] flex items-center gap-2">
              <span className="w-5 h-5 bg-[#0F2942] text-white rounded-sm inline-flex items-center justify-center font-mono text-[10px]">K</span>
              <span>KULO Technologies</span>
            </div>
            <p className="text-[11px] text-slate-500">
              See the city. Understand its air. Act on evidence.
            </p>
          </div>

          <div className="space-y-1.5">
            <div className="font-semibold text-slate-800">Product</div>
            <div><Link to="/app" className="hover:underline">City Overview</Link></div>
            <div><Link to="/app/map" className="hover:underline">Delhi Live Map</Link></div>
            <div><Link to="/app/wards" className="hover:underline">Ward Intelligence</Link></div>
            <div><Link to="/app/indoor" className="hover:underline">Indoor Intelligence</Link></div>
          </div>

          <div className="space-y-1.5">
            <div className="font-semibold text-slate-800">Data &amp; Methodology</div>
            <div><Link to="/app/data-sources" className="hover:underline">Data Sources &amp; Freshness</Link></div>
            <div><Link to="/app/reports" className="hover:underline">Scientific Reports</Link></div>
            <div><Link to="/app/analytics" className="hover:underline">Analytics Workspace</Link></div>
          </div>

          <div className="space-y-1.5">
            <div className="font-semibold text-slate-800">Governance &amp; Contact</div>
            <div><Link to="/app/settings" className="hover:underline">City Configuration &amp; Privacy</Link></div>
            <div className="text-[11px] text-slate-500">Delhi Pilot Workspace · KULO Technologies</div>
            <div className="text-[11px] text-slate-500 font-mono">contact@kulo.tech (placeholder)</div>
          </div>
        </div>
      </footer>
    </div>
  );
}
