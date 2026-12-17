/*
  Lambda Handler: GET /alerts
  - Loads the client's saved cities and alert preferences from DynamoDB (or dev store).
  - Fetches live Open-Meteo readings in parallel via weatherFetcher.mjs.
  - Evaluates prototype fog alerts using shared/fogLogic.js.
*/

import { evaluateVisibilityAlert } from '../shared/fogLogic.js';
import {
  errorResponse,
  getClientId,
  jsonResponse,
} from '../lib/response.mjs';
import { getUserStore } from '../lib/storeProvider.mjs';
import { fetchWeatherForCoordinates } from '../lib/weatherFetcher.mjs';

function getHttpMethod(event) {
  return (
    event?.requestContext?.http?.method ||
    event?.httpMethod ||
    'GET'
  ).toUpperCase();
}

export function createAlertsHandler({
  storeOverride = null,
  weatherFetcher = fetchWeatherForCoordinates,
} = {}) {
  return async function handler(event) {
    const method = getHttpMethod(event);

    if (method === 'OPTIONS') {
      return jsonResponse(204, null);
    }

    if (method !== 'GET') {
      return errorResponse(
        405,
        `Method ${method} is not allowed on /alerts.`,
        'METHOD_NOT_ALLOWED'
      );
    }

    const clientId = getClientId(event);
    if (!clientId) {
      return errorResponse(
        400,
        'Missing or invalid X-FogGuard-Client-Id header (expected 8–64 alphanumeric, hyphen, or underscore characters).',
        'INVALID_CLIENT_ID'
      );
    }

    const forceRefresh =
      String(event?.queryStringParameters?.refresh || '').toLowerCase() ===
      'true';

    const store = getUserStore(storeOverride);

    let cities;
    let preferences;
    let seededDefaultsReadOnly = false;

    try {
      const result = await store.readCitiesAndPreferences(clientId);
      cities = result.cities;
      preferences = result.preferences;
      seededDefaultsReadOnly = result.seededDefaultsReadOnly;
    } catch (error) {
      console.error('[alerts.handler] Database error:', error);
      return errorResponse(
        500,
        'Database operation failed while loading cities and alert preferences.',
        'DATABASE_ERROR'
      );
    }

    const checkedAtIso = new Date().toISOString();

    const evaluatedAlerts = await Promise.all(
      cities.map(async (city) => {
        let weather;
        try {
          weather = await weatherFetcher(city.coordinates, { forceRefresh });
        } catch (error) {
          console.error(
            `[alerts.handler] Weather fetch failed for ${city.cityId}:`,
            error
          );
          weather = {
            status: 'error',
            isLive: false,
            sourceLabel: 'Live Weather API Unavailable',
            errorMessage:
              'Unable to fetch live weather from Open-Meteo right now.',
            advisory:
              'Live readings could not be retrieved. FogGuard never displays fabricated weather numbers.',
          };
        }

        const evaluation = evaluateVisibilityAlert(weather, {
          thresholds: {
            severeBelowMeters: preferences.severeBelowMeters,
            warningBelowMeters: preferences.warningBelowMeters,
          },
        });

        return {
          city,
          weather,
          checkedAtIso,
          evaluation,
        };
      })
    );

    evaluatedAlerts.sort((a, b) => b.evaluation.rank - a.evaluation.rank);

    return jsonResponse(200, {
      clientId,
      storageBackend: store.storageBackend,
      seededDefaultsReadOnly,
      checkedAtIso,
      preferences,
      count: evaluatedAlerts.length,
      alerts: evaluatedAlerts,
    });
  };
}

export const handler = createAlertsHandler();
