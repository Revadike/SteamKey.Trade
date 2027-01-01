<script setup>
  import { formatNumber, formatDate } from '~/assets/js/format';

  const { downloadTextFile, renderCsv } = useDownload();
  const snackbarStore = useSnackbarStore();
  const { user } = storeToRefs(useAuthStore());
  const { isUnlocked, decrypt, maskedValue } = useVaultSecurity();
  const { App, Tag, VaultEntry, Trade } = useORM();
  const tagsStore = useTagsStore();

  const supabase = useSupabaseClient();

  const table = ref(null);
  const appsTable = ref(null);
  const activeTab = useSearchParam('tab', 'unsent');
  const activeApp = useSearchParam('appid', null);
  const activeAction = useSearchParam('action', null);
  const activeDialog = ref(false);
  const manageDialog = ref(false);
  const pageMounted = ref(false);
  const activeEntryTag = ref(null);
  const tagDialog = ref(null);
  const tagDialogGroupIds = ref([]);
  const tagDialogTag = ref(null);

  // Reset active app when tab changes
  watch(activeTab, () => {
    activeApp.value = null;
  });

  watch(activeEntryTag, () => {
    if (activeApp.value) {
      table.value?.refresh?.();
    }
  });

  const { data: counts, refresh } = useSupabaseData('vault-counts');

  const headers = computed(() => [
    { title: VaultEntry.labels.createdAt, value: VaultEntry.fields.createdAt, sortable: true },
    { title: VaultEntry.labels.type, value: `${VaultEntry.table}.${VaultEntry.fields.type}`, sortable: false },
    { title: VaultEntry.labels.value, value: VaultEntry.values.fields.value, sortable: false },
    { title: VaultEntry.labels.tags, value: 'tags', sortable: false },
    ...(activeTab.value === 'unsent' ? [] : [{
      title: activeTab.value === 'sent' ? VaultEntry.labels.to : VaultEntry.labels.from,
      value: `${VaultEntry.table}.${Trade.table}`
    }]),
    { title: VaultEntry.labels.actions, value: 'actions', sortable: false, align: 'end' }
  ]);

  const entryTagDefinitions = computed(() => tagsStore.getDefinitionsForContext('vault')
    .filter(tag => tag.slug && tag.id != null));
  const entryTagFilters = computed(() => entryTagDefinitions.value.map(({
    title,
    slug,
    color,
    icon
  }) => ({
    title,
    value: slug,
    color,
    icon
  })));

  const groupApps = new Map();
  const pendingGroupIds = new Set();
  let groupAppsBatch = null;

  const loadGroupApps = async (groupIds) => {
    const siblings = await VaultEntry.getGroupApps(supabase, user.value.id, groupIds);

    for (const groupId of groupIds) {
      groupApps.set(groupId, []);
    }

    for (const { groupId, appId, title } of siblings) {
      groupApps.get(groupId)?.push({
        appId,
        title: title || `App ${appId}`
      });
    }
  };

  // Group memberships never change, so they are fetched once per group, batched per rendered page
  const getGroupApps = (groupId) => {
    if (groupApps.has(groupId)) {
      return Promise.resolve(groupApps.get(groupId));
    }

    pendingGroupIds.add(groupId);
    if (!groupAppsBatch) {
      groupAppsBatch = Promise.resolve()
        .then(async () => {
          while (pendingGroupIds.size) {
            const groupIds = [...pendingGroupIds].filter(id => !groupApps.has(id));
            pendingGroupIds.clear();

            if (!groupIds.length) {
              continue;
            }

            try {
              await loadGroupApps(groupIds);
            } catch (error) {
              console.error(error);
            }
          }
        })
        .finally(() => {
          groupAppsBatch = null;
        });
    }

    return groupAppsBatch.then(() => groupApps.get(groupId) || []);
  };

  const queryGetter = () => {
    const filterTagId = activeEntryTag.value ? tagsStore.getIdBySlug(activeEntryTag.value) : null;
    const tagFilterEmbed = filterTagId != null
      ? `,
          filter_group:${VaultEntry.groups.table}!inner(
            filter_tags:${VaultEntry.tags.table}!inner(
              ${VaultEntry.tags.fields.tagId}
            )
          )`
      : '';

    let query = supabase
      .from(VaultEntry.values.table)
      .select(`*,
        ${VaultEntry.table}!inner(*,
          ${Trade.table}(
            ${Trade.fields.id},
            ${Trade.fields.receiverId},
            ${Trade.fields.senderId}
          ),
          group:${VaultEntry.groups.table}(
            ${VaultEntry.groups.fields.id},
            tags:${VaultEntry.tags.table}(
              ${VaultEntry.tags.fields.tagId},
              ${VaultEntry.tags.fields.valueNumber},
              ${VaultEntry.tags.fields.valueDate},
              ${VaultEntry.tags.fields.valueText},
              ${VaultEntry.tags.fields.valueTexts},
              ${VaultEntry.tags.fields.private},
              ${VaultEntry.tags.fields.updatedAt}
            )
          )${tagFilterEmbed},
          is_sent
        )
      `)
      .eq(VaultEntry.values.fields.receiverId, user.value.id)
      .eq(`${VaultEntry.table}.${VaultEntry.fields.appId}`, activeApp.value);

    if (activeTab.value === 'unsent') {
      query = query.is(`${VaultEntry.table}.${VaultEntry.fields.tradeId}`, null);
    } else if (activeTab.value === 'sent') {
      query = query
        .not(`${VaultEntry.table}.${VaultEntry.fields.tradeId}`, 'is', null)
        .eq(`${VaultEntry.table}.is_sent`, true);
    } else if (activeTab.value === 'received') {
      query = query
        .not(`${VaultEntry.table}.${VaultEntry.fields.tradeId}`, 'is', null)
        .eq(`${VaultEntry.table}.is_sent`, false);
    }

    if (filterTagId != null) {
      query = query.eq(
        `${VaultEntry.table}.filter_group.filter_tags.${VaultEntry.tags.fields.tagId}`,
        filterTagId
      );
    }

    return query;
  };

  const mapItem = async (item) => {
    const entry = item[VaultEntry.table];
    const group = Array.isArray(entry.group) ? entry.group[0] : entry.group;
    const entryTags = (group?.tags ?? []).map((tag) => {
      const normalized = VaultEntry.fromDB(tag, VaultEntry.tags.fields);

      return {
        ...normalized,
        slug: tagsStore.getById(normalized.tagId)?.slug ?? null
      };
    });
    const groupMembers = await getGroupApps(entry[VaultEntry.fields.groupId]);
    const value = isUnlocked.value ? await decrypt(item[VaultEntry.values.fields.value]) : maskedValue;

    return {
      ...item,
      entryTags,
      groupApps: groupMembers.filter(({ appId }) => appId !== entry[VaultEntry.fields.appId]),
      [VaultEntry.values.fields.value]: isUnlocked.value ? value : maskedValue
    };
  };

  watch(isUnlocked, () => {
    table.value?.remap?.();
  });

  const vaultQuickFilters = computed(() => {
    if (activeTab.value !== 'received') {
      return [];
    }

    return [{
      title: 'Unrevealed',
      value: {
        fields: [{
          field: `${VaultEntry.table}.${VaultEntry.fields.revealedAt}`,
          operation: 'is',
          value: 'null'
        }]
      }
    }];
  });

  const loadEntries = async (appid) => {
    activeApp.value = null;
    await nextTick();
    activeApp.value = appid;
  };

  const deleteEntry = async (item) => {
    const { error } = await supabase
      .from(VaultEntry.table)
      .delete()
      .eq(VaultEntry.fields.id, item[VaultEntry.values.fields.vaultEntryId]);

    if (error) {
      snackbarStore.set('error', 'Failed to delete entry');
      return;
    }

    snackbarStore.set('success', 'Entry deleted successfully');
    await Promise.all([
      table.value?.refresh?.(),
      refresh()
    ]);
  };

  // on Escape key press, clear active app
  const clearApp = (event) => {
    if (event.key === 'Escape') {
      activeApp.value = null;
    }
  };

  const onImport = async () => {
    await Promise.all([
      table.value?.refresh?.(),
      refresh()
    ]);
    activeDialog.value = false;
  };

  const openTagDialog = (item, tag = null) => {
    tagDialogGroupIds.value = [item[VaultEntry.table][VaultEntry.fields.groupId]];
    tagDialogTag.value = tag;
    nextTick(() => tagDialog.value?.open());
  };

  const onTagSubmit = () => table.value?.refresh?.();

  const onVaultReset = async () => {
    manageDialog.value = false;
    await Promise.all([
      appsTable.value?.refresh?.(),
      refresh()
    ]);
  };

  // The open dialog is mirrored in the ?action query parameter.
  const syncDialogsFromRoute = () => {
    if (!pageMounted.value) {
      return;
    }

    if (activeAction.value === 'manage' && user.value?.publicKey) {
      manageDialog.value = true;
    } else if (manageDialog.value) {
      manageDialog.value = false;
    }

    if (activeAction.value === 'add' && activeApp.value && user.value?.publicKey) {
      activeDialog.value = true;
    } else if (activeDialog.value) {
      activeDialog.value = false;
    }
  };

  watch([activeAction, () => user.value?.publicKey, pageMounted], syncDialogsFromRoute);

  // Close the add-entries dialog when the active app is cleared.
  watch(activeApp, (appid) => {
    activeEntryTag.value = null;

    if (!appid && activeDialog.value) {
      activeDialog.value = false;
    }
  });

  watch(manageDialog, (open) => {
    if (open) {
      if (activeAction.value !== 'manage') {
        activeAction.value = 'manage';
      }
    } else if (activeAction.value === 'manage') {
      activeAction.value = null;
    }
  });

  watch(activeDialog, (open) => {
    if (open) {
      if (activeAction.value !== 'add') {
        activeAction.value = 'add';
      }
    } else if (activeAction.value === 'add') {
      activeAction.value = null;
    }
  });

  onMounted(() => {
    window.addEventListener('keydown', clearApp);
    pageMounted.value = true;

    // Open after mount so the dialog's overlay root exists.
    syncDialogsFromRoute();
  });

  onBeforeUnmount(() => {
    window.removeEventListener('keydown', clearApp);
  });

  const copy = (value) => {
    if (!isUnlocked.value) {
      return;
    }

    navigator.clipboard.writeText(value);
    snackbarStore.set('success', 'Copied to clipboard');
  };

  const reveal = async (item) => {
    if (!isUnlocked.value) {
      return;
    }

    const instance = new VaultEntry(item[VaultEntry.table][VaultEntry.fields.id]);
    instance.revealedAt = new Date();
    await instance.save();
    await table.value?.refresh?.();
  };

  const formatExportTag = (tag) => {
    const meta = tagsStore.resolveTag(tag);
    if (!meta) {
      return null;
    }

    if (!meta.slug) {
      return meta.title;
    }

    const value = Tag.resolveValue(tag, meta);
    return Tag.formatDisplay(meta.slug, value, { locale: 'en', compact: false }).tooltip || meta.title;
  };

  const exporting = ref(false);
  const exportVault = async () => {
    if (!isUnlocked.value) {
      snackbarStore.set('warning', 'Unlock your vault to export your entries');
      return;
    }

    exporting.value = true;

    let rawData;
    try {
      rawData = await VaultEntry.getExportEntries(supabase, user.value.id);
    } catch (error) {
      console.error(error);
      snackbarStore.set('error', 'Failed to export vault');
      exporting.value = false;
      return;
    }

    const groupIds = [...new Set(rawData.map(item => item[VaultEntry.fields.groupId]).filter(Boolean))];
    let groupTags = [];

    try {
      groupTags = await VaultEntry.getGroupTags(supabase, groupIds);
    } catch (error) {
      console.error(error);
    }

    const tagsByGroup = new Map();
    for (const tag of groupTags) {
      const rows = tagsByGroup.get(tag.vaultGroupId);
      if (rows) {
        rows.push(tag);
      } else {
        tagsByGroup.set(tag.vaultGroupId, [tag]);
      }
    }

    const delimiter = ';';

    const data = await Promise.all(rawData.map(async item => ({
      ...item,
      tags: (tagsByGroup.get(item[VaultEntry.fields.groupId]) ?? [])
        .map(formatExportTag)
        .filter(Boolean)
        .join(', '),
      [VaultEntry.values.fields.value]: await decrypt(item[VaultEntry.values.fields.value]),
      [VaultEntry.fields.tradeId]: item[VaultEntry.fields.tradeId]
        ? new URL(`/trade/${item[VaultEntry.fields.tradeId]}`, window.location.origin).href
        : '',
      [VaultEntry.fields.createdAt]: formatDate(item[VaultEntry.fields.createdAt]),
      [VaultEntry.fields.updatedAt]: formatDate(item[VaultEntry.fields.updatedAt]),
      [VaultEntry.fields.revealedAt]: formatDate(item[VaultEntry.fields.revealedAt])
    })));

    const headers = [
      { key: VaultEntry.fields.appId, label: VaultEntry.labels.appId },
      { key: VaultEntry.fields.tradeId, label: VaultEntry.labels.tradeId },
      { key: VaultEntry.fields.type, label: VaultEntry.labels.type },
      { key: VaultEntry.values.fields.value, label: VaultEntry.labels.value },
      { key: 'tags', label: VaultEntry.labels.tags },
      { key: VaultEntry.fields.revealedAt, label: VaultEntry.labels.revealedAt },
      { key: VaultEntry.fields.updatedAt, label: VaultEntry.labels.updatedAt },
      { key: VaultEntry.fields.createdAt, label: VaultEntry.labels.createdAt }
    ];

    const csv = renderCsv(data, headers, { delimiter });

    const date = new Date().toISOString()
      .slice(0, 10);

    downloadTextFile({
      filename: `skt-vault-${date}`,
      extension: 'csv',
      text: csv,
      mime: 'text/csv',
      includeBom: true
    });
    snackbarStore.set('success', 'Vault exported successfully');

    exporting.value = false;
  };

  const title = 'Vault';
  const breadcrumbs = [
    { title: 'Home', href: '/' },
    { title, disabled: true }
  ];

  useSeoMeta({ title, ogTitle: title });
  definePageMeta({
    middleware: 'authenticated'
  });
