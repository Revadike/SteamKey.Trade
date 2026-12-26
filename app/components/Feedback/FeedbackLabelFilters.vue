<script setup>
  import { getGitHubLabelStyle } from '~/assets/js/github';

  defineProps({
    groups: {
      type: Array,
      required: true
    },
    selected: {
      type: Array,
      default: () => []
    },
    inline: {
      type: Boolean,
      default: false
    }
  });

  const emit = defineEmits(['toggle']);

  const getLabelText = (label) => {
    const separator = label.name.indexOf(':');
    return separator > 0 ? label.name.slice(separator + 1).trim() : label.name;
  };
</script>

<template>
  <div :class="inline ? 'd-flex align-center ga-3 flex-shrink-0' : 'd-flex flex-column ga-3'">
    <div
      v-for="group in groups"
      :key="group.name"
      class="d-flex"
      :class="inline ? 'align-center ga-1 flex-shrink-0' : 'flex-column ga-1'"
    >
      <span class="label-group-title text-caption text-medium-emphasis font-weight-medium text-no-wrap">
        {{ group.name }}
      </span>
      <div :class="inline ? 'd-flex align-center ga-1' : 'd-flex flex-wrap ga-1'">
        <v-chip
          v-for="label in group.labels"
          :key="label.name"
          class="label-chip"
          :class="{ 'label-chip--selected': selected.includes(label.name) }"
          :prepend-icon="selected.includes(label.name) ? 'mdi-check' : 'mdi-filter'"
          :style="getGitHubLabelStyle(label.color)"
          variant="flat"
          @click="emit('toggle', label.name)"
        >
          {{ getLabelText(label) }}
        </v-chip>
      </div>
    </div>
  </div>
</template>

<style scoped lang="scss">
  .label-group-title {
    letter-spacing: 0.04em;
    text-transform: uppercase;
  }

  .label-chip--selected {
    font-weight: 600;
  }
</style>
