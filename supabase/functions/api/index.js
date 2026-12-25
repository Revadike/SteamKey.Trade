import { serveHttp } from '../_helpers/edge.js';
import {
  authenticateApiKey,
  getGatewayPath,
  getRequestOrigin,
  getSessionForUser,
  getSiteUrl,
  isBlockedPath,
  proxyPostgrest
} from '../_helpers/api.js';
import { jsonResponse } from '../_helpers/cors.js';

const apiInfo = (apiOrigin, siteUrl) => ({
  name: 'SteamKey.Trade API',
  docs: `${siteUrl}/docs`,
  openapi: `${apiOrigin}/functions/v1/api-docs`,
  mcp: `${apiOrigin}/functions/v1/mcp`,
  auth: {
    header: 'X-API-Key',
    alias: 'Authorization: Bearer <key>',
    query: 'key',
    format: 'skt_...'
  }
});

const gateway = async (req) => {
  const path = getGatewayPath(req);
  if (path === '/') {
    if (req.method !== 'GET') {
      return jsonResponse({ error: 'Method not allowed' }, {
        status: 405,
        headers: { Allow: 'GET, OPTIONS' }
      });
    }

    return jsonResponse(apiInfo(getRequestOrigin(req), getSiteUrl(req)));
  }

  if (isBlockedPath(path)) {
    return jsonResponse({ error: 'Forbidden' }, { status: 403 });
  }

  const auth = await authenticateApiKey(req);
  if (!auth) {
    return jsonResponse({ error: 'Unauthorized' }, {
      status: 401,
      headers: { 'WWW-Authenticate': 'Bearer realm="api"' }
    });
  }

  const response = await proxyPostgrest({
    accessToken: await getSessionForUser(auth.userId),
    method: req.method,
    path,
    query: new URL(req.url).searchParams,
    body: req.method === 'GET' ? undefined : await req.arrayBuffer(),
    headers: req.headers
  });

  console.log(`${req.method} ${path} ${response.status} ${auth.keyPrefix}`);

  return response;
};

serveHttp(gateway);