</script>

<template>
  <s-page-content :breadcrumbs="breadcrumbs">
    <template #actions>
      <v-btn
        to="/vault/import"
        variant="flat"
      >
        <v-icon
          icon="mdi-import"
          start
        />
        Import
      </v-btn>
      <v-btn
        :disabled="exporting || !isUnlocked"
        :loading="exporting"
        variant="flat"
        @click="() => exportVault()"
      >
        <v-icon
          icon="mdi-export"
          start
        />
        Export
      </v-btn>
      <dialog-vault-manage
        v-if="user?.publicKey"
        v-model="manageDialog"
        @reset="onVaultReset"
      >
        <template #activator="attrs">
          <!-- Fixed box centers the gear on the Vault Entries + button column -->
          <span
            class="d-flex align-center justify-center"
            style="width: 40px; height: 36px; margin-left: auto; margin-right: 4px;"
          >
            <v-icon
              v-bind="attrs.props"
              icon="mdi-cog"
              variant="text"
            />
          </span>
        </template>
      </dialog-vault-manage>
    </template>

    <div class="d-flex flex-grow-1">
      <v-row class="w-100">
        <v-col
          cols="12"
          lg="6"
        >
          <v-card class="d-flex flex-column fill-height">
            <v-tabs
              v-model="activeTab"
              class="flex-grow-0"
              data-tour="vault-tabs"
            >
              <v-tab
                :style="{ width: '33%' }"
                value="unsent"
              >
                <v-icon
                  icon="mdi-arrow-up"
                  start
                />
                Unsent

                <template #append>
                  <v-chip
                    size="small"
                    :text="formatNumber(counts?.unsent) || '0'"
                    variant="tonal"
                  />
                </template>
              </v-tab>
              <v-divider vertical />
              <v-tab
                :style="{ width: '33%' }"
                value="sent"
              >
                <v-icon
                  icon="mdi-arrow-down"
                  start
                />
                Sent

                <template #append>
                  <v-chip
                    size="small"
                    :text="formatNumber(counts?.sent) || '0'"
                    variant="tonal"
                  />
                </template>
              </v-tab>
              <v-divider vertical />
              <v-tab
                :style="{ width: '33%' }"
                value="received"
              >
                <v-icon
                  icon="mdi-arrow-down"
                  start
                />
                Received

                <template #append>
                  <v-chip
                    size="small"
                    :text="formatNumber(counts?.received) || '0'"
                    variant="tonal"
                  />
                </template>
              </v-tab>
            </v-tabs>
            <v-divider />

            <v-window>
              <v-window-item class="h-100">
                <table-apps
                  ref="appsTable"
                  class="h-100"
                  :default-sort-by="[{ key: App.fields.title, order: 'asc' }]"
                  filters-in-url
                  :only-vault-received="activeTab === 'received'"
                  :only-vault-sent="activeTab === 'sent'"
                  :only-vault-unsent="activeTab === 'unsent'"
                  :quick-filters="vaultQuickFilters"
                  readonly
                  @click:row="({ id }) => loadEntries(id)"
                />
              </v-window-item>
            </v-window>
          </v-card>
        </v-col>
        <v-col
          cols="12"
          lg="6"
        >
          <v-card class="fill-height d-flex flex-column align-stretch">
            <v-card-title
              class="d-flex flex-row align-center text-button"
              style="height: 48px;"
            >
              <v-icon
                icon="mdi-format-list-bulleted"
                start
              />
              Vault Entries
              <v-spacer />
              <dialog-vault-entries
                v-if="activeApp"
                v-model="activeDialog"
                :appid="activeApp"
                @import="onImport"
              >
                <template #activator="attrs">
                  <v-btn
                    v-tooltip:left="'Add more entries'"
                    v-bind="attrs.props"
                    class="mr-n3"
                    icon="mdi-plus"
                    rounded
                    size="small"
                    variant="tonal"
                  />
                </template>
              </dialog-vault-entries>
            </v-card-title>

            <v-divider />

            <div
              v-if="activeApp && entryTagDefinitions.length"
              class="d-flex align-center ga-2 px-4 py-1"
            >
              <v-icon
                icon="mdi-tag-outline"
                size="small"
              />
              <s-chip-filters
                v-model="activeEntryTag"
                chip-size="small"
                class="flex-grow-1"
                :filters="entryTagFilters"
              />
            </div>

            <v-card-text
              class="flex-grow-1 d-flex flex-column align-center justify-center pa-0"
              style="min-height: 100px;"
            >
              <table-data
                v-if="activeApp"
                :key="activeApp"
                ref="table"
                class="flex-grow-1"
                :default-sort-by="[{ key: VaultEntry.values.fields.createdAt, order: 'desc' }, { key: VaultEntry.values.fields.value, order: 'asc' }]"
                :headers="headers"
                :map-item="mapItem"
                must-sort
                :no-data-text="`No entries`"
                :query-getter="queryGetter"
              >
                <template #[`item.${VaultEntry.values.fields.createdAt}`]="{ item }">
                  <rich-date
                    v-if="item[VaultEntry.values.fields.createdAt]"
                    :date="item[VaultEntry.values.fields.createdAt]"
                  />

                  <span
                    v-else
                    class="text-disabled font-italic"
                  >
                    Unknown
                  </span>
                </template>

                <template #[`item.${VaultEntry.table}.${VaultEntry.fields.type}`]="{ item }">
                  <v-icon
                    v-tooltip:top="VaultEntry.labels[item[VaultEntry.table][VaultEntry.fields.type]] || 'Unknown'"
                    :icon="VaultEntry.icons[item[VaultEntry.table][VaultEntry.fields.type]] || 'mdi-help-circle'"
                  />
                  <v-icon
                    v-if="item.groupApps?.length"
                    v-tooltip:top="`Also activates: ${item.groupApps.map(({ title }) => title).join(', ')}`"
                    class="ml-1 text-medium-emphasis"
                    icon="mdi-key-multiple"
                    size="small"
                  />
                </template>

                <template #[`item.${VaultEntry.values.fields.value}`]="{ item }">
                  <v-btn
                    v-if="isUnlocked && !item[VaultEntry.table][VaultEntry.fields.revealedAt] && activeTab === 'received'"
                    class="font-weight-bold"
                    variant="tonal"
                    @click="() => reveal(item)"
                  >
                    <v-icon
                      icon="mdi-eye"
                      start
                    />
                    Reveal
                  </v-btn>
                  <v-text-field
                    v-else
                    density="compact"
                    hide-details
                    :model-value="isUnlocked ? item[VaultEntry.values.fields.value] : maskedValue"
                    readonly
                    style="min-width: 180px;"
                    variant="filled"
                  >
                    <template #append-inner>
                      <v-icon
                        v-if="isUnlocked"
                        v-tooltip:top="'Copy'"
                        class="cursor-pointer"
                        icon="mdi-content-copy"
                        @click="() => copy(item[VaultEntry.values.fields.value])"
                      />
                      <v-icon
                        v-if="isUnlocked && item[VaultEntry.table][VaultEntry.fields.type] === VaultEntry.enums.type.key"
                        v-tooltip:top="'Register key on Steam'"
                        class="cursor-pointer"
                        icon="mdi-web"
                        @click="() => navigateTo(`https://store.steampowered.com/account/registerkey?key=${item[VaultEntry.values.fields.value]}`, {
                          external: true,
                          open: { target: '_blank' },
                        })"
                      />
                    </template>
                  </v-text-field>
                </template>

                <template #[`item.tags`]="{ item }">
                  <app-tag-chips
                    link
                    show-add
                    :tags="item.entryTags"
                    @add="() => openTagDialog(item)"
                    @tag-click="tag => openTagDialog(item, tag)"
                  />
                </template>

                <template #[`item.${VaultEntry.table}.${Trade.table}`]="{ item }">
                  <rich-profile-link
                    v-if="item[VaultEntry.table][Trade.table]"
                    :user-id="[
                      item[VaultEntry.table][Trade.table][Trade.fields.receiverId],
                      item[VaultEntry.table][Trade.table][Trade.fields.senderId],
                    ].find(id => id !== user.id)"
                  />
                </template>

                <template #[`item.actions`]="{ item }">
                  <v-btn-group size="small">
                    <v-btn
                      v-if="item[VaultEntry.table][VaultEntry.fields.tradeId]"
                      v-tooltip:top="'View trade'"
                      icon="mdi-swap-horizontal"
                      size="small"
                      variant="plain"
                      @click.stop="() => navigateTo(`/trade/${item[VaultEntry.table][VaultEntry.fields.tradeId]}`, { open: { target: '_blank' } })"
                    />
                    <dialog-confirm
                      color="red"
                      confirm-text="Delete"
                      @confirm="deleteEntry(item)"
                    >
                      <template #activator="attrs">
                        <v-btn
                          v-tooltip:top="'Delete entry'"
                          v-bind="attrs.props"
                          color="red"
                          icon="mdi-delete"
                          size="small"
                          variant="plain"
                        />
                      </template>
                    </dialog-confirm>
                  </v-btn-group>
                </template>
              </table-data>
              <span
                v-else
                class="text-disabled font-italic text-center"
              >
                Select an app to view entries
              </span>
            </v-card-text>
          </v-card>
        </v-col>
      </v-row>
    </div>

    <dialog-vault-unlocker :suppressed="manageDialog" />
    <dialog-tag
      ref="tagDialog"
      :group-ids="tagDialogGroupIds"
      mode="vault"
      :tag="tagDialogTag"
      @submit="onTagSubmit"
    />
  </s-page-content>
</template>
