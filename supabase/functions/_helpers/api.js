import { supabaseAdmin } from './supabase.js';

const GATEWAY_PREFIXES = ['/functions/v1/api', '/rest/v1', '/api'];
const SAFE_REQUEST_HEADERS = ['accept', 'content-type', 'prefer', 'range', 'range-unit', 'accept-profile', 'content-profile'];
const SAFE_RESPONSE_HEADERS = ['content-type', 'content-range', 'content-location', 'preference-applied', 'location', 'range-unit'];
const IDENTIFIER_PATTERN = /^[A-Za-z0-9_]+$/;
const BLOCKED_PATHS = new Set([
  '/api_keys',
  '/rpc/create_api_key',
  '/rpc/list_api_keys',
  '/rpc/revoke_api_key',
  '/rpc/apply_matches_delta',
  '/rpc/refresh_user_matches',
  '/rpc/refresh_user_matches_for_collections',
  '/rpc/touch_master_collections',
  '/rpc/trades_sync_collections',
  '/rpc/get_apps_metadata',
  '/rpc/call_edge_function',
  '/rpc/process_automatic_steam_syncs',
  '/rpc/process_unread_message_notifications',
  '/rpc/send_discord_notification',
  '/rpc/refresh_user_statistics',
  '/rpc/clean_app_collections',
  '/rpc/reset_vault'
]);
const API_KEY_PREFIX = 'skt_';
const API_KEY_LENGTH = [16, 200];
const SESSION_REFRESH_MARGIN_MS = 60 * 1000;
const sessionCache = new Map();

/** Error with an HTTP status code, turned into a JSON response by `serveHttp`. */
export class ApiError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

const invalidPath = () => new ApiError(400, 'Invalid path');

const isUnsafeRawPath = rawPath => /%2e|%2f|%5c|%00|\\|\0/i.test(rawPath)
  || rawPath.split('/').some(segment => segment === '..' || segment === '.');

/**
 * Normalizes a PostgREST path to `/`, `/<table>`, or `/rpc/<function>`.
 *
 * @param {string} path - Request or tool path.
 * @returns {string} Normalized path.
 */
export const normalizePostgrestPath = (path) => {
  if (typeof path !== 'string' || !path.startsWith('/') || isUnsafeRawPath(path)) {
    throw invalidPath();
  }

  const trimmed = path.length > 1 ? path.replace(/\/$/, '') : path;
  if (trimmed === '/') {
    return '/';
  }

  const segments = trimmed.slice(1).split('/')
    .map((segment) => {
      let decoded;
      try {
        decoded = decodeURIComponent(segment);
      } catch {
        throw invalidPath();
      }

      if (!IDENTIFIER_PATTERN.test(decoded)) {
        throw invalidPath();
      }

      return decoded;
    });

  if (segments.length === 1 && segments[0] !== 'rpc') {
    return `/${segments[0]}`;
  }

  if (segments.length === 2 && segments[0] === 'rpc') {
    return `/rpc/${segments[1]}`;
  }

  throw invalidPath();
};

/**
 * Extracts and normalizes the PostgREST path from a gateway request URL.
 *
 * @param {Request} req - Incoming gateway request.
 * @returns {string} Normalized PostgREST path.
 */
export const getGatewayPath = (req) => {
  const withoutFragment = req.url.split('#')[0];
  const pathStart = withoutFragment.indexOf('/', withoutFragment.indexOf('://') + 3);
  const rawPath = pathStart >= 0 ? withoutFragment.slice(pathStart) : '/';
  const path = rawPath.split('?')[0] || '/';

  if (isUnsafeRawPath(path)) {
    throw invalidPath();
  }

  const prefix = GATEWAY_PREFIXES.find(candidate => path === candidate || path.startsWith(`${candidate}/`));
  return normalizePostgrestPath(prefix ? path.slice(prefix.length) || '/' : path);
};

/**
 * Returns true when a path is internal or privileged and unavailable publicly.
 *
 * @param {string} path - Normalized path.
 * @returns {boolean} Whether the path is blocked.
 */
export const isBlockedPath = (path) => {
  if (typeof path !== 'string') {
    return true;
  }

  const normalized = path.split('?')[0].replace(/\/+$/, '').toLowerCase() || '/';
  if (normalized.includes('..') || normalized.includes('%2e')) {
    return true;
  }

  return normalized === '/api_keys' || normalized.startsWith('/api_keys/') || BLOCKED_PATHS.has(normalized);
};

