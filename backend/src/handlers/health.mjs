/*
  Lambda Handler: GET /health
*/

import { getTableName } from '../lib/dynamoClient.mjs';
import { jsonResponse } from '../lib/response.mjs';
import { getUserStore } from '../lib/storeProvider.mjs';

export function createHealthHandler(storeOverride = null) {
  return async function handler(event) {
    const method = (
      event?.requestContext?.http?.method ||
      event?.httpMethod ||
      'GET'
    ).toUpperCase();

    if (method === 'OPTIONS') {
      return jsonResponse(204, null);
    }

    const store = getUserStore(storeOverride);
    const isDynamo = store.storageBackend === 'dynamodb';

    return jsonResponse(200, {
      status: 'ok',
      service: 'fogguard-backend',
      storageBackend: store.storageBackend,
      storageNote: isDynamo
        ? 'Connected to Amazon DynamoDB client'
        : 'Local development JSON file store ONLY (not DynamoDB)',
      tableName: isDynamo ? getTableName() : null,
      timestamp: new Date().toISOString(),
    });
  };
}

export const handler = createHealthHandler();
