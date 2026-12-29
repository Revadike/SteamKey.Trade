<script setup>
  const props = defineProps({
    collection: {
      type: Object,
      required: true
    },
    getExportData: {
      type: Function,
      required: true
    }
  });

  const { dialog, isOpen, close } = useDialog('dialog');
  const {
    loading,
    error,
    progress,
    loaded,
    rows,
    columnKeys,
    filters,
    fieldFilters,
    collectionFilters,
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
    sortLabels,
    optionChoices,
    initialize,
    retry,
    cancelLoad,
    savePreset,
    deletePreset,
    copyOutput,
    downloadOutput
  } = useCollectionExport({
    getExportData: (...args) => props.getExportData(...args),
    getCollectionTitle: () => props.collection?.title
  });

  watch(isOpen, (open) => {
    if (open) {
      initialize();
    } else {
      cancelLoad();
    }
  });

  watch(() => props.collection?.id, () => {
    if (isOpen.value) {
      initialize();
    }
  });

  onBeforeUnmount(() => {
    cancelLoad();
  });

  const customColumnFields = [{
    key: 'title',
    label: 'Column title',
    cols: 4
  }, {
    key: 'template',
    label: 'Cell template',
    cols: 7,
    placeholder: '{title}',
    tokenSeparator: '',
    tokens
  }];
  const createCustomColumn = () => ({ title: '', template: '' });
  const isValidCustomColumn = item => Boolean(item.title?.trim() && item.template?.trim());

  const progressPercentage = computed(() => {
    if (!progress.value.total) {
      return 0;
    }

    return Math.min(100, Math.round((progress.value.loaded / progress.value.total) * 100));
  });

  const progressLabel = computed(() => {
    if (!progress.value.total) {
      return `Loading ${progress.value.loaded} apps...`;
    }

    return `Loading ${progress.value.loaded} of ${progress.value.total} apps...`;
  });

  const canExport = computed(() => !loading.value
    && !error.value
    && rows.value.length > 0
    && Boolean(output.value.text));

  const appendToken = (token) => {
    const current = config.value.template || '';
    const separator = current && !/\s$/.test(current) ? ' ' : '';
    config.value.template = `${current}${separator}{${token}}`;
  };

  const unknownTokenLabel = computed(() => output.value.unknownTokens
    .map(token => `{${token}}`)
    .join(', '));

  const formatSize = (charCount) => {
    if (charCount < 1000) {
      return `${charCount} chars`;
    }

    const kb = charCount / 1024;
    return kb >= 1024 ? `${(kb / 1024).toFixed(1)} MB` : `${kb.toFixed(1)} KB`;
  };
</script>

