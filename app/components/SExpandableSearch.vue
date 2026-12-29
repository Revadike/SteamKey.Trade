<script setup>
  const props = defineProps({
    icon: {
      type: String,
      default: 'mdi-magnify'
    },
    disabled: {
      type: Boolean,
      default: false
    },
    tooltip: {
      type: String,
      default: null
    },
    autofocus: {
      type: Boolean,
      default: true
    }
  });

  const expanded = defineModel('expanded', { type: Boolean, default: false });

  const root = ref(null);

  const focus = () => {
    root.value?.querySelector('input:not([type="hidden"]), textarea')?.focus();
  };

  const blur = () => {
    root.value?.querySelector('input:not([type="hidden"]), textarea')?.blur();
  };

  const open = () => {
    expanded.value = true;
  };

  const close = () => {
    expanded.value = false;
  };

  const toggle = () => {
    if (expanded.value) {
      close();
    } else {
      open();
    }
  };

  watch(expanded, (value) => {
    if (value) {
      if (props.autofocus) {
        nextTick(focus);
      }
    } else {
      blur();
    }
  });

  const onKeydownEsc = () => {
    if (!expanded.value) {
      return;
    }

    close();
    nextTick(() => root.value?.querySelector('button')?.focus());
  };

  defineExpose({
    blur,
    close,
    focus,
    open,
    toggle
  });
</script>

<template>
  <div
    ref="root"
    class="expandable-search"
    :class="{ 'expandable-search--expanded': expanded }"
    @keydown.esc.stop="onKeydownEsc"
  >
    <div
      class="expandable-search__field"
      :inert="!expanded || undefined"
    >
      <slot
        :close="close"
        :expanded="expanded"
        :open="open"
      />
    </div>

    <slot
      :close="close"
      :expanded="expanded"
      name="toggle"
      :open="open"
      :toggle="toggle"
    >
      <v-btn
        v-tooltip:left="tooltip && !disabled ? (expanded ? 'Close' : tooltip) : false"
        class="expandable-search__toggle"
        :disabled="disabled"
        :icon="expanded ? 'mdi-close' : icon"
        variant="text"
        @click="toggle"
      />
    </slot>
  </div>
</template>

<style lang="scss" scoped>
  .expandable-search {
    position: relative;
    display: flex;
    flex: 1 1 auto;
    align-items: center;
    justify-content: flex-end;
    min-width: 0;

    &__field {
      position: absolute;
      top: 50%;
      right: 0;
      width: 0;
      min-width: 0;
      overflow: hidden;
      opacity: 0;
      pointer-events: none;
      transform: translateY(-50%);
      transition: width 0.3s cubic-bezier(0.4, 0, 0.2, 1), opacity 0s 0.3s;

      ::v-deep(.v-field) {
        min-width: 0;
      }

      ::v-deep(.v-field__overlay) {
        background-color: rgb(var(--v-theme-surface));
      }
    }

    &--expanded &__field {
      width: 100%;
      opacity: 1;
      pointer-events: auto;
      transition: width 0.3s cubic-bezier(0.4, 0, 0.2, 1), opacity 0.3s 0s;

      ::v-deep(.v-field__input) {
        padding-right: 44px;
      }
    }

    &__toggle {
      position: relative;
      z-index: 1;
      flex: 0 0 auto;
      background: none;
    }
  }

  @media (prefers-reduced-motion: reduce) {
    .expandable-search__field,
    .expandable-search--expanded .expandable-search__field {
      transition: none;
    }
  }
</style>
