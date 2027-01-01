<script setup>
  const { Tag } = useORM();
  const {
    createEmptyFilters,
    getFilterValueKind,
    getOperationOptions,
    getTagOperationOptions,
    getTagValueKind,
    isFilterComplete,
    isTagFilterComplete
  } = useFilters();

  const props = defineProps({
    fieldFilters: {
      type: Array,
      default: () => []
    },
    collectionFilters: {
      type: [Array, Boolean],
      default: null
    },
    tagContext: {
      type: String,
      default: null
    }
  });

  const filters = defineModel({
    type: Object,
    default: () => useFilters().createEmptyFilters()
  });

  const showCollectionFilters = computed(() => Array.isArray(props.collectionFilters));

  const collectionOptions = computed(() => (Array.isArray(props.collectionFilters)
    ? props.collectionFilters
    : [])
    .filter(option => option?.value)
    .map(option => ({
      title: option.title || option.value,
      value: option.value
    })));

  const collectionState = computed(() => filters.value?.collections || createEmptyFilters().collections);
  const collectionMatchAny = computed({
    get: () => Boolean(collectionState.value.any),
    set: value => updateCollections({ any: value })
  });

  const collectionRows = computed(() => [
    ...(collectionState.value.only || []).map(collectionId => ({ mode: 'only', collectionId })),
    ...(collectionState.value.exclude || []).map(collectionId => ({ mode: 'exclude', collectionId }))
  ].map((row, index) => ({ ...row, index, isNew: false })));

  const newCollectionMode = ref('only');
  const allCollectionRows = computed(() => [
    ...collectionRows.value,
    { mode: newCollectionMode.value, collectionId: null, index: null, isNew: true }
  ]);

  const updateCollections = (patch) => {
    filters.value = {
      ...filters.value,
      collections: {
        ...collectionState.value,
        ...patch
      }
    };
  };

  /**
   * Shared row state & mutation helpers for both field filters and tag filters.
   */
  const createFilterList = ({ listKey, keyProp, opProp, getOps, getKind, isComplete }) => {
    const emptyDraft = () => ({ [keyProp]: null, [opProp]: null, value: null });
    const draft = ref(emptyDraft());
    const items = computed(() => filters.value?.[listKey] || []);
    const rows = computed(() => [
      ...items.value.map((filter, index) => ({ ...filter, index, isNew: false })),
      { ...draft.value, index: null, isNew: true }
    ]);

    const write = (next) => {
      filters.value = { ...filters.value, [listKey]: next };
    };

    const add = () => {
      if (!isComplete(draft.value)) {
        return;
      }

      const entry = { ...draft.value };
      const next = [...items.value];
      const existingIndex = next.findIndex(item => item[keyProp] === entry[keyProp] && item[opProp] === entry[opProp]);
      if (existingIndex !== -1) {
        next.splice(existingIndex, 1, entry);
      } else {
        next.push(entry);
      }

      write(next);
      draft.value = emptyDraft();
    };

    const remove = index => write(items.value.filter((_, itemIndex) => itemIndex !== index));

    const update = (index, patch) => {
      const next = [...items.value];
      if (!next[index]) {
        return;
      }

      next.splice(index, 1, { ...next[index], ...patch });
      write(next);
    };

    const setKey = (row, key) => {
      const op = getOps(key)[0]?.value || null;
      if (row.isNew) {
        draft.value = { [keyProp]: key, [opProp]: op, value: null };
      } else {
        update(row.index, { [keyProp]: key, [opProp]: op, value: null });
      }
    };

    const setOp = (row, op) => {
      if (row.isNew) {
        draft.value[opProp] = op;
        draft.value.value = null;
        if (draft.value[keyProp] && getKind(draft.value[keyProp], op) === 'none') {
          add();
        }
      } else {
        update(row.index, { [opProp]: op, value: null });
      }
    };

    const setValue = (row, value) => {
      if (row.isNew) {
        draft.value.value = value;
        const kind = getKind(draft.value[keyProp], draft.value[opProp]);
        if (!['text', 'number', 'multiple'].includes(kind)) {
          add();
        }
      } else {
        update(row.index, { value });
      }
    };

    return { items, rows, draft, add, remove, setKey, setOp, setValue, isComplete };
  };

  const fieldList = createFilterList({
    listKey: 'fields',
    keyProp: 'field',
    opProp: 'operation',
    getOps: field => getOperationOptions(props.fieldFilters, field),
    getKind: (field, op) => getFilterValueKind(props.fieldFilters, field, op),
    isComplete: isFilterComplete
  });

  const tagOptions = computed(() => (props.tagContext ? Tag.forType(props.tagContext) : [])
    .slice()
    .sort((a, b) => ((a.sortOrder ?? 0) - (b.sortOrder ?? 0)) || a.title.localeCompare(b.title))
    .map(tag => ({ title: tag.title, value: tag.slug })));

  const tagList = createFilterList({
    listKey: 'tags',
    keyProp: 'slug',
    opProp: 'op',
    getOps: getTagOperationOptions,
    getKind: getTagValueKind,
    isComplete: isTagFilterComplete
  });

  const tagValueDisabled = row => !row.slug || !row.op || getTagValueKind(row.slug, row.op) === 'none';

  const getCollectionTitle = collectionId => (
    collectionOptions.value.find(option => option.value === collectionId)?.title || collectionId
  );

  const collectionCustomOptionValue = '__custom__';
  const collectionDropdownCustomOption = Object.freeze({
    title: 'Other collection...',
    value: collectionCustomOptionValue
  });

  const getCollectionSelectionOptions = (selectedCollectionId = null) => {
    const usedCollectionIds = new Set(collectionRows.value
      .map(row => row.collectionId)
      .filter(collectionId => collectionId !== selectedCollectionId));

    const options = collectionOptions.value.filter(option => (
      option.value === selectedCollectionId || !usedCollectionIds.has(option.value)
    ));

    if (selectedCollectionId && !options.some(option => option.value === selectedCollectionId)) {
      options.unshift({
        title: getCollectionTitle(selectedCollectionId),
        value: selectedCollectionId
      });
    }

    return [...options, collectionDropdownCustomOption];
  };

  const getCollectionRowValues = () => collectionRows.value.map(({ mode, collectionId }) => ({
    mode,
    collectionId
  }));

  const setCollectionRows = (rows) => {
    updateCollections({
      only: rows.filter(row => row.mode === 'only' && row.collectionId).map(row => row.collectionId),
      exclude: rows.filter(row => row.mode === 'exclude' && row.collectionId).map(row => row.collectionId)
    });
  };

  const setCollectionMode = (row, mode) => {
    if (row.isNew) {
      newCollectionMode.value = mode;
      return;
    }

    const rows = getCollectionRowValues();
    if (!rows[row.index]) {
      return;
    }

    rows[row.index].mode = mode;
    setCollectionRows(rows);
  };

  const removeCollectionRow = (row) => {
    const rows = getCollectionRowValues();
    rows.splice(row.index, 1);
    setCollectionRows(rows);
  };

  const collectionPickerVisible = ref(false);
  const collectionPickerSelection = ref([]);
  const collectionPickerTargetRow = ref(null);

  const openCollectionPicker = (row = null) => {
    collectionPickerSelection.value = [];
    collectionPickerTargetRow.value = row;
    collectionPickerVisible.value = true;
  };

  const closeCollectionPicker = () => {
    collectionPickerVisible.value = false;
    collectionPickerSelection.value = [];
    collectionPickerTargetRow.value = null;
  };

  const setCollectionSelection = (row, selectionValue) => {
    if (!selectionValue) {
      if (!row.isNew) {
        removeCollectionRow(row);
      }

      return;
    }

    if (selectionValue === collectionCustomOptionValue) {
      openCollectionPicker(row.isNew ? null : row.index);
      return;
    }

    if (row.isNew) {
      const rows = collectionRows.value.filter(candidate => candidate.collectionId !== selectionValue);
      rows.push({ mode: newCollectionMode.value, collectionId: selectionValue });
      setCollectionRows(rows);
      newCollectionMode.value = 'only';
      return;
    }

    const rows = getCollectionRowValues();
    const duplicateIndex = rows.findIndex((candidate, candidateIndex) => (
      candidateIndex !== row.index && candidate.collectionId === selectionValue
    ));

    if (duplicateIndex !== -1) {
      rows.splice(duplicateIndex, 1);
    }

    const targetIndex = duplicateIndex !== -1 && duplicateIndex < row.index
      ? row.index - 1
      : row.index;
    if (rows[targetIndex]) {
      rows[targetIndex].collectionId = selectionValue;
    }

    setCollectionRows(rows);
  };

  const applyCollectionPicker = () => {
    const selectedCollectionId = collectionPickerSelection.value?.[0]?.id;
    if (!selectedCollectionId) {
      closeCollectionPicker();
      return;
    }

    if (collectionPickerTargetRow.value === null) {
      setCollectionSelection({ isNew: true }, selectedCollectionId);
    } else {
      setCollectionSelection({ isNew: false, index: collectionPickerTargetRow.value }, selectedCollectionId);
    }

    closeCollectionPicker();
  };
