<script setup>
  import { formatDate, formatUrl } from '~/assets/js/format';

  const { user, isLoggedIn } = storeToRefs(useAuthStore());
  const snackbarStore = useSnackbarStore();
  const { Collection } = useORM();

  const props = defineProps({
    id: {
      type: String,
      required: true
    }
  });

  const loading = ref(false);
  const activeTab = ref('apps');
  const appTable = ref(null);
  const appsLoading = computed(() => appTable.value?.loading || false);

  const getExportData = (options) => {
    if (!appTable.value?.getExportData) {
      throw new Error('The apps table is not ready for export.');
    }

    return appTable.value.getExportData(options);
  };

  const { data: collection, status, error } = useSupabaseData('collection', { id: props.id });
  const { data: fetchedSubcollections, status: subcollectionsStatus, error: subcollectionsError } = useSupabaseData('collection-subcollections', { id: props.id });
  const { effectiveCollectionType } = useCollectionContext(collection, () => props.id);

  const subcollections = computed(() => (fetchedSubcollections.value || []).map(sc => sc.id));

  let cycleStarted = false;
  const stop = watch(
    [appsLoading, subcollectionsStatus],
    ([isLoading, currentStatus]) => {
      if (isLoading) {
        cycleStarted = true;
        return;
      }

      if (cycleStarted && currentStatus !== 'pending') {
        if (appTable.value?.totalItems > 0) {
          activeTab.value = 'apps';
        } else if (subcollections.value.length > 0) {
          activeTab.value = 'collections';
        }

        stop();
      }
    }
  );

  watch([
    () => error.value,
    () => subcollectionsError.value
  ], (errors) => {
    if (errors.some(e => e)) {
      console.error(...errors);
      throw errors.find(e => e);
    }
  });

  const deleteCollection = async () => {
    loading.value = true;
    try {
      const instance = new Collection(props.id);
      await instance.delete();

      snackbarStore.set('success', 'Collection deleted');
      await navigateTo('/collections');
    } catch (error) {
      snackbarStore.set('error', error.message);
    }
    loading.value = false;
  };

  const addToCollections = async (collections) => {
    try {
      await Promise.all(collections.map((item) => {
        const instance = new Collection(item);
        return instance.addSubcollection(new Collection(props.id));
      }));
      snackbarStore.set('success', 'Added to collections');
    } catch (error) {
      console.error(error);
      snackbarStore.set('error', error.message);
    }
  };

  const copyToCollection = (target) => {
    if (!target?.id) {
      return;
    }

    return navigateTo(`/collection/${target.id}/edit?copy=${props.id}`);
  };

  const syncing = ref(false);
  const syncWithSteam = async () => {
    syncing.value = true;
    if (collection.value.type === Collection.enums.type.wishlist) {
      await useSteamSync(Collection.enums.type.wishlist).sync();
    } else if (collection.value.type === Collection.enums.type.library) {
      await useSteamSync(Collection.enums.type.library).sync();
    }

    syncing.value = false;
  };

  const { public: { siteName } } = useRuntimeConfig();
  const title = computed(() => collection.value?.title || `Collection ${props.id}`);
  const description = computed(() => collection.value?.description || `View ${Collection.labels[collection.value?.type]?.toLowerCase() || 'collection'} on ${siteName}`);
  const breadcrumbs = computed(() => [
    { title: 'Home', to: '/' },
    { title: 'Collections', to: '/collections' },
    { title: title.value, disabled: true }
  ]);

  useSeoMeta({
    title,
    ogTitle: title,
    description,
    ogDescription: description
  });
</script>

