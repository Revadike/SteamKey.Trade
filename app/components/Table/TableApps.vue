<script setup>
  import TableData from './TableData.vue';
  import { VDataTable } from 'vuetify/components';
  import { formatNumber, slugify } from '~/assets/js/format';

  defineOptions({ inheritAttrs: false });

  const {
    DEFAULT_APP_COLUMNS,
    DEFAULT_APP_LINKS,
    getAppFieldProperty,
    getVisibleAppLinks,
    resolveAppLink
  } = useAppTable();
  const { createEmptyFilters } = useFilters();
  const { App, Collection, VaultEntry } = useORM();
  const supabase = useSupabaseClient();
  const { preferences, isLoggedIn, user } = storeToRefs(useAuthStore());
  const { inLibrary, inWishlist, inBlacklist, inTradelist } = useCollectionsStore();
  const { data: ownMasterCollections } = useSupabaseData('master-collections', { userId: () => user.value?.id });

  const table = ref(null);
  const props = defineProps({
    items: {
      type: Array,
      default: null
    },
    onlyApps: {
      type: Array,
      default: null
    },
    onlyCollections: {
      type: Array,
      default: null
    },
    excludeCollections: {
      type: Array,
      default: null
    },
    onlyVaultUnsent: {
      type: Boolean,
      default: false
    },
    onlyVaultSent: {
      type: Boolean,
      default: false
    },
    onlyVaultReceived: {
      type: Boolean,
      default: false
    },
    includeApps: {
      type: Array,
      default: null
    },
    excludeApps: {
      type: Array,
      default: null
    },
    onlyParents: {
      type: Array,
      default: null
    },
    noMandatory: {
      type: Boolean,
      default: false
    },
    noDataText: {
      type: String,
      default: 'No apps found'
    },
    simple: {
      type: Boolean,
      default: false
    },
    quickFilters: {
      type: Array,
      default: () => []
    },
    filtersInUrl: {
      type: Boolean,
      default: false
    },
    defaultSortBy: {
      type: Array,
      default: () => []
    },
    // Requires v-model to be set on this component to work properly!
    showSelect: {
      type: Boolean,
      default: false
    },
    maxSelection: {
      type: Number,
      default: null
    },
    tagEditing: {
      type: Object,
      default: null
    }
  });

  const refresh = () => {
    return table.value?.refresh?.();
  };

  const onTagsChanged = () => {
    if (Array.isArray(props.items)) {
      emit('refresh', tagDialogApps.value);
      return;
    }

    refresh();
  };

  watch([
    () => props.excludeApps,
    () => props.includeApps,
    () => props.onlyApps,
    () => props.onlyCollections,
    () => props.onlyParents,
    () => props.onlyVaultUnsent,
    () => props.onlyVaultSent,
    () => props.onlyVaultReceived
  ], () => refresh(), { deep: true });

  const selected = defineModel({
    type: Array,
    default: () => []
  });

  const mandatory = defineModel('mandatory', {
    type: Array,
    default: () => []
  });

  // Helper functions for app links
  const getFaviconUrl = (url) => {
    try {
      return `https://www.google.com/s2/favicons?sz=64&domain=${new URL(url, window.location.origin).hostname}`;
    } catch {
      return '';
    }
  };

  const getAppLinkOptions = item => getVisibleAppLinks(item, preferences.value?.appLinks || DEFAULT_APP_LINKS).map((link) => {
    const href = resolveAppLink(item, link.url);
    return { ...link, href, favicon: getFaviconUrl(href) };
  });

  const { public: { siteName } } = useRuntimeConfig();

  const getCollectionLink = (prop, value) => {
    switch (prop) {
      case App.fields.type:
        return `/collection/type-${value}`;
      case App.fields.developers:
        return `/collection/developer-${slugify(value)}`;
      case App.fields.publishers:
        return `/collection/publisher-${slugify(value)}`;
      case App.fields.tags:
        return `/collection/tag-${slugify(value)}`;
      case App.fields.languages:
        return `/collection/language-${slugify(value)}`;
      case App.fields.platforms:
        return `/collection/platform-${slugify(value)}`;
      default:
        return undefined;
    }
  };

  const tagsStore = useTagsStore();
  const getTags = (item) => {
    const { fields } = Collection.tags;
    // Snapshots freeze the tags of a traded app; live rows embed the tags of
    // this collection membership.
    const tags = Array.isArray(item.snapshot?.tags)
      ? item.snapshot.tags
      : (item.collection?.[0]?.tags ?? []);
    const mapped = tags.map(tag => Collection.fromDB(tag, fields));

    if (!props.tagEditing) {
      return mapped;
    }

    const staged = new Map((props.tagEditing.stagedTags ?? [])
      .filter(tag => tag.appId === item.id)
      .map(tag => [tag.tagId, tag]));
    const merged = mapped
      .filter(tag => !staged.get(tag.tagId)?.remove)
      .map((tag) => {
        const stagedTag = staged.get(tag.tagId);
        if (!stagedTag || stagedTag.overwrite === false) {
          return tag;
        }

        return { ...tag, ...stagedTag, staged: true };
      });

    for (const [tagId, tag] of staged) {
      if (tag.remove || merged.some(existing => existing.tagId === tagId)) {
        continue;
      }

      merged.push({ ...tag, staged: true });
    }

    return merged;
  };

  const getTagStyle = tagId => tagsStore.getStyle(tagId);
  const tagLabel = tagsStore.getLabel;

  const isOwner = item => Boolean(props.tagEditing) || item.collection?.[0]?.[Collection.fields.userId] === user.value?.id;

  const tagDialog = useTemplateRef('tagDialog');
  const tagDialogApps = ref([]);
  const tagDialogTag = ref(null);
  const tagDialogCollectionType = ref(null);

  const onTagDialogSubmit = (payload) => {
    if (props.tagEditing?.defer) {
      emit('tag-submit', payload);
      return;
    }

    onTagsChanged();
  };

  /**
   * Open the tag dialog for a single app, optionally editing an existing tag.
   *
   * @param {Object} item - The app row
   * @param {Object} [tag] - The existing tag to edit
   */
  const openTagDialog = (item, tag = null) => {
    tagDialogApps.value = [item];
    tagDialogTag.value = tag;
    tagDialogCollectionType.value = item.collection?.[0]?.[Collection.fields.type] ?? props.tagEditing?.collectionType ?? null;

    nextTick(() => tagDialog.value?.open());
  };

  const isSelected = id => !!selected.value.find(v => v.id.toString() === id.toString());
  const isMandatory = id => !!mandatory.value.find(v => v.id.toString() === id.toString());

  // workaround for mandatory items not always being removed from selected (e.g. through using selectAll)
  watch(() => selected.value, () => {
    mandatory.value = mandatory.value.filter(item => isSelected(item.id));
  });

  const select = (item) => {
    if (!props.showSelect) {
      return;
    }

    const { id } = item;

    // toggle between selected and unselected (mandatory stays locked)
    if (props.noMandatory) {
      // if the item is selected and not mandatory, remove it from selected
      if (isSelected(id) && !isMandatory(id)) {
        const index = selected.value.findIndex(v => v.id.toString() === id.toString());
        selected.value.splice(index, 1);
        // if the item is not selected, add it to selected (only if not max selection)
      } else if (!isSelected(id)) {
        if (props.maxSelection && selected.value.length >= props.maxSelection) {
          return;
        }

        selected.value.push(item);
      }
      // cycle through selected, mandatory and unselected
    } else {
      // if the item is selected and not mandatory, remove it from selected
      if (!isSelected(id)) {
        if (isMandatory(id)) {
          const index = mandatory.value.findIndex(v => v.id.toString() === id.toString());
          mandatory.value.splice(index, 1);
        }
        if (props.maxSelection !== null && selected.value.length >= props.maxSelection) {
          return;
        }

        selected.value.push(item);
      } else if (isMandatory(id)) {
        const selectedIndex = selected.value.findIndex(v => v.id.toString() === id.toString());
        selected.value.splice(selectedIndex, 1);
        const mandatoryIndex = mandatory.value.findIndex(v => v.id.toString() === id.toString());
        mandatory.value.splice(mandatoryIndex, 1);
      } else {
        mandatory.value.push(item);
      }
    }

    // workaround for selection visuals not re-rendering
    selected.value = [...selected.value];
  };

  const getRowClass = (item) => {
    return {
      'v-data-table__tr position-relative app-row': true,
      'in-library': inLibrary(item.id),
      'in-wishlist': inWishlist(item.id),
      'in-blacklist': inBlacklist(item.id),
      'in-tradelist': inTradelist(item.id)
    };
  };

  const getCollectionSelect = (allowIncludeApps = Boolean(props.includeApps?.length)) => `*,
    collection:${Collection.apps.table}${allowIncludeApps ? '' : '!inner'}(
      ${Collection.apps.fields.collectionId},
      tags:${Collection.tags.table}(
        ${Collection.tags.fields.collectionId},
        ${Collection.tags.fields.appId},
        ${Collection.tags.fields.tagId},
        ${Collection.tags.fields.body}
      ),
      ...${Collection.table}(
        ${Collection.fields.type},
        ${Collection.fields.userId}
      )
    )
  `;

  // Shared so collection-filter queries keep the active vault tab's scope.
  const getVaultSelect = () => {
    if (props.onlyVaultUnsent) {
      return `${VaultEntry.table}!inner(
        ${VaultEntry.fields.userId},
        ${VaultEntry.fields.tradeId}
      )`;
    }

    if (props.onlyVaultSent || props.onlyVaultReceived) {
      return `${VaultEntry.table}!inner(
        ${VaultEntry.fields.userId},
        ${VaultEntry.fields.tradeId},
        ${VaultEntry.fields.revealedAt},
        is_sent
      )`;
    }

    return '';
  };

  const applyVaultFilters = (query) => {
    if (!props.onlyVaultUnsent && !props.onlyVaultSent && !props.onlyVaultReceived) {
      return query;
    }

    if (!isLoggedIn.value) {
      throw new Error('User is not logged in and cannot access vault entries.');
    }

    if (props.onlyVaultUnsent) {
      return query
        .eq(`${VaultEntry.table}.${VaultEntry.fields.userId}`, user.value.id)
        .is(`${VaultEntry.table}.${VaultEntry.fields.tradeId}`, null);
    }

    query = query
      .eq(`${VaultEntry.table}.${VaultEntry.fields.userId}`, user.value.id)
      .not(`${VaultEntry.table}.${VaultEntry.fields.tradeId}`, 'is', null);

    if (props.onlyVaultSent) {
      return query.eq(`${VaultEntry.table}.is_sent`, true);
    }

    return query.eq(`${VaultEntry.table}.is_sent`, false);
  };

  const resolveCollectionFilterConstraints = (activeFilters = null) => {
    const filters = activeFilters?.collections || { any: false, only: [], exclude: [] };
    // Base collection scope comes from props.onlyCollections.
    // Dialog filters.only are an extra include constraint and use any/all logic.
    const baseOnlyCollectionIds = [
      ...(props.onlyCollections || [])
    ];
    const filterOnlyCollectionIds = [
      ...filters.only
    ];
    const excludeCollectionIds = [
      ...(props.excludeCollections || []),
      ...filters.exclude
    ];

    if (!baseOnlyCollectionIds.length && !filterOnlyCollectionIds.length && !excludeCollectionIds.length) {
      return null;
    }

    return {
      baseOnlyCollectionIds,
      filterOnlyCollectionIds,
      excludeCollectionIds,
      anyCollections: filters.any
    };
  };

  const resolveIncludedAppIdsForCollectionFilters = async (includeAppIds = [], filterOnlyCollectionIds = [], anyCollections = false) => {
    if (!includeAppIds?.length) {
      return null;
    }

    if (!filterOnlyCollectionIds?.length) {
      return includeAppIds;
    }

    const { data, error } = await supabase
      .from(Collection.apps.table)
      .select(`${Collection.apps.fields.appId}, ${Collection.apps.fields.collectionId}`)
      .in(Collection.apps.fields.appId, includeAppIds)
      .in(Collection.apps.fields.collectionId, filterOnlyCollectionIds);

    if (error) {
      throw error;
    }

    if (!data?.length) {
      return [];
    }

    if (anyCollections) {
      return [...new Set(data.map(row => row[Collection.apps.fields.appId]))];
    }

    const requiredCollectionCount = new Set(filterOnlyCollectionIds).size;
    const appCollectionMap = data.reduce((acc, row) => {
      const appId = row[Collection.apps.fields.appId];
      const collectionId = row[Collection.apps.fields.collectionId];

      if (!acc[appId]) {
        acc[appId] = new Set();
      }

      acc[appId].add(collectionId);
      return acc;
    }, {});

    return Object.entries(appCollectionMap)
      .filter(([, collectionIds]) => collectionIds.size === requiredCollectionCount)
      .map(([appId]) => Number(appId));
  };

  const queryGetter = async (selectedOnly, activeFilters) => {
    const collectionFilterConstraints = resolveCollectionFilterConstraints(activeFilters);

    if (collectionFilterConstraints) {
      const selectedAppIds = selectedOnly
        ? selected.value.map(({ id }) => id)
        : [];

      const hasFilterOnlyCollections = collectionFilterConstraints.filterOnlyCollectionIds.length > 0;
      const onlyCollectionIds = hasFilterOnlyCollections
        ? collectionFilterConstraints.filterOnlyCollectionIds
        : collectionFilterConstraints.baseOnlyCollectionIds;
      const anyCollections = hasFilterOnlyCollections
        ? collectionFilterConstraints.anyCollections
        : true;
      const resolvedIncludeAppIds = await resolveIncludedAppIdsForCollectionFilters(
        props.includeApps || [],
        collectionFilterConstraints.filterOnlyCollectionIds,
        collectionFilterConstraints.anyCollections
      );
      const includeAppIds = resolvedIncludeAppIds?.length ? resolvedIncludeAppIds : null;

      const vaultSelect = getVaultSelect();
      let query = Collection.getCollectionFilteredApps(supabase, {
        onlyCollectionIds,
        excludeCollectionIds: collectionFilterConstraints.excludeCollectionIds,
        anyCollections,
        includeAppIds
      }).select(`${getCollectionSelect(Boolean(includeAppIds?.length))}${vaultSelect ? `,\n${vaultSelect}` : ''}`);

      // Keep results scoped to the base collection context when provided.
      if (collectionFilterConstraints.baseOnlyCollectionIds.length) {
        query = query.in(`collection.${Collection.apps.fields.collectionId}`, collectionFilterConstraints.baseOnlyCollectionIds);
      }

      if (collectionFilterConstraints.excludeCollectionIds.length) {
        query = query.not(`collection.${Collection.apps.fields.collectionId}`, 'in', `(${collectionFilterConstraints.excludeCollectionIds.join(',')})`);
      }

      if (includeAppIds?.length && collectionFilterConstraints.baseOnlyCollectionIds.length) {
        query = query.or(`collection.not.is.null, ${App.fields.id}.in.(${includeAppIds.join(',')})`);
      }

      if (props.onlyApps) {
        if (props.onlyApps.length) {
          query = query.in(App.fields.id, props.onlyApps);
        } else {
          query = query.in(App.fields.id, [-1]);
        }
      }

      if (props.onlyParents?.length) {
        query = query.in(App.fields.parentId, props.onlyParents);
      }

      if (props.excludeApps?.length) {
        query = query.not(App.fields.id, 'in', `(${props.excludeApps.join(',')})`);
      }

      if (selectedAppIds.length) {
        query = query.in(App.fields.id, selectedAppIds);
      }

      query = applyVaultFilters(query);

      return { query };
    }

    let query;

    if (props.onlyApps) {
      query = supabase
        .from(App.table)
        .select();

      if (selectedOnly) {
        query = query.in(App.fields.id, selected.value.map(({ id }) => id));
      } else if (props.onlyApps.length) {
        query = query.in(App.fields.id, props.onlyApps);
      } else {
        query = query.in(App.fields.id, [-1]);
      }

      if (props.excludeApps?.length) {
        query = query.not(App.fields.id, 'in', `(${props.excludeApps.join(',')})`);
      }
    } else if (props.onlyCollections || props.excludeCollections) {
      query = supabase
        .from(App.table)
        .select(getCollectionSelect());

      if (props.onlyCollections?.length) {
        // This filter applies to the embedded alias – only matching rows where collection_id is the desired value.
        query = query.in(`collection.${Collection.apps.fields.collectionId}`, props.onlyCollections);
      }

      if (props.excludeCollections?.length) {
        // Exclude apps that are in the specified collections
        query = query.not(`collection.${Collection.apps.fields.collectionId}`, 'in', `(${props.excludeCollections.join(',')})`);
      }

      if (props.includeApps?.length) {
        // The OR clause says: either the embedded alias exists (i.e. there is a match for collection_id)
        // or the app id is in the given list.
        query = query.or(`collection.not.is.null, ${App.fields.id}.in.(${(props.includeApps || []).join(',')})`);
      } else if (props.excludeApps?.length || selectedOnly) {
        // If no includeApps are specified, we want to exclude apps that are not in the collection.
        query = query.or(`collection.not.is.null, ${App.fields.id}.is.null`);
      }

      if (props.excludeApps?.length) {
        query = query.not(App.fields.id, 'in', `(${props.excludeApps.join(',')})`);
      }

      if (selectedOnly) {
        query = query.in(App.fields.id, selected.value.map(({ id }) => id));
      }
    } else if (props.onlyVaultUnsent || props.onlyVaultSent || props.onlyVaultReceived) {
      query = supabase
        .from(App.table)
        .select(`*,
          ${getVaultSelect()}
        `);
      query = applyVaultFilters(query);
    } else {
      query = supabase
        .from(App.table)
        .select();

      if (props.onlyParents?.length) {
        query = query.in(App.fields.parentId, props.onlyParents);
      }

      if (props.excludeApps?.length) {
        query = query.not(App.fields.id, 'in', `(${props.excludeApps.join(',')})`);
      }

      if (selectedOnly) {
        query = query.in(App.fields.id, selected.value.map(({ id }) => id));
      }
    }

    return { query };
  };

  const masterCollectionOptions = computed(() => {
    const collections = ownMasterCollections.value || [];
    return collections.map(collection => ({
      title: collection.title || collection.id,
      value: collection.id
    }));
  });

  // Determine visible app properties from user preferences
  const visibleAppColumnKeys = computed(() => props.simple
    ? [
      App.fields.title,
      App.fields.type,
      App.fields.marketPrice
    ]
    : preferences.value?.appColumns || DEFAULT_APP_COLUMNS);
  const visibleAppFields = computed(() => visibleAppColumnKeys.value.map(getAppFieldProperty));

  // Create headers based on visible app properties
  const headers = computed(() => ([
    ...visibleAppFields.value.map(field => ({
      title: App.labels[field] || field,
      key: App.fields[field]
    })),
    {
      title: 'Links',
      align: 'end',
      key: 'links',
      sortable: false,
      headerProps: { class: 'app-links-cell app-links-header' }
    }
  ]));

  const appTypes = Object.entries(App.enums.type).map(([key, value]) => ({ title: App.labels[key], value }));
  const { facets } = storeToRefs(useAppsStore());
  const filters = computed(() => ([
    { title: App.labels.id, value: App.fields.id, type: Number },
    { title: App.labels.changeNumber, value: App.fields.changeNumber, type: Number },
    { title: App.labels.parentId, value: App.fields.parentId, type: Number },
    { title: App.labels.type, value: App.fields.type, type: String, options: appTypes },
    { title: App.labels.description, value: App.fields.description, type: String },
    { title: App.labels.developers, value: App.fields.developers, type: Array, options: facets.value?.developers },
    { title: App.labels.publishers, value: App.fields.publishers, type: Array, options: facets.value?.publishers },
    { title: App.labels.tags, value: App.fields.tags, type: Array, options: facets.value?.tags },
    { title: App.labels.languages, value: App.fields.languages, type: Array, options: facets.value?.languages },
    { title: App.labels.platforms, value: App.fields.platforms, type: Array, options: facets.value?.platforms },
    { title: App.labels.free, value: App.fields.free, type: Boolean },
    { title: App.labels.plusOne, value: App.fields.plusOne, type: Boolean },
    { title: App.labels.exfgls, value: App.fields.exfgls, type: Boolean },
    { title: App.labels.steamdeck, value: App.fields.steamdeck, type: Boolean },
    { title: App.labels.positiveReviews, value: App.fields.positiveReviews, type: Number },
    { title: App.labels.negativeReviews, value: App.fields.negativeReviews, type: Number },
    { title: App.labels.cards, value: App.fields.cards, type: Number },
    { title: App.labels.achievements, value: App.fields.achievements, type: Number },
    { title: App.labels.bundles, value: App.fields.bundles, type: Number },
    { title: App.labels.giveaways, value: App.fields.giveaways, type: Number },
    { title: App.labels.libraries, value: App.fields.libraries, type: Number },
    { title: App.labels.wishlists, value: App.fields.wishlists, type: Number },
    { title: App.labels.tradelists, value: App.fields.tradelists, type: Number },
    { title: App.labels.blacklists, value: App.fields.blacklists, type: Number },
    { title: App.labels.steamPackages, value: App.fields.steamPackages, type: Number },
    { title: App.labels.steamBundles, value: App.fields.steamBundles, type: Number },
    { title: App.labels.retailPrice, value: App.fields.retailPrice, type: Number },
    { title: App.labels.discountedPrice, value: App.fields.discountedPrice, type: Number },
    { title: App.labels.marketPrice, value: App.fields.marketPrice, type: Number },
    { title: App.labels.historicalLow, value: App.fields.historicalLow, type: Number },
    { title: App.labels.removedAs, value: App.fields.removedAs, type: String, options: facets.value?.removedAs },
    { title: App.labels.removedAt, value: App.fields.removedAt, type: String },
    { title: App.labels.releasedAt, value: App.fields.releasedAt, type: Date },
    { title: App.labels.updatedAt, value: App.fields.updatedAt, type: Date },
    { title: App.labels.createdAt, value: App.fields.createdAt, type: Date }
  ]));

  const hasTotals = computed(() => Array.isArray(props.items) && props.items.some(i => i.total != null && i.total !== undefined && i.total > 1));

  // Determine which table component to use based on the presence of items
  const component = computed(() =>
    Array.isArray(props.items) ? VDataTable : TableData
  );

  const tableProps = computed(() => {
    const baseProps = {
      headers: headers.value,
      maxSelection: props.showSelect ? props.maxSelection : 0,
      multiple: true,
      mustSort: true,
      noDataText: props.noDataText,
      returnObject: true,
      showSelect: true,
      simple: props.simple,
      hideDefaultHeader: props.simple,
      hideDefaultBody: true
    };

    if (Array.isArray(props.items)) {
      // Regular table
      return {
        ...baseProps,
        items: [...props.items].map(item => ({
          ...App.toDB(item),
          snapshot: {
            ...item.snapshot,
            app: App.toDB(item.snapshot?.app)
          },
          collection: item.collection,
          total: item.total
        })),
        itemsPerPage: 10,
        hideDefaultFooter: props.items.length <= 10,
        headerProps: { class: 'text-overline', style: { lineHeight: 1.5 } }
      };
    } else {
      // Our own data table
      return {
        ...baseProps,
        queryGetter,
        quickFilters: props.quickFilters,
        defaultSortBy: props.defaultSortBy,
        filtersInUrl: props.filtersInUrl,
        // mapItem: (item) => item.apps || item,
        // mapKey: (key) => `apps(${key})`,
        collectionFilters: masterCollectionOptions.value,
        searchField: App.fields.title,
        filters: filters.value
      };
    }
  });

  const emit = defineEmits(['click:row', 'refresh', 'tag-submit']);
  const clickRow = (item) => {
    emit('click:row', item);
    select(item);
  };

  const tableEvents = computed(() => {
    return Array.isArray(props.items)
      ? { 'click:row': (_, { item }) => clickRow(toRaw(item)) }
      : { 'click:row': clickRow };
  });

  const totalItems = computed(() => Array.isArray(props.items) ? props.items.length : table.value?.totalItems || 0);

  const getExportData = async ({ signal, onProgress, filters: exportFilters } = {}) => {
    let rows;
    let state;

    if (Array.isArray(props.items)) {
      rows = props.items.map(item => ({
        ...App.toDB(item),
        snapshot: item.snapshot
          ? { ...item.snapshot, app: App.toDB(item.snapshot.app) }
          : undefined,
        collection: item.collection,
        total: item.total
      }));
      state = {
        search: '',
        filters: createEmptyFilters(),
        selectedOnly: false,
        selectedCount: selected.value.length,
        sortBy: [],
        totalItems: rows.length
      };
    } else {
      state = await table.value.getExportState();
      rows = await table.value.fetchAllItems({ signal, onProgress, filters: exportFilters });
    }

    return {
      rows,
      columns: [...visibleAppColumnKeys.value],
      state,
      fieldFilters: filters.value,
      collectionFilters: masterCollectionOptions.value
    };
  };

  defineExpose({
    totalItems,
    loading: computed(() => table.value?.loading || false),
    refresh,
    getExportData
  });
