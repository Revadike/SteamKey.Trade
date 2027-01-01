/**
 * Unified data fetching composable for Supabase operations.
 * Provides automatic caching and consistent data fetching patterns across the application.
 *
 * @typedef {'user' | 'user-id' | 'user-stats' | 'user-trades-with-partner' | 'user-partners' | 'user-review' | 'trade' | 'trade-apps' | 'trade-views' | 'my-recent-trades' | 'vault-counts' | 'collection' | 'master-collections' | 'collection-subcollections' | 'tradelist-collection-ids' | 'messages' | 'steamdeck-compatibility' | 'app' | 'total-users' | 'leaderboard-top3' | 'active-bundles' | 'api-keys' | 'github-issues' | 'github-issue'} SupabaseDataSourceName
 */

/**
 * Shared `useAsyncData` defaults for Supabase reads.
 * `createUseAsyncData` is a Nuxt compiler macro, so it must be an exported declaration.
 */
export const useSupabaseAsyncData = createUseAsyncData({
  lazy: true,
  server: false,
  dedupe: 'defer' // reuse in-flight request
});

/**
 * Only reuse cached payload data for the initial fetch of a key.
 * Manual refreshes, watchers and `refreshNuxtData` must always hit the handler.
 *
 * @param {string} key
 * @param {import('#app').NuxtApp} nuxtApp
 * @param {{ cause: string }} ctx
 */
const getCachedData = (key, nuxtApp, ctx) => {
  if (ctx.cause !== 'initial') {
    return undefined;
  }

  return nuxtApp.payload.data[key] ?? nuxtApp.static.data[key];
};

/**
 * @typedef {Object} SupabaseDataContext
 * @property {import('@supabase/supabase-js').SupabaseClient} supabase
 * @property {Object|null} authUser
 * @property {boolean} isLoggedIn
 * @property {typeof import('@@/supabase/functions/_entities').ApiKey} ApiKey
 * @property {typeof import('@@/supabase/functions/_entities').App} App
 * @property {typeof import('@@/supabase/functions/_entities').Collection} Collection
 * @property {typeof import('@@/supabase/functions/_entities').IssueVote} IssueVote
 * @property {typeof import('@@/supabase/functions/_entities').Review} Review
 * @property {typeof import('@@/supabase/functions/_entities').Trade} Trade
 * @property {typeof import('@@/supabase/functions/_entities').TradeMessage} TradeMessage
 * @property {typeof import('@@/supabase/functions/_entities').User} User
 * @property {typeof import('@@/supabase/functions/_entities').VaultEntry} VaultEntry
 */

/**
 * Registry of Supabase data sources.
 * Each source receives resolved params and the shared context.
 * `deep` is opt-in per source: only sources whose data is mutated in place need it.
 */
