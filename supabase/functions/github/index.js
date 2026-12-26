import { serve } from '../_helpers/edge.js';
import { getSiteUrl } from '../_helpers/api.js';
import { supabaseAdmin } from '../_helpers/supabase.js';
import {
  filterIssues,
  formatAttributedBody,
  getRepository,
  githubRead,
  githubRequest,
  normalizeActivity,
  normalizeComment,
  normalizeIssue,
  normalizeIssueSummary
} from '../_helpers/github.js';
import { IssueVote, User } from '../_entities/index.js';

const TYPE_CONFIG = {
  idea: 'Type: Feature',
  bug: 'Type: Bug'
};
const GITHUB_PAGE_SIZE = 100;
const MAX_LIST_PAGES = 10;
const TITLE_MAX = 256;
const BODY_MAX = 10000;
const COMMENT_MAX = 5000;
const RATE_LIMIT_WINDOW_MS = 5 * 60 * 1000;
const LIST_CACHE_TTL_MS = 30 * 1000;

// Bounded in-memory per-user write throttles and short list cache; acceptable for this simple integration.
const writeRateLimits = new Map();
const voteRateLimits = new Map();
const listCache = new Map();

const badRequest = (message) => {
  const error = new Error(message);
  error.status = 400;
  return error;
};

const authError = (message = 'Please log in to continue') => {
  const error = new Error(message);
  error.status = 401;
  return error;
};

const assertIssue = (issue) => {
  if (issue && !issue.pull_request) {
    return issue;
  }

  const error = new Error('Issue not found');
  error.status = 404;
  throw error;
};

const normalizeText = value => typeof value === 'string' ? value.trim() : '';

const validateIssueNumber = (value) => {
  const number = Number(value);
  if (!Number.isInteger(number) || number < 1) {
    throw badRequest('A valid issue number is required');
  }

  return number;
};

const getAuthUser = async (req) => {
  const authHeader = req.headers.get('Authorization') || '';
  const token = authHeader.replace(/^Bearer\s+/i, '').trim();
  if (!token) {
    return null;
  }

  const { data, error } = await supabaseAdmin.auth.getUser(token);
  if (error || !data?.user) {
    return null;
  }

  return data.user;
};

const requireUser = async (req) => {
  const authUser = await getAuthUser(req);
  if (!authUser) {
    throw authError();
  }

  const { data } = await supabaseAdmin
    .from(User.table)
    .select([
      User.fields.id,
      User.fields.steamId,
      User.fields.customUrl,
      User.fields.displayName
    ].join(', '))
    .eq(User.fields.id, authUser.id)
    .maybeSingle();

  if (!data) {
    throw authError();
  }

  return User.fromDB(data);
};

const checkRateLimit = (store, key, limit) => {
  const now = Date.now();
  for (const [userKey, timestamps] of store) {
    const recent = timestamps.filter(timestamp => now - timestamp < RATE_LIMIT_WINDOW_MS);
    if (recent.length) {
      store.set(userKey, recent);
    } else {
      store.delete(userKey);
    }
  }

  const timestamps = store.get(key) || [];
  if (timestamps.length >= limit) {
    const error = new Error('You are doing that too often, try again later');
    error.status = 429;
    throw error;
  }

  store.set(key, [...timestamps, now]);
};

const fetchAllIssues = async (repo) => {
  const issues = [];
  for (let page = 1; page <= MAX_LIST_PAGES; page += 1) {
    const params = new URLSearchParams({
      state: 'open',
      page: String(page),
      per_page: String(GITHUB_PAGE_SIZE)
    });
    const rawIssues = await githubRead(`/repos/${repo}/issues?${params.toString()}`);
    issues.push(...filterIssues(rawIssues || []));
    if ((rawIssues || []).length < GITHUB_PAGE_SIZE) {
      break;
    }
  }

  return issues;
};

const listIssues = async (_, req) => {
  const repo = getRepository();
  const now = Date.now();

  let cached = listCache.get(repo);
  if (!cached || cached.expiresAt <= now) {
    const fetched = await fetchAllIssues(repo);
    cached = { value: fetched, expiresAt: now + LIST_CACHE_TTL_MS };
    listCache.set(repo, cached);
  }

  const issues = cached.value;
  const issueNumbers = issues.map(issue => issue.number);
  const [counts, authUser] = await Promise.all([
    IssueVote.counts(supabaseAdmin, issueNumbers),
    getAuthUser(req)
  ]);
  const votedIssueNumbers = authUser?.id && issueNumbers.length
    ? await IssueVote.forUser(supabaseAdmin, { issueNumbers, userId: authUser.id })
    : [];

  const items = issues
    .map(issue => ({
      ...normalizeIssueSummary(issue),
      voteCount: counts[issue.number] || 0,
      voted: votedIssueNumbers.includes(issue.number)
    }))
    .sort((a, b) => b.voteCount - a.voteCount
      || new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime());

  return { items };
};

