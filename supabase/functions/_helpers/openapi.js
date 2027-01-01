import { getRequestOrigin, getSiteUrl, isBlockedPath } from './api.js';

const SPEC_TTL_MS = 5 * 60 * 1000;
const METHODS = ['get', 'post', 'patch', 'put', 'delete'];
const TABLE_VERBS = {
  get: 'List',
  post: 'Create',
  patch: 'Update',
  put: 'Replace',
  delete: 'Delete'
};
const HIDDEN_PATHS = new Set([
  '/credentials',
  '/matches',
  '/updater_queue',
  '/rpc/app_title_match_score',
  '/rpc/immutable_unaccent',
  '/rpc/is_allowed_host',
  '/rpc/normalize_app_title',
  '/rpc/slugify',
  '/rpc/stock_tags_guard_vault_rows',
  '/rpc/stock_tags_sync_manual_quantity',
  '/rpc/sync_user_app_stock',
  '/rpc/updater_dequeue',
  '/rpc/updater_enqueue',
  '/rpc/vault_entries_ensure_group',
  '/rpc/vault_entries_sync_stock_delete',
  '/rpc/vault_entries_sync_stock_insert',
  '/rpc/vault_entries_sync_stock_update',
  '/rpc/vault_tags_sync_stock_delete',
  '/rpc/vault_tags_sync_stock_insert',
  '/rpc/vault_tags_sync_stock_update',
  '/rpc/wilson_lower_bound'
]);

const securitySchemes = {
  ApiKeyHeader: {
    type: 'apiKey',
    in: 'header',
    name: 'X-API-Key',
    description: 'Personal API key (`skt_...`). Preferred transport.'
  },
  BearerAlias: {
    type: 'apiKey',
    in: 'header',
    name: 'Authorization',
    description: 'Alias: send `Authorization: Bearer skt_...`.'
  },
  ApiKeyQuery: {
    type: 'apiKey',
    in: 'query',
    name: 'key',
    description: 'Fallback for all methods. Warning: URLs can leak through logs, proxies, and browser history.'
  }
};

let cachedSpec;
let cachedSpecAt = 0;
let cachedIndex;
let cachedIndexAt = 0;

const fetchSpec = async () => {
  if (cachedSpec && Date.now() - cachedSpecAt < SPEC_TTL_MS) {
    return cachedSpec;
  }

  const supabaseUrl = (Deno.env.get('SUPABASE_URL') ?? '').replace(/\/+$/, '');
  const serviceRoleKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? '';
  const response = await fetch(`${supabaseUrl}/rest/v1/`, {
    headers: {
      apikey: serviceRoleKey,
      Authorization: `Bearer ${serviceRoleKey}`,
      Accept: 'application/openapi+json, application/json'
    }
  });
  const spec = await response.json().catch(() => null);
  if (!response.ok || !spec?.paths) {
    throw new Error('Failed to load OpenAPI specification');
  }

  cachedSpec = spec;
  cachedSpecAt = Date.now();

  return spec;
};

const getInfoDescription = ({ apiBase, mcpUrl, settingsUrl }) => {
  const mcpConfig = JSON.stringify({
    mcpServers: {
      steamkey: {
        url: mcpUrl,
        headers: { 'X-API-Key': 'skt_...' }
      }
    }
  }, null, 2);

  return `Your SteamKey.Trade account, exposed as a REST API. Every request runs as you, under the same row-level security as the website.

## Get started

1. Create an API key in [Settings → API Keys](${settingsUrl}).
2. Copy it once — keys are hashed and never shown again.
3. Send it in the \`X-API-Key\` header.

\`\`\`bash
curl "${apiBase}/apps?select=id,title&limit=3" \\
  -H "X-API-Key: skt_your_key_here"
\`\`\`

## Authentication

| Transport | Example | Notes |
| --- | --- | --- |
| \`X-API-Key\` header | \`X-API-Key: skt_...\` | **Recommended.** Never appears in URLs or logs. |
| \`Authorization\` header | \`Authorization: Bearer skt_...\` | Alias for clients that expect a Bearer token. |
| \`key\` query parameter | \`?key=skt_...\` | Fallback for webhooks and tools that cannot set headers. URLs can leak into logs and browser history. |

> Sending different keys through multiple transports is rejected with \`400\`. Revoked keys and malformed keys return \`401\`.

Keys are personal, act as your account, and are subject to your permissions. Keep them out of client-side code and public repositories; revoke a key in [Settings](${settingsUrl}) if it leaks.

## Conventions

- Paths mirror the tables and RPCs available to your account: \`GET /apps\`, \`GET /collections\`, \`POST /rpc/find_matches\`.
- Filter, sort, and shape responses with PostgREST query parameters such as \`select\`, \`eq.<column>\`, \`order\`, \`limit\`, \`offset\`, and \`Prefer\`.
- Responses are capped at **1,000 rows** per request; paginate with \`Range\` or \`limit\`/\`offset\`.
- Always filter updates and deletes (for example \`?id=eq.<uuid>\`): an unfiltered delete is rejected, and an unfiltered update would touch every row you can access.
- \`POST\`, \`PATCH\`, and \`DELETE\` return no content by default; send \`Prefer: return=representation\` to get the affected rows back.
- Gateway errors are \`{ "error": "..." }\`; database errors are PostgREST's \`{ "code", "message", "details", "hint" }\`.
- Internal and privileged operations are blocked (\`403\`), and stray path segments are rejected (\`400\`). Requests are rate limited at the edge.

## MCP server

Connect an AI client directly to your account over stateless Streamable HTTP:

- **Endpoint:** \`${mcpUrl}\`
- **Auth:** \`X-API-Key\` header (or the Bearer alias)
- **Tools:**
  - \`search\` — find operations by keyword, table, RPC, or HTTP method, including summaries and body arguments
  - \`call\` — run a method and path as the key owner, subject to RLS

\`\`\`json
${mcpConfig}
\`\`\`

Browse the rest of this reference for every endpoint, parameter, and response.`;
};

