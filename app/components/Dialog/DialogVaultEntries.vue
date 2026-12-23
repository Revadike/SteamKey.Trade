<script setup>
  const emit = defineEmits(['import']);
  const props = defineProps({
    appid: {
      type: [String, Number],
      required: true
    }
  });

  const { user } = useAuthStore();
  const { VaultEntry } = useORM();

  const internalValue = defineModel({ type: Boolean, default: false });
  const item = ref({
    appid: Number(props.appid),
    appids: [Number(props.appid)],
    type: VaultEntry.enums.type.key,
    values: ['']
  });
  const { close, loading, onSubmit } = useDialog('dialog');

  const { encrypt } = useVaultSecurity();
  const encrypted = ref(false);

  const appTitles = ref({});
  const appSearch = ref(null);
  const searchExpanded = ref(false);
  const searchedApp = ref(null);

  const closeSearch = () => {
    searchExpanded.value = false;
    searchedApp.value = null;
    appSearch.value?.blur();
    appSearch.value?.reset();
  };

  const toggleSearch = () => {
    if (loading.value || encrypted.value) {
      return;
    }

    if (searchExpanded.value) {
      closeSearch();
    } else {
      searchExpanded.value = true;
      nextTick(() => appSearch.value?.focus());
    }
  };

  const addApp = ({ appid, title }) => {
    appTitles.value[appid] = title;

    if (!item.value.appids.includes(appid)) {
      item.value.appids = [...item.value.appids, appid];
    }

    closeSearch();
  };

  watch(internalValue, (open) => {
    if (!open) {
      closeSearch();
    }
  });

  const encryptAll = async () => {
    closeSearch();
    loading.value = true;

    const entries = item.value.values.filter(Boolean);
    const encryptedEntries = await Promise.all(entries.map(entry => encrypt(entry)));
    item.value.values = encryptedEntries;

    encrypted.value = true;
    loading.value = false;
  };

  const supabase = useSupabaseClient();
  const importToVault = onSubmit(async () => {
    item.value.values = item.value.values.filter(Boolean);
    await VaultEntry.addValues(supabase, user.id, [item.value]);

    // Reset
    encrypted.value = false;
    item.value.appids = [Number(props.appid)];
    item.value.type = VaultEntry.enums.type.key;
    item.value.values = [''];

    appTitles.value = {};

    emit('import');
  }, {
    error: 'Failed to add vault entries'
  });
</script>

<template>
  <s-dialog
    ref="dialog"
    v-model="internalValue"
    width="500"
  >
    <template #activator="attrs">
      <slot
        name="activator"
        v-bind="attrs"
      />
    </template>

    <template #default>
      <v-card :loading="loading">
        <v-card-title class="d-flex align-center pr-6">
          Add Vault Entries
          <div
            class="app-search"
            :class="{ expanded: searchExpanded }"
          >
            <input-app-search
              ref="appSearch"
              v-model="searchedApp"
              :class="{ expanded: searchExpanded }"
              density="compact"
              :disabled="loading || encrypted"
              hide-details
              label=""
              menu-icon=""
              placeholder="Search app..."
              rounded
              single-line
              variant="outlined"
              @keydown.esc.stop="closeSearch"
              @select="addApp"
            />
            <v-btn
              v-tooltip:left="searchExpanded ? 'Close' : 'Also activates another app'"
              :disabled="loading || encrypted"
              :icon="searchExpanded ? 'mdi-close' : 'mdi-plus-box-multiple'"
              variant="text"
              @click="toggleSearch"
            />
          </div>
        </v-card-title>
        <v-card-text>
          <v-sheet rounded>
            <vault-key-apps
              v-model="item.appids"
              :disabled="loading || encrypted"
              hide-add
              :titles="appTitles"
            />

            <div class="d-flex flex-column ga-2 mt-4">
              <input-vault-entries
                v-model="item"
                :disabled="loading || encrypted"
                :encrypted="encrypted"
                @update:encrypted="val => encrypted = val"
              />
            </div>
          </v-sheet>
        </v-card-text>
        <v-card-actions>
          <v-btn
            :disabled="loading"
            variant="text"
            @click="close"
          >
            Cancel
          </v-btn>

          <v-spacer />

          <v-btn
            v-if="!encrypted"
            :loading="loading"
            variant="tonal"
            @click="encryptAll"
          >
            Encrypt
          </v-btn>
          <v-btn
            v-else
            :loading="loading"
            variant="tonal"
            @click="importToVault"
          >
            Import
          </v-btn>
        </v-card-actions>
      </v-card>
    </template>
  </s-dialog>
</template>

<style lang="scss" scoped>
  .app-search {
    position: relative;
    display: flex;
    flex: 1 1 auto;
    align-items: center;
    justify-content: flex-end;
    height: 48px;
    margin-left: 16px;

    .v-autocomplete {
      backface-visibility: hidden;
      min-width: 40px;
      opacity: 0;
      position: absolute;
      right: 0;
      top: 4px;
      transition: width .3s, opacity 0s .3s;
      width: 0;

      ::v-deep(.v-field__overlay) {
        background-color: rgb(var(--v-theme-surface));
      }

      &.expanded {
        min-width: 200px;
        opacity: 1;
        transition: width .3s, opacity .3s 0s;
        width: 100%;

        ::v-deep(.v-field__input) {
          padding-right: 44px;
        }
      }
    }

    .v-btn {
      position: relative;
      z-index: 1;
      background: none;
      font-size: 1rem;
      height: 36px;
      width: 36px;
    }

    &.expanded .v-btn {
      margin-right: 4px;
    }
  }
</style>
