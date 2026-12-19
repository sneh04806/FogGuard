/*
  HTTP API Gateway response & request parsing helpers.
  Authentication is enforced by the API Gateway Cognito JWT Authorizer and
  validated in src/lib/auth.mjs — never via client-supplied headers.
*/

const DEFAULT_HEADERS = {
  'Content-Type': 'application/json',
  'Access-Control-Allow-Origin': process.env.ALLOWED_ORIGIN || '*',
  'Access-Control-Allow-Headers': 'Content-Type,Authorization',
  'Access-Control-Allow-Methods': 'GET,POST,PUT,DELETE,OPTIONS',
};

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
