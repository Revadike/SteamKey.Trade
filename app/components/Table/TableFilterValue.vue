<script setup>
  const {
    NULL_VALUE_OPTIONS,
    getFilterDefinition,
    getFilterValueKind,
    getFilterValueOptions
  } = useFilters();

  const props = defineProps({
    field: {
      type: String,
      default: null
    },
    operation: {
      type: String,
      default: null
    },
    modelValue: {
      type: [String, Number, Boolean, Array, Object, Date],
      default: null
    },
    fieldFilters: {
      type: Array,
      default: () => []
    },
    disabled: {
      type: Boolean,
      default: false
    }
  });

  const emit = defineEmits(['update:modelValue', 'submit']);

  const kind = computed(() => getFilterValueKind(props.fieldFilters, props.field, props.operation));
  const valueOptions = computed(() => getFilterValueOptions(getFilterDefinition(props.fieldFilters, props.field)));
  const label = computed(() => kind.value === 'multiple' ? 'Values' : 'Value');

  const update = value => emit('update:modelValue', value);
  const submit = () => emit('submit');
</script>

<template>
  <v-select
    v-if="kind === 'null'"
    density="compact"
    :disabled="disabled"
    hide-details
    item-title="title"
    item-value="value"
    :items="NULL_VALUE_OPTIONS"
    :label="label"
    :model-value="modelValue"
    @update:model-value="update"
  />
  <v-autocomplete
    v-else-if="kind === 'multiple'"
    chips
    closable-chips
    density="compact"
    :disabled="disabled"
    hide-details
    item-title="title"
    item-value="value"
    :items="valueOptions"
    :label="label"
    :model-value="modelValue"
    multiple
    @blur="submit"
    @update:model-value="update"
  />
  <v-autocomplete
    v-else-if="kind === 'options'"
    density="compact"
    :disabled="disabled"
    hide-details
    item-title="title"
    item-value="value"
    :items="valueOptions"
    :label="label"
    :model-value="modelValue"
    @update:model-value="update"
  />
  <v-select
    v-else-if="kind === 'boolean'"
    density="compact"
    :disabled="disabled"
    hide-details
    item-title="title"
    item-value="value"
    :items="valueOptions"
    :label="label"
    :model-value="modelValue"
    @update:model-value="update"
  />
  <input-date
    v-else-if="kind === 'date'"
    density="compact"
    :disabled="disabled"
    hide-details
    :label="label"
    :model-value="modelValue"
    @update:model-value="update"
  />
  <v-number-input
    v-else-if="kind === 'number'"
    density="compact"
    :disabled="disabled"
    hide-details
    :label="label"
    :model-value="modelValue"
    @blur="submit"
    @keyup.enter="submit"
    @update:model-value="update"
  />
  <v-text-field
    v-else
    density="compact"
    :disabled="disabled"
    hide-details
    :label="label"
    :model-value="modelValue"
    @blur="submit"
    @keyup.enter="submit"
    @update:model-value="update"
  />
</template>
