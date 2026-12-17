/*
  Server-side Open-Meteo weather fetcher for AWS Lambda.
  Reuses normalizeOpenMeteoPayload from shared/fogLogic.js so fog risk and
  visibility formatting match the React frontend identically.
*/

import { normalizeOpenMeteoPayload } from '../shared/fogLogic.js';

const OPEN_METEO_BASE_URL = 'https://api.open-meteo.com/v1/forecast';
const CACHE_TTL_MS = 10 * 60 * 1000; // 10 minutes (warm Lambda container cache)
const MAX_CACHE_ENTRIES = 200;

const weatherCache = new Map();

function getCacheKey(coordinates) {
  const [lat, lon] = coordinates;
  return `${Number(lat).toFixed(3)},${Number(lon).toFixed(3)}`;
}

export async function fetchWeatherForCoordinates(
  coordinates,
  { forceRefresh = false } = {}
) {
  if (!Array.isArray(coordinates) || coordinates.length !== 2) {
    return {
      status: 'error',
      isLive: false,
      sourceLabel: 'Live Weather API Unavailable',
      errorMessage: 'Invalid location coordinates.',
      advisory: 'Live readings could not be retrieved.',
    };
  }

  const cacheKey = getCacheKey(coordinates);
  if (!forceRefresh && weatherCache.has(cacheKey)) {
    const cached = weatherCache.get(cacheKey);
    if (Date.now() - cached.cachedAtMs < CACHE_TTL_MS) {
      return {
        ...cached.data,
        fromCache: true,
      };
    }
  }

  const [lat, lon] = coordinates;
  const params = new URLSearchParams({
    latitude: String(lat),
    longitude: String(lon),
    current: 'temperature_2m,relative_humidity_2m,wind_speed_10m,weather_code',
    hourly: 'visibility',
    forecast_days: '1',
    timezone: 'auto',
  });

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

    if (weatherCache.size >= MAX_CACHE_ENTRIES) {
      const oldestKey = weatherCache.keys().next().value;
      if (oldestKey !== undefined) {
        weatherCache.delete(oldestKey);
      }
    }

    weatherCache.set(cacheKey, {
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
        : 'Unable to fetch live weather from Open-Meteo right now.',
      advisory:
        'Live readings could not be retrieved. FogGuard never displays fabricated weather numbers.',
    };
  } finally {
    clearTimeout(timeoutId);
  }
}
