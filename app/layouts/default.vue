<script setup>
  import { useTheme } from 'vuetify';

  const supabase = useSupabaseClient();
  const { $vuetify: { display } } = useNuxtApp();
  const { currentRoute } = useRouter();
  const { public: { siteName } } = useRuntimeConfig();
  const { user, isLoggedIn, notificationCount } = storeToRefs(useAuthStore());
  useTutorial();

  const getEasterSunday = (year) => {
    const a = year % 19;
    const b = Math.floor(year / 100);
    const c = year % 100;
    const d = Math.floor(b / 4);
    const e = b % 4;
    const f = Math.floor((b + 8) / 25);
    const g = Math.floor((b - f + 1) / 3);
    const h = (19 * a + b - d - g + 15) % 30;
    const i = Math.floor(c / 4);
    const k = c % 4;
    const l = (32 + 2 * e + 2 * i - h - k) % 7;
    const m = Math.floor((a + 11 * h + 22 * l) / 451);
    const month = Math.floor((h + l - 7 * m + 114) / 31);
    const day = ((h + l - 7 * m + 114) % 31) + 1;
    return new Date(year, month - 1, day);
  };

  const getHoliday = () => {
    const now = new Date();
    const month = now.getMonth() + 1;
    const day = now.getDate();

    if (month === 10) return 'halloween';
    if ((month === 12 && day >= 28) || (month === 1 && day <= 3)) return 'newyear';
    if (month === 12) return 'christmas';
    if (month === 2 && day >= 7 && day <= 15) return 'valentine';

    const easter = getEasterSunday(now.getFullYear());
    const diff = (new Date(now.getFullYear(), now.getMonth(), now.getDate()) - easter) / 86400000;
    if (diff >= -2 && diff <= 1) return 'easter';

    return null;
  };

  const holiday = getHoliday();
  const logoSrc = holiday ? `/logo-banner-${holiday}.svg` : '/logo-banner.svg';
  const logoIconSrc = holiday ? `/logo-no-text-${holiday}.svg` : '/logo-no-text.svg';

  const searchQuery = ref(currentRoute.value?.query?.query || '');

  const $search = ref(null);
  const searchIsExpanded = ref(false);
  const openSearch = () => {
    if (searchIsExpanded.value) {
      $search.value?.focus();
      return;
    }

    searchIsExpanded.value = true;
  };

  const search = async () => {
    searchIsExpanded.value = false;
    await navigateTo({
      name: 'search',
      query: {
        q: searchQuery.value
      }
    });
    searchQuery.value = '';
  };

  watch(
    currentRoute,
    ({ query }) => {
      if (query?.q && query.q !== searchQuery.value) {
        searchQuery.value = query.q;
      }
    }
  );

  const navRailMode = ref(true);
  const menuIsActive = ref(false);
  const isRail = computed(() => display.sm.value && navRailMode.value);
  const drawerIsOpen = computed(() => display.smAndUp.value || menuIsActive.value);

  const { Collection } = useORM();
  const { data: masterCollections, refresh: refreshMasterCollections } = useSupabaseData('master-collections', { userId: () => user.value?.id });
  const collectionsStore = useCollectionsStore();

  watch(() => collectionsStore.revision, () => {
    if (isLoggedIn.value) {
      refreshMasterCollections();
    }
  });

  const collectionMenuItems = computed(() => {
    if (!isLoggedIn.value) {
      return [];
    }

    const masters = masterCollections.value || [];
    return [
      Collection.enums.type.tradelist,
      Collection.enums.type.wishlist,
      Collection.enums.type.library,
      Collection.enums.type.blacklist
    ].map((type) => {
      const master = masters.find(collection => collection.type === type);
      return {
        title: Collection.labels[type],
        icon: Collection.icons[type],
        color: Collection.colors[type],
        to: master ? `/collection/${master.id}` : '/collections'
      };
    });
  });

  const menu = computed(() => ([
    display.xs.value && { title: 'Home', icon: 'mdi-home', to: '/' },
    isLoggedIn.value && { title: 'Vault', icon: 'mdi-safe', to: '/vault' },
    { title: 'Trades', icon: 'mdi-swap-horizontal', to: '/trades' },
    isLoggedIn.value && { title: 'Matches', icon: 'mdi-crosshairs', to: '/matches' },
    {
      title: 'Collections',
      icon: 'mdi-apps',
      to: '/collections',
      children: collectionMenuItems.value
    },
    { title: 'Apps', icon: 'mdi-controller', to: '/apps' },
    { title: 'Leaderboard', icon: 'mdi-podium-gold', to: '/leaderboard' },
    { title: 'Feedback', icon: 'mdi-forum', to: '/feedback' },
    { title: 'API', icon: 'mdi-book-open-variant', to: '/docs' }
  ]).filter(Boolean));

  const isChildActive = child => child.to !== '/collections' && currentRoute.value.fullPath.startsWith(child.to);

  const isMenuActive = (item) => {
    if (item.to === '/') {
      return currentRoute.value.path === '/';
    }

    if (item.to === '/collections') {
      return !item.children?.some(isChildActive) && (currentRoute.value.fullPath.startsWith('/collections') || currentRoute.value.fullPath.startsWith('/collection/'));
    }

    return currentRoute.value.fullPath.startsWith(item.to);
  };

  const { collectionsExpanded } = storeToRefs(useMenuStore());

  const navigationItems = computed(() => menu.value.flatMap(item => (
    isRail.value && item.children?.length ? [item, ...item.children] : [item]
  )));

  const { setOnline } = usePresenceStore();
  const online = supabase.channel('online_list');
  online
    .on('presence', { event: 'sync' }, () => {
      setOnline(online.presenceState());
    })
    .subscribe(async (status) => {
      if (status === 'SUBSCRIBED' && isLoggedIn.value) {
        await online.track({
          user_id: user.value.id,
          online_at: Date.now()
        });
      }
    });

  onBeforeUnmount(async () => {
    await online.untrack();
  });

  let lastTitleChunk = '';
  const getDocumentTitle = (titleChunk) => {
    lastTitleChunk = titleChunk;
    let title = siteName;
    if (titleChunk) {
      title = `${titleChunk} - ${title}`;
    }
    if (notificationCount.value) {
      title = `(${notificationCount.value}) ${title}`;
    }

    return title;
  };

  watch(() => notificationCount.value, () => {
    document.title = getDocumentTitle(lastTitleChunk);
  });

  const theme = useTheme();
  const isDark = computed(() => theme.global.current.value.dark);
  const restoreTheme = () => {
    const savedTheme = localStorage.getItem('theme') || 'system';
    theme.change(savedTheme);
  };

  const toggleTheme = () => {
    theme.change(isDark.value ? 'light' : 'dark');
    localStorage.setItem('theme', theme.global.name.value);
  };

  const showFullLogo = computed(() => {
    return display.smAndUp.value && (!searchIsExpanded.value || display.lgAndUp.value);
  });

  const { refreshFacets } = useAppsStore();
  const { refreshTags } = useTagsStore();
  onMounted(async () => {
    document.addEventListener('keydown', (event) => {
      if (event.key === 'f' && (event.ctrlKey || event.metaKey) && !searchIsExpanded.value) {
        event.preventDefault();
        openSearch();
      }
    });

    restoreTheme();

    // Refresh stores
    refreshFacets();
    refreshTags();
  });

  useHead({
    titleTemplate: getDocumentTitle
  });
