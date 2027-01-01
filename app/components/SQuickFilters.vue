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
      type: String,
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
        value: await encodeForQuery(filter.value)
      }))
    );
  });

  const localActiveFilter = computed(() => {
    if (!props.modelValue) {
      return null;
    }

    return encodedFilters.value.find(({ title }) => title === props.modelValue)?.value || null;
  });

  // Get active filter from the URL or the v-model title, matching it against our encoded filters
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
  const handleFilterUpdate = (filterValue) => {
    if (!props.filtersInUrl) {
      if (filterValue == null) {
        emit('update:modelValue', null);
        return;
      }

      const filter = encodedFilters.value.find(({ value }) => value === filterValue);
      emit('update:modelValue', filter?.title || null);
      return;
    }

    const currentQuery = { ...route.query };

    if (filterValue == null) {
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
  <s-chip-filters
    :chip-size="chipSize"
    :filters="encodedFilters"
    :model-value="activeFilter"
    @update:model-value="handleFilterUpdate"
  />
</template>
