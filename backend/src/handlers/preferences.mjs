/*
  Lambda Handler: /preferences (Protected by Cognito JWT Authorizer)
  - GET /preferences
  - PUT /preferences
*/

import { extractAuthenticatedUser } from '../lib/auth.mjs';
import {
  errorResponse,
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

export function createPreferencesHandler(storeOverride = null, authOptions = {}) {
  return async function handler(event) {
    const method = getHttpMethod(event);

    if (method === 'OPTIONS') {
      return jsonResponse(204, null);
    }

    const auth = extractAuthenticatedUser(event, authOptions);
    if (!auth.ok) {
      return errorResponse(auth.statusCode, auth.error, auth.code);
    }

    const { userId } = auth.user;
    const store = getUserStore(storeOverride);

    try {
      if (method === 'GET') {
        const preferences = await store.getPreferences(userId);
        return jsonResponse(200, {
          userId,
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

        // Ignore any client-supplied userId/clientId/ownerSub; scope strictly to verified sub.
        const preferences = await store.savePreferences(
          userId,
          validation.value
        );
        return jsonResponse(200, {
          userId,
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
      console.error(
        '[preferences.handler] Database error:',
        error?.name || 'Error',
        error?.message || ''
      );
      return errorResponse(
        500,
        'Database operation failed while processing alert preferences.',
        'DATABASE_ERROR'
      );
    }
  };
}

export const handler = createPreferencesHandler();
