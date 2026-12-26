<script setup>
  defineProps({
    density: {
      type: String,
      default: 'comfortable'
    },
    items: {
      type: Array,
      required: true
    }
  });

  const model = defineModel({
    type: String,
    required: true
  });
</script>

<template>
  <v-select
    v-model="model"
    aria-label="Sort by"
    :density="density"
    hide-details
    item-title="title"
    item-value="value"
    :items="items"
    prepend-inner-icon="mdi-sort"
    variant="outlined"
  >
    <template #item="{ item, props: itemProps }">
      <v-list-item
        v-bind="itemProps"
        :prepend-icon="item.raw.icon"
      />
    </template>
  </v-select>
</template>
