/**
 * Store your personal app collections.
 *
 * @type {StoreDefinition<"collections", {
 *   library: Array,
 *   wishlist: Array,
 *   tradelist: Array,
 *   blacklist: Array,
 *   revision: number,
 * }>}
 */
export const useCollectionsStore = defineStore('collections', () => {
  const library = shallowRef([]);
  const wishlist = shallowRef([]);
  const tradelist = shallowRef([]);
  const blacklist = shallowRef([]);
  const revision = ref(0);

  let channel = null;
  let refreshTimer = null;

  const collectionSets = {
    library: computed(() => new Set(library.value)),
    wishlist: computed(() => new Set(wishlist.value)),
    tradelist: computed(() => new Set(tradelist.value)),
    blacklist: computed(() => new Set(blacklist.value))
  };

  const inCollection = computed(() => (type, appid) => {
    if (typeof type !== 'string' || isNaN(appid)) {
      return false;
    }

    const collectionSet = collectionSets[type];
    if (!collectionSet) {
      return false;
    }

    return collectionSet.value.has(Number(appid));
  });

  const inLibrary = computed(() => (appid) => {
    return inCollection.value('library', appid);
  });

  const inWishlist = computed(() => (appid) => {
    return inCollection.value('wishlist', appid);
  });

  const inTradelist = computed(() => (appid) => {
    return inCollection.value('tradelist', appid);
  });

  const inBlacklist = computed(() => (appid) => {
    return inCollection.value('blacklist', appid);
  });

  const setCollection = (type, appids) => {
    if (typeof type !== 'string' || !Array.isArray(appids)) {
      return;
    }

    const collection = { library, wishlist, tradelist, blacklist }[type];
    if (!collection) {
      return;
    }

    collection.value = [...new Set(appids.map(Number).filter(Boolean))];
  };

  const setLibrary = (appids) => {
    return setCollection('library', appids);
  };

  const setWishlist = (appids) => {
    return setCollection('wishlist', appids);
  };

  const setTradelist = (appids) => {
    return setCollection('tradelist', appids);
  };

  const setBlacklist = (appids) => {
    return setCollection('blacklist', appids);
  };

  /**
   * Reloads the cached master collections. Bursts of changes (e.g. one trade touching
   * several collections) are coalesced into a single request.
   */
  const refresh = () => {
    clearTimeout(refreshTimer);
    refreshTimer = setTimeout(async () => {
      const { user } = useAuthStore();
      if (!user?.id) {
        return;
      }

      const { Collection } = useORM();
      try {
        const masterCollections = await Collection.getMasterCollectionsApps(useSupabaseClient(), user.id);

        // Skip when the session changed while fetching, so another user's cache never leaks
        if (useAuthStore().user?.id !== user.id) {
          return;
        }

        for (const type in masterCollections || {}) {
          setCollection(type, masterCollections[type] || []);
        }

        revision.value += 1;
      } catch (error) {
        console.error('Error fetching master collections:', error);
      }
    }, 500);
  };

  const unsubscribe = () => {
    if (!channel) {
      return;
    }

    useSupabaseClient().removeChannel(channel);
    channel = null;
  };

  /**
   * Subscribes to changes of the current user's collections. Every master collection
   * membership change bumps its `updated_at`, which is what this listens for.
   */
  const subscribe = () => {
    const { user } = useAuthStore();
    if (channel || !user?.id) {
      return;
    }

    channel = useSupabaseClient()
      .channel(`collections-${user.id}`)
      .on('postgres_changes', {
        event: '*',
        schema: 'public',
        table: 'collections',
        filter: `user_id=eq.${user.id}`
      }, () => refresh())
      .subscribe((status) => {
        // Changes are missed while the channel is down, so reload after connecting
        if (status === 'SUBSCRIBED') {
          refresh();
        }
      });
  };

  const reset = () => {
    unsubscribe();
    clearTimeout(refreshTimer);
    library.value = [];
    wishlist.value = [];
    tradelist.value = [];
    blacklist.value = [];
  };

  return {
    library,
    wishlist,
    tradelist,
    blacklist,
    revision,
    inCollection,
    inLibrary,
    inWishlist,
    inTradelist,
    inBlacklist,
    setCollection,
    setLibrary,
    setWishlist,
    setTradelist,
    setBlacklist,
    refresh,
    subscribe,
    reset
  };
});
