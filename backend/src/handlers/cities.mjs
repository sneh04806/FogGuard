/*
  Lambda Handler: /cities (Protected by Cognito JWT Authorizer)
  - GET /cities
  - POST /cities
  - DELETE /cities/{cityId}
*/

import { extractAuthenticatedUser } from '../lib/auth.mjs';
import {
  errorResponse,
  jsonResponse,
  parseJsonBody,
} from '../lib/response.mjs';
import { getUserStore } from '../lib/storeProvider.mjs';
import { validateCityId, validateCityPayload } from '../lib/validators.mjs';

function getHttpMethod(event) {
  return (
    event?.requestContext?.http?.method ||
    event?.httpMethod ||
    'GET'
  ).toUpperCase();
}

export function createCitiesHandler(storeOverride = null, authOptions = {}) {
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
        const cities = await store.listCities(userId);
        return jsonResponse(200, {
          userId,
          storageBackend: store.storageBackend,
          count: cities.length,
          cities,
        });
      }

      if (method === 'POST') {
        const body = parseJsonBody(event);
        if (!body) {
          return errorResponse(
            400,
            'Request body must be valid JSON.',
            'INVALID_JSON'
          );
        }

        const validation = validateCityPayload(body);
        if (!validation.ok) {
          return errorResponse(400, validation.error, 'INVALID_CITY_DATA');
        }

        // Ignore any client-supplied userId/clientId/ownerSub; scope strictly to verified sub.
        const savedCity = await store.saveCity(userId, validation.value);
        return jsonResponse(201, {
          userId,
          storageBackend: store.storageBackend,
          city: savedCity,
        });
      }

      if (method === 'DELETE') {
        const rawCityId =
          event?.pathParameters?.cityId ||
          (event?.rawPath?.startsWith('/cities/')
            ? event.rawPath.slice('/cities/'.length)
            : '');
        const cityId = validateCityId(rawCityId);

        if (!cityId) {
          return errorResponse(
            400,
            'Missing or invalid cityId path parameter.',
            'INVALID_CITY_ID'
          );
        }

        const deleted = await store.deleteCity(userId, cityId);
        if (!deleted) {
          return errorResponse(
            404,
            `City "${cityId}" was not found for this account.`,
            'CITY_NOT_FOUND'
          );
        }

        return jsonResponse(200, {
          userId,
          storageBackend: store.storageBackend,
          deletedCityId: cityId,
        });
      }

      return errorResponse(
        405,
        `Method ${method} is not allowed on /cities.`,
        'METHOD_NOT_ALLOWED'
      );
    } catch (error) {
      console.error(
        '[cities.handler] Database error:',
        error?.name || 'Error',
        error?.message || ''
      );
      return errorResponse(
        500,
        'Database operation failed while processing saved cities.',
        'DATABASE_ERROR'
      );
    }
  };
}

export const handler = createCitiesHandler();
