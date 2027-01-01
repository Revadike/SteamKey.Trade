<script setup>
  import { useDisplay } from 'vuetify';
  import { getErrorMessage } from '~/assets/js/errors';

  const { Collection, Tag, VaultEntry } = useORM();
  const { user } = useAuthStore();
  const { encrypt } = useVaultSecurity();
  const { notify } = useTutorial();
  const { smAndUp, xlAndUp, mobile } = useDisplay();
  const { barterTagsToTags, decodeHtml, defaultVaultType, getTitleTags, saveImportTags } = useImportTags();
  const tagsStore = useTagsStore();

  const supabase = useSupabaseClient();
  const snackbarStore = useSnackbarStore();

  const query = ref('');
  const searchExpanded = ref(false);

  const step = ref(1);
  const imports = ref([]);
  const encrypted = ref(false);
  const isLoading = ref(false);

  const seeAll = ref(false);

  const { searchMany, MATCH_QUALITIES, getTopMatch } = useSearchApps();
  const importingSteamInventory = ref(false);
  const importSteamInventory = async () => {
    importingSteamInventory.value = true;
    try {
      const { data, error } = await supabase.functions.invoke('thirdparty-import', {
        body: { source: 'steam-inventory' }
      });

      if (error) {
        throw error;
      }

      const { appids = [], queries = [] } = data;

      if (appids.length === 0 && queries.length === 0) {
        snackbarStore.set('error', 'No items found in your Steam Inventory');
        return;
      }

      const items = [];
      for (const appid of [...new Set(appids)]) {
        const count = appids.filter(id => id === appid).length;
        items.push({
          appid,
          name: null,
          query: appid,
          score: 0,
          quality: MATCH_QUALITIES.appid,
          suggestions: [],
          type: VaultEntry.enums.type.gift,
          count,
          values: Array(count).fill(null)
        });
      }

      const uniqueQueries = [...new Set(queries)];
      for (let i = 0; i < uniqueQueries.length; i += 20) {
        const batch = uniqueQueries.slice(i, i + 20);
        const batchResults = await searchMany(batch);

        batchResults.forEach(({ results }, index) => {
          const query = batch[index];
          const count = queries.filter(q => q === query).length;
          const top = getTopMatch(results);
          items.push({
            appid: top?.item?.appid ?? null,
            name: top?.item?.names?.[0] ?? query,
            query,
            score: top?.score ?? 1,
            quality: top?.quality ?? null,
            suggestions: results.slice(0, 10),
            type: VaultEntry.enums.type.gift,
            count,
            tags: getTitleTags(query, top?.item?.names?.[0]),
            values: Array(count).fill(null)
          });
        });
      }

      setImports(items);
    } catch (error) {
      console.error(error);
      snackbarStore.set('error', await getErrorMessage(error, 'Could not import from Steam Inventory. Please try again.'));
    } finally {
      importingSteamInventory.value = false;
    }
  };

  const importingBartervg = ref(false);
  const importBartervg = async () => {
    importingBartervg.value = true;

    try {
      const { data, error } = await supabase.functions.invoke('thirdparty-import', {
        body: { source: 'bartervg' }
      });

      if (error) {
        throw error;
      }

      const sourceItems = data?.items ?? [];

      if (sourceItems.length === 0) {
        snackbarStore.set('error', 'No items found in your Barter.vg tradable collection. Make sure your Steam account is linked on Barter.vg.');
        return;
      }

      const groups = new Map();
      for (const source of sourceItems) {
        const appid = Number(source.appid);
        if (!Number.isInteger(appid) || appid <= 0) {
          continue;
        }

        const deliveryType = defaultVaultType(source.type);
        const tags = barterTagsToTags(source.tags ?? []);
        const tagsSignature = tags.map(tag => `${tag.slug}:${JSON.stringify(tag.value)}`).join('|');
        const key = `${appid}|${deliveryType}|${tagsSignature}`;

        let group = groups.get(key);
        if (!group) {
          group = {
            appid,
            name: source.title ? decodeHtml(source.title) : `${appid}`,
            barterType: source.type ?? null,
            type: deliveryType,
            tags,
            count: 0
          };
          groups.set(key, group);
        }

        group.count++;
      }

      const items = [...groups.values()].map(group => ({
        appid: group.appid,
        name: group.name,
        query: group.appid,
        score: 0,
        quality: MATCH_QUALITIES.appid,
        suggestions: [],
        type: group.type,
        barter: true,
        count: group.count,
        tags: group.tags,
        values: Array(group.count).fill('')
      }));

      setImports(items);
    } catch (error) {
      console.error(error);
      snackbarStore.set('error', await getErrorMessage(error, 'Could not import from Barter.vg. Please try again.'));
    } finally {
      importingBartervg.value = false;
    }
  };

  const importingCollection = ref(false);
  const importCollection = async (collection) => {
    importingCollection.value = true;
    try {
      const allAppIds = await Collection.getAppIds(supabase, collection.id);

      if (allAppIds.length === 0) {
        snackbarStore.set('error', 'No apps found in the selected collection');
        return;
      }

      const items = allAppIds.map(appid => ({
        appid,
        name: null,
        query: appid,
        score: 0,
        quality: MATCH_QUALITIES.appid,
        suggestions: [],
        type: VaultEntry.enums.type.key,
        values: ['']
      }));
      setImports(items);
      snackbarStore.set('success', `Imported ${items.length} apps from collection`);
    } catch (error) {
      console.error(error);
      snackbarStore.set('error', 'Could not import apps from the selected collection. Please try again.');
    } finally {
      importingCollection.value = false;
    }
  };

  const matchMeta = (item) => {
    if (item?.appid == null) {
      return {
        label: item?.suggestions?.length ? 'Choose one' : 'No title match',
        color: 'warning',
        suffix: ''
      };
    }

    if (!item?.quality) {
      return { label: 'No title match', color: 'warning', suffix: '' };
    }

    return {
      label: item.quality.label,
      color: item.quality.color || 'info',
      suffix: item.quality.key === 'appid' ? ` · ${item.query}` : ` · '${item.query}'`
    };
  };

  const unresolvedMatches = computed(() => {
    return imports.value.filter(item => item.appid == null).length;
  });

  const vaultValueCount = computed(() => imports.value.reduce(
    (count, item) => count + item.values.filter(Boolean).length,
    0
  ));

  watch(() => imports.value.length, (count) => {
    if (count > 0) {
      notify('vault-imported');
    }
  });

  watch(vaultValueCount, (count) => {
    if (count > 0) {
      notify('vault-values');
    }
  });

  watch(encrypted, (value) => {
    if (value) {
      notify('vault-encrypted');
    }
  });

  const hasUnresolvedMatches = computed(() => unresolvedMatches.value > 0);

  const addedAppTitles = reactive({});

  const normalizeTag = (tag) => {
    if (!tag?.slug) {
      return null;
    }

    const meta = tagsStore.resolveTag(tag.slug);

    return {
      tagId: tag.tagId ?? meta?.id ?? null,
      slug: tag.slug,
      scope: tag.scope || meta?.scope || 'collection',
      value: tag.value,
      private: ['note', 'source'].includes(tag.slug)
        ? true
        : (tag.private ?? Boolean(meta?.defaultPrivate ?? false))
    };
  };

  const normalizeTags = tags => (tags ?? []).map(normalizeTag).filter(Boolean);

  const setImports = (items) => {
    imports.value = items.map(item => ({
      ...item,
      appids: item.appids?.length ? item.appids : (item.appid ? [Number(item.appid)] : []),
      values: Array.isArray(item.values) ? item.values : [],
      tags: normalizeTags(item.tags),
      searchMode: null,
      searchExpanded: false,
      searchSelection: null
    }));
  };

  // Adding an app to a key that already has an empty import card merges that card
  const setImportApps = (item, appids) => {
    const added = appids.filter(appId => !item.appids.includes(appId));
    const skipped = [];

    for (const appId of added) {
      const other = imports.value.find(entry => entry !== item && Number(entry.appid) === appId);
      if (!other) {
        continue;
      }

      if (other.values.some(Boolean)) {
        skipped.push(appId);
        continue;
      }

      imports.value = imports.value.filter(entry => entry !== other);
    }

    item.appids = appids.filter(appId => !skipped.includes(appId));

    if (skipped.length) {
      snackbarStore.set('warning', 'That app already has keys in this import');
    }
  };

  const getImportTitles = item => ({
    ...addedAppTitles,
    ...(item.appid ? { [item.appid]: item.name } : {})
  });

  const replaceOptions = item => (item.suggestions ?? [])
    .filter(({ item: suggestionApp }) => suggestionApp.appid !== item.appid)
    .map(({ item: suggestionApp, quality }) => ({
      title: suggestionApp.names?.[0] || `Unknown App ${suggestionApp.appid}`,
      value: suggestionApp.appid,
      quality
    }));

  const openCardSearch = (item, mode) => {
    item.searchMode = mode;
    item.searchSelection = null;
    item.searchExpanded = true;
  };

  const closeCardSearch = (item) => {
    item.searchExpanded = false;
    item.searchSelection = null;
  };

  const onCardSearchExpanded = (item, expanded) => {
    if (!expanded) {
      closeCardSearch(item);
    }
  };

  const removeImport = (item) => {
    imports.value = imports.value.filter(entry => entry !== item);
  };

  const addAppToImport = (item, { appid, title }) => {
    addedAppTitles[appid] = title;
    setImportApps(item, [...item.appids, appid]);
    closeCardSearch(item);
  };

  const replaceImportApp = (item, suggestion) => {
    const title = suggestion.item.names?.[0] || `App ${suggestion.item.appid}`;
    addedAppTitles[suggestion.item.appid] = title;
    item.appid = suggestion.item.appid;
    item.appids = [suggestion.item.appid];
    item.name = title;
    item.score = suggestion.score;
    item.quality = suggestion.quality ?? null;
    closeCardSearch(item);
  };

  const onReplaceSelect = (item, appId) => {
    if (appId === null || appId === undefined) {
      return;
    }

    const suggestion = (item.suggestions ?? []).find(({ item: suggestionApp }) => Number(suggestionApp.appid) === Number(appId));
    if (suggestion) {
      replaceImportApp(item, suggestion);
    }
  };

  const removeItemTag = (item, tag) => {
    item.tags = (item.tags ?? []).filter(existing => existing.tagId !== tag.tagId);
  };

  const tagDialog = useTemplateRef('tagDialog');
  const tagDialogTag = ref(null);
  const tagDialogItem = ref(null);

  const openTagDialog = (item, tag = null) => {
    tagDialogItem.value = item;
    tagDialogTag.value = tag;
    nextTick(() => tagDialog.value?.open());
  };

  const onTagSubmit = (payload) => {
    const item = tagDialogItem.value;
    if (!item) {
      return;
    }

    if (payload.remove) {
      removeItemTag(item, payload);
      return;
    }

    const meta = tagsStore.resolveTag(payload.slug);
    const tag = {
      tagId: payload.tagId,
      slug: payload.slug,
      scope: payload.scope || meta?.scope || 'collection',
      value: payload.value,
      private: Boolean(payload.private)
    };
    const tags = [...(item.tags ?? [])];
    const index = tags.findIndex(existing => existing.tagId === tag.tagId);

    if (index >= 0) {
      tags.splice(index, 1, tag);
    } else {
      tags.push(tag);
    }

    item.tags = tags;
  };

  const hasBarterImports = computed(() => imports.value.some(item => item.barter));

  const encryptAll = async () => {
    await Promise.all(imports.value.map(async (item, i) => {
      const entries = item.values.filter(Boolean);
      const encryptedEntries = await Promise.all(entries.map(entry => encrypt(entry)));
      imports.value[i].values = encryptedEntries;
    }));

    encrypted.value = true;
  };

  const submitVaultEntries = async () => {
    isLoading.value = true;

    try {
      const linkedImports = imports.value.filter(item => item.appid !== null);
      const vaultItems = linkedImports.filter(item => item.values.filter(Boolean).length > 0);
      const vaultlessItems = linkedImports.filter(item => item.values.filter(Boolean).length === 0);
      const vaultCount = vaultItems.reduce(
        (acc, item) => acc + item.values.filter(Boolean).length * (item.appids?.length || 1),
        0
      );

      let tradelistCount = linkedImports.length;
      let collection = null;
      let memberAppIds = new Set();

      if (linkedImports.length > 0) {
        const appids = [...new Set(linkedImports.flatMap(item => item.appids?.length ? item.appids : [parseInt(item.appid)]))];
        tradelistCount = appids.length;
        collection = await Collection.getMasterTradelist(supabase, user.id);
        const existingApps = await Collection.getMasterCollectionsApps(
          supabase,
          user.id,
          null,
          [Collection.enums.type.tradelist],
          appids
        );
        const existingAppids = new Set(existingApps?.tradelist || []);
        const newAppids = appids.filter(appid => !existingAppids.has(appid));
        if (newAppids.length > 0) {
          await collection.addApps(newAppids, Collection.enums.source.sync);
          tradelistCount = newAppids.length;
        }

        // Only apps that actually ended up in the tradelist can carry its tags.
        memberAppIds = new Set(await Collection.filterAppIds(supabase, collection.id, appids));
      }

      const vaultPayloads = vaultItems.map((item) => {
        const tags = (item.tags ?? [])
          .filter(tag => tagsStore.resolveTag(tag.slug)?.types?.includes('vault'))
          .map(tag => ({
            tagId: tag.tagId,
            slug: tag.slug,
            value: tag.value,
            private: Boolean(tag.private)
          }));

        return {
          appid: Number(item.appid),
          appids: item.appids,
          type: item.type,
          values: item.values.filter(Boolean),
          tags
        };
      });

      // Added after the tradelist updates so vault sync can rebuild stock tags.
      await VaultEntry.addValues(supabase, user.id, vaultPayloads);

      const vaultlessAppIds = [...new Set(vaultlessItems.map(item => Number(item.appid)))];
      const existingStockTags = vaultlessAppIds.length > 0
        ? await Collection.getStockTags(supabase, { userId: user.id, appIds: vaultlessAppIds })
        : [];
      const vaultBackedAppIds = new Set(existingStockTags
        .filter(tag => tag.source === Tag.enums.stockSource.vault)
        .map(tag => String(tag.appId)));

      const importTagRows = [];
      const seenKeys = new Set();
      const vaultItemSet = new Set(vaultItems);

      if (collection) {
        for (const item of linkedImports) {
          const appId = Number(item.appid);
          if (!memberAppIds.has(appId)) {
            continue;
          }

          for (const tag of item.tags ?? []) {
            if (tag.tagId == null || tagsStore.resolveTag(tag.slug)?.scope !== 'collection') {
              continue;
            }

            if (tag.slug === 'note' && vaultItemSet.has(item)) {
              continue;
            }

            const key = `collection:${appId}:${tag.tagId}`;
            if (seenKeys.has(key)) {
              continue;
            }

            seenKeys.add(key);
            importTagRows.push({
              appId,
              tagId: tag.tagId,
              slug: tag.slug,
              value: tag.value,
              private: Boolean(tag.private),
              target: 'collection'
            });
          }
        }
      }

      const deliveryCounts = new Map();
      for (const item of vaultlessItems) {
        const appId = Number(item.appid);
        if (!memberAppIds.has(appId) || vaultBackedAppIds.has(String(appId))) {
          continue;
        }

        const deliverySlug = Tag.deliverySlug(item.type);
        const deliveryMeta = tagsStore.resolveTag(deliverySlug);
        if (deliveryMeta?.id != null) {
          const copyCount = Math.max(1, Number(item.count) || 1);
          const key = `stock:${appId}:${deliveryMeta.id}`;
          const current = deliveryCounts.get(key);
          if (current) {
            current.value += copyCount;
          } else {
            deliveryCounts.set(key, {
              appId,
              tagId: deliveryMeta.id,
              slug: deliverySlug,
              value: copyCount,
              private: Boolean(deliveryMeta.defaultPrivate),
              target: 'stock'
            });
          }
        }

        for (const tag of item.tags ?? []) {
          if (tag.tagId == null) {
            continue;
          }

          const meta = tagsStore.resolveTag(tag.slug);
          if (!meta || meta.scope !== 'stock' || !meta.types?.includes('tradelist') || Tag.COUNT_SLUGS.includes(tag.slug)) {
            continue;
          }

          const key = `stock:${appId}:${tag.tagId}`;
          if (seenKeys.has(key)) {
            continue;
          }

          seenKeys.add(key);
          importTagRows.push({
            appId,
            tagId: tag.tagId,
            slug: tag.slug,
            value: tag.value,
            private: Boolean(tag.private),
            target: 'stock'
          });
        }
      }

      for (const [key, delivery] of deliveryCounts) {
        if (!seenKeys.has(key)) {
          seenKeys.add(key);
          importTagRows.push(delivery);
        }
      }

      if (collection && importTagRows.length > 0) {
        await saveImportTags(collection.id, importTagRows, { ownerId: user.id });
      }

      isLoading.value = false;
      await navigateTo('/vault');
      snackbarStore.set('success', `Successfully saved ${vaultCount} vault entries and updated ${tradelistCount} apps in your tradelist`);
    } catch (error) {
      console.error(error);
      isLoading.value = false;
      snackbarStore.set('error', await getErrorMessage(error, 'Could not save your vault entries. Please try again.'));
    }
  };

  const onClickSeeAll = () => {
    seeAll.value = !seeAll.value;
  };

  const itemsPerPage = computed(() => {
    if (seeAll.value) {
      return imports.value.length;
    }

    return xlAndUp.value ? 8 : (smAndUp.value ? 6 : 2);
  });

  watch([
    () => imports.value,
    () => encrypted.value
  ], () => {
    if (imports.value.length === 0) {
      step.value = 1;
    // } else if (imports.value.every(item => item.value.filter(Boolean).length === 0)) {
    //   step.value = 2;
    // } else if (imports.value.some(item => item.value.filter(Boolean).length > 0) && !encrypted.value) {
    } else if (!encrypted.value) {
      step.value = 3;
    // } else if (imports.value.some(item => item.value.filter(Boolean).length > 0) && encrypted.value) {
    } else if (encrypted.value) {
      step.value = 4;
    }
  }, { immediate: true, deep: true });

  const breadcrumbs = [
    { title: 'Home', to: '/' },
    { title: 'Vault', to: '/vault' },
    { title: 'Import', disabled: true }
  ];

  useSeoMeta({
    title: 'Vault Import',
    ogTitle: 'Vault Import'
  });

  definePageMeta({
    middleware: 'authenticated'
  });