const pascal = value => value.split('_')
  .filter(Boolean)
  .map(part => part[0].toUpperCase() + part.slice(1))
  .join('');

const getOperationMeta = (spec, path, method, operation) => {
  if (path.startsWith('/rpc/')) {
    const name = path.slice(5);
    return {
      summary: operation.summary || `Call ${name}`,
      description: operation.description || '',
      operationId: `rpc${pascal(name)}`,
      tag: name
    };
  }

  const table = path.slice(1);
  const verb = TABLE_VERBS[method] || method;
  return {
    summary: `${verb} ${table}`,
    description: spec.definitions?.[table]?.description || '',
    operationId: `${verb.toLowerCase()}${pascal(table)}`,
    tag: table
  };
};

const isPublicPath = path => path !== '/' && !isBlockedPath(path) && !HIDDEN_PATHS.has(path);

const getPublicPaths = (spec) => {
  const paths = {};
  const groups = { Tables: new Set(), RPCs: new Set() };

  for (const [path, pathItem] of Object.entries(spec.paths || {})) {
    if (!isPublicPath(path) || !pathItem) {
      continue;
    }

    const rewritten = { ...pathItem };
    for (const method of METHODS) {
      const operation = pathItem[method];
      if (!operation) {
        continue;
      }

      const meta = getOperationMeta(spec, path, method, operation);
      rewritten[method] = {
        ...operation,
        summary: meta.summary,
        ...(meta.description ? { description: meta.description } : {}),
        operationId: meta.operationId,
        tags: [meta.tag]
      };
      groups[path.startsWith('/rpc/') ? 'RPCs' : 'Tables'].add(meta.tag);
    }

    paths[path] = rewritten;
  }

  return { paths, groups };
};

/**
 * Returns the public OpenAPI description of the gateway.
 *
 * @param {Request} req - Incoming documentation request.
 * @returns {Promise<object>} Rewritten OpenAPI document.
 */
export const getOpenApiSpec = async (req) => {
  const spec = structuredClone(await fetchSpec());
  const origin = getRequestOrigin(req);
  const siteUrl = getSiteUrl(req);
  const { paths, groups } = getPublicPaths(spec);

  spec.paths = paths;
  spec.info = {
    ...(spec.info || {}),
    title: 'SteamKey.Trade API',
    description: getInfoDescription({
      apiBase: `${origin}/functions/v1/api`,
      mcpUrl: `${origin}/functions/v1/mcp`,
      settingsUrl: `${siteUrl}/settings`
    })
  };
  spec.externalDocs = {
    description: 'SteamKey.Trade API documentation',
    url: `${siteUrl}/docs`
  };
  spec.host = new URL(origin).host;
  spec.basePath = '/functions/v1/api';
  spec.schemes = [new URL(origin).protocol.replace(':', '')];
  spec.securityDefinitions = {
    ...(spec.securityDefinitions || {}),
    ...securitySchemes
  };
  spec.security = [{ ApiKeyHeader: [] }];
  spec['x-tagGroups'] = [
    { name: 'Tables', tags: [...groups.Tables].sort() },
    { name: 'RPCs', tags: [...groups.RPCs].sort() }
  ];

  return spec;
};

