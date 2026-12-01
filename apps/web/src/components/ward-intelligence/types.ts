import type { DataClassification, HeatmapPollutant } from '@kulo/shared';

export type WardCoverageState = 'VALID' | 'INSUFFICIENT' | 'STALE' | 'NO_DATA' | 'CRITICAL';
export type WardWindowKey = '1H' | '6H' | '24H' | '7D' | 'CUSTOM';

export interface WardIntelligenceRow {
  rank: number | null;
  wardId: string;
  wardNumber: string;
  wardName: string;
  zoneLabel: string;
  jurisdiction: string;
  gisSource: string | null;
  centroidLat: number;
  centroidLng: number;
  areaSqKm: number;
  pm25: number | null;
  pm10: number | null;
  no2: number | null;
  so2: number | null;
  co: number | null;
  o3: number | null;
  aqi: number | null;
  aqiCategory: string;
  prevPm25: number | null;
  deltaPm25: number | null;
  deltaPm25Pct: number | null;
  activeSensors: number;
  onlineSensors: number;
  totalOutdoorSensors: number;
  indoorBuildings: number;
  sampleCount: number;
  completenessPct: number;
  lastObservedAt: string | null;
  freshnessMinutes: number | null;
  alertCount: number;
  criticalAlertCount: number;
  persistentHotspotHours7d: number;
  coverageState: WardCoverageState;
  dataClassification: DataClassification | 'UNAVAILABLE';
  measurementSource: string;
  colorByMetric: Record<HeatmapPollutant, string>;
  evidenceSummary: string;
}

export interface WardKpisSummary {
  mcdTotalWards: number;
  ndmcWards: number;
  cantonmentWards: number;
  totalSpatialUnits: number;
  validObservationWards: number;
  validAllJurisdictionsWards: number;
  insufficientDataWards: number;
  noDataWards: number;
  criticalWards: number;
  wardsWithActiveAlerts: number;
  activeMonitoringStations: number;
  totalMonitoringStations: number;
  dataCoveragePct: number;
  cityWidePm25: number | null;
  cityWidePm10: number | null;
  cityWideAqi: number | null;
  cityWideAqiCategory: string;
  cityWideAqiNote: string;
  observationTimestamp: string | null;
  lastUpdatedAt: string;
  windowLabel: string;
  sourceInfo: string;
  dataClassification: DataClassification;
}

export interface RankingRuleResult {
  key: string;
  label: string;
  unit: string;
  ruleDescription: string;
  excludedWardsCount: number;
  entries: Array<{
    rank: number;
    wardId: string;
    wardNumber: string;
    wardName: string;
    zoneLabel: string;
    jurisdiction: string;
    metricValue: number;
    secondaryValue: number | null;
    unit: string;
    sampleCount: number;
    completenessPct: number;
    coverageState: WardCoverageState;
    dataClassification: DataClassification | 'UNAVAILABLE';
    detail: string;
  }>;
}

export interface ZoneComparisonRow {
  zoneLabel: string;
  jurisdiction: string;
  totalWards: number;
  contributingWards: number;
  unmonitoredWards: number;
  wardCoveragePct: number;
  sensorCount: number;
  onlineSensorCount: number;
  sensorDensityPer10SqKm: number;
  totalObservations: number;
  alertCount: number;
  avgPm25: number | null;
  medianPm25: number | null;
  maxPm25: number | null;
  avgPm10: number | null;
  medianPm10: number | null;
  maxPm10: number | null;
  avgNo2: number | null;
  avgAqi: number | null;
  delta24hPm25: number | null;
  trendDirection: 'IMPROVING' | 'DETERIORATING' | 'STABLE' | 'INSUFFICIENT_DATA';
  calculationNote: string;
}

export interface AttentionWardItem {
  wardId: string;
  wardNumber: string;
  wardName: string;
  zoneLabel: string;
  jurisdiction: string;
  indicatorType:
    | 'CRITICAL_POLLUTION'
    | 'RAPID_INCREASE'
    | 'PERSISTENT_HOTSPOT'
    | 'DATA_OUTAGE'
    | 'INADEQUATE_MONITORING'
    | 'IMPROVING_AIR_QUALITY';
  severity: 'CRITICAL' | 'WARNING' | 'ADVISORY' | 'INFORMATIONAL';
  confidence: 'HIGH' | 'MEDIUM' | 'LOW';
  evidenceRank: number;
  metricLabel: string;
  metricValue: number | null;
  unit: string | null;
  thresholdRule: string;
  sampleCount: number;
  completenessPct: number;
  observedAt: string | null;
  sourceName: string;
  dataClassification: DataClassification | 'UNAVAILABLE';
  summary: string;
}

export interface WardIntelligenceOverviewResponse {
  cityId: string;
  windowKey: WardWindowKey;
  includeExternalCams: boolean;
  totalMatchedWards: number;
  kpis: WardKpisSummary;
  wards: WardIntelligenceRow[];
  rankings: Record<string, RankingRuleResult>;
  zones: ZoneComparisonRow[];
  attentionWards: AttentionWardItem[];
}

export interface MultiWardCompareResponse {
  cityId: string;
  windowKey: WardWindowKey;
  windowBounds: {
    currentStartIso: string;
    currentEndIso: string;
    prevStartIso: string;
    prevEndIso: string;
    windowHours: number;
    label: string;
  };
  wards: WardIntelligenceRow[];
  hourlySeries: Array<Record<string, number | string | null>>;
  dailySeries: Array<Record<string, number | string | null>>;
  weeklySeries: Array<Record<string, number | string | null>>;
  pm25VsPm10: Array<{
    wardId: string;
    wardNumber: string;
    wardName: string;
    pm25: number | null;
    pm10: number | null;
    fineFractionRatio: number | null;
    sampleCount: number;
    completenessPct: number;
  }>;
  pollutantMatrix: Array<Record<string, string | number | null>>;
  indoorOutdoorPairs: Array<{
    wardId: string;
    wardNumber: string;
    wardName: string;
    pairedAvailable: boolean;
    outdoorPm25: number | null;
    indoorPm25: number | null;
    indoorCo2: number | null;
    ioRatio: number | null;
    buildingCount: number;
    indoorSamples: number;
    outdoorSamples: number;
  }>;
  windVsPollution: Array<Record<string, number | string | null>>;
  periodDeltas: Array<{
    wardId: string;
    wardNumber: string;
    wardName: string;
    hour1: { current: number | null; previous: number | null; delta: number | null; samplesCur: number; samplesPrev: number };
    hour24: { current: number | null; previous: number | null; delta: number | null; samplesCur: number; samplesPrev: number };
    day7: { current: number | null; previous: number | null; delta: number | null; samplesCur: number; samplesPrev: number };
  }>;
}

export const COMPARISON_PALETTE = [
  '#0F2942',
  '#0D9488',
  '#DC2626',
  '#D97706',
  '#7E22CE',
  '#0284C7',
  '#15803D',
  '#BE185D',
  '#4338CA',
  '#9A3412',
];
