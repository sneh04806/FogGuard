import test from 'node:test';
import assert from 'node:assert/strict';
import { searchLocalIndiaLocations } from '../src/services/indiaGeoService.js';
import { getFeaturedHomeCities } from '../src/data/sampleWeatherData.js';
import { getWeatherSnapshot } from '../src/services/weatherService.js';
import {
  evaluateVisibilityAlert,
  formatAlertTimestamp,
  getDefaultMonitoredCities,
  getQuickAlertCities,
} from '../src/services/weatherAlertService.js';
import {
  analyzeRouteFogSafety,
  sampleRouteCheckpoints,
} from '../src/services/routeSafetyService.js';
import {
  deleteAlertCity,
  fetchAlertPreferences,
  fetchBackendAlerts,
  fetchBackendHealth,
  fetchSavedCities,
  isBackendConfigured,
  sanitizeCityId,
  saveAlertCity,
  saveAlertPreferences,
} from '../src/services/backendApiService.js';

function setupMockWindowStorage() {
  const store = new Map();
  globalThis.window = {
    localStorage: {
      getItem(key) {
        return store.has(key) ? store.get(key) : null;
      },
      setItem(key, value) {
        store.set(key, String(value));
      },
      removeItem(key) {
        store.delete(key);
      },
    },
    sessionStorage: {
      getItem() {
        return null;
      },
      setItem(key, value) {
        store.set(`session:${key}`, String(value));
      },
    },
  };
  return store;
}

function makeMockAccessToken(token, { sub = 'user-sub-123', exp = Math.floor(Date.now() / 1000) + 3600 } = {}) {
  return {
    payload: { sub, exp, token_use: 'access' },
    toString: () => token,
  };
}

test('indiaGeoService local search finds Indian cities and states', () => {
  assert.deepEqual(searchLocalIndiaLocations('   '), []);
  const delhi = searchLocalIndiaLocations('Delhi');
  assert.ok(delhi.some((c) => c.id === 'delhi'));

  const upMatches = searchLocalIndiaLocations('Uttar Pradesh', 10);
  assert.ok(upMatches.length >= 3);
});

test('featured homepage cities resolve to 4 valid Indian cities with coordinates', () => {
  const featured = getFeaturedHomeCities();
  assert.deepEqual(
    featured.map((c) => c.id),
    ['delhi', 'agra', 'jaipur', 'lucknow']
  );
  for (const city of featured) {
    assert.ok(city.city && city.state);
    assert.equal(city.coordinates.length, 2);
  }
});

test('weatherService getWeatherSnapshot never fabricates readings for non-sample cities', () => {
  const delhiSample = getWeatherSnapshot({ id: 'delhi', city: 'Delhi' });
  assert.equal(delhiSample.status, 'sample');
  assert.equal(delhiSample.isLive, false);

  const mumbaiSnapshot = getWeatherSnapshot({ id: 'mumbai', city: 'Mumbai' });
  assert.equal(mumbaiSnapshot.status, 'unavailable');
  assert.equal(mumbaiSnapshot.temperature, null);
  assert.equal(mumbaiSnapshot.visibility, null);
});

test('weatherAlertService defaults, evaluation, and timestamp formatting', () => {
  const defaults = getDefaultMonitoredCities();
  assert.equal(defaults.length, 4);
  assert.ok(getQuickAlertCities().length >= 6);

  const severeSample = evaluateVisibilityAlert({
    status: 'sample',
    visibility: '150 m',
    fogRisk: 'High',
  });
  assert.equal(severeSample.severity, 'severe');

  assert.equal(
    formatAlertTimestamp({ status: 'sample' }),
    'Static sample snapshot (not live)'
  );
  assert.equal(
    formatAlertTimestamp({ status: 'unavailable' }),
    'Not fetched yet'
  );
});

