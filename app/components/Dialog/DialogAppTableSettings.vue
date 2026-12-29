<script setup>
  const { APP_LINK_TOKENS, DEFAULT_APP_COLUMNS, DEFAULT_APP_LINKS } = useAppTable();

  const { user, preferences } = storeToRefs(useAuthStore());
  const { setPreferences } = useAuthStore();
  const { User } = useORM();

  const { isOpen, loading, onSubmit, close } = useDialog('dialog');

  // Create local copies of preferences that we can modify
  const selectedProperties = ref([...DEFAULT_APP_COLUMNS]);
  const customLinks = ref(DEFAULT_APP_LINKS.map(link => ({ ...link })));

  // Load current preferences when dialog opens
  watch(isOpen, (val) => {
    if (val) {
      selectedProperties.value = [...preferences.value?.appColumns || DEFAULT_APP_COLUMNS];
      customLinks.value = [...preferences.value?.appLinks || DEFAULT_APP_LINKS].map(link => ({ ...link }));
    }
  });

  const linkFields = [
    { key: 'title', label: 'Title', cols: 5 },
    { key: 'url', label: 'URL', cols: 6, tokens: APP_LINK_TOKENS }
  ];
  const createLink = () => ({ title: '', url: '' });
  const isValidLink = link => Boolean(link.title && link.url);

  const resetToDefaults = () => {
    selectedProperties.value = [...DEFAULT_APP_COLUMNS];
    customLinks.value = DEFAULT_APP_LINKS.map(link => ({ ...link }));
  };

  const submit = onSubmit(async () => {
    const instance = new User(user.value.id);
    const newPreferences = await instance.savePreferences({
      appColumns: selectedProperties.value,
      appLinks: customLinks.value
    });
    setPreferences(newPreferences);
  }, {
    success: 'Table preferences updated',
    error: 'Failed to update preferences'
  });
</script>

<template>
  <s-dialog
    ref="dialog"
    max-width="960"
  >
    <template #activator="attrs">
      <slot
        name="activator"
        v-bind="attrs"
      />
    </template>

    <v-card :loading="loading">
      <v-card-title class="d-flex align-center ga-2">
        <v-icon
          icon="mdi-cog"
          size="24"
        />
        Table Configuration
      </v-card-title>

      <v-divider />

      <v-card-text>
        <v-row>
          <v-col
            cols="12"
            md="6"
          >
            <s-panel
              icon="mdi-view-column-outline"
              title="Visible Columns"
            >
              <input-app-columns v-model="selectedProperties" />
            </s-panel>
          </v-col>

          <v-col
            cols="12"
            md="6"
          >
            <s-panel
              icon="mdi-link-variant"
              title="Custom Links"
            >
              <input-item-list
                v-model="customLinks"
                :create-item="createLink"
                :fields="linkFields"
                :validate="isValidLink"
              />
            </s-panel>
          </v-col>
        </v-row>
      </v-card-text>

      <v-divider />

      <v-card-actions>
        <v-btn
          color="error"
          variant="text"
          @click="resetToDefaults"
        >
          Reset to Defaults
        </v-btn>
        <v-spacer />
        <v-btn
          variant="text"
          @click="close"
        >
          Cancel
        </v-btn>
        <v-btn
          color="primary"
          variant="tonal"
          @click="submit"
        >
          Save
        </v-btn>
      </v-card-actions>
    </v-card>
  </s-dialog>
</template>
