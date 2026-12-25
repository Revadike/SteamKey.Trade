export const CORS_HEADERS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type'
};

export const API_CORS_HEADERS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-api-key, apikey, content-type, accept, prefer, range, range-unit, accept-profile, content-profile',
  'Access-Control-Allow-Methods': 'GET, POST, PATCH, PUT, DELETE, OPTIONS',
  'Access-Control-Expose-Headers': 'content-range, content-location, preference-applied, location, range-unit'
};

/**
 * Builds a JSON response with CORS headers.
 *
 * @param {unknown} data - JSON-serializable response body.
 * @param {object} [options] - Response options.
 * @param {number} [options.status=200] - HTTP status code.
 * @param {Record<string, string>} [options.headers] - Extra response headers.
 * @param {Record<string, string>} [options.cors=CORS_HEADERS] - CORS headers to apply.
 * @returns {Response} JSON response.
 */
export const jsonResponse = (data, { status = 200, headers = {}, cors = CORS_HEADERS } = {}) => new Response(JSON.stringify(data), {
  status,
  headers: {
    ...cors,
    'content-type': 'application/json',
    ...headers
  }
});

/**
 * Returns a copy of a response with API CORS headers applied.
 *
 * @param {Response} response - Response to wrap.
 * @param {Record<string, string>} [cors=API_CORS_HEADERS] - CORS headers to apply.
 * @returns {Response} Response with CORS headers.
 */
export const withCors = (response, cors = API_CORS_HEADERS) => {
  const headers = new Headers(response.headers);
  for (const [name, value] of Object.entries(cors)) {
    headers.set(name, value);
  }

  return new Response(response.body, {
    status: response.status,
    statusText: response.statusText,
    headers
  });
};
