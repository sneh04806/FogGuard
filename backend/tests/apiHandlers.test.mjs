import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import {
  BatchWriteCommand,
  DeleteCommand,
  GetCommand,
  PutCommand,
  QueryCommand,
} from '@aws-sdk/lib-dynamodb';
import { createDynamoUserStore } from '../src/lib/dynamoUserStore.mjs';
import { createDevJsonStore } from '../src/lib/devJsonStore.mjs';
import { createHealthHandler } from '../src/handlers/health.mjs';
import { createCitiesHandler } from '../src/handlers/cities.mjs';
import { createPreferencesHandler } from '../src/handlers/preferences.mjs';
import { createAlertsHandler } from '../src/handlers/alerts.mjs';
import { createLocalServer } from '../local-server.mjs';

/**
 * In-memory mock of DynamoDBDocumentClient that speaks real AWS SDK v3 Commands
 * (QueryCommand, GetCommand, PutCommand, DeleteCommand, BatchWriteCommand).
 */
function createMockDynamoDocClient({ shouldFail = false } = {}) {
  const tableRows = new Map(); // key: `${PK}||${SK}` -> item

  return {
    commandsSent: [],
    async send(command) {
      this.commandsSent.push(command.constructor.name);
      if (shouldFail) {
        throw new Error('Simulated DynamoDB connection failure');
      }

      if (command instanceof QueryCommand) {
        const pk = command.input.ExpressionAttributeValues[':pk'];
        const items = [];
        for (const item of tableRows.values()) {
          if (item.PK === pk) {
            items.push({ ...item });
          }
        }
        return { Items: items };
      }

      if (command instanceof GetCommand) {
        const { PK, SK } = command.input.Key;
        const found = tableRows.get(`${PK}||${SK}`);
        return { Item: found ? { ...found } : undefined };
      }

      if (command instanceof PutCommand) {
        const item = command.input.Item;
        tableRows.set(`${item.PK}||${item.SK}`, { ...item });
        return {};
      }

      if (command instanceof DeleteCommand) {
        const { PK, SK } = command.input.Key;
        tableRows.delete(`${PK}||${SK}`);
        return {};
      }

      if (command instanceof BatchWriteCommand) {
        const requests = Object.values(command.input.RequestItems || {}).flat();
        for (const req of requests) {
          if (req.PutRequest?.Item) {
            const item = req.PutRequest.Item;
            tableRows.set(`${item.PK}||${item.SK}`, { ...item });
          }
        }
        return {};
      }

      throw new Error(`Unsupported command: ${command.constructor.name}`);
    },
  };
}

function makeEvent({
  method = 'GET',
  rawPath = '/',
  clientId = 'client-test-12345',
  body = undefined,
  pathParameters = {},
  queryStringParameters = {},
} = {}) {
  return {
    version: '2.0',
    rawPath,
    headers: clientId ? { 'x-fogguard-client-id': clientId } : {},
    pathParameters,
    queryStringParameters,
    requestContext: { http: { method, path: rawPath } },
    body: body !== undefined ? JSON.stringify(body) : null,
    isBase64Encoded: false,
  };
}