</script>

<template>
  <div class="filter-editor">
    <s-panel
      v-if="showCollectionFilters"
      body-class="d-flex flex-column ga-1"
      icon="mdi-filter"
      title="Collections"
    >
      <template #actions>
        <v-switch
          v-model="collectionMatchAny"
          v-tooltip:top="'By default multiple collection filters use AND logic. Check this to use OR logic instead.'"
          color="primary"
          density="compact"
          hide-details
          label="Match any"
        />
      </template>
      <s-list-row
        v-for="row in allCollectionRows"
        :key="row.isNew ? 'new' : `${row.mode}-${row.collectionId}-${row.index}`"
        class="filter-row--collection"
        :is-new="row.isNew"
      >
        <v-btn-toggle
          class="filter-mode"
          color="primary"
          density="compact"
          mandatory
          :model-value="row.mode"
          variant="outlined"
          @update:model-value="value => setCollectionMode(row, value)"
        >
          <v-btn
            v-tooltip:top="'Exclude'"
            aria-label="Exclude"
            color="error"
            icon="mdi-close"
            size="small"
            :value="'exclude'"
          />
          <v-btn
            v-tooltip:top="'Only'"
            aria-label="Only"
            color="success"
            icon="mdi-check"
            size="small"
            :value="'only'"
          />
        </v-btn-toggle>
        <v-select
          density="compact"
          hide-details
          item-title="title"
          item-value="value"
          :items="getCollectionSelectionOptions(row.collectionId)"
          label="Collection"
          :model-value="row.collectionId"
          @update:model-value="value => setCollectionSelection(row, value)"
        />
        <v-btn
          v-if="!row.isNew"
          v-tooltip:top="'Remove'"
          aria-label="Remove collection filter"
          color="error"
          icon="mdi-close"
          rounded="lg"
          size="small"
          variant="text"
          @click="removeCollectionRow(row)"
        />
        <div
          v-else
          class="filter-row__spacer"
        />
      </s-list-row>
    </s-panel>

    <s-panel
      v-if="tagOptions.length"
      body-class="d-flex flex-column ga-1"
      icon="mdi-tag"
      title="Tags"
    >
      <template
        v-if="tagList.items.value.length"
        #actions
      >
        <span class="text-caption text-medium-emphasis">
          {{ tagList.items.value.length }} applied
        </span>
      </template>
      <s-list-row
        v-for="row in tagList.rows.value"
        :key="row.isNew ? 'new' : `tag-${row.index}`"
        class="filter-row--field"
        :is-new="row.isNew"
      >
        <v-autocomplete
          density="compact"
          hide-details
          item-title="title"
          item-value="value"
          :items="tagOptions"
          label="Tag"
          :model-value="row.slug"
          @update:model-value="value => tagList.setKey(row, value)"
        />
        <v-select
          density="compact"
          :disabled="!row.slug"
          hide-details
          item-title="title"
          item-value="value"
          :items="getTagOperationOptions(row.slug)"
          label="Operation"
          :model-value="row.op"
          @update:model-value="value => tagList.setOp(row, value)"
        />
        <table-filter-value
          :disabled="tagValueDisabled(row)"
          :model-value="row.value"
          :operation="row.op"
          :tag="row.slug"
          @submit="row.isNew && tagList.add()"
          @update:model-value="value => tagList.setValue(row, value)"
        />
        <v-btn
          v-if="!row.isNew"
          v-tooltip:top="'Remove'"
          aria-label="Remove tag filter"
          color="error"
          icon="mdi-close"
          rounded="lg"
          size="small"
          variant="text"
          @click="tagList.remove(row.index)"
        />
        <v-btn
          v-else
          v-tooltip:top="'Add filter'"
          aria-label="Add tag filter"
          color="success"
          :disabled="!tagList.isComplete(row)"
          icon="mdi-plus"
          rounded="lg"
          size="small"
          variant="text"
          @click="tagList.add"
        />
      </s-list-row>
    </s-panel>

    <s-panel
      body-class="d-flex flex-column ga-1"
      icon="mdi-filter"
      :title="showCollectionFilters ? 'Fields' : 'Filters'"
    >
      <template
        v-if="fieldList.items.value.length"
        #actions
      >
        <span class="text-caption text-medium-emphasis">
          {{ fieldList.items.value.length }} applied
        </span>
      </template>
      <s-list-row
        v-for="row in fieldList.rows.value"
        :key="row.isNew ? 'new' : row.index"
        class="filter-row--field"
        :is-new="row.isNew"
      >
        <v-autocomplete
          density="compact"
          hide-details
          item-title="title"
          item-value="value"
          :items="fieldFilters"
          label="Field"
          :model-value="row.field"
          @update:model-value="value => fieldList.setKey(row, value)"
        />
        <v-select
          density="compact"
          :disabled="!row.field"
          hide-details
          item-title="title"
          item-value="value"
          :items="getOperationOptions(fieldFilters, row.field)"
          label="Operation"
          :model-value="row.operation"
          @update:model-value="value => fieldList.setOp(row, value)"
        />
        <table-filter-value
          :disabled="!row.field || !row.operation"
          :field="row.field"
          :field-filters="fieldFilters"
          :model-value="row.value"
          :operation="row.operation"
          @submit="row.isNew && fieldList.add()"
          @update:model-value="value => fieldList.setValue(row, value)"
        />
        <v-btn
          v-if="!row.isNew"
          v-tooltip:top="'Remove'"
          aria-label="Remove field filter"
          color="error"
          icon="mdi-close"
          rounded="lg"
          size="small"
          variant="text"
          @click="fieldList.remove(row.index)"
        />
        <v-btn
          v-else
          v-tooltip:top="'Add filter'"
          aria-label="Add filter"
          color="success"
          :disabled="!fieldList.isComplete(fieldList.draft.value)"
          icon="mdi-plus"
          rounded="lg"
          size="small"
          variant="text"
          @click="fieldList.add"
        />
      </s-list-row>
    </s-panel>

    <s-dialog
      v-model="collectionPickerVisible"
      max-width="760"
    >
      <v-card>
        <v-card-title class="d-flex align-center ga-2">
          <v-icon
            icon="mdi-folder-search-outline"
            size="24"
          />
          Select collection
        </v-card-title>
        <v-divider />
        <v-card-text>
          <table-collections
            v-model="collectionPickerSelection"
            :max-selection="1"
            show-select
          />
        </v-card-text>
        <v-divider />
        <v-card-actions>
          <v-btn
            variant="text"
            @click="closeCollectionPicker"
          >
            Cancel
          </v-btn>
          <v-spacer />
          <v-btn
            color="primary"
            :disabled="!collectionPickerSelection.length"
            variant="tonal"
            @click="applyCollectionPicker"
          >
            Select
          </v-btn>
        </v-card-actions>
      </v-card>
    </s-dialog>
  </div>
</template>

<style lang="scss" scoped>
  .filter-editor {
    display: flex;
    flex-direction: column;
    gap: 12px;
  }

  .filter-row--collection {
    grid-template-columns: auto minmax(0, 1fr) 40px;
  }

  .filter-row--field {
    grid-template-columns: minmax(0, 1fr) minmax(0, 1fr) minmax(0, 1.5fr) 40px;
  }

  .filter-mode {
    width: 88px;
  }

  .filter-mode :deep(.v-btn) {
    flex: 1 1 0;
    width: auto;
  }

  @media (max-width: 600px) {
    .filter-row--field {
      grid-template-columns: minmax(0, 1fr) 40px;
    }

    .filter-row--field > :nth-child(1),
    .filter-row--field > :nth-child(2),
    .filter-row--field > :nth-child(3) {
      grid-column: 1;
    }

    .filter-row--field > :nth-child(4) {
      grid-column: 2;
      grid-row: 1;
    }
  }
</style>
