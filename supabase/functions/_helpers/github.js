import { createRs256Jwt, decodeBase64 } from './crypto.js';

const GITHUB_API = 'https://api.github.com';
const DEFAULT_REPO = 'Revadike/SteamKey.Trade';
const API_VERSION = '2026-03-10';
const TOKEN_MARGIN_MS = 60 * 1000;
const READ_CACHE_TTL_MS = 30 * 1000;
const MAX_READ_CACHE_ENTRIES = 200;
const tokenCache = new Map();
const readCache = new Map();

/**
 * Error from the GitHub API, with a safe message for clients.
 */
export class GitHubError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

const getPrivateKeyPem = () => {
  const base64 = Deno.env.get('GITHUB_APP_PRIVATE_KEY') || '';
  if (!base64) {
    return '';
  }

  return new TextDecoder().decode(decodeBase64(base64));
};

/**
 * Returns the configured GitHub repository in `owner/repo` form.
 * @returns {string}
 */
export const getRepository = () => (Deno.env.get('GITHUB_REPO') || DEFAULT_REPO).trim();

/**
 * Returns the numeric GitHub App ID.
 * @returns {string}
 */
const getAppId = () => {
  const appId = (Deno.env.get('GITHUB_APP_ID') || '').trim();
  if (!appId) {
    throw new GitHubError(500, 'GitHub integration is not configured');
  }

  return appId;
};

/**
 * Creates a short-lived RS256 JSON Web Token for the GitHub App.
 * @returns {Promise<string>}
 */
export const createAppJwt = async () => {
  const appId = getAppId();
  const pem = getPrivateKeyPem();
  if (!pem) {
    throw new GitHubError(500, 'GitHub integration is not configured');
  }

  try {
    return await createRs256Jwt({ issuer: appId, privateKeyPem: pem });
  } catch (error) {
    throw new GitHubError(500, error.message);
  }
};

const getRateLimitMessage = (response) => {
  const retryAfter = response.headers.get('retry-after');
  if (retryAfter) {
    return `GitHub is busy, try again in ${retryAfter} seconds`;
  }

  const reset = Number(response.headers.get('x-ratelimit-reset'));
  if (Number.isFinite(reset) && reset > 0) {
    const seconds = Math.max(1, reset - Math.floor(Date.now() / 1000));
    return `GitHub is busy, try again in ${seconds} seconds`;
  }

  return 'GitHub is busy, try again shortly';
};

const parseResponse = async (response) => {
  const text = await response.text();
  if (!text) {
    return null;
  }

  try {
    return JSON.parse(text);
  } catch {
    return null;
  }
};

const requestGitHub = (path, {
  method = 'GET',
  body,
  token,
  headers = {}
}) => fetch(`${GITHUB_API}${path}`, {
  method,
  headers: {
    'Accept': 'application/vnd.github+json',
    'X-GitHub-Api-Version': API_VERSION,
    'User-Agent': 'SteamKey.Trade-Bot',
    ...(token ? { Authorization: `Bearer ${token}` } : {}),
    ...(body ? { 'content-type': 'application/json' } : {}),
    ...headers
  },
  ...(body ? { body: JSON.stringify(body) } : {})
});

const resolveInstallationId = async (jwt, repo) => {
  const configured = (Deno.env.get('GITHUB_APP_INSTALLATION_ID') || '').trim();
  if (configured) {
    return configured;
  }

  const cacheKey = `installation:${repo}`;
  const cached = tokenCache.get(cacheKey);
  if (cached && cached.expiresAt > Date.now()) {
    return cached.value;
  }

  const response = await requestGitHub(`/repos/${repo}/installation`, { token: jwt });
  const data = await parseResponse(response);
  if (!response.ok || !data?.id) {
    if (response.status === 404) {
      throw new GitHubError(502, 'GitHub App is not installed on the repository');
    }

    throw new GitHubError(502, 'Unable to connect to GitHub');
  }

  tokenCache.set(cacheKey, { value: String(data.id), expiresAt: Date.now() + READ_CACHE_TTL_MS });
  return String(data.id);
};

