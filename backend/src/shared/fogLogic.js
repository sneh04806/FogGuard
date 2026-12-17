/*
  Shared FogGuard Weather & Alert Logic
  - Pure JavaScript (ES Module) with zero browser-only or Node-only globals.
  - Reused by BOTH the React frontend (Vite) and AWS Lambda backend (Node.js).
  - Never generates fake weather numbers; preserves explicit unavailable/error states.
*/

export const ALERT_THRESHOLDS = {
  SEVERE_BELOW_METERS: 300,
  WARNING_BELOW_METERS: 1000,
};

function formatMeters(meters) {
  return `${Math.round(meters).toLocaleString('en-US')} m`;
}

/**
 * WMO Weather interpretation codes (WW) from Open-Meteo documentation.
 */
export function describeWmoWeatherCode(code) {
  if (code === null || code === undefined || Number.isNaN(Number(code))) {
    return 'Unavailable';
  }

  const numericCode = Number(code);
  const wmoTable = {
    0: 'Clear sky',
    1: 'Mainly clear',
    2: 'Partly cloudy',
    3: 'Overcast',
    45: 'Fog',
    48: 'Depositing rime fog',
    51: 'Light drizzle',
    53: 'Moderate drizzle',
    55: 'Dense drizzle',
    56: 'Light freezing drizzle',
    57: 'Dense freezing drizzle',
    61: 'Slight rain',
    63: 'Moderate rain',
    65: 'Heavy rain',
    66: 'Light freezing rain',
    67: 'Heavy freezing rain',
    71: 'Slight snowfall',
    73: 'Moderate snowfall',
    75: 'Heavy snowfall',
    77: 'Snow grains',
    80: 'Slight rain showers',
    81: 'Moderate rain showers',
    82: 'Violent rain showers',
    85: 'Slight snow showers',
    86: 'Heavy snow showers',
    95: 'Thunderstorm',
    96: 'Thunderstorm with slight hail',
    99: 'Thunderstorm with heavy hail',
  };

  return wmoTable[numericCode] || `Weather code ${numericCode}`;
}

export function formatVisibility(meters) {
  if (meters === null || meters === undefined || Number.isNaN(Number(meters))) {
    return 'Unavailable';
  }
  const value = Number(meters);
  if (value < 1000) {
    return `${Math.round(value)} m`;
  }
  return `${(value / 1000).toFixed(1)} km`;
}

/**
 * Extracts the visibility (in meters) matching the current hour
 * from Open-Meteo's `hourly.time` and `hourly.visibility` arrays.
 */
export function extractCurrentHourVisibility(currentTime, hourly) {
  if (
    !hourly ||
    !Array.isArray(hourly.time) ||
    !Array.isArray(hourly.visibility) ||
    hourly.time.length === 0
  ) {
    return null;
  }

  if (typeof currentTime === 'string' && currentTime.length >= 13) {
    const currentHourPrefix = currentTime.slice(0, 13); // e.g. "2026-12-17T16"
    const exactIndex = hourly.time.findIndex(
      (t) => typeof t === 'string' && t.slice(0, 13) === currentHourPrefix
    );
    if (exactIndex !== -1 && hourly.visibility[exactIndex] != null) {
      return Number(hourly.visibility[exactIndex]);
    }
  }

  // Fallback: pick the closest timestamp to currentTime (or first valid entry)
  const targetMs = currentTime ? new Date(currentTime).getTime() : Date.now();
  let bestIndex = -1;
  let bestDiff = Infinity;

  for (let i = 0; i < hourly.time.length; i += 1) {
    if (hourly.visibility[i] == null) continue;
    const candidateMs = new Date(hourly.time[i]).getTime();
    const diff = Math.abs(candidateMs - targetMs);
    if (diff < bestDiff) {
      bestDiff = diff;
      bestIndex = i;
    }
  }

  return bestIndex !== -1 ? Number(hourly.visibility[bestIndex]) : null;
}

/**
 * Calculates a FogGuard risk category from real Open-Meteo readings.
 *
 * Documented Thresholds:
 * 1. Severe:
 *    - Visibility < 80 m
 *    - OR WMO fog code (45 or 48) with visibility < 150 m
 * 2. High:
 *    - Visibility >= 80 m and < 300 m
 *    - OR WMO fog code (45 or 48) when visibility is missing or < 1,000 m
 * 3. Moderate:
 *    - Visibility >= 300 m and <= 1,000 m
 *    - OR Visibility <= 2,000 m combined with high humidity (>= 90%) and calm wind (<= 6 km/h)
 * 4. Low:
 *    - Visibility > 1,000 m without dense fog conditions
 */
