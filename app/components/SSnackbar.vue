<script setup>
  import DOMPurify from 'dompurify';
  import MarkdownIt from 'markdown-it';

  const md = new MarkdownIt({ html: false, linkify: true });
  const defaultLinkOpen = md.renderer.rules.link_open || ((tokens, idx, options, env, self) => self.renderToken(tokens, idx, options));
  md.renderer.rules.link_open = (tokens, idx, options, env, self) => {
    tokens[idx].attrSet('target', '_blank');
    tokens[idx].attrSet('rel', 'noopener noreferrer');
    return defaultLinkOpen(tokens, idx, options, env, self);
  };

  const store = useSnackbarStore();
  const messageHtml = computed(() => DOMPurify.sanitize(md.renderInline(store.message ?? ''), {
    ADD_ATTR: ['target'],
    USE_PROFILES: { html: true }
  }));
</script>

<template>
  <v-snackbar
    v-model="store.visible"
    :close-on-back="false"
    close-on-content-click
    :color="store.type"
    :location="$vuetify.display.xs ? 'bottom' : 'top right'"
    :multi-line="$vuetify.display.xs"
    :timeout="store.timeout || 10000"
    timer="white"
    :width="$vuetify.display.xs ? 'calc(100% - 24px)' : undefined"
  >
    <!-- eslint-disable vue/no-v-html -->
    <div
      class="snackbar-message"
      v-html="messageHtml"
    />
    <!-- eslint-enable vue/no-v-html -->
    <template #actions="{ attrs }">
      <v-btn
        :color="store.type"
        icon
        size="small"
        title="Sluiten"
        v-bind="attrs"
        @click="store.visible = false"
      >
        <v-icon
          icon="mdi-close"
          size="small"
        />
      </v-btn>
    </template>
  </v-snackbar>
</template>

<style lang="scss" scoped>
  .snackbar-message {
    :deep(a) {
      color: inherit;
      text-decoration: underline;
    }
  }

  .v-snackbar__timer {
    opacity: .5;
  }
</style>
