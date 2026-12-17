/*
  HTTP API Gateway response & request parsing helpers.
  Note: X-FogGuard-Client-Id is a prototype browser identifier (UUID stored in
  frontend localStorage), NOT a security or authentication boundary.
*/

const DEFAULT_HEADERS = {
  'Content-Type': 'application/json',
  'Access-Control-Allow-Origin': process.env.ALLOWED_ORIGIN || '*',
  'Access-Control-Allow-Headers': 'Content-Type,X-FogGuard-Client-Id',
  'Access-Control-Allow-Methods': 'GET,POST,PUT,DELETE,OPTIONS',
};

const CLIENT_ID_PATTERN = /^[a-zA-Z0-9_-]{8,64}$/;

export function jsonResponse(statusCode, body) {
  return {
    statusCode,
    headers: DEFAULT_HEADERS,
    body:
      statusCode === 204 || body === undefined || body === null
        ? ''
        : JSON.stringify(body),
  };
}

export function errorResponse(statusCode, message, code = 'BAD_REQUEST') {
  return jsonResponse(statusCode, {
    error: message,
    code,
  });
}

export function parseJsonBody(event) {
  if (!event?.body) return null;
  try {
    const raw = event.isBase64Encoded
      ? Buffer.from(event.body, 'base64').toString('utf8')
      : event.body;
    return JSON.parse(raw);
  } catch {
    return null;
  }
}

/**
 * Extracts the prototype clientId from request headers (case-insensitive)
 * or query string fallback (`?clientId=...`) for quick curl testing.
 */
export function getClientId(event) {
  const headers = event?.headers || {};
  const headerValue =
    headers['x-fogguard-client-id'] ||
    headers['X-FogGuard-Client-Id'] ||
    event?.queryStringParameters?.clientId ||
    '';

  const trimmed = String(headerValue).trim();
  if (!CLIENT_ID_PATTERN.test(trimmed)) {
    return null;
  }
  return trimmed;
}
