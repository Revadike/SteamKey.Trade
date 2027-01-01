import { slugify } from '~/assets/js/format';

const PREVIEW_ROW_LIMIT = 10;
const MAX_SAVED_FORMATS = 50;
const MAX_PRESET_NAME_LENGTH = 60;
const FILTER_RELOAD_DELAY = 250;

const filtersSignature = filters => JSON.stringify(filters);

/**
 * State and actions for the collection export dialog.
 *
 * @param {Object} params
 * @param {Function} params.getExportData - Loads rows, columns, filters, and table state.
 * @param {Function} params.getCollectionTitle - Returns the current collection title.
 * @returns {Object}
 */
export const useCollectionExport = ({ getExportData, getCollectionTitle }) => {
  const { getAppColumn } = useAppTable();
  const {
    EXPORT_FORMATS,
    EXPORT_OPTION_CHOICES,
    copyTextToClipboard,
    createDefaultExportConfig,
    getAvailableExportTokens,
    getExportFormat,
    normalizeExportOptions,
    renderExport
  } = useExport();
  const { downloadTextFile } = useDownload();
  const { createEmptyFilters, isFilterComplete, isTagFilterComplete, normalizeFilters } = useFilters();

  const normalizeConfig = (source = {}) => {
    const defaults = createDefaultExportConfig(source.format);
    return {
      format: defaults.format,
      template: typeof source.template === 'string' ? source.template : defaults.template,
      headerText: typeof source.headerText === 'string' ? source.headerText : '',
      footerText: typeof source.footerText === 'string' ? source.footerText : '',
      options: normalizeExportOptions({ ...defaults.options, ...source.options })
    };
  };

  const normalizePreset = (preset) => {
    if (!preset || typeof preset !== 'object' || !preset.id || !preset.name) {
      return null;
    }

    const format = getExportFormat(preset.format);
    if (format.id !== preset.format) {
      return null;
    }

    return {
      id: String(preset.id),
      name: String(preset.name).slice(0, MAX_PRESET_NAME_LENGTH),
      ...normalizeConfig(preset)
    };
  };

  const snackbarStore = useSnackbarStore();
  const { User } = useORM();
  const { user, preferences } = storeToRefs(useAuthStore());
  const { setPreferences } = useAuthStore();

  const loading = ref(false);
  const error = ref(null);
  const progress = ref({ loaded: 0, total: 0 });
  const rows = ref([]);
  const columnKeys = ref([]);
  const filters = ref(createEmptyFilters());
  const fieldFilters = ref([]);
  const collectionFilters = ref(null);
  const tagContext = ref(null);
  const state = ref(null);
  const config = ref(createDefaultExportConfig());
  const selectedPresetId = ref(null);
  const presetName = ref('');

  let abortController = null;
  let filterReloadTimer = null;
  let lastFiltersSignature = '';

  const columns = computed(() => columnKeys.value.map(getAppColumn));

  const savedFormats = computed(() => {
    const stored = preferences.value?.exportFormats;
    if (!Array.isArray(stored)) {
      return [];
    }

    return stored.map(normalizePreset).filter(Boolean);
  });

  const activeFormat = computed(() => getExportFormat(config.value.format));
  const tokens = getAvailableExportTokens();
  const canSaveFormats = computed(() => Boolean(user.value));
  const isCustomSelected = computed(() => Boolean(selectedPresetId.value));
  const loaded = computed(() => Boolean(state.value));

  const renderConfig = computed(() => ({
    ...config.value,
    columns: columns.value
  }));

  const output = computed(() => renderExport(rows.value, renderConfig.value));
  const previewOutput = computed(() => renderExport(
    rows.value.slice(0, PREVIEW_ROW_LIMIT),
    renderConfig.value
  ));
  const previewRowCount = computed(() => Math.min(rows.value.length, PREVIEW_ROW_LIMIT));

  const customColumnItems = computed({
    get: () => config.value.options.customColumns || [],
    set: (items) => {
      config.value.options.customColumns = items;
    }
  });

  const formatItems = computed(() => [
    ...savedFormats.value.map(preset => ({ title: preset.name, value: preset.id })),
    ...EXPORT_FORMATS.map(format => ({ title: format.label, value: format.id }))
  ]);

  const clearFilterReload = () => {
    if (filterReloadTimer) {
      clearTimeout(filterReloadTimer);
      filterReloadTimer = null;
    }
  };

  const loadSnapshot = async ({ reset = false, filters: filterOverride } = {}) => {
    clearFilterReload();

    if (abortController) {
      abortController.abort();
    }

    abortController = new AbortController();
    const signal = abortController.signal;

    if (reset) {
      rows.value = [];
      columnKeys.value = [];
      state.value = null;
      fieldFilters.value = [];
      collectionFilters.value = null;
      tagContext.value = null;
      filters.value = createEmptyFilters();
      lastFiltersSignature = filtersSignature(filters.value);
    }

    loading.value = true;
    error.value = null;
    progress.value = { loaded: 0, total: 0 };

    try {
      if (typeof getExportData !== 'function') {
        throw new Error('Missing export data source');
      }

      const snapshot = await getExportData({
        signal,
        filters: reset ? undefined : (filterOverride ?? filters.value),
        onProgress: (value) => {
          progress.value = {
            loaded: value?.loaded || 0,
            total: value?.total || 0
          };
        }
      });

      if (signal.aborted) {
        return;
      }

      rows.value = snapshot?.rows || [];

      if (reset) {
        const snapshotFieldFilters = snapshot?.fieldFilters || [];
        const includeCollections = Array.isArray(snapshot?.collectionFilters);
        const snapshotTagContext = snapshot?.tagContext ?? null;

        columnKeys.value = [...(snapshot?.columns || [])];
        state.value = snapshot?.state || null;
        fieldFilters.value = snapshotFieldFilters;
        collectionFilters.value = snapshot?.collectionFilters ?? null;
        tagContext.value = snapshotTagContext;
        filters.value = normalizeFilters(snapshot?.state?.filters || createEmptyFilters(), {
          fieldFilters: snapshotFieldFilters,
          includeCollections,
          tagContext: snapshotTagContext
        });
        lastFiltersSignature = filtersSignature(filters.value);
      }
    } catch (err) {
      if (err?.name === 'AbortError' || signal.aborted) {
        return;
      }

      console.error(err);
      error.value = 'Failed to load collection apps for export.';

      if (reset) {
        rows.value = [];
        columnKeys.value = [];
        state.value = null;
      }
    } finally {
      if (!signal.aborted) {
        loading.value = false;
      }
    }
  };

  const initialize = () => loadSnapshot({ reset: true });
  const reloadRows = () => loadSnapshot({ reset: false, filters: filters.value });
  const retry = () => (state.value ? reloadRows() : initialize());

  const cancelLoad = () => {
    clearFilterReload();
    abortController?.abort();
    abortController = null;
    loading.value = false;
  };

  watch(filters, () => {
    if (!state.value) {
      return;
    }

    if (filters.value?.fields?.some(filter => !isFilterComplete(filter))) {
      return;
    }

    if (filters.value?.tags?.some(filter => !isTagFilterComplete(filter))) {
      return;
    }

    const signature = filtersSignature(filters.value);
    if (signature === lastFiltersSignature) {
      return;
    }

    lastFiltersSignature = signature;
    clearFilterReload();
    filterReloadTimer = setTimeout(() => {
      filterReloadTimer = null;
      if (state.value) {
        reloadRows();
      }
    }, FILTER_RELOAD_DELAY);
  }, { deep: true });

  const applyFormat = (formatId) => {
    const defaults = createDefaultExportConfig(formatId);
    selectedPresetId.value = null;
    presetName.value = '';
    config.value = {
      ...config.value,
      format: defaults.format,
      template: defaults.template
    };
  };

  const applyPreset = (presetId) => {
    if (!presetId) {
      return;
    }

    const preset = savedFormats.value.find(item => item.id === presetId);
    if (!preset) {
      return;
    }

    config.value = normalizeConfig(preset);
    selectedPresetId.value = preset.id;
    presetName.value = preset.name;
  };

  const selectedFormat = computed({
    get: () => selectedPresetId.value || config.value.format,
    set: (value) => {
      if (!value) {
        return;
      }

      if (savedFormats.value.some(preset => preset.id === value)) {
        applyPreset(value);
      } else {
        applyFormat(value);
      }
    }
  });

  const persistFormats = async (formats) => {
    const instance = new User(user.value.id);
    const updatedPreferences = await instance.savePreferences({
      exportFormats: formats
    });
    setPreferences(updatedPreferences);
  };

  const savePreset = async (name) => {
    if (!user.value) {
      snackbarStore.set('warning', 'Sign in to save custom export formats');
      return;
    }

    const trimmedName = `${name ?? presetName.value ?? ''}`.trim().slice(0, MAX_PRESET_NAME_LENGTH);
    if (!trimmedName) {
      snackbarStore.set('warning', 'Enter a name for this export format');
      return;
    }

    const existingPreset = selectedPresetId.value
      ? savedFormats.value.find(preset => preset.id === selectedPresetId.value)
      : null;

    if (!existingPreset && savedFormats.value.length >= MAX_SAVED_FORMATS) {
      snackbarStore.set('warning', `You can save up to ${MAX_SAVED_FORMATS} custom export formats`);
      return;
    }

    const duplicateName = savedFormats.value.find(preset => (
      preset.id !== existingPreset?.id
      && preset.name.toLowerCase() === trimmedName.toLowerCase()
    ));

    if (duplicateName) {
      snackbarStore.set('warning', 'A saved format with this name already exists');
      return;
    }

    const preset = {
      id: existingPreset?.id || crypto.randomUUID(),
      name: trimmedName,
      ...normalizeConfig(config.value)
    };

    const nextFormats = existingPreset
      ? savedFormats.value.map(item => (item.id === preset.id ? preset : item))
      : [...savedFormats.value, preset];

    try {
      await persistFormats(nextFormats);
      selectedPresetId.value = preset.id;
      presetName.value = preset.name;
      snackbarStore.set('success', existingPreset ? 'Export format updated' : 'Export format saved');
    } catch (err) {
      console.error(err);
      snackbarStore.set('error', 'Failed to save export format');
    }
  };

  const deletePreset = async () => {
    const presetId = selectedPresetId.value;
    if (!presetId) {
      return;
    }

    const nextFormats = savedFormats.value.filter(preset => preset.id !== presetId);

    try {
      await persistFormats(nextFormats);
      selectedPresetId.value = null;
      presetName.value = '';
      snackbarStore.set('success', 'Export format deleted');
    } catch (err) {
      console.error(err);
      snackbarStore.set('error', 'Failed to delete export format');
    }
  };

  const copyOutput = async () => {
    if (!output.value.text) {
      return;
    }

    try {
      await copyTextToClipboard(output.value.text);
      snackbarStore.set('success', 'Export copied to clipboard');
    } catch (err) {
      console.error(err);
      snackbarStore.set('error', 'Failed to copy export to clipboard');
    }
  };

  const downloadOutput = () => {
    if (!output.value.text) {
      return;
    }

    const title = `${getCollectionTitle?.() || ''}`;
    const baseName = slugify(title) || 'collection';
    const date = new Date().toISOString()
      .slice(0, 10);
    const includeBom = Boolean(activeFormat.value.supportsBom && config.value.options.includeBom);

    downloadTextFile({
      filename: `${baseName}-${date}`,
      extension: output.value.extension,
      text: output.value.text,
      mime: output.value.mime,
      includeBom
    });

    snackbarStore.set('success', 'Export downloaded');
  };

  return {
    loading,
    error,
    progress,
    loaded,
    rows,
    columnKeys,
    filters,
    fieldFilters,
    collectionFilters,
    tagContext,
    config,
    presetName,
    activeFormat,
    formatItems,
    selectedFormat,
    tokens,
    canSaveFormats,
    isCustomSelected,
    customColumnItems,
    output,
    previewOutput,
    previewRowCount,
    optionChoices: EXPORT_OPTION_CHOICES,
    initialize,
    retry,
    cancelLoad,
    savePreset,
    deletePreset,
    copyOutput,
    downloadOutput
  };
};