const sources = {
  'user': {
    key: ({ id }) => id ? `user-${id}` : 'user-unknown',
    handler: async ({ id }, { User }) => {
      if (!id) {
        return null;
      }

      try {
        const user = new User(id);
        await user.load();
        return user.toObject();
      } catch (err) {
        if (err.code === 'PGRST116') {
          throw createError({
            statusCode: 404,
            statusMessage: 'User not found',
            message: 'The user you are looking for does not exist',
            fatal: true
          });
        }

        throw err;
      }
    },
    cache: true,
    deep: true
  },

  'user-id': {
    key: ({ steamId }) => steamId ? `user-id-${steamId}` : 'user-id-unknown',
    handler: async ({ steamId }, { supabase, User }) => {
      if (!steamId) {
        return null;
      }

      const users = await User.query(supabase, [
        { filter: 'eq', params: [User.fields.steamId, steamId] },
        { filter: 'limit', params: [1] }
      ]);
      if (users?.length > 0) {
        return users[0].id;
      }

      return null;
    },
    cache: true
  },

  'user-stats': {
    key: ({ id }) => id ? `user-stats-${id}` : 'user-stats-unknown',
    handler: async ({ id }, { User }) => {
      if (!id) {
        return null;
      }

      const user = new User(id);
      return user.getStatistics();
    },
    cache: true
  },

  'user-trades-with-partner': {
    key: ({ partnerId }) => partnerId ? `user-trades-with-${partnerId}` : 'user-trades-with-unknown',
    handler: async ({ partnerId }, { authUser, isLoggedIn, User }) => {
      if (!isLoggedIn || !partnerId || authUser.id === partnerId) {
        return null;
      }

      const user = new User(authUser.id);
      return user.getTotalTradesWithUser(partnerId);
    },
    cache: true
  },

  'user-partners': {
    key: ({ id }) => id ? `user-partners-${id}` : 'user-partners-unknown',
    handler: async ({ id }, { User }) => {
      const user = new User(id);
      return user.getTradePartners();
    },
    cache: true
  },

  'user-review': {
    key: ({ subjectId }) => subjectId ? `user-review-${subjectId}` : 'user-review-unknown',
    handler: async ({ subjectId }, { supabase, authUser, Review }) => {
      if (!subjectId) {
        return null;
      }

      const reviews = await Review.query(supabase, [
        { filter: 'eq', params: [Review.fields.subjectId, subjectId] },
        { filter: 'eq', params: [Review.fields.userId, authUser.id] }
      ]);
      if (reviews.length) {
        return reviews[0].toObject();
      }

      return {
        ...new Review().toObject(),
        userId: authUser.id,
        subjectId
      };
    },
    cache: false,
    deep: true
  },

  'trade': {
    key: ({ id }) => id ? `trade-${id}` : 'trade-unknown',
    handler: async ({ id }, { Trade }) => {
      if (!id) {
        return null;
      }

      try {
        const instance = new Trade(id);
        await instance.load();
        return instance.toObject();
      } catch (err) {
        if (err.code === 'PGRST116') {
          throw createError({
            statusCode: 404,
            statusMessage: 'Trade not found',
            message: 'The trade you are looking for does not exist',
            fatal: true
          });
        }

        throw err;
      }
    },
    cache: false,
    deep: true
  },

  'trade-apps': {
    key: ({ id }) => id ? `trade-apps-${id}` : 'trade-apps-unknown',
    handler: async ({ id }, { Trade }) => {
      if (!id) {
        return { sender: [], receiver: [] };
      }

      const instance = new Trade(id);
      const apps = await instance.getApps(true);
      return {
        sender: apps.filter(app => app.trade.senderId === app.userId),
        receiver: apps.filter(app => app.trade.receiverId === app.userId)
      };
    },
    cache: false,
    deep: true
  },

  'trade-views': {
    key: ({ id }) => id ? `trade-views-${id}` : 'trade-views-unknown',
    handler: async ({ id }, { Trade }) => {
      if (!id) {
        return [];
      }

      const instance = new Trade(id);
      return instance.getViews(true);
    },
    cache: false
  },

  'my-recent-trades': {
    key: () => 'my-recent-trades',
    handler: async ({ limit }, { supabase, authUser, isLoggedIn, Trade }) => {
      if (!isLoggedIn) {
        return [];
      }

      return Trade.query(supabase, [
        {
          filter: 'or',
          params: [`${Trade.fields.senderId}.eq.${authUser.id},${Trade.fields.receiverId}.eq.${authUser.id}`]
        },
        { filter: 'order', params: [Trade.fields.createdAt, { ascending: false }] },
        { filter: 'limit', params: [limit || 10] }
      ]);
    },
    cache: false
  },

  'vault-counts': {
    key: () => 'vault-counts',
    handler: async (_, { supabase, authUser, App, VaultEntry }) => {
      const vaultSelect = `*,
        ${VaultEntry.table}!inner(
          ${VaultEntry.fields.userId},
          ${VaultEntry.fields.tradeId},
          is_sent
        )`;
      const baseQuery = select => supabase
        .from(App.table)
        .select(select, { count: 'exact', head: true })
        .eq(`${VaultEntry.table}.${VaultEntry.fields.userId}`, authUser.id);
      const tradedQuery = () => baseQuery(vaultSelect)
        .not(`${VaultEntry.table}.${VaultEntry.fields.tradeId}`, 'is', null);

      const [unsent, sent, received] = await Promise.all([
        baseQuery(vaultSelect).is(`${VaultEntry.table}.${VaultEntry.fields.tradeId}`, null),
        tradedQuery().eq(`${VaultEntry.table}.is_sent`, true),
        tradedQuery().eq(`${VaultEntry.table}.is_sent`, false)
      ]);

      return {
        unsent: unsent.count || 0,
        sent: sent.count || 0,
        received: received.count || 0
      };
    },
    cache: false,
    deep: true
  },

  'collection': {
    key: ({ id }) => id ? `collection-${id}` : 'collection-unknown',
    handler: async ({ id }, { Collection }) => {
      if (!id) {
        return null;
      }

      try {
        const instance = new Collection(id);
        await instance.load();
        return instance.toObject();
      } catch (err) {
        if (err.code === 'PGRST116') {
          throw createError({
            statusCode: 404,
            statusMessage: 'Collection not found',
            message: 'The collection you are looking for does not exist',
            fatal: true
          });
        }

        throw err;
      }
    },
    cache: false,
    deep: true
  },

  'master-collections': {
    key: ({ userId }) => userId ? `master-collections-${userId}` : 'master-collections-unknown',
    handler: async ({ userId }, { supabase, Collection }) => {
      if (!userId) {
        return [];
      }

      const masterTypes = [
        Collection.enums.type.library,
        Collection.enums.type.wishlist,
        Collection.enums.type.blacklist,
        Collection.enums.type.tradelist
      ];

      const collections = await Promise.all(masterTypes.map(async (type) => {
        const masterCollection = await Collection.getMasterCollection(supabase, userId, type);
        return masterCollection ? masterCollection.toObject() : null;
      }));

      return collections.filter(Boolean);
    },
    cache: false,
    defaultOptions: {
      default: () => []
    }
  },

  'collection-subcollections': {
    key: ({ id }) => id ? `collection-subcollections-${id}` : 'collection-subcollections-unknown',
    handler: async ({ id }, { Collection }) => {
      if (!id) {
        return [];
      }

      const instance = new Collection(id);
      const subcollections = await instance.getSubcollections();
      return subcollections.map(instance => instance.toObject());
    },
    cache: false,
    defaultOptions: {
      default: () => []
    }
  },

  'tradelist-collection-ids': {
    key: ({ userId }) => userId ? `tradelist-collection-ids-${userId}` : 'tradelist-collection-ids-unknown',
    handler: ({ userId }, { Collection, supabase }) => Collection.getTradelistIds(supabase, userId),
    cache: false,
    defaultOptions: {
      default: () => []
    }
  },

  'messages': {
    // TODO: Add pagination
    key: ({ tradeId }) => tradeId ? `messages-${tradeId}` : 'messages-unknown',
    handler: async ({ tradeId }, { supabase, TradeMessage }) => {
      if (!tradeId) {
        return [];
      }

      return TradeMessage.query(supabase, [
        { filter: 'eq', params: [TradeMessage.fields.tradeId, tradeId] },
        { filter: 'order', params: [TradeMessage.fields.createdAt, { ascending: true }] }
      ]);
    },
    cache: false,
    deep: true
  },

  'steamdeck-compatibility': {
    key: ({ appid }) => appid ? `steamdeck-compatibility-${appid}` : 'steamdeck-compatibility-unknown',
    handler: async ({ appid }, { supabase }) => {
      if (!appid) {
        return null;
      }

      const { error, data } = await supabase.functions.invoke('steamdeck-compatibility-report', {
        body: { appid }
      });
      if (error) {
        throw error;
      }

      return data;
    },
    cache: true,
    defaultOptions: {
      immediate: false
    }
  },

  'app': {
    key: ({ id }) => id ? `app-${id}` : 'app-unknown',
    handler: async ({ id }, { App }) => {
      const instance = new App(id);
      if (!id) {
        return instance.toObject();
      }

      try {
        await instance.load();
        return instance.toObject();
      } catch (err) {
        if (err.code === 'PGRST116') {
          return instance.toObject();
        }

        throw createError({
          statusCode: 500,
          statusMessage: 'Internal Server Error',
          message: 'An error occurred while loading the app',
          fatal: true
        });
      }
    },
    cache: true
  },

  'total-users': {
    key: () => 'total-users',
    handler: async (_, { supabase, User }) => {
      const { count } = await supabase
        .from(User.table)
        .select('', { count: 'exact', head: true });
      return count;
    },
    cache: true
  },

  'leaderboard-top3': {
    key: ({ stat }) => stat ? `leaderboard-top3-${stat}` : 'leaderboard-top3-unknown',
    handler: async ({ stat }, { supabase, User }) => {
      if (!stat) {
        return [];
      }

      const { data, error } = await supabase
        .from(User.statistics.table)
        .select(`
          ${User.statistics.fields.userId},
          ${stat},
          ${User.statistics.fields.totalUniqueTrades},
          ${User.statistics.fields.totalDeclinedTrades},
          ${User.statistics.fields.totalReviewsReceived},
          ${User.statistics.fields.avgSpeed}
        `)
        .order(stat, { ascending: false, nullsFirst: false })
        .order(`${User.statistics.fields.totalUniqueTrades}`, { ascending: false, nullsFirst: false })
        .limit(3);
      if (error) {
        throw error;
      }

      return data.map(record => User.fromDB(record, User.statistics.fields));
    },
    cache: true
  },

  'active-bundles': {
    key: () => 'active-bundles',
    handler: async (_, { supabase, Collection }) => {
      const { data, error } = await supabase
        .from(Collection.table)
        .select(`*,
          parents:${Collection.relations.table}!${Collection.relations.fields.collectionId}(${Collection.relations.fields.parentId}),
          subcollections:${Collection.relations.table}!${Collection.relations.fields.parentId}(
            collection:${Collection.table}!${Collection.relations.fields.collectionId}(*)
          )`)
        .eq(Collection.fields.type, Collection.enums.type.bundle)
        .or(`${Collection.fields.endsAt}.is.null,${Collection.fields.endsAt}.gt.${new Date().toISOString()}`)
        .order(Collection.fields.endsAt, { ascending: true, nullsFirst: false });

      if (error) {
        throw error;
      }

      // Filter to only parent bundles (no parents) and transform
      return (data || [])
        .filter(bundle => !bundle.parents || bundle.parents.length === 0)
        .slice(0, 10)
        .map(bundle => ({
          ...bundle,
          subcollections: bundle.subcollections?.map(s => s.collection).filter(Boolean) || [],
          parents: undefined // Clean up the parents field
        }));
    },
    cache: true,
    defaultOptions: {
      default: () => []
    }
  },

  'api-keys': {
    key: ({ userId }) => userId ? `api-keys-${userId}` : 'api-keys-unknown',
    handler: async (_, { supabase, ApiKey }) => (await ApiKey.list(supabase)).map(apiKey => apiKey.toObject()),
    cache: true,
    defaultOptions: {
      default: () => []
    }
  },

  'github-issues': {
    key: (_, { authUser } = {}) => `github-issues-open-${authUser?.id || 'anon'}`,
    handler: async (_, { supabase }) => {
      const { data, error } = await supabase.functions.invoke('github', {
        body: {
          action: 'list'
        }
      });
      if (error) {
        throw error;
      }

      return data || { items: [] };
    },
    cache: true,
    deep: true,
    defaultOptions: {
      default: () => ({ items: [] })
    }
  },

  'github-issue': {
    key: ({ number }, { authUser } = {}) => number ? `github-issue-${number}-${authUser?.id || 'anon'}` : 'github-issue-unknown',
    handler: async ({ number }, { supabase }) => {
      if (!number) {
        return null;
      }

      const { data, error } = await supabase.functions.invoke('github', {
        body: {
          action: 'issue',
          number: Number(number)
        }
      });
      if (error) {
        throw error;
      }

      return data;
    },
    cache: true,
    deep: true,
    defaultOptions: {
      default: () => null
    }
  }
};