</script>

<template>
  <s-page-content :breadcrumbs="breadcrumbs">
    <dialog-vault-security v-if="!user.publicKey" />

    <div class="h-100">
      <v-data-iterator
        class="vault-import"
        :items="imports"
        :items-per-page="itemsPerPage"
        :search="query"
      >
        <template #header="{ page, pageCount, prevPage, nextPage }">
          <v-stepper
            class="mb-5 overflow-visible"
            data-tour="vault-import-steps"
            :mobile="mobile"
            :model-value="step"
          >
            <v-stepper-header>
              <template
                v-for="(item, i) in ['Import trade list', 'Enter vault entries', 'Encrypt vault entries', 'Save to vault']"
                :key="i"
              >
                <v-divider v-if="i" />
                <v-stepper-item
                  :complete="step > i + 1"
                  :edit-icon="step === i + 1 ? 'mdi-pencil' : null"
                  editable
                  :title="item"
                  :value="i + 1"
                  @click="step = i + 1"
                />
              </template>
            </v-stepper-header>
          </v-stepper>

          <div
            class="d-flex justify-space-between mb-5 align-center"
            data-tour="vault-import-methods"
            style="height: 40px;"
          >
            <v-slide-group
              v-show="!searchExpanded && step === 1"
              class="import-buttons"
              show-arrows
            >
              <v-slide-group-item>
                <dialog-manual-import @import="setImports">
                  <template #activator="{ props: activatorProps }">
                    <v-btn
                      v-bind="activatorProps"
                      :disabled="importingSteamInventory || importingBartervg || importingCollection"
                      variant="tonal"
                    >
                      <v-icon icon="mdi-text-box-edit-outline" />
                      <span class="hidden-sm-and-down ml-0 ml-sm-2">
                        Manual
                      </span>
                    </v-btn>
                  </template>
                </dialog-manual-import>
              </v-slide-group-item>

              <v-slide-group-item>
                <dialog-select-collection
                  :multiple="false"
                  :table-props="{ onlyUsers: [user.id], maxSelection: 1 }"
                  @select="importCollection"
                >
                  <template #activator="{ props: activatorProps }">
                    <v-btn
                      v-bind="activatorProps"
                      :disabled="importingSteamInventory || importingBartervg"
                      :loading="importingCollection"
                      variant="tonal"
                    >
                      <v-icon icon="mdi-apps" />
                      <span class="hidden-sm-and-down ml-0 ml-sm-2">
                        Collection
                      </span>
                    </v-btn>
                  </template>
                </dialog-select-collection>
              </v-slide-group-item>

              <v-slide-group-item>
                <v-btn
                  :disabled="importingBartervg || importingCollection"
                  :loading="importingSteamInventory"
                  variant="tonal"
                  @click="importSteamInventory"
                >
                  <v-icon icon="mdi-steam" />
                  <span class="hidden-sm-and-down ml-0 ml-sm-2">
                    Steam Inventory
                  </span>
                </v-btn>
              </v-slide-group-item>

              <v-slide-group-item>
                <dialog-steamtrades-import @import="setImports">
                  <template #activator="{ props: activatorProps }">
                    <v-btn
                      v-bind="activatorProps"
                      :disabled="importingSteamInventory || importingBartervg || importingCollection"
                      variant="tonal"
                    >
                      <v-icon icon="mdi-gamepad-circle" />
                      <span class="hidden-sm-and-down ml-0 ml-sm-2">
                        SteamTrades
                      </span>
                    </v-btn>
                  </template>
                </dialog-steamtrades-import>
              </v-slide-group-item>

              <v-slide-group-item>
                <v-btn
                  :disabled="importingSteamInventory || importingCollection"
                  :loading="importingBartervg"
                  variant="tonal"
                  @click="importBartervg"
                >
                  <v-icon icon="mdi-swap-horizontal" />
                  <span class="hidden-sm-and-down ml-0 ml-sm-2">
                    Barter.vg
                  </span>
                </v-btn>
              </v-slide-group-item>

              <!-- <v-btn
                  disabled
                  variant="tonal"
                >
                  <v-icon icon="mdi-reddit" />
                  <span class="hidden-sm-and-down ml-0 ml-sm-2">
                    Reddit
                  </span>
                </v-btn> -->
            </v-slide-group>
            <v-alert
              v-if="!searchExpanded && step === 2"
              class="hidden-sm-and-down"
              density="compact"
              icon="mdi-information-outline"
              text="Vault entries can be steam keys, bundle links, steam gift links, or anything else you want to trade."
              variant="tonal"
            />
            <v-btn
              v-if="!searchExpanded && step === 3"
              data-tour="vault-import-encrypt"
              :disabled="encrypted || hasUnresolvedMatches || imports.every(item => !item.values.filter(Boolean).length)"
              variant="tonal"
              @click="encryptAll"
            >
              <v-icon icon="mdi-lock" />
              <span>
                Encrypt
              </span>
            </v-btn>
            <v-btn
              v-if="!searchExpanded && step === 4"
              data-tour="vault-import-submit"
              :disabled="hasUnresolvedMatches"
              :loading="isLoading"
              variant="tonal"
              @click="submitVaultEntries"
            >
              <v-icon icon="mdi-content-save" />
              <span>
                Submit
              </span>
            </v-btn>

            <s-expandable-search
              v-model:expanded="searchExpanded"
              class="import-search flex-grow-1 me-2"
              :disabled="imports.length === 0"
              tooltip="Search"
            >
              <v-text-field
                v-model="query"
                clearable
                density="comfortable"
                hide-details
                label="Search"
                rounded
                variant="outlined"
              />
            </s-expandable-search>

            <div class="d-flex align-center ml-2">
              <v-btn
                class="me-2"
                :disabled="page === 1"
                icon="mdi-arrow-left"
                size="small"
                variant="tonal"
                @click="prevPage"
              />

              <v-btn
                :disabled="page === pageCount"
                icon="mdi-arrow-right"
                size="small"
                variant="tonal"
                @click="nextPage"
              />
            </div>
          </div>

          <v-alert
            v-if="!searchExpanded && hasBarterImports"
            class="mb-4"
            density="compact"
            icon="mdi-tag-multiple-outline"
            text="Barter delivery types and tags are pre-filled. Review the type and tags per app."
            variant="tonal"
          />
        </template>

        <template #no-data>
          <v-container class="d-flex flex-column align-center justify-center h-100">
            <v-fade-transition leave-absolute>
              <span
                v-if="step === 1 && query.length === 0"
                class="text-disabled font-italic"
              >
                Begin by importing your trade list using a method above
              </span>
              <span
                v-else-if="query.length > 0"
                class="text-disabled font-italic"
              >
                No results found for '{{ query }}'
              </span>
              <span
                v-else
                class="text-disabled font-italic"
              >
                Go back to step 1 to import your trade list
              </span>
            </v-fade-transition>
          </v-container>
        </template>

        <template #default="{ items }">
          <v-alert
            v-if="!searchExpanded && hasUnresolvedMatches"
            class="mb-4"
            density="compact"
            icon="mdi-alert-circle-outline"
            type="warning"
            variant="tonal"
          >
            Choose a match (or delete) for {{ unresolvedMatches }} item{{ unresolvedMatches === 1 ? '' : 's' }} before continuing.
          </v-alert>
          <v-row>
            <v-col
              v-for="(item, i) in items"
              :key="i"
              cols="12"
              sm="4"
              xl="3"
            >
              <v-sheet
                class="position-relative"
                data-tour="vault-import-card"
                rounded
              >
                <div class="import-app-header">
                  <vault-key-apps
                    v-if="item.raw.appid"
                    :model-value="item.raw.appids"
                    :titles="getImportTitles(item.raw)"
                    @update:model-value="appids => setImportApps(item.raw, appids)"
                  />
                  <v-img
                    v-else
                    :alt="item.raw.name"
                    class="bg-surface-variant"
                    cover
                    height="150"
                    src="/applogo.svg"
                  />
                  <app-tag-chips
                    class="import-app-header__tags"
                    closable
                    hover-add
                    link
                    :show-add="step !== 4"
                    :tags="item.raw.tags"
                    @add="openTagDialog(item.raw)"
                    @tag-click="tag => openTagDialog(item.raw, tag)"
                    @tag-remove="tag => removeItemTag(item.raw, tag)"
                  />
                </div>

                <v-list-item
                  density="comfortable"
                  lines="two"
                  :title="item.raw.name"
                >
                  <template #subtitle>
                    <span :class="`text-${matchMeta(item.raw).color}`">{{ matchMeta(item.raw).label }}</span>
                    <span
                      v-if="matchMeta(item.raw).suffix"
                      class="text-medium-emphasis"
                    >{{ matchMeta(item.raw).suffix }}</span>
                  </template>
                  <template #title>
                    <div class="d-flex align-center ga-2">
                      <strong
                        v-if="!item.raw.searchExpanded"
                        class="text-h6 text-truncate"
                        :title="item.raw.name"
                      >
                        {{ item.raw.name }}
                      </strong>
                      <s-expandable-search
                        class="flex-grow-1"
                        :expanded="Boolean(item.raw.searchExpanded)"
                        @update:expanded="expanded => onCardSearchExpanded(item.raw, expanded)"
                      >
                        <input-app-search
                          v-if="item.raw.searchMode === 'activate'"
                          v-model="item.raw.searchSelection"
                          density="compact"
                          hide-details
                          label=""
                          menu-icon=""
                          placeholder="Search app..."
                          rounded
                          single-line
                          variant="outlined"
                          @select="app => addAppToImport(item.raw, app)"
                        />
                        <v-autocomplete
                          v-else-if="item.raw.searchMode === 'replace'"
                          v-model="item.raw.searchSelection"
                          density="compact"
                          hide-details
                          :items="replaceOptions(item.raw)"
                          label=""
                          menu-icon=""
                          placeholder="Replace with..."
                          rounded
                          single-line
                          variant="outlined"
                          @update:model-value="appId => onReplaceSelect(item.raw, appId)"
                        >
                          <template #item="{ item: option, props: optionProps }">
                            <v-list-item v-bind="optionProps">
                              <template #subtitle>
                                <span :class="`text-${option.raw.quality?.color || 'info'}`">{{ option.raw.quality?.label ?? 'Match' }}</span>
                                | AppID: {{ option.raw.value }}
                              </template>
                            </v-list-item>
                          </template>
                        </v-autocomplete>

                        <template #toggle="{ expanded, close }">
                          <v-menu
                            v-if="!expanded"
                            location="bottom end"
                          >
                            <template #activator="{ props }">
                              <v-btn
                                v-bind="props"
                                icon="mdi-dots-vertical"
                                :ripple="false"
                                size="small"
                                variant="plain"
                              />
                            </template>

                            <v-list>
                              <v-list-item @click="openCardSearch(item.raw, 'activate')">
                                <v-list-item-title>
                                  <v-icon
                                    class="mt-n1"
                                    icon="mdi-plus-box-multiple"
                                    size="small"
                                    start
                                  />
                                  <strong class="text-button">Activates more</strong>
                                </v-list-item-title>
                              </v-list-item>
                              <v-list-item @click="openCardSearch(item.raw, 'replace')">
                                <v-list-item-title>
                                  <v-icon
                                    class="mt-n1"
                                    icon="mdi-swap-horizontal"
                                    size="small"
                                    start
                                  />
                                  <strong class="text-button">Replace app</strong>
                                </v-list-item-title>
                              </v-list-item>
                              <v-list-item
                                class="text-error"
                                @click="removeImport(item.raw)"
                              >
                                <v-list-item-title>
                                  <v-icon
                                    class="mt-n1"
                                    icon="mdi-delete"
                                    size="small"
                                    start
                                  />
                                  <strong class="text-button">Delete</strong>
                                </v-list-item-title>
                              </v-list-item>
                            </v-list>
                          </v-menu>
                          <v-btn
                            v-else
                            icon="mdi-close"
                            :ripple="false"
                            size="small"
                            variant="plain"
                            @click="close"
                          />
                        </template>
                      </s-expandable-search>
                    </div>
                  </template>
                </v-list-item>

                <div class="sheet-body">
                  <input-vault-entries
                    v-model="item.raw"
                    :disabled="step === 4"
                    :encrypted="encrypted"
                    @update:encrypted="val => encrypted = val"
                  />
                </div>
              </v-sheet>
            </v-col>
          </v-row>
        </template>

        <template #footer="{ page, pageCount }">
          <v-footer
            class="justify-space-between mt-5"
            rounded
          >
            Total: {{ imports.length }}
            <v-btn
              v-if="pageCount > 1 || seeAll"
              class="me-8"
              variant="text"
              @click="onClickSeeAll"
            >
              <span class="text-decoration-underline text-none">
                {{ seeAll ? 'See less' : 'See all' }}
              </span>
            </v-btn>

            <div>
              Page {{ page }} of {{ pageCount }}
            </div>
          </v-footer>
        </template>
      </v-data-iterator>
    </div>

    <dialog-tag
      ref="tagDialog"
      defer
      mode="import"
      :tag="tagDialogTag"
      @submit="onTagSubmit"
    />
  </s-page-content>
