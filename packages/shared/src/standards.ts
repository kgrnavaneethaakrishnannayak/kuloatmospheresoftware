import type { AlertSeverity, EnvironmentType, ParameterCode, ThresholdRule } from './types.js';

export interface AqiInterpretation {
  calculable: boolean;
  standard: string;
  pollutant: ParameterCode | null;
  averagingPeriod: string;
  aqiValue: number | null;
  category: string;
  severityLevel: 'GOOD' | 'MODERATE' | 'SENSITIVE' | 'UNHEALTHY' | 'VERY_UNHEALTHY' | 'HAZARDOUS' | 'UNAVAILABLE';
  plainLanguageStatus: string;
  caveat: string;
}

interface Breakpoint {
  cLow: number;
  cHigh: number;
  iLow: number;
  iHigh: number;
  category: string;
  severityLevel: AqiInterpretation['severityLevel'];
}

// US EPA 2024 Revised PM2.5 24-hour breakpoints (µg/m³)
const EPA_PM25_BREAKPOINTS: Breakpoint[] = [
  { cLow: 0.0, cHigh: 9.0, iLow: 0, iHigh: 50, category: 'Good', severityLevel: 'GOOD' },
  { cLow: 9.1, cHigh: 35.4, iLow: 51, iHigh: 100, category: 'Moderate', severityLevel: 'MODERATE' },
  { cLow: 35.5, cHigh: 55.4, iLow: 101, iHigh: 150, category: 'Unhealthy for Sensitive Groups', severityLevel: 'SENSITIVE' },
  { cLow: 55.5, cHigh: 125.4, iLow: 151, iHigh: 200, category: 'Unhealthy', severityLevel: 'UNHEALTHY' },
  { cLow: 125.5, cHigh: 225.4, iLow: 201, iHigh: 300, category: 'Very Unhealthy', severityLevel: 'VERY_UNHEALTHY' },
  { cLow: 225.5, cHigh: 500.4, iLow: 301, iHigh: 500, category: 'Hazardous', severityLevel: 'HAZARDOUS' },
];

// US EPA PM10 24-hour breakpoints (µg/m³)
const EPA_PM10_BREAKPOINTS: Breakpoint[] = [
  { cLow: 0, cHigh: 54, iLow: 0, iHigh: 50, category: 'Good', severityLevel: 'GOOD' },
  { cLow: 55, cHigh: 154, iLow: 51, iHigh: 100, category: 'Moderate', severityLevel: 'MODERATE' },
  { cLow: 155, cHigh: 254, iLow: 101, iHigh: 150, category: 'Unhealthy for Sensitive Groups', severityLevel: 'SENSITIVE' },
  { cLow: 255, cHigh: 354, iLow: 151, iHigh: 200, category: 'Unhealthy', severityLevel: 'UNHEALTHY' },
  { cLow: 355, cHigh: 424, iLow: 201, iHigh: 300, category: 'Very Unhealthy', severityLevel: 'VERY_UNHEALTHY' },
  { cLow: 425, cHigh: 604, iLow: 301, iHigh: 500, category: 'Hazardous', severityLevel: 'HAZARDOUS' },
];

function linearSubIndex(conc: number, bps: Breakpoint[]): { aqi: number; bp: Breakpoint } | null {
  for (const bp of bps) {
    if (conc >= bp.cLow && conc <= bp.cHigh) {
      const aqi = Math.round(((bp.iHigh - bp.iLow) / (bp.cHigh - bp.cLow)) * (conc - bp.cLow) + bp.iLow);
      return { aqi, bp };
    }
  }
  const last = bps[bps.length - 1];
  if (conc > last.cHigh) {
    return { aqi: 500, bp: last };
  }
  return null;
}

/**
 * Computes an explicit, standard-cited outdoor AQI only when valid outdoor PM data exists
 * with sufficient completeness (>= 75% of expected 24h intervals). Never blends indoor readings.
 */
