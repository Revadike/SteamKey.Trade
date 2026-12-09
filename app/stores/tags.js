const DEFAULT_TAG_STYLE = Object.freeze({ color: 'grey', icon: 'mdi-tag' });

/**
 * Store for tags
 *
 * @type {StoreDefinition<"tags", {
 *   names: null | Object,
 *   types: null | Object,
 *   styles: null | Object,
 *   refreshedAt: null | Date
 * }>}
 */
export const useTagsStore = defineStore('tags', () => {
  const names = ref(null);
  const types = ref(null);
  const styles = ref(null);
  const refreshedAt = ref(null);

  const setNames = (namesList) => {
    names.value = markRaw(namesList);
  };

  const setTypes = (typesList) => {
    types.value = markRaw(typesList);
  };

  const setStyles = (stylesList) => {
    styles.value = markRaw(stylesList);
  };

  const setFromRecords = (records) => {
    const namesObj = {};
    const typesObj = {};
    const stylesObj = {};

    records.forEach((record) => {
      namesObj[record.id] = record.title;
      typesObj[record.id] = record.types ?? [];
      stylesObj[record.id] = {
        color: record.color || DEFAULT_TAG_STYLE.color,
        icon: record.icon || DEFAULT_TAG_STYLE.icon
      };
    });

    setNames(namesObj);
    setTypes(typesObj);
    setStyles(stylesObj);
  };

  /**
   * Get all names (of a specific type)
   *
   * @param {string} typeFilter - The type of tags to get (optional)
   * @returns {Object} - An object mapping tag IDs to names
   */
  const getNames = (typeFilter) => {
    return Object.fromEntries(
      Object.entries(names.value ?? {}).filter(([id]) =>
        !typeFilter || types.value?.[id]?.includes(typeFilter)
      )
    );
  };

  /**
   * Get the color and icon stored for a tag.
   *
   * @param {number} tagId - The ID of the tag
   * @returns {Object} - The tag's color and icon
   */
  const getStyle = tagId => styles.value?.[tagId] ?? DEFAULT_TAG_STYLE;

  /**
   * Format a tag as "Title: value" (or just its title).
   *
   * @param {Object} tag - The tag object with a tagId and optional body
   * @returns {string} - The formatted label
   */
  const getLabel = tag => `${names.value?.[tag?.tagId] ?? 'Tag'}${tag?.body ? `: ${tag.body}` : ''}`;

  /**
   * Refresh tags if they are not yet set or older than 24 hours.
   *
   * @returns {Promise<void>}
   */
  const refreshTags = async () => {
    // Refresh tags if they are not set or if they are older than 24 hours
    if (Object.keys(names.value || {}).length && Object.keys(types.value || {}).length && Object.keys(styles.value || {}).length && refreshedAt.value && Date.now() - refreshedAt.value < 24 * 60 * 60 * 1000) {
      return;
    }

    const supabase = useSupabaseClient();
    try {
      const { data } = await supabase
        .from('tags')
        .select('id, title, types, color, icon');

      if (data) {
        setFromRecords(data);
        refreshedAt.value = Date.now();
      }
    } catch (error) {
      console.error(error);
    }
  };

  const reset = () => {
    names.value = null;
    types.value = null;
    styles.value = null;
  };

  return {
    names,
    types,
    styles,
    refreshedAt,
    setNames,
    setTypes,
    setStyles,
    setFromRecords,
    getNames,
    getStyle,
    getLabel,
    refreshTags,
    reset
  };
}, {
  persist: true
});
