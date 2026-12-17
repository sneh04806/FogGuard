/*
  Lambda Handler: /preferences
  - GET /preferences
  - PUT /preferences
*/

import {
  errorResponse,
  getClientId,
  jsonResponse,
  parseJsonBody,
} from '../lib/response.mjs';
import { getUserStore } from '../lib/storeProvider.mjs';
import { validatePreferencesPayload } from '../lib/validators.mjs';

function getHttpMethod(event) {
  return (
    event?.requestContext?.http?.method ||
    event?.httpMethod ||
    'GET'
  ).toUpperCase();
}

export function createPreferencesHandler(storeOverride = null) {
  return async function handler(event) {
    const method = getHttpMethod(event);

    if (method === 'OPTIONS') {
      return jsonResponse(204, null);
    }

    const clientId = getClientId(event);
    if (!clientId) {
      return errorResponse(
        400,
        'Missing or invalid X-FogGuard-Client-Id header (expected 8–64 alphanumeric, hyphen, or underscore characters).',
        'INVALID_CLIENT_ID'
      );
    }

    const store = getUserStore(storeOverride);

    try {
      if (method === 'GET') {
        const preferences = await store.getPreferences(clientId);
        return jsonResponse(200, {
          clientId,
          storageBackend: store.storageBackend,
          preferences,
        });
      }

      if (method === 'PUT') {
        const body = parseJsonBody(event);
        if (!body) {
          return errorResponse(
            400,
            'Request body must be valid JSON.',
            'INVALID_JSON'
          );
        }

        const validation = validatePreferencesPayload(body);
        if (!validation.ok) {
          return errorResponse(400, validation.error, 'INVALID_PREFERENCES');
        }

        const preferences = await store.savePreferences(
          clientId,
          validation.value
        );
        return jsonResponse(200, {
          clientId,
          storageBackend: store.storageBackend,
          preferences,
        });
      }

      return errorResponse(
        405,
        `Method ${method} is not allowed on /preferences.`,
        'METHOD_NOT_ALLOWED'
      );
    } catch (error) {
      console.error('[preferences.handler] Database error:', error);
      return errorResponse(
        500,
        'Database operation failed while processing alert preferences.',
        'DATABASE_ERROR'
      );
    }
  };
}

export const handler = createPreferencesHandler();
