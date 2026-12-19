/*
  Local Cognito JWT Verifier (for backend/local-server.mjs ONLY)
  - Simulates AWS API Gateway HTTP API v2's JWT Authorizer locally using
    Node's built-in `node:crypto` (zero external dependencies).
  - Verifies RS256 signature against the Cognito User Pool's public JWKS,
    plus issuer, expiry, nbf, token_use === 'access', client_id/aud, and sub.
  - Never used inside AWS Lambda (Lambda relies on API Gateway's authorizer).
*/

import crypto from 'node:crypto';
import { extractBearerToken } from './auth.mjs';

const SUB_PATTERN = /^[a-zA-Z0-9._:-]{1,128}$/;

function base64UrlDecode(segment) {
  const normalized = String(segment).replace(/-/g, '+').replace(/_/g, '/');
  const padding = normalized.length % 4 === 0 ? '' : '='.repeat(4 - (normalized.length % 4));
  return Buffer.from(normalized + padding, 'base64');
}

function parseJsonSegment(segment) {
  try {
    return JSON.parse(base64UrlDecode(segment).toString('utf8'));
  } catch {
    return null;
  }
}

function resolveCognitoSettings(env = process.env) {
  const region = String(
    env.COGNITO_REGION || env.VITE_COGNITO_REGION || env.AWS_REGION || ''
  ).trim();
  const userPoolId = String(
    env.COGNITO_USER_POOL_ID || env.VITE_COGNITO_USER_POOL_ID || ''
  ).trim();
  const clientId = String(
    env.COGNITO_USER_POOL_CLIENT_ID || env.VITE_COGNITO_USER_POOL_CLIENT_ID || ''
  ).trim();

  if (!region || !userPoolId || !clientId) {
    return null;
  }

  return {
    region,
    userPoolId,
    clientId,
    issuer: `https://cognito-idp.${region}.amazonaws.com/${userPoolId}`,
  };
}

export function createCognitoJwtVerifier({
  issuer,
  clientId,
  jwksProvider = null,
  nowProvider = () => Math.floor(Date.now() / 1000),
} = {}) {
  let cachedKeys = null;
  let lastFetchMs = 0;
  const JWKS_TTL_MS = 60 * 60 * 1000;

  async function loadJwks(forceRefresh = false) {
    const nowMs = Date.now();
    if (!forceRefresh && cachedKeys && nowMs - lastFetchMs < JWKS_TTL_MS) {
      return cachedKeys;
    }

    if (typeof jwksProvider === 'function') {
      const provided = await jwksProvider();
      cachedKeys = Array.isArray(provided?.keys) ? provided.keys : [];
      lastFetchMs = nowMs;
      return cachedKeys;
    }

    const response = await fetch(`${issuer}/.well-known/jwks.json`);
    if (!response.ok) {
      throw new Error(`Failed to fetch Cognito JWKS (HTTP ${response.status}).`);
    }
    const payload = await response.json();
    cachedKeys = Array.isArray(payload?.keys) ? payload.keys : [];
    lastFetchMs = nowMs;
    return cachedKeys;
  }

  async function findKeyByKid(kid) {
    let keys = await loadJwks(false);
    let jwk = keys.find((k) => k.kid === kid && k.kty === 'RSA');
    if (!jwk) {
      keys = await loadJwks(true);
      jwk = keys.find((k) => k.kid === kid && k.kty === 'RSA');
    }
    return jwk || null;
  }

  return async function verifyBearerToken(headers = {}) {
    if (!issuer || !clientId) {
      return {
        ok: false,
        statusCode: 401,
        code: 'UNAUTHORIZED',
        error: 'Cognito JWT verification is not configured on the local server.',
      };
    }

    const token = extractBearerToken(headers);
    if (!token) {
      return {
        ok: false,
        statusCode: 401,
        code: 'UNAUTHORIZED',
        error: 'Authentication required. Provide a valid Bearer access token.',
      };
    }

    const parts = token.split('.');
    if (parts.length !== 3) {
      return {
        ok: false,
        statusCode: 401,
        code: 'INVALID_TOKEN',
        error: 'Invalid access token format.',
      };
    }

    const [headerB64, payloadB64, signatureB64] = parts;
    const header = parseJsonSegment(headerB64);
    const claims = parseJsonSegment(payloadB64);

    if (!header || !claims || header.alg !== 'RS256' || typeof header.kid !== 'string') {
      return {
        ok: false,
        statusCode: 401,
        code: 'INVALID_TOKEN',
        error: 'Invalid access token.',
      };
    }

    let jwk;
    try {
      jwk = await findKeyByKid(header.kid);
    } catch {
      return {
        ok: false,
        statusCode: 401,
        code: 'AUTH_VERIFICATION_FAILED',
        error: 'Unable to verify access token signing keys.',
      };
    }

    if (!jwk) {
      return {
        ok: false,
        statusCode: 401,
        code: 'INVALID_TOKEN',
        error: 'Access token signing key was not recognized.',
      };
    }

    let signatureValid;
    try {
      const publicKey = crypto.createPublicKey({ key: jwk, format: 'jwk' });
      const verifier = crypto.createVerify('RSA-SHA256');
      verifier.update(`${headerB64}.${payloadB64}`);
      verifier.end();
      signatureValid = verifier.verify(publicKey, base64UrlDecode(signatureB64));
    } catch {
      signatureValid = false;
    }

    if (!signatureValid) {
      return {
        ok: false,
        statusCode: 401,
        code: 'INVALID_TOKEN',
        error: 'Access token signature verification failed.',
      };
    }

    const nowSeconds = nowProvider();
    const exp = Number(claims.exp);
    if (!Number.isFinite(exp) || exp <= nowSeconds) {
      return {
        ok: false,
        statusCode: 401,
        code: 'TOKEN_EXPIRED',
        error: 'Your session has expired. Please sign in again.',
      };
    }

    if (claims.nbf !== undefined) {
      const nbf = Number(claims.nbf);
      if (!Number.isFinite(nbf) || nbf > nowSeconds) {
        return {
          ok: false,
          statusCode: 401,
          code: 'TOKEN_NOT_ACTIVE',
          error: 'The provided token is not active yet.',
        };
      }
    }

    if (String(claims.iss || '').replace(/\/+$/, '') !== issuer.replace(/\/+$/, '')) {
      return {
        ok: false,
        statusCode: 401,
        code: 'INVALID_ISSUER',
        error: 'Invalid token issuer.',
      };
    }

    if (claims.token_use !== 'access') {
      return {
        ok: false,
        statusCode: 401,
        code: 'INVALID_TOKEN_USE',
        error: 'A valid Cognito access token is required.',
      };
    }

    const matchesClient =
      claims.client_id === clientId ||
      claims.aud === clientId ||
      (Array.isArray(claims.aud) && claims.aud.includes(clientId));

    if (!matchesClient) {
      return {
        ok: false,
        statusCode: 403,
        code: 'FORBIDDEN',
        error: 'You do not have permission to access this resource.',
      };
    }

    const sub = typeof claims.sub === 'string' ? claims.sub.trim() : '';
    if (!sub || !SUB_PATTERN.test(sub)) {
      return {
        ok: false,
        statusCode: 401,
        code: 'UNAUTHORIZED',
        error: 'Invalid or missing authenticated user identity.',
      };
    }

    return { ok: true, claims };
  };
}

export function createDefaultLocalJwtVerifier(env = process.env) {
  const settings = resolveCognitoSettings(env);
  if (!settings) {
    return createCognitoJwtVerifier({});
  }
  return createCognitoJwtVerifier({
    issuer: settings.issuer,
    clientId: settings.clientId,
  });
}
