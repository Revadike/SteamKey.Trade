<script setup>
  // From the trade partner
  const props = defineProps({
    userId: {
      type: String,
      required: true
    },
    onlyApps: {
      type: Array,
      default: () => []
    }
  });

  const emit = defineEmits(['submit', 'vaultless']);

  const model = defineModel({
    type: Array,
    default: () => []
  });

  const { decrypt, encrypt, isUnlocked, maskedValue } = useVaultSecurity();
  const { user: authUser } = toRefs(useAuthStore());
  const hasVault = computed(() => !!authUser.value?.publicKey);
  const snackbarStore = useSnackbarStore();
  const supabase = useSupabaseClient();
  const { Tag, VaultEntry } = useORM();
  const { getRegionWarning } = useRegions();
  const tagsStore = useTagsStore();
  const { close, isOpen, loading } = useDialog('dialog');
  const vaultChosen = ref(hasVault.value);
  const showOffPlatformConfirm = ref(false);

  const { data: user, error: userError } = useSupabaseData('user', { id: props.userId });

  watch(() => userError.value, (error) => {
    if (error) {
      snackbarStore.set('error', 'Failed to load user');
    }
  });

  // Ensure each model item has a vaultEntries array matching its total
  watch(
    () => model.value.map(item => item.total),
    () => {
      model.value.forEach((item) => {
        if (!Array.isArray(item.vaultEntries)) {
          item.vaultEntries = [];
        }

        // Ensure length matches total
        while (item.vaultEntries.length < (item.total || 1)) {
          item.vaultEntries.push(null);
        }
        if (item.vaultEntries.length > (item.total || 1)) {
          item.vaultEntries.splice(item.total || 1);
        }
      });
    },
    { immediate: true, deep: true }
  );

  const onlyAppIds = computed(() => props.onlyApps.map(app => app.id));
  const getOnlyApp = appId => props.onlyApps.find(app => app.id === appId);
  const getOnlyAppTitle = appId => getOnlyApp(appId)?.title || `App ${appId}`;

  const sortedModel = computed(() => {
    return [...model.value].sort((a, b) => getOnlyAppTitle(a.appId).localeCompare(getOnlyAppTitle(b.appId)));
  });

  const drafts = reactive({});

  const draft = (appId, index) => {
    const key = `${appId}-${index}`;
    if (!drafts[key]) {
      drafts[key] = { value: '', type: VaultEntry.enums.type.key };
    }

    return drafts[key];
  };

  const draftValue = (appId, index) => {
    return drafts[`${appId}-${index}`]?.value?.trim() || '';
  };

  const placeholders = {
    [VaultEntry.enums.type.key]: 'XXXXX-XXXXX-XXXXX',
    [VaultEntry.enums.type.gift]: 'https://store.steampowered.com/account/ackgift/XXXXXXXXXXXXXXXX',
    [VaultEntry.enums.type.link]: 'https://humblebundle.com/gift?key=XXXXXXXXXXXXXXXX',
    [VaultEntry.enums.type.curator]: 'https://store.steampowered.com/curator/XXXXXXXX/admin/pending'
  };

  const isIncomplete = computed(() => !props.onlyApps.every((app) => {
    const entry = model.value.find(item => item.appId === app.id);
    if (!entry) {
      return false;
    }

    for (let idx = 0; idx < (entry.total || 1); idx++) {
      if (entry.vaultEntries && entry.vaultEntries[idx]) {
        continue;
      }

      if (!draftValue(entry.appId, idx + 1)) {
        return false;
      }
    }

    return true;
  }));

  const missingPartnerVault = computed(() => {
    return user.value && !user.value.publicKey;
  });

  const vaultEntries = ref([]);

  const loadVaultEntries = async () => {
    vaultEntries.value = await VaultEntry.getValues(supabase, authUser.value.id, true, onlyAppIds.value, authUser.value.id);
    vaultEntries.value = await Promise.all(vaultEntries.value.map(async entry => ({
      ...entry,
      tags: (entry.tags ?? []).map(tag => ({
        ...tag,
        slug: tag.slug ?? tagsStore.getById(tag.tagId)?.slug ?? null
      })),
      value: isUnlocked.value ? await decrypt(entry.value) : maskedValue
    })));
  };

  const entriesById = computed(() => new Map(vaultEntries.value.map(entry => [entry.id, entry])));
  const groupEntries = computed(() => {
    const groups = new Map();
    for (const entry of vaultEntries.value) {
      if (!groups.has(entry.groupId)) {
        groups.set(entry.groupId, new Map());
      }

      groups.get(entry.groupId).set(entry.appId, entry.id);
    }
    return groups;
  });

  const rowEntryId = (appId, index) => model.value.find(item => item.appId === appId)?.vaultEntries?.[index - 1] || null;
  const getRowEntry = (appId, index) => entriesById.value.get(rowEntryId(appId, index)) ?? null;

  const getRegionTokens = entry => (entry?.tags ?? [])
    .filter(tag => (tagsStore.resolveTag(tag)?.slug ?? tag.slug) === 'region_lock')
    .flatMap(tag => Tag.resolveValue(tag, 'region_lock') || [])
    .filter(Boolean);

  const regionWarnings = computed(() => {
    const warnings = new Map();

    for (const entry of vaultEntries.value) {
      const warning = getRegionWarning(getRegionTokens(entry), user.value?.region);
      if (warning) {
        warnings.set(entry.id, warning);
      }
    }

    return warnings;
  });

  const getRowRegionWarning = (appId, index) => {
    const entry = getRowEntry(appId, index);
    return entry ? regionWarnings.value.get(entry.id) ?? null : null;
  };

  const setRowEntryId = (appId, index, entryId) => {
    const item = model.value.find(row => row.appId === appId);
    if (!item) {
      return;
    }

    if (!Array.isArray(item.vaultEntries)) {
      item.vaultEntries = [];
    }

    item.vaultEntries[index - 1] = entryId;
  };

  // Selecting a key that activates other apps fills their rows with the same key and keeps them in sync
  const applyVaultEntry = (appId, index, entryId) => {
    const previous = entriesById.value.get(rowEntryId(appId, index));
    const selected = entriesById.value.get(entryId);
    setRowEntryId(appId, index, entryId || null);

    for (const item of model.value) {
      if (item.appId === appId || !onlyAppIds.value.includes(item.appId) || index > (item.total || 1)) {
        continue;
      }

      const siblingId = selected ? groupEntries.value.get(selected.groupId)?.get(item.appId) : null;
      const current = entriesById.value.get(rowEntryId(item.appId, index));
      const wasSynced = current && previous && current.groupId === previous.groupId;

      if (siblingId) {
        setRowEntryId(item.appId, index, siblingId);
      } else if (wasSynced) {
        setRowEntryId(item.appId, index, null);
      }
    }
  };

  watch([
    isOpen,
    () => model.value,
    () => isUnlocked.value
  ], async () => {
    if (!isOpen.value || !isUnlocked.value) {
      vaultEntries.value = [];
      return;
    }

    if (!props.onlyApps.length) {
      return;
    }

    await loadVaultEntries();

    await nextTick();

    for (const item of model.value) {
      item.vaultEntries = item.vaultEntries || new Array(item.total || 1).fill(null);
    }

    for (let i = 0; i < model.value.length; i++) {
      for (let j = 0; j < (model.value[i].total || 1); j++) {
        // remove vault entries that are no longer available
        if (model.value[i].vaultEntries[j] && !vaultEntries.value.some(entry => entry.id === model.value[i].vaultEntries[j])) {
          applyVaultEntry(model.value[i].appId, j + 1, null);
        }

        // automatically set the first available vault entry if not already set,
        // pulling the other apps of a grouped key along
        if (!model.value[i].vaultEntries[j] && vaultEntries.value.length > 0) {
          const appVaultEntries = vaultEntries.value.filter(entry => entry.appId === model.value[i].appId);
          applyVaultEntry(model.value[i].appId, j + 1, appVaultEntries[j]?.id || null);
        }
      }
    }
  }, { immediate: true });

  const rowStates = reactive({});

  const rowState = (appId, index) => {
    const key = `${appId}-${index}`;
    if (!rowStates[key]) {
      rowStates[key] = { phase: 'idle', encryptedValue: '' };
    }

    return rowStates[key];
  };

  const isRowBusy = (appId, index) => {
    return ['encrypting', 'saving'].includes(rowState(appId, index).phase);
  };

  const isRowDone = (appId, index) => {
    return rowState(appId, index).phase === 'success';
  };

  const resetRowStates = () => {
    for (const key of Object.keys(rowStates)) {
      rowStates[key].phase = 'idle';
      rowStates[key].encryptedValue = '';
    }
  };

  watch(isOpen, (open) => {
    if (open) {
      vaultChosen.value = hasVault.value;
      return;
    }

    resetRowStates();
    showOffPlatformConfirm.value = false;
  }, { immediate: true });

  watch(hasVault, (value) => {
    if (!isOpen.value) {
      vaultChosen.value = value;
    }
  });

  const chooseVault = () => {
    vaultChosen.value = true;
  };

  const chooseOffPlatform = () => {
    showOffPlatformConfirm.value = true;
  };

  const confirmOffPlatform = () => {
    showOffPlatformConfirm.value = false;
    close();
    emit('vaultless');
  };

  const submit = async () => {
    if (!isUnlocked.value) {
      snackbarStore.set('error', 'Unlock your vault to continue');
      return;
    }

    if (isIncomplete.value) {
      snackbarStore.set('error', 'Please select a vault entry for each app');
      return;
    }

    if (!user.value.publicKey || !props.userId) {
      snackbarStore.set('error', 'Something went wrong. Please try again later.');
      return;
    }

    loading.value = true;
    try {
      // Collect new vault entries typed in by the user (still cleartext)
      const pendingDrafts = model.value.flatMap((item) => {
        const entries = [];
        for (let idx = 1; idx <= (item.total || 1); idx++) {
          const value = draftValue(item.appId, idx);
          if (value) {
            entries.push({ appId: item.appId, index: idx, value, type: draft(item.appId, idx).type });
          }
        }

        return entries;
      });

      // Drafts using the same key for several apps are one key covering those apps
      const draftGroups = [];
      for (const draftEntry of pendingDrafts) {
        const group = draftGroups.find(({ type, value, entries }) =>
          type === draftEntry.type
          && value === draftEntry.value
          && !entries.some(({ appId }) => appId === draftEntry.appId)
        );

        if (group) {
          group.entries.push(draftEntry);
        } else {
          draftGroups.push({ type: draftEntry.type, value: draftEntry.value, entries: [draftEntry] });
        }
      }

      // Show a spinner on every row
      for (const item of model.value) {
        for (let idx = 1; idx <= (item.total || 1); idx++) {
          rowState(item.appId, idx).phase = 'encrypting';
        }
      }

      // Encrypt new entries for ourselves and surface the ciphertext
      for (const group of draftGroups) {
        group.encryptedValue = await encrypt(group.value, authUser.value.publicKey);
        for (const { appId, index } of group.entries) {
          rowState(appId, index).encryptedValue = group.encryptedValue;
        }
      }

      // Encrypt existing entries for the trade partner
      const partnerEncrypted = [];
      const partnerEntryIds = new Set();
      for (const item of model.value) {
        for (const vaultEntryId of (item.vaultEntries || [])) {
          if (!vaultEntryId || partnerEntryIds.has(vaultEntryId)) {
            continue;
          }

          const entry = vaultEntries.value.find(entry => entry.id === vaultEntryId);
          if (entry) {
            partnerEntryIds.add(vaultEntryId);
            partnerEncrypted.push({ vaultEntryId, value: await encrypt(entry.value, user.value.publicKey) });
          }
        }
      }

      // Move to the saving phase so new entries reveal their encrypted value
      for (const item of model.value) {
        for (let idx = 1; idx <= (item.total || 1); idx++) {
          const state = rowState(item.appId, idx);
          if (state.phase === 'encrypting') {
            state.phase = 'saving';
          }
        }
      }

      // Give the user a moment to see the encrypted value before saving
      if (pendingDrafts.length) {
        await new Promise(resolve => setTimeout(resolve, 1600));
      }

      // Save new entries to our vault and link them back to the trade apps
      for (const group of draftGroups) {
        const created = await VaultEntry.addValues(supabase, authUser.value.id, [{
          appid: group.entries[0].appId,
          appids: group.entries.map(({ appId }) => appId),
          type: group.type,
          values: [group.encryptedValue]
        }]);

        for (const { appId, index } of group.entries) {
          const entry = created.find(createdEntry => createdEntry.appId === appId);
          if (entry) {
            setRowEntryId(appId, index, entry.id);
          }
        }
      }

      for (const { appId, index } of pendingDrafts) {
        draft(appId, index).value = '';
      }

      if (pendingDrafts.length) {
        await loadVaultEntries();
      }

      // Save partner-encrypted values for existing entries
      await Promise.all(partnerEncrypted.map(({ vaultEntryId, value }) =>
        new VaultEntry(vaultEntryId).addValue(user.value.id, value)
      ));

      // Save partner-encrypted values for newly created entries
      await Promise.all(pendingDrafts.map(async ({ appId, index, value }) => {
        const vaultEntryId = rowEntryId(appId, index);
        if (!vaultEntryId) {
          return;
        }

        const encryptedValue = await encrypt(value, user.value.publicKey);
        await new VaultEntry(vaultEntryId).addValue(user.value.id, encryptedValue);
      }));

      // Show the success state briefly before closing
      for (const item of model.value) {
        for (let idx = 1; idx <= (item.total || 1); idx++) {
          rowState(item.appId, idx).phase = 'success';
        }
      }

      await new Promise(resolve => setTimeout(resolve, 1000));

      close();
      emit('submit');
    } catch (error) {
      console.error(error);
      resetRowStates();
      snackbarStore.set('error', error.message || 'Failed to submit vault entries');
    } finally {
      loading.value = false;
    }
  };