</script>

<template>
  <component
    :is="component"
    ref="table"
    v-bind="{ ...tableProps, ...$attrs }"
    v-model="selected"
    class="app-table"
    :row-props="({ item }) => ({ class: getRowClass(item) })"
    v-on="tableEvents"
  >
    <template #[`header.data-table-select`]="{ selectAll, someSelected, allSelected }">
      <div
        class="d-flex flex-row align-center"
        style="min-width: 60px;"
      >
        <div
          v-if="hasTotals"
          class="text-overline v-data-table-header__content d-flex justify-center align-center"
          style="width: 40px;"
        >
          <span>
            #
          </span>
        </div>
        <v-checkbox
          v-if="showSelect"
          :color="allSelected ? 'primary' : ''"
          hide-details
          :indeterminate="someSelected && !allSelected"
          :model-value="allSelected"
          @click="selectAll(!allSelected)"
        />

        <v-tooltip
          v-if="props.showSelect"
          location="right"
          open-on-click
        >
          <template #activator="attrs">
            <v-icon
              v-bind="attrs.props"
              color="grey"
              icon="mdi-information-outline"
            />
          </template>

          <p v-if="!props.noMandatory">
            <v-icon icon="mdi-lock" /> is a mandatory pick for the user
          </p>

          <p>
            <v-icon icon="mdi-check" /> {{ props.noMandatory ? 'is selected' : 'is a choice for the user' }}
          </p>
        </v-tooltip>
      </div>
    </template>

    <template #[`header.links`]>
      <dialog-app-table-settings v-if="isLoggedIn">
        <template #activator="attrs">
          <v-btn
            v-bind="attrs.props"
            aria-label="Table configuration"
            density="comfortable"
            icon="mdi-cog"
            variant="text"
          />
        </template>
      </dialog-app-table-settings>
    </template>

    <template #tbody="{ items: rowItems }">
      <tbody
        v-if="table?.loading && !rowItems.length"
        class="v-data-table__tbody"
      >
        <v-progress-linear
          v-if="simple"
          indeterminate
        />
        <!-- <tr
          v-for="i in 10"
          :key="i"
          class="v-data-table__tr position-relative app-row"
        >
          <td
            v-if="showSelect || tableProps.showSelect"
            class="v-data-table__td v-data-table-column--align-start"
          >
            <div class="app-avatar">
              <v-skeleton-loader
                class="h-100 w-100"
                type="image"
              />
            </div>
          </td>
          <td
            v-for="header in headers"
            :key="header.key"
            class="v-data-table__td v-data-table-column--align-start"
          >
            <v-skeleton-loader
              class="w-100 h-100"
              type="text"
            />
          </td>
        </tr> -->
      </tbody>
      <div
        v-else-if="rowItems.length === 0"
        class="d-flex position-absolute w-100 h-100 align-center justify-center overflow-hidden top-0 po"
        :style="{
          pointerEvents: 'none',
          paddingTop: props.simple ? '0' : '116px',
          paddingBottom: '56px',
        }"
      >
        <span class="text-disabled font-italic">{{ props.noDataText }}</span>
      </div>
      <tbody
        v-else
        class="v-data-table__tbody"
      >
        <template
          v-for="item in rowItems"
          :key="item.id"
        >
          <tr
            v-ripple
            :class="getRowClass(item)"
            @click="clickRow(item)"
          >
            <!-- Data table select column -->
            <td
              v-if="(showSelect || tableProps.showSelect)"
              class="v-data-table__td v-data-table-column--align-start d-flex flex-row align-center h-100 justify-space-between"
            >
              <div
                v-if="item.total != null && item.total !== undefined && hasTotals"
                class="d-flex flex-row align-center justify-center flex-grow-1 px-2"
              >
                <h2>
                  {{ item.total }}
                </h2>
                <v-icon
                  icon="mdi-close"
                  size="x-small"
                />
              </div>
              <div :class="['app-avatar', { overlayed: isMandatory(item.id) || isSelected(item.id) }]">
                <div>
                  <v-img
                    :alt="`App ${item.id}`"
                    class="app-avatar__image"
                    cover
                    height="75"
                    lazy-src="/applogo.svg"
                    :src="item.header || `https://shared.cloudflare.steamstatic.com/store_item_assets/steam/apps/${item.id}/header.jpg`"
                    width="150"
                  />
                </div>
                <div v-if="isMandatory(item.id) || isSelected(item.id)">
                  <v-icon
                    color="white"
                    :icon="isMandatory(item.id) ? 'mdi-lock' : (isSelected(item.id) ? 'mdi-check' : '')"
                    size="40"
                  />
                </div>
              </div>
            </td>

            <!-- Dynamically render each column based on the headers -->
            <td
              v-for="header in headers"
              :key="header.key"
              :class="['v-data-table__td', header.key === 'links' ? 'v-data-table-column--align-end app-links-cell' : 'v-data-table-column--align-start']"
            >
              <!-- Title column -->
              <template v-if="[App.fields.title, App.fields.altTitles].includes(header.key)">
                <div
                  :class="{
                    'text-decoration-none': true,
                    'text-primary': true,
                    'text-success': inLibrary(item.id) && !inWishlist(item.id) && !inTradelist(item.id),
                    'text-error': !inLibrary(item.id) && inWishlist(item.id) && !inTradelist(item.id),
                    'text-warning': inWishlist(item.id) && inLibrary(item.id) && !inTradelist(item.id),
                    'text-info': inTradelist(item.id) && !inWishlist(item.id),
                    'text-purple': inTradelist(item.id) && inWishlist(item.id) && !inLibrary(item.id),
                  }"
                >
                  <v-list-item-title
                    v-tooltip:top="item[App.fields.title] || `Unknown App ${item.id}`"
                    class="font-weight-bold"
                  >
                    <nuxt-link
                      :class="{
                        'text-decoration-none': true,
                        'text-primary': true,
                        'text-success': inLibrary(item.id) && !inWishlist(item.id) && !inTradelist(item.id),
                        'text-error': !inLibrary(item.id) && inWishlist(item.id) && !inTradelist(item.id),
                        'text-warning': inWishlist(item.id) && inLibrary(item.id) && !inTradelist(item.id),
                        'text-info': inTradelist(item.id) && !inWishlist(item.id),
                        'text-purple': inTradelist(item.id) && inWishlist(item.id) && !inLibrary(item.id),
                      }"
                      target="_blank"
                      :to="simple ? `/app/${item.id}` : undefined"
                    >
                      {{ item[App.fields.title] || `Unknown App ${item.id}` }}
                    </nuxt-link>
                  </v-list-item-title>
                  <v-list-item-subtitle
                    v-if="item[App.fields.altTitles]?.length"
                    class="text-caption"
                  >
                    {{ item[App.fields.altTitles].join(', ') }}
                  </v-list-item-subtitle>
                </div>
              </template>

              <!-- Description column -->
              <template v-else-if="header.key === App.fields.description">
                <div
                  v-if="item[App.fields.description] !== null"
                  class="app-description"
                >
                  <v-card variant="tonal">
                    <v-card-text class="pa-2 text-caption">
                      {{ item[App.fields.description] }}
                    </v-card-text>
                  </v-card>
                </div>
                <span
                  v-else
                  class="text-disabled font-italic"
                >
                  Unknown
                </span>
              </template>

              <!-- Change number column -->
              <template v-else-if="header.key === App.fields.changeNumber">
                <a
                  class="text-decoration-none text-caption text-no-wrap"
                  :href="`https://steamdb.info/changelist/${item[App.fields.changeNumber]}/`"
                  rel="noopener"
                  style="z-index: 2;"
                  target="_blank"
                >
                  <v-icon
                    icon="mdi-history"
                    size="16"
                  />
                  {{ item[App.fields.changeNumber] }}
                </a>
              </template>

              <!-- Website column -->
              <template v-else-if="header.key === App.fields.website">
                <v-chip-group
                  class="chips"
                  :show-arrows="false"
                >
                  <v-chip
                    v-if="item[App.fields.website]"
                    :href="item[App.fields.website]"
                    prepend-icon="mdi-earth"
                    rel="noopener"
                    target="_blank"
                    :text="formatUrl(item[App.fields.website])"
                  />
                </v-chip-group>
              </template>

              <!-- Reviews columns -->
              <template v-else-if="[App.fields.positiveReviews, App.fields.negativeReviews].includes(header.key)">
                <div
                  v-if="item[App.fields.positiveReviews] !== null && item[App.fields.negativeReviews] !== null && (item[App.fields.positiveReviews] + item[App.fields.negativeReviews]) > 0"
                  class="d-flex flex-column justify-start"
                >
                  <h2>{{ formatNumber((item[App.fields.positiveReviews] / (item[App.fields.positiveReviews] + item[App.fields.negativeReviews])) * 100) }}%</h2>
                  <small class="d-flex flex-row ga-2">
                    <span class="font-weight-bold text-success text-no-wrap">
                      <v-icon
                        icon="mdi-thumb-up"
                        size="x-small"
                      />
                      {{ formatNumber(item[App.fields.positiveReviews]) }}
                    </span>
                    <span class="font-weight-bold text-error text-no-wrap">
                      <v-icon
                        icon="mdi-thumb-down"
                        size="x-small"
                      />
                      {{ formatNumber(item[App.fields.negativeReviews]) }}
                    </span>
                  </small>
                </div>
                <span
                  v-else
                  class="text-disabled font-italic"
                >
                  Unknown
                </span>
              </template>

              <!-- Media fields (screenshots, videos) -->
              <template v-else-if="[App.fields.screenshots, App.fields.videos].includes(header.key)">
                <s-carousel
                  v-if="item[header.key]?.length"
                  :media="item[header.key]"
                  rounded
                />
              </template>

              <!-- Array fields (developers, publishers, etc.) -->
              <template v-else-if="[App.fields.developers, App.fields.publishers, App.fields.tags, App.fields.languages, App.fields.platforms].includes(header.key)">
                <v-chip-group
                  v-if="item[header.key]?.length"
                  class="chips"
                  :show-arrows="item[header.key].length > 1"
                >
                  <v-chip
                    v-for="(chip, index) in item[header.key]"
                    :key="index"
                    class="text-capitalize"
                    style="z-index: 2;"
                    :to="getCollectionLink(header.key, chip)"
                  >
                    {{ chip }}
                  </v-chip>
                </v-chip-group>
                <span
                  v-else
                  class="text-disabled font-italic"
                >
                  None
                </span>
              </template>

              <!-- Boolean fields (+1, free, exfgls) -->
              <template v-else-if="[App.fields.plusOne, App.fields.free, App.fields.exfgls].includes(header.key)">
                <v-icon
                  :color="item[header.key] === true ? 'success' : (item[header.key] === false || header.key === App.fields.plusOne ? 'error' : 'disabled')"
                  :icon="item[header.key] === true ? 'mdi-check' : (item[header.key] === false || header.key === App.fields.plusOne ? 'mdi-close' : 'mdi-help')"
                  size="x-large"
                />
                <small v-if="item.snapshot?.app?.[header.key] !== undefined && item[header.key] !== item.snapshot.app[header.key]">
                  (was <v-icon
                    :icon="item.snapshot.app[header.key] === true ? 'mdi-check' : (item.snapshot.app[header.key] === false || header.key === App.fields.plusOne ? 'mdi-close' : 'mdi-help')"
                    size="x-small"
                  />)
                </small>
              </template>

              <!-- Numeric fields -->
              <template
                v-else-if="[
                  App.fields.retailPrice,
                  App.fields.discountedPrice,
                  App.fields.marketPrice,
                  App.fields.historicalLow,
                  App.fields.cards,
                  App.fields.achievements,
                  App.fields.wishlists,
                  App.fields.tradelists,
                  App.fields.blacklists,
                  App.fields.libraries,
                  App.fields.bundles,
                  App.fields.giveaways,
                  App.fields.steamPackages,
                  App.fields.steamBundles,
                  App.fields.positiveReviews,
                  App.fields.negativeReviews,
                ].includes(header.key)"
              >
                <span
                  v-if="![undefined, null].includes(item[header.key])"
                  class="d-flex flex-column justify-center"
                >
                  <!-- Prices -->
                  <div
                    v-if="[
                      App.fields.retailPrice,
                      App.fields.discountedPrice,
                      App.fields.marketPrice,
                      App.fields.historicalLow,
                    ].includes(header.key)"
                    class="d-flex flex-row align-baseline"
                  >
                    <v-icon icon="mdi-currency-usd" />
                    <h2>
                      {{ formatNumber(item[header.key], 2, 2).split('.')[0] }}
                    </h2>
                    <small v-if="formatNumber(item[header.key], 2, 2).split('.')[1]">
                      .{{ formatNumber(item[header.key], 2, 2).split('.')[1].padEnd(2, '0') }}
                    </small>
                  </div>

                  <!-- Counts -->
                  <div
                    v-else
                    class="d-flex flex-row align-baseline"
                  >
                    <h2>
                      {{ formatNumber(item[header.key]) }}
                    </h2>
                  </div>

                  <!-- Historical data -->
                  <small v-if="item.snapshot?.app?.[header.key] !== undefined && item[header.key] !== item.snapshot.app[header.key]">
                    (was
                    {{
                      [
                        App.fields.retailPrice,
                        App.fields.discountedPrice,
                        App.fields.marketPrice,
                        App.fields.historicalLow,
                      ].includes(header.key)
                        ? `$${formatNumber(item.snapshot.app[header.key], 2, 2)}`
                        : formatNumber(item.snapshot.app[header.key])
                    }})
                  </small>
                </span>
                <span
                  v-else-if="(header.key === App.fields.retailPrice || header.key === App.fields.discountedPrice) && item[App.fields.free]"
                  class="d-flex flex-column justify-center text-disabled"
                >
                  <div class="d-flex flex-row align-baseline">
                    <v-icon icon="mdi-currency-usd" />
                    <h2>0</h2>
                  </div>

                  <small v-if="item.snapshot?.app?.[header.key] !== undefined && item[header.key] !== item.snapshot.app[header.key]">
                    (was ${{ formatNumber(item.snapshot.app[header.key], 2, 2) }})
                  </small>
                </span>
                <span
                  v-else-if="[
                    App.fields.cards,
                    App.fields.achievements,
                    App.fields.wishlists,
                    App.fields.tradelists,
                    App.fields.blacklists,
                    App.fields.libraries,
                  ].includes(header.key)"
                  class="d-flex flex-column justify-center text-disabled"
                >
                  <!-- Assume 0 by default -->
                  <h2>0</h2>
                  <small v-if="item.snapshot?.app?.[header.key] !== undefined && item[header.key] !== item.snapshot.app[header.key]">
                    (was {{ formatNumber(item.snapshot.app[header.key]) }})
                  </small>
                </span>
                <span
                  v-else
                  class="text-disabled font-italic"
                >
                  Unknown
                </span>
              </template>

              <!-- Date fields -->
              <template v-else-if="[App.fields.removedAt, App.fields.releasedAt, App.fields.updatedAt, App.fields.createdAt].includes(header.key)">
                <rich-date
                  v-if="item[header.key]"
                  :date="item[header.key]"
                  icon
                />
              </template>

              <!-- Links column -->
              <template v-else-if="header.key === 'links'">
                <v-menu
                  location="bottom"
                  :offset="8"
                  open-delay="0"
                  open-on-click
                  open-on-hover
                >
                  <template #activator="attrs">
                    <v-btn
                      v-bind="attrs.props"
                      class="app-links__button"
                      icon="mdi-chevron-right"
                      size="small"
                      variant="flat"
                      @click.stop
                    />
                  </template>

                  <v-list>
                    <v-list-item
                      prepend-gap="12"
                      :title="siteName"
                      :to="`/app/${item.id}`"
                    >
                      <template #prepend>
                        <img
                          alt=""
                          class="app-links__favicon"
                          height="20"
                          src="/favicon.ico"
                          width="20"
                        >
                      </template>
                    </v-list-item>
                    <v-divider />
                    <v-list-item
                      v-for="(link, index) in getAppLinkOptions(item)"
                      :key="index"
                      :href="link.href"
                      prepend-gap="12"
                      rel="noopener noreferrer"
                      target="_blank"
                    >
                      <template #prepend>
                        <img
                          v-if="link.favicon"
                          alt=""
                          class="app-links__favicon"
                          height="20"
                          :src="link.favicon"
                          width="20"
                        >
                      </template>
                      {{ link.title }}
                    </v-list-item>
                  </v-list>
                </v-menu>
              </template>

              <!-- Type column -->
              <template v-else-if="header.key === App.fields.type">
                <v-chip-group
                  class="chips"
                  :show-arrows="false"
                >
                  <v-chip :to="getCollectionLink(App.fields.type, item[App.fields.type])">
                    {{ App.labels[Object.keys(App.enums.type).find(k => item[App.fields.type] === App.enums.type[k])] }}
                  </v-chip>
                </v-chip-group>
              </template>

              <!-- Default rendering for any other column -->
              <template v-else>
                {{ item[header.key] }}
              </template>
            </td>

            <div
              v-if="isOwner(item) || getTags(item).length"
              class="app-tags"
            >
              <v-chip
                v-for="tag in getTags(item)"
                :key="tag.tagId"
                v-tooltip:top="tagLabel(tag)"
                :aria-label="tagLabel(tag)"
                :class="['app-tags__chip', `bg-${getTagStyle(tag.tagId).color}-darken-3`, { 'app-tags__chip--staged': tag.staged }]"
                density="compact"
                :link="isOwner(item)"
                size="small"
                @click.stop="isOwner(item) && openTagDialog(item, tag)"
              >
                <v-icon
                  :icon="getTagStyle(tag.tagId).icon"
                  size="14"
                  :start="Boolean(tag.body)"
                />
                <span v-if="tag.body">{{ tag.body }}</span>
              </v-chip>
              <v-chip
                v-if="isOwner(item)"
                v-tooltip:top="'Add tag'"
                aria-label="Add tag"
                class="app-tags__chip app-tags__add bg-blue-darken-3"
                density="compact"
                size="small"
                @click.stop="openTagDialog(item)"
              >
                <v-icon
                  icon="mdi-plus"
                  size="14"
                />
              </v-chip>
            </div>

            <nuxt-link
              v-if="!showSelect"
              class="row-link"
              :to="`/app/${item.id}`"
            />
          </tr>
        </template>
      </tbody>
    </template>
  </component>
  <dialog-tag
    ref="tagDialog"
    :apps="tagDialogApps"
    :collection-type="tagDialogCollectionType"
    :defer="Boolean(tagEditing?.defer)"
    :tag="tagDialogTag"
    @submit="onTagDialogSubmit"
  />