/**
 * Unified data fetching composable for Supabase operations.
 * Provides automatic caching and consistent data fetching patterns across the application.
 *
 * @param {SupabaseDataSourceName} name - The name of the data definition to use
 * @param {Object} [rawParams] - Parameters to pass to the data fetcher; refs/getters are resolved reactively
 * @param {Object} [options] - Additional options to override defaults (watch, dedupe, timeout, server, lazy, default, transform, pick)
 * @returns {{ data: Ref, status: Ref, pending: Ref, error: Ref, refresh: Function, execute: Function, clear: Function }}
 *
 * @example
 * const { data: user, error } = useSupabaseData('user', { id: userId });
 * const { data: trades, refresh } = useSupabaseData('my-recent-trades');
 */
export const useSupabaseData = (name, rawParams = {}, options = {}) => {
  const source = sources[name];
  if (!source) {
    throw new Error(`Unknown data definition: ${name}`);
  }

  const { ApiKey, App, User, Trade, Collection, IssueVote, Review, TradeMessage, VaultEntry } = useORM();
  const supabase = useSupabaseClient();
  const { user: authUser, isLoggedIn } = useAuthStore();
  const ctx = { supabase, authUser, isLoggedIn, ApiKey, App, User, Trade, Collection, IssueVote, Review, TradeMessage, VaultEntry };

  const resolveParams = () => Object.fromEntries(
    Object.entries(rawParams).map(([key, value]) => [key, toValue(value)])
  );

  return useSupabaseAsyncData(
    () => source.key(resolveParams(), ctx),
    () => source.handler(resolveParams(), ctx),
    {
      deep: source.deep ?? false,
      getCachedData: source.cache ? getCachedData : undefined,
      ...source.defaultOptions,
      ...options
    }
  );
};
