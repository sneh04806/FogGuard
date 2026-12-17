/*
  Lambda Handler: /cities
  - GET /cities
  - POST /cities
  - DELETE /cities/{cityId}
*/

import {
  errorResponse,
  getClientId,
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

export function createCitiesHandler(storeOverride = null) {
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
        const cities = await store.listCities(clientId);
        return jsonResponse(200, {
          clientId,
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

        const savedCity = await store.saveCity(clientId, validation.value);
        return jsonResponse(201, {
          clientId,
          storageBackend: store.storageBackend,
          city: savedCity,
        });
      }

      if (method === 'DELETE') {
        const rawCityId =
          event?.pathParameters?.cityId ||
          event?.rawPath?.split('/').filter(Boolean).pop() ||
          '';
        const cityId = validateCityId(rawCityId);

        if (!cityId) {
          return errorResponse(
            400,
            'Missing or invalid cityId path parameter.',
            'INVALID_CITY_ID'
          );
        }

        const deleted = await store.deleteCity(clientId, cityId);
        if (!deleted) {
          return errorResponse(
            404,
            `City "${cityId}" was not found for this client.`,
            'CITY_NOT_FOUND'
          );
        }

        return jsonResponse(200, {
          clientId,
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
      console.error('[cities.handler] Database error:', error);
      return errorResponse(
        500,
        'Database operation failed while processing saved cities.',
        'DATABASE_ERROR'
      );
    }
  };
}

export const handler = createCitiesHandler();
