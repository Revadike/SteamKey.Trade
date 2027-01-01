<script setup>
  import { encodeForQuery, decodeFromQuery } from '~/assets/js/url';

  const { createEmptyFilters, getActiveFilterCount, normalizeFilters } = useFilters();

  const props = defineProps({
    title: {
      type: String,
      default: 'Filters'
    },
    fieldFilters: {
      type: Array,
      default: () => []
    },
    activeFilters: {
      type: Object,
      default: () => useFilters().createEmptyFilters()
    },
    collectionFilters: {
      type: [Array, Boolean],
      default: null
    },
    tagContext: {
      type: String,
      default: null
    },
    syncWithUrl: {
      type: Boolean,
      default: false
    }
  });

  const emit = defineEmits(['apply', 'clear']);
  const router = useRouter();
  const route = useRoute();

  const internalValue = defineModel({ type: Boolean, default: false });
  const { close } = useDialog('dialog');

  const showCollectionFilters = computed(() => Array.isArray(props.collectionFilters));

  const normalizePayload = payload => normalizeFilters(payload, {
    fieldFilters: props.fieldFilters,
    includeCollections: showCollectionFilters.value,
    tagContext: props.tagContext
  });

  const localFilters = ref(normalizePayload(props.activeFilters));
  const totalActiveFilters = computed(() => getActiveFilterCount(localFilters.value));

  const syncFiltersWithUrl = async (filters) => {
    if (!props.syncWithUrl) {
      return;
    }

    try {
      const encodedData = await encodeForQuery(filters);
      const query = { ...route.query, filters: encodedData };
      router.replace({ query }, { shallow: true });
    } catch (err) {
      console.error('Failed to encode filters for URL:', err);
    }
  };

  const loadFiltersFromUrl = async () => {
    if (!props.syncWithUrl || !route.query.filters) {
      return;
    }

    try {
      const decoded = await decodeFromQuery(route.query.filters);
      const filters = normalizePayload(decoded);
      localFilters.value = filters;
      emit('apply', filters);
    } catch (err) {
      console.error('Failed to decode filters from URL:', err);
    }
  };

  onMounted(() => loadFiltersFromUrl());

  const clearFiltersFromUrl = () => {
    if (!props.syncWithUrl) {
      return;
    }

    const query = { ...route.query };
    delete query.filters;
    router.replace({ query }, { shallow: true });
  };

  watch(() => props.activeFilters, (newVal) => {
    const incoming = normalizePayload(newVal);
    if (!internalValue.value || !getActiveFilterCount(localFilters.value) || getActiveFilterCount(incoming)) {
      localFilters.value = incoming;
    }
  }, { deep: true, immediate: true });

  watch(showCollectionFilters, (enabled) => {
    if (!enabled) {
      localFilters.value = {
        ...localFilters.value,
        collections: createEmptyFilters().collections
      };
    }
  });

  watch(() => props.tagContext, () => {
    localFilters.value = normalizePayload(localFilters.value);
  });

  const applyFilters = () => {
    const filters = normalizePayload(localFilters.value);

    emit('apply', filters);
    close();

    syncFiltersWithUrl(filters);
  };

  const clearFilters = () => {
    localFilters.value = createEmptyFilters();
    close();
    emit('clear');
    clearFiltersFromUrl();
  };
</script>

<template>
  <s-dialog
    ref="dialog"
    v-model="internalValue"
    max-width="760"
  >
    <template #activator="attrs">
      <slot
        name="activator"
        v-bind="attrs"
      />
    </template>
    <v-card>
      <v-card-title class="d-flex align-center ga-2">
        <v-icon
          icon="mdi-filter"
          size="24"
        />
        {{ title }}
      </v-card-title>
      <v-divider />
      <v-card-text>
        <table-filter-editor
          v-model="localFilters"
          :collection-filters="collectionFilters"
          :field-filters="fieldFilters"
          :tag-context="tagContext"
        />
      </v-card-text>
      <v-divider />
      <v-card-actions>
        <v-btn
          color="error"
          variant="text"
          @click="clearFilters"
        >
          Clear Filters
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
          :disabled="totalActiveFilters === 0"
          variant="tonal"
          @click="applyFilters"
        >
          Apply {{ totalActiveFilters }} filter{{ totalActiveFilters > 1 ? 's' : '' }}
        </v-btn>
      </v-card-actions>
    </v-card>
  </s-dialog>
</template>
