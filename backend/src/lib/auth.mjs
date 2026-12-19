/*
  Backend Cognito Authorization Helper (API Gateway HTTP API v2)
  - Extracts the verified, immutable Cognito user `sub` strictly from
    `event.requestContext.authorizer.jwt.claims` populated by the API Gateway
    Cognito JWT Authorizer.
  - Never trusts user IDs from headers (including X-FogGuard-Client-Id),
    query parameters, or request bodies.
  - Performs defense-in-depth validation for token expiry, issuer, token_use,
    and client ID / audience when configured via environment variables.
  - Never logs tokens, Authorization headers, or sensitive user details.
*/

const SUB_PATTERN = /^[a-zA-Z0-9._:-]{1,128}$/;

function getExpectedIssuer(options = {}) {
  if (options.expectedIssuer !== undefined) {
    return String(options.expectedIssuer || '').trim().replace(/\/+$/, '');
  }

  const explicitIssuer = String(process.env.COGNITO_ISSUER || '').trim();
  if (explicitIssuer) {
    return explicitIssuer.replace(/\/+$/, '');
  }

  const userPoolId = String(process.env.COGNITO_USER_POOL_ID || '').trim();
  const region = String(
    process.env.COGNITO_REGION || process.env.AWS_REGION || ''
  ).trim();

  if (userPoolId && region) {
    return `https://cognito-idp.${region}.amazonaws.com/${userPoolId}`;
  }

  return '';
}

function getExpectedClientId(options = {}) {
  if (options.expectedClientId !== undefined) {
    return String(options.expectedClientId || '').trim();
  }

  return String(process.env.COGNITO_USER_POOL_CLIENT_ID || '').trim();
}

function matchesClientIdOrAudience(claims, expectedClientId) {
  if (typeof claims.client_id === 'string' && claims.client_id === expectedClientId) {
    return true;
  }

  if (typeof claims.aud === 'string' && claims.aud === expectedClientId) {
    return true;
  }

  if (Array.isArray(claims.aud) && claims.aud.includes(expectedClientId)) {
    return true;
  }

  return false;
}

function parseEpochClaim(value) {
  if (value === undefined || value === null || value === '') {
    return null;
  }
  const num = Number(value);
  return Number.isFinite(num) ? num : NaN;
}

function hasRequiredScope(claims, requiredScope) {
  if (!requiredScope) {
    return true;
  }
  if (typeof claims.scope !== 'string') {
    return false;
  }
  const scopes = claims.scope
    .split(/\s+/)
    .map((s) => s.trim())
    .filter(Boolean);
  return scopes.includes(requiredScope);
}

/**
 * Validates the API Gateway JWT authorizer context and returns the immutable
 * authenticated Cognito user identity (`sub`).
 */
export function extractAuthenticatedUser(event, options = {}) {
  const claims = event?.requestContext?.authorizer?.jwt?.claims;
  if (!claims || typeof claims !== 'object' || Array.isArray(claims)) {
    return {
      ok: false,
      statusCode: 401,
      code: 'UNAUTHORIZED',
      error: 'Authentication required. Provide a valid Bearer access token.',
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

  const nowSeconds =
    typeof options.nowSeconds === 'number'
      ? options.nowSeconds
      : Math.floor(Date.now() / 1000);

  const exp = parseEpochClaim(claims.exp);
  if (exp === null || Number.isNaN(exp) || exp <= nowSeconds) {
    return {
      ok: false,
      statusCode: 401,
      code: 'TOKEN_EXPIRED',
      error: 'Your session has expired. Please sign in again.',
    };
  }

  const nbf = parseEpochClaim(claims.nbf);
  if (nbf !== null) {
    if (Number.isNaN(nbf) || nbf > nowSeconds) {
      return {
        ok: false,
        statusCode: 401,
        code: 'TOKEN_NOT_ACTIVE',
        error: 'The provided token is not active yet.',
      };
    }
  }

  const expectedIssuer = getExpectedIssuer(options);
  if (expectedIssuer) {
    const tokenIssuer = String(claims.iss || '').trim().replace(/\/+$/, '');
    if (tokenIssuer !== expectedIssuer) {
      return {
        ok: false,
        statusCode: 401,
        code: 'INVALID_ISSUER',
        error: 'Invalid token issuer.',
      };
    }
  }

  if (claims.token_use !== 'access') {
    return {
      ok: false,
      statusCode: 401,
      code: 'INVALID_TOKEN_USE',
      error: 'A valid Cognito access token is required.',
    };
  }

  const expectedClientId = getExpectedClientId(options);
  if (expectedClientId && !matchesClientIdOrAudience(claims, expectedClientId)) {
    return {
      ok: false,
      statusCode: 403,
      code: 'FORBIDDEN',
      error: 'You do not have permission to access this resource.',
    };
  }

  if (!hasRequiredScope(claims, options.requiredScope)) {
    return {
      ok: false,
      statusCode: 403,
      code: 'FORBIDDEN',
      error: 'Insufficient permissions to access this resource.',
    };
  }

  return {
    ok: true,
    user: {
      userId: sub,
      sub,
      tokenUse: typeof claims.token_use === 'string' ? claims.token_use : null,
      scope: typeof claims.scope === 'string' ? claims.scope : '',
    },
  };
}

/**
 * Extracts a safe bearer token string from the Authorization header
 * (used only by the local Node.js API Gateway simulator, not Lambda handlers).
 */
export function extractBearerToken(headers = {}) {
  const raw =
    headers.authorization ||
    headers.Authorization ||
    '';

  if (typeof raw !== 'string') {
    return null;
  }

  const match = raw.match(/^Bearer\s+(\S+)$/i);
  return match ? match[1] : null;
}
