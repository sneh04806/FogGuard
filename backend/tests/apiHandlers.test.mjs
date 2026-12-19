import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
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
import { extractAuthenticatedUser } from '../src/lib/auth.mjs';
import { createCognitoJwtVerifier } from '../src/lib/localJwtVerifier.mjs';
import { createHealthHandler } from '../src/handlers/health.mjs';
import { createCitiesHandler } from '../src/handlers/cities.mjs';
import { createPreferencesHandler } from '../src/handlers/preferences.mjs';
import { createAlertsHandler } from '../src/handlers/alerts.mjs';
import { createLocalServer } from '../local-server.mjs';

const TEST_REGION = 'ap-south-1';
const TEST_USER_POOL_ID = 'ap-south-1_TestPool123';
const TEST_CLIENT_ID = 'test-client-id-123456';
const TEST_ISSUER = `https://cognito-idp.${TEST_REGION}.amazonaws.com/${TEST_USER_POOL_ID}`;
const AUTH_OPTIONS = {
  expectedIssuer: TEST_ISSUER,
  expectedClientId: TEST_CLIENT_ID,
};

const USER_A_SUB = '11111111-aaaa-4111-8111-111111111111';
const USER_B_SUB = '22222222-bbbb-4222-8222-222222222222';

function base64UrlEncode(input) {
  return Buffer.from(input)
    .toString('base64')
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/g, '');
}

function createRsaTestIssuer({
  issuer = TEST_ISSUER,
  clientId = TEST_CLIENT_ID,
  kid = 'test-rsa-key-1',
} = {}) {
  const { publicKey, privateKey } = crypto.generateKeyPairSync('rsa', {
    modulusLength: 2048,
  });
  const jwk = {
    ...publicKey.export({ format: 'jwk' }),
    kid,
    use: 'sig',
    alg: 'RS256',
  };

  function signJwt(claimOverrides = {}, headerOverrides = {}, signerKey = privateKey) {
    const now = Math.floor(Date.now() / 1000);
    const header = { alg: 'RS256', typ: 'JWT', kid, ...headerOverrides };
    const payload = {
      sub: USER_A_SUB,
      iss: issuer,
      client_id: clientId,
      token_use: 'access',
      iat: now,
      exp: now + 3600,
      ...claimOverrides,
    };

    const headerPart = base64UrlEncode(JSON.stringify(header));
    const payloadPart = base64UrlEncode(JSON.stringify(payload));
    const signingInput = `${headerPart}.${payloadPart}`;

    if (header.alg === 'none') {
      return `${signingInput}.`;
    }

    const signer = crypto.createSign('RSA-SHA256');
    signer.update(signingInput);
    signer.end();
    const sigPart = base64UrlEncode(signer.sign(signerKey));
    return `${signingInput}.${sigPart}`;
  }

  return {
    jwks: { keys: [jwk] },
    signJwt,
  };
}

/**
 * In-memory mock of DynamoDBDocumentClient that speaks real AWS SDK v3 Commands
 * (QueryCommand, GetCommand, PutCommand, DeleteCommand, BatchWriteCommand)
 * and enforces DeleteCommand ownerSub conditions.
 */
