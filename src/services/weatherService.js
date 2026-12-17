/*
  Weather & Fog-Risk Service (Open-Meteo API + Static Sample Fallback).

  Official API Docs: https://open-meteo.com/en/docs

  DATA INTEGRITY RULES:
  - Never generate fake or random weather readings.
  - Clearly distinguish LIVE Open-Meteo API readings (`status: 'live'`)
    from static SAMPLE demonstration data (`status: 'sample'`).
  - Cache live responses per coordinate/location to avoid duplicate
    API requests when the user selects the same location repeatedly.
*/

import {
  calculateFogRisk,
  describeWmoWeatherCode,
  formatVisibility,
  normalizeOpenMeteoPayload,
} from '../../backend/src/shared/fogLogic.js';

const OPEN_METEO_BASE_URL = 'https://api.open-meteo.com/v1/forecast';
const LIVE_CACHE_TTL_MS = 10 * 60 * 1000; // 10 minutes

// In-memory cache & deduplication map to avoid repeated API calls
const liveWeatherCache = new Map();
const inFlightRequests = new Map();

const SAMPLE_WEATHER_DATASET = {
  delhi: {
    temperature: '7°C',
    humidity: '93%',
    windSpeed: '6 km/h',
    visibility: '150 m',
    condition: 'Fog',
    fogRisk: 'High',
    advisory:
      'Dense winter morning fog. Keep low-beam fog lights on and reduce highway speed.',
  },
  lucknow: {
    temperature: '4°C',
    humidity: '98%',
    windSpeed: '3 km/h',
    visibility: '50 m',
    condition: 'Depositing rime fog',
    fogRisk: 'Severe',
    advisory:
      'Extremely poor visibility. Delay non-essential road travel until fog lifts.',
  },
  chandigarh: {
    temperature: '10°C',
    humidity: '80%',
    windSpeed: '11 km/h',
    visibility: '750 m',
    condition: 'Partly cloudy',
    fogRisk: 'Moderate',
    advisory:
      'Patchy mist near open stretches. Stay alert at intersections and river bridges.',
  },
  jaipur: {
    temperature: '15°C',
    humidity: '55%',
    windSpeed: '14 km/h',
    visibility: '4.2 km',
    condition: 'Mainly clear',
    fogRisk: 'Low',
    advisory:
      'Clear roadway visibility in this sample snapshot. Normal winter driving precautions apply.',
  },
  kanpur: {
    temperature: '6°C',
    humidity: '95%',
    windSpeed: '5 km/h',
    visibility: '120 m',
    condition: 'Fog',
    fogRisk: 'High',
    advisory:
      'Heavy fog patches along expressway approaches. Maintain extra braking distance.',
  },
  agra: {
    temperature: '6°C',
    humidity: '92%',
    windSpeed: '6 km/h',
    visibility: '180 m',
    condition: 'Fog',
    fogRisk: 'High',
    advisory:
      'Low visibility near Yamuna Expressway corridor. Avoid overtaking in fog.',
  },
  amritsar: {
    temperature: '5°C',
    humidity: '97%',
    windSpeed: '4 km/h',
    visibility: '70 m',
    condition: 'Fog',
    fogRisk: 'Severe',
    advisory:
      'Severe dense fog belt. Use reflective lane markers and avoid high speeds.',
  },
  varanasi: {
    temperature: '8°C',
    humidity: '84%',
    windSpeed: '8 km/h',
    visibility: '620 m',
    condition: 'Overcast',
    fogRisk: 'Moderate',
    advisory: 'Moderate riverfront mist expected during early morning hours.',
  },
  patna: {
    temperature: '9°C',
    humidity: '86%',
    windSpeed: '9 km/h',
    visibility: '540 m',
    condition: 'Overcast',
    fogRisk: 'Moderate',
    advisory:
      'Moderate winter mist across Gangetic plains. Drive with dipped headlights.',
  },
  shimla: {
    temperature: '3°C',
    humidity: '64%',
    windSpeed: '12 km/h',
    visibility: '2.6 km',
    condition: 'Clear sky',
    fogRisk: 'Low',
    advisory:
      'Clear mountain visibility in sample preview; watch for shaded icy turns.',
  },
};

