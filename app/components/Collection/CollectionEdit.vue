<script setup>
  import { parseDate } from '~/assets/js/format';

  const snackbarStore = useSnackbarStore();
  const { Collection } = useORM();
  const { user } = useAuthStore();
  const { notify } = useTutorial();
  const { countTagId, saveImportTags } = useImportTags();
  const supabase = useSupabaseClient();
  const router = useRouter();

  const props = defineProps({
    id: {
      type: String,
      default: () => null
    },
    copyId: {
      type: String,
      default: null
    }
  });

  const loading = ref(false);
  const isNew = !props.id;
  const onlyCollections = isNew ? null : [props.id];

  const newCollectionData = () => ({
    ...new Collection().toObject(),
    title: 'My collection',
    userId: user.id,
    private: true,
    master: false,
    type: Collection.enums.type.custom,
    links: []
  });

  const { data: fetchedCollection, status: collectionStatus, error: collectionError } = useSupabaseData('collection', { id: props.id });
  const { data: fetchedSubcollections, status: subStatus, error: subError } = useSupabaseData('collection-subcollections', { id: props.id });

  const { data: copiedAppIds, status: copyStatus, error: copyError } = useLazyAsyncData(
    `collection-edit-copy-${props.copyId || 'none'}`,
    async () => {
      if (!props.copyId) {
        return [];
      }

      return Collection.getAppIds(supabase, props.copyId);
    }
  );

  const originalCollection = ref(null);
  watch(fetchedCollection, (value) => {
    if (value) {
      originalCollection.value = structuredClone(toRaw(value));
    }
  }, { immediate: true });

  // Watch for loading errors
  watch([
    () => collectionError.value,
    () => subError.value
  ], (error) => {
    if (error) {
      console.error(error);
      snackbarStore.set('error', error.message);
    }
  });

  watch(() => copyError.value, (error) => {
    if (error) {
      console.error(error);
      snackbarStore.set('error', error.message);
    }
  });

  const activeTab = ref('apps');
  const appidsToAdd = shallowRef([]);
  const appidsToRemove = shallowRef([]);
  const subcollectionsToAdd = ref([]);
  const subcollectionsToRemove = ref([]);
  const stagedTags = ref([]);
  const empty = ref(false);
  const newApp = ref(null);
  const selectedApps = ref([]);
  const selectedCollections = ref([]);

  const collection = computed(() => isNew ? newCollectionData() : fetchedCollection.value);
  const subcollections = computed(() => (isNew ? [] : (fetchedSubcollections.value || []).map(({ id }) => id))
    .filter(id => !subcollectionsToRemove.value.includes(id))
    .concat(subcollectionsToAdd.value)
    .filter((id, index, self) => self.indexOf(id) === index));

  const isValid = computed(() => Boolean(collection.value?.title && collection.value?.type));
  const isDirty = computed(() => {
    if (isNew) {
      return true;
    }

    if (empty.value
      || appidsToAdd.value.length
      || appidsToRemove.value.length
      || subcollectionsToAdd.value.length
      || subcollectionsToRemove.value.length
      || stagedTags.value.length) {
      return true;
    }

    const original = originalCollection.value;
    if (!original) {
      return false;
    }

    return ['title', 'type', 'private', 'master', 'description', 'startsAt', 'endsAt', 'links']
      .some(field => JSON.stringify(collection.value?.[field] ?? null) !== JSON.stringify(original[field] ?? null));
  });

  watch(() => collection.value?.master, (master) => {
    if (master) {
      collection.value.private = false;
    }
  });

  const countLabel = (count, singular) => `${count} ${singular}${count === 1 ? '' : 's'}`;

  const addApp = async (appid) => {
    if (!appid) {
      return;
    }

    const normalizedId = Number(appid);
    if (!appidsToAdd.value.includes(normalizedId)) {
      appidsToAdd.value = [...appidsToAdd.value, normalizedId];
      snackbarStore.set('info', '1 app added');
    }

    appidsToRemove.value = appidsToRemove.value.filter(id => id !== normalizedId);
    newApp.value = undefined;

    await nextTick();
    document.activeElement.blur();
  };

  const removeApps = () => {
    const appIds = selectedApps.value.map(app => app.id);
    const removeSet = new Set(appIds);
    const existingRemoveSet = new Set(appidsToRemove.value);
    const newlyRemoved = appIds.filter(id => !existingRemoveSet.has(id));
    if (newlyRemoved.length) {
      appidsToRemove.value = [...appidsToRemove.value, ...newlyRemoved];
    }

    appidsToAdd.value = appidsToAdd.value.filter(id => !removeSet.has(id));
    selectedApps.value = [];
    if (appIds.length) {
      snackbarStore.set('info', `${countLabel(appIds.length, 'app')} removed`);
    }
  };

  const emptyCollection = () => {
    empty.value = true;
    appidsToRemove.value = [];
    appidsToAdd.value = [];
    stagedTags.value = [];
    newApp.value = null;
    selectedApps.value = [];
    snackbarStore.set('info', 'All apps removed');
  };

  const addApps = ({ appIds, tags = [] }) => {
    const incomingSet = new Set(appIds);
    const existingAddSet = new Set(appidsToAdd.value);
    appidsToRemove.value = appidsToRemove.value.filter(id => !incomingSet.has(id));
    const addedAppIds = appIds.filter(id => !existingAddSet.has(id));
    if (addedAppIds.length) {
      appidsToAdd.value = [...appidsToAdd.value, ...addedAppIds];
    }

    const tagKeys = new Set(tags.map(tag => `${tag.appId}:${tag.tagId}`));
    stagedTags.value = stagedTags.value
      .filter(tag => !tagKeys.has(`${tag.appId}:${tag.tagId}`))
      .concat(tags.map(tag => ({ ...tag, overwrite: false })));
    newApp.value = null;
    selectedApps.value = [];

    const added = [
      addedAppIds.length ? `${countLabel(addedAppIds.length, 'app')} added` : null,
      tags.length ? `${countLabel(tags.length, 'tag')} added` : null
    ].filter(Boolean);

    if (added.length) {
      snackbarStore.set('info', added.join(' and '));
    }

    if (appIds.length) {
      notify('apps-added');
    }
  };

  watch(copiedAppIds, (appIds) => {
    if (appIds?.length) {
      addApps({ appIds });
    }
  }, { immediate: true });

  const addTag = ({ appIds, tagId, body, previousTagId = null, remove = false }) => {
    newApp.value = null;
    const keys = new Set(appIds.map(appId => `${appId}:${tagId}`));
    stagedTags.value = stagedTags.value.filter(tag => !keys.has(`${tag.appId}:${tag.tagId}`));

    if (remove) {
      stagedTags.value.push(...appIds.map(appId => ({ appId, tagId, remove: true })));
      selectedApps.value = [];
      if (appIds.length) {
        snackbarStore.set('info', `Tag removed from ${countLabel(appIds.length, 'app')}`);
      }

      return;
    }

    if (previousTagId !== null && previousTagId !== tagId) {
      const previousKeys = new Set(appIds.map(appId => `${appId}:${previousTagId}`));
      stagedTags.value = stagedTags.value.filter(tag => !previousKeys.has(`${tag.appId}:${tag.tagId}`));
      stagedTags.value.push(...appIds.map(appId => ({ appId, tagId: previousTagId, remove: true })));
    }

    stagedTags.value.push(...appIds.map(appId => ({
      appId,
      tagId,
      body: body ?? null,
      overwrite: true
    })));
    selectedApps.value = [];
    if (appIds.length) {
      const verb = previousTagId === null ? 'added to' : 'updated on';
      snackbarStore.set('info', `Tag ${verb} ${countLabel(appIds.length, 'app')}`);
    }
  };

  const mergedStagedTags = computed(() => {
    const tags = new Map();
    const removals = new Map();
    for (const tag of stagedTags.value) {
      const key = `${tag.appId}:${tag.tagId}`;
      if (tag.remove) {
        removals.set(key, tag);
        continue;
      }

      const existing = tags.get(key);
      if (existing?.overwrite && !tag.overwrite) {
        continue;
      }

      if (tag.tagId === countTagId.value && existing && !tag.overwrite && !existing.overwrite) {
        tags.set(key, { ...existing, body: `${(Number(existing.body) || 0) + (Number(tag.body) || 0)}` });
        continue;
      }

      tags.set(key, tag);
    }

    for (const [key, tag] of removals) {
      if (!tags.has(key)) {
        tags.set(key, tag);
      }
    }

    return [...tags.values()];
  });

  const tagEditing = computed(() => ({
    collectionType: collection.value?.type,
    stagedTags: mergedStagedTags.value,
    defer: true
  }));

  const saveStagedTags = async (collectionId, appIds) => {
    const appIdSet = new Set(appIds);
    const rows = mergedStagedTags.value.filter(tag => appIdSet.has(tag.appId));
    const manualRows = rows.filter(tag => !tag.remove && tag.overwrite);
    const importRows = rows.filter(tag => !tag.remove && !tag.overwrite);
    const upsertedKeys = new Set(manualRows.map(tag => `${tag.appId}:${tag.tagId}`));
    const removals = rows.filter(tag => tag.remove && !upsertedKeys.has(`${tag.appId}:${tag.tagId}`));

    await Promise.all(removals.map(tag => Collection.deleteTag(supabase, {
      collectionId,
      appId: tag.appId,
      tagId: tag.tagId
    })));

    if (manualRows.length > 0) {
      await Collection.upsertTags(supabase, manualRows.map(tag => ({
        collectionId,
        appId: tag.appId,
        tagId: tag.tagId,
        body: tag.body
      })));
    }

    await saveImportTags(collectionId, importRows);
  };

  const addCollections = (collections) => {
    const newIds = collections.map(collection => collection.id);
    const existingIds = (fetchedSubcollections.value || []).map(({ id }) => id);
    const addedIds = newIds.filter(id => !subcollections.value.includes(id));
    subcollectionsToRemove.value = subcollectionsToRemove.value.filter(id => !newIds.includes(id));
    subcollectionsToAdd.value.push(...newIds.filter(id => !existingIds.includes(id) && !subcollectionsToAdd.value.includes(id)));
    if (addedIds.length) {
      snackbarStore.set('info', `${countLabel(addedIds.length, 'subcollection')} added`);
    }
  };

  const removeCollections = () => {
    const ids = selectedCollections.value.map(({ id }) => id);
    const existingIds = (fetchedSubcollections.value || []).map(({ id }) => id);
    subcollectionsToRemove.value.push(...ids.filter(id => existingIds.includes(id) && !subcollectionsToRemove.value.includes(id)));
    subcollectionsToAdd.value = subcollectionsToAdd.value.filter(id => !ids.includes(id));
    selectedCollections.value = [];
    if (ids.length) {
      snackbarStore.set('info', `${countLabel(ids.length, 'subcollection')} removed`);
    }
  };

  const submit = async () => {
    if (!isValid.value) {
      snackbarStore.set('warning', 'Collection is incomplete');
      return;
    }

    loading.value = true;
    try {
      const instance = new Collection(collection.value.id);
      Object.assign(instance, collection.value);
      instance.userId = user.id;

      // Format dates for submission
      if (collection.value.startsAt) {
        instance.startsAt = parseDate(collection.value.startsAt);
      }
      if (collection.value.endsAt) {
        instance.endsAt = parseDate(collection.value.endsAt);
      }

      // Save collection
      await instance.save();

      if (empty.value) {
        await instance.empty();
      }

      // Handle apps to remove
      if (appidsToRemove.value.length > 0) {
        await instance.removeApps(appidsToRemove.value);
      }

      // Handle apps to add
      if (appidsToAdd.value.length > 0) {
        await instance.addApps(appidsToAdd.value);
      }

      // Handle subcollections to remove
      await Promise.all(subcollectionsToRemove.value.map((data) => {
        const subInstance = new Collection(data);
        return instance.removeSubcollection(subInstance);
      }));

      // Handle subcollections to add
      await Promise.all(subcollectionsToAdd.value.map((data) => {
        const subInstance = new Collection(data);
        return instance.addSubcollection(subInstance);
      }));

      const stagedAppIds = [...new Set(mergedStagedTags.value.map(tag => tag.appId))];
      const remainingAppIds = stagedAppIds.length
        ? await Collection.filterAppIds(supabase, instance.id, stagedAppIds)
        : [];

      await saveStagedTags(instance.id, remainingAppIds);

      snackbarStore.set('success', isNew ? 'Collection created' : 'Collection saved');
      await navigateTo(`/collection/${instance.id}`);
    } catch (error) {
      console.error(error);
      snackbarStore.set('error', error.message || 'Failed to save collection');
    }
    loading.value = false;
  };

  const isLoading = computed(() =>
    collectionStatus.value === 'pending'
    || subStatus.value === 'pending'
    || (Boolean(props.copyId) && copyStatus.value === 'pending')
  );

  const title = computed(() => {
    return isNew ? 'New collection' : 'Editing collection';
  });

  const breadcrumbs = computed(() => [
    { title: 'Home', to: '/' },
    { title: 'Collections', to: '/collections' },
    { title: isNew ? 'New' : 'Edit', disabled: true }
  ]);

  useSeoMeta({ title, ogTitle: title });