</script>

<template>
  <s-dialog
    ref="dialog"
    transition="dialog-center-transition"
    width="500"
  >
    <template #activator="attrs">
      <slot
        name="activator"
        v-bind="attrs"
      />
    </template>
    <v-card>
      <v-card-title class="text-primary">
        {{ vaultChosen ? 'Select your vault entries' : 'How do you want to exchange?' }}
      </v-card-title>
      <v-card-text
        v-if="!vaultChosen"
        class="text-center px-10 py-6"
      >
        <v-icon
          class="mb-2"
          color="primary"
          icon="mdi-lock"
          size="64"
        />

        <h2 class="mb-2">
          Exchange securely
        </h2>

        <p class="mb-6 text-medium-emphasis">
          Use the vault to securely exchange keys on-platform. Both parties are protected and the exchange is tracked.
        </p>

        <v-btn
          block
          color="primary"
          prepend-icon="mdi-lock"
          variant="tonal"
          @click="chooseVault"
        >
          Use vault
        </v-btn>

        <div class="mt-6">
          <small
            class="text-decoration-underline cursor-pointer text-disabled"
            @click="chooseOffPlatform"
          >
            I prefer to exchange off-platform
          </small>
        </div>
      </v-card-text>
      <v-card-text
        v-else-if="authUser.publicKey"
        class="pa-0"
      >
        <dialog-vault-unlocker />
        <v-container v-if="isUnlocked">
          <div class="d-flex align-start ga-2 mb-3 text-caption text-medium-emphasis">
            <v-icon
              icon="mdi-information-outline"
              size="small"
            />
            <span>Select a vault entry or enter a new key for each app. Change the type via the icon. If a single key activates multiple apps, enter it for each app.</span>
          </div>

          <template
            v-for="item in sortedModel"
            :key="item.appId"
          >
            <template v-if="onlyAppIds.includes(item.appId)">
              <v-row
                v-for="idx in item.total || 1"
                :key="`${item.appId}-${idx}`"
                class="vault-dialog-row"
                dense
              >
                <v-col
                  class="d-flex align-center"
                  cols="12"
                  sm="3"
                >
                  <div :class="['app-logo w-100', { overlayed: isRowBusy(item.appId, idx) || isRowDone(item.appId, idx) }]">
                    <nuxt-link
                      class="w-100 h-100"
                      rel="noopener"
                      target="_blank"
                      :to="`/app/${item.appId}`"
                    >
                      <v-img
                        v-ripple
                        :alt="getOnlyAppTitle(item.appId)"
                        class="app-logo__image"
                        cover
                        height="40"
                        lazy-src="/applogo.svg"
                        :src="`https://shared.cloudflare.steamstatic.com/store_item_assets/steam/apps/${item.appId}/header.jpg`"
                      />
                    </nuxt-link>
                    <div
                      v-if="isRowBusy(item.appId, idx) || isRowDone(item.appId, idx)"
                      class="app-logo__indicator"
                    >
                      <v-progress-circular
                        v-if="isRowBusy(item.appId, idx)"
                        color="white"
                        indeterminate
                        size="32"
                        width="2"
                      />
                      <v-icon
                        v-else
                        color="white"
                        icon="mdi-check"
                        size="40"
                      />
                    </div>
                  </div>
                </v-col>
                <v-col
                  cols="12"
                  sm="9"
                >
                  <v-scroll-x-transition mode="out-in">
                    <div
                      v-if="isRowDone(item.appId, idx)"
                      key="success"
                      class="d-flex align-center ga-1 w-100 h-100"
                    >
                      <span class="font-weight-medium text-success">{{ getOnlyAppTitle(item.appId) }} ready!</span>
                    </div>
                  </v-scroll-x-transition>
                  <v-text-field
                    v-if="!isRowDone(item.appId, idx) && rowState(item.appId, idx).phase === 'saving' && !vaultEntries.some(entry => entry.appId === item.appId)"
                    key="saving"
                    density="compact"
                    disabled
                    hide-details
                    :label="`${getOnlyAppTitle(item.appId)}${item.total > 1 ? ' #' + idx : ''}`"
                    :model-value="rowState(item.appId, idx).encryptedValue"
                    prepend-inner-icon="mdi-lock"
                    readonly
                    variant="outlined"
                  />
                  <div
                    v-else-if="!isRowDone(item.appId, idx) && vaultEntries.some(entry => entry.appId === item.appId)"
                    key="select"
                    class="d-flex flex-column ga-1 w-100"
                  >
                    <div class="d-flex align-center ga-1">
                      <v-select
                        clearable
                        density="compact"
                        :disabled="missingPartnerVault || isRowBusy(item.appId, idx)"
                        hide-details
                        item-title="value"
                        item-value="id"
                        :items="vaultEntries.filter(entry => entry.appId === item.appId)"
                        :label="`${getOnlyAppTitle(item.appId)}${item.total > 1 ? ' #' + idx : ''}`"
                        :model-value="item.vaultEntries[idx-1]"
                        variant="outlined"
                        @update:model-value="entryId => applyVaultEntry(item.appId, idx, entryId)"
                      >
                        <template #item="{ item: entry, props: itemProps }">
                          <v-list-item
                            v-bind="itemProps"
                            :title="entry.raw.value"
                          >
                            <template #append>
                              <v-icon
                                v-if="regionWarnings.get(entry.raw.id)"
                                v-tooltip:top="regionWarnings.get(entry.raw.id).message"
                                :color="regionWarnings.get(entry.raw.id).color"
                                :icon="regionWarnings.get(entry.raw.id).icon"
                                size="small"
                              />
                            </template>
                            <div
                              v-if="entry.raw.tags?.length"
                              class="vault-selector-tags"
                            >
                              <app-tag-chips
                                :max="3"
                                :tags="entry.raw.tags"
                              />
                            </div>
                          </v-list-item>
                        </template>
                      </v-select>
                      <v-btn
                        v-tooltip:left="'Add vault entry'"
                        color="primary"
                        :disabled="isRowBusy(item.appId, idx)"
                        icon="mdi-plus"
                        rel="noopener"
                        rounded
                        size="small"
                        target="_blank"
                        :to="`/vault?tab=unsent&appid=${item.appId}&action=add`"
                        variant="tonal"
                      />
                    </div>
                    <div
                      v-if="getRowEntry(item.appId, idx)"
                      class="d-flex flex-wrap align-center ga-1"
                    >
                      <app-tag-chips
                        v-if="getRowEntry(item.appId, idx).tags?.length"
                        :max="4"
                        :tags="getRowEntry(item.appId, idx).tags"
                      />
                      <template v-if="getRowRegionWarning(item.appId, idx)">
                        <v-icon
                          v-tooltip:top="getRowRegionWarning(item.appId, idx).message"
                          :color="getRowRegionWarning(item.appId, idx).color"
                          :icon="getRowRegionWarning(item.appId, idx).icon"
                          size="small"
                        />
                        <span
                          class="text-caption"
                          :class="`text-${getRowRegionWarning(item.appId, idx).color}`"
                        >
                          {{ getRowRegionWarning(item.appId, idx).message }}
                        </span>
                      </template>
                    </div>
                  </div>
                  <div
                    v-else-if="!isRowDone(item.appId, idx)"
                    key="text"
                    class="d-flex align-center ga-1"
                  >
                    <v-text-field
                      v-model="draft(item.appId, idx).value"
                      autofocus
                      density="compact"
                      hide-details
                      :label="`${getOnlyAppTitle(item.appId)}${item.total > 1 ? ' #' + idx : ''}`"
                      :placeholder="placeholders[draft(item.appId, idx).type]"
                      variant="outlined"
                    >
                      <template #prepend-inner>
                        <v-menu location="bottom start">
                          <template #activator="{ props: menuProps }">
                            <v-icon
                              v-bind="menuProps"
                              :icon="VaultEntry.icons[draft(item.appId, idx).type]"
                            />
                          </template>
                          <v-list>
                            <v-list-item
                              v-for="type in Object.values(VaultEntry.enums.type)"
                              :key="type"
                              :prepend-icon="VaultEntry.icons[type]"
                              :title="VaultEntry.labels[type]"
                              @click="draft(item.appId, idx).type = type"
                            />
                          </v-list>
                        </v-menu>
                      </template>
                    </v-text-field>
                  </div>
                </v-col>
              </v-row>
            </template>
          </template>
          <div class="mt-4 text-center">
            <small
              v-if="isIncomplete || missingPartnerVault"
              class="text-warning"
            >
              <v-icon
                icon="mdi-alert-circle-outline"
                start
              />
              {{
                missingPartnerVault
                  ? 'Your partner vault hasn\'t been set up yet. Please ask them to set it up, or choose the off-platform option.'
                  : 'Incomplete! Please select a vault entry for each app.'
              }}
            </small>
          </div>
        </v-container>
      </v-card-text>
      <v-card-text
        v-else
        class="text-center px-10"
      >
        <v-icon
          class="mb-2"
          icon="mdi-shield-alert-outline"
          size="64"
        />

        <h2 class="mb-2">
          Vault not set up
        </h2>

        <p class="mb-6">
          Create your vault to select entries for trades and keep your exchanges secure.
        </p>

        <v-btn
          color="info"
          prepend-icon="mdi-lock-plus-outline"
          to="/vault"
          variant="tonal"
        >
          Set up my vault
        </v-btn>

        <div class="mt-4">
          <small class="text-disabled">
            You can also choose to exchange off-platform if both parties agree.
          </small>
        </div>
      </v-card-text>
      <v-divider />
      <v-card-actions>
        <v-btn
          variant="text"
          @click="vaultChosen && !hasVault ? (vaultChosen = false) : close()"
        >
          {{ vaultChosen && !hasVault ? 'Back' : 'Cancel' }}
        </v-btn>
        <v-spacer />
        <template v-if="vaultChosen">
          <small
            class="text-decoration-underline cursor-pointer text-disabled mr-4"
            @click="chooseOffPlatform"
          >
            I prefer to exchange off-platform
          </small>
          <v-spacer />
          <v-btn
            color="primary"
            :disabled="!isUnlocked || isIncomplete || loading || missingPartnerVault"
            :loading="loading"
            variant="tonal"
            @click="submit"
          >
            Submit
          </v-btn>
        </template>
      </v-card-actions>

      <dialog-confirm
        v-model="showOffPlatformConfirm"
        color="warning"
        confirm-text="Confirm"
        title="Exchange off-platform"
        @confirm="confirmOffPlatform"
      >
        <template #body>
          <v-alert
            icon="mdi-alert"
            type="warning"
            variant="outlined"
          >
            <p>Are you sure you wish to trade outside of SteamKey.Trade?</p>
            <br>
            <p>Beware that trading off-platform carries a higher risk, as tracking the exchange will not be possible. This can make resolving potential disputes significantly more difficult.</p>
            <br>
            <p>To successfully mark this trade as completed, <b>both parties must acknowledge and agree to do the exchange outside the platform.</b> Communicate this with your trade partner.</p>
          </v-alert>
        </template>
      </dialog-confirm>
    </v-card>
  </s-dialog>
</template>

<style lang="scss" scoped>
  .vault-selector-tags {
    margin-top: 4px;
  }

  .app-logo {
    position: relative;

    .app-logo__indicator {
      position: absolute;
      inset: 0;
      display: flex;
      align-items: center;
      justify-content: center;
    }

    &.overlayed {
      .app-logo__image:after {
        content: '';
        position: absolute;
        inset: 0;
        background: rgba(0, 0, 0, 0.5);
      }
    }
  }
</style>
