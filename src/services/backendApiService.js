/*
  FogGuard Backend API Service
  - Communicates with the local API runner (http://127.0.0.1:3001) or AWS API Gateway
    using `VITE_API_BASE_URL` via standard `fetch()`.
  - Never stores or sends AWS credentials/secret keys in frontend code.
  - Uses a prototype `clientId` persisted in `localStorage` (`X-FogGuard-Client-Id`)
    to scope saved cities and alert preferences—NOT secure authentication.
*/

const CLIENT_ID_STORAGE_KEY = 'fogguard_client_id';
const CLIENT_ID_PATTERN = /^[a-zA-Z0-9_-]{8,64}$/;
const DEFAULT_TIMEOUT_MS = 8000;
const ALERTS_TIMEOUT_MS = 15000;

let cachedClientId = null;
const inFlightGetRequests = new Map();

function getApiBaseUrl() {
  const rawUrl =
    import.meta.env?.VITE_API_BASE_URL ??
    globalThis.__FOGGUARD_API_BASE_URL__ ??
    '';
  return String(rawUrl).trim().replace(/\/+$/, '');
}

export function isBackendConfigured() {
  return Boolean(getApiBaseUrl());
}

function generatePrototypeClientId() {
  if (
    typeof crypto !== 'undefined' &&
    typeof crypto.randomUUID === 'function'
  ) {
    return crypto.randomUUID();
  }
  const timePart = Date.now().toString(36);
  const randomPart = Math.random().toString(36).slice(2, 12);
  return `fg-${timePart}-${randomPart}`;
}

/**
 * Returns the persistent prototype browser clientId (never generates duplicates
 * across concurrent component mounts).
 */
export function getOrCreateClientId() {
  if (cachedClientId) {
    return cachedClientId;
  }

  try {
    const existing = window.localStorage.getItem(CLIENT_ID_STORAGE_KEY);
    if (existing && CLIENT_ID_PATTERN.test(existing.trim())) {
      cachedClientId = existing.trim();
      return cachedClientId;
    }

    const generated = generatePrototypeClientId();
    window.localStorage.setItem(CLIENT_ID_STORAGE_KEY, generated);
    cachedClientId = generated;
    return cachedClientId;
  } catch {
    // Fallback if localStorage is blocked in a restricted browser context
    cachedClientId = generatePrototypeClientId();
    return cachedClientId;
  }
}

async function requestBackend(
  path,
  { method = 'GET', body = undefined, timeoutMs = DEFAULT_TIMEOUT_MS, includeClientId = true } = {}
) {
  const baseUrl = getApiBaseUrl();
  if (!baseUrl) {
    throw new Error('Backend API URL is not configured (VITE_API_BASE_URL).');
  }

  const clientId = includeClientId ? getOrCreateClientId() : null;
  const dedupeKey = method === 'GET' ? `${clientId || 'anon'}:${path}` : null;

  if (dedupeKey && inFlightGetRequests.has(dedupeKey)) {
    return inFlightGetRequests.get(dedupeKey);
  }

  const execute = async () => {
    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), timeoutMs);

    try {
      const headers = {};
      if (clientId) {
        headers['X-FogGuard-Client-Id'] = clientId;
      }
      if (body !== undefined) {
        headers['Content-Type'] = 'application/json';
      }

      const response = await fetch(`${baseUrl}${path}`, {
        method,
        headers,
        body: body !== undefined ? JSON.stringify(body) : undefined,
        signal: controller.signal,
      });

      const contentType = response.headers.get('content-type') || '';
      const payload = contentType.includes('application/json')
        ? await response.json()
        : null;

      if (!response.ok) {
        const message =
          payload?.error || `Backend request failed (HTTP ${response.status}).`;
        const err = new Error(message);
        err.status = response.status;
        err.code = payload?.code || 'HTTP_ERROR';
        throw err;
      }

      return payload;
    } catch (error) {
      if (error.name === 'AbortError') {
        const timeoutErr = new Error(
          'Backend request timed out. Check if the local API server is running.'
        );
        timeoutErr.isNetworkError = true;
        throw timeoutErr;
      }
      if (error instanceof TypeError) {
        const networkErr = new Error(
          'Could not connect to the FogGuard backend server.'
        );
        networkErr.isNetworkError = true;
        throw networkErr;
      }
      throw error;
    } finally {
      clearTimeout(timeoutId);
      if (dedupeKey) {
        inFlightGetRequests.delete(dedupeKey);
      }
    }
  };

  const promise = execute();
  if (dedupeKey) {
    inFlightGetRequests.set(dedupeKey, promise);
  }
  return promise;
}

export async function fetchBackendHealth() {
  return requestBackend('/health', { includeClientId: false });
}

export async function fetchSavedCities() {
  return requestBackend('/cities');
}

export function sanitizeCityId(rawId) {
  if (!rawId) return '';
  return String(rawId)
    .trim()
    .replace(/[^a-zA-Z0-9_-]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 80);
}

export async function saveAlertCity(location) {
  const payload = {
    cityId: sanitizeCityId(location.cityId || location.id),
    city: location.city,
    state: location.state,
    coordinates: location.coordinates,
    tier: location.tier || 'city',
    placeType: location.placeType || 'city',
  };

  return requestBackend('/cities', {
    method: 'POST',
    body: payload,
  });
}

export async function deleteAlertCity(cityId) {
  return requestBackend(`/cities/${encodeURIComponent(cityId)}`, {
    method: 'DELETE',
  });
}

export async function fetchAlertPreferences() {
  return requestBackend('/preferences');
}

export async function saveAlertPreferences(preferences) {
  return requestBackend('/preferences', {
    method: 'PUT',
    body: {
      severeBelowMeters: Number(preferences.severeBelowMeters),
      warningBelowMeters: Number(preferences.warningBelowMeters),
      defaultFilter: preferences.defaultFilter,
      autoRefreshEnabled: Boolean(preferences.autoRefreshEnabled),
    },
  });
}

export async function fetchBackendAlerts({ refresh = false } = {}) {
  const query = refresh ? '?refresh=true' : '';
  return requestBackend(`/alerts${query}`, {
    timeoutMs: ALERTS_TIMEOUT_MS,
  });
}