<template>
  <s-dialog
    ref="dialog"
    max-width="1280"
  >
    <template #activator="attrs">
      <slot
        name="activator"
        v-bind="attrs"
      />
    </template>

    <v-card
      class="export-card"
      :loading="loading"
    >
      <template #loader="{ isActive }">
        <v-progress-linear
          :active="isActive"
          color="primary"
          height="4"
          :indeterminate="!progress.total"
          :model-value="progressPercentage"
        />
      </template>
      <v-card-title class="d-flex align-center ga-2">
        <v-icon
          icon="mdi-export"
          size="24"
        />
        <span class="text-truncate">Export {{ collection.title }}</span>
      </v-card-title>

      <v-divider />

      <v-card-text class="export-card__body">
        <div
          v-if="!loaded && loading"
          class="py-10 text-center text-body-2"
        >
          {{ progressLabel }}
        </div>

        <v-alert
          v-else-if="error"
          density="compact"
          type="error"
          variant="tonal"
        >
          {{ error }}
          <template #append>
            <v-btn
              size="small"
              variant="text"
              @click="retry"
            >
              Retry
            </v-btn>
          </template>
        </v-alert>

        <div
          v-else-if="loaded"
          class="export-layout"
        >
          <div class="export-options">
            <s-panel
              body-class="pa-3 d-flex flex-column ga-3"
              icon="mdi-file-export-outline"
              title="Format"
            >
              <div class="d-flex flex-column ga-1">
                <v-select
                  v-model="selectedFormat"
                  autocomplete="off"
                  density="compact"
                  hide-details
                  item-title="title"
                  item-value="value"
                  :items="formatItems"
                  label="Format"
                  :prepend-inner-icon="activeFormat.icon"
                  variant="filled"
                />
                <div class="text-caption text-medium-emphasis">
                  {{ activeFormat.description }}
                </div>
              </div>

              <v-text-field
                v-if="canSaveFormats"
                v-model="presetName"
                autocomplete="off"
                density="compact"
                hide-details
                label="Format name"
                :maxlength="60"
                placeholder="e.g. My tradelist"
                variant="filled"
              >
                <template #append-inner>
                  <v-btn
                    v-tooltip:top="isCustomSelected ? 'Update format' : 'Save format'"
                    :aria-label="isCustomSelected ? 'Update format' : 'Save format'"
                    color="primary"
                    density="compact"
                    :disabled="!presetName.trim()"
                    icon="mdi-content-save"
                    variant="text"
                    @click="savePreset(presetName)"
                  />
                  <v-btn
                    v-if="isCustomSelected"
                    v-tooltip:top="'Delete format'"
                    aria-label="Delete format"
                    color="error"
                    density="compact"
                    icon="mdi-delete"
                    variant="text"
                    @click="deletePreset"
                  />
                </template>
              </v-text-field>
            </s-panel>

            <template v-if="activeFormat.kind === 'template'">
              <s-panel
                body-class="pa-3 d-flex flex-column ga-3"
                icon="mdi-code-braces"
                title="Row template"
              >
                <template #actions>
                  <v-text-field
                    v-if="config.options.singleLine"
                    v-model="config.options.singleLineDelimiter"
                    v-tooltip:top="'Text placed between rows'"
                    aria-label="Delimiter"
                    class="export-delimiter"
                    density="compact"
                    hide-details
                    label="Delimiter"
                    single-line
                    variant="filled"
                  />
                  <v-switch
                    v-model="config.options.singleLine"
                    v-tooltip:top="'Join rows on a single line instead of one row per line.'"
                    color="primary"
                    density="compact"
                    hide-details
                    label="Single line"
                  />
                </template>
                <v-textarea
                  v-model="config.template"
                  auto-grow
                  density="compact"
                  hide-details
                  label="Row template"
                  placeholder="{title}"
                  rows="1"
                  variant="filled"
                />
                <div class="d-flex flex-wrap align-center ga-2">
                  <input-token-menu
                    icon="mdi-code-braces"
                    label="Insert token"
                    :tokens="tokens"
                    @insert="appendToken"
                  />
                  <span class="text-caption text-medium-emphasis">
                    Click a token to append it to the row template.
                  </span>
                </div>
                <v-alert
                  v-if="output.unknownTokens.length"
                  density="compact"
                  type="warning"
                  variant="tonal"
                >
                  Unknown tokens: {{ unknownTokenLabel }}
                </v-alert>
              </s-panel>
            </template>

            <template v-else>
              <s-panel
                body-class="pa-3 d-flex flex-column ga-3"
                icon="mdi-view-column-outline"
                title="Columns"
              >
                <input-app-columns
                  v-model="columnKeys"
                  label="Add column"
                />
              </s-panel>

              <s-panel
                body-class="pa-3 d-flex flex-column ga-3"
                icon="mdi-table-column-plus-after"
                title="Custom columns"
              >
                <input-item-list
                  v-model="customColumnItems"
                  :create-item="createCustomColumn"
                  :fields="customColumnFields"
                  :validate="isValidCustomColumn"
                />
              </s-panel>
            </template>

            <s-panel
              body-class="pa-0"
              icon="mdi-tune-variant"
              title="Options"
            >
              <v-expansion-panels
                density="compact"
                variant="accordion"
              >
                <v-expansion-panel
                  v-if="activeFormat.allowsFreeformHeader"
                  title="Header and footer"
                >
                  <v-expansion-panel-text>
                    <div class="d-flex flex-column ga-3">
                      <v-textarea
                        v-model="config.headerText"
                        auto-grow
                        density="compact"
                        hide-details
                        label="Header text"
                        rows="1"
                        variant="filled"
                      />
                      <v-textarea
                        v-model="config.footerText"
                        auto-grow
                        density="compact"
                        hide-details
                        label="Footer text"
                        rows="1"
                        variant="filled"
                      />
                    </div>
                  </v-expansion-panel-text>
                </v-expansion-panel>

                <v-expansion-panel title="Formatting options">
                  <v-expansion-panel-text>
                    <div class="d-flex flex-column ga-3">
                      <v-select
                        v-if="activeFormat.supportsHeaderOption"
                        v-model="config.options.includeHeader"
                        density="compact"
                        hide-details
                        item-title="title"
                        item-value="value"
                        :items="[{ title: 'Include header row', value: true }, { title: 'No header row', value: false }]"
                        label="Header"
                        variant="filled"
                      />
                      <v-select
                        v-if="activeFormat.supportsDelimiter"
                        v-model="config.options.delimiter"
                        density="compact"
                        hide-details
                        item-title="title"
                        item-value="value"
                        :items="optionChoices.delimiter"
                        label="Delimiter"
                        variant="filled"
                      />
                      <v-switch
                        v-if="activeFormat.supportsBom"
                        v-model="config.options.includeBom"
                        color="primary"
                        density="compact"
                        hide-details
                        label="Add UTF-8 BOM when downloading (Excel)"
                      />
                      <v-switch
                        v-if="activeFormat.supportsPrettyJson"
                        v-model="config.options.prettyJson"
                        color="primary"
                        density="compact"
                        hide-details
                        label="Pretty-print JSON"
                      />
                      <v-select
                        v-if="activeFormat.id !== 'json'"
                        v-model="config.options.emptyValue"
                        density="compact"
                        hide-details
                        item-title="title"
                        item-value="value"
                        :items="optionChoices.emptyValue"
                        label="Empty values"
                        variant="filled"
                      />
                      <template v-if="activeFormat.id !== 'json'">
                        <v-select
                          v-model="config.options.booleanStyle"
                          density="compact"
                          hide-details
                          item-title="title"
                          item-value="value"
                          :items="optionChoices.booleanStyle"
                          label="Booleans"
                          variant="filled"
                        />
                        <v-select
                          v-model="config.options.dateFormat"
                          density="compact"
                          hide-details
                          item-title="title"
                          item-value="value"
                          :items="optionChoices.dateFormat"
                          label="Dates"
                          variant="filled"
                        />
                        <v-switch
                          v-model="config.options.includeCurrency"
                          color="primary"
                          density="compact"
                          hide-details
                          label="Include currency symbol in prices"
                        />
                      </template>
                    </div>
                  </v-expansion-panel-text>
                </v-expansion-panel>
              </v-expansion-panels>
            </s-panel>
          </div>

          <div class="export-content">
            <div
              v-if="sortLabels.length || fieldFilters.length || Array.isArray(collectionFilters)"
              class="export-filters"
            >
              <div
                v-if="sortLabels.length"
                class="d-flex flex-wrap align-center ga-2"
              >
                <v-chip
                  v-for="sort in sortLabels"
                  :key="sort.key"
                  density="compact"
                  prepend-icon="mdi-sort"
                  size="small"
                  variant="tonal"
                >
                  {{ sort.label }} ({{ sort.direction }})
                </v-chip>
              </div>

              <table-filter-editor
                v-if="fieldFilters.length || Array.isArray(collectionFilters)"
                v-model="filters"
                :collection-filters="collectionFilters"
                :field-filters="fieldFilters"
              />
            </div>

            <s-panel
              class="export-preview"
              icon="mdi-eye"
              title="Preview"
            >
              <template #actions>
                <span class="text-caption text-medium-emphasis">
                  {{ previewRowCount }} of {{ rows.length }}
                </span>
              </template>

              <pre
                v-if="rows.length"
                v-tooltip:top="'Click to copy'"
                aria-label="Copy export preview"
                aria-live="polite"
                class="export-preview__code"
                role="button"
                tabindex="0"
                @click="copyOutput"
                @keydown.enter.prevent="copyOutput"
                @keydown.space.prevent="copyOutput"
              >{{ previewOutput.text }}</pre>
              <div
                v-else
                class="export-preview__empty text-disabled font-italic"
              >
                No apps match these filters
              </div>

              <template #footer>
                {{ output.lineCount }} {{ output.lineCount === 1 ? 'line' : 'lines' }}
                · {{ formatSize(output.charCount) }}
              </template>
            </s-panel>
          </div>
        </div>
      </v-card-text>

      <v-divider />

      <v-card-actions>
        <v-btn
          variant="text"
          @click="close"
        >
          Close
        </v-btn>
        <v-spacer />
        <v-btn
          :disabled="!canExport"
          prepend-icon="mdi-download"
          variant="tonal"
          @click="downloadOutput"
        >
          Download
        </v-btn>
        <v-btn
          color="primary"
          :disabled="!canExport"
          prepend-icon="mdi-content-copy"
          variant="tonal"
          @click="copyOutput"
        >
          Copy
        </v-btn>
      </v-card-actions>
    </v-card>
  </s-dialog>
