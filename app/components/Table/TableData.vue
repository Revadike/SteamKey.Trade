<script setup>
  import { parseDate } from '~/assets/js/date';
  import { decodeFromQuery } from '~/assets/js/url';

  const { createEmptyFilters, getActiveFilterCount, normalizeFilters } = useFilters();
  const snackbarStore = useSnackbarStore();
  const tablesStore = useTablesStore();
  const slots = useSlots();
  const route = useRoute();
  const router = useRouter();

  const emit = defineEmits(['click:row']);
  const props = defineProps({
    queryGetter: {
      type: Function,
      required: true
    },
    headers: {
      type: Array,
      required: true
    },
    defaultSortBy: {
      type: Array,
      default: () => []
    },
    initialSortOrder: {
      type: String,
      default: 'asc',
      validator: value => ['asc', 'desc'].includes(value)
    },
    mustSort: {
      type: Boolean,
      default: false
    },
    sortInUrl: {
      type: Boolean,
      default: false
    },
    searchField: {
      type: [String, Boolean],
      default: false
    },
    simple: {
      type: Boolean,
      default: false
    },
    mapItem: {
      type: Function,
      default: item => item
    },
    mapKey: {
      type: Function,
      default: key => key
    },
    defaultItemsPerPage: {
      type: Number,
      default: 10,
      validator: value => value > 0
    },
    noDataText: {
      type: String,
      default: 'No results'
    },
    showSelect: {
      type: Boolean,
      default: false
    },
    maxSelection: {
      type: Number,
      default: 0
    },
    filters: {
      type: Array,
      default: () => []
    },
    quickFilters: {
      type: Array,
      default: () => []
    },
    filtersInHeader: {
      type: Boolean,
      default: false
    },
    filtersInUrl: {
      type: Boolean,
      default: false
    },
    collectionFilters: {
      type: [Array, Boolean],
      default: null
    },
    tagContext: {
      type: String,
      default: null
    },
    rowLink: {
      type: [String, Object, Function],
      default: null
    },
    tableId: {
      type: String,
      default: null
    }
  });

  const selectedOnly = ref(false);
  const selected = defineModel({
    type: Array,
    default: () => []
  });

  const activeFilters = ref(createEmptyFilters());
  const activeFilterCount = computed(() => getActiveFilterCount(activeFilters.value));
  const activeHeaders = computed(() => {
    if (props.filtersInHeader) {
      return [
        ...props.headers,
        { value: 'table-data-filters-slot', sortable: false, align: 'end' }
      ];
    }

    return props.headers;
  });

  const filtersSyncedWithUrl = computed(() => {
    return props.filtersInUrl;
  });

  const hasDialogFilters = computed(() => {
    return props.filters.length > 0
      || Boolean(props.tagContext)
      || Array.isArray(props.collectionFilters);
  });

  const waitingForUrlFilters = ref(filtersSyncedWithUrl.value && route.query.filters);
  const waitingForUrlSort = ref(props.sortInUrl && route.query.sort && route.query.order);

  watch([
    () => props.queryGetter,
    // () => props.headers,
    // () => props.mapItem,
    // () => props.rowProps,
    () => selectedOnly.value,
    () => activeFilters.value
  ], () => {
    currentPage.value = 1;
    nextTick(refresh);
  }, { deep: true });

  watch(() => selected.value, (newValue) => {
    if (props.maxSelection > 0 && newValue.length > props.maxSelection) {
      selected.value = newValue.slice(0, props.maxSelection);
      snackbarStore.set('warning', `You can only select up to ${props.maxSelection} items.`);
    }

    if (!newValue.length && selectedOnly.value) {
      selectedOnly.value = false;
    }
  });

  const resolvedTableId = computed(() => {
    if (props.tableId) {
      return props.tableId;
    }

    const headerSignature = (props.headers || []).map(header => header?.value).filter(Boolean)
      .join('|');
    return `${route.path}::${headerSignature}`;
  });

  // Load sort from store if available, otherwise use default
  const storedSort = computed(() => tablesStore.getPreferences(resolvedTableId.value)?.sortBy || null);
  const sortBy = ref(storedSort.value?.length ? [...storedSort.value] : [...props.defaultSortBy]);

  const syncSortWithUrl = () => {
    if (!props.sortInUrl) {
      return;
    }
    if (!sortBy.value.length) {
      // Remove sort/order from URL if no sort is active

      const { sort, order, ...rest } = route.query;
      router.replace({ query: { ...rest } }, { shallow: true });
      return;
    }

    const { key, order } = sortBy.value[0] || {};
    if (!key || !order) {
      return;
    }

    router.replace({ query: { ...route.query, sort: key, order } }, { shallow: true });
  };

  const loadSortFromUrl = () => {
    if (!props.sortInUrl) {
      return;
    }

    const { sort, order } = route.query;
    if (sort && order) {
      sortBy.value = [{ key: sort, order }];
    }

    waitingForUrlSort.value = false;
  };

  const loadFiltersFromUrl = async () => {
    if (!filtersSyncedWithUrl.value) {
      waitingForUrlFilters.value = false;
      return;
    }

    if (!route.query.filters) {
      activeFilters.value = createEmptyFilters();
      waitingForUrlFilters.value = false;
      return;
    }

    try {
      const filters = await decodeFromQuery(route.query.filters);
      activeFilters.value = normalizeFilters(filters, {
        fieldFilters: props.filters,
        tagContext: props.tagContext
      });
    } catch (error) {
      console.error(error);
      activeFilters.value = createEmptyFilters();
    } finally {
      waitingForUrlFilters.value = false;
    }
  };

  onMounted(() => loadSortFromUrl());
  // Only react to the specific query params this table actually consumes, so
  // unrelated URL changes (e.g. selecting an app in the vault) don't trigger a
  // reload that resets the table.
  watch(() => route.query.filters, () => {
    waitingForUrlFilters.value = !!(filtersSyncedWithUrl.value && route.query.filters);
    loadFiltersFromUrl();
  }, { immediate: true });
  watch([() => route.query.sort, () => route.query.order], () => {
    loadSortFromUrl();
  }, { immediate: true });
  watch(filtersSyncedWithUrl, (enabled) => {
    if (!enabled) {
      waitingForUrlFilters.value = false;
      return;
    }

    if (!route.query.filters) {
      waitingForUrlFilters.value = false;
      return;
    }

    waitingForUrlFilters.value = true;
    loadFiltersFromUrl();
  });
  watch(sortBy, () => {
    currentPage.value = 1;
    tablesStore.setSortBy(resolvedTableId.value, sortBy.value);
    syncSortWithUrl();
  }, { deep: true });

  const storedItemsPerPage = computed(() => tablesStore.getPreferences(resolvedTableId.value)?.itemsPerPage);
  const itemsPerPage = ref(storedItemsPerPage.value ?? Number(props.defaultItemsPerPage));
  const loading = ref(false);
  const currentPage = ref(1);
  const search = useDebouncedRef('', 600);
  watch(search, () => {
    currentPage.value = 1;
  });
  const totalItems = ref(0);
  const serverItems = ref([]);
  let queryResults = [];
  let abortController = null;
  let activeRequestId = 0;

  // Watch itemsPerPage to save to store
  watch(itemsPerPage, (newValue) => {
    tablesStore.setItemsPerPage(resolvedTableId.value, newValue);
  });

  onBeforeUnmount(() => {
    if (abortController) {
      abortController.abort();
    }
  });

  const activeQuickFilter = ref(null);

  const setActiveFilters = (filters = {}) => {
    activeFilters.value = normalizeFilters(filters, {
      fieldFilters: props.filters,
      tagContext: props.tagContext
    });
    waitingForUrlFilters.value = false;
  };

  const applyFilters = (filters) => {
    activeQuickFilter.value = null;
    setActiveFilters(filters);
    loadItems({ itemsPerPage: itemsPerPage.value, page: 1, search: search.value, sortBy: sortBy.value });
  };

  const clearFilters = () => {
    activeQuickFilter.value = null;
    setActiveFilters();
    loadItems({ itemsPerPage: itemsPerPage.value, page: 1, search: search.value, sortBy: sortBy.value });
  };

  const getQuickFilter = title => props.quickFilters.find(filter => filter.title === title);

  const quickFiltersSignature = computed(() => props.quickFilters
    .map(({ title, value }) => `${title}:${JSON.stringify(value)}`)
    .join('|'));

  const applyQuickFilter = (title) => {
    const filter = title ? getQuickFilter(title) : null;
    activeQuickFilter.value = filter ? filter.title : null;
    setActiveFilters(filter?.value);
  };

  watch(quickFiltersSignature, () => {
    if (activeQuickFilter.value) {
      applyQuickFilter(activeQuickFilter.value);
    }
  });

  const itemsPerPageOptions = computed(() => {
    const options = [1, 5, 10, 25, 50, 100, 250, 500, 1000]
      .filter(item => item < totalItems.value)
      .map(item => ({ title: String(item), value: item }));

    if (totalItems.value > 0 && totalItems.value <= 1000) {
      options.push({ title: 'All', value: totalItems.value });
    }

    // Keep a persisted page size selectable even when it no longer matches the current item count.
    if (!options.some(option => option.value === itemsPerPage.value)) {
      options.push({ title: String(itemsPerPage.value), value: itemsPerPage.value });
    }

    return options.sort((a, b) => a.value - b.value);
  });

  const mapper = (result) => {
    return props.mapItem(result);
  };

  const isQueryBuilder = (value) => {
    return !!value
      && typeof value === 'object'
      && typeof value.range === 'function';
  };

  const resolveQueryBuilder = async (queryResult) => {
    let resolved = queryResult;

    // Supabase builders are thenable; awaiting them executes the query.
    if (resolved && typeof resolved.then === 'function' && !isQueryBuilder(resolved)) {
      resolved = await resolved;
    }

    let sortApplied = false;
    if (resolved?.query) {
      sortApplied = Boolean(resolved.sortApplied);
      resolved = resolved.query;
    }

    if (!isQueryBuilder(resolved)) {
      throw new Error('queryGetter must return a Supabase query builder.');
    }

    return { query: resolved, sortApplied };
  };

  const applyQueryMethod = (query, method, ...args) => {
    if (typeof query?.[method] !== 'function') {
      return query;
    }

    const nextQuery = query[method](...args);
    return nextQuery ?? query;
  };

  const remap = async () => {
    serverItems.value = await Promise.all(queryResults.map(mapper));
  };

  const applyQueryFilters = (query, { search: searchValue, filters }) => {
    let nextQuery = query;

    if (searchValue && props.searchField) {
      nextQuery = applyQueryMethod(nextQuery, 'ilike', props.searchField, `%${searchValue}%`);
    }

    if (filters?.fields?.length) {
      filters.fields.forEach((filter) => {
        const { field, operation, value } = filter;
        if (!field || !operation) {
          return;
        }

        // Format date values for database queries
        let formattedValue = value;
        if (value instanceof Date) {
          formattedValue = parseDate(value)?.toISOString();
        }

        if (operation === 'is') {
          if (value === 'null') {
            nextQuery = applyQueryMethod(nextQuery, 'is', field, null);
          } else if (value === 'not.null') {
            nextQuery = applyQueryMethod(nextQuery, 'not', field, 'is', null);
          }
        } else if (operation === 'eq') {
          nextQuery = applyQueryMethod(nextQuery, 'eq', field, formattedValue);
        } else if (operation === 'neq') {
          nextQuery = applyQueryMethod(nextQuery, 'neq', field, formattedValue);
        } else if (operation === 'gt') {
          nextQuery = applyQueryMethod(nextQuery, 'gt', field, formattedValue);
        } else if (operation === 'gte') {
          nextQuery = applyQueryMethod(nextQuery, 'gte', field, formattedValue);
        } else if (operation === 'lt') {
          nextQuery = applyQueryMethod(nextQuery, 'lt', field, formattedValue);
        } else if (operation === 'lte') {
          nextQuery = applyQueryMethod(nextQuery, 'lte', field, formattedValue);
        } else if (operation === 'like') {
          nextQuery = applyQueryMethod(nextQuery, 'like', field, formattedValue);
        } else if (operation === 'ilike') {
          nextQuery = applyQueryMethod(nextQuery, 'ilike', field, `%${formattedValue}%`);
        } else if (operation === 'cs') {
          nextQuery = applyQueryMethod(nextQuery, 'contains', field, formattedValue);
        } else if (operation === 'cd') {
          nextQuery = applyQueryMethod(nextQuery, 'containedBy', field, formattedValue);
        } else if (operation === 'ov') {
          nextQuery = applyQueryMethod(nextQuery, 'overlaps', field, formattedValue);
        } else if (operation === 'in') {
          nextQuery = applyQueryMethod(nextQuery, 'in', field, formattedValue);
        } else if (operation === 'or') {
          nextQuery = applyQueryMethod(nextQuery, 'or', value);
        }
      });
    }

    return nextQuery;
  };

  const applyQuerySort = (query, sortValues) => {
    let nextQuery = query;

    if (sortValues?.length) {
      sortValues.forEach(({ key, order }) => {
        nextQuery = applyQueryMethod(nextQuery, 'order', props.mapKey(key), {
          ascending: order === 'asc',
          nullsFirst: false
        });
      });
    }

    return nextQuery;
  };

  const buildQuery = async ({
    selectedOnly: onlySelected,
    filters,
    search: searchValue,
    sortBy: sortValues
  }) => {
    const { query, sortApplied } = await resolveQueryBuilder(
      props.queryGetter(onlySelected, filters, sortValues)
    );
    const nextQuery = applyQueryFilters(query, {
      search: searchValue,
      filters
    });

    return {
      query: sortApplied ? nextQuery : applyQuerySort(nextQuery, sortValues)
    };
  };

  const getTableState = () => ({
    search: search.value,
    filters: normalizeFilters(activeFilters.value, {
      fieldFilters: props.filters,
      tagContext: props.tagContext
    }),
    selectedOnly: selectedOnly.value && selected.value.length > 0,
    selectedCount: selected.value.length,
    sortBy: sortBy.value.map(({ key, order }) => ({ key, order })),
    totalItems: totalItems.value
  });

  const getExportState = async () => {
    if (waitingForUrlFilters.value) {
      await loadFiltersFromUrl();
    }

    if (waitingForUrlSort.value) {
      loadSortFromUrl();
    }

    return getTableState();
  };

  const fetchAllItems = async ({ signal, onProgress, filters: filterOverride } = {}) => {
    const exportState = await getExportState();
    const activeFilters = normalizeFilters(filterOverride ?? exportState.filters, {
      fieldFilters: props.filters,
      tagContext: props.tagContext
    });
    const searchValue = exportState.search;
    const sortValues = exportState.sortBy;
    const onlySelected = exportState.selectedOnly;
    const batchSize = 1000;
    const allRows = [];
    let from = 0;
    let total = null;

    while (true) {
      if (signal?.aborted) {
        throw new DOMException('The export was cancelled.', 'AbortError');
      }

      let { query } = await buildQuery({
        selectedOnly: onlySelected,
        filters: activeFilters,
        search: searchValue,
        sortBy: sortValues
      });

      if (query?.headers && typeof query.headers.append === 'function') {
        query.headers.append('Prefer', 'count=exact');
      }

      if (signal && typeof query.abortSignal === 'function') {
        query = applyQueryMethod(query, 'abortSignal', signal);
      }

      if (typeof query.range !== 'function') {
        throw new Error('Query builder does not support range pagination.');
      }

      const { data, error, count } = await query.range(from, from + batchSize - 1);

      if (signal?.aborted) {
        throw new DOMException('The export was cancelled.', 'AbortError');
      }

      if (error) {
        throw error;
      }

      const rows = Array.isArray(data) ? data : [];
      allRows.push(...rows);

      if (typeof count === 'number') {
        total = count;
      }

      const loaded = allRows.length;
      onProgress?.({ loaded, total: total ?? loaded });

      if (!rows.length) {
        break;
      }

      from += rows.length;

      if (total !== null && from >= total) {
        break;
      }

      if (total === null && rows.length < batchSize) {
        break;
      }
    }

    return Promise.all(allRows.map(mapper));
  };

  const loadItems = async ({ itemsPerPage, page, search, sortBy }) => {
    // Skip initial data loading if we're waiting for URL filters or sort
    if (waitingForUrlFilters.value || waitingForUrlSort.value) {
      return;
    }

    // Abort previous request if it's still running
    if (abortController) {
      abortController.abort();
    }

    // Create new abort controller for this request
    abortController = new AbortController();
    const signal = abortController.signal;
    const requestId = ++activeRequestId;

    loading.value = true;
    currentPage.value = page;

    try {
      const { query } = await buildQuery({
        selectedOnly: selectedOnly.value && selected.value.length,
        filters: activeFilters.value,
        search,
        sortBy
      });

      // Force returning count when the query builder exposes mutable headers.
      const isLastPage = page * itemsPerPage >= totalItems.value;
      if (query?.headers && typeof query.headers.append === 'function') {
        query.headers.append('Prefer', isLastPage ? 'count=exact' : 'count=estimated');
      }

      let executableQuery = query;
      if (typeof executableQuery.abortSignal === 'function') {
        executableQuery = applyQueryMethod(executableQuery, 'abortSignal', signal);
      }

      if (typeof executableQuery.range !== 'function') {
        throw new Error('Query builder does not support range pagination.');
      }

      // TODO: Use cursor-based pagination for better performance on large datasets
      const { data, error, count } = await executableQuery.range((page - 1) * itemsPerPage, page * itemsPerPage - 1); // for some reason it adds 1 to the end index

      // Check if request was aborted
      if (signal.aborted || requestId !== activeRequestId) {
        return;
      }

      if (error) {
        throw error;
      }

      queryResults = data;
      await remap();

      if (typeof count === 'number') {
        totalItems.value = count;
      } else {
        // Fallback when count is unavailable from PostgREST response headers.
        const loadedCount = Array.isArray(data) ? data.length : 0;
        const fallbackCount = (page - 1) * itemsPerPage + loadedCount;
        totalItems.value = page === 1
          ? fallbackCount
          : Math.max(totalItems.value, fallbackCount);
      }
    } catch (error) {
      if (error?.name !== 'AbortError') {
        console.error(error);
        snackbarStore.set('error', 'Something went wrong while fetching the data');
      }
    } finally {
      if (requestId === activeRequestId) {
        loading.value = false;
      }
    }
  };

  const refresh = () => loadItems({ itemsPerPage: itemsPerPage.value, page: currentPage.value, search: search.value, sortBy: sortBy.value });

  const handleRowClick = (event, item) => {
    if (!props.rowLink) {
      emit('click:row', item);
      return;
    }

    // Get the link URL
    let linkUrl = props.rowLink;
    if (typeof props.rowLink === 'function') {
      linkUrl = props.rowLink(item);
    }

    // Convert object to string if needed
    if (typeof linkUrl === 'object') {
      linkUrl = linkUrl.path || linkUrl.href || String(linkUrl);
    }

    // Handle different click types
    if (event.ctrlKey || event.metaKey || event.button === 1) {
      // Ctrl+click or middle-click: open in new tab
      window.open(linkUrl, '_blank');
    } else if (event.shiftKey) {
      // Shift+click: open in new window
      window.open(linkUrl, '_blank', 'noopener,noreferrer');
    } else {
      // Normal click: use navigateTo
      navigateTo(linkUrl);
    }
  };

  defineExpose({
    loading,
    remap,
    refresh,
    currentPage,
    itemsPerPage,
    sortBy,
    search,
    totalItems,
    fetchAllItems,
    getExportState,
    getTableState
  });
