/*
  Input validators for FogGuard Lambda handlers.
*/

import { DEFAULT_ALERT_PREFERENCES } from './defaultData.mjs';

const CITY_ID_PATTERN = /^[a-zA-Z0-9_-]{1,80}$/;
const ALLOWED_TIERS = new Set(['major', 'city', 'town']);
const ALLOWED_FILTERS = new Set([
  'all',
  'alerts',
  'severe',
  'warning',
  'clear',
]);

function slugifyPart(value) {
  return String(value)
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 32);
}

export function validateCityId(rawCityId) {
  if (typeof rawCityId !== 'string') return null;
  let decoded = rawCityId;
  try {
    decoded = decodeURIComponent(rawCityId);
  } catch {
    return null;
  }
  const trimmed = decoded.trim();
  return CITY_ID_PATTERN.test(trimmed) ? trimmed : null;
}

export function validateCityPayload(body) {
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    return { ok: false, error: 'Request body must be a JSON object.' };
  }

  const city = typeof body.city === 'string' ? body.city.trim() : '';
  const state = typeof body.state === 'string' ? body.state.trim() : '';

  if (!city || city.length > 100) {
    return {
      ok: false,
      error: 'Field "city" must be a non-empty string (max 100 characters).',
    };
  }

  if (!state || state.length > 100) {
    return {
      ok: false,
      error: 'Field "state" must be a non-empty string (max 100 characters).',
    };
  }

  if (!Array.isArray(body.coordinates) || body.coordinates.length !== 2) {
    return {
      ok: false,
      error: 'Field "coordinates" must be a [latitude, longitude] array.',
    };
  }

  const lat = Number(body.coordinates[0]);
  const lon = Number(body.coordinates[1]);
  if (
    !Number.isFinite(lat) ||
    !Number.isFinite(lon) ||
    lat < -90 ||
    lat > 90 ||
    lon < -180 ||
    lon > 180
  ) {
    return {
      ok: false,
      error:
        'Coordinates must contain valid finite latitude (-90..90) and longitude (-180..180).',
    };
  }

  const rawId = body.cityId ?? body.id;
  let cityId;
  if (rawId !== undefined && rawId !== null && String(rawId).trim() !== '') {
    cityId = validateCityId(String(rawId));
    if (!cityId) {
      return {
        ok: false,
        error:
          'Field "cityId" may only contain letters, numbers, hyphens, and underscores (1–80 chars).',
      };
    }
  } else {
    const citySlug = slugifyPart(city) || 'city';
    const stateSlug = slugifyPart(state) || 'in';
    cityId = `${citySlug}-${stateSlug}`;
  }

  const rawTier = body.tier === undefined ? 'city' : String(body.tier).trim();
  if (!ALLOWED_TIERS.has(rawTier)) {
    return {
      ok: false,
      error: 'Field "tier" must be one of: major, city, town.',
    };
  }

  const placeType =
    typeof body.placeType === 'string' && body.placeType.trim()
      ? body.placeType.trim().slice(0, 40)
      : 'city';

  return {
    ok: true,
    value: {
      cityId,
      city,
      state,
      coordinates: [Number(lat.toFixed(6)), Number(lon.toFixed(6))],
      tier: rawTier,
      placeType,
    },
  };
}

export function validatePreferencesPayload(body) {
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    return { ok: false, error: 'Request body must be a JSON object.' };
  }

  const severeRaw =
    body.severeBelowMeters === undefined
      ? DEFAULT_ALERT_PREFERENCES.severeBelowMeters
      : Number(body.severeBelowMeters);

  const warningRaw =
    body.warningBelowMeters === undefined
      ? DEFAULT_ALERT_PREFERENCES.warningBelowMeters
      : Number(body.warningBelowMeters);

  if (!Number.isFinite(severeRaw) || severeRaw < 50 || severeRaw > 5000) {
    return {
      ok: false,
      error: 'Field "severeBelowMeters" must be a number between 50 and 5000.',
    };
  }

  if (!Number.isFinite(warningRaw) || warningRaw < 100 || warningRaw > 10000) {
    return {
      ok: false,
      error:
        'Field "warningBelowMeters" must be a number between 100 and 10000.',
    };
  }

  const severeBelowMeters = Math.round(severeRaw);
  const warningBelowMeters = Math.round(warningRaw);

  if (warningBelowMeters <= severeBelowMeters) {
    return {
      ok: false,
      error:
        'Field "warningBelowMeters" must be greater than "severeBelowMeters".',
    };
  }

  const defaultFilter =
    body.defaultFilter === undefined
      ? DEFAULT_ALERT_PREFERENCES.defaultFilter
      : String(body.defaultFilter).trim();

  if (!ALLOWED_FILTERS.has(defaultFilter)) {
    return {
      ok: false,
      error:
        'Field "defaultFilter" must be one of: all, alerts, severe, warning, clear.',
    };
  }

  const autoRefreshEnabled =
    body.autoRefreshEnabled === undefined
      ? DEFAULT_ALERT_PREFERENCES.autoRefreshEnabled
      : body.autoRefreshEnabled;

  if (typeof autoRefreshEnabled !== 'boolean') {
    return {
      ok: false,
      error: 'Field "autoRefreshEnabled" must be a boolean.',
    };
  }

  return {
    ok: true,
    value: {
      severeBelowMeters,
      warningBelowMeters,
      defaultFilter,
      autoRefreshEnabled,
    },
  };
}