export const getInstallationToken = async (repo) => {
  const cacheKey = `token:${repo}`;
  const cached = tokenCache.get(cacheKey);
  if (cached && cached.expiresAt - TOKEN_MARGIN_MS > Date.now()) {
    return cached.accessToken;
  }

  const jwt = await createAppJwt();
  const installationId = await resolveInstallationId(jwt, repo);
  const response = await requestGitHub(`/app/installations/${installationId}/access_tokens`, {
    method: 'POST',
    token: jwt
  });
  const data = await parseResponse(response);
  if (!response.ok || !data?.token) {
    if (response.status === 403 || response.status === 429) {
      const remaining = response.headers.get('x-ratelimit-remaining');
      if (response.status === 429 || response.headers.get('retry-after') || remaining === '0') {
        throw new GitHubError(429, getRateLimitMessage(response));
      }
    }

    throw new GitHubError(502, 'Unable to authenticate with GitHub');
  }

  const expiresAt = data.expires_at
    ? new Date(data.expires_at).getTime()
    : Date.now() + 60 * 60 * 1000;
  tokenCache.set(cacheKey, { accessToken: data.token, expiresAt });
  return data.token;
};

const throwGitHubError = (response, data) => {
  if (response.status === 401) {
    throw new GitHubError(502, 'Unable to authenticate with GitHub');
  }

  if (response.status === 429) {
    throw new GitHubError(429, getRateLimitMessage(response));
  }

  if (response.status === 403) {
    const remaining = response.headers.get('x-ratelimit-remaining');
    if (response.headers.get('retry-after') || remaining === '0') {
      throw new GitHubError(429, getRateLimitMessage(response));
    }

    throw new GitHubError(502, 'GitHub rejected the request');
  }

  if (response.status === 404 || response.status === 410) {
    throw new GitHubError(404, 'Issue not found');
  }

  if (response.status === 422) {
    throw new GitHubError(400, data?.message || 'GitHub rejected the request');
  }

  throw new GitHubError(502, 'GitHub request failed');
};

/**
 * Performs an authenticated request as the GitHub App installation.
 *
 * @param {string} path - API path relative to api.github.com.
 * @param {object} [options] - Request options.
 * @param {string} [options.method='GET'] - HTTP method.
 * @param {unknown} [options.body] - JSON body.
 * @param {Record<string, string>} [options.headers] - Extra headers.
 * @returns {Promise<unknown>}
 */
export const githubRequest = async (path, { method = 'GET', body, headers } = {}) => {
  const repo = getRepository();
  const token = await getInstallationToken(repo);
  const response = await requestGitHub(path, { method, body, token, headers });
  const data = await parseResponse(response);

  if (!response.ok) {
    throwGitHubError(response, data);
  }

  if (method !== 'GET') {
    readCache.clear();
  }

  return data;
};

/**
 * Performs a read request with a short per-process cache to protect GitHub rate limits.
 *
 * @param {string} path - API path.
 * @returns {Promise<unknown>}
 */
export const githubRead = async (path) => {
  const now = Date.now();
  const cached = readCache.get(path);
  if (cached && cached.expiresAt > now) {
    return cached.data;
  }

  const data = await githubRequest(path);
  for (const [key, entry] of readCache) {
    if (entry.expiresAt <= now) {
      readCache.delete(key);
    }
  }

  while (readCache.size >= MAX_READ_CACHE_ENTRIES) {
    const oldestPath = readCache.keys().next().value;
    if (!oldestPath) {
      break;
    }

    readCache.delete(oldestPath);
  }

  readCache.set(path, { data, expiresAt: now + READ_CACHE_TTL_MS });

  return data;
};

/**
 * Filters pull requests out of GitHub's issues endpoints.
 *
 * @param {object[]} items - Raw GitHub issue items.
 * @returns {object[]}
 */
export const filterIssues = (items = []) => items.filter(item => !item.pull_request);

const normalizeLabel = label => ({
  name: label.name,
  color: label.color,
  description: label.description || null
});

/**
 * Normalizes a GitHub user to the fields the UI needs.
 *
 * @param {object|null} user - GitHub user object.
 * @returns {object|null}
 */
