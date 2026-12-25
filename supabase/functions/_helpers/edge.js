import { serialize } from 'npm:error-serializer';
import { CORS_HEADERS, API_CORS_HEADERS, jsonResponse, withCors } from './cors.js';

/**
 * Serves a JSON API handler on the configured HTTP method.
 *
 * The handler receives parsed input (JSON body for POST, query params for GET)
 * and the request, and returns a JSON-serializable value.
 *
 * @param {(data: any, req: Request) => Promise<any>} handler - The request handler.
 * @param {object} [options] - The options for the server.
 * @param {'POST'|'GET'} [options.method='POST'] - The HTTP method to serve.
 * @param {object} [options.headers={}] - Extra headers for JSON responses.
 * @returns {void}
 */
export const serve = (handler, {
  method = 'POST',
  headers = {}
} = {}) => {
  if (typeof handler !== 'function') {
    throw new Error('Handler must be a function');
  }

  if (!['POST', 'GET'].includes(method)) {
    throw new Error('Unknown method');
  }

  Deno.serve(async (req) => {
    if (req.method === 'OPTIONS') {
      return new Response('ok', { headers: CORS_HEADERS });
    }

    if (req.method !== method) {
      return new Response('Method Not Allowed', { status: 405, headers: CORS_HEADERS });
    }

    try {
      const data = method === 'POST'
        ? await req.json()
        : Object.fromEntries(new URL(req.url).searchParams);

      const result = await handler(data, req) || {};
      console.log(JSON.stringify(result));

      return jsonResponse(result, { headers });
    } catch (error) {
      error.timestamp = new Date().toISOString();
      console.error(JSON.stringify(serialize(error)));

      return jsonResponse({ error: error.message }, {
        status: error.status || 500,
        headers
      });
    }
  });
};

/**
 * Serves a handler that works directly with Web `Request` and `Response`
 * objects, with CORS preflight, method checks, CORS headers, and error-to-JSON
 * handling applied.
 *
 * @param {(req: Request) => Promise<Response>} handler - Raw request handler.
 * @param {object} [options] - The options for the server.
 * @param {string[]} [options.methods] - Allowed HTTP methods; defaults to all gateway methods.
 * @param {Record<string, string>} [options.cors] - CORS headers to apply.
 * @returns {void}
 */
export const serveHttp = (handler, {
  methods = ['GET', 'POST', 'PATCH', 'PUT', 'DELETE'],
  cors = API_CORS_HEADERS
} = {}) => {
  if (typeof handler !== 'function') {
    throw new Error('Handler must be a function');
  }

  Deno.serve(async (req) => {
    const allow = [...methods, 'OPTIONS'].join(', ');

    if (req.method === 'OPTIONS') {
      return new Response(null, { status: 204, headers: { ...cors, Allow: allow } });
    }

    if (!methods.includes(req.method)) {
      return jsonResponse({ error: 'Method not allowed' }, {
        status: 405,
        headers: { Allow: allow },
        cors
      });
    }

    try {
      return withCors(await handler(req), cors);
    } catch (error) {
      if (error.status && error.status < 500) {
        return jsonResponse({ error: error.message }, { status: error.status, cors });
      }

      console.error(JSON.stringify(serialize(error)));

      return jsonResponse({ error: 'Internal server error' }, { status: 500, cors });
    }
  });
};
