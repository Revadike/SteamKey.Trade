import { createMcpHandler, McpServer } from '@modelcontextprotocol/server';
import { z } from 'zod';
import {
  authenticateApiKey,
  getSessionForUser,
  isBlockedPath,
  normalizePostgrestPath,
  proxyPostgrest
} from '../_helpers/api.js';
import { API_CORS_HEADERS, jsonResponse, withCors } from '../_helpers/cors.js';
import { searchOperations } from '../_helpers/openapi.js';

const MAX_RESPONSE_CHARS = 50000;
const ALLOWED_METHODS = ['GET', 'POST', 'PATCH', 'PUT', 'DELETE'];

const methodSchema = z.preprocess(
  value => (typeof value === 'string' ? value.trim().toUpperCase() : value),
  z.enum(ALLOWED_METHODS)
);

const errorResult = message => ({
  isError: true,
  content: [{ type: 'text', text: message }]
});

const handler = createMcpHandler((ctx) => {
  const userId = ctx.authInfo?.clientId;
  const server = new McpServer({
    name: 'SteamKey.Trade',
    version: '1.0.0'
  });

  server.registerTool('search', {
    title: 'Search API operations',
    description: [
      'Search the SteamKey.Trade Data API (PostgREST tables and RPCs) by keyword, table name, RPC name, or HTTP method.',
      'Run this before `call` to discover the exact method and path. Returns summaries, descriptions, and body arguments where available.'
    ].join(' '),
    inputSchema: z.object({
      query: z.string().min(1)
        .describe('Keyword or phrase such as a table name, RPC name, description term, or HTTP method'),
      limit: z.number().int()
        .min(1)
        .max(25)
        .default(10)
        .describe('Maximum number of operations to return (1-25, default 10)')
    })
  }, async ({ query, limit }) => {
    const matches = await searchOperations(query, { limit });
    if (matches.length === 0) {
      return {
        content: [{
          type: 'text',
          text: `No API operations matched "${query}". Use a single table name, RPC name, description keyword, or HTTP method (for example "apps", "find_matches", "GET", or "wishlist").`
        }]
      };
    }

    const compact = matches.map(match => ({
      method: match.method,
      path: match.path,
      summary: match.summary,
      ...(match.description ? { description: match.description } : {}),
      ...(match.body ? { body: match.body } : {})
    }));

    return {
      content: [{
        type: 'text',
        text: JSON.stringify(compact, null, 2)
      }]
    };
  });

  server.registerTool('call', {
    title: 'Call API operation',
    description: [
      'Execute a SteamKey.Trade Data API request as the API key owner, subject to row-level security.',
      'Call `search` first to learn the exact method, path, and parameters.',
      'GET requests cannot include a body. Internal and privileged operations are blocked.'
    ].join(' '),
    inputSchema: z.object({
      method: methodSchema.describe('HTTP method: GET, POST, PATCH, PUT, or DELETE (case-insensitive)'),
      path: z.string().describe('PostgREST path such as /apps, /collections, or /rpc/find_matches'),
      query: z.record(z.string(), z.union([z.string(), z.number(), z.boolean(), z.array(z.string())])).optional()
        .describe('Query parameters as key/value pairs'),
      body: z.unknown().optional()
        .describe('JSON request body for non-GET methods'),
      prefer: z.string().optional()
        .describe('PostgREST Prefer header, for example return=representation'),
      accept: z.string().optional()
        .describe('Accept header, for example application/vnd.pgrst.object+json')
    })
  }, async ({ method, path, query, body, prefer, accept }) => {
    const normalizedMethod = String(method).toUpperCase();
    if (!ALLOWED_METHODS.includes(normalizedMethod)) {
      return errorResult(`Unsupported HTTP method "${method}". Use ${ALLOWED_METHODS.join(', ')}.`);
    }

    if (!userId) {
      return errorResult('Unable to authenticate API key owner.');
    }

    let normalizedPath;
    try {
      normalizedPath = normalizePostgrestPath(path);
    } catch (error) {
      return errorResult(`${error.message}. Provide a PostgREST path such as /apps or /rpc/find_matches.`);
    }

    if (isBlockedPath(normalizedPath)) {
      return errorResult(`Operation "${normalizedMethod} ${normalizedPath}" is not available through the API.`);
    }

    const hasBody = body !== undefined && body !== null;
    if (hasBody && normalizedMethod === 'GET') {
      return errorResult('GET requests cannot include a body. Use query parameters instead.');
    }

    const queryParams = new URLSearchParams();
    if (query && typeof query === 'object') {
      for (const [key, value] of Object.entries(query)) {
        if (key === 'key' || value === undefined || value === null) {
          continue;
        }

        if (Array.isArray(value)) {
          for (const item of value) {
            queryParams.append(key, String(item));
          }
        } else {
          queryParams.append(key, String(value));
        }
      }
    }

    const headers = {};
    if (prefer) {
      headers.prefer = prefer;
    }

    if (accept) {
      headers.accept = accept;
    }

    if (hasBody) {
      headers['content-type'] = 'application/json';
    }

    try {
      const accessToken = await getSessionForUser(userId);
      const response = await proxyPostgrest({
        accessToken,
        method: normalizedMethod,
        path: normalizedPath,
        query: queryParams,
        body: hasBody ? body : undefined,
        headers
      });
      const text = await response.text();
      const truncated = text.length > MAX_RESPONSE_CHARS;
      const responseBody = truncated
        ? `${text.slice(0, MAX_RESPONSE_CHARS)}\n\n[Response truncated after ${MAX_RESPONSE_CHARS} characters]`
        : text;
      const result = {
        content: [{
          type: 'text',
          text: `HTTP ${response.status}${response.statusText ? ` ${response.statusText}` : ''}${responseBody ? `\n${responseBody}` : ''}`
        }]
      };
      if (!response.ok) {
        result.isError = true;
      }

      return result;
    } catch (error) {
      console.error(`MCP call failed: ${error?.message ?? error}`);

      return errorResult('API request failed. Check the path, method, and query parameters.');
    }
  });

  return server;
});

const unauthorized = message => jsonResponse({
  jsonrpc: '2.0',
  error: {
    code: -32001,
    message
  },
  id: null
}, {
  status: 401,
  headers: { 'WWW-Authenticate': 'Bearer realm="mcp"' },
  cors: API_CORS_HEADERS
});

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') {
    return new Response(null, { status: 204, headers: API_CORS_HEADERS });
  }

  try {
    let auth;
    try {
      auth = await authenticateApiKey(req);
    } catch (error) {
      return unauthorized(error.status ? error.message : 'Unauthorized');
    }

    if (!auth) {
      return unauthorized('Unauthorized');
    }

    const response = await handler.fetch(req, {
      authInfo: {
        token: 'api-key',
        clientId: auth.userId,
        scopes: []
      }
    });

    return withCors(response);
  } catch (error) {
    console.error('MCP handler error', error?.message ?? error);

    return jsonResponse({
      jsonrpc: '2.0',
      error: {
        code: -32603,
        message: 'Internal server error'
      },
      id: null
    }, { status: 500, cors: API_CORS_HEADERS });
  }
});
