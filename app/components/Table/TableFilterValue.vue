<script setup>
  const { Tag } = useORM();
  const {
    NULL_VALUE_OPTIONS,
    getFilterDefinition,
    getFilterValueKind,
    getFilterValueOptions,
    getTagValueKind,
    getTagValueOptions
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
    tag: {
      type: String,
      default: null
    },
    disabled: {
      type: Boolean,
      default: false
    }
  });

  const emit = defineEmits(['update:modelValue', 'submit']);

  const tagDefinition = computed(() => (props.tag ? Tag.getBySlug(props.tag) : null));
  const isTag = computed(() => Boolean(tagDefinition.value));
  const kind = computed(() => (
    isTag.value
      ? getTagValueKind(tagDefinition.value, props.operation)
      : getFilterValueKind(props.fieldFilters, props.field, props.operation)
  ));
  const valueOptions = computed(() => (
    isTag.value
      ? getTagValueOptions(tagDefinition.value)
      : getFilterValueOptions(getFilterDefinition(props.fieldFilters, props.field))
  ));
  const isFreeFormMultiple = computed(() => (
    isTag.value
    && ![Tag.enums.valueType.multiSelect, Tag.enums.valueType.regionList].includes(tagDefinition.value?.valueType)
  ));
  const label = computed(() => kind.value === 'multiple' ? 'Values' : 'Value');

  const update = value => emit('update:modelValue', value);
  const submit = () => emit('submit');
</script>

<template>
  <div v-if="kind === 'none'" />
  <v-select
    v-else-if="kind === 'null' || kind === 'boolean'"
    density="compact"
    :disabled="disabled"
    hide-details
    item-title="title"
    item-value="value"
    :items="kind === 'null' ? NULL_VALUE_OPTIONS : valueOptions"
    :label="label"
    :model-value="modelValue"
    @update:model-value="update"
  />
  <v-combobox
    v-else-if="kind === 'multiple' && isFreeFormMultiple"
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
  <v-combobox
    v-else-if="isTag && valueOptions.length"
    clearable
    density="compact"
    :disabled="disabled"
    hide-details
    item-title="title"
    item-value="value"
    :items="valueOptions"
    :label="label"
    :model-value="modelValue"
    :return-object="false"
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