</template>

<style lang="scss" scoped>
  .vault-import {
    height: 100%;
    display: flex;
    flex-direction: column;

    ::v-deep(> div:nth-child(3)) {
      height: 100%;
    }

    .import-app-header {
      position: relative;
      overflow: hidden;
      border-radius: inherit;

      &__tags {
        position: absolute;
        right: 6px;
        bottom: 6px;
        left: 6px;
        z-index: 2;
        gap: 4px;
        pointer-events: none;
      }

      &:hover :deep(.app-tag-chips__add),
      &:focus-within :deep(.app-tag-chips__add) {
        opacity: 1;
      }
    }

    .sheet-body {
      height: 180px;
      overflow-y: auto;
      align-items: stretch;
      display: flex;
      flex-direction: column;
      gap: 8px;
      padding: 16px;
    }

    .import-buttons {
      &::v-deep(.v-slide-group__prev.v-slide-group__prev--disabled),
      &::v-deep(.v-slide-group__next.v-slide-group__next--disabled) {
        display: none;
      }

      // only outer buttons are rounded, inner buttons are connected
      &::v-deep(.v-btn) {
        border-radius: 0;
        // divider line between buttons
        &::before {
          content: '';
          position: absolute;
          top: 4px;
          bottom: 4px;
          left: 0;
          width: 1px;
          background-color: rgba(var(--v-theme-on-surface), 0.12);
        }

        &:first-child {
          border-top-left-radius: 8px;
          border-bottom-left-radius: 8px;
          &::before {
            display: none;
          }
        }

        &:last-child {
          border-top-right-radius: 8px;
          border-bottom-right-radius: 8px;
        }
      }
    }
  }
</style>
