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

  watch(searchExpanded, (expanded) => {
    if (!expanded) {
      searchedApp.value = null;
      appSearch.value?.reset();
    }
  });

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
        <v-card-title class="d-flex align-center pb-2 pr-6">
          Add Vault Entries
          <s-expandable-search
            v-model:expanded="searchExpanded"
            class="app-search flex-grow-1 ml-4"
            :disabled="loading || encrypted"
            icon="mdi-plus-box-multiple"
            tooltip="Also activates another app"
          >
            <input-app-search
              ref="appSearch"
              v-model="searchedApp"
              density="compact"
              :disabled="loading || encrypted"
              hide-details
              label=""
              menu-icon=""
              placeholder="Search app..."
              rounded
              single-line
              variant="outlined"
              @select="addApp"
            />
          </s-expandable-search>
        </v-card-title>
        <v-card-text class="pt-2">
          <v-sheet rounded>
            <vault-key-apps
              v-model="item.appids"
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
