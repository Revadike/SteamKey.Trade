<script setup>
  defineProps({
    title: {
      type: String,
      default: ''
    },
    icon: {
      type: String,
      default: ''
    },
    rounded: {
      type: String,
      default: 'lg'
    },
    bodyClass: {
      type: [String, Array, Object],
      default: null
    }
  });
</script>

<template>
  <v-sheet
    border
    class="s-panel"
    :rounded="rounded"
  >
    <template v-if="title || $slots.actions">
      <div class="s-panel__header">
        <div class="s-panel__heading text-subtitle-2">
          <v-icon
            v-if="icon"
            :icon="icon"
            size="18"
          />
          <span class="text-truncate">{{ title }}</span>
        </div>
        <div
          v-if="$slots.actions"
          class="s-panel__actions d-flex align-center ga-2"
        >
          <slot name="actions" />
        </div>
      </div>
      <v-divider />
    </template>
    <div
      class="s-panel__body"
      :class="bodyClass"
    >
      <slot />
    </div>
    <template v-if="$slots.footer">
      <v-divider />
      <div class="s-panel__footer">
        <slot name="footer" />
      </div>
    </template>
  </v-sheet>
</template>

<style lang="scss" scoped>
  .s-panel {
    overflow: hidden;
    background: rgb(var(--v-theme-surface));
  }

  .s-panel__header {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: space-between;
    gap: 12px;
    min-height: 44px;
    padding: 4px 12px;
  }

  .s-panel__heading {
    display: flex;
    align-items: center;
    gap: 8px;
    min-width: 0;
  }

  .s-panel__actions {
    flex: 0 0 auto;
    margin-inline-start: auto;
  }

  .s-panel__body {
    padding: 8px;
  }

  .s-panel__footer {
    padding: 6px 12px;
    font-size: 0.75rem;
    color: rgba(var(--v-theme-on-surface), var(--v-medium-emphasis-opacity, 0.6));
  }
</style>