</script>

<template>
  <v-app
    :class="{ 'offset-dialogs': $vuetify.display.md }"
    :theme="isDark ? 'dark' : 'light'"
  >
    <s-snackbar />
    <dialog-connect-discord />
    <v-app-bar
      class="border"
      elevation="0"
    >
      <template #prepend>
        <v-app-bar-nav-icon
          v-if="$vuetify.display.xs"
          @click="menuIsActive = !menuIsActive"
        />
        <nuxt-link
          v-if="!$vuetify.display.xs"
          class="d-block"
          to="/"
        >
          <v-img
            v-show="showFullLogo"
            alt="SteamKey.Trade"
            class="logo"
            :src="logoSrc"
            width="370"
          />
          <v-img
            v-show="!showFullLogo"
            alt="SteamKey.Trade"
            class="logo"
            :src="logoIconSrc"
            style="margin-top: -1px"
            width="48"
          />
          <v-chip
            class="logo-chip"
            color="warning"
            elevation="10"
            size="x-small"
            variant="flat"
          >
            <b>BETA</b>
          </v-chip>
        </nuxt-link>
      </template>
      <template #title>
        <div class="search-bar">
          <s-expandable-search
            ref="$search"
            v-model:expanded="searchIsExpanded"
            tooltip="Search"
          >
            <v-text-field
              v-model="searchQuery"
              hide-details
              placeholder="Search for apps, users, collections..."
              rounded
              single-line
              type="search"
              variant="outlined"
              @keydown.enter="search"
            />
          </s-expandable-search>
        </div>
      </template>
      <template #append>
        <v-btn
          :icon=" isDark ? 'mdi-weather-sunny' : 'mdi-weather-night' "
          @click="toggleTheme"
        />
        <user-notifications v-if="isLoggedIn" />

        <v-btn
          v-if="!isLoggedIn"
          class="mx-4"
          title="Log in"
          to="/login"
          width="90"
        >
          <v-img
            alt="Sign in through Steam"
            cover
            src="/signinthroughsteam.png"
            width="100"
          />
        </v-btn>
        <v-menu v-else>
          <template #activator="attrs">
            <v-btn
              class="mx-2"
              icon
              v-bind="attrs.props"
            >
              <v-avatar
                color="surface-variant"
                :icon="user?.avatar ? undefined : 'mdi-account'"
                :image="user?.avatar ? user.avatar : undefined"
              />
            </v-btn>
          </template>
          <v-list>
            <v-list-item :title="`Logged in as ${user.displayName}`" />
            <v-divider />
            <v-list-item
              prepend-icon="mdi-account"
              title="Profile"
              :to="`/user/${user.customUrl || user.steamId}`"
            />
            <v-list-item
              prepend-icon="mdi-cog"
              title="Settings"
              to="/settings"
            />
            <v-list-item
              prepend-icon="mdi-logout"
              title="Log out"
              to="/logout"
            />
          </v-list>
        </v-menu>
      </template>
    </v-app-bar>
    <v-navigation-drawer
      mobile-breakpoint="sm"
      :model-value="drawerIsOpen"
      :permanent="!!$vuetify.display.smAndUp"
      :rail="isRail"
      @update:model-value="value => menuIsActive = value"
    >
      <v-divider />
      <v-list
        class="navigation-menu"
        :density="$vuetify.display.smAndDown ? 'compact' : 'default'"
        nav
      >
        <template
          v-for="item in navigationItems"
          :key="item.title"
        >
          <v-list-item
            :active="isMenuActive(item)"
            :to="item.to"
            :value="item.title"
          >
            <template #prepend>
              <v-icon
                v-if="item.icon"
                v-tooltip:end="isRail && item.title"
                :color="item.color"
                :icon="item.icon"
                :size="$vuetify.display.mdAndUp ? 'x-large' : 'default'"
                start
              />
            </template>

            <template #title>
              <span class="text-button">{{ item.title }}</span>
            </template>

            <template
              v-if="!isRail && item.children?.length"
              #append
            >
              <v-btn
                v-tooltip:end="collectionsExpanded ? 'Collapse collections' : 'Expand collections'"
                :aria-expanded="collectionsExpanded"
                :aria-label="collectionsExpanded ? 'Collapse collections' : 'Expand collections'"
                :icon="collectionsExpanded ? 'mdi-chevron-up' : 'mdi-chevron-down'"
                rounded="lg"
                size="small"
                variant="text"
                @click.stop.prevent="collectionsExpanded = !collectionsExpanded"
              />
            </template>
          </v-list-item>

          <div
            v-if="!isRail && item.children?.length && collectionsExpanded"
            class="collection-menu"
            role="group"
          >
            <v-list-item
              v-for="child in item.children"
              :key="child.title"
              :active="isChildActive(child)"
              density="compact"
              :to="child.to"
              :value="child.title"
            >
              <template #prepend>
                <v-icon
                  :color="child.color"
                  :icon="child.icon"
                  :size="$vuetify.display.mdAndUp ? 'x-large' : 'default'"
                  start
                />
              </template>

              <template #title>
                <span class="text-button">{{ child.title }}</span>
              </template>
            </v-list-item>
          </div>
        </template>
      </v-list>

      <template #append>
        <v-divider />
        <v-list
          class="navigation-menu"
          :density="$vuetify.display.smAndDown ? 'compact' : 'default'"
          nav
        >
          <v-list-item
            href="/github"
            rel="noopener"
            target="_blank"
          >
            <template #prepend>
              <v-icon
                v-tooltip:end="isRail && 'GitHub'"
                icon="mdi-github"
                :size="$vuetify.display.mdAndUp ? 'x-large' : 'default'"
                start
              />
            </template>

            <template #title>
              <span class="text-button">GitHub</span>
            </template>
          </v-list-item>

          <v-list-item
            href="/steam"
            rel="noopener"
            target="_blank"
          >
            <template #prepend>
              <v-icon
                v-tooltip:end="isRail && 'Steam Group'"
                icon="mdi-steam"
                :size="$vuetify.display.mdAndUp ? 'x-large' : 'default'"
                start
              />
            </template>

            <template #title>
              <span class="text-button">Steam Group</span>
            </template>
          </v-list-item>

          <v-list-item
            href="/discord"
            rel="noopener"
            target="_blank"
          >
            <template #prepend>
              <v-icon
                v-tooltip:end="isRail && 'Discord'"
                icon="icon-discord"
                :size="$vuetify.display.mdAndUp ? 'x-large' : 'default'"
                start
              />
            </template>

            <template #title>
              <span class="text-button">Discord</span>
            </template>
          </v-list-item>
        </v-list>
        <v-divider />
        <div class="text-center text-caption w-100 pa-2">
          <nuxt-link
            class="text-decoration-none text-disabled"
            to="/terms"
          >
            {{ $vuetify.display.sm ? 'Terms' : 'Terms & Conditions' }}
          </nuxt-link>
          <v-icon
            class="mx-1"
            icon="mdi-circle-small"
          />
          <nuxt-link
            class="text-decoration-none text-disabled"
            to="/privacy"
          >
            {{ $vuetify.display.sm ? 'Privacy' : 'Privacy Policy' }}
          </nuxt-link>
        </div>
        <v-divider v-if="$vuetify.display.sm" />
        <v-list
          v-if="$vuetify.display.sm"
          density="compact"
        >
          <v-list-item
            :prepend-icon="navRailMode ? 'mdi-chevron-right' : 'mdi-chevron-left'"
            @click="navRailMode = !navRailMode"
          />
        </v-list>
      </template>
    </v-navigation-drawer>
    <v-main>
      <slot />
    </v-main>

    <div class="feature-request-sticker">
      <v-card
        class="feature-request-card"
        color="warning"
        elevation="10"
        variant="flat"
      >
        Bug or missing feature?
        <nuxt-link
          class="text-surface"
          to="/feedback"
        >
          Report here<v-icon
            class="ml-1"
            icon="mdi-arrow-right"
            size="x-small"
          />
        </nuxt-link>
      </v-card>
    </div>
  </v-app>
