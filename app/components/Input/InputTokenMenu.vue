<script setup>
  const props = defineProps({
    tokens: {
      type: Array,
      default: () => []
    },
    label: {
      type: String,
      default: 'Insert token'
    },
    icon: {
      type: String,
      default: 'mdi-code-braces'
    },
    iconOnly: {
      type: Boolean,
      default: false
    },
    variant: {
      type: String,
      default: 'tonal'
    },
    disabled: {
      type: Boolean,
      default: false
    }
  });

  const emit = defineEmits(['insert']);

  const sortedTokens = computed(() => [...props.tokens].sort((a, b) => (
    (a.label || a.token).localeCompare(b.label || b.token)
  )));

  const insert = token => emit('insert', token);
</script>

<template>
  <v-menu
    location="bottom start"
    :max-height="360"
  >
    <template #activator="menuAttrs">
      <v-btn
        v-tooltip:top="iconOnly ? label : false"
        v-bind="menuAttrs.props"
        :aria-label="iconOnly ? label : undefined"
        :density="iconOnly ? 'comfortable' : undefined"
        :disabled="disabled || !tokens.length"
        :icon="iconOnly ? true : undefined"
        :prepend-icon="iconOnly ? undefined : icon"
        :rounded="iconOnly ? 'lg' : undefined"
        :size="iconOnly ? 'small' : undefined"
        :variant="variant"
      >
        <template v-if="!iconOnly">
          {{ label }}
        </template>
        <v-icon
          v-else
          :icon="icon"
        />
      </v-btn>
    </template>
    <v-list
      class="overflow-y-auto"
      density="compact"
      max-height="340"
    >
      <v-list-item
        v-for="token in sortedTokens"
        :key="token.token"
        :subtitle="`{${token.token}}`"
        :title="token.label"
        @click="insert(token.token)"
      />
    </v-list>
  </v-menu>
</template>
