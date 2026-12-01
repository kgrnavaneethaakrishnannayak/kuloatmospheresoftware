import type { WeatherSnapshot } from '@kulo/shared';

interface CachedWeather {
  expiresAt: number;
  snapshot: WeatherSnapshot;
}

const weatherCache = new Map<string, CachedWeather>();

export async function fetchCityWeather(params: {
  cityId: string;
  lat: number;
  lng: number;
  enableLiveWeather: boolean;
  baseUrl?: string;
}): Promise<WeatherSnapshot> {
  const {
    cityId,
    lat,
    lng,
    enableLiveWeather,
    baseUrl = 'https://api.open-meteo.com/v1/forecast',
  } = params;

  const cacheKey = `${cityId}:${lat.toFixed(3)}:${lng.toFixed(3)}`;
  const cached = weatherCache.get(cacheKey);
  if (cached && cached.expiresAt > Date.now()) {
    return cached.snapshot;
  }

  if (!enableLiveWeather) {
    return {
      cityId,
      observedAt: new Date().toISOString(),
      temperatureC: null,
      relativeHumidityPct: null,
      windSpeedKmh: null,
      windDirectionDeg: null,
      precipitationMm: null,
      pressureHpa: null,
      source: 'Open-Meteo Weather API',
      status: 'UNAVAILABLE',
      attribution: 'Weather data by Open-Meteo.com (disabled in config)',
      note: 'ENABLE_LIVE_WEATHER is false. Weather telemetry is distinct from air-quality sensors.',
    };
  }

  try {
    const url = `${baseUrl}?latitude=${lat}&longitude=${lng}&current=temperature_2m,relative_humidity_2m,precipitation,surface_pressure,wind_speed_10m,wind_direction_10m&timezone=auto`;
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 4500);
    const res = await fetch(url, { signal: controller.signal });
    clearTimeout(timer);

    if (!res.ok) {
      throw new Error(`Open-Meteo HTTP ${res.status}`);
    }

    const data = (await res.json()) as {
      current?: {
        time?: string;
        temperature_2m?: number;
        relative_humidity_2m?: number;
        precipitation?: number;
        surface_pressure?: number;
        wind_speed_10m?: number;
        wind_direction_10m?: number;
      };
    };

    if (!data.current) {
      throw new Error('Open-Meteo response missing current block');
    }

    const snapshot: WeatherSnapshot = {
      cityId,
      observedAt: data.current.time ? new Date(data.current.time).toISOString() : new Date().toISOString(),
      temperatureC: data.current.temperature_2m ?? null,
      relativeHumidityPct: data.current.relative_humidity_2m ?? null,
      windSpeedKmh: data.current.wind_speed_10m ?? null,
      windDirectionDeg: data.current.wind_direction_10m ?? null,
      precipitationMm: data.current.precipitation ?? null,
      pressureHpa: data.current.surface_pressure ?? null,
      source: 'Open-Meteo Current Weather API',
      status: 'LIVE',
      attribution: 'Weather data by Open-Meteo.com (CC BY 4.0)',
      note: 'Live meteorological conditions fetched for configured city coordinates; separate from particulate/gas sensor measurements.',
    };

    weatherCache.set(cacheKey, {
      expiresAt: Date.now() + 10 * 60 * 1000,
      snapshot,
    });
    return snapshot;
  } catch (err) {
    return {
      cityId,
      observedAt: new Date().toISOString(),
      temperatureC: null,
      relativeHumidityPct: null,
      windSpeedKmh: null,
      windDirectionDeg: null,
      precipitationMm: null,
      pressureHpa: null,
      source: 'Open-Meteo Weather API',
      status: 'UNAVAILABLE',
      attribution: 'Weather data by Open-Meteo.com',
      note: `Live weather feed currently unavailable (${err instanceof Error ? err.message : 'network error'}). Not fabricating weather values.`,
    };
  }
}
