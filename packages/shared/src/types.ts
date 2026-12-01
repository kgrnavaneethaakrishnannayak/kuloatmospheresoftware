export type DataStatus =
  | 'LIVE'
  | 'DELAYED'
  | 'STALE'
  | 'EXTERNAL'
  | 'DEMO'
  | 'SIMULATED'
  | 'UNAVAILABLE'
  | 'ESTIMATED';

export type QualityFlag =
  | 'VALID'
  | 'SUSPECT'
  | 'OUT_OF_RANGE'
  | 'SENSOR_FAULT'
  | 'CALIBRATION_DUE'
  | 'DUPLICATE'
  | 'MISSING'
  | 'STALE'
  | 'ESTIMATED'
  | 'SIMULATED';

export type SensorHealth =
  | 'ONLINE'
  | 'OFFLINE'
  | 'DELAYED'
  | 'MAINTENANCE'
  | 'UNKNOWN';

export type EnvironmentType = 'OUTDOOR' | 'INDOOR';

export type FacilityType =
  | 'SCHOOL'
  | 'HOSPITAL'
  | 'MUNICIPAL_OFFICE'
  | 'GOVERNMENT_BUILDING'
  | 'LIBRARY'
  | 'COMMUNITY_FACILITY'
  | 'OTHER_PUBLIC_BUILDING';

export type ParameterCode =
  | 'PM1_0'
  | 'PM2_5'
  | 'PM10'
  | 'CO2'
  | 'CO'
  | 'NO2'
  | 'SO2'
  | 'O3'
  | 'NH3'
  | 'AQI'
  | 'VOC'
  | 'TEMPERATURE'
  | 'HUMIDITY'
  | 'PRESSURE'
  | 'WIND_SPEED'
  | 'WIND_DIRECTION'
  | 'RAINFALL'
  | 'FORMALDEHYDE'
  | 'NOISE';

export type DataClassification =
  | 'MEASURED'
  | 'MODELLED'
  | 'INTERPOLATED'
  | 'FORECAST'
  | 'DEMONSTRATION';

export type DispersionLevel = 'OBSERVATIONAL' | 'INDICATIVE' | 'MODELLED';

export type EarlyWarningCategory =
  | 'CRITICAL_CONCENTRATION'
  | 'RAPID_INCREASE'
  | 'PM_EXCEEDANCE'
  | 'HIGH_OZONE'
  | 'NO2_EXCEEDANCE'
  | 'POOR_INDOOR_AQ'
  | 'SENSOR_MALFUNCTION'
  | 'SENSOR_UNAVAILABLE'
  | 'PERSISTENT_HOTSPOT'
  | 'DOWNWIND_EXPOSURE'
  | 'WEATHER_RISK';

export type EarlyWarningSeverity = 'INFORMATIONAL' | 'ADVISORY' | 'WARNING' | 'CRITICAL';

export type EarlyWarningLifecycle =
  | 'ACTIVE'
  | 'ACKNOWLEDGED'
  | 'UNDER_INVESTIGATION'
  | 'RESOLVED'
  | 'ARCHIVED';

export type AlertSeverity = 'INFORMATION' | 'ADVISORY' | 'ATTENTION' | 'HIGH' | 'CRITICAL';

export type AlertStatus = 'OPEN' | 'ACKNOWLEDGED' | 'IN_PROGRESS' | 'RESOLVED' | 'DISMISSED';

export type EventType =
  | 'SUSTAINED_ELEVATED_PM25'
  | 'SUSTAINED_ELEVATED_PM10'
  | 'RAPID_CHANGE'
  | 'SENSOR_OUTAGE'
  | 'DATA_QUALITY_ANOMALY'
  | 'INDOOR_CO2_ADVISORY'
  | 'INDOOR_PARTICULATE_ADVISORY'
  | 'WEATHER_EVENT'
  | 'COVERAGE_LOSS';

export type InterventionStatus = 'PLANNED' | 'IN_PROGRESS' | 'COMPLETED' | 'VERIFIED' | 'CANCELLED';

