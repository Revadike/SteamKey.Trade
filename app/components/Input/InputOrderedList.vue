<script setup>
  const props = defineProps({
    items: {
      type: Array,
      required: true
    },
    label: {
      type: String,
      default: 'Add column'
    },
    disabled: {
      type: Boolean,
      default: false
    }
  });

  const model = defineModel({
    type: Array,
    default: () => []
  });

  const addValue = ref(null);
  const announcement = ref('');
  const draggedIndex = ref(null);
  const dropIndex = ref(null);
  const dropPosition = ref(null);

  const itemMap = computed(() => new Map(props.items.map(item => [item.value, item])));
  const selectedItems = computed(() => model.value.map(value => (
    itemMap.value.get(value) || { value, title: String(value) }
  )));
  const availableItems = computed(() => {
    const selected = new Set(model.value);
    return props.items.filter(item => !selected.has(item.value));
  });

  const addItem = (value) => {
    if (value != null && !props.disabled && !model.value.includes(value)) {
      model.value = [...model.value, value];
    }

    nextTick(() => {
      addValue.value = null;
    });
  };

  const moveItem = (from, to) => {
    if (from === to || from < 0 || to < 0 || from >= model.value.length || to >= model.value.length) {
      return;
    }

    const next = [...model.value];
    const [value] = next.splice(from, 1);
    next.splice(to, 0, value);
    model.value = next;

    const title = itemMap.value.get(value)?.title ?? value;
    announcement.value = `Moved ${title} to position ${to + 1} of ${next.length}`;
  };

  const removeItem = (index) => {
    if (index < 0 || index >= model.value.length) {
      return;
    }

    model.value = model.value.filter((_, itemIndex) => itemIndex !== index);
  };

  const resetDrag = () => {
    draggedIndex.value = null;
    dropIndex.value = null;
    dropPosition.value = null;
  };

  const dragStart = (event, index) => {
    if (props.disabled) {
      return;
    }

    draggedIndex.value = index;
    if (event.dataTransfer) {
      const row = event.currentTarget.closest('.ordered-list__row');
      if (row) {
        event.dataTransfer.setDragImage(row, 12, row.offsetHeight / 2);
      }

      event.dataTransfer.effectAllowed = 'move';
      event.dataTransfer.setData('text/plain', String(index));
    }
  };

  const dragOver = (event, index) => {
    if (props.disabled || draggedIndex.value === null) {
      return;
    }

    event.preventDefault();
    if (event.dataTransfer) {
      event.dataTransfer.dropEffect = 'move';
    }

    const rect = event.currentTarget.getBoundingClientRect();
    dropIndex.value = index;
    dropPosition.value = event.clientY > rect.top + rect.height / 2 ? 'after' : 'before';
  };

  const dragLeave = (event) => {
    if (event.relatedTarget instanceof Node && event.currentTarget.contains(event.relatedTarget)) {
      return;
    }

    dropIndex.value = null;
    dropPosition.value = null;
  };

  const drop = (event) => {
    event.preventDefault();
    const from = draggedIndex.value;
    const targetIndex = dropIndex.value;
    const position = dropPosition.value;
    resetDrag();

    if (from === null || targetIndex === null || position === null) {
      return;
    }

    const insertAt = position === 'after' ? targetIndex + 1 : targetIndex;
    const to = from < insertAt ? insertAt - 1 : insertAt;
    moveItem(from, to);
  };

  const rowClasses = index => ({
    'ordered-list__row--dragging': draggedIndex.value === index,
    'ordered-list__row--drop-before': dropIndex.value === index && dropPosition.value === 'before',
    'ordered-list__row--drop-after': dropIndex.value === index && dropPosition.value === 'after'
  });
</script>

<template>
  <div
    class="ordered-list"
    @dragleave="dragLeave"
    @drop="drop"
  >
    <v-autocomplete
      v-model="addValue"
      class="mb-2"
      density="compact"
      :disabled="disabled || !availableItems.length"
      hide-details
      item-title="title"
      item-value="value"
      :items="availableItems"
      :label="availableItems.length ? label : 'All selected'"
      variant="filled"
      @update:model-value="addItem"
    />

    <div
      v-if="selectedItems.length"
      class="ordered-list__items"
    >
      <s-list-row
        v-for="(item, index) in selectedItems"
        :key="item.value"
        class="ordered-list__row"
        :class="rowClasses(index)"
        @dragenter.prevent
        @dragover="dragOver($event, index)"
      >
        <span
          v-tooltip:top="'Drag to reorder'"
          aria-hidden="true"
          class="ordered-list__handle"
          :draggable="!disabled"
          @dragend="resetDrag"
          @dragstart="dragStart($event, index)"
        >
          <v-icon
            icon="mdi-drag-vertical"
            size="20"
          />
        </span>

        <span class="ordered-list__title text-truncate">
          {{ item.title }}
        </span>

        <v-btn
          v-tooltip:top="'Move up'"
          aria-label="Move up"
          :disabled="disabled || index === 0"
          icon="mdi-chevron-up"
          rounded="lg"
          size="small"
          variant="text"
          @click="moveItem(index, index - 1)"
        />
        <v-btn
          v-tooltip:top="'Move down'"
          aria-label="Move down"
          :disabled="disabled || index === selectedItems.length - 1"
          icon="mdi-chevron-down"
          rounded="lg"
          size="small"
          variant="text"
          @click="moveItem(index, index + 1)"
        />
        <v-btn
          v-tooltip:top="'Remove'"
          aria-label="Remove"
          color="error"
          :disabled="disabled"
          icon="mdi-close"
          rounded="lg"
          size="small"
          variant="text"
          @click="removeItem(index)"
        />
      </s-list-row>
    </div>

    <div
      aria-live="polite"
      class="ordered-list__status"
      role="status"
    >
      {{ announcement }}
    </div>
  </div>
</template>

<style lang="scss" scoped>
  .ordered-list__items {
    display: flex;
    flex-direction: column;
    gap: 4px;
  }

  .ordered-list__row {
    position: relative;
    grid-template-columns: 20px minmax(0, 1fr) auto auto auto;
    gap: 2px;
    padding: 2px 4px;
  }

  .ordered-list__row--dragging {
    opacity: 0.45;
  }

  .ordered-list__row--dragging .ordered-list__handle,
  .ordered-list__row:active .ordered-list__handle {
    cursor: grabbing;
  }

  .ordered-list__row--drop-before::before,
  .ordered-list__row--drop-after::after {
    position: absolute;
    right: 4px;
    left: 4px;
    height: 2px;
    content: '';
    pointer-events: none;
    background: rgb(var(--v-theme-primary));
    border-radius: 2px;
  }

  .ordered-list__row--drop-before::before {
    top: -3px;
  }

  .ordered-list__row--drop-after::after {
    bottom: -3px;
  }

  .ordered-list__handle {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    color: rgba(var(--v-theme-on-surface), var(--v-medium-emphasis-opacity, 0.6));
    cursor: grab;
  }

  .ordered-list__handle:hover {
    color: rgba(var(--v-theme-on-surface), var(--v-high-emphasis-opacity, 0.87));
  }

  .ordered-list__title {
    min-width: 0;
  }

  .ordered-list__status {
    position: absolute;
    width: 1px;
    height: 1px;
    padding: 0;
    margin: -1px;
    overflow: hidden;
    clip: rect(0, 0, 0, 0);
    white-space: nowrap;
    border: 0;
  }
</style>
