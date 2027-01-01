<script setup>
  import TableData from './TableData.vue';
  import { VDataTable } from 'vuetify/components';
  import { formatNumber, slugify } from '~/assets/js/format';

  defineOptions({ inheritAttrs: false });

  const {
    DEFAULT_APP_COLUMNS,
    DEFAULT_APP_LINKS,
    TAG_APP_FIELDS,
    VIRTUAL_APP_FIELDS,
    getAppColumn,
    getAppFieldLabel,
    getAppFieldProperty,
    getVisibleAppLinks,
    resolveAppLink
  } = useAppTable();
  const { createEmptyFilters } = useFilters();
  const { App, Collection, Tag, VaultEntry } = useORM();
  const supabase = useSupabaseClient();
  const tagsStore = useTagsStore();
  const { preferences, isLoggedIn, user } = storeToRefs(useAuthStore());
  const collectionsStore = useCollectionsStore();
  const { inLibrary, inWishlist, inBlacklist, inTradelist } = collectionsStore;
  const { revision: collectionsRevision } = storeToRefs(collectionsStore);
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
    },
    collectionOwnerId: {
      type: String,
      default: null
    },
    collectionType: {
      type: String,
      default: null
    }
  });

  const ownerId = computed(() => props.collectionOwnerId || user.value?.id || null);
  const hasCollectionContext = computed(() => Boolean(props.onlyCollections?.length || props.collectionType));
  const includeStockTags = computed(() => props.collectionType === Collection.enums.type.tradelist && Boolean(ownerId.value));
  const tagDefinitionSlugs = computed(() => new Set(
    props.collectionType ? Tag.forType(props.collectionType).map(definition => definition.slug) : []
  ));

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
    () => props.excludeCollections,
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

  const normalizeTagRow = (tag, fields = null) => {
    const mapped = fields ? Collection.fromDB(tag, fields) : tag;
    return {
      ...mapped,
      slug: mapped.slug || tagsStore.resolveTag(mapped)?.slug || null
    };
  };

  // Snapshots freeze the tags of a traded app; live rows embed the tags of
  // this collection membership and shared tradelist stock.
  const buildBaseTags = (item) => {
    if (Array.isArray(item.snapshot?.tags)) {
      return item.snapshot.tags.map(tag => ({
        ...normalizeTagRow(tag, Collection.tags.fields),
        target: tag.target || (tag.scope === Tag.enums.scope.collection ? 'collection' : 'stock'),
        source: tag.source || (tag.scope === Tag.enums.scope.stock ? tag.origin : undefined)
      }));
    }

    const collectionTags = (item.collection?.[0]?.tags ?? []).map(tag => ({
      ...normalizeTagRow(tag, Collection.tags.fields),
      target: 'collection'
    }));
    const stockTags = includeStockTags.value
      ? (item[Collection.stockTags.table] ?? []).map(tag => ({
        ...normalizeTagRow(tag, Collection.stockTags.fields),
        target: 'stock'
      }))
      : [];

    return [...stockTags, ...collectionTags];
  };

  const stagedTagsByAppId = computed(() => {
    const map = new Map();
    for (const tag of props.tagEditing?.stagedTags ?? []) {
      const list = map.get(tag.appId);
      const entry = { ...tag, target: tag.target || 'collection' };
      if (list) {
        list.push(entry);
      } else {
        map.set(tag.appId, [entry]);
      }
    }

    return map;
  });

  const getTags = (item) => {
    const baseTags = item._baseTags ?? buildBaseTags(item);
    const stagedForItem = stagedTagsByAppId.value.get(item.id);
    if (!stagedForItem?.length) {
      return baseTags;
    }

    const touchedKeys = new Set(stagedForItem.map(tag => `${tag.target}:${tag.tagId}`));
    const mapped = baseTags.filter(tag => !touchedKeys.has(`${tag.target || 'collection'}:${tag.tagId}`));

    for (const staged of stagedForItem) {
      if (staged.remove) {
        continue;
      }

      const columns = staged.slug && staged.value !== undefined
        ? Collection.fromDB(Tag.toTypedColumns(staged.slug, staged.value, { isRollup: staged.target === 'stock' }), Collection.tags.fields)
        : {};
      mapped.push({
        tagId: staged.tagId,
        slug: staged.slug,
        target: staged.target,
        source: staged.target === 'stock' ? Tag.enums.stockSource.manual : undefined,
        private: Boolean(staged.private),
        ...columns,
        staged: true
      });
    }

    return mapped;
  };

  const isOwner = item => Boolean(props.tagEditing) || item.collection?.[0]?.[Collection.fields.userId] === user.value?.id;

  const tagDialog = useTemplateRef('tagDialog');
  const tagDialogApps = ref([]);
  const tagDialogTag = ref(null);
  const tagDialogCollectionType = ref(null);
  const tagDialogOwnerId = ref(null);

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
    tagDialogCollectionType.value = props.collectionType ?? item.collection?.[0]?.[Collection.fields.type] ?? null;
    tagDialogOwnerId.value = props.collectionOwnerId || item.collection?.[0]?.[Collection.fields.userId] || user.value?.id || null;

    nextTick(() => tagDialog.value?.open());
  };

  const selectedIds = computed(() => new Set((selected.value || []).map(v => Number(v.id ?? v))));
  const mandatoryIds = computed(() => new Set((mandatory.value || []).map(v => Number(v.id ?? v))));
  const isSelected = id => selectedIds.value.has(Number(id));
  const isMandatory = id => mandatoryIds.value.has(Number(id));

  // workaround for mandatory items not always being removed from selected (e.g. through using selectAll)
  watch(() => selected.value, () => {
    if (!mandatory.value.length) {
      return;
    }

    const next = mandatory.value.filter(item => selectedIds.value.has(Number(item.id)));
    if (next.length !== mandatory.value.length) {
      mandatory.value = next;
    }
  });

  const select = (item) => {
    if (!props.showSelect) {
      return;
    }

    const id = Number(item.id);
    const selectedItem = isSelected(id);
    const mandatoryItem = isMandatory(id);

    // toggle between selected and unselected (mandatory stays locked)
    if (props.noMandatory) {
      // if the item is selected and not mandatory, remove it from selected
      if (selectedItem && !mandatoryItem) {
        selected.value.splice(selected.value.findIndex(v => Number(v.id) === id), 1);
        // if the item is not selected, add it to selected (only if not max selection)
      } else if (!selectedItem) {
        if (props.maxSelection && selected.value.length >= props.maxSelection) {
          return;
        }

        selected.value.push(item);
      }
      // cycle through selected, mandatory and unselected
    } else {
      // if the item is selected and not mandatory, remove it from selected
      if (!selectedItem) {
        if (mandatoryItem) {
          mandatory.value.splice(mandatory.value.findIndex(v => Number(v.id) === id), 1);
        }
        if (props.maxSelection !== null && selected.value.length >= props.maxSelection) {
          return;
        }

        selected.value.push(item);
      } else if (mandatoryItem) {
        selected.value.splice(selected.value.findIndex(v => Number(v.id) === id), 1);
        mandatory.value.splice(mandatory.value.findIndex(v => Number(v.id) === id), 1);
      } else {
        mandatory.value.push(item);
      }
    }

    // workaround for selection visuals not re-rendering
    selected.value = [...selected.value];
  };

  const getCollectionColors = (item) => {
    const library = inLibrary(item.id);
    const wishlist = inWishlist(item.id);
    const tradelist = inTradelist(item.id);

    if (tradelist && wishlist) {
      return { row: '128, 0, 128', text: library ? null : 'purple' };
    }
    if (library && wishlist) {
      return { row: 'var(--v-theme-warning)', text: 'warning' };
    }
    if (tradelist) {
      return { row: `var(--v-theme-${Collection.colors.tradelist})`, text: Collection.colors.tradelist };
    }
    if (library) {
      return { row: `var(--v-theme-${Collection.colors.library})`, text: Collection.colors.library };
    }
    if (wishlist) {
      return { row: `var(--v-theme-${Collection.colors.wishlist})`, text: Collection.colors.wishlist };
    }

    return {};
  };

  const getCollectionTextClass = (item) => {
    const { text } = getCollectionColors(item);
    return ['text-decoration-none', 'text-primary', text && `text-${text}`];
  };

  const getRowProps = (item) => {
    const { row } = getCollectionColors(item);
    return {
      class: {
        'v-data-table__tr position-relative app-row': true,
        'app-row--highlighted': Boolean(row),
        'in-blacklist': inBlacklist(item.id)
      },
      style: row ? { '--app-row-color': row } : undefined
    };
  };

  const appLinksKey = computed(() => JSON.stringify(preferences.value?.appLinks || DEFAULT_APP_LINKS));
  const tagEditingKey = computed(() => {
    const stagedTags = props.tagEditing?.stagedTags;
    if (!stagedTags?.length) {
      return '';
    }

    return stagedTags
      .map(tag => `${tag.appId}:${tag.target}:${tag.tagId}:${tag.remove}:${tag.private}:${JSON.stringify(tag.value ?? null)}`)
      .join('|');
  });

  // Primitive dependency list lets v-memo skip rows whose selection and displayed state are unchanged.
  const getRowMemoDeps = item => [
    item,
    isSelected(item.id),
    isMandatory(item.id),
    collectionsRevision.value,
    headersKey.value,
    appLinksKey.value,
    tagEditingKey.value,
    Boolean(props.tagEditing),
    user.value?.id || '',
    props.simple,
    props.showSelect,
    props.noMandatory
  ];

  // Grouped so Volar's unused check sees the helpers referenced by the v-memo row binding.
  const rowTemplate = {
    props: getRowProps,
    memoDeps: getRowMemoDeps
  };

  const getCollectionSelect = (allowIncludeApps = Boolean(props.includeApps?.length), includeStock = false) => `*,
    collection:${Collection.apps.table}${allowIncludeApps ? '' : '!inner'}(
      ${Collection.apps.fields.collectionId},
      ${Collection.apps.fields.appId},
      ${Collection.apps.fields.addedAt},
      tags:${Collection.tags.table}(
        ${Collection.tags.fields.collectionId},
        ${Collection.tags.fields.appId},
        ${Collection.tags.fields.tagId},
        ${Collection.tags.fields.valueNumber},
        ${Collection.tags.fields.valueDate},
        ${Collection.tags.fields.valueText},
        ${Collection.tags.fields.valueTexts},
        ${Collection.tags.fields.private},
        ${Collection.tags.fields.updatedAt},
        ${Collection.tags.fields.createdAt}
      ),
      ...${Collection.table}(
        ${Collection.fields.type},
        ${Collection.fields.userId}
      )
    )${includeStock ? `,
    stock_tags:${Collection.stockTags.table}(
      ${Collection.stockTags.fields.userId},
      ${Collection.stockTags.fields.appId},
      ${Collection.stockTags.fields.tagId},
      ${Collection.stockTags.fields.private},
      ${Collection.stockTags.fields.source},
      ${Collection.stockTags.fields.valueNumber},
      ${Collection.stockTags.fields.valueDate},
      ${Collection.stockTags.fields.valueText},
      ${Collection.stockTags.fields.valueTexts},
      ${Collection.stockTags.fields.updatedAt}
    )` : ''}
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

  const normalizeTagFilters = (tagFilters = []) => (tagFilters || [])
    .filter(filter => filter?.slug && filter?.op)
    .map((filter) => {
      let value = filter.value;
      if (value instanceof Date) {
        value = Tag.toDateString(value);
      } else if (Array.isArray(value)) {
        value = value.map(item => (item instanceof Date ? Tag.toDateString(item) : item));
      }

      const normalized = { slug: filter.slug, op: filter.op };
      if (value !== undefined && value !== null && !(Array.isArray(value) && value.length === 0)) {
        normalized.value = value;
      }

      return normalized;
    });

  const getRpcSort = (sortValues) => {
    const primary = sortValues?.[0];
    if (!primary?.key) {
      return null;
    }

    const sortOrder = primary.order === 'desc' ? 'desc' : 'asc';
    if (primary.key === Collection.apps.fields.addedAt) {
      return { sortBy: Collection.apps.fields.addedAt, sortOrder };
    }
    if (primary.key === 'quantity' || TAG_APP_FIELDS.includes(primary.key)) {
      return { sortBy: `tag:${primary.key}`, sortOrder };
    }

    return null;
  };

  const queryGetter = async (selectedOnly, activeFilters, sortValues = []) => {
    const collectionFilterConstraints = resolveCollectionFilterConstraints(activeFilters);
    const selectedAppIds = selectedOnly ? selected.value.map(({ id }) => id) : null;
    let onlyAppIds = null;

    if (props.onlyApps && selectedOnly) {
      const allowedAppIds = new Set(props.onlyApps);
      onlyAppIds = selectedAppIds.filter(id => allowedAppIds.has(id));
    } else if (selectedOnly) {
      onlyAppIds = selectedAppIds;
    } else if (props.onlyApps) {
      onlyAppIds = props.onlyApps;
    }

    const excludeAppIds = props.excludeApps?.length ? props.excludeApps : null;
    const includeAppIds = props.includeApps?.length ? props.includeApps : null;

    if (collectionFilterConstraints || onlyAppIds !== null || Boolean(excludeAppIds?.length) || Boolean(includeAppIds?.length)) {
      const baseOnlyCollectionIds = collectionFilterConstraints?.baseOnlyCollectionIds || [];
      const filterOnlyCollectionIds = collectionFilterConstraints?.filterOnlyCollectionIds || [];
      const excludeCollectionIds = collectionFilterConstraints?.excludeCollectionIds || [];
      const hasBaseCollections = baseOnlyCollectionIds.length > 0;
      const anyCollections = filterOnlyCollectionIds.length > 0
        ? collectionFilterConstraints.anyCollections
        : true;

      const vaultSelect = getVaultSelect();
      let select = vaultSelect ? `*,\n${vaultSelect}` : '*';

      if (hasBaseCollections) {
        select = `${getCollectionSelect(Boolean(includeAppIds?.length), includeStockTags.value)}${vaultSelect ? `,\n${vaultSelect}` : ''}`;
      }

      const tagFilters = hasBaseCollections ? normalizeTagFilters(activeFilters?.tags) : [];
      const rpcSort = hasBaseCollections ? getRpcSort(sortValues) : null;

      let query = Collection.getCollectionFilteredApps(supabase, {
        baseCollectionIds: hasBaseCollections ? baseOnlyCollectionIds : null,
        onlyCollectionIds: filterOnlyCollectionIds.length ? filterOnlyCollectionIds : null,
        excludeCollectionIds: excludeCollectionIds.length ? excludeCollectionIds : null,
        anyCollections,
        includeAppIds: hasBaseCollections ? includeAppIds : null,
        excludeAppIds,
        onlyAppIds,
        tagFilters: tagFilters.length ? tagFilters : null,
        sortBy: rpcSort?.sortBy || null,
        sortOrder: rpcSort?.sortOrder || 'asc'
      }).select(select);

      // Keep embedded collection tags scoped to the base collection context when provided.
      if (hasBaseCollections) {
        query = query.in(`collection.${Collection.apps.fields.collectionId}`, baseOnlyCollectionIds);
      }

      if (hasBaseCollections && excludeCollectionIds.length > 0) {
        query = query.not(`collection.${Collection.apps.fields.collectionId}`, 'in', `(${excludeCollectionIds.join(',')})`);
      }

      if (hasBaseCollections && includeStockTags.value) {
        query = query.eq(`${Collection.stockTags.table}.${Collection.stockTags.fields.userId}`, ownerId.value);
      }

      if (props.onlyParents?.length) {
        query = query.in(App.fields.parentId, props.onlyParents);
      }

      query = applyVaultFilters(query);

      return { query, sortApplied: Boolean(rpcSort) };
    }

    let query;

    if (props.onlyVaultUnsent || props.onlyVaultSent || props.onlyVaultReceived) {
      query = supabase
        .from(App.table)
        .select(`*,
          ${getVaultSelect()}
        `);
      query = applyVaultFilters(query);
    } else {
      query = supabase
        .from(App.table)
        .select('*');

      if (props.onlyParents?.length) {
        query = query.in(App.fields.parentId, props.onlyParents);
      }
    }

    return { query, sortApplied: false };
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
  const isVisibleAppField = (field) => {
    if (VIRTUAL_APP_FIELDS.includes(field)) {
      if (!hasCollectionContext.value) {
        return false;
      }

      return field !== 'quantity' || props.collectionType === Collection.enums.type.tradelist;
    }

    if (TAG_APP_FIELDS.includes(field)) {
      return hasCollectionContext.value && tagDefinitionSlugs.value.has(field);
    }

    return true;
  };
  const visibleAppFields = computed(() => visibleAppColumnKeys.value
    .map(getAppFieldProperty)
    .filter(isVisibleAppField));

  const mapAppItem = (item) => {
    if (!item) {
      return item;
    }

    const stockTable = Collection.stockTags.table;
    const stockFields = Collection.stockTags.fields;
    const addedAtField = Collection.apps.fields.addedAt;

    const collection = (item.collection ?? []).map(entry => ({
      ...entry,
      tags: (entry.tags ?? []).map(tag => normalizeTagRow(tag, Collection.tags.fields))
    }));
    const stockTags = (item[stockTable] ?? [])
      .map(tag => normalizeTagRow(tag, stockFields))
      .filter(tag => String(tag.userId) === String(ownerId.value));
    const quantityTag = includeStockTags.value ? stockTags.find(tag => tag.slug === 'quantity') : null;
    const quantity = quantityTag?.valueNumber != null && Number.isFinite(Number(quantityTag.valueNumber))
      ? Number(quantityTag.valueNumber)
      : null;

    const mapped = {
      ...item,
      collection,
      [stockTable]: stockTags,
      [addedAtField]: collection[0]?.[addedAtField] ?? item[addedAtField] ?? null,
      quantity
    };
    const baseTags = buildBaseTags(mapped);
    mapped._baseTags = baseTags;

    for (const field of TAG_APP_FIELDS) {
      const match = baseTags.find(tag => tag.slug === field);
      mapped[field] = match ? Tag.resolveValue(match, tagsStore.resolveTag(field) || field) : null;
    }

    return mapped;
  };

  const formatTagColumnValue = (slug, value) => {
    const display = Tag.formatDisplay(slug, value);
    if (display.chipText) {
      return display.chipText;
    }

    if (typeof value === 'number') {
      return Tag.formatNumber(value);
    }

    return Array.isArray(value) ? value.join(', ') : String(value ?? '');
  };

  // Create headers based on visible app properties
  const headers = computed(() => ([
    ...visibleAppFields.value.map(field => ({
      title: getAppFieldLabel(field),
      key: getAppColumn(field).key,
      sortable: true
    })),
    {
      title: 'Links',
      align: 'end',
      key: 'links',
      sortable: false,
      headerProps: { class: 'app-links-cell app-links-header' }
    }
  ]));

  const headersKey = computed(() => headers.value.map(header => header.key).join('|'));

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

  const defaultTradelistQuickFilters = [
    { title: Tag.labels.curator, value: { tags: [{ slug: Tag.enums.slug.curator, op: 'has' }] } },
    { title: Tag.labels.expiry, value: { tags: [{ slug: Tag.enums.slug.expiry, op: 'has' }] } },
    { title: Tag.labels.note, value: { tags: [{ slug: Tag.enums.slug.note, op: 'has' }] } }
  ];

  const resolvedQuickFilters = computed(() => {
    if (props.quickFilters.length) {
      return props.quickFilters;
    }

    return props.collectionType === Collection.enums.type.tradelist ? defaultTradelistQuickFilters : [];
  });

  // Determine which table component to use based on the presence of items
  const component = computed(() =>
    Array.isArray(props.items) ? VDataTable : TableData
  );

  // Match selections by AppID because selected model entries can differ from fetched rows (e.g. embedded collection fields).
  const compareAppSelection = (a, b) => {
    if (a === b) {
      return true;
    }

    const aId = typeof a === 'object' ? a?.id : a;
    const bId = typeof b === 'object' ? b?.id : b;
    return aId != null && bId != null && String(aId) === String(bId);
  };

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
      hideDefaultBody: true,
      valueComparator: compareAppSelection
    };

    if (Array.isArray(props.items)) {
      // Regular table
      return {
        ...baseProps,
        items: [...props.items].map(item => mapAppItem({
          ...App.toDB(item),
          snapshot: {
            ...item.snapshot,
            app: App.toDB(item.snapshot?.app)
          },
          collection: item.collection,
          stock_tags: item.stock_tags,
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
        mapItem: mapAppItem,
        quickFilters: resolvedQuickFilters.value,
        defaultSortBy: props.defaultSortBy,
        filtersInUrl: props.filtersInUrl,
        tagContext: props.collectionType,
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
      rows = props.items.map(item => mapAppItem({
        ...App.toDB(item),
        snapshot: item.snapshot
          ? { ...item.snapshot, app: App.toDB(item.snapshot.app) }
          : undefined,
        collection: item.collection,
        stock_tags: item.stock_tags,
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
      columns: visibleAppFields.value.map(field => getAppColumn(field).key),
      state,
      fieldFilters: filters.value,
      collectionFilters: masterCollectionOptions.value,
      tagContext: props.collectionType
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
    :row-props="({ item }) => getRowProps(item)"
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
        <!-- eslint-disable vue/no-useless-template-attributes -->
        <template
          v-for="item in rowItems"
          :key="item.id"
          v-memo="rowTemplate.memoDeps(item)"
        >
          <tr
            v-ripple
            v-bind="rowTemplate.props(item)"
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
                <div :class="getCollectionTextClass(item)">
                  <v-list-item-title
                    v-tooltip:top="item[App.fields.title] || `Unknown App ${item.id}`"
                    class="font-weight-bold"
                  >
                    <nuxt-link
                      :class="getCollectionTextClass(item)"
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

              <!-- Added date virtual column -->
              <template v-else-if="header.key === Collection.apps.fields.addedAt">
                <rich-date
                  v-if="item[Collection.apps.fields.addedAt]"
                  :date="item[Collection.apps.fields.addedAt]"
                  icon
                />
                <span
                  v-else
                  class="text-disabled font-italic"
                >
                  Unknown
                </span>
              </template>

              <!-- Quantity virtual column -->
              <template v-else-if="header.key === Tag.enums.slug.quantity">
                <template v-if="item[Tag.enums.slug.quantity] !== null && item[Tag.enums.slug.quantity] !== undefined">
                  <h2>{{ formatNumber(item[Tag.enums.slug.quantity]) }}</h2>
                </template>
                <span
                  v-else
                  class="text-disabled font-italic"
                >
                  Unknown
                </span>
              </template>

              <!-- Tag-backed columns -->
              <template v-else-if="TAG_APP_FIELDS.includes(header.key)">
                <span v-if="item[header.key] !== null && item[header.key] !== undefined">
                  {{ formatTagColumnValue(header.key, item[header.key]) }}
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

            <app-tag-chips
              v-if="isOwner(item) || getTags(item).length"
              class="app-tags"
              hover-add
              :link="isOwner(item)"
              :show-add="isOwner(item)"
              :tags="getTags(item)"
              @add="openTagDialog(item)"
              @tag-click="tag => openTagDialog(item, tag)"
            />

            <nuxt-link
              v-if="!showSelect"
              class="row-link"
              :to="`/app/${item.id}`"
            />
          </tr>
        </template>
        <!-- eslint-enable vue/no-useless-template-attributes -->
      </tbody>
    </template>
  </component>
  <dialog-tag
    ref="tagDialog"
    :apps="tagDialogApps"
    :collection-type="tagDialogCollectionType"
    :defer="Boolean(tagEditing?.defer)"
    :owner-id="tagDialogOwnerId"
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
      padding: 0;
      pointer-events: none;
    }

    .app-row:hover :deep(.app-tag-chips__add),
    .app-row:focus-within :deep(.app-tag-chips__add) {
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

      &.app-row--highlighted {
        background-color: rgba(var(--app-row-color), 0.2);

        > .app-links-cell {
          --app-links-cell-bg: color-mix(in srgb, rgb(var(--app-row-color)) 20%, rgb(var(--v-theme-surface)));
        }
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