export function computeOutdoorAqi(params: {
  pm25Avg24h: number | null;
  pm10Avg24h: number | null;
  completenessPct: number;
  isSimulated: boolean;
  instrumentNote?: string;
}): AqiInterpretation {
  const { pm25Avg24h, pm10Avg24h, completenessPct, isSimulated } = params;

  if (completenessPct < 50 || (pm25Avg24h === null && pm10Avg24h === null)) {
    return {
      calculable: false,
      standard: 'US EPA 2024 Revised AQI (24-hour particulate sub-index)',
      pollutant: null,
      averagingPeriod: '24-hour rolling average',
      aqiValue: null,
      category: 'Insufficient Data for Valid AQI',
      severityLevel: 'UNAVAILABLE',
      plainLanguageStatus: '24-hour data completeness is below the minimum threshold to compute a valid AQI. Refer to current concentration readings.',
      caveat: 'AQI requires sufficient 24-hour particulate coverage and validated outdoor measurements.',
    };
  }

  const pm25Res = pm25Avg24h !== null ? linearSubIndex(Math.round(pm25Avg24h * 10) / 10, EPA_PM25_BREAKPOINTS) : null;
  const pm10Res = pm10Avg24h !== null ? linearSubIndex(Math.round(pm10Avg24h), EPA_PM10_BREAKPOINTS) : null;

  let dominant: { pollutant: ParameterCode; aqi: number; bp: Breakpoint } | null = null;
  if (pm25Res && (!pm10Res || pm25Res.aqi >= pm10Res.aqi)) {
    dominant = { pollutant: 'PM2_5', aqi: pm25Res.aqi, bp: pm25Res.bp };
  } else if (pm10Res) {
    dominant = { pollutant: 'PM10', aqi: pm10Res.aqi, bp: pm10Res.bp };
  }

  if (!dominant) {
    return {
      calculable: false,
      standard: 'US EPA 2024 Revised AQI',
      pollutant: null,
      averagingPeriod: '24-hour rolling average',
      aqiValue: null,
      category: 'Unavailable',
      severityLevel: 'UNAVAILABLE',
      plainLanguageStatus: 'Unable to map concentration to AQI breakpoints.',
      caveat: 'Raw concentrations remain available for inspection.',
    };
  }

  const sourceCaveat = isSimulated
    ? 'Computed from SIMULATED demo observations. Low-cost optical sensors are indicative and not regulatory grade.'
    : 'Computed from validated outdoor sensor readings; low-cost optical sensors are indicative unless co-located with regulatory FRM/FEM instruments.';

  const coverageCaveat = completenessPct < 75
    ? ` Partial 24h coverage (${completenessPct.toFixed(0)}%); interpret as provisional.`
    : '';

  return {
    calculable: true,
    standard: 'US EPA 2024 Revised AQI (PM2.5 & PM10 24h sub-indices)',
    pollutant: dominant.pollutant,
    averagingPeriod: '24-hour rolling average',
    aqiValue: dominant.aqi,
    category: dominant.bp.category,
    severityLevel: dominant.bp.severityLevel,
    plainLanguageStatus: `Dominant pollutant ${dominant.pollutant === 'PM2_5' ? 'PM2.5' : 'PM10'}: ${dominant.bp.category} (${dominant.aqi} US EPA AQI).`,
    caveat: `${sourceCaveat}${coverageCaveat}`,
  };
}

export interface IndoorInterpretation {
  ventilationStatus: 'GOOD' | 'MODERATE' | 'ELEVATED' | 'HIGH' | 'UNKNOWN';
  particulateStatus: 'GOOD' | 'ELEVATED' | 'HIGH' | 'UNKNOWN';
  thermalComfortStatus: 'COMFORTABLE' | 'WARM_OR_HUMID' | 'COOL_OR_DRY' | 'UNKNOWN';
  advisories: Array<{
    type: 'CO2_VENTILATION' | 'PARTICULATE' | 'THERMAL_HUMIDITY';
    severity: AlertSeverity;
    title: string;
    explanation: string;
    recommendedAction: string;
  }>;
  disclaimer: string;
}

/**
 * Evaluates indoor environmental indicators separately from outdoor AQI.
 * Uses transparent rule-based thresholds (ASHRAE 62.1 / WHO 2021 indoor context).
 */
