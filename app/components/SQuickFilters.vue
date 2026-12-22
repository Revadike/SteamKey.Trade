<script setup>
  import { encodeForQuery } from '~/assets/js/url';

  const props = defineProps({
    filters: {
      type: Array,
      required: true
    },
    chipSize: {
      type: String,
      default: 'default'
    },
    filtersInUrl: {
      type: Boolean,
      default: false
    },
    modelValue: {
      type: Object,
      default: null
    }
  });

  const emit = defineEmits(['update:modelValue']);
  const route = useRoute();
  const router = useRouter();

  const encodedFilters = ref([]);

  // Encode all filters when the component is mounted or when filters change
  watchEffect(async () => {
    encodedFilters.value = await Promise.all(
      props.filters.map(async filter => ({
        title: filter.title,
        value: await encodeForQuery(filter.value),
        raw: filter.value
      }))
    );
  });

  const localActiveFilter = computed(() => {
    if (!props.modelValue) {
      return null;
    }

    const serialized = JSON.stringify(props.modelValue);
    return encodedFilters.value.find(({ raw }) => JSON.stringify(raw) === serialized)?.value || null;
  });

  // Get active filter from the URL or v-model, matching it against our encoded filters
  const activeFilter = computed(() => {
    if (!props.filtersInUrl) {
      return localActiveFilter.value;
    }

    if (!route.query.filters) {
      return null;
    }

    return encodedFilters.value.find(filter =>
      decodeURIComponent(filter.value) === route.query.filters
    )?.value || null;
  });

  // Handle navigation when a filter is clicked
  const handleFilterClick = (filterValue) => {
    const isActive = activeFilter.value === filterValue;

    if (!props.filtersInUrl) {
      const filter = encodedFilters.value.find(({ value }) => value === filterValue);
      emit('update:modelValue', isActive ? null : filter?.raw || null);
      return;
    }

    const currentQuery = { ...route.query };

    if (isActive) {
      // If clicking the active filter, remove the filter
      delete currentQuery.filters;
    } else {
      // Apply the new filter
      currentQuery.filters = decodeURIComponent(filterValue);
    }

    router.push({ query: currentQuery });
  };
</script>

<template>
  <v-chip-group
    :model-value="activeFilter"
    show-arrows
  >
    <v-chip
      v-for="filter in encodedFilters"
      :key="filter.title"
      filter
      prepend-icon="mdi-filter"
      :size="chipSize"
      :text="filter.title"
      :value="filter.value"
      variant="tonal"
      @click="handleFilterClick(filter.value)"
    />
  </v-chip-group>
</template>

<style lang="scss" scoped>
  :deep(.v-slide-group__content) {
    display: flex;
    justify-content: center;
    align-items: center;
  }

  :deep(.v-slide-group__prev--disabled),
  :deep(.v-slide-group__next--disabled) {
    display: none;
  }
</style>
