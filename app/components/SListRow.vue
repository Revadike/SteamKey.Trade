<script setup>
  defineProps({
    isNew: {
      type: Boolean,
      default: false
    }
  });
</script>

<template>
  <div
    class="s-list-row"
    :class="{ 's-list-row--new': isNew }"
  >
    <slot />
  </div>
</template>

<style lang="scss" scoped>
  .s-list-row {
    display: grid;
    gap: 8px;
    align-items: center;
    padding: 4px;
    border-radius: 8px;
    transition: background-color 0.15s ease;
  }

  .s-list-row:hover,
  .s-list-row:focus-within {
    background: rgba(var(--v-theme-on-surface), 0.05);
  }

  .s-list-row--new:not(:first-child) {
    margin-top: 4px;
    padding-top: 8px;
    border-top: 1px solid rgba(var(--v-theme-on-surface), 0.12);
  }
</style>