const getSchemaType = (property) => {
  if (property?.type === 'array') {
    return `${property.items?.type || 'any'}[]`;
  }

  return property?.type || 'any';
};

const getBodyArgs = (parameters) => {
  const body = parameters?.find(param => param?.in === 'body');
  const schema = body?.schema;
  if (!schema?.properties) {
    return undefined;
  }

  return {
    required: schema.required || [],
    properties: Object.fromEntries(Object.entries(schema.properties)
      .map(([name, property]) => [name, getSchemaType(property)]))
  };
};

const buildIndex = (spec) => {
  const index = [];
  for (const [path, pathItem] of Object.entries(spec.paths || {})) {
    if (!isPublicPath(path) || !pathItem) {
      continue;
    }

    for (const method of METHODS) {
      const operation = pathItem[method];
      if (!operation) {
        continue;
      }

      const meta = getOperationMeta(spec, path, method, operation);
      index.push({
        method: method.toUpperCase(),
        path,
        summary: meta.summary,
        description: meta.description,
        tag: meta.tag,
        body: method === 'get' || method === 'delete' ? undefined : getBodyArgs(operation.parameters)
      });
    }
  }

  return index;
};

const getIndex = async () => {
  if (cachedIndex && Date.now() - cachedIndexAt < SPEC_TTL_MS) {
    return cachedIndex;
  }

  cachedIndex = buildIndex(await fetchSpec());
  cachedIndexAt = Date.now();

  return cachedIndex;
};

const tokenize = value => String(value ?? '').toLowerCase()
  .match(/[a-z0-9_]+/g) || [];

const truncate = (value, maxLength) => {
  const text = String(value ?? '').replace(/\s+/g, ' ')
    .trim();
  return text.length > maxLength ? `${text.slice(0, maxLength - 3)}...` : text;
};

/**
 * Searches documented API operations for MCP tool discovery.
 *
 * @param {string} query - Keyword or phrase.
 * @param {object} [options] - Search options.
 * @param {number} [options.limit=10] - Maximum results (1-25).
 * @returns {Promise<Array<object>>} Matching operations.
 */
export const searchOperations = async (query, { limit = 10 } = {}) => {
  const entries = await getIndex();
  const terms = [...new Set(tokenize(query))];
  if (terms.length === 0) {
    return [];
  }

  const maxLimit = Math.min(Math.max(Number.parseInt(limit, 10) || 10, 1), 25);
  const phrase = terms.join('_');
  const scored = entries.map((entry) => {
    const methodToken = entry.method.toLowerCase();
    const pathSegments = entry.path.toLowerCase().split('/')
      .filter(Boolean);
    const pathTokens = pathSegments.flatMap(segment => segment.split('_'));
    const summary = entry.summary.toLowerCase();
    const summaryTokens = tokenize(entry.summary);
    const description = entry.description.toLowerCase();
    const tag = entry.tag.toLowerCase();
    let score = 0;

    if (pathSegments.includes(phrase) || pathTokens.includes(phrase)) {
      score += 12;
    }

    for (const term of terms) {
      if (methodToken === term) {
        score += 8;
      } else if (methodToken.startsWith(term)) {
        score += 4;
      }

      if (pathSegments.includes(term)) {
        score += 10;
      } else if (pathTokens.includes(term)) {
        score += 7;
      } else if (pathSegments.some(segment => segment.startsWith(term))) {
        score += 5;
      } else if (pathTokens.some(token => token.startsWith(term))) {
        score += 4;
      } else if (pathTokens.some(token => token.includes(term))) {
        score += 2;
      }

      if (summaryTokens.includes(term)) {
        score += 6;
      } else if (summaryTokens.some(token => token.startsWith(term))) {
        score += 4;
      } else if (summary.includes(term)) {
        score += 2;
      }

      if (tag === term) {
        score += 7;
      } else if (tag.startsWith(term)) {
        score += 5;
      } else if (tag.includes(term)) {
        score += 3;
      }

      if (description.includes(term)) {
        score += 1;
      }
    }

    return { entry, score };
  });

  return scored
    .filter(({ score }) => score > 0)
    .sort((a, b) => b.score - a.score
      || a.entry.path.localeCompare(b.entry.path)
      || a.entry.method.localeCompare(b.entry.method))
    .slice(0, maxLimit)
    .map(({ entry }) => ({
      method: entry.method,
      path: entry.path,
      summary: truncate(entry.summary, 160),
      ...(entry.description ? { description: truncate(entry.description, 240) } : {}),
      ...(entry.body ? { body: entry.body } : {})
    }));
};
