/*
  Pure Node.js Local API Runner for FogGuard Backend
  - Simulates AWS API Gateway HTTP API v2 locally without AWS CLI, SAM CLI, or Docker.
  - Dispatches directly to the exact Lambda handlers in src/handlers/.
  - Uses DynamoDB if DYNAMODB_ENDPOINT is set; otherwise defaults to the
    development-only local JSON file store (NOT DynamoDB).
*/

import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createHealthHandler } from './src/handlers/health.mjs';
import { createCitiesHandler } from './src/handlers/cities.mjs';
import { createPreferencesHandler } from './src/handlers/preferences.mjs';
import { createAlertsHandler } from './src/handlers/alerts.mjs';
import { createDefaultLocalJwtVerifier } from './src/lib/localJwtVerifier.mjs';
import { errorResponse } from './src/lib/response.mjs';

const DEFAULT_PORT = Number(process.env.PORT || 3001);

const CORS_HEADERS = {
  'Access-Control-Allow-Origin': process.env.ALLOWED_ORIGIN || '*',
  'Access-Control-Allow-Headers': 'Content-Type,Authorization',
  'Access-Control-Allow-Methods': 'GET,POST,PUT,DELETE,OPTIONS',
};

function readRequestBody(req) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    req.on('data', (chunk) => chunks.push(chunk));
    req.on('end', () => resolve(Buffer.concat(chunks).toString('utf8')));
    req.on('error', reject);
  });
}

function buildApiGatewayEvent(req, url, bodyText, jwtClaims = null) {
  const queryStringParameters = {};
  for (const [key, value] of url.searchParams.entries()) {
    queryStringParameters[key] = value;
  }

  return {
    version: '2.0',
    rawPath: url.pathname,
    rawQueryString: url.search.replace(/^\?/, ''),
    headers: req.headers,
    queryStringParameters,
    pathParameters: {},
    requestContext: {
      http: {
        method: req.method || 'GET',
        path: url.pathname,
      },
      ...(jwtClaims
        ? {
            authorizer: {
              jwt: {
                claims: jwtClaims,
              },
            },
          }
        : {}),
    },
    body: bodyText || null,
    isBase64Encoded: false,
  };
}

export function createLocalServer({
  storeOverride = null,
  weatherFetcher = undefined,
  verifyBearerToken = createDefaultLocalJwtVerifier(),
  authOptions = {},
} = {}) {
  const healthHandler = createHealthHandler(storeOverride);
  const citiesHandler = createCitiesHandler(storeOverride, authOptions);
  const preferencesHandler = createPreferencesHandler(storeOverride, authOptions);
  const alertsHandler = createAlertsHandler({
    storeOverride,
    ...(weatherFetcher ? { weatherFetcher } : {}),
    authOptions,
  });

  return http.createServer(async (req, res) => {
    try {
      const url = new URL(
        req.url || '/',
        `http://${req.headers.host || '127.0.0.1'}`
      );
      const pathname = url.pathname.replace(/\/+$/, '') || '/';

      if (req.method === 'OPTIONS') {
        res.writeHead(204, CORS_HEADERS);
        res.end('');
        return;
      }

      const bodyText =
        req.method === 'POST' || req.method === 'PUT' || req.method === 'PATCH'
          ? await readRequestBody(req)
          : '';

      const isPublicRoute = pathname === '/health';
      let jwtClaims = null;

      if (!isPublicRoute) {
        const isKnownProtectedRoute =
          pathname === '/cities' ||
          pathname.startsWith('/cities/') ||
          pathname === '/preferences' ||
          pathname === '/alerts';

        if (!isKnownProtectedRoute) {
          const notFound = errorResponse(
            404,
            `Route ${req.method} ${pathname} not found.`,
            'NOT_FOUND'
          );
          res.writeHead(notFound.statusCode, notFound.headers);
          res.end(notFound.body);
          return;
        }

        const authResult = await verifyBearerToken(req.headers);
        if (!authResult?.ok) {
          const unauthorized = errorResponse(
            authResult?.statusCode || 401,
            authResult?.error || 'Authentication required.',
            authResult?.code || 'UNAUTHORIZED'
          );
          res.writeHead(unauthorized.statusCode, unauthorized.headers);
          res.end(unauthorized.body);
          return;
        }
        jwtClaims = authResult.claims;
      }

      const event = buildApiGatewayEvent(req, url, bodyText, jwtClaims);
      let lambdaResult;

      if (pathname === '/health') {
        lambdaResult = await healthHandler(event);
      } else if (pathname === '/cities') {
        lambdaResult = await citiesHandler(event);
      } else if (pathname.startsWith('/cities/')) {
        const cityId = pathname.slice('/cities/'.length);
        event.pathParameters = { cityId };
        lambdaResult = await citiesHandler(event);
      } else if (pathname === '/preferences') {
        lambdaResult = await preferencesHandler(event);
      } else if (pathname === '/alerts') {
        lambdaResult = await alertsHandler(event);
      }

      res.writeHead(lambdaResult.statusCode || 200, lambdaResult.headers || {});
      res.end(lambdaResult.body ?? '');
    } catch (error) {
      console.error(
        '[local-server] Unexpected error:',
        error?.name || 'Error',
        error?.message || ''
      );
      res.writeHead(500, { 'Content-Type': 'application/json' });
      res.end(
        JSON.stringify({
          error: 'Internal local server error.',
          code: 'INTERNAL_ERROR',
        })
      );
    }
  });
}

// Run when executed directly (`node local-server.mjs`)
const isDirectRun =
  Boolean(process.argv[1]) &&
  path.resolve(process.argv[1]).toLowerCase() ===
    path.resolve(fileURLToPath(import.meta.url)).toLowerCase();

if (isDirectRun) {
  if (!process.env.DYNAMODB_ENDPOINT && !process.env.FOGGUARD_DEV_STORAGE) {
    process.env.FOGGUARD_DEV_STORAGE = 'json';
  }

  const server = createLocalServer();
  server.listen(DEFAULT_PORT, '127.0.0.1', () => {
    const modeNote =
      process.env.FOGGUARD_DEV_STORAGE === 'json'
        ? 'Development-only JSON file store (backend/local-data/dev-store.json) — NOT DynamoDB'
        : `DynamoDB endpoint: ${process.env.DYNAMODB_ENDPOINT || 'AWS DynamoDB'}`;

    console.log(`\nFogGuard Local API Runner listening on http://127.0.0.1:${DEFAULT_PORT}`);
    console.log(`Storage mode: ${modeNote}`);
    console.log('Routes: GET /health, GET|POST /cities, DELETE /cities/{cityId}, GET|PUT /preferences, GET /alerts\n');
  });
}