export type UserRole =
  | 'PLATFORM_SUPER_ADMIN'
  | 'CITY_ADMIN'
  | 'ZONE_ADMIN'
  | 'ENVIRONMENTAL_OFFICER'
  | 'WARD_OFFICER'
  | 'SCHOOL_ADMIN'
  | 'HOSPITAL_ADMIN'
  | 'BUILDING_ADMIN'
  | 'SENSOR_OPERATOR'
  | 'RESEARCHER'
  | 'PUBLIC_USER';

export type AccountStatus = 'ACTIVE' | 'SUSPENDED' | 'PENDING_ACTIVATION';
export type ScopeType = 'PLATFORM' | 'CITY' | 'ZONE' | 'WARD' | 'BUILDING' | 'SENSOR';

export interface GeographicAssignment {
  id: string;
  userId: string;
  scopeType: ScopeType;
  scopeId: string;
  accessLevel: 'READ' | 'WRITE' | 'ADMIN';
  assignedBy: string | null;
  createdAt: string;
}

export interface Organisation {
  id: string;
  name: string;
  organisationType: 'PLATFORM' | 'MUNICIPAL' | 'ZONE_OFFICE' | 'WARD_OFFICE' | 'SCHOOL' | 'HOSPITAL' | 'PUBLIC_BUILDING' | 'RESEARCH';
  cityId: string;
  status: 'VERIFIED' | 'PENDING_VERIFICATION' | 'SUSPENDED';
  createdAt: string;
}

export interface GeoJsonPolygon {
  type: 'Polygon' | 'MultiPolygon';
  coordinates: number[][][] | number[][][][];
}

export interface CityConfig {
  id: string;
  name: string;
  state: string;
  country: string;
  timezone: string;
  centerLat: number;
  centerLng: number;
  defaultZoom: number;
  isDemoCity: boolean;
  demoDisclaimer: string;
  boundaryGeoJson: GeoJsonPolygon | null;
  supportedParameters: ParameterCode[];
  freshnessRules: {
    freshMinutes: number;
    delayedMinutes: number;
    staleMinutes: number;
    offlineMinutes: number;
  };
  population?: number | null;
  populationSource?: string | null;
  municipalAuthority?: string | null;
}

export interface Ward {
  id: string;
  cityId: string;
  wardNumber: string;
  name: string;
  zoneLabel: string;
  jurisdiction?: 'MCD' | 'NDMC' | 'DELHI_CANTONMENT' | 'OTHER';
  gisSource?: string | null;
  boundaryGeoJson: GeoJsonPolygon;
  centroidLat: number;
  centroidLng: number;
  areaSqKm: number;
  population?: number | null;
  populationSource?: string | null;
}

export interface Building {
  id: string;
  cityId: string;
  wardId: string;
  name: string;
  facilityType: FacilityType;
  address: string;
  lat: number;
  lng: number;
  isPublicAccess: boolean;
  sensitivityNote?: string;
  operatingHours?: string;
  floorsCount: number;
}

export interface Floor {
  id: string;
  buildingId: string;
  name: string;
  level: number;
}

export interface Room {
  id: string;
  buildingId: string;
  floorId: string | null;
  name: string;
  zoneType: string;
  capacity?: number | null;
  ventilationType?: string;
}

export interface Sensor {
  id: string;
  nodeId: string;
  cityId: string;
  wardId: string;
  buildingId: string | null;
  roomId: string | null;
  name: string;
  sensorType: string;
  manufacturer: string;
  model: string;
  environmentType: EnvironmentType;
  lat: number;
  lng: number;
  status: SensorHealth;
  firmware: string;
  installationDate: string;
  calibrationDueDate: string;
  lastCalibrationDate: string;
  lastSeen: string | null;
  batteryPct: number | null;
  powerSource: 'MAINS' | 'SOLAR_BATTERY' | 'POE' | 'BATTERY';
  dataCompleteness24h: number;
  uptime7d: number;
  dataSourceId: string;
  dataStatus: DataStatus;
  supportedParameters: ParameterCode[];
  instrumentClass: 'LOW_COST_OPTICAL' | 'LOW_COST_ELECTROCHEMICAL' | 'NDIR_INDOOR' | 'REFERENCE_EQUIVALENT' | 'WEATHER_STATION';
}

