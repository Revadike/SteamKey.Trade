<script setup>
  import { formatNumber, isRecent } from '~/assets/js/format';

  const PAGE_SIZE = 20;
  const INITIAL_HYDRATION_LIMIT = 30;
  const MAX_TRADE_URL_APPS = 200;

  const { App, Collection, User } = useORM();
  const snackbarStore = useSnackbarStore();
  const { user: authUser } = storeToRefs(useAuthStore());
  const { inTradelist, inWishlist } = useCollectionsStore();
  const { online } = storeToRefs(usePresenceStore());
  const supabase = useSupabaseClient();
  const route = useRoute();
  const router = useRouter();

  const MATCH_APP_FIELDS = [
    App.fields.id,
    App.fields.title,
    App.fields.altTitles,
    App.fields.header,
    App.fields.type,
    App.fields.marketPrice,
    App.fields.website
  ];

  const parseNumberParam = (val) => {
    if (val === null || val === undefined || val === '') {
      return null;
    }

    const parsed = Number(val);
    return Number.isNaN(parsed) ? null : parsed;
  };

  const haveApp = useSearchParam('have', null, {
    get: parseNumberParam,
    set: val => String(val)
  });

  const wantApp = useSearchParam('want', null, {
    get: parseNumberParam,
    set: val => String(val)
  });

  const selectedUser = useSearchParam('user', null);
  const wishlistCollectionId = useSearchParam('wishlist', null);

  const selectedRegions = useSearchParam('regions', [], {
    get: val => typeof val === 'string'
      ? val.split(',').filter(Boolean)
      : (Array.isArray(val) ? val.filter(Boolean) : []),
    set: val => Array.isArray(val) ? val.join(',') : ''
  });

  const discordOnly = useSearchParam('discord', false, {
    get: val => val === '1' || val === 'true' || val === true,
    set: val => val ? '1' : ''
  });

  const matchType = useSearchParam('type', 'mutual', {
    get: val => ['mutual', 'partial', 'all'].includes(val) ? val : 'mutual'
  });

  const sortBy = useSearchParam('sort', 'last_active', {
    get: val => ['last_active', 'completed_trades', 'match_score'].includes(val) ? val : 'last_active'
  });

  const matchTypeOptions = [
    {
      value: 'mutual',
      title: 'Mutual',
      description: 'Both sides have at least one item the other wants'
    },
    {
      value: 'partial',
      title: 'Partial',
      description: 'At least one side has something the other wants'
    },
    {
      value: 'all',
      title: 'Everything',
      description: 'Show all matching users, even with zero item overlap'
    }
  ];

  const sortOptions = [
    {
      value: 'last_active',
      title: 'Last online',
      icon: 'mdi-clock-outline'
    },
    {
      value: 'completed_trades',
      title: 'Completed trades',
      icon: 'mdi-handshake-outline'
    },
    {
      value: 'match_score',
      title: 'Best match',
      icon: 'mdi-star-circle-outline'
    }
  ];

  const matchSides = [
    {
      key: 'have',
      label: 'You have',
      suffix: 'they want',
      icon: 'mdi-swap-horizontal',
      emptyText: 'Nothing to offer'
    },
    {
      key: 'want',
      label: 'They have',
      suffix: 'you want',
      icon: 'mdi-heart-circle-outline',
      emptyText: 'Nothing you want'
    }
  ];

  const countryOptions = Object.values(User.enums.country)
    .map(code => ({
      title: `${User.labels[code]} (${code})`,
      value: code
    }))
    .sort((a, b) => a.title.localeCompare(b.title));

  const matches = ref([]);
  const totalCount = ref(0);
  const offset = ref(0);
  const hasMore = ref(false);
  const initialLoading = ref(false);
  const loadingMore = ref(false);
  const loadError = ref(false);
  const hasLoadedOnce = ref(false);
  const scrollGeneration = ref(0);

  const { data: selectedUserProfile } = useSupabaseData('user', { id: () => selectedUser.value });

  // Shared in-memory app cache across match cards to avoid N+1 requests
  const appsCache = shallowReactive({});
  const expandedSides = reactive({});
  const expandingSides = reactive({});

  const selectedWishlistMeta = ref(null);
  watch(wishlistCollectionId, async (id) => {
    if (!id) {
      selectedWishlistMeta.value = null;
      return;
    }

    if (selectedWishlistMeta.value?.id === id) {
      return;
    }

    try {
      const instance = new Collection(id);
      await instance.load();
      if (wishlistCollectionId.value === id) {
        selectedWishlistMeta.value = instance.toObject();
      }
    } catch {
      if (wishlistCollectionId.value === id) {
        selectedWishlistMeta.value = null;
        wishlistCollectionId.value = null;
        snackbarStore.set('warning', 'Selected wishlist collection could not be loaded');
      }
    }
  }, { immediate: true });

  const swapApps = async () => {
    if (!haveApp.value && !wantApp.value) {
      return;
    }

    const nextQuery = { ...route.query };
    const prevHave = haveApp.value;
    const prevWant = wantApp.value;

    if (prevWant) {
      nextQuery.have = String(prevWant);
    } else {
      delete nextQuery.have;
    }

    if (prevHave) {
      nextQuery.want = String(prevHave);
    } else {
      delete nextQuery.want;
    }

    await router.replace({ query: nextQuery }, { shallow: true });
  };

  const onSelectUser = async (userId) => {
    const nextQuery = { ...route.query };
    if (userId) {
      nextQuery.user = userId;
      if (!route.query.type || matchType.value === 'mutual') {
        nextQuery.type = 'all';
      }
    } else {
      delete nextQuery.user;
    }

    await router.replace({ query: nextQuery }, { shallow: true });
  };

  const clearSelectedUser = async () => {
    const nextQuery = { ...route.query };
    delete nextQuery.user;

    if (matchType.value === 'all' && !haveApp.value && !wantApp.value) {
      delete nextQuery.type;
    }

    await router.replace({ query: nextQuery }, { shallow: true });
  };

  const singleUser = computed({
    get: () => Boolean(selectedUser.value),
    set: (value) => {
      if (!value) {
        clearSelectedUser();
      }
    }
  });

  const customCollection = computed({
    get: () => Boolean(wishlistCollectionId.value),
    set: (value) => {
      if (!value) {
        wishlistCollectionId.value = null;
      }
    }
  });

  const onSelectWishlistCollection = (selected) => {
    const id = typeof selected === 'string' ? selected : (selected?.[Collection.fields.id] || selected?.id || null);
    if (!id) {
      return;
    }

    if (typeof selected === 'object' && selected.title) {
      selectedWishlistMeta.value = Collection.fromDB(selected);
    }

    wishlistCollectionId.value = id;
  };

  const hasActiveFilters = computed(() => [
    haveApp.value,
    wantApp.value,
    selectedUser.value,
    wishlistCollectionId.value,
    selectedRegions.value?.length,
    discordOnly.value,
    matchType.value !== 'mutual',
    sortBy.value !== 'last_active'
  ].some(Boolean));

  const resetFilters = async () => {
    await router.replace({ query: {} }, { shallow: true });
  };

  const hydrateAppIds = async (appIds) => {
    const missing = [...new Set(appIds.filter(id => id && !appsCache[id]))];
    if (!missing.length) {
      return;
    }

    const instances = await App.get(supabase, missing, { fields: MATCH_APP_FIELDS });
    for (const instance of instances) {
      const obj = instance.toObject();
      appsCache[obj.id] = markRaw(obj);
    }

    // Fallback placeholder for any unknown app IDs so row counts stay consistent
    for (const id of missing) {
      if (!appsCache[id]) {
        appsCache[id] = markRaw({ id, title: `Unknown App ${id}` });
      }
    }
  };

  const getSideKey = (userId, side) => `${userId}:${side}`;

  const getVisibleAppIds = (match, side) => {
    const ids = side === 'have' ? match.haveAppIds : match.wantAppIds;
    if (ids.length <= INITIAL_HYDRATION_LIMIT || expandedSides[getSideKey(match.userId, side)]) {
      return ids;
    }

    return ids.slice(0, INITIAL_HYDRATION_LIMIT);
  };

  const getHydratedApps = (match, side) => {
    return getVisibleAppIds(match, side)
      .map(id => appsCache[id])
      .filter(Boolean);
  };

  const expandMatchSide = async (match, side) => {
    const key = getSideKey(match.userId, side);
    const ids = side === 'have' ? match.haveAppIds : match.wantAppIds;
    expandingSides[key] = true;
    try {
      await hydrateAppIds(ids);
      expandedSides[key] = true;
    } catch (error) {
      console.error('Error hydrating apps:', error);
      snackbarStore.set('error', 'Failed to load remaining items');
    } finally {
      expandingSides[key] = false;
    }
  };

  const isUserOnline = userId => Boolean(online.value?.[userId]);

  const getTradeUrl = (match) => {
    const params = new URLSearchParams({ partner: match.userId });
    if (match.haveAppIds.length) {
      params.set('senderapps', match.haveAppIds.slice(0, MAX_TRADE_URL_APPS).join(','));
    }
    if (match.wantAppIds.length) {
      params.set('receiverapps', match.wantAppIds.slice(0, MAX_TRADE_URL_APPS).join(','));
    }

    return `/trade/new?${params.toString()}`;
  };

  const getTradeTooltip = (match) => {
    if (match.haveAppIds.length > MAX_TRADE_URL_APPS || match.wantAppIds.length > MAX_TRADE_URL_APPS) {
      return `Click to trade with this user (pre-selects the first ${MAX_TRADE_URL_APPS} items per side)`;
    }

    return 'Click to trade with this user';
  };

  const querySignature = computed(() => JSON.stringify({
    matchType: matchType.value,
    haveApp: haveApp.value,
    wantApp: wantApp.value,
    selectedUser: selectedUser.value,
    wishlistCollectionId: wishlistCollectionId.value,
    regions: [...(selectedRegions.value || [])].sort(),
    discordOnly: Boolean(discordOnly.value),
    sortBy: sortBy.value
  }));

  let activeRequestId = 0;

  const fetchMatchPage = async (pageOffset, requestId) => {
    const result = await User.findMatches(supabase, {
      matchType: matchType.value,
      haveAppId: haveApp.value,
      wantAppId: wantApp.value,
      userId: selectedUser.value,
      wishlistCollectionId: wishlistCollectionId.value,
      regions: selectedRegions.value,
      discordOnly: discordOnly.value,
      sortBy: sortBy.value,
      limit: PAGE_SIZE,
      offset: pageOffset
    });

    if (requestId !== activeRequestId) {
      return null;
    }

    const idsToHydrate = [];
    for (const item of result.items) {
      idsToHydrate.push(...item.haveAppIds.slice(0, INITIAL_HYDRATION_LIMIT));
      idsToHydrate.push(...item.wantAppIds.slice(0, INITIAL_HYDRATION_LIMIT));
    }

    await hydrateAppIds(idsToHydrate);

    if (requestId !== activeRequestId) {
      return null;
    }

    return result;
  };

  const reloadMatches = async () => {
    const requestId = ++activeRequestId;
    initialLoading.value = true;
    loadError.value = false;

    try {
      const result = await fetchMatchPage(0, requestId);
      if (!result) {
        return;
      }

      matches.value = result.items;
      totalCount.value = result.totalCount;
      offset.value = result.items.length;
      hasMore.value = result.items.length === PAGE_SIZE && result.items.length < result.totalCount;
      hasLoadedOnce.value = true;
      scrollGeneration.value++;
    } catch (error) {
      if (requestId === activeRequestId) {
        loadError.value = true;
        console.error('Error loading matches:', error);
        snackbarStore.set('error', 'Failed to load matches');
      }
    } finally {
      if (requestId === activeRequestId) {
        initialLoading.value = false;
      }
    }
  };

  const loadMoreMatches = async ({ done }) => {
    if (initialLoading.value || loadingMore.value) {
      done('ok');
      return;
    }

    if (!hasMore.value) {
      done('empty');
      return;
    }

    const requestId = activeRequestId;
    loadingMore.value = true;

    try {
      const result = await fetchMatchPage(offset.value, requestId);
      if (!result || requestId !== activeRequestId) {
        done('ok');
        return;
      }

      const existingIds = new Set(matches.value.map(item => item.userId));
      const newItems = result.items.filter(item => !existingIds.has(item.userId));
      matches.value.push(...newItems);
      if (result.items.length > 0) {
        totalCount.value = result.totalCount;
      }

      offset.value += result.items.length;
      hasMore.value = result.items.length === PAGE_SIZE && matches.value.length < totalCount.value;
      done(hasMore.value ? 'ok' : 'empty');
    } catch (error) {
      console.error('Error loading more matches:', error);
      snackbarStore.set('error', 'Error loading more matches');
      done('error');
    } finally {
      if (requestId === activeRequestId) {
        loadingMore.value = false;
      }
    }
  };

  let ready = false;
  onMounted(async () => {
    const nextQuery = { ...route.query };
    let queryChanged = false;

    // Migrate legacy ?app=<id> parameter cleanly to ?have=<id> or ?want=<id>
    if (nextQuery.app !== undefined) {
      const legacyAppId = parseNumberParam(nextQuery.app);
      delete nextQuery.app;
      queryChanged = true;

      if (legacyAppId && !nextQuery.have && !nextQuery.want) {
        const targetKey = inTradelist(legacyAppId) && !inWishlist(legacyAppId) ? 'have' : 'want';
        nextQuery[targetKey] = String(legacyAppId);
      }
    }

    // Infer initial match type when navigating with a user or single app filter and no explicit ?type=
    if (!nextQuery.type) {
      const hasSingleApp = Boolean(nextQuery.have) !== Boolean(nextQuery.want);
      if (nextQuery.user) {
        nextQuery.type = 'all';
        queryChanged = true;
      } else if (hasSingleApp) {
        nextQuery.type = 'partial';
        queryChanged = true;
      }
    }

    if (queryChanged) {
      await router.replace({ query: nextQuery }, { shallow: true });
      await nextTick();
    }

    ready = true;
    await reloadMatches();
  });

  watch(querySignature, () => {
    if (!ready) {
      return;
    }

    reloadMatches();
  });

  const title = 'Matches';
  const breadcrumbs = [
    { title: 'Home', to: '/' },
    { title, disabled: true }
  ];

  useSeoMeta({ title, ogTitle: title });

  definePageMeta({
    middleware: 'authenticated'
  });
