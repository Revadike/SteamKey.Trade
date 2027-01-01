const DEFAULT_TAG_STYLE = Object.freeze({ color: 'grey', icon: 'mdi-tag' });
const CACHE_VERSION = 3;

/**
 * Store for tags
 *
 * @type {StoreDefinition<"tags", {
 *   metadata: null | Object,
 *   slugToId: null | Object,
 *   refreshedAt: null | number,
 *   cacheVersion: null | number
 * }>}
 */
export const useTagsStore = defineStore('tags', () => {
  const metadata = ref(null);
  const slugToId = ref(null);
  const refreshedAt = ref(null);
  const cacheVersion = ref(null);

  const setFromRecords = (records) => {
    const { Tag } = useORM();
    const metadataObj = {};
    const slugToIdObj = {};

    records.forEach((record) => {
      const definition = Tag.getBySlug(record.slug) || {};
      const color = record.color || definition.color || DEFAULT_TAG_STYLE.color;
      const icon = record.icon || definition.icon || DEFAULT_TAG_STYLE.icon;
      const recordTypes = record.types ?? definition.types ?? [];
      const title = record.title || definition.title || 'Tag';

      metadataObj[record.id] = {
        id: record.id,
        slug: record.slug || definition.slug,
        title,
        types: recordTypes,
        color,
        icon,
        valueType: record.valueType || definition.valueType || 'text',
        scope: record.scope || definition.scope || 'collection',
        defaultPrivate: record.defaultPrivate ?? definition.defaultPrivate ?? false,
        sortOrder: record.sortOrder ?? definition.sortOrder ?? 0,
        description: definition.description || '',
        options: definition.options || null,
        suggestions: definition.suggestions || null
      };

      if (record.slug) {
        slugToIdObj[record.slug] = record.id;
      }
    });

    metadata.value = markRaw(metadataObj);
    slugToId.value = markRaw(slugToIdObj);
  };

  const getById = tagId => metadata.value?.[tagId] ?? null;

  const getBySlug = (slug) => {
    const id = slugToId.value?.[slug];
    return id == null ? null : getById(id);
  };

  const getIdBySlug = slug => slugToId.value?.[slug] ?? null;

  /**
   * Resolve canonical tag metadata from a tag row, slug, or ID, falling back to
   * the static Tag registry when the store hasn't loaded yet.
   *
   * @param {Object|string|number|null} tag - Tag row, slug, or tag ID.
   * @returns {Object|null} Merged tag metadata or null.
   */
  const resolveTag = (tag) => {
    if (tag == null) {
      return null;
    }

    const { Tag } = useORM();
    const slug = typeof tag === 'string' ? tag : (tag.slug || null);
    const tagId = typeof tag === 'number' ? tag : (tag.tagId ?? tag.id ?? null);

    const bySlug = slug ? getBySlug(slug) : null;
    if (bySlug) {
      return bySlug;
    }

    const byId = tagId != null ? getById(tagId) : null;
    if (byId) {
      return byId;
    }

    if (slug) {
      const definition = Tag.getBySlug(slug);
      if (definition) {
        return { id: tagId ?? getIdBySlug(slug), ...definition };
      }
    }

    return null;
  };

  /**
   * Get tag definitions offered in a collection or vault context.
   *
   * @param {string} contextType - Collection or vault type.
   * @param {Object} [options] - Optional scope filter.
   * @param {string} [options.scope] - 'stock' or 'collection'.
   * @returns {Object[]} Sorted tag definitions.
   */
  const getDefinitionsForContext = (contextType, { scope } = {}) => {
    const { Tag } = useORM();
    const stored = Object.values(metadata.value ?? {});
    const source = stored.length > 0 ? stored : Tag.definitions;

    return source
      .filter(tag => (!contextType || tag.types?.includes(contextType)) && (!scope || tag.scope === scope))
      .sort((a, b) => ((a.sortOrder ?? 0) - (b.sortOrder ?? 0)) || a.title.localeCompare(b.title));
  };

  /**
   * Get the color and icon stored for a tag.
   *
   * @param {number} tagId - The ID of the tag.
   * @returns {{ color: string, icon: string }} The tag's color and icon.
   */
  const getStyle = (tagId) => {
    const meta = getById(tagId);
    return meta ? { color: meta.color, icon: meta.icon } : DEFAULT_TAG_STYLE;
  };

  /**
   * Get the display title of a tag.
   *
   * @param {Object} tag - Tag row, slug, or ID.
   * @returns {string} The tag title.
   */
  const getLabel = tag => resolveTag(tag)?.title || 'Tag';

  /**
   * Refresh tags if they are not yet set or older than 24 hours.
   *
   * @returns {Promise<void>}
   */
  const refreshTags = async () => {
    // Refresh tags if they are not set or if they are older than 24 hours
    if (
      cacheVersion.value === CACHE_VERSION
      && Object.keys(metadata.value || {}).length
      && refreshedAt.value
      && Date.now() - refreshedAt.value < 24 * 60 * 60 * 1000
    ) {
      return;
    }

    const supabase = useSupabaseClient();
    const { Tag } = useORM();
    try {
      const data = await Tag.getAll(supabase);
      setFromRecords(data);
      cacheVersion.value = CACHE_VERSION;
      refreshedAt.value = Date.now();
    } catch (error) {
      console.error(error);
    }
  };

  const reset = () => {
    metadata.value = null;
    slugToId.value = null;
    refreshedAt.value = null;
    cacheVersion.value = null;
  };

  return {
    metadata,
    slugToId,
    refreshedAt,
    cacheVersion,
    setFromRecords,
    getById,
    getBySlug,
    getIdBySlug,
    resolveTag,
    getDefinitionsForContext,
    getStyle,
    getLabel,
    refreshTags,
    reset
  };
}, {
  persist: true
});