const isLocalHost = host => /^(localhost|127\.0\.0\.1|\[::1\])(:\d+)?$/i.test(host);

/**
 * Returns the public origin of the Supabase API, used for gateway URLs.
 *
 * @param {Request} req - Incoming request.
 * @returns {string} Origin without trailing slash.
 */
export const getRequestOrigin = (req) => {
  const url = new URL(req.url);
  const forwardedHost = req.headers.get('x-forwarded-host')?.split(',')[0].trim();
  const forwardedProto = req.headers.get('x-forwarded-proto')?.split(',')[0].trim().replace(/:$/, '')
    .toLowerCase();
  const forwardedPort = req.headers.get('x-forwarded-port')?.split(',')[0].trim();
  let host = forwardedHost || req.headers.get('host') || url.host;
  const hostPort = host.match(/:(\d+)$/)?.[1];
  const port = forwardedPort || hostPort;
  const proto = port === '443'
    ? 'https'
    : (forwardedProto === 'http' || forwardedProto === 'https'
      ? forwardedProto
      : (!isLocalHost(host) && port !== '80' ? 'https' : 'http'));
  const defaultPort = proto === 'https' ? '443' : '80';

  if (hostPort === defaultPort) {
    host = host.slice(0, -(hostPort.length + 1));
  } else if (!hostPort && port && port !== defaultPort) {
    host = `${host}:${port}`;
  }

  return `${proto}://${host}`;
};

/**
 * Returns the public origin of the website, used for links in the docs.
 *
 * @param {Request} req - Incoming request.
 * @returns {string} Site origin without trailing slash.
 */
export const getSiteUrl = (req) => {
  const configured = (Deno.env.get('SITE_URL') ?? '').trim().replace(/\/+$/, '');
  if (configured) {
    return configured;
  }

  const host = new URL(getRequestOrigin(req)).host;
  return isLocalHost(host) ? 'http://localhost:3000' : 'https://steamkey.trade';
};

const hashApiKey = async (rawKey) => {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(rawKey));
  return Array.from(new Uint8Array(digest), byte => byte.toString(16).padStart(2, '0')).join('');
};

const extractApiKey = (req) => {
  const values = [];
  const headerKey = req.headers.get('x-api-key');
  if (headerKey !== null) {
    values.push(headerKey.trim());
  }

  const authorization = req.headers.get('authorization');
  if (authorization !== null) {
    const match = /^Bearer\s+(.+)$/i.exec(authorization.trim());
    values.push(match ? match[1].trim() : '');
  }

  const queryKey = new URL(req.url).searchParams.get('key');
  if (queryKey !== null) {
    values.push(queryKey.trim());
  }

  const keys = [...new Set(values.filter(Boolean))];
  if (keys.length > 1) {
    throw new ApiError(400, 'Conflicting API keys provided');
  }

  if (keys.length === 0) {
    if (values.length > 0) {
      throw new ApiError(401, 'Invalid API key');
    }

    return null;
  }

  const key = keys[0];
  const [minLength, maxLength] = API_KEY_LENGTH;
  if (!key.startsWith(API_KEY_PREFIX) || key.length < minLength || key.length > maxLength || /\s/.test(key)) {
    throw new ApiError(401, 'Invalid API key');
  }

  return key;
};

/**
 * Authenticates an API key and records when it was last used.
 *
 * @param {Request} req - Incoming request.
 * @returns {Promise<{ id: string, userId: string, label: string, keyPrefix: string } | null>} Key owner info.
 */
export const authenticateApiKey = async (req) => {
  const rawKey = extractApiKey(req);
  if (!rawKey) {
    return null;
  }

  const { data, error } = await supabaseAdmin
    .from('api_keys')
    .select('id, user_id, label, key_prefix')
    .eq('key_hash', await hashApiKey(rawKey))
    .maybeSingle();

  if (error) {
    throw new Error('Failed to verify API key');
  }

  if (!data) {
    return null;
  }

  const { error: updateError } = await supabaseAdmin
    .from('api_keys')
    .update({ last_used_at: new Date().toISOString() })
    .eq('id', data.id);
  if (updateError) {
    console.error('Failed to update API key last_used_at');
  }

  return {
    id: data.id,
    userId: data.user_id,
    label: data.label,
    keyPrefix: data.key_prefix
  };
};