const loadIssue = async (number) => {
  const repo = getRepository();
  const [rawIssue, rawComments, rawTimeline] = await Promise.all([
    githubRead(`/repos/${repo}/issues/${number}`),
    githubRead(`/repos/${repo}/issues/${number}/comments?per_page=100`),
    githubRead(`/repos/${repo}/issues/${number}/timeline?per_page=100`)
  ]);
  assertIssue(rawIssue);

  return {
    issue: normalizeIssue(rawIssue),
    comments: (rawComments || []).map(normalizeComment),
    activity: (rawTimeline || [])
      .filter(event => event?.event && event.event !== 'commented')
      .map(normalizeActivity)
  };
};

const getIssue = async ({ number }, req) => {
  const issueNumber = validateIssueNumber(number);
  const [feed, count, authUser] = await Promise.all([
    loadIssue(issueNumber),
    IssueVote.count(supabaseAdmin, issueNumber),
    getAuthUser(req)
  ]);

  let voted = false;
  if (authUser?.id) {
    const votedNumbers = await IssueVote.forUser(supabaseAdmin, {
      issueNumbers: [issueNumber],
      userId: authUser.id
    });
    voted = votedNumbers.includes(issueNumber);
  }

  return {
    ...feed,
    issue: {
      ...feed.issue,
      voteCount: count,
      voted
    }
  };
};

const voteIssue = async ({ number, vote }, req) => {
  const issueNumber = validateIssueNumber(number);
  if (typeof vote !== 'boolean') {
    throw badRequest('A vote value is required');
  }

  const user = await requireUser(req);
  checkRateLimit(voteRateLimits, user.id, 10);

  // Confirm the issue exists and is an actual issue (not a pull request).
  const repo = getRepository();
  const issue = await githubRead(`/repos/${repo}/issues/${issueNumber}`);
  assertIssue(issue);

  if (vote) {
    await IssueVote.vote(supabaseAdmin, { issueNumber, userId: user.id });
  } else {
    await IssueVote.unvote(supabaseAdmin, { issueNumber, userId: user.id });
  }

  return {
    voted: vote,
    count: await IssueVote.count(supabaseAdmin, issueNumber)
  };
};

const createIssue = async ({ title, body, type }, req) => {
  const user = await requireUser(req);
  const cleanType = normalizeText(type) || 'idea';
  const label = TYPE_CONFIG[cleanType];
  if (!label) {
    throw badRequest('Invalid feedback type');
  }

  const cleanTitle = normalizeText(title);
  const cleanBody = typeof body === 'string' ? body.trim() : '';
  if (!cleanTitle) {
    throw badRequest('A title is required');
  }

  if (cleanTitle.length > TITLE_MAX) {
    throw badRequest(`Title must be ${TITLE_MAX} characters or fewer`);
  }

  if (cleanBody.length > BODY_MAX) {
    throw badRequest(`Description must be ${BODY_MAX} characters or fewer`);
  }

  checkRateLimit(writeRateLimits, user.id, 3);

  const repo = getRepository();
  const issue = await githubRequest(`/repos/${repo}/issues`, {
    method: 'POST',
    body: {
      title: cleanTitle,
      body: formatAttributedBody({ user, body: cleanBody, siteUrl: getSiteUrl(req) }),
      labels: [label]
    }
  });
  listCache.clear();

  try {
    await IssueVote.vote(supabaseAdmin, { issueNumber: issue.number, userId: user.id });
  } catch (error) {
    console.error('Failed to auto-upvote created issue', error);
  }

  return {
    number: issue.number,
    url: issue.html_url
  };
};

const commentOnIssue = async ({ number, body }, req) => {
  const issueNumber = validateIssueNumber(number);
  const user = await requireUser(req);
  const cleanBody = typeof body === 'string' ? body.trim() : '';
  if (!cleanBody) {
    throw badRequest('A comment is required');
  }

  if (cleanBody.length > COMMENT_MAX) {
    throw badRequest(`Comment must be ${COMMENT_MAX} characters or fewer`);
  }

  checkRateLimit(writeRateLimits, user.id, 3);

  const repo = getRepository();
  const issue = await githubRead(`/repos/${repo}/issues/${issueNumber}`);
  assertIssue(issue);

  const comment = await githubRequest(`/repos/${repo}/issues/${issueNumber}/comments`, {
    method: 'POST',
    body: {
      body: formatAttributedBody({
        user,
        body: cleanBody,
        siteUrl: getSiteUrl(req)
      })
    }
  });
  listCache.clear();

  return {
    id: comment.id,
    url: comment.html_url
  };
};

const actions = {
  list: listIssues,
  issue: getIssue,
  vote: voteIssue,
  create: createIssue,
  comment: commentOnIssue
};

const github = async (data, req) => {
  const action = normalizeText(data?.action);
  if (!Object.hasOwn(actions, action)) {
    throw badRequest('Unknown action');
  }

  return actions[action](data, req);
};

serve(github);