export function calculateFogRisk({
  visibilityMeters,
  relativeHumidity,
  windSpeedKmh,
  weatherCode,
}) {
  const isFogCode = weatherCode === 45 || weatherCode === 48;

  if (visibilityMeters !== null && !Number.isNaN(visibilityMeters)) {
    if (visibilityMeters < 80 || (isFogCode && visibilityMeters < 150)) {
      return {
        fogRisk: 'Severe',
        advisory:
          'Severe low visibility (< 80 m or dense fog). Delay non-essential road travel and avoid high-speed corridors.',
      };
    }

    if (visibilityMeters < 300 || (isFogCode && visibilityMeters < 1000)) {
      return {
        fogRisk: 'High',
        advisory:
          'High fog risk (visibility under 300 m). Use low-beam fog lights, slow down, and keep extra following distance.',
      };
    }

    if (
      visibilityMeters <= 1000 ||
      (visibilityMeters <= 2000 &&
        relativeHumidity !== null &&
        relativeHumidity !== undefined &&
        !Number.isNaN(relativeHumidity) &&
        windSpeedKmh !== null &&
        windSpeedKmh !== undefined &&
        !Number.isNaN(windSpeedKmh) &&
        relativeHumidity >= 90 &&
        windSpeedKmh <= 6)
    ) {
      return {
        fogRisk: 'Moderate',
        advisory:
          'Moderate haze or mist (300 m – 1,000 m visibility, or humid calm air). Stay alert near bridges and open fields.',
      };
    }

    return {
      fogRisk: 'Low',
      advisory:
        'Low fog risk (visibility above 1 km). Normal winter road precautions apply.',
    };
  }

  // Fallback only when hourly visibility is missing from the API response
  if (isFogCode) {
    return {
      fogRisk: 'High',
      advisory:
        'Fog reported by weather code. Drive carefully with low-beam headlights.',
    };
  }

  if (
    relativeHumidity !== null &&
    relativeHumidity !== undefined &&
    !Number.isNaN(relativeHumidity) &&
    windSpeedKmh !== null &&
    windSpeedKmh !== undefined &&
    !Number.isNaN(windSpeedKmh) &&
    relativeHumidity >= 92 &&
    windSpeedKmh <= 6
  ) {
    return {
      fogRisk: 'Moderate',
      advisory:
        'High humidity and calm winds favor mist formation; monitor roadside visibility.',
    };
  }

  return {
    fogRisk: 'Low',
    advisory:
      'No fog conditions indicated in current readings. Visibility sensor data was not reported.',
  };
}

/**
 * Normalizes a raw Open-Meteo `/v1/forecast` JSON response into a FogGuard live record.
 */
export function normalizeOpenMeteoPayload(payload) {
  const current = payload?.current;

  if (
    !current ||
    current.temperature_2m === undefined ||
    current.temperature_2m === null ||
    Number.isNaN(Number(current.temperature_2m))
  ) {
    throw new Error('Open-Meteo response was missing current weather data');
  }

  const visibilityMeters = extractCurrentHourVisibility(
    current.time,
    payload.hourly
  );
  const temperatureNum = Number(current.temperature_2m);
  const humidityNum =
    current.relative_humidity_2m !== undefined &&
    current.relative_humidity_2m !== null &&
    !Number.isNaN(Number(current.relative_humidity_2m))
      ? Number(current.relative_humidity_2m)
      : null;
  const windNum =
    current.wind_speed_10m !== undefined &&
    current.wind_speed_10m !== null &&
    !Number.isNaN(Number(current.wind_speed_10m))
      ? Number(current.wind_speed_10m)
      : null;
  const weatherCode =
    current.weather_code !== undefined &&
    current.weather_code !== null &&
    !Number.isNaN(Number(current.weather_code))
      ? Number(current.weather_code)
      : null;

  const { fogRisk, advisory } = calculateFogRisk({
    visibilityMeters,
    relativeHumidity: humidityNum,
    windSpeedKmh: windNum,
    weatherCode,
  });

  return {
    status: 'live',
    isLive: true,
    fromCache: false,
    sourceLabel: 'Live Weather • Open-Meteo API',
    temperature: `${Math.round(temperatureNum)}°C`,
    humidity:
      humidityNum !== null ? `${Math.round(humidityNum)}%` : 'Unavailable',
    windSpeed:
      windNum !== null ? `${Math.round(windNum)} km/h` : 'Unavailable',
    visibility: formatVisibility(visibilityMeters),
    visibilityMeters,
    condition: describeWmoWeatherCode(weatherCode),
    weatherCode,
    fogRisk,
    advisory,
    observedTime: current.time || null,
  };
}

/**
 * Parses static sample visibility strings (e.g. "150 m", "4.2 km") ONLY when
 * rendering explicit static sample previews. Never used for live API data.
 */
export function parseSampleVisibilityMeters(visibilityText) {
  if (typeof visibilityText !== 'string') return null;
  const trimmed = visibilityText.trim().toLowerCase();
  const kmMatch = trimmed.match(/^(\d+(?:\.\d+)?)\s*km$/);
  if (kmMatch) {
    return Number(kmMatch[1]) * 1000;
  }
  const mMatch = trimmed.match(/^(\d+(?:\.\d+)?)\s*m$/);
  if (mMatch) {
    return Number(mMatch[1]);
  }
  return null;
}

/**
 * Resolves alert thresholds safely, ensuring severeBelow < warningBelow.
 */
