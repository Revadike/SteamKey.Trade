<script setup>
  import debounce from 'lodash/debounce';

  const { App } = useORM();
  const supabase = useSupabaseClient();
  const { search } = useSearchApps();

  const emit = defineEmits(['select']);

  const selected = defineModel({
    default: null,
    type: [String, Number]
  });

  const suggestions = ref([]);
  const selectedOption = ref(null);
  const loading = ref(false);

  const items = computed(() => {
    if (!selectedOption.value || suggestions.value.some(item => Number(item.value) === Number(selectedOption.value.value))) {
      return suggestions.value;
    }

    return [selectedOption.value, ...suggestions.value];
  });

  const fetchSuggestions = async (query) => {
    if (!query || items.value.find(({ title }) => title === query)) {
      return;
    }

    loading.value = true;
    try {
      const results = await search(query);
      suggestions.value = results.slice(0, 100).map(result => ({
        title: result.item.names[0],
        props: {
          subtitle: result.item.appid.toString()
        },
        value: result.item.appid
      }));
    } catch (error) {
      console.error('Error fetching suggestions:', error);
    } finally {
      loading.value = false;
    }
  };

  // Debounced version of fetchSuggestions
  const debouncedFetchSuggestions = debounce(fetchSuggestions, 300);

  // Handler for search input updates
  const onSearch = (searchTerm) => {
    debouncedFetchSuggestions(searchTerm);
  };

  const onUpdate = (value) => {
    const suggestion = items.value.find(item => Number(item.value) === Number(value));
    selectedOption.value = suggestion
      ? { ...suggestion, value }
      : null;
    suggestions.value = [];

    if (suggestion) {
      emit('select', { appid: Number(suggestion.value), title: suggestion.title });
    }
  };

  watch(selected, async (value) => {
    if (value === null || value === undefined || value === '') {
      selectedOption.value = null;
      return;
    }

    const appId = Number(value);
    if (Number.isNaN(appId)) {
      return;
    }

    if (selectedOption.value && Number(selectedOption.value.value) === appId) {
      if (selectedOption.value.value !== value) {
        selectedOption.value = { ...selectedOption.value, value };
      }

      return;
    }

    const existing = suggestions.value.find(item => Number(item.value) === appId);
    if (existing) {
      selectedOption.value = { ...existing, value };
      return;
    }

    try {
      const [app] = await App.get(supabase, [appId], { fields: [App.fields.title] });
      if (Number(selected.value) !== appId) {
        return;
      }

      selectedOption.value = {
        title: app?.title || `App ${appId}`,
        props: {
          subtitle: appId.toString()
        },
        value
      };
    } catch (error) {
      console.error('Error resolving selected app:', error);
    }
  }, { immediate: true });
</script>

<template>
  <v-autocomplete
    v-model="selected"
    auto-select-first
    hide-no-data
    :items="items"
    label="Search"
    :loading="loading"
    placeholder="Type to search..."
    v-bind="$attrs"
    @click:clear="suggestions = []; selectedOption = null"
    @update:model-value="onUpdate"
    @update:search="onSearch"
  >
    <template #item="{ item: { title, value }, props: itemProps }">
      <v-list-item v-bind="itemProps">
        <template #prepend>
          <v-img
            :alt="title"
            class="mr-4"
            height="45"
            lazy-src="/applogo.svg"
            :src="`https://shared.cloudflare.steamstatic.com/store_item_assets/steam/apps/${value}/header.jpg`"
            width="90"
          />
        </template>
      </v-list-item>
    </template>
  </v-autocomplete>
</template>