</script>

<template>
  <s-page-content
    :breadcrumbs="breadcrumbs"
    :loading="isLoading"
  >
    <v-form
      class="d-flex flex-column flex-grow-1"
      @submit.prevent="submit"
    >
      <v-card
        class="mb-4 flex-grow-0"
        data-tour="collection-header"
      >
        <v-card-text>
          <v-row>
            <v-col
              cols="12"
              md="7"
            >
              <v-text-field
                v-model="collection.title"
                hide-details
                :label="Collection.labels.title"
                required
                :rules="[v => !!v || 'Title is required']"
              />
            </v-col>
            <v-col
              cols="12"
              md="3"
            >
              <v-select
                v-model="collection.type"
                :append-inner-icon="Collection.icons[collection.type]"
                hide-details
                :items="Object.values(Collection.enums.type)
                  .filter(type => type !== 'app')
                  .map(type => ({
                    title: Collection.labels[type],
                    value: type,
                    props: { prependIcon: Collection.icons[type] },
                  }))"
                :label="Collection.labels.type"
                menu-icon=""
                required
                :rules="[v => !!v || 'Type is required']"
              />
            </v-col>
            <v-col
              class="d-flex justify-md-center justify-space-between align-center flex-md-column flex-row"
              cols="12"
              md="2"
            >
              <v-switch
                v-model="collection.private"
                v-tooltip:top="Collection.descriptions.private"
                class="mt-md-n1 mt-0"
                density="compact"
                :disabled="collection.master"
                hide-details
                :label="Collection.labels.private"
              />
              <v-switch
                v-if="['library', 'wishlist', 'tradelist', 'blacklist'].includes(collection.type)"
                v-model="collection.master"
                v-tooltip:top="Collection.descriptions.master"
                class="mt-md-n3 mt-0"
                density="compact"
                hide-details
                :label="Collection.labels.master"
              />
            </v-col>
          </v-row>
        </v-card-text>
      </v-card>

      <v-card class="d-flex flex-column flex-grow-1 mb-4">
        <v-tabs v-model="activeTab">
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

        <v-window v-model="activeTab">
          <v-window-item value="apps">
            <v-card-text class="d-flex flex-column overflow-auto">
              <div
                class="d-flex flex-md-row flex-column align-center ga-4 mb-2 flex-wrap"
                data-tour="collection-add"
              >
                <input-app-search
                  v-model="newApp"
                  class="flex-grow-1 w-100 w-md-auto"
                  density="compact"
                  hide-details
                  label="Add single app"
                  min-width="200"
                  prepend-inner-icon="mdi-plus"
                  @update:model-value="addApp"
                />
                <span class="d-none d-md-inline-block">or</span>
                <dialog-add-apps
                  :collection="collection"
                  @submit="addApps"
                >
                  <template #activator="attrs">
                    <v-btn
                      v-bind="attrs.props"
                      :block="!$vuetify.display.mdAndUp"
                      data-tour="collection-add-bulk"
                      :disabled="isNew && !collection.title"
                      variant="tonal"
                    >
                      <v-icon
                        icon="mdi-plus"
                        start
                      />
                      Add multiple apps
                    </v-btn>
                  </template>
                </dialog-add-apps>

                <v-divider
                  v-if="$vuetify.display.mdAndUp"
                  vertical
                />

                <dialog-tag
                  :apps="selectedApps"
                  :collection-type="collection.type"
                  defer
                  @submit="addTag"
                >
                  <template #activator="attrs">
                    <v-btn
                      v-bind="attrs.props"
                      :block="!$vuetify.display.mdAndUp"
                      class="flex-grow-1"
                      :disabled="isNew || !Object.keys(selectedApps).length"
                      variant="tonal"
                    >
                      <v-icon
                        icon="mdi-tag"
                        start
                      />
                      Add tag
                    </v-btn>
                  </template>
                </dialog-tag>

                <v-divider
                  v-if="$vuetify.display.mdAndUp"
                  vertical
                />

                <div class="d-flex flex-md-row flex-column align-center ga-4 flex-grow-1 w-100 w-md-auto">
                  <v-btn
                    :block="!$vuetify.display.mdAndUp"
                    class="flex-grow-1"
                    :color="!Object.keys(selectedApps).length ? undefined : 'error'"
                    :disabled="!Object.keys(selectedApps).length"
                    variant="tonal"
                    @click="removeApps"
                  >
                    <v-icon
                      icon="mdi-delete"
                      start
                    />
                    Remove {{ Object.keys(selectedApps).length || '' }}
                    {{ Object.keys(selectedApps).length === 1 ? 'app' : 'apps' }}
                  </v-btn>
                  <span class="d-none d-md-inline-block">or</span>
                  <dialog-confirm
                    v-if="!isNew"
                    color="red"
                    confirm-text="Empty"
                    @confirm="emptyCollection"
                  >
                    <template #activator="{ props: activatorProps }">
                      <v-btn
                        :block="!$vuetify.display.mdAndUp"
                        class="flex-grow-1"
                        color="error"
                        :loading="loading"
                        variant="tonal"
                        v-bind="activatorProps"
                      >
                        <v-icon
                          icon="mdi-delete-sweep"
                          start
                        />
                        Empty collection
                      </v-btn>
                    </template>
                  </dialog-confirm>
                </div>
              </div>
              <table-apps
                v-model="selectedApps"
                class="flex-grow-1"
                data-tour="collection-apps"
                :exclude-apps="appidsToRemove"
                :include-apps="isNew || empty ? null : appidsToAdd"
                :no-data-text="isNew || empty ? 'No apps added yet' : 'No apps found'"
                no-mandatory
                :only-apps="isNew || empty ? appidsToAdd : null"
                :only-collections="isNew || empty ? null : onlyCollections"
                show-select
                :tag-editing="tagEditing"
                @tag-submit="addTag"
              />
            </v-card-text>
          </v-window-item>

          <v-window-item value="collections">
            <v-card-text class="d-flex flex-column overflow-auto">
              <div class="d-flex flex-md-row flex-column align-center ga-4 mb-2 flex-wrap">
                <dialog-select-collection
                  multiple
                  select-text="Add as subcollection"
                  @select="addCollections"
                >
                  <template #activator="attrs">
                    <v-btn
                      v-bind="attrs.props"
                      :block="!$vuetify.display.mdAndUp"
                      class="flex-grow-1"
                      prepend-icon="mdi-plus"
                      variant="tonal"
                    >
                      Add collections
                    </v-btn>
                  </template>
                </dialog-select-collection>
                <v-divider
                  v-if="$vuetify.display.mdAndUp"
                  vertical
                />
                <v-btn
                  :block="!$vuetify.display.mdAndUp"
                  class="flex-grow-1"
                  color="error"
                  :disabled="!Object.keys(selectedCollections).length"
                  variant="tonal"
                  @click="removeCollections"
                >
                  <v-icon
                    icon="mdi-delete"
                    start
                  />
                  Remove {{ Object.keys(selectedCollections).length || '' }}
                  {{ Object.keys(selectedCollections).length === 1 ? 'collection' : 'collections' }}
                </v-btn>
              </div>
              <table-collections
                v-model="selectedCollections"
                class="flex-grow-1"
                :items="subcollections.length > 0 ? undefined : []"
                :only-collections="subcollections"
                show-select
              />
            </v-card-text>
          </v-window-item>
        </v-window>
      </v-card>

      <v-expansion-panels class="mb-4">
        <v-expansion-panel>
          <v-expansion-panel-title>
            <v-icon
              class="mr-2"
              icon="mdi-cog"
            />
            More options
          </v-expansion-panel-title>
          <v-expansion-panel-text>
            <v-row>
              <v-col cols="12">
                <v-textarea
                  v-model="collection.description"
                  auto-grow
                  :hint="Collection.descriptions.description"
                  :label="Collection.labels.description"
                  persistent-hint
                  rows="3"
                />
              </v-col>
              <v-col
                cols="12"
                md="6"
              >
                <input-date
                  v-model="collection.startsAt"
                  clearable
                  :hint="Collection.descriptions.startsAt"
                  :label="Collection.labels.startsAt"
                  :max-date="collection.endsAt"
                  persistent-hint
                />
              </v-col>
              <v-col
                cols="12"
                md="6"
              >
                <input-date
                  v-model="collection.endsAt"
                  clearable
                  :hint="Collection.descriptions.endsAt"
                  :label="Collection.labels.endsAt"
                  :min-date="collection.startsAt"
                  persistent-hint
                />
              </v-col>
              <v-col cols="12">
                <input-links
                  v-model="collection.links"
                  :hint="Collection.descriptions.links"
                  :label="Collection.labels.links"
                  persistent-hint
                />
              </v-col>
            </v-row>
          </v-expansion-panel-text>
        </v-expansion-panel>
      </v-expansion-panels>

      <v-footer
        class="flex-grow-0"
        data-tour="collection-save"
        rounded
      >
        <v-btn
          variant="text"
          @click="router.back"
        >
          Cancel
        </v-btn>
        <v-spacer />
        <v-btn
          :disabled="!isValid || !isDirty || isLoading"
          :loading="loading"
          type="submit"
          variant="tonal"
        >
          {{ isNew ? 'Create' : 'Save' }}
        </v-btn>
      </v-footer>
    </v-form>
  </s-page-content>
</template>