</template>

<style lang="scss" scoped>
  $app-links-rail-inset: 8px;
  $app-links-rail-width: 44px;
  $app-tags-overhang: 3px;

  .app-table {
    display: flex;
    flex-grow: 1;
    overflow-x: hidden;
    overflow-y: auto;
    /* Reclaim room for the tag strip overhang so the first chip is not clipped */
    margin-left: -6px;
    padding-left: 6px;

    ::v-deep(.v-table__wrapper) {
      margin-left: -6px;
      padding-left: 6px;
      /* Absorb the tag strip overhang so it cannot cause a vertical scrollbar */
      padding-bottom: $app-tags-overhang;
    }

    .row-link {
      position: absolute;
      top: 0;
      left: 0;
      width: 100%;
      height: 100%;
      text-indent: -9999px;       /* Hide any link text if needed */
      white-space: nowrap;        /* Prevent wrapping of hidden text */
      overflow: hidden;
      z-index: 1;                 /* Ensure link is above cell content */
      display: block;             /* Make it fill its bounding box */
    }

    .app-tags {
      position: absolute;
      right: 0;
      bottom: -$app-tags-overhang;
      left: -4px;
      z-index: 3;
      display: flex;
      gap: 5px;
      align-items: center;
      padding: 0;
      pointer-events: none;
    }

    .app-tags__chip {
      flex: 0 0 auto;
      padding: 0 8px;
      border: 1px solid color-mix(in srgb, currentColor 25%, transparent);
      border-radius: 6px;
      box-shadow: 0 1px 2px rgba(0, 0, 0, 0.25);
      font-weight: 600;
      letter-spacing: 0.01em;
      pointer-events: auto;
      transition: transform 0.15s ease, box-shadow 0.15s ease, filter 0.15s ease;

      ::v-deep(.v-chip__underlay) {
        display: none;
      }

      &.v-chip--link:hover {
        box-shadow: 0 2px 5px rgba(0, 0, 0, 0.35);
        filter: brightness(1.12);
        transform: translateY(-1px);
      }
    }

    .app-tags__chip--staged {
      border-style: dashed;
    }

    .app-tags__add {
      opacity: 0;
      transition: opacity 0.15s ease;
    }

    .app-row:hover .app-tags__add,
    .app-row:focus-within .app-tags__add {
      opacity: 1;
    }

    ::v-deep(.v-table__wrapper > table tr > .v-data-table__td) {
      max-width: 300px;
      padding: 0 6px 0 0;
    }

    ::v-deep(.v-table__wrapper > table > thead) {
      z-index: 3;
    }

    ::v-deep(.v-table__wrapper > table tr > .app-links-cell) {
      position: sticky;
      right: 0;
      z-index: 2;
      display: table-cell;
      box-sizing: border-box;
      width: $app-links-rail-width;
      min-width: $app-links-rail-width;
      max-width: $app-links-rail-width;
      padding: 0;
      vertical-align: middle;
      text-align: center;
      background-color: var(--app-links-cell-bg, rgb(var(--v-theme-surface)));
    }

    /* Match the table toolbar's px-2 inset so the filter and cog share a center axis */
    ::v-deep(.v-table__wrapper > table > thead > tr > .app-links-header) {
      padding: 0 $app-links-rail-inset 0 0;
    }

    .v-btn.app-links__button {
      position: absolute;
      inset: 0;
      width: 100%;
      min-width: 0;
      height: 100%;
      min-height: 0;
      border-radius: 4px;
      background-color: color-mix(in srgb, rgb(var(--v-theme-surface-light)) 45%, rgb(var(--v-theme-surface)));
      color: rgba(var(--v-theme-on-surface), var(--v-medium-emphasis-opacity));
      transition: background-color 0.15s ease, color 0.15s ease;

      ::v-deep(.v-btn__overlay),
      ::v-deep(.v-btn__underlay) {
        display: none;
      }
    }

    .app-row:hover .app-links__button,
    .app-links__button:hover,
    .app-links__button:focus-visible {
      background-color: rgb(var(--v-theme-surface-light));
      color: rgba(var(--v-theme-on-surface), var(--v-high-emphasis-opacity));
    }

    .app-links__favicon {
      flex: 0 0 auto;
      border-radius: 3px;
    }

    ::v-deep(.app-row) {
      &.in-blacklist {
        opacity: 0.25;
      }

      &.in-library {
        background-color: rgba(var(--v-theme-success), 0.2);
      }

      &.in-wishlist {
        background-color: rgba(var(--v-theme-error), 0.2);
      }

      &.in-tradelist {
        background-color: rgba(var(--v-theme-info), 0.2);
      }

      &.in-library.in-wishlist {
        background-color: rgba(var(--v-theme-warning), 0.2);
      }

      &.in-library.in-tradelist {
        background-color: rgba(var(--v-theme-info), 0.2);
      }

      &.in-wishlist.in-tradelist {
        background-color: rgba(purple, 0.2);
      }

      &.in-library > .app-links-cell {
        --app-links-cell-bg: color-mix(in srgb, rgb(var(--v-theme-success)) 20%, rgb(var(--v-theme-surface)));
      }

      &.in-wishlist > .app-links-cell {
        --app-links-cell-bg: color-mix(in srgb, rgb(var(--v-theme-error)) 20%, rgb(var(--v-theme-surface)));
      }

      &.in-tradelist > .app-links-cell {
        --app-links-cell-bg: color-mix(in srgb, rgb(var(--v-theme-info)) 20%, rgb(var(--v-theme-surface)));
      }

      &.in-library.in-wishlist > .app-links-cell {
        --app-links-cell-bg: color-mix(in srgb, rgb(var(--v-theme-warning)) 20%, rgb(var(--v-theme-surface)));
      }

      &.in-wishlist.in-tradelist > .app-links-cell {
        --app-links-cell-bg: color-mix(in srgb, purple 20%, rgb(var(--v-theme-surface)));
      }

      .app-avatar {
        display: flex;
        justify-content: center;
        align-items: center;
        position: relative;
        width: 150px;
        height: 75px;
        margin-right: 8px;

        .v-skeleton-loader__bone.v-skeleton-loader__image {
          height: 76px;
        }

        &.overlayed {
          .app-avatar__image:after {
            content: '';
            position: absolute;
            top: 0;
            left: 0;
            width: 150px;
            height: 75px;
            background: rgba(0,0,0,0.5);
          }
        }

        > div {
          position: absolute;
        }
      }

      .app-description {
        white-space: pre-wrap;
        overflow-y: scroll;
        max-height: 75px;
        min-width: 300px;
      }
    }
  }

  ::v-deep(.v-slide-group__prev--disabled),
  ::v-deep(.v-slide-group__next--disabled) {
    display: none !important;
  }
</style>