</script>

<template>
  <!-- TODO: Fix sticky header not working -->
  <v-data-table-server
    v-bind="$attrs"
    v-model="selected"
    v-model:items-per-page="itemsPerPage"
    v-model:page="currentPage"
    v-model:sort-by="sortBy"
    class="data-table"
    fixed-header
    :header-props="{ class: 'text-overline', style: { lineHeight: 1.5 } }"
    :headers="activeHeaders"
    :hide-default-footer="totalItems === 0 || (totalItems <= itemsPerPage && !storedItemsPerPage)"
    hover
    :initial-sort-order="initialSortOrder"
    :items="serverItems"
    :items-length="totalItems"
    :items-per-page-options="itemsPerPageOptions"
    :loading="loading || waitingForUrlFilters"
    :must-sort="mustSort"
    :search="search"
    :show-select="showSelect"
    @click:row="(event, { item }) => handleRowClick(event, toRaw(item))"
    @update:options="loadItems"
  >
    <template #no-data>
      <span class="text-disabled font-italic">
        {{ waitingForUrlFilters ? 'Loading filters from URL...' : noDataText }}
      </span>
    </template>

    <template
      v-if="!props.simple"
      #top="attrs"
    >
      <slot
        name="top"
        v-bind="attrs"
      />
      <div
        v-if="showSelect || searchField || hasDialogFilters || props.quickFilters.length"
        class="d-flex justify-end align-center ga-2 px-2 pt-2"
      >
        <v-text-field
          v-if="searchField"
          v-model="search"
          clearable
          density="compact"
          hide-details
          label="Search"
          rounded
          variant="outlined"
        />

        <v-chip
          v-if="showSelect && selected.length > 0"
          :color="selectedOnly ? 'success' : ''"
          size="large"
          @click="selectedOnly = !selectedOnly"
        >
          {{ selected.length }}{{ maxSelection ? `/${maxSelection}` : '' }} selected
        </v-chip>

        <s-quick-filters
          v-if="props.quickFilters.length"
          chip-size="large"
          class="mr-n2"
          :filters="props.quickFilters"
          :filters-in-url="filtersSyncedWithUrl"
          :model-value="activeQuickFilter"
          @update:model-value="applyQuickFilter"
        />

        <dialog-data-filter
          v-if="hasDialogFilters && !filtersInHeader"
          :active-filters="activeFilters"
          :collection-filters="props.collectionFilters"
          :field-filters="props.filters"
          :sync-with-url="filtersSyncedWithUrl"
          :tag-context="props.tagContext"
          @apply="applyFilters"
          @clear="clearFilters"
        >
          <template #activator="{ props: dialogProps }">
            <v-badge
              color="primary"
              :content="activeFilterCount.toString()"
              :model-value="activeFilterCount > 0"
              offset-x="5"
              offset-y="5"
            >
              <v-btn
                v-tooltip:top="activeFilterCount > 0 ? `${activeFilterCount} filter${activeFilterCount > 1 ? 's' : ''} applied` : 'Apply filters'"
                v-bind="dialogProps"
                density="comfortable"
                icon="mdi-filter"
                variant="text"
              />
            </v-badge>
          </template>
        </dialog-data-filter>
      </div>
    </template>

    <template
      v-if="simple"
      #headers
    >
      <!-- POOF, GONE -->
    </template>

    <template #[`header.table-data-filters-slot`]>
      <dialog-data-filter
        v-if="hasDialogFilters"
        :active-filters="activeFilters"
        :collection-filters="props.collectionFilters"
        :field-filters="props.filters"
        :sync-with-url="filtersSyncedWithUrl"
        :tag-context="props.tagContext"
        @apply="applyFilters"
        @clear="clearFilters"
      >
        <template #activator="{ props: dialogProps }">
          <v-badge
            color="primary"
            :content="activeFilterCount.toString()"
            :model-value="activeFilterCount > 0"
            offset-x="5"
            offset-y="5"
          >
            <v-btn
              v-tooltip:top="activeFilterCount > 0 ? `${activeFilterCount} filter${activeFilterCount > 1 ? 's' : ''} applied` : 'Apply filters'"
              v-bind="dialogProps"
              density="comfortable"
              icon="mdi-filter"
              variant="text"
            />
          </v-badge>
        </template>
      </dialog-data-filter>
    </template>

    <template
      v-for="slot in Object.keys(slots).filter(n => n !== 'top')"
      #[slot]="attrs"
    >
      <slot
        :name="slot"
        v-bind="attrs"
      />
    </template>
  </v-data-table-server>
</template>

<style lang="scss" scoped>
  .data-table {
    min-height: 200px;
    display: flex;
    flex-grow: 1;
    overflow-y: auto;
    overflow-x: hidden;

    ::v-deep(.v-data-table__td) {
      max-width: 300px;
    }

    ::v-deep(.v-data-table-footer__items-per-page > .v-select) {
      width: 120px;
    }
  }
</style>