</template>

<style scoped>
  .export-card {
    --v-card-height: auto;
    display: flex;
    flex-direction: column;
    max-height: calc(100vh - 48px);
  }

  .export-card__body {
    display: flex;
    flex: 0 1 auto;
    flex-direction: column;
    min-height: 0;
    overflow: hidden;
  }

  .export-layout {
    display: grid;
    flex: 0 1 auto;
    grid-template-columns: minmax(320px, 5fr) minmax(0, 7fr);
    gap: 16px;
    min-height: 0;
  }

  .export-options {
    display: flex;
    flex-direction: column;
    gap: 12px;
    min-height: 0;
    max-height: calc(100vh - 200px);
    overflow-y: auto;
    padding-right: 4px;
  }

  .export-options > * {
    flex-shrink: 0;
  }

  .export-delimiter {
    flex: 0 0 96px;
    width: 96px;
  }

  .export-content {
    display: flex;
    flex-direction: column;
    gap: 12px;
    min-height: 0;
    max-height: calc(100vh - 200px);
  }

  .export-filters {
    display: flex;
    flex: 0 1 auto;
    flex-direction: column;
    gap: 8px;
    max-height: 40vh;
    min-height: 0;
    overflow-y: auto;
  }

  .export-filters > * {
    flex-shrink: 0;
  }

  .export-preview {
    display: flex;
    flex: 0 1 auto;
    flex-direction: column;
    min-height: 0;
    max-height: 100%;
  }

  .export-preview :deep(.s-panel__body) {
    display: flex;
    flex: 0 1 auto;
    flex-direction: column;
    min-height: 0;
    padding: 0;
  }

  .export-preview__code {
    flex: 0 1 auto;
    min-height: 0;
    margin: 0;
    padding: 12px;
    overflow: auto;
    font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
    font-size: 0.78rem;
    line-height: 1.45;
    white-space: pre;
    tab-size: 2;
    cursor: pointer;
    transition: background-color 0.15s ease;
  }

  .export-preview__code:hover,
  .export-preview__code:focus-visible {
    background-color: rgba(var(--v-theme-on-surface), var(--v-hover-opacity, 0.04));
    outline: none;
  }

  .export-preview__code:focus-visible {
    box-shadow: inset 0 0 0 2px rgb(var(--v-theme-primary));
  }

  .export-preview__empty {
    display: flex;
    flex: 1;
    align-items: center;
    justify-content: center;
    padding: 16px;
  }

  @media (max-width: 959px) {
    .export-card {
      --v-card-height: auto;
    }

    .export-card__body {
      flex: 0 1 auto;
      min-height: auto;
      overflow-y: auto;
    }

    .export-layout {
      flex: none;
      grid-template-columns: minmax(0, 1fr);
      min-height: auto;
    }

    .export-options {
      max-height: none;
      overflow: visible;
      padding-right: 0;
    }

    .export-content {
      max-height: none;
    }

    .export-filters {
      max-height: none;
      overflow: visible;
    }

    .export-preview {
      flex: none;
      max-height: 50vh;
      min-height: 160px;
    }
  }
</style>