function createMockDynamoDocClient({ shouldFail = false } = {}) {
  const tableRows = new Map(); // key: `${PK}||${SK}` -> item

  return {
    tableRows,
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
        const existing = tableRows.get(`${PK}||${SK}`);
        const expectedOwner = command.input.ExpressionAttributeValues?.[':ownerSub'];
        if (
          !existing ||
          (expectedOwner && existing.ownerSub && existing.ownerSub !== expectedOwner)
        ) {
          const err = new Error('Conditional check failed');
          err.name = 'ConditionalCheckFailedException';
          throw err;
        }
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

function makeClaims({
  sub = USER_A_SUB,
  exp = Math.floor(Date.now() / 1000) + 3600,
  nbf = undefined,
  iss = TEST_ISSUER,
  token_use = 'access',
  client_id = TEST_CLIENT_ID,
  ...rest
} = {}) {
  const claims = { sub, exp, iss, token_use, client_id, ...rest };
  if (nbf !== undefined) {
    claims.nbf = nbf;
  }
  return claims;
}

function makeEvent({
  method = 'GET',
  rawPath = '/',
  claims = makeClaims(),
  headers = {},
  body = undefined,
  pathParameters = {},
  queryStringParameters = {},
} = {}) {
  return {
    version: '2.0',
    rawPath,
    headers,
    pathParameters,
    queryStringParameters,
    requestContext: {
      http: { method, path: rawPath },
      ...(claims !== null
        ? { authorizer: { jwt: { claims } } }
        : {}),
    },
    body: body !== undefined ? JSON.stringify(body) : null,
    isBase64Encoded: false,
  };
}

test('extractAuthenticatedUser rejects missing, invalid, expired, ID, and wrong-audience tokens', () => {
  const now = 1_800_000_000;

  // Missing authorizer context
  assert.equal(
    extractAuthenticatedUser(makeEvent({ claims: null }), {
      ...AUTH_OPTIONS,
      nowSeconds: now,
    }).code,
    'UNAUTHORIZED'
  );

  // Missing / malformed sub
  for (const badSub of ['', '   ', 'user#other', 'a/b', 'a'.repeat(129)]) {
    const res = extractAuthenticatedUser(
      makeEvent({ claims: makeClaims({ sub: badSub, exp: now + 600 }) }),
      { ...AUTH_OPTIONS, nowSeconds: now }
    );
    assert.equal(res.ok, false);
    assert.equal(res.statusCode, 401);
  }

  // Missing exp
  const noExpClaims = makeClaims({ exp: undefined });
  delete noExpClaims.exp;
  assert.equal(
    extractAuthenticatedUser(makeEvent({ claims: noExpClaims }), {
      ...AUTH_OPTIONS,
      nowSeconds: now,
    }).code,
    'TOKEN_EXPIRED'
  );

  // Expired token
  assert.equal(
    extractAuthenticatedUser(
      makeEvent({ claims: makeClaims({ exp: now - 1 }) }),
      { ...AUTH_OPTIONS, nowSeconds: now }
    ).code,
    'TOKEN_EXPIRED'
  );

  // Not yet active token
  assert.equal(
    extractAuthenticatedUser(
      makeEvent({ claims: makeClaims({ exp: now + 600, nbf: now + 60 }) }),
      { ...AUTH_OPTIONS, nowSeconds: now }
    ).code,
    'TOKEN_NOT_ACTIVE'
  );

  // Wrong issuer
  assert.equal(
    extractAuthenticatedUser(
      makeEvent({
        claims: makeClaims({
          exp: now + 600,
          iss: 'https://cognito-idp.ap-south-1.amazonaws.com/ap-south-1_EvilPool',
        }),
      }),
      { ...AUTH_OPTIONS, nowSeconds: now }
    ).code,
    'INVALID_ISSUER'
  );

  // ID token instead of access token
  assert.equal(
    extractAuthenticatedUser(
      makeEvent({
        claims: makeClaims({ exp: now + 600, token_use: 'id' }),
      }),
      { ...AUTH_OPTIONS, nowSeconds: now }
    ).code,
    'INVALID_TOKEN_USE'
  );

  // Missing token_use claim
  const missingTokenUse = makeClaims({ exp: now + 600 });
  delete missingTokenUse.token_use;
  assert.equal(
    extractAuthenticatedUser(makeEvent({ claims: missingTokenUse }), {
      ...AUTH_OPTIONS,
      nowSeconds: now,
    }).code,
    'INVALID_TOKEN_USE'
  );

  // Wrong client_id -> 403 Forbidden
  const wrongClient = extractAuthenticatedUser(
    makeEvent({
      claims: makeClaims({ exp: now + 600, client_id: 'other-client-id' }),
    }),
    { ...AUTH_OPTIONS, nowSeconds: now }
  );
  assert.equal(wrongClient.ok, false);
  assert.equal(wrongClient.statusCode, 403);
  assert.equal(wrongClient.code, 'FORBIDDEN');

  // Valid access token with stringified exp (as HTTP API v2 delivers claims)
  const valid = extractAuthenticatedUser(
    makeEvent({
      claims: makeClaims({ sub: USER_A_SUB, exp: String(now + 600) }),
    }),
    { ...AUTH_OPTIONS, nowSeconds: now }
  );
  assert.equal(valid.ok, true);
  assert.equal(valid.user.userId, USER_A_SUB);
});

test('localJwtVerifier validates RS256 signatures and rejects invalid/expired/forged tokens', async () => {
  const issuer = createRsaTestIssuer();
  const otherIssuer = createRsaTestIssuer({ kid: 'test-rsa-key-1' });
  const verifier = createCognitoJwtVerifier({
    issuer: TEST_ISSUER,
    clientId: TEST_CLIENT_ID,
    jwksProvider: async () => issuer.jwks,
  });

  // Valid RS256 access token
  const validToken = issuer.signJwt({ sub: USER_A_SUB });
  const ok = await verifier({ Authorization: `Bearer ${validToken}` });
  assert.equal(ok.ok, true);
  assert.equal(ok.claims.sub, USER_A_SUB);

  // Missing header
  assert.equal((await verifier({})).code, 'UNAUTHORIZED');

  // Wrong scheme
  assert.equal((await verifier({ Authorization: `Basic ${validToken}` })).code, 'UNAUTHORIZED');

  // Malformed JWT
  assert.equal((await verifier({ Authorization: 'Bearer not-a-jwt' })).code, 'INVALID_TOKEN');

  // alg: none attack
  const noneToken = issuer.signJwt({ sub: USER_A_SUB }, { alg: 'none' });
  assert.equal((await verifier({ Authorization: `Bearer ${noneToken}` })).code, 'INVALID_TOKEN');

  // Unknown kid
  const badKidToken = issuer.signJwt({ sub: USER_A_SUB }, { kid: 'unknown-kid' });
  assert.equal((await verifier({ Authorization: `Bearer ${badKidToken}` })).code, 'INVALID_TOKEN');

  // Signed by wrong private key
  const forgedToken = otherIssuer.signJwt({ sub: USER_A_SUB });
  assert.equal((await verifier({ Authorization: `Bearer ${forgedToken}` })).code, 'INVALID_TOKEN');

  // Expired token
  const expiredToken = issuer.signJwt({
    sub: USER_A_SUB,
    exp: Math.floor(Date.now() / 1000) - 60,
  });
  assert.equal((await verifier({ Authorization: `Bearer ${expiredToken}` })).code, 'TOKEN_EXPIRED');

  // Wrong issuer
  const wrongIssuerToken = issuer.signJwt({
    sub: USER_A_SUB,
    iss: 'https://cognito-idp.ap-south-1.amazonaws.com/ap-south-1_WrongPool',
  });
  assert.equal((await verifier({ Authorization: `Bearer ${wrongIssuerToken}` })).code, 'INVALID_ISSUER');

  // ID token rejected
  const idToken = issuer.signJwt({
    sub: USER_A_SUB,
    token_use: 'id',
    aud: TEST_CLIENT_ID,
  });
  assert.equal((await verifier({ Authorization: `Bearer ${idToken}` })).code, 'INVALID_TOKEN_USE');

  // Wrong client_id -> 403
  const wrongClientToken = issuer.signJwt({
    sub: USER_A_SUB,
    client_id: 'unauthorized-app-client',
  });
  const wrongClientRes = await verifier({ Authorization: `Bearer ${wrongClientToken}` });
  assert.equal(wrongClientRes.ok, false);
  assert.equal(wrongClientRes.statusCode, 403);
});

test('Lambda handlers + DynamoDBDocumentClient store: public health, auth enforcement, CRUD, prefs, alerts, and validation', async () => {
  const mockDoc = createMockDynamoDocClient();
  const dynamoStore = createDynamoUserStore({
    docClient: mockDoc,
    tableName: 'FogGuardUserData',
  });

  const healthHandler = createHealthHandler(dynamoStore);
  const citiesHandler = createCitiesHandler(dynamoStore, AUTH_OPTIONS);
  const prefsHandler = createPreferencesHandler(dynamoStore, AUTH_OPTIONS);
  const alertsHandler = createAlertsHandler({
    storeOverride: dynamoStore,
    authOptions: AUTH_OPTIONS,
    weatherFetcher: async (coords) => {
      const [lat] = coords;
      if (Math.abs(lat - 31.634) < 0.1) {
        return {
          status: 'error',
          isLive: false,
          sourceLabel: 'Live Weather API Unavailable',
          errorMessage: 'Simulated Open-Meteo timeout',
          advisory: 'Unavailable',
        };
      }
      if (Math.abs(lat - 26.8467) < 0.1) {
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

  // 1. GET /health stays public without any JWT claims
  const healthRes = await healthHandler(makeEvent({ rawPath: '/health', claims: null }));
  assert.equal(healthRes.statusCode, 200);
  const healthBody = JSON.parse(healthRes.body);
  assert.equal(healthBody.status, 'ok');
  assert.equal(healthBody.storageBackend, 'dynamodb');

  // 2. Protected routes reject missing authorizer claims with 401
  assert.equal(
    (await citiesHandler(makeEvent({ method: 'GET', rawPath: '/cities', claims: null }))).statusCode,
    401
  );
  assert.equal(
    (await citiesHandler(makeEvent({ method: 'POST', rawPath: '/cities', claims: null, body: {} }))).statusCode,
    401
  );
  assert.equal(
    (await citiesHandler(makeEvent({ method: 'DELETE', rawPath: '/cities/delhi', pathParameters: { cityId: 'delhi' }, claims: null }))).statusCode,
    401
  );
  assert.equal(
    (await prefsHandler(makeEvent({ method: 'GET', rawPath: '/preferences', claims: null }))).statusCode,
    401
  );
  assert.equal(
    (await prefsHandler(makeEvent({ method: 'PUT', rawPath: '/preferences', claims: null, body: {} }))).statusCode,
    401
  );
  assert.equal(
    (await alertsHandler(makeEvent({ method: 'GET', rawPath: '/alerts', claims: null }))).statusCode,
    401
  );

  // 3. First GET /cities seeds the 4 default cities in DynamoDB under USER#<subA>
  const listRes1 = await citiesHandler(
    makeEvent({ method: 'GET', rawPath: '/cities' })
  );
  assert.equal(listRes1.statusCode, 200);
  const listBody1 = JSON.parse(listRes1.body);
  assert.equal(listBody1.count, 4);
  assert.equal(listBody1.userId, USER_A_SUB);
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
  assert.equal(alertsBody.userId, USER_A_SUB);
  const lucknowAlert = alertsBody.alerts.find((a) => a.city.cityId === 'lucknow');
  assert.equal(lucknowAlert.evaluation.severity, 'warning');
  const amritsarAlert = alertsBody.alerts.find((a) => a.city.cityId === 'amritsar');
  assert.equal(amritsarAlert.evaluation.severity, 'error');
  assert.equal(amritsarAlert.weather.status, 'error');

  // 9. DELETE /cities without cityId returns 400 (never treats "cities" as cityId)
  const delNoIdRes = await citiesHandler(
    makeEvent({ method: 'DELETE', rawPath: '/cities' })
  );
  assert.equal(delNoIdRes.statusCode, 400);
  assert.equal(JSON.parse(delNoIdRes.body).code, 'INVALID_CITY_ID');

  // 10. DELETE /cities/{cityId} deletes Amritsar, and 404s on second delete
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

test('Cross-user data isolation: DynamoDB records are strictly scoped to verified Cognito sub', async () => {
  const mockDoc = createMockDynamoDocClient();
  const dynamoStore = createDynamoUserStore({
    docClient: mockDoc,
    tableName: 'FogGuardUserData',
  });
  const citiesHandler = createCitiesHandler(dynamoStore, AUTH_OPTIONS);
  const prefsHandler = createPreferencesHandler(dynamoStore, AUTH_OPTIONS);
  const alertsHandler = createAlertsHandler({
    storeOverride: dynamoStore,
    authOptions: AUTH_OPTIONS,
    weatherFetcher: async () => ({
      status: 'live',
      isLive: true,
      visibility: '500 m',
      visibilityMeters: 500,
      temperature: '10°C',
      humidity: '80%',
      windSpeed: '6 km/h',
      fogRisk: 'Moderate',
    }),
  });

  const userAClaims = makeClaims({ sub: USER_A_SUB });
  const userBClaims = makeClaims({ sub: USER_B_SUB });

  // User A saves a private city and custom preferences
  const saveARes = await citiesHandler(
    makeEvent({
      method: 'POST',
      rawPath: '/cities',
      claims: userAClaims,
      body: {
        cityId: 'amritsar-private',
        city: 'Amritsar',
        state: 'Punjab',
        coordinates: [31.634, 74.8723],
      },
    })
  );
  assert.equal(saveARes.statusCode, 201);

  const prefsARes = await prefsHandler(
    makeEvent({
      method: 'PUT',
      rawPath: '/preferences',
      claims: userAClaims,
      body: {
        severeBelowMeters: 150,
        warningBelowMeters: 600,
        defaultFilter: 'severe',
        autoRefreshEnabled: false,
      },
    })
  );
  assert.equal(prefsARes.statusCode, 200);

  // User B attempts to spoof User A via header, query param, and body fields
  const spoofHeaders = { 'x-fogguard-client-id': USER_A_SUB };

  const listBRes = await citiesHandler(
    makeEvent({
      method: 'GET',
      rawPath: '/cities',
      claims: userBClaims,
      headers: spoofHeaders,
      queryStringParameters: { userId: USER_A_SUB, sub: USER_A_SUB },
    })
  );
  const listB = JSON.parse(listBRes.body);
  assert.equal(listB.userId, USER_B_SUB);
  assert.ok(!listB.cities.some((c) => c.cityId === 'amritsar-private'));

  const prefsBRes = await prefsHandler(
    makeEvent({
      method: 'GET',
      rawPath: '/preferences',
      claims: userBClaims,
      headers: spoofHeaders,
      queryStringParameters: { userId: USER_A_SUB },
    })
  );
  const prefsB = JSON.parse(prefsBRes.body);
  assert.equal(prefsB.userId, USER_B_SUB);
  assert.notEqual(prefsB.preferences.severeBelowMeters, 150);

  // User B cannot delete User A's city
  const delBRes = await citiesHandler(
    makeEvent({
      method: 'DELETE',
      rawPath: '/cities/amritsar-private',
      pathParameters: { cityId: 'amritsar-private' },
      claims: userBClaims,
      headers: spoofHeaders,
    })
  );
  assert.equal(delBRes.statusCode, 404);

  // User B writing a record with spoofed ownerSub/PK/userId writes strictly under USER_B_SUB
  const spoofWriteRes = await citiesHandler(
    makeEvent({
      method: 'POST',
      rawPath: '/cities',
      claims: userBClaims,
      headers: spoofHeaders,
      body: {
        cityId: 'jaipur-spoof',
        city: 'Jaipur',
        state: 'Rajasthan',
        coordinates: [26.9124, 75.7873],
        userId: USER_A_SUB,
        ownerSub: USER_A_SUB,
        sub: USER_A_SUB,
        PK: `USER#${USER_A_SUB}`,
        SK: 'CITY#amritsar-private',
      },
    })
  );
  assert.equal(spoofWriteRes.statusCode, 201);
  assert.equal(JSON.parse(spoofWriteRes.body).userId, USER_B_SUB);
  assert.ok(mockDoc.tableRows.has(`USER#${USER_B_SUB}||CITY#jaipur-spoof`));
  assert.ok(!mockDoc.tableRows.has(`USER#${USER_A_SUB}||CITY#jaipur-spoof`));
  assert.ok(mockDoc.tableRows.has(`USER#${USER_A_SUB}||CITY#amritsar-private`));

  // Alerts for User B only include User B's cities and preferences
  const alertsBRes = await alertsHandler(
    makeEvent({
      method: 'GET',
      rawPath: '/alerts',
      claims: userBClaims,
      headers: spoofHeaders,
    })
  );
  const alertsB = JSON.parse(alertsBRes.body);
  assert.equal(alertsB.userId, USER_B_SUB);
  assert.ok(!alertsB.alerts.some((a) => a.city.cityId === 'amritsar-private'));
  assert.notEqual(alertsB.preferences.severeBelowMeters, 150);

  // A corrupted item with a mismatched ownerSub inside USER_B partition is ignored
  mockDoc.tableRows.set(`USER#${USER_B_SUB}||CITY#corrupt-row`, {
    PK: `USER#${USER_B_SUB}`,
    SK: 'CITY#corrupt-row',
    entityType: 'CITY',
    ownerSub: USER_A_SUB,
    cityId: 'corrupt-row',
    city: 'Hidden',
    state: 'Test',
    coordinates: [20, 75],
  });
  const listBRes2 = await citiesHandler(
    makeEvent({ method: 'GET', rawPath: '/cities', claims: userBClaims })
  );
  assert.ok(!JSON.parse(listBRes2.body).cities.some((c) => c.cityId === 'corrupt-row'));
});

test('Lambda handlers return 500 DATABASE_ERROR when DynamoDB fails', async () => {
  const failingDoc = createMockDynamoDocClient({ shouldFail: true });
  const failingStore = createDynamoUserStore({ docClient: failingDoc });
  const citiesHandler = createCitiesHandler(failingStore, AUTH_OPTIONS);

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

test('Pure Node.js local-server HTTP endpoints enforce RS256 JWT auth, CORS, and cross-user isolation', async (t) => {
  const tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), 'fogguard-dev-'));
  const tmpStoreFile = path.join(tmpDir, 'dev-store.json');
  const devStore = createDevJsonStore(tmpStoreFile);
  const rsaIssuer = createRsaTestIssuer();
  const verifyBearerToken = createCognitoJwtVerifier({
    issuer: TEST_ISSUER,
    clientId: TEST_CLIENT_ID,
    jwksProvider: async () => rsaIssuer.jwks,
  });

  const server = createLocalServer({
    storeOverride: devStore,
    verifyBearerToken,
    authOptions: AUTH_OPTIONS,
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

  const tokenA = rsaIssuer.signJwt({ sub: USER_A_SUB });
  const tokenB = rsaIssuer.signJwt({ sub: USER_B_SUB });
  const expiredToken = rsaIssuer.signJwt({
    sub: USER_A_SUB,
    exp: Math.floor(Date.now() / 1000) - 30,
  });

  const headersA = {
    'Content-Type': 'application/json',
    Authorization: `Bearer ${tokenA}`,
  };
  const headersB = {
    'Content-Type': 'application/json',
    Authorization: `Bearer ${tokenB}`,
    'X-FogGuard-Client-Id': USER_A_SUB,
  };

  t.after(async () => {
    await new Promise((resolve) => server.close(resolve));
    await fs.rm(tmpDir, { recursive: true, force: true });
  });

  // Public health endpoint works without token
  const health = await fetch(`${baseUrl}/health`);
  assert.equal(health.status, 200);
  const healthJson = await health.json();
  assert.equal(healthJson.storageBackend, 'dev-json-file');

  // CORS preflight permits Authorization header
  const preflight = await fetch(`${baseUrl}/cities`, { method: 'OPTIONS' });
  assert.equal(preflight.status, 204);
  assert.match(
    preflight.headers.get('access-control-allow-headers') || '',
    /Authorization/i
  );

  // Missing, invalid, and expired tokens return 401 on protected routes
  assert.equal((await fetch(`${baseUrl}/cities`)).status, 401);
  assert.equal(
    (await fetch(`${baseUrl}/cities`, { headers: { Authorization: 'Bearer bad.jwt.token' } })).status,
    401
  );
  assert.equal(
    (await fetch(`${baseUrl}/preferences`, { headers: { Authorization: `Bearer ${expiredToken}` } })).status,
    401
  );
  assert.equal((await fetch(`${baseUrl}/alerts`)).status, 401);

  // User A CRUD + preferences + alerts
  const postCity = await fetch(`${baseUrl}/cities`, {
    method: 'POST',
    headers: headersA,
    body: JSON.stringify({
      cityId: 'shimla',
      city: 'Shimla',
      state: 'Himachal Pradesh',
      coordinates: [31.1048, 77.1734],
    }),
  });
  assert.equal(postCity.status, 201);

  const listCities = await fetch(`${baseUrl}/cities`, { headers: headersA });
  assert.equal(listCities.status, 200);
  const listCitiesJson = await listCities.json();
  assert.equal(listCitiesJson.userId, USER_A_SUB);
  assert.equal(listCitiesJson.count, 5);
  assert.ok(listCitiesJson.cities.some((c) => c.cityId === 'shimla'));

  // Cross-user isolation over HTTP (even with spoofed X-FogGuard-Client-Id)
  const listCitiesB = await fetch(`${baseUrl}/cities`, { headers: headersB });
  assert.equal(listCitiesB.status, 200);
  const listCitiesBJson = await listCitiesB.json();
  assert.equal(listCitiesBJson.userId, USER_B_SUB);
  assert.ok(!listCitiesBJson.cities.some((c) => c.cityId === 'shimla'));

  const deleteByB = await fetch(`${baseUrl}/cities/shimla`, {
    method: 'DELETE',
    headers: headersB,
  });
  assert.equal(deleteByB.status, 404);

  const putPrefs = await fetch(`${baseUrl}/preferences`, {
    method: 'PUT',
    headers: headersA,
    body: JSON.stringify({
      severeBelowMeters: 400,
      warningBelowMeters: 1200,
      defaultFilter: 'warning',
      autoRefreshEnabled: true,
    }),
  });
  assert.equal(putPrefs.status, 200);

  const getPrefs = await fetch(`${baseUrl}/preferences`, { headers: headersA });
  assert.equal(getPrefs.status, 200);
  const getPrefsJson = await getPrefs.json();
  assert.equal(getPrefsJson.preferences.severeBelowMeters, 400);

  const getAlerts = await fetch(`${baseUrl}/alerts`, { headers: headersA });
  assert.equal(getAlerts.status, 200);
  const getAlertsJson = await getAlerts.json();
  assert.equal(getAlertsJson.count, 5);
  assert.equal(getAlertsJson.alerts[0].evaluation.severity, 'warning');

  const delCity = await fetch(`${baseUrl}/cities/shimla`, {
    method: 'DELETE',
    headers: headersA,
  });
  assert.equal(delCity.status, 200);

  const listAfterDel = await fetch(`${baseUrl}/cities`, { headers: headersA });
  const listAfterDelJson = await listAfterDel.json();
  assert.equal(listAfterDelJson.count, 4);
  assert.ok(!listAfterDelJson.cities.some((c) => c.cityId === 'shimla'));
});
