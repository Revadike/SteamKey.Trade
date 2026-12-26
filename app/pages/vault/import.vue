<script setup>
  import { FunctionsHttpError } from '@supabase/supabase-js';
  import { useDisplay } from 'vuetify';

  const { Collection, VaultEntry } = useORM();
  const { user } = useAuthStore();
  const { encrypt } = useVaultSecurity();
  const { notify } = useTutorial();
  const { smAndUp, xlAndUp, mobile } = useDisplay();
  const tagsStore = useTagsStore();
  const { barterTagsToTags, decodeHtml, defaultVaultType, getItemTags, getTitleTags, saveImportTags } = useImportTags();

  const supabase = useSupabaseClient();
  const snackbarStore = useSnackbarStore();

  const query = ref('');
  const showSearch = ref(false);
  const searchInput = ref(null);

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
      if (error instanceof FunctionsHttpError) {
        const message = await error.context.json();
        snackbarStore.set('error', message.error || message);
      } else {
        snackbarStore.set('error', 'An unknown error occurred while importing Steam Inventory');
      }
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
        snackbarStore.set('error', 'No items found in your Barter.vg tradable collection');
        return;
      }

      const groups = new Map();
      for (const source of sourceItems) {
        const appid = Number(source.appid);
        if (!Number.isInteger(appid) || appid <= 0) {
          continue;
        }

        const group = groups.get(appid) ?? {
          appid,
          name: source.title ? decodeHtml(source.title) : `${appid}`,
          barterType: null,
          tags: [],
          count: 0
        };

        group.count++;
        if (!group.barterType && source.type) {
          group.barterType = source.type;
        }

        group.tags.push(...(source.tags ?? []));
        groups.set(appid, group);
      }

      const items = [...groups.values()].map(group => ({
        appid: group.appid,
        name: group.name,
        query: group.appid,
        score: 0,
        quality: MATCH_QUALITIES.appid,
        suggestions: [],
        type: defaultVaultType(group.barterType),
        barter: true,
        count: group.count,
        tags: barterTagsToTags(group.tags),
        values: ['']
      }));

      setImports(items);
    } catch (error) {
      console.error(error);
      if (error instanceof FunctionsHttpError) {
        const message = await error.context.json();
        snackbarStore.set('error', message.error || message);
      } else {
        snackbarStore.set('error', 'An unknown error occurred while importing Barter.vg');
      }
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
      snackbarStore.set('error', 'Failed to import collection');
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

  const setImports = (items) => {
    imports.value = items.map(item => ({
      ...item,
      appids: item.appids?.length ? item.appids : (item.appid ? [Number(item.appid)] : [])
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

  const itemTags = item => getItemTags(item);

  const removeItemTag = (item, tag) => {
    item.tags = (item.tags ?? []).filter(existing => existing.tagId !== tag.tagId);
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

      const vaultEntries = linkedImports.filter(item => item.values.filter(Boolean).length > 0);
      const vaultCount = vaultEntries.reduce((acc, item) => acc + item.values.length * (item.appids?.length || 1), 0);

      let tradelistCount = linkedImports.length;
      if (linkedImports.length > 0) {
        const appids = [...new Set(linkedImports.flatMap(item => item.appids?.length ? item.appids : [parseInt(item.appid)]))];
        tradelistCount = appids.length;
        const collection = await Collection.getMasterTradelist(supabase, user.id);
        const existingAppids = await Collection.getMasterCollectionsApps(supabase, user.id).then(({ tradelist }) => tradelist || []);
        const newAppids = appids.filter(appid => !existingAppids.includes(appid));
        if (newAppids.length > 0) {
          await collection.addApps(newAppids, Collection.enums.source.sync);
          tradelistCount = newAppids.length;
        }

        // Only apps that actually ended up in the tradelist can carry its tags.
        const memberAppIds = new Set(await Collection.filterAppIds(supabase, collection.id, appids));

        const seenTags = new Set();
        const tagRows = [];
        for (const item of linkedImports) {
          const appId = parseInt(item.appid);
          if (!memberAppIds.has(appId)) {
            continue;
          }

          for (const tag of itemTags(item)) {
            const key = `${appId}:${tag.tagId}`;
            if (seenTags.has(key)) {
              continue;
            }

            seenTags.add(key);
            tagRows.push({
              collectionId: collection.id,
              appId,
              tagId: tag.tagId,
              body: tag.body ?? null
            });
          }
        }

        await saveImportTags(collection.id, tagRows);
      }

      // Added after the tradelist updates so the vault change can sync Count tags.
      await VaultEntry.addValues(supabase, user.id, vaultEntries);

      isLoading.value = false;
      await navigateTo('/vault');
      snackbarStore.set('success', `Successfully saved ${vaultCount} vault entries and updated ${tradelistCount} apps in your tradelist`);
    } catch (error) {
      console.error(error);
      isLoading.value = false;
      snackbarStore.set('error', 'An error occurred while saving vault entries');
    }
  };

  const onClickSeeAll = () => {
    seeAll.value = !seeAll.value;
  };

  const toggleSearch = () => {
    showSearch.value = !showSearch.value;
    if (showSearch.value) {
      nextTick(() => {
        searchInput.value.focus();
      });
    }
  };

  const changeTo = ({ item, score, quality }, index) => {
    imports.value[index].appid = item.appid;
    imports.value[index].appids = [item.appid];
    imports.value[index].name = item.names[0];
    imports.value[index].score = score;
    imports.value[index].quality = quality ?? null;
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
              v-show="!showSearch && step === 1"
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
              v-if="!showSearch && step === 2"
              class="hidden-sm-and-down"
              density="compact"
              icon="mdi-information-outline"
              text="Vault entries can be steam keys, bundle links, steam gift links, or anything else you want to trade."
              variant="tonal"
            />
            <v-btn
              v-if="!showSearch && step === 3"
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
              v-if="!showSearch && step === 4"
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

            <v-text-field
              v-if="showSearch"
              ref="searchInput"
              v-model="query"
              clearable
              density="comfortable"
              hide-details
              label="Search"
              rounded
              variant="outlined"
              @keydown.escape="showSearch = false"
            />

            <div class="d-flex align-center ml-2">
              <v-btn
                class="me-2"
                :disabled="imports.length === 0"
                icon="mdi-magnify"
                size="small"
                variant="tonal"
                @click="toggleSearch"
              />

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
            v-if="!showSearch && hasBarterImports"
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

        <template #default="{ items, page }">
          <v-alert
            v-if="!showSearch && hasUnresolvedMatches"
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
                <vault-key-apps
                  v-if="item.raw.appid"
                  :disabled="step === 4"
                  :model-value="item.raw.appids"
                  :titles="{ [item.raw.appid]: item.raw.name }"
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
                    <div class="d-flex align-center justify-space-between">
                      <strong
                        class="text-h6 text-truncate"
                        :title="item.raw.name"
                      >
                        {{ item.raw.name }}
                      </strong>
                      <v-menu location="bottom end">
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
                          <v-list-item
                            class="bg-error text-center"
                            @click="() => imports.splice((page - 1) * itemsPerPage + i, 1)"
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
                          <v-list-item
                            v-for="(suggestion, index) in item.raw.suggestions"
                            :key="index"
                            :disabled="suggestion.item.appid === item.raw.appid"
                            width="240px"
                            @click="changeTo(suggestion, (page - 1) * itemsPerPage + i)"
                          >
                            <v-list-item-title>
                              {{ suggestion.item.names[0] || `Unknown App ${suggestion.item.appid}` }}
                            </v-list-item-title>
                            <v-list-item-subtitle>
                              <span :class="`text-${suggestion.quality?.color || 'info'}`">{{ suggestion.quality?.label ?? 'Match' }}</span>
                              | AppID: {{ suggestion.item.appid }}
                            </v-list-item-subtitle>
                          </v-list-item>
                        </v-list>
                      </v-menu>
                    </div>
                  </template>
                </v-list-item>

                <div class="sheet-body">
                  <div
                    v-if="itemTags(item.raw).length"
                    class="import-tags d-flex flex-wrap ga-1"
                  >
                    <v-chip
                      v-for="tag in itemTags(item.raw)"
                      :key="tag.tagId"
                      v-tooltip:top="tagsStore.getLabel(tag)"
                      :aria-label="tagsStore.getLabel(tag)"
                      :closable="!tag.derived"
                      :color="tagsStore.getStyle(tag.tagId).color"
                      density="compact"
                      size="small"
                      variant="tonal"
                      @click:close="removeItemTag(item.raw, tag)"
                    >
                      <v-icon
                        :icon="tagsStore.getStyle(tag.tagId).icon"
                        size="14"
                        :start="Boolean(tag.body)"
                      />
                      <span class="text-truncate d-inline-block">{{ tagsStore.getLabel(tag) }}</span>
                    </v-chip>
                  </div>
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

    .sheet-body {
      height: 180px;
      overflow-y: auto;
      align-items: stretch;
      display: flex;
      flex-direction: column;
      gap: 8px;
      padding: 16px;
    }

    .import-tags {
      max-width: 100%;

      .v-chip {
        max-width: 100%;
      }

      .text-truncate {
        max-width: 160px;
      }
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
