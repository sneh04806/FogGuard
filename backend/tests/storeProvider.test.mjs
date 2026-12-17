import test from 'node:test';
import assert from 'node:assert/strict';
import { getUserStore } from '../src/lib/storeProvider.mjs';
import { jsonResponse, parseJsonBody } from '../src/lib/response.mjs';
import { validateCityPayload, validatePreferencesPayload } from '../src/lib/validators.mjs';

test('storeProvider always chooses DynamoDB inside AWS Lambda', () => {
  const prevLambda = process.env.AWS_LAMBDA_FUNCTION_NAME;
  const prevDev = process.env.FOGGUARD_DEV_STORAGE;

  try {
    // Even if FOGGUARD_DEV_STORAGE=json is set, AWS Lambda must use DynamoDB
    process.env.AWS_LAMBDA_FUNCTION_NAME = 'FogGuardCitiesFunction';
    process.env.FOGGUARD_DEV_STORAGE = 'json';
    assert.equal(getUserStore().storageBackend, 'dynamodb');

    // Without Lambda and without FOGGUARD_DEV_STORAGE=json, defaults to DynamoDB
    delete process.env.AWS_LAMBDA_FUNCTION_NAME;
    delete process.env.FOGGUARD_DEV_STORAGE;
    assert.equal(getUserStore().storageBackend, 'dynamodb');

    // Only local dev mode outside Lambda selects dev-json-file
    process.env.FOGGUARD_DEV_STORAGE = 'json';
    assert.equal(getUserStore().storageBackend, 'dev-json-file');
  } finally {
    if (prevLambda === undefined) delete process.env.AWS_LAMBDA_FUNCTION_NAME;
    else process.env.AWS_LAMBDA_FUNCTION_NAME = prevLambda;

    if (prevDev === undefined) delete process.env.FOGGUARD_DEV_STORAGE;
    else process.env.FOGGUARD_DEV_STORAGE = prevDev;
  }
});

test('response helpers handle 204 empty body and base64 JSON payloads', () => {
  const noContent = jsonResponse(204, null);
  assert.equal(noContent.statusCode, 204);
  assert.equal(noContent.body, '');

  const encoded = Buffer.from(JSON.stringify({ city: 'Pune' }), 'utf8').toString('base64');
  const parsed = parseJsonBody({ body: encoded, isBase64Encoded: true });
  assert.deepEqual(parsed, { city: 'Pune' });
});

test('validators generate clean cityId fallback and enforce threshold bounds', () => {
  const slugged = validateCityPayload({
    city: 'Navi Mumbai',
    state: 'Maharashtra',
    coordinates: [19.033, 73.0297],
  });
  assert.equal(slugged.ok, true);
  assert.equal(slugged.value.cityId, 'navi-mumbai-maharashtra');

  const outOfRangePrefs = validatePreferencesPayload({
    severeBelowMeters: 20,
    warningBelowMeters: 1000,
  });
  assert.equal(outOfRangePrefs.ok, false);
});