test('Lambda handlers + DynamoDBDocumentClient store: CRUD, prefs, alerts, and validation', async () => {
  const mockDoc = createMockDynamoDocClient();
  const dynamoStore = createDynamoUserStore({
    docClient: mockDoc,
    tableName: 'FogGuardUserData',
  });

  const healthHandler = createHealthHandler(dynamoStore);
  const citiesHandler = createCitiesHandler(dynamoStore);
  const prefsHandler = createPreferencesHandler(dynamoStore);
  const alertsHandler = createAlertsHandler({
    storeOverride: dynamoStore,
    weatherFetcher: async (coords) => {
      // Return distinct visibility based on latitude to test sorting & thresholds
      const [lat] = coords;
      if (Math.abs(lat - 31.634) < 0.1) {
        // Amritsar -> simulate Open-Meteo error
        return {
          status: 'error',
          isLive: false,
          sourceLabel: 'Live Weather API Unavailable',
          errorMessage: 'Simulated Open-Meteo timeout',
          advisory: 'Unavailable',
        };
      }
      if (Math.abs(lat - 26.8467) < 0.1) {
        // Lucknow -> 250 m visibility
        return {
          status: 'live',
          isLive: true,
          visibility: '250 m',
          visibilityMeters: 250,
          temperature: '5°C',
          humidity: '96%',
          windSpeed: '3 km/h',
          fogRisk: 'High',
        };
      }
      return {
        status: 'live',
        isLive: true,
        visibility: '2.5 km',
        visibilityMeters: 2500,
        temperature: '14°C',
        humidity: '58%',
        windSpeed: '12 km/h',
        fogRisk: 'Low',
      };
    },
  });

  // 1. Health check reports dynamodb backend
  const healthRes = await healthHandler(makeEvent({ rawPath: '/health' }));
  assert.equal(healthRes.statusCode, 200);
  const healthBody = JSON.parse(healthRes.body);
  assert.equal(healthBody.status, 'ok');
  assert.equal(healthBody.storageBackend, 'dynamodb');

  // 2. Missing or invalid clientId returns 400
  const badClientRes = await citiesHandler(
    makeEvent({ method: 'GET', rawPath: '/cities', clientId: 'bad' })
  );
  assert.equal(badClientRes.statusCode, 400);
  assert.equal(JSON.parse(badClientRes.body).code, 'INVALID_CLIENT_ID');

  // 3. First GET /cities seeds the 4 default cities in DynamoDB
  const listRes1 = await citiesHandler(
    makeEvent({ method: 'GET', rawPath: '/cities' })
  );
  assert.equal(listRes1.statusCode, 200);
  const listBody1 = JSON.parse(listRes1.body);
  assert.equal(listBody1.count, 4);
  assert.ok(mockDoc.commandsSent.includes('BatchWriteCommand'));

  // 4. POST /cities rejects invalid payload
  const invalidCityRes = await citiesHandler(
    makeEvent({
      method: 'POST',
      rawPath: '/cities',
      body: { city: 'Amritsar', state: 'Punjab', coordinates: [999, 74] },
    })
  );
  assert.equal(invalidCityRes.statusCode, 400);
  assert.equal(JSON.parse(invalidCityRes.body).code, 'INVALID_CITY_DATA');

  // 5. POST /cities saves a new city (Amritsar)
  const addCityRes = await citiesHandler(
    makeEvent({
      method: 'POST',
      rawPath: '/cities',
      body: {
        cityId: 'amritsar',
        city: 'Amritsar',
        state: 'Punjab',
        coordinates: [31.634, 74.8723],
        tier: 'city',
        placeType: 'city',
      },
    })
  );
  assert.equal(addCityRes.statusCode, 201);
  assert.equal(JSON.parse(addCityRes.body).city.cityId, 'amritsar');

  // 6. PUT /preferences rejects invalid threshold order
  const badPrefsRes = await prefsHandler(
    makeEvent({
      method: 'PUT',
      rawPath: '/preferences',
      body: {
        severeBelowMeters: 1200,
        warningBelowMeters: 800,
        defaultFilter: 'all',
        autoRefreshEnabled: true,
      },
    })
  );
  assert.equal(badPrefsRes.statusCode, 400);
  assert.equal(JSON.parse(badPrefsRes.body).code, 'INVALID_PREFERENCES');

  // 7. PUT /preferences updates thresholds (severe < 200 m, warning < 800 m)
  const putPrefsRes = await prefsHandler(
    makeEvent({
      method: 'PUT',
      rawPath: '/preferences',
      body: {
        severeBelowMeters: 200,
        warningBelowMeters: 800,
        defaultFilter: 'alerts',
        autoRefreshEnabled: false,
      },
    })
  );
  assert.equal(putPrefsRes.statusCode, 200);
  const savedPrefs = JSON.parse(putPrefsRes.body).preferences;
  assert.equal(savedPrefs.severeBelowMeters, 200);
  assert.equal(savedPrefs.defaultFilter, 'alerts');
  assert.equal(savedPrefs.autoRefreshEnabled, false);

  // 8. GET /alerts evaluates cities with updated custom thresholds & keeps API failures explicit
  const alertsRes = await alertsHandler(
    makeEvent({ method: 'GET', rawPath: '/alerts' })
  );
  assert.equal(alertsRes.statusCode, 200);
  const alertsBody = JSON.parse(alertsRes.body);
  assert.equal(alertsBody.count, 5);
  // Lucknow (250 m) should be "warning" under custom 200m/800m thresholds (not severe)
  const lucknowAlert = alertsBody.alerts.find(
    (a) => a.city.cityId === 'lucknow'
  );
  assert.equal(lucknowAlert.evaluation.severity, 'warning');
  const amritsarAlert = alertsBody.alerts.find(
    (a) => a.city.cityId === 'amritsar'
  );
  assert.equal(amritsarAlert.evaluation.severity, 'error');
  assert.equal(amritsarAlert.weather.status, 'error');

  // 9. DELETE /cities/{cityId} deletes Amritsar, and 404s on second delete
  const delRes = await citiesHandler(
    makeEvent({
      method: 'DELETE',
      rawPath: '/cities/amritsar',
      pathParameters: { cityId: 'amritsar' },
    })
  );
  assert.equal(delRes.statusCode, 200);
  assert.equal(JSON.parse(delRes.body).deletedCityId, 'amritsar');

  const delMissingRes = await citiesHandler(
    makeEvent({
      method: 'DELETE',
      rawPath: '/cities/amritsar',
      pathParameters: { cityId: 'amritsar' },
    })
  );
  assert.equal(delMissingRes.statusCode, 404);
});