export { calculateFogRisk, describeWmoWeatherCode, formatVisibility };

function getLocationCacheKey(location) {
  const [lat, lon] = location.coordinates;
  return `${Number(lat).toFixed(3)},${Number(lon).toFixed(3)}`;
}

/**
 * Returns static sample data if the location is one of our demo stations,
 * or an explicit "unavailable" snapshot (never fake readings).
 */
export function getWeatherSnapshot(location) {
  const normalizedKey = (location.id || '').toLowerCase();
  const cityKey = (location.city || '').trim().toLowerCase();
  const sampleEntry =
    SAMPLE_WEATHER_DATASET[normalizedKey] || SAMPLE_WEATHER_DATASET[cityKey];

  if (sampleEntry) {
    return {
      status: 'sample',
      isLive: false,
      sourceLabel: 'Sample Data (Static Preview)',
      ...sampleEntry,
    };
  }

  return {
    status: 'unavailable',
    isLive: false,
    sourceLabel: 'Click or Search to Fetch Live Weather',
    temperature: null,
    humidity: null,
    windSpeed: null,
    visibility: null,
    condition: null,
    fogRisk: null,
    advisory:
      'Select or search this location to fetch real-time readings from Open-Meteo.',
  };
}

/**
 * Fetches live weather for ANY Indian city or town using Open-Meteo's API,
 * with caching and in-flight deduplication to avoid redundant requests.
 */
export async function fetchLocationWeather(
  location,
  { forceRefresh = false } = {}
) {
  const cacheKey = getLocationCacheKey(location);

  // 1. Return fresh cached response when selecting the same location repeatedly
  if (!forceRefresh && liveWeatherCache.has(cacheKey)) {
    const cached = liveWeatherCache.get(cacheKey);
    if (Date.now() - cached.cachedAtMs < LIVE_CACHE_TTL_MS) {
      return {
        ...cached.data,
        fromCache: true,
      };
    }
  }

  // 2. Reuse an in-flight request for the exact same coordinates
  if (!forceRefresh && inFlightRequests.has(cacheKey)) {
    return inFlightRequests.get(cacheKey);
  }

  const [lat, lon] = location.coordinates;
  const params = new URLSearchParams({
    latitude: String(lat),
    longitude: String(lon),
    current: 'temperature_2m,relative_humidity_2m,wind_speed_10m,weather_code',
    hourly: 'visibility',
    forecast_days: '1',
    timezone: 'auto',
  });

  const requestPromise = (async () => {
    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), 8000);

    try {
      const response = await fetch(
        `${OPEN_METEO_BASE_URL}?${params.toString()}`,
        { signal: controller.signal }
      );

      if (!response.ok) {
        throw new Error(`Open-Meteo returned HTTP ${response.status}`);
      }

      const payload = await response.json();
      const liveRecord = normalizeOpenMeteoPayload(payload);

      liveWeatherCache.set(cacheKey, {
        cachedAtMs: Date.now(),
        data: liveRecord,
      });

      return liveRecord;
    } catch (error) {
      const isTimeout = error.name === 'AbortError';
      return {
        status: 'error',
        isLive: false,
        sourceLabel: 'Live Weather API Unavailable',
        temperature: null,
        humidity: null,
        windSpeed: null,
        visibility: null,
        condition: null,
        fogRisk: null,
        errorMessage: isTimeout
          ? 'The Open-Meteo request timed out. Please try again in a moment.'
          : 'Unable to fetch live weather from Open-Meteo right now. Please check your connection and try again.',
        advisory:
          'Live readings could not be retrieved. FogGuard never displays fabricated weather numbers.',
      };
    } finally {
      clearTimeout(timeoutId);
      inFlightRequests.delete(cacheKey);
    }
  })();

  inFlightRequests.set(cacheKey, requestPromise);
  return requestPromise;
}