export interface Observation {
  id: string;
  sensorId: string;
  parameter: ParameterCode;
  rawValue: number;
  validatedValue: number | null;
  unit: string;
  observedAt: string;
  receivedAt: string;
  source: string;
  qualityFlag: QualityFlag;
  qualityReason?: string;
  status: DataStatus;
}

export interface Alert {
  id: string;
  cityId: string;
  scope: 'CITY' | 'WARD' | 'BUILDING' | 'ROOM' | 'SENSOR';
  entityId: string;
  entityName: string;
  environmentType: EnvironmentType | 'NETWORK';
  parameter: ParameterCode | 'CONNECTIVITY' | 'QUALITY';
  severity: AlertSeverity;
  triggerRule: string;
  currentValue?: number | null;
  unit?: string | null;
  thresholdValue?: number | null;
  startTime: string;
  endTime: string | null;
  status: AlertStatus;
  assignedUser: string | null;
  resolutionNotes: string | null;
  dataStatus: DataStatus;
}

export interface EnvironmentalEvent {
  id: string;
  cityId: string;
  eventType: EventType;
  title: string;
  spatialScope: string;
  wardId: string | null;
  buildingId: string | null;
  startedAt: string;
  endedAt: string | null;
  status: 'ACTIVE' | 'MONITORING' | 'RESOLVED';
  severity: AlertSeverity;
  summary: string;
  evidence: string;
  confidence: 'HIGH' | 'MEDIUM' | 'LOW';
  suggestedInvestigation: string;
  relatedSensorIds: string[];
  operatorNotes: string;
  resolution: string | null;
  dataStatus: DataStatus;
}

export interface Intervention {
  id: string;
  cityId: string;
  locationType: 'WARD' | 'BUILDING' | 'SENSOR';
  entityId: string;
  entityName: string;
  interventionType:
    | 'VENTILATION_INSPECTION'
    | 'AIR_PURIFIER_INSTALLED'
    | 'MAINTENANCE_COMPLETED'
    | 'SENSOR_REPLACED'
    | 'CONSTRUCTION_DUST_MITIGATION'
    | 'TRAFFIC_MANAGEMENT'
    | 'CLEANING_ACTIVITY';
  title: string;
  status: InterventionStatus;
  owner: string;
  scheduledDate: string;
  completedDate: string | null;
  beforeMetricLabel: string | null;
  beforeMetricValue: number | null;
  afterMetricLabel: string | null;
  afterMetricValue: number | null;
  metricUnit: string | null;
  notes: string;
  outcome: string;
  createdAt: string;
}

export interface DataSourceConfig {
  id: string;
  name: string;
  provider: string;
  sourceType: 'DEMO_SIMULATOR' | 'PUBLIC_WEATHER_API' | 'PUBLIC_AQ_API' | 'GOVT_AQ_API' | 'KULO_IOT_MQTT' | 'KULO_IOT_HTTP';
  status: DataStatus;
  isConfigured: boolean;
  requiresKey: boolean;
  envVarName: string | null;
  updateFrequencyMinutes: number;
  rateLimitNote: string;
  licensingNote: string;
  lastSyncAt: string | null;
  lastError: string | null;
  attribution: string;
}

export interface ThresholdRule {
  id: string;
  parameter: ParameterCode;
  environmentType: EnvironmentType;
  averagingMinutes: number;
  advisoryValue: number;
  attentionValue: number;
  highValue: number;
  criticalValue: number;
  unit: string;
  guidanceSource: string;
  enabled: boolean;
}

export interface UserAccount {
  id: string;
  name: string;
  email: string;
  role: UserRole;
  organisationId?: string | null;
  organisationName?: string | null;
  accountStatus?: AccountStatus;
  assignedCityId: string;
  assignedZoneLabel?: string | null;
  assignedWardId: string | null;
  assignedBuildingId: string | null;
  assignedSensorIds?: string[];
  assignments?: GeographicAssignment[];
  defaultRoute?: string;
  lastLoginAt?: string | null;
}

export interface WeatherSnapshot {
  cityId: string;
  observedAt: string;
  temperatureC: number | null;
  relativeHumidityPct: number | null;
  windSpeedKmh: number | null;
  windDirectionDeg: number | null;
  precipitationMm: number | null;
  pressureHpa: number | null;
  source: string;
  status: DataStatus;
  attribution: string;
  note: string;
}