</template>

<style lang="scss">
  .v-window {
    display: flex;
    flex-grow: 1;
    flex-direction: column;

    .v-window-item,
    .v-window__container {
      display: flex;
      flex-grow: 1;
    }
  }

  .v-data-table {
    zoom: 0.9;
  }

  .v-theme--light .v-btn--variant-tonal {
    --v-activated-opacity: 0.16;
  }
</style>

<style lang="scss" scoped>
  .feature-request-sticker {
    position: fixed;
    bottom: 90px;
    right: 0;
    z-index: 100;
    transform: translateX(calc(100% - 140px));
    transition: transform 0.3s ease;
    border: 3px solid rgb(var(--v-theme-surface));
    border-radius: 20px 0px 0px 20px;

    &:hover {
      transform: translateX(3px);
    }

    .feature-request-card {
      padding: 6px;
      font-weight: 700;
      border-radius: 20px 0px 0px 20px;
      color: rgb(var(--v-theme-surface)) !important;
      box-shadow: 0 0 10px 0 rgba(0, 0, 0, 0.2);
      font-size: 0.75rem;
    }
  }

  .search-bar {
    display: flex;
    flex: 1 1 auto;
    justify-content: flex-end;
    min-width: 0;

    ::v-deep(.v-field) {
      height: 48px;
    }

    ::v-deep(input) {
      margin-top: -5px;
      margin-left: 5px;
    }
  }

  .navigation-menu :deep(.v-list-item) {
    --v-list-prepend-gap: 24px;
  }

  .navigation-menu :deep(.v-list-item__append .v-list-item__spacer) {
    width: 4px;
  }

  .collection-menu {
    width: 100%;
    margin: 0;
    background: rgba(var(--v-theme-on-surface), 0.03);
    box-shadow:
      inset 0px 3px 3px -2px var(--v-shadow-key-umbra-opacity, rgba(0, 0, 0, 0.2)),
      inset 0px 3px 4px 0px var(--v-shadow-key-penumbra-opacity, rgba(0, 0, 0, 0.14)),
      inset 0px 1px 8px 0px var(--v-shadow-key-ambient-opacity, rgba(0, 0, 0, 0.12));
  }

  .navigation-menu :deep(.collection-menu .v-list-item) {
    padding-inline-start: 28px;
  }

  .logo {
    // Weird bug with vuetify
    ::v-deep(img) {
      display: block !important;
    }
  }

  .logo-chip {
    position: absolute;
    bottom: 0;
    left: 3.5px;
    box-shadow: 0 0 10px 0 rgba(0, 0, 0, 0.2);
    border: 3px solid rgb(var(--v-theme-surface));

    ::v-deep(.v-chip__content) {
      font-weight: 700;
      color: rgb(var(--v-theme-surface));
      font-size: 0.75rem;
    }
  }
</style>