<template>
  <s-page-content
    :breadcrumbs="breadcrumbs"
    :loading="status === 'pending'"
  >
    <template
      v-if="collection"
      #actions
    >
      <template v-if="isLoggedIn">
        <dialog-select-collection
          v-if="!collection.master && !collection.private"
          multiple
          select-text="Add as subcollection"
          :table-props="{ onlyUsers: [user.id], excludeCollections: [props.id] }"
          @select="addToCollections"
        >
          <template #activator="activator">
            <v-btn
              v-bind="activator.props"
              variant="flat"
            >
              <v-icon
                icon="mdi-plus"
                start
              />
              Collection
            </v-btn>
          </template>
        </dialog-select-collection>

        <v-btn
          :to="`/matches?wishlist=${id}`"
          variant="flat"
        >
          <v-icon
            icon="mdi-crosshairs"
            start
          />
          Matches
        </v-btn>
      </template>

      <dialog-collection-export
        v-if="activeTab === 'apps'"
        :collection="collection"
        :get-export-data="getExportData"
      >
        <template #activator="attrs">
          <v-btn
            v-bind="attrs.props"
            variant="flat"
          >
            <v-icon
              icon="mdi-export"
              start
            />
            Export
          </v-btn>
        </template>
      </dialog-collection-export>

      <template v-if="isLoggedIn && collection.userId === user.id">
        <v-btn
          v-if="collection.master && [Collection.enums.type.wishlist, Collection.enums.type.library].includes(collection.type)"
          :loading="syncing"
          variant="flat"
          @click="syncWithSteam"
        >
          <v-icon
            icon="mdi-sync"
            start
          />
          Sync
        </v-btn>

        <v-btn
          :to="`/collection/${id}/edit`"
          variant="flat"
        >
          <v-icon
            icon="mdi-pencil"
            start
          />
          Edit
        </v-btn>

        <dialog-confirm
          v-if="!collection.master"
          color="red"
          confirm-text="Delete"
          @confirm="deleteCollection"
        >
          <template #activator="attrs">
            <v-btn
              color="error"
              variant="flat"
              v-bind="attrs.props"
            >
              <v-icon
                icon="mdi-delete"
                start
              />
              Delete
            </v-btn>
          </template>
        </dialog-confirm>
      </template>
    </template>

    <v-card class="d-flex flex-column fill-height pa-4">
      <div class="d-flex align-top justify-space-between">
        <div class="flex-grow-1 d-flex flex-column justify-space-between">
          <v-card-title class="text-h5 pa-0 text-wrap">
            <v-icon
              v-if="collection.master"
              v-tooltip:top="`This master collection is used to indicate whether an app belongs to your ${collection.type}`"
              class="mt-n1 mr-0"
              color="disabled"
              icon="mdi-crown"
              size="24"
            />
            <v-icon
              v-if="collection.private"
              v-tooltip:top="'Private collection'"
              class="mt-n1 mr-0"
              color="disabled"
              icon="mdi-lock"
              size="24"
            />
            {{ collection.title }}
          </v-card-title>
          <v-card-subtitle class="text-caption pa-0 mt-2">
            <v-icon
              class="mt-n1 mr-1"
              icon="mdi-account"
            />
            <rich-profile-link
              hide-avatar
              hide-reputation
              :user-id="collection.userId"
            />

            <v-icon icon="mdi-circle-small" />

            <v-icon
              class="mt-n1 mr-1"
              icon="mdi-calendar"
            />
            <rich-date :date="collection.createdAt" />
            <template v-if="collection.updatedAt && collection.updatedAt !== collection.createdAt">
              (updated <rich-date :date="collection.updatedAt" />)
            </template>

            <template v-if="collection.startsAt && collection.endsAt">
              <v-icon icon="mdi-circle-small" />
              <v-icon
                class="mt-n1 mr-1"
                icon="mdi-alarm"
              />
              {{ formatDate(collection.startsAt, false) }} — {{ formatDate(collection.endsAt, false) }}
            </template>
          </v-card-subtitle>

          <div v-if="collection.description">
            <v-alert
              border="start"
              class="mt-8 w-75"
              icon="mdi-information"
            >
              {{ collection.description }}
            </v-alert>
          </div>
        </div>

        <v-avatar
          class="collection-background"
          elevation="0"
          size="250"
        >
          <v-icon
            :color="Collection.colors[collection.type] || 'white'"
            :icon="Collection.icons[collection.type]"
            size="250"
          />
        </v-avatar>
      </div>

      <v-chip-group class="mt-2">
        <v-chip
          v-for="item in collection.links"
          :key="item.url"
          class="mb-4"
          :href="item.url"
          :prepend-icon="item.icon || 'mdi-link'"
          rel="noopener"
          target="_blank"
        >
          {{ item.title || formatUrl(item.url) }}
        </v-chip>
      </v-chip-group>

      <v-divider class="mt-4" />

      <v-tabs
        v-if="appTable?.totalItems > 0 && subcollections?.length"
        v-model="activeTab"
      >
        <v-tab
          class="w-50"
          value="apps"
        >
          <v-icon
            class="mr-2"
            icon="mdi-controller"
          />
          {{ Collection.labels.apps }}
        </v-tab>
        <v-divider vertical />
        <v-tab
          class="w-50"
          value="collections"
        >
          <v-icon
            class="mr-2"
            icon="mdi-apps"
          />
          {{ Collection.labels.subcollections }}
        </v-tab>
      </v-tabs>
      <v-divider />

      <v-window
        v-model="activeTab"
        class="flex-grow-1 overflow-visible"
      >
        <v-window-item value="apps">
          <table-apps
            ref="appTable"
            class="h-100 mt-4"
            :collection-owner-id="collection.userId"
            :collection-type="effectiveCollectionType"
            :only-collections="[collection.id]"
          />
        </v-window-item>

        <v-window-item
          v-if="subcollections?.length"
          value="collections"
        >
          <table-collections :only-collections="subcollections" />
        </v-window-item>
      </v-window>
    </v-card>

    <v-footer
      v-if="isLoggedIn && collection"
      class="flex-grow-0 ga-2"
      rounded
    >
      <v-spacer />
      <v-btn
        class="text-disabled"
        :to="`/collection/new?copy=${id}`"
        variant="text"
      >
        Copy
      </v-btn>
      <dialog-select-collection
        select-text="Copy to"
        :table-props="{ onlyUsers: [user.id], excludeCollections: [props.id], maxSelection: 1 }"
        @select="copyToCollection"
      >
        <template #activator="activator">
          <v-btn
            v-bind="activator.props"
            class="text-disabled"
            variant="text"
          >
            Copy to
          </v-btn>
        </template>
      </dialog-select-collection>
    </v-footer>
  </s-page-content>
</template>

<style scoped>
  .collection-background {
    opacity: 0.05;
    position: absolute;
    right: 0;
    top: 0;
    z-index: -1;
  }
</style>