test('routeSafetyService samples checkpoints and never claims Low safety on incomplete data', async () => {
  const origin = { city: 'Delhi', state: 'NCT Delhi', coordinates: [28.6139, 77.209] };
  const dest = { city: 'Agra', state: 'Uttar Pradesh', coordinates: [27.1767, 78.0081] };

  const shortPolyline = [
    [28.6139, 77.209],
    [28.5, 77.3],
    [28.4, 77.4],
  ];
  assert.equal(
    sampleRouteCheckpoints(shortPolyline, origin, dest, 25).length,
    3
  );
  assert.equal(
    sampleRouteCheckpoints(shortPolyline, origin, dest, 180).length,
    5
  );

  const originalFetch = globalThis.fetch;
  let callIndex = 0;
  globalThis.fetch = async (url) => {
    if (String(url).includes('project-osrm.org')) {
      return new Response(
        JSON.stringify({
          code: 'Ok',
          routes: [
            {
              distance: 210000,
              duration: 10800,
              geometry: {
                coordinates: [
                  [77.209, 28.6139],
                  [77.6, 27.9],
                  [78.0081, 27.1767],
                ],
              },
            },
          ],
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      );
    }

    // Fail one checkpoint Open-Meteo request to confirm safety is NOT reported as Low
    callIndex += 1;
    if (callIndex === 2) {
      return new Response('Upstream error', { status: 503 });
    }
    return new Response(
      JSON.stringify({
        current: {
          time: '2026-12-17T06:00',
          temperature_2m: 14,
          relative_humidity_2m: 55,
          wind_speed_10m: 12,
          weather_code: 0,
        },
        hourly: {
          time: ['2026-12-17T06:00'],
          visibility: [4000],
        },
      }),
      { status: 200, headers: { 'Content-Type': 'application/json' } }
    );
  };

  try {
    const result = await analyzeRouteFogSafety(origin, dest);
    assert.equal(result.sampledPoints.length, 5);
    assert.equal(result.hasIncompleteData, true);
    assert.equal(result.overallRisk, 'Unavailable');
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test('backendApiService attaches Bearer access token on protected calls, keeps /health public, and never persists tokens', async () => {
  const storage = setupMockWindowStorage();
  const prevApiUrl = globalThis.__FOGGUARD_API_BASE_URL__;
  const prevSessionFetcher = globalThis.__FOGGUARD_FETCH_AUTH_SESSION__;
  const originalFetch = globalThis.fetch;

  try {
    globalThis.__FOGGUARD_API_BASE_URL__ = 'http://127.0.0.1:3001/';
    assert.equal(isBackendConfigured(), true);
    assert.equal(sanitizeCityId('osm:123 45!'), 'osm-123-45');

    let sessionFetchCalls = 0;
    globalThis.__FOGGUARD_FETCH_AUTH_SESSION__ = async () => {
      sessionFetchCalls += 1;
      return {
        tokens: {
          accessToken: makeMockAccessToken('mock-access-token-abc'),
        },
      };
    };

    const recordedCalls = [];
    globalThis.fetch = async (url, options = {}) => {
      recordedCalls.push({ url: String(url), options });
      return new Response(
        JSON.stringify({
          ok: true,
          status: 'ok',
          cities: [],
          preferences: { severeBelowMeters: 300, warningBelowMeters: 1000 },
          alerts: [],
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      );
    };

    // Public /health does not request auth session or send Authorization header
    await fetchBackendHealth();
    assert.equal(sessionFetchCalls, 0);
    assert.equal(recordedCalls[0].url, 'http://127.0.0.1:3001/health');
    assert.equal(recordedCalls[0].options.headers.Authorization, undefined);
    assert.equal(recordedCalls[0].options.headers['X-FogGuard-Client-Id'], undefined);

    await fetchSavedCities();
    await saveAlertCity({
      id: 'pune',
      city: 'Pune',
      state: 'Maharashtra',
      coordinates: [18.5204, 73.8567],
    });
    await deleteAlertCity('pune');
    await fetchAlertPreferences();
    await saveAlertPreferences({
      severeBelowMeters: 250,
      warningBelowMeters: 900,
      defaultFilter: 'all',
      autoRefreshEnabled: true,
    });
    await fetchBackendAlerts({ refresh: true });

    assert.equal(recordedCalls.length, 7);
    assert.equal(sessionFetchCalls, 6);
    for (const call of recordedCalls.slice(1)) {
      assert.equal(call.options.headers.Authorization, 'Bearer mock-access-token-abc');
      assert.equal(call.options.headers['X-FogGuard-Client-Id'], undefined);
    }
    assert.equal(recordedCalls[1].url, 'http://127.0.0.1:3001/cities');
    assert.equal(recordedCalls[2].options.method, 'POST');
    assert.equal(recordedCalls[3].url, 'http://127.0.0.1:3001/cities/pune');
    assert.equal(recordedCalls[3].options.method, 'DELETE');
    assert.equal(recordedCalls[4].url, 'http://127.0.0.1:3001/preferences');
    assert.equal(recordedCalls[5].options.method, 'PUT');
    assert.equal(recordedCalls[6].url, 'http://127.0.0.1:3001/alerts?refresh=true');

    // Never manually writes tokens or clientId to localStorage/sessionStorage
    assert.equal(storage.size, 0);
  } finally {
    globalThis.__FOGGUARD_API_BASE_URL__ = prevApiUrl;
    globalThis.__FOGGUARD_FETCH_AUTH_SESSION__ = prevSessionFetcher;
    globalThis.fetch = originalFetch;
  }
});

test('backendApiService handles missing, expired, and 401-refreshed Cognito sessions cleanly', async () => {
  const prevApiUrl = globalThis.__FOGGUARD_API_BASE_URL__;
  const prevSessionFetcher = globalThis.__FOGGUARD_FETCH_AUTH_SESSION__;
  const originalFetch = globalThis.fetch;

  try {
    globalThis.__FOGGUARD_API_BASE_URL__ = 'http://127.0.0.1:3001';
    let fetchCalls = 0;
    globalThis.fetch = async () => {
      fetchCalls += 1;
      return new Response('{}', {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      });
    };

    // 1. Missing session never calls fetch()
    globalThis.__FOGGUARD_FETCH_AUTH_SESSION__ = async () => ({ tokens: {} });
    await assert.rejects(
      () => fetchSavedCities(),
      (err) => err.status === 401 && err.code === 'AUTH_REQUIRED' && err.isAuthError === true
    );
    assert.equal(fetchCalls, 0);

    // 2. Session fetcher failure never calls fetch()
    globalThis.__FOGGUARD_FETCH_AUTH_SESSION__ = async () => {
      throw new Error('Refresh token revoked');
    };
    await assert.rejects(
      () => fetchSavedCities(),
      (err) => err.status === 401 && err.code === 'SESSION_EXPIRED' && err.isAuthError === true
    );
    assert.equal(fetchCalls, 0);

    // 3. Expired token that stays expired after forceRefresh never calls fetch()
    const expiredExp = Math.floor(Date.now() / 1000) - 30;
    const refreshFlags = [];
    globalThis.__FOGGUARD_FETCH_AUTH_SESSION__ = async (opts) => {
      refreshFlags.push(Boolean(opts?.forceRefresh));
      return {
        tokens: {
          accessToken: makeMockAccessToken('expired-token', { exp: expiredExp }),
        },
      };
    };
    await assert.rejects(
      () => fetchSavedCities(),
      (err) => err.status === 401 && err.code === 'SESSION_EXPIRED' && err.isAuthError === true
    );
    assert.deepEqual(refreshFlags, [false, true]);
    assert.equal(fetchCalls, 0);

    // 4. Expired token that refreshes successfully sends the fresh token
    const seenAuthHeaders = [];
    globalThis.__FOGGUARD_FETCH_AUTH_SESSION__ = async (opts) => ({
      tokens: {
        accessToken: opts?.forceRefresh
          ? makeMockAccessToken('fresh-access-token')
          : makeMockAccessToken('stale-access-token', { exp: expiredExp }),
      },
    });
    globalThis.fetch = async (_url, options = {}) => {
      seenAuthHeaders.push(options.headers.Authorization);
      return new Response(JSON.stringify({ cities: [] }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      });
    };
    await fetchSavedCities();
    assert.deepEqual(seenAuthHeaders, ['Bearer fresh-access-token']);

    // 5. Backend HTTP 401 triggers exactly one forceRefresh retry
    const retryAuthHeaders = [];
    globalThis.__FOGGUARD_FETCH_AUTH_SESSION__ = async (opts) => ({
      tokens: {
        accessToken: opts?.forceRefresh
          ? makeMockAccessToken('rotated-access-token')
          : makeMockAccessToken('revoked-access-token'),
      },
    });
    globalThis.fetch = async (_url, options = {}) => {
      retryAuthHeaders.push(options.headers.Authorization);
      if (retryAuthHeaders.length === 1) {
        return new Response(JSON.stringify({ error: 'Token expired', code: 'TOKEN_EXPIRED' }), {
          status: 401,
          headers: { 'Content-Type': 'application/json' },
        });
      }
      return new Response(JSON.stringify({ cities: [] }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      });
    };
    await fetchSavedCities();
    assert.deepEqual(retryAuthHeaders, [
      'Bearer revoked-access-token',
      'Bearer rotated-access-token',
    ]);
  } finally {
    globalThis.__FOGGUARD_API_BASE_URL__ = prevApiUrl;
    globalThis.__FOGGUARD_FETCH_AUTH_SESSION__ = prevSessionFetcher;
    globalThis.fetch = originalFetch;
  }
});