</script>

<template>
  <s-page-content :breadcrumbs="breadcrumbs">
    <v-card class="d-flex flex-column flex-grow-1 pa-4">
      <!-- Filters -->
      <v-card
        class="mb-4 border rounded-lg flex-grow-0 pt-4"
        data-tour="matches-filters"
      >
        <v-card variant="flat">
          <v-card-subtitle>App Filter</v-card-subtitle>
          <v-card-text>
            <v-row
              align="center"
              dense
            >
              <v-col
                cols="12"
                md=""
              >
                <input-app-search
                  v-model="haveApp"
                  clearable
                  density="comfortable"
                  hide-details
                  label="You Have"
                  placeholder="Game you offer..."
                  prepend-inner-icon="mdi-swap-horizontal"
                  variant="outlined"
                />
              </v-col>

              <v-col
                class="d-flex justify-center"
                cols="12"
                md="auto"
              >
                <v-btn
                  v-tooltip:top="'Swap Have and Want apps'"
                  :disabled="!haveApp && !wantApp"
                  icon="mdi-swap-horizontal"
                  size="small"
                  variant="tonal"
                  @click="swapApps"
                />
              </v-col>

              <v-col
                cols="12"
                md=""
              >
                <input-app-search
                  v-model="wantApp"
                  clearable
                  density="comfortable"
                  hide-details
                  label="You Want"
                  placeholder="Game you want..."
                  prepend-inner-icon="mdi-heart-circle-outline"
                  variant="outlined"
                />
              </v-col>
            </v-row>
          </v-card-text>
        </v-card>

        <v-row no-gutters>
          <!-- Wishlist -->
          <v-col
            cols="12"
            lg="3"
          >
            <v-card
              class="h-100"
              variant="flat"
            >
              <v-card-subtitle>Wishlist</v-card-subtitle>
              <v-card-text class="d-flex flex-wrap align-center ga-2">
                <v-btn-toggle
                  v-model="customCollection"
                  class="border"
                  color="tonal"
                  mandatory
                >
                  <v-btn
                    v-tooltip:top="'Use your master wishlist'"
                    :value="false"
                  >
                    <v-icon
                      icon="mdi-heart"
                      start
                    />
                    Master
                  </v-btn>
                  <dialog-select-collection
                    select-text="Use as Wishlist"
                    :table-props="{ onlyUsers: authUser?.id ? [authUser.id] : [], maxSelection: 1, showQuickFilters: true }"
                    @select="onSelectWishlistCollection"
                  >
                    <template #activator="{ props: dialogProps }">
                      <v-btn
                        v-tooltip:top="'Choose which collection to match as your wishlist'"
                        v-bind="dialogProps"
                        :value="true"
                      >
                        <v-icon
                          icon="mdi-folder"
                          start
                        />
                        Custom
                      </v-btn>
                    </template>
                  </dialog-select-collection>
                </v-btn-toggle>

                <v-chip
                  v-if="wishlistCollectionId"
                  closable
                  prepend-icon="mdi-folder"
                  size="small"
                  variant="tonal"
                  @click:close="wishlistCollectionId = null"
                >
                  {{ selectedWishlistMeta?.title || 'Custom Wishlist' }}
                </v-chip>
              </v-card-text>
            </v-card>
          </v-col>

          <!-- User filter -->
          <v-col
            cols="12"
            lg="4"
          >
            <v-card
              class="h-100"
              variant="flat"
            >
              <v-card-subtitle>User Filter</v-card-subtitle>
              <v-card-text class="d-flex flex-wrap align-center ga-2">
                <v-btn-toggle
                  v-model="singleUser"
                  class="border"
                  color="tonal"
                  mandatory
                >
                  <v-btn :value="false">
                    <v-icon
                      icon="mdi-account-group"
                      start
                    />
                    All Users
                  </v-btn>
                  <dialog-select-user @select:user="onSelectUser">
                    <template #activator="{ props: dialogProps }">
                      <v-btn
                        v-bind="dialogProps"
                        :value="true"
                      >
                        <v-icon
                          :icon="selectedUser ? 'mdi-account-check' : 'mdi-account'"
                          start
                        />
                        {{ selectedUser ? 'Change User' : 'Single User' }}
                      </v-btn>
                    </template>
                  </dialog-select-user>
                </v-btn-toggle>

                <v-chip
                  v-if="selectedUser"
                  closable
                  prepend-icon="mdi-account"
                  size="small"
                  variant="tonal"
                  @click:close="clearSelectedUser"
                >
                  {{ selectedUserProfile?.displayName || selectedUserProfile?.steamId || selectedUser }}
                </v-chip>
              </v-card-text>
            </v-card>
          </v-col>

          <!-- Match type -->
          <v-col
            cols="12"
            lg="5"
          >
            <v-card
              class="h-100"
              variant="flat"
            >
              <v-card-subtitle>Match Type</v-card-subtitle>
              <v-card-text>
                <v-btn-toggle
                  v-model="matchType"
                  class="border"
                  color="tonal"
                  divided
                  mandatory
                >
                  <v-btn
                    v-for="option in matchTypeOptions"
                    :key="option.value"
                    v-tooltip:top="option.description"
                    :value="option.value"
                  >
                    <v-icon
                      icon="mdi-crosshairs-gps"
                      start
                    />
                    {{ option.title }}
                  </v-btn>
                </v-btn-toggle>
              </v-card-text>
            </v-card>
          </v-col>
        </v-row>

        <v-row no-gutters>
          <!-- Notifications -->
          <v-col
            cols="12"
            lg="3"
          >
            <v-card
              class="h-100"
              variant="flat"
            >
              <v-card-subtitle>Notifications</v-card-subtitle>
              <v-card-text>
                <v-switch
                  v-model="discordOnly"
                  v-tooltip:top="'Only show users with Discord linked and new trade notifications enabled'"
                  density="comfortable"
                  hide-details
                  label="Discord notifiable"
                />
              </v-card-text>
            </v-card>
          </v-col>

          <!-- Region -->
          <v-col
            cols="12"
            lg="4"
          >
            <v-card
              class="h-100"
              variant="flat"
            >
              <v-card-subtitle>Region</v-card-subtitle>
              <v-card-text>
                <v-autocomplete
                  v-model="selectedRegions"
                  aria-label="Partner region"
                  chips
                  clearable
                  closable-chips
                  density="comfortable"
                  hide-details
                  item-title="title"
                  item-value="value"
                  :items="countryOptions"
                  multiple
                  placeholder="All regions"
                  prepend-inner-icon="mdi-earth"
                  variant="outlined"
                />
              </v-card-text>
            </v-card>
          </v-col>

          <!-- Sort By -->
          <v-col
            cols="12"
            lg="5"
          >
            <v-card
              class="h-100"
              variant="flat"
            >
              <v-card-subtitle>Sort By</v-card-subtitle>
              <v-card-text>
                <v-select
                  v-model="sortBy"
                  aria-label="Sort by"
                  density="comfortable"
                  hide-details
                  item-title="title"
                  item-value="value"
                  :items="sortOptions"
                  prepend-inner-icon="mdi-sort"
                  variant="outlined"
                >
                  <template #item="{ item, props: itemProps }">
                    <v-list-item
                      v-bind="itemProps"
                      :prepend-icon="item.raw.icon"
                    />
                  </template>
                </v-select>
              </v-card-text>
            </v-card>
          </v-col>
        </v-row>
      </v-card>

      <!-- Results toolbar -->
      <div
        class="d-flex flex-wrap align-center ga-2 mb-3 px-1"
        data-tour="matches-results"
      >
        <v-progress-circular
          v-if="initialLoading && matches.length > 0"
          indeterminate
          size="18"
          width="2"
        />
        <span
          v-if="hasLoadedOnce"
          class="text-body-2 text-medium-emphasis"
        >
          <strong>{{ formatNumber(totalCount) }}</strong>
          {{ totalCount === 1 ? 'match' : 'matches' }}
        </span>

        <v-spacer />

        <v-btn
          v-if="hasActiveFilters"
          prepend-icon="mdi-filter-off-outline"
          size="small"
          variant="text"
          @click="resetFilters"
        >
          Reset filters
        </v-btn>

        <v-btn
          v-tooltip:top="'Refresh matches'"
          icon="mdi-refresh"
          :loading="initialLoading && matches.length === 0"
          size="small"
          variant="text"
          @click="reloadMatches"
        />
      </div>

      <!-- Initial Loading Spinner -->
      <div
        v-if="initialLoading && matches.length === 0"
        class="d-flex justify-center align-center flex-grow-1 py-12"
      >
        <v-progress-circular
          indeterminate
          size="64"
        />
      </div>

      <!-- Initial Load Error State -->
      <div
        v-else-if="loadError && matches.length === 0"
        class="d-flex justify-center align-center flex-grow-1 py-12"
      >
        <div class="text-center">
          <v-alert
            class="mb-4"
            text="Unable to load matches right now."
            type="error"
            variant="tonal"
          />
          <v-btn
            prepend-icon="mdi-refresh"
            variant="tonal"
            @click="reloadMatches"
          >
            Try Again
          </v-btn>
        </div>
      </div>

      <!-- Empty State -->
      <div
        v-else-if="hasLoadedOnce && matches.length === 0"
        class="d-flex justify-center align-center flex-grow-1 py-12"
      >
        <div class="text-center">
          <p class="text-disabled font-italic">
            No matches found.
          </p>
          <p class="text-disabled font-italic">
            Try adjusting your filters or updating your wishlist and tradelist.
          </p>
          <div
            v-if="matchType === 'mutual'"
            class="mt-3"
          >
            <v-btn
              prepend-icon="mdi-arrow-right-thin-circle-outline"
              size="small"
              variant="tonal"
              @click="matchType = 'partial'"
            >
              Show Partial Matches
            </v-btn>
          </div>
          <p
            v-if="wantApp"
            class="mt-3 text-disabled font-italic"
          >
            Consider buying it after checking the deals on
            <a
              :href="`https://gg.deals/steam/app/${wantApp}`"
              rel="noopener"
              target="_blank"
            >GG.Deals</a>.
          </p>
        </div>
      </div>

      <!-- Match Results -->
      <v-infinite-scroll
        v-else-if="matches.length > 0"
        :key="scrollGeneration"
        empty-text=""
        margin="200"
        mode="intersect"
        @load="loadMoreMatches"
      >
        <div
          v-for="match in matches"
          :key="`match-${match.userId}`"
        >
          <v-card
            class="border rounded-lg mb-4"
            data-tour="matches-card"
          >
            <v-card-title class="d-flex flex-wrap align-center ga-2 py-3">
              <span class="text-no-wrap">Match with</span>

              <rich-profile-link
                :stats-data="match.statsData"
                :trades-common="match.tradesCommonData"
                :user-data="match.userData"
                :user-id="match.userId"
              />

              <v-chip
                v-if="match.region"
                v-tooltip:top="User.labels[match.region] || match.region"
                prepend-icon="mdi-earth"
                size="small"
                variant="tonal"
              >
                {{ match.region }}
              </v-chip>

              <v-chip
                v-if="isUserOnline(match.userId)"
                color="success"
                prepend-icon="mdi-circle"
                size="small"
                variant="tonal"
              >
                Online
              </v-chip>
              <v-chip
                v-else-if="match.lastActiveAt"
                :color="isRecent(match.lastActiveAt) ? 'success' : undefined"
                prepend-icon="mdi-clock-outline"
                size="small"
                variant="tonal"
              >
                <span v-if="isRecent(match.lastActiveAt)">
                  Active recently
                </span>
                <span
                  v-else
                  class="d-inline-flex align-center ga-1"
                >
                  Seen
                  <rich-date :date="match.lastActiveAt" />
                </span>
              </v-chip>

              <v-chip
                v-if="match.discordNotifiable"
                v-tooltip:top="'Gets notified on Discord for new trades'"
                color="discord"
                prepend-icon="icon-discord"
                size="small"
                variant="tonal"
              >
                Discord
              </v-chip>

              <v-spacer />

              <v-btn
                v-tooltip:top="getTradeTooltip(match)"
                target="_blank"
                :to="getTradeUrl(match)"
                variant="tonal"
              >
                <v-icon
                  icon="mdi-plus"
                  start
                />
                Trade
              </v-btn>
            </v-card-title>

            <v-divider />

            <v-row class="pa-2">
              <v-col
                v-for="side in matchSides"
                :key="side.key"
                cols="12"
                lg="6"
              >
                <span class="mb-2 d-flex align-center ga-1">
                  <v-icon :icon="side.icon" />
                  <span class="text-disabled">{{ side.label }}</span>
                  <strong>{{ formatNumber(match[`${side.key}Count`]) }}</strong>
                  <span class="text-disabled">
                    {{ match[`${side.key}Count`] === 1 ? 'item' : 'items' }} {{ side.suffix }}
                  </span>
                </span>
                <template v-if="match[`${side.key}Count`] > 0">
                  <table-apps
                    :items="getHydratedApps(match, side.key)"
                    simple
                    style="min-height: 0;"
                  />
                  <v-btn
                    v-if="match[`${side.key}AppIds`].length > INITIAL_HYDRATION_LIMIT && !expandedSides[getSideKey(match.userId, side.key)]"
                    block
                    class="mt-1"
                    :loading="expandingSides[getSideKey(match.userId, side.key)]"
                    size="small"
                    variant="text"
                    @click="expandMatchSide(match, side.key)"
                  >
                    Load all {{ formatNumber(match[`${side.key}Count`]) }} items
                  </v-btn>
                </template>
                <v-alert
                  v-else
                  density="compact"
                  icon="mdi-information"
                  :text="side.emptyText"
                  type="info"
                  variant="tonal"
                />
              </v-col>
            </v-row>
          </v-card>
        </div>

        <template #loading>
          <div
            v-if="hasMore"
            class="d-flex justify-center py-4"
          >
            <v-progress-circular indeterminate />
          </div>
        </template>
      </v-infinite-scroll>
    </v-card>
  </s-page-content>
</template>

<style lang="scss" scoped>
  @media (max-width: 1439px) {
    .v-btn-toggle {
      :deep(.v-btn__content .v-icon) {
        display: none;
      }
    }
  }

  @media (max-width: 599px) {
    .v-btn-toggle {
      width: 100%;

      :deep(.v-btn) {
        flex: 1 1 auto;
        min-width: 0;
        padding-inline: 6px;
      }

      :deep(.v-btn__content) {
        gap: 0;
        font-size: 0.7rem;
        letter-spacing: 0;
      }
    }
  }
</style>