export const normalizeUser = user => user
  ? {
    login: user.login,
    avatarUrl: user.avatar_url,
    url: user.html_url
  }
  : null;

/**
 * Normalizes a GitHub issue list item.
 *
 * @param {object} issue - Raw GitHub issue.
 * @returns {object}
 */
export const normalizeIssueSummary = issue => ({
  number: issue.number,
  title: issue.title,
  state: issue.state,
  stateReason: issue.state_reason || null,
  labels: (issue.labels || []).filter(label => typeof label === 'object').map(normalizeLabel),
  author: normalizeUser(issue.user),
  url: issue.html_url,
  commentsCount: issue.comments || 0,
  createdAt: issue.created_at,
  updatedAt: issue.updated_at
});

/**
 * Normalizes a GitHub issue detail.
 *
 * @param {object} issue - Raw GitHub issue.
 * @returns {object}
 */
export const normalizeIssue = issue => ({
  ...normalizeIssueSummary(issue),
  body: issue.body || '',
  closedAt: issue.closed_at || null
});

/**
 * Normalizes a GitHub issue comment.
 *
 * @param {object} comment - Raw GitHub issue comment.
 * @returns {object}
 */
export const normalizeComment = comment => ({
  id: comment.id,
  type: 'comment',
  body: comment.body || '',
  actor: normalizeUser(comment.user),
  url: comment.html_url,
  createdAt: comment.created_at,
  updatedAt: comment.updated_at
});

const eventDescriptions = {
  'assigned': 'was assigned',
  'closed': 'closed this issue',
  'committed': 'referenced this issue in a commit',
  'cross-referenced': 'was referenced in another issue or pull request',
  'demilestoned': 'removed this issue from a milestone',
  'labeled': 'added a label',
  'locked': 'locked this conversation',
  'mentioned': 'was mentioned',
  'milestoned': 'added this issue to a milestone',
  'referenced': 'referenced this issue',
  'renamed': 'renamed this issue',
  'reopened': 'reopened this issue',
  'unassigned': 'was unassigned',
  'unlabeled': 'removed a label',
  'unlocked': 'unlocked this conversation'
};

/**
 * Normalizes a GitHub timeline event.
 *
 * @param {object} event - Raw timeline event.
 * @returns {object}
 */
export const normalizeActivity = (event) => {
  const actor = normalizeUser(event.actor || event.user);
  const eventName = typeof event.event === 'string' && event.event ? event.event : 'updated';
  const description = eventDescriptions[eventName] || eventName.replaceAll('_', ' ');

  return {
    id: event.id,
    type: eventName,
    description,
    actor,
    label: event.label ? normalizeLabel(event.label) : null,
    url: event.commit_url || event.html_url || null,
    createdAt: event.created_at || event.submitted_at || new Date().toISOString()
  };
};

const formatSiteUser = (user, siteUrl) => {
  const name = user.displayName || user.steamId || 'Unknown user';
  const slug = user.customUrl || user.steamId;
  const profileUrl = `${siteUrl}/user/${encodeURIComponent(slug)}`;

  return {
    name: name.replace(/[[\]\r\n]/g, ''),
    profileUrl
  };
};

const quote = body => body
  .replace(/\r/g, '')
  .split('\n')
  .map(line => `> ${line}`)
  .join('\n');

const attributionBlock = ({ user, body, siteUrl }) => {
  const siteUser = formatSiteUser(user, siteUrl);
  const quoted = body.trim();
  const lines = [`[${siteUser.name}](${siteUser.profileUrl}) said:`];
  if (quoted) {
    lines.push('', quote(quoted));
  }

  lines.push('', '---', `*Submitted via [SteamKey.Trade](${siteUrl})*`);
  return lines.join('\n');
};

/**
 * Formats a GitHub issue or comment body with a link to the submitting site user.
 *
 * @param {Object} options - Formatting options.
 * @param {object} options.user - Site user profile.
 * @param {string} options.body - Raw comment or issue body.
 * @param {string} options.siteUrl - Public site origin.
 * @returns {string}
 */
export const formatAttributedBody = ({ user, body, siteUrl }) => attributionBlock({ user, body, siteUrl });