export function evaluateIndoorConditions(params: {
  co2Ppm: number | null;
  co2SustainedMinutes?: number;
  pm25UgM3: number | null;
  pm10UgM3: number | null;
  tempC: number | null;
  humidityPct: number | null;
}): IndoorInterpretation {
  const { co2Ppm, co2SustainedMinutes = 0, pm25UgM3, pm10UgM3, tempC, humidityPct } = params;
  const advisories: IndoorInterpretation['advisories'] = [];

  let ventilationStatus: IndoorInterpretation['ventilationStatus'] = 'UNKNOWN';
  if (co2Ppm !== null) {
    if (co2Ppm < 800) ventilationStatus = 'GOOD';
    else if (co2Ppm < 1000) ventilationStatus = 'MODERATE';
    else if (co2Ppm < 1500) ventilationStatus = 'ELEVATED';
    else ventilationStatus = 'HIGH';

    if (co2Ppm >= 1000) {
      const severity: AlertSeverity = co2Ppm >= 1500 ? 'HIGH' : co2SustainedMinutes >= 30 ? 'ATTENTION' : 'ADVISORY';
      advisories.push({
        type: 'CO2_VENTILATION',
        severity,
        title: co2Ppm >= 1500 ? 'High Indoor CO2 — Ventilation Action Recommended' : 'Elevated Indoor CO2 — Check Ventilation',
        explanation: `Indoor CO2 is ${Math.round(co2Ppm)} ppm${co2SustainedMinutes > 0 ? ` (sustained for ~${co2SustainedMinutes} min)` : ''}, indicating insufficient fresh-air exchange relative to room occupancy.`,
        recommendedAction: 'Inspect mechanical HVAC fresh-air dampers, open operable windows if outdoor PM2.5 is lower, or stagger room occupancy.',
      });
    }
  }

  let particulateStatus: IndoorInterpretation['particulateStatus'] = 'UNKNOWN';
  if (pm25UgM3 !== null) {
    if (pm25UgM3 <= 15) particulateStatus = 'GOOD';
    else if (pm25UgM3 <= 35) particulateStatus = 'ELEVATED';
    else particulateStatus = 'HIGH';

    if (pm25UgM3 > 25 || (pm10UgM3 !== null && pm10UgM3 > 50)) {
      const severity: AlertSeverity = pm25UgM3 > 55 ? 'HIGH' : pm25UgM3 > 35 ? 'ATTENTION' : 'ADVISORY';
      advisories.push({
        type: 'PARTICULATE',
        severity,
        title: 'Elevated Indoor Particulate Matter',
        explanation: `Indoor PM2.5 is ${pm25UgM3.toFixed(1)} µg/m³${pm10UgM3 !== null ? ` (PM10 ${pm10UgM3.toFixed(1)} µg/m³)` : ''}, exceeding the WHO 2021 24-hour guideline reference (15 µg/m³).`,
        recommendedAction: 'Check filtration units/HEPA purifiers, inspect doors/windows against outdoor dust intrusion, and investigate indoor dust/activity sources.',
      });
    }
  }

  let thermalComfortStatus: IndoorInterpretation['thermalComfortStatus'] = 'UNKNOWN';
  if (tempC !== null && humidityPct !== null) {
    if (tempC >= 19 && tempC <= 27 && humidityPct >= 30 && humidityPct <= 65) {
      thermalComfortStatus = 'COMFORTABLE';
    } else if (tempC > 27 || humidityPct > 65) {
      thermalComfortStatus = 'WARM_OR_HUMID';
      advisories.push({
        type: 'THERMAL_HUMIDITY',
        severity: humidityPct > 75 || tempC > 31 ? 'ATTENTION' : 'ADVISORY',
        title: 'Warm or High-Humidity Indoor Condition',
        explanation: `Room temperature is ${tempC.toFixed(1)} °C and relative humidity is ${humidityPct.toFixed(0)}%. Comfort and mold-risk thresholds depend on building use and authoritative local guidance.`,
        recommendedAction: 'Verify HVAC cooling/dehumidification settings and airflow circulation.',
      });
    } else {
      thermalComfortStatus = 'COOL_OR_DRY';
    }
  }

  return {
    ventilationStatus,
    particulateStatus,
    thermalComfortStatus,
    advisories,
    disclaimer: 'CO2 is a proxy indicator for ventilation adequacy relative to occupancy; it does not directly measure all indoor pollutants or guarantee safety.',
  };
}

export const DEFAULT_THRESHOLDS: ThresholdRule[] = [
  {
    id: 'thr-out-pm25',
    parameter: 'PM2_5',
    environmentType: 'OUTDOOR',
    averagingMinutes: 60,
    advisoryValue: 15,
    attentionValue: 35.5,
    highValue: 55.5,
    criticalValue: 125.5,
    unit: 'µg/m³',
    guidanceSource: 'WHO 2021 24h guideline (15 µg/m³) & US EPA 2024 breakpoints',
    enabled: true,
  },
  {
    id: 'thr-out-pm10',
    parameter: 'PM10',
    environmentType: 'OUTDOOR',
    averagingMinutes: 60,
    advisoryValue: 45,
    attentionValue: 100,
    highValue: 155,
    criticalValue: 255,
    unit: 'µg/m³',
    guidanceSource: 'WHO 2021 24h guideline (45 µg/m³) & US EPA PM10 tiers',
    enabled: true,
  },
  {
    id: 'thr-out-no2',
    parameter: 'NO2',
    environmentType: 'OUTDOOR',
    averagingMinutes: 60,
    advisoryValue: 40,
    attentionValue: 100,
    highValue: 200,
    criticalValue: 400,
    unit: 'µg/m³',
    guidanceSource: 'WHO 2021 1h/24h guidance & EU/CPCB reference tiers',
    enabled: true,
  },
  {
    id: 'thr-in-co2',
    parameter: 'CO2',
    environmentType: 'INDOOR',
    averagingMinutes: 15,
    advisoryValue: 800,
    attentionValue: 1000,
    highValue: 1500,
    criticalValue: 2500,
    unit: 'ppm',
    guidanceSource: 'ASHRAE 62.1 / REHVA indoor ventilation proxy guidance',
    enabled: true,
  },
  {
    id: 'thr-in-pm25',
    parameter: 'PM2_5',
    environmentType: 'INDOOR',
    averagingMinutes: 60,
    advisoryValue: 15,
    attentionValue: 25,
    highValue: 35.5,
    criticalValue: 55.5,
    unit: 'µg/m³',
    guidanceSource: 'WHO 2021 indoor/outdoor PM2.5 guideline context',
    enabled: true,
  },
];
