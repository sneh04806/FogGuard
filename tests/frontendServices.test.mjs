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
  fetchSavedCities,
  getOrCreateClientId,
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
    },
  };
  return store;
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

test('backendApiService persists a single clientId, sends X-FogGuard-Client-Id, and calls all endpoints', async () => {
  setupMockWindowStorage();
  const prevApiUrl = globalThis.__FOGGUARD_API_BASE_URL__;
  const originalFetch = globalThis.fetch;

  try {
    globalThis.__FOGGUARD_API_BASE_URL__ = 'http://127.0.0.1:3001/';
    assert.equal(isBackendConfigured(), true);

    const id1 = getOrCreateClientId();
    const id2 = getOrCreateClientId();
    assert.equal(id1, id2);
    assert.ok(id1.length >= 8);

    assert.equal(sanitizeCityId('osm:123 45!'), 'osm-123-45');

    const recordedCalls = [];
    globalThis.fetch = async (url, options = {}) => {
      recordedCalls.push({ url: String(url), options });
      return new Response(
        JSON.stringify({
          ok: true,
          cities: [],
          preferences: { severeBelowMeters: 300, warningBelowMeters: 1000 },
          alerts: [],
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      );
    };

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

    assert.equal(recordedCalls.length, 6);
    for (const call of recordedCalls) {
      assert.equal(call.options.headers['X-FogGuard-Client-Id'], id1);
    }
    assert.equal(recordedCalls[0].url, 'http://127.0.0.1:3001/cities');
    assert.equal(recordedCalls[1].options.method, 'POST');
    assert.equal(recordedCalls[2].url, 'http://127.0.0.1:3001/cities/pune');
    assert.equal(recordedCalls[2].options.method, 'DELETE');
    assert.equal(recordedCalls[3].url, 'http://127.0.0.1:3001/preferences');
    assert.equal(recordedCalls[4].options.method, 'PUT');
    assert.equal(recordedCalls[5].url, 'http://127.0.0.1:3001/alerts?refresh=true');
  } finally {
    globalThis.__FOGGUARD_API_BASE_URL__ = prevApiUrl;
    globalThis.fetch = originalFetch;
  }
});
