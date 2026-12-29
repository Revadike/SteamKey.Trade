<script setup>
  const { APP_FIELDS, getAppFieldLabel } = useAppTable();

  defineProps({
    label: {
      type: String,
      default: 'Add column'
    }
  });

  const columns = defineModel({
    type: Array,
    default: () => []
  });

  const items = APP_FIELDS.map(field => ({
    value: field,
    title: getAppFieldLabel(field)
  }));
</script>

<template>
  <input-ordered-list
    v-model="columns"
    :items="items"
    :label="label"
  />
</template>