test('Lambda handlers return 500 DATABASE_ERROR when DynamoDB fails', async () => {
  const failingDoc = createMockDynamoDocClient({ shouldFail: true });
  const failingStore = createDynamoUserStore({ docClient: failingDoc });
  const citiesHandler = createCitiesHandler(failingStore);

  const originalConsoleError = console.error;
  console.error = () => {};
  try {
    const res = await citiesHandler(
      makeEvent({ method: 'GET', rawPath: '/cities' })
    );
    assert.equal(res.statusCode, 500);
    assert.equal(JSON.parse(res.body).code, 'DATABASE_ERROR');
  } finally {
    console.error = originalConsoleError;
  }
});

test('Pure Node.js local-server HTTP endpoints end-to-end with dev JSON store', async (t) => {
  const tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), 'fogguard-dev-'));
  const tmpStoreFile = path.join(tmpDir, 'dev-store.json');
  const devStore = createDevJsonStore(tmpStoreFile);

  const server = createLocalServer({
    storeOverride: devStore,
    weatherFetcher: async () => ({
      status: 'live',
      isLive: true,
      visibility: '450 m',
      visibilityMeters: 450,
      temperature: '8°C',
      humidity: '91%',
      windSpeed: '5 km/h',
      fogRisk: 'Moderate',
    }),
  });

  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const address = server.address();
  const baseUrl = `http://127.0.0.1:${address.port}`;
  const headers = {
    'Content-Type': 'application/json',
    'X-FogGuard-Client-Id': 'local-http-client-01',
  };

  t.after(async () => {
    await new Promise((resolve) => server.close(resolve));
    await fs.rm(tmpDir, { recursive: true, force: true });
  });

  // Health
  const health = await fetch(`${baseUrl}/health`);
  assert.equal(health.status, 200);
  const healthJson = await health.json();
  assert.equal(healthJson.storageBackend, 'dev-json-file');

  // Add city
  const postCity = await fetch(`${baseUrl}/cities`, {
    method: 'POST',
    headers,
    body: JSON.stringify({
      cityId: 'shimla',
      city: 'Shimla',
      state: 'Himachal Pradesh',
      coordinates: [31.1048, 77.1734],
    }),
  });
  assert.equal(postCity.status, 201);

  // List cities
  const listCities = await fetch(`${baseUrl}/cities`, { headers });
  assert.equal(listCities.status, 200);
  const listCitiesJson = await listCities.json();
  assert.equal(listCitiesJson.count, 5);
  assert.ok(listCitiesJson.cities.some((c) => c.cityId === 'shimla'));

  // Update preferences
  const putPrefs = await fetch(`${baseUrl}/preferences`, {
    method: 'PUT',
    headers,
    body: JSON.stringify({
      severeBelowMeters: 400,
      warningBelowMeters: 1200,
      defaultFilter: 'warning',
      autoRefreshEnabled: true,
    }),
  });
  assert.equal(putPrefs.status, 200);

  // Fetch preferences
  const getPrefs = await fetch(`${baseUrl}/preferences`, { headers });
  assert.equal(getPrefs.status, 200);
  const getPrefsJson = await getPrefs.json();
  assert.equal(getPrefsJson.preferences.severeBelowMeters, 400);

  // Fetch alerts
  const getAlerts = await fetch(`${baseUrl}/alerts`, { headers });
  assert.equal(getAlerts.status, 200);
  const getAlertsJson = await getAlerts.json();
  assert.equal(getAlertsJson.count, 5);
  assert.equal(getAlertsJson.alerts[0].evaluation.severity, 'warning');

  // Delete city
  const delCity = await fetch(`${baseUrl}/cities/shimla`, {
    method: 'DELETE',
    headers,
  });
  assert.equal(delCity.status, 200);

  const listAfterDel = await fetch(`${baseUrl}/cities`, { headers });
  const listAfterDelJson = await listAfterDel.json();
  assert.equal(listAfterDelJson.count, 4);
  assert.ok(!listAfterDelJson.cities.some((c) => c.cityId === 'shimla'));
});
