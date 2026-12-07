const MAX_SEARCH_BATCH_SIZE = 20;
const DEFAULT_SEARCH_LIMIT = 20;
const APPID_QUERY_PATTERN = /^[1-9]\d{0,9}$/;

/**
 * User-facing match quality descriptors keyed by confidence band.
 * Popularity is never part of the score, so these reflect title similarity only.
 */
export const MATCH_QUALITIES = Object.freeze({
  appid: Object.freeze({ key: 'appid', label: 'App ID match', color: 'success' }),
  exact: Object.freeze({ key: 'exact', label: 'Exact match', color: 'success' }),
  strong: Object.freeze({ key: 'strong', label: 'Strong match', color: 'success' }),
  likely: Object.freeze({ key: 'likely', label: 'Likely match', color: 'info' }),
  weak: Object.freeze({ key: 'weak', label: 'Weak match', color: 'warning' }),
  manual: Object.freeze({ key: 'manual', label: 'Manual match', color: 'primary' })
});

/**
 * Map a normalized confidence score to its user-facing quality descriptor.
 * @param {number} confidence Normalized score in the range [0, 1].
 * @returns {{ key: string, label: string, color: string }} The matching descriptor.
 */
export const getMatchQuality = (confidence) => {
  if (confidence >= 0.9995) {
    return MATCH_QUALITIES.exact;
  }

  if (confidence >= 0.85) {
    return MATCH_QUALITIES.strong;
  }

  if (confidence >= 0.6) {
    return MATCH_QUALITIES.likely;
  }

  return MATCH_QUALITIES.weak;
};

/**
 * Whether the best results are tied, so a single option must not be preselected.
 * @param {Array<{ confidence?: number }>} results Ranked search results.
 * @returns {boolean} True when more than one result shares the top confidence.
 */
export const hasAmbiguousTopMatch = (results = []) => {
  if (results.length < 2) {
    return false;
  }

  const topConfidence = Number(results[0]?.confidence ?? 0);
  return results.filter(result => Number(result.confidence ?? 0) === topConfidence).length > 1;
};

/**
 * Return the top result only when it is both confident and unambiguous.
 * @param {Array<{ confidence?: number, quality?: { key?: string } }>} results Ranked results.
 * @returns {object|null} The top result, or null when the user must choose.
 */
export const getTopMatch = (results = []) => {
  const top = results[0];
  if (!top || top.quality?.key === 'weak' || hasAmbiguousTopMatch(results)) {
    return null;
  }

  return top;
};

/**
 * Composable for searching apps through Supabase-backed ORM helpers.
 *
 * Provides two async methods:
 * - `search(query, limit)`: searches a single query string and returns a flat array of mapped results.
 * - `searchMany(queries, limit)`: searches one or more queries, preserving the original input order and returning
 *   an array of `{ query, results }` objects.
 *
 * Each result carries `score` (1 - confidence) for legacy callers, `confidence`, and a `quality`
 * descriptor with a label and Vuetify color. Numeric queries that resolve to an app id are labelled
 * "App ID match".
 *
 * Empty or whitespace-only queries return an empty result set.
 *
 * @returns {{
 *   search: (query: string, limit?: number) => Promise<Array<any>>,
 *   searchMany: (queries: string | string[], limit?: number) => Promise<Array<{ query: string, results: Array<any> }>>,
 *   MATCH_QUALITIES: Record<string, { key: string, label: string, color: string }>,
 *   getMatchQuality: (confidence: number) => { key: string, label: string, color: string },
 *   hasAmbiguousTopMatch: (results: Array<{ confidence?: number }>) => boolean,
 *   getTopMatch: (results: Array<{ confidence?: number, quality?: { key?: string } }>) => object | null
 * }} An object containing app search helpers and match quality metadata.
 */
export const useSearchApps = () => {
  const supabase = useSupabaseClient();
  const { App } = useORM();

  const searchMany = async (queries, limit = DEFAULT_SEARCH_LIMIT) => {
    const queryEntries = (Array.isArray(queries) ? queries : [queries]).map((query, index) => ({
      index,
      raw: `${query ?? ''}`,
      normalized: `${query ?? ''}`.trim()
    }));

    const uniqueQueries = [...new Set(queryEntries.map(entry => entry.normalized).filter(Boolean))];
    const resultsByQuery = Object.fromEntries(uniqueQueries.map(query => [query, []]));

    for (let i = 0; i < uniqueQueries.length; i += MAX_SEARCH_BATCH_SIZE) {
      const batch = uniqueQueries.slice(i, i + MAX_SEARCH_BATCH_SIZE);
      const rows = await App.search(supabase, batch, limit);

      rows.forEach((row) => {
        const key = `${row.query ?? ''}`.trim();
        if (!resultsByQuery[key]) {
          resultsByQuery[key] = [];
        }

        const confidence = Math.min(1, Math.max(0, Number(row.confidence || 0)));
        const appIdMatch = APPID_QUERY_PATTERN.test(key) && Number(key) === Number(row.id);

        resultsByQuery[key].push({
          item: {
            appid: row.id,
            names: [row.title].concat(row.altTitles || []),
            header: row.header,
            type: row.type
          },
          score: 1 - confidence,
          confidence,
          quality: appIdMatch ? MATCH_QUALITIES.appid : getMatchQuality(confidence)
        });
      });
    }

    return queryEntries
      .sort((a, b) => a.index - b.index)
      .map(({ raw, normalized }) => ({
        query: raw,
        results: normalized ? (resultsByQuery[normalized] || []) : []
      }));
  };

  const search = async (query, limit = DEFAULT_SEARCH_LIMIT) => {
    const [{ results = [] } = {}] = await searchMany([query], limit);
    return results;
  };

  return {
    search,
    searchMany,
    MATCH_QUALITIES,
    getMatchQuality,
    hasAmbiguousTopMatch,
    getTopMatch
  };
};
