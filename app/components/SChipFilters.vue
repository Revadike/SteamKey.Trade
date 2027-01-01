<script setup>
  const props = defineProps({
    filters: {
      type: Array,
      required: true
    },
    chipSize: {
      type: String,
      default: 'default'
    },
    defaultIcon: {
      type: String,
      default: 'mdi-filter'
    }
  });

  const modelValue = defineModel({
    type: [String, Number],
    default: null
  });

  const isActive = value => modelValue.value !== null && modelValue.value === value;
  const getPrependIcon = filter => filter.prependIcon ?? filter.icon ?? props.defaultIcon;
  const getColor = filter => filter.color ?? (isActive(filter.value) ? 'primary' : undefined);
</script>

<template>
  <v-chip-group
    :mandatory="false"
    :model-value="modelValue"
    show-arrows
    @update:model-value="value => modelValue = value ?? null"
  >
    <v-chip
      v-for="(filter, index) in filters"
      :key="`${filter.value ?? filter.title}-${index}`"
      :color="getColor(filter)"
      filter
      :prepend-icon="getPrependIcon(filter)"
      :size="chipSize"
      :text="filter.title"
      :value="filter.value"
      :variant="isActive(filter.value) ? 'flat' : 'tonal'"
    />
  </v-chip-group>
</template>

<style lang="scss" scoped>
  :deep(.v-slide-group__content) {
    display: flex;
    justify-content: center;
    align-items: center;
  }

  :deep(.v-slide-group__prev--disabled),
  :deep(.v-slide-group__next--disabled) {
    display: none;
  }
</style>