/**
 * Returns a cached access token for the user, minting a session via a magic
 * link when needed.
 *
 * @param {string} userId - Auth user ID.
 * @returns {Promise<string>} Access token.
 */
export const getSessionForUser = async (userId) => {
  const cached = sessionCache.get(userId);
  if (cached && cached.expiresAt - Date.now() > SESSION_REFRESH_MARGIN_MS) {
    return cached.accessToken;
  }

  const fail = () => {
    throw new Error('Unable to authenticate account');
  };

  const { data: userData, error: userError } = await supabaseAdmin.auth.admin.getUserById(userId);
  const email = userData?.user?.email;
  if (userError || !email) {
    fail();
  }

  const { data: linkData, error: linkError } = await supabaseAdmin.auth.admin.generateLink({
    type: 'magiclink',
    email
  });
  const tokenHash = linkData?.properties?.hashed_token;
  if (linkError || !tokenHash) {
    fail();
  }

  const response = await fetch(`${(Deno.env.get('SUPABASE_URL') ?? '').replace(/\/+$/, '')}/auth/v1/verify`, {
    method: 'POST',
    headers: {
      'apikey': Deno.env.get('SUPABASE_ANON_KEY') ?? '',
      'content-type': 'application/json'
    },
    body: JSON.stringify({ type: 'email', token_hash: tokenHash })
  });
  const session = response.ok ? await response.json() : null;
  if (!session?.access_token) {
    fail();
  }

  const expiresAt = typeof session.expires_at === 'number'
    ? session.expires_at * 1000
    : Date.now() + (typeof session.expires_in === 'number' ? session.expires_in * 1000 : 3600 * 1000);
  sessionCache.set(userId, { accessToken: session.access_token, expiresAt });

  return session.access_token;
};

/**
 * Proxies a PostgREST request using the given user's access token.
 *
 * @param {object} options - Proxy options.
 * @param {string} options.accessToken - User access token.
 * @param {string} [options.method='GET'] - HTTP method.
 * @param {string} options.path - Normalized PostgREST path.
 * @param {URLSearchParams} [options.query] - Query parameters.
 * @param {BodyInit} [options.body] - Prepared request body.
 * @param {HeadersInit} [options.headers] - Request headers to forward selectively.
 * @returns {Promise<Response>} Upstream response.
 */
export const proxyPostgrest = async ({
  accessToken,
  method = 'GET',
  path,
  query,
  body,
  headers
}) => {
  const supabaseUrl = (Deno.env.get('SUPABASE_URL') ?? '').replace(/\/+$/, '');
  const target = new URL(`${supabaseUrl}/rest/v1${path}`);
  query?.forEach((value, key) => {
    if (key !== 'key') {
      target.searchParams.append(key, value);
    }
  });

  const upstreamHeaders = new Headers({
    apikey: Deno.env.get('SUPABASE_ANON_KEY') ?? '',
    Authorization: `Bearer ${accessToken}`
  });
  const clientHeaders = new Headers(headers);
  for (const name of SAFE_REQUEST_HEADERS) {
    const value = clientHeaders.get(name);
    if (value) {
      upstreamHeaders.set(name, value);
    }
  }

  const init = {
    method: method.toUpperCase(),
    headers: upstreamHeaders
  };
  if (body !== undefined && body !== null) {
    if (typeof body === 'object' && !(body instanceof ArrayBuffer) && !ArrayBuffer.isView(body) && !(body instanceof Blob) && !(body instanceof FormData) && !(body instanceof URLSearchParams) && !(body instanceof ReadableStream)) {
      init.body = JSON.stringify(body);
      if (!upstreamHeaders.has('content-type')) {
        upstreamHeaders.set('content-type', 'application/json');
      }
    } else {
      init.body = body;
    }
  }

  const upstreamResponse = await fetch(target, init);
  const responseHeaders = new Headers();
  for (const name of SAFE_RESPONSE_HEADERS) {
    const value = upstreamResponse.headers.get(name);
    if (value) {
      responseHeaders.set(name, value);
    }
  }

  return new Response(upstreamResponse.body, {
    status: upstreamResponse.status,
    statusText: upstreamResponse.statusText,
    headers: responseHeaders
  });
};
