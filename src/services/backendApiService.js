/*
  FogGuard Backend API Service
  - Communicates with the local API runner (http://127.0.0.1:3001) or AWS API Gateway
    using `VITE_API_BASE_URL` via standard `fetch()`.
  - Uses AWS Amplify v6 `fetchAuthSession()` to attach the active Cognito access
    token (`Authorization: Bearer <access token>`) to protected API requests.
  - Keeps `GET /health` public without requiring a session or sending tokens.
  - Never manually persists authentication tokens, passwords, or AWS secrets.
*/

import { fetchAuthSession } from 'aws-amplify/auth';
import { configureCognito, isCognitoConfigured } from './authService.js';

const DEFAULT_TIMEOUT_MS = 8000;
const ALERTS_TIMEOUT_MS = 15000;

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

function getSessionFetcher() {
  return typeof globalThis.__FOGGUARD_FETCH_AUTH_SESSION__ === 'function'
    ? globalThis.__FOGGUARD_FETCH_AUTH_SESSION__
    : fetchAuthSession;
}

function createAuthRequestError(message, code = 'AUTH_REQUIRED', status = 401) {
  const err = new Error(message);
  err.status = status;
  err.code = code;
  err.isAuthError = true;
  return err;
}

function extractTokenMetadata(accessTokenObj) {
  if (!accessTokenObj) {
    return null;
  }

  const token =
    typeof accessTokenObj === 'string'
      ? accessTokenObj.trim()
      : typeof accessTokenObj.toString === 'function'
        ? String(accessTokenObj.toString()).trim()
        : '';

  if (!token) {
    return null;
  }

  const payload =
    typeof accessTokenObj === 'object' && accessTokenObj.payload
      ? accessTokenObj.payload
      : null;
  const exp =
    payload && payload.exp !== undefined && payload.exp !== null
      ? Number(payload.exp)
      : NaN;
  const sub =
    payload && typeof payload.sub === 'string' ? payload.sub.trim() : '';

  return { token, exp, sub };
}

function isTokenExpired(metadata) {
  if (!metadata || !Number.isFinite(metadata.exp)) {
    return false;
  }
  return metadata.exp <= Math.floor(Date.now() / 1000);
}

async function resolveAccessToken({ forceRefresh = false } = {}) {
  const sessionFetcher = getSessionFetcher();

  if (sessionFetcher === fetchAuthSession && isCognitoConfigured()) {
    configureCognito();
  }

  const fetchSessionOnce = async (refresh) => {
    try {
      return await sessionFetcher(refresh ? { forceRefresh: true } : undefined);
    } catch {
      throw createAuthRequestError(
        'Your session has expired or could not be verified. Please sign in again.',
        'SESSION_EXPIRED',
        401
      );
    }
  };

  let authSession = await fetchSessionOnce(forceRefresh);
  let metadata = extractTokenMetadata(authSession?.tokens?.accessToken);

  if (!metadata) {
    throw createAuthRequestError(
      'You must be signed in to access your FogGuard data.',
      'AUTH_REQUIRED',
      401
    );
  }

  if (isTokenExpired(metadata)) {
    if (forceRefresh) {
      throw createAuthRequestError(
        'Your session has expired. Please sign in again.',
        'SESSION_EXPIRED',
        401
      );
    }

    authSession = await fetchSessionOnce(true);
    metadata = extractTokenMetadata(authSession?.tokens?.accessToken);

    if (!metadata || isTokenExpired(metadata)) {
      throw createAuthRequestError(
        'Your session has expired. Please sign in again.',
        'SESSION_EXPIRED',
        401
      );
    }
  }

  return metadata;
}

async function sendHttpRequest({
  baseUrl,
  path,
  method,
  body,
  timeoutMs,
  accessToken,
}) {
  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), timeoutMs);

  try {
    const headers = {};
    if (accessToken) {
      headers.Authorization = `Bearer ${accessToken}`;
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
      if (response.status === 401) {
        err.isAuthError = true;
      }
      throw err;
    }

    return payload;
  } catch (error) {
    if (error.name === 'AbortError') {
      const timeoutErr = new Error(
        'Backend request timed out. Check if the API server is running.'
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
  }
}

async function requestBackend(
  path,
  {
    method = 'GET',
    body = undefined,
    timeoutMs = DEFAULT_TIMEOUT_MS,
    requiresAuth = true,
  } = {}
) {
  const baseUrl = getApiBaseUrl();
  if (!baseUrl) {
    throw new Error('Backend API URL is not configured (VITE_API_BASE_URL).');
  }

  let tokenMetadata = null;
  if (requiresAuth) {
    tokenMetadata = await resolveAccessToken({ forceRefresh: false });
  }

  // Never put raw JWT tokens into map keys; scope protected deduplication by user sub.
  const dedupeKey =
    method === 'GET'
      ? requiresAuth
        ? tokenMetadata?.sub
          ? `user:${tokenMetadata.sub}:${path}`
          : null
        : `public:${path}`
      : null;

  if (dedupeKey && inFlightGetRequests.has(dedupeKey)) {
    return inFlightGetRequests.get(dedupeKey);
  }

  const execute = async () => {
    try {
      return await sendHttpRequest({
        baseUrl,
        path,
        method,
        body,
        timeoutMs,
        accessToken: tokenMetadata?.token || null,
      });
    } catch (error) {
      if (requiresAuth && error?.status === 401) {
        const refreshed = await resolveAccessToken({ forceRefresh: true });
        if (refreshed.token !== tokenMetadata?.token) {
          return sendHttpRequest({
            baseUrl,
            path,
            method,
            body,
            timeoutMs,
            accessToken: refreshed.token,
          });
        }
        throw createAuthRequestError(
          error.message || 'Your session has expired. Please sign in again.',
          error.code || 'SESSION_EXPIRED',
          401
        );
      }
      throw error;
    } finally {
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
  return requestBackend('/health', { requiresAuth: false });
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