export function resolveAlertThresholds(customThresholds) {
  const rawSevere = Number(customThresholds?.severeBelowMeters);
  const rawWarning = Number(customThresholds?.warningBelowMeters);

  const severeBelowMeters =
    Number.isFinite(rawSevere) && rawSevere >= 50 && rawSevere <= 5000
      ? Math.round(rawSevere)
      : ALERT_THRESHOLDS.SEVERE_BELOW_METERS;

  const warningBelowMeters =
    Number.isFinite(rawWarning) &&
    rawWarning > severeBelowMeters &&
    rawWarning <= 10000
      ? Math.round(rawWarning)
      : Math.max(ALERT_THRESHOLDS.WARNING_BELOW_METERS, severeBelowMeters + 100);

  return {
    severeBelowMeters,
    warningBelowMeters,
  };
}

/**
 * Evaluates prototype visibility-based fog alerts from a weather record.
 * Supports optional custom thresholds (used with DynamoDB user alert preferences).
 * Never fabricates visibility values when data is missing or unavailable.
 */
export function evaluateVisibilityAlert(
  weather,
  { isLoading = false, thresholds = null } = {}
) {
  if (isLoading) {
    return {
      severity: 'loading',
      colorTone: 'neutral',
      badgeLabel: 'Checking...',
      headline: 'Fetching live Open-Meteo readings...',
      detail: 'Retrieving current visibility, temperature, and humidity.',
      rank: 0,
      hasVisibility: false,
    };
  }

  if (!weather || weather.status === 'error' || weather.status === 'unavailable') {
    const isError = weather?.status === 'error';
    return {
      severity: isError ? 'error' : 'unavailable',
      colorTone: 'unavailable',
      badgeLabel: isError ? 'API Unavailable' : 'Data Unavailable',
      headline: isError
        ? 'Unable to evaluate alert — API error'
        : 'Live weather data not loaded',
      detail:
        weather?.errorMessage ||
        weather?.advisory ||
        'Live readings could not be retrieved. FogGuard never invents weather values.',
      rank: 1,
      hasVisibility: false,
    };
  }

  const { severeBelowMeters, warningBelowMeters } =
    resolveAlertThresholds(thresholds);

  const visibilityMeters =
    weather.status === 'sample'
      ? parseSampleVisibilityMeters(weather.visibility)
      : typeof weather.visibilityMeters === 'number' &&
          !Number.isNaN(weather.visibilityMeters)
        ? weather.visibilityMeters
        : null;

  if (visibilityMeters === null) {
    return {
      severity: 'caution',
      colorTone: 'yellow',
      badgeLabel: 'Visibility Unavailable',
      headline: 'Visibility reading missing — alert rule unverified',
      detail: `Open-Meteo did not report hourly visibility for this location. Prototype fog-risk indicator: ${weather.fogRisk || 'Unavailable'}.`,
      rank: 2,
      hasVisibility: false,
    };
  }

  if (visibilityMeters < severeBelowMeters) {
    const thresholdStr = formatMeters(severeBelowMeters);
    return {
      severity: 'severe',
      colorTone: 'red',
      badgeLabel: 'Severe Fog Warning',
      headline: `Severe fog warning — visibility below ${thresholdStr}`,
      detail: `Prototype threshold (< ${thresholdStr}): Extremely limited sight distance. Avoid non-essential highway travel or drive with low-beam fog lights at reduced speed.`,
      rank: 5,
      hasVisibility: true,
    };
  }

  if (visibilityMeters < warningBelowMeters) {
    const severeStr = formatMeters(severeBelowMeters);
    const warningStr = formatMeters(warningBelowMeters);
    const upperBoundStr = formatMeters(warningBelowMeters - 1);
    return {
      severity: 'warning',
      colorTone: 'orange',
      badgeLabel: 'Fog Warning',
      headline: `Fog warning — visibility below ${warningStr}`,
      detail: `Prototype threshold (${severeStr} – ${upperBoundStr}): Reduced roadway visibility. Slow down near intersections, bridges, and open stretches.`,
      rank: 4,
      hasVisibility: true,
    };
  }

  const warningStr = formatMeters(warningBelowMeters);

  if (
    weather.fogRisk === 'Moderate' ||
    weather.fogRisk === 'High' ||
    weather.fogRisk === 'Severe'
  ) {
    return {
      severity: 'watch',
      colorTone: 'yellow',
      badgeLabel: 'No Visibility Alert • Mist Watch',
      headline: `No visibility-based fog alert (above ${warningStr})`,
      detail: `Current visibility (${weather.visibility}) is above ${warningStr}, so no visibility alert is active. Atmospheric conditions (${weather.fogRisk} fog risk) still suggest watching for mist.`,
      rank: 3,
      hasVisibility: true,
    };
  }

  return {
    severity: 'clear',
    colorTone: 'clear',
    badgeLabel: 'No Visibility Alert',
    headline: `No visibility-based fog alert (above ${warningStr})`,
    detail: `Current visibility exceeds the ${warningStr} prototype alert threshold. Continue normal winter road precautions.`,
    rank: 1,
    hasVisibility: true,
  };
}
