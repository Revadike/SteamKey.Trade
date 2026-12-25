<script setup>
  import { useTheme } from 'vuetify';
  import { ApiReference } from '@scalar/api-reference';
  import '@scalar/api-reference/style.css';

  const supabase = useSupabaseClient();
  const theme = useTheme();
  const runtimeConfig = useRuntimeConfig();

  const supabaseUrl = (supabase.supabaseUrl || runtimeConfig.public.supabase?.url || '').replace(/\/$/, '');
  const title = 'API Docs';
  const breadcrumbs = [
    { title: 'Home', to: '/' },
    { title, disabled: true }
  ];

  const isDark = computed(() => theme.global.current.value.dark);

  const configuration = computed(() => ({
    url: `${supabaseUrl}/functions/v1/api-docs`,
    proxyUrl: '',
    darkMode: isDark.value,
    showSidebar: true,
    hideClientButton: true,
    hideDarkModeToggle: true,
    defaultOpenAllTags: false,
    showDeveloperTools: 'never',
    telemetry: false,
    persistAuth: false,
    agent: { disabled: true },
    mcp: {
      name: 'SteamKey.Trade',
      url: `${supabaseUrl}/functions/v1/mcp`
    },
    authentication: {
      preferredSecurityScheme: 'ApiKeyHeader'
    }
  }));

  useSeoMeta({ title, ogTitle: title });
</script>

<template>
  <s-page-content :breadcrumbs="breadcrumbs">
    <v-card
      class="api-docs-card flex-grow-1"
      elevation="0"
      variant="outlined"
    >
      <div class="api-docs-wrapper">
        <api-reference :configuration="configuration" />
      </div>
    </v-card>
  </s-page-content>
</template>

<style lang="scss">
  :root {
    --api-docs-font: Roboto, 'Segoe UI', sans-serif;
  }

  body {
    --api-docs-surface: rgb(255, 255, 255);
    --api-docs-background: rgb(255, 255, 255);
    --api-docs-on-surface: rgb(0, 0, 0);
    --api-docs-muted-border: rgba(0, 0, 0, 0.12);
    --api-docs-primary: rgb(54, 54, 54);
    --api-docs-primary-contrast: rgb(255, 255, 255);
  }

  body:has(.v-theme--dark) {
    --api-docs-surface: rgb(33, 33, 33);
    --api-docs-background: rgb(18, 18, 18);
    --api-docs-on-surface: rgb(255, 255, 255);
    --api-docs-muted-border: rgba(255, 255, 255, 0.12);
    --api-docs-primary: rgb(255, 255, 255);
    --api-docs-primary-contrast: rgb(0, 0, 0);
  }

  .api-docs-card {
    display: flex;
    flex: 1 1 auto;
    flex-direction: column;
    height: calc(100dvh - 148px);
    min-height: 480px;
    overflow: hidden;
    border-color: var(--api-docs-muted-border) !important;
    border-radius: 4px;
    background: var(--api-docs-surface);
    color: var(--api-docs-on-surface);
  }

  .api-docs-card > .v-card__loader {
    display: none;
  }

  html:has(.api-docs-card),
  body:has(.api-docs-card) {
    overflow-y: hidden;
  }

  .v-theme--dark .scalar-app {
    color-scheme: dark;
  }

  .v-theme--light .scalar-app {
    color-scheme: light;
  }

  .api-docs-card .scalar-app .markdown h2 {
    margin-top: 32px;
    padding-top: 24px;
    border-top: 1px solid var(--api-docs-muted-border);
    font-size: 1.125rem;
    letter-spacing: -0.01em;
  }

  .api-docs-card .scalar-app .introduction-description > :first-child .markdown h2 {
    margin-top: 0;
    padding-top: 0;
    border-top: none;
  }

  .api-docs-card .scalar-app .markdown h3 {
    margin-top: 24px;
  }

  .api-docs-card .scalar-app .markdown table {
    width: 100%;
    table-layout: auto;
    border-radius: 4px;
    overflow: hidden;
  }

  .api-docs-card .scalar-app .markdown th {
    background: color-mix(in srgb, var(--api-docs-on-surface) 4%, var(--api-docs-surface));
    font-weight: 500;
    text-align: left;
  }

  .api-docs-card .scalar-app .markdown th,
  .api-docs-card .scalar-app .markdown td {
    padding: 8px 12px;
    vertical-align: top;
  }

  .api-docs-card .scalar-app .markdown blockquote {
    padding: 10px 14px;
    border-left: 3px solid var(--api-docs-primary);
    border-radius: 4px;
    background: color-mix(in srgb, var(--api-docs-primary) 6%, transparent);
  }

  .api-docs-card .scalar-app .markdown pre {
    border-radius: 4px;
    border: 1px solid var(--api-docs-muted-border);
  }

  .api-docs-card .scalar-app .markdown a {
    text-decoration-color: color-mix(in srgb, var(--api-docs-on-surface) 35%, transparent);
    text-underline-offset: 2px;
  }

  .v-theme--dark .scalar-app {
    color-scheme: dark;
  }

  .v-theme--light .scalar-app {
    color-scheme: light;
  }

  .api-docs-card .scalar-app,
  body > .scalar-app {
    --scalar-font: var(--api-docs-font);
    --scalar-font-code: 'Roboto Mono', ui-monospace, SFMono-Regular, Consolas, monospace;
    --scalar-radius: 4px;
    --scalar-border-width: 1px;
    --scalar-background-1: var(--api-docs-surface);
    --scalar-background-2: color-mix(in srgb, var(--api-docs-on-surface) 4%, var(--api-docs-surface));
    --scalar-background-3: color-mix(in srgb, var(--api-docs-on-surface) 8%, var(--api-docs-surface));
    --scalar-background-accent: color-mix(in srgb, var(--api-docs-primary) 10%, transparent);
    --scalar-color-1: var(--api-docs-on-surface);
    --scalar-color-2: color-mix(in srgb, var(--api-docs-on-surface) 70%, transparent);
    --scalar-color-3: color-mix(in srgb, var(--api-docs-on-surface) 55%, transparent);
    --scalar-color-accent: var(--api-docs-primary);
    --scalar-border-color: var(--api-docs-muted-border);
    --scalar-sidebar-background-1: var(--api-docs-surface);
    --scalar-sidebar-color-1: var(--api-docs-on-surface);
    --scalar-sidebar-color-2: color-mix(in srgb, var(--api-docs-on-surface) 70%, transparent);
    --scalar-sidebar-border-color: var(--api-docs-muted-border);
    --scalar-sidebar-item-hover-background: color-mix(in srgb, var(--api-docs-on-surface) 5%, transparent);
    --scalar-sidebar-item-active-background: color-mix(in srgb, var(--api-docs-on-surface) 8%, transparent);
    --scalar-sidebar-search-background: color-mix(in srgb, var(--api-docs-on-surface) 4%, var(--api-docs-surface));
    --scalar-sidebar-search-border-color: var(--api-docs-muted-border);
    --scalar-button-1: var(--api-docs-primary);
    --scalar-button-1-hover: color-mix(in srgb, var(--api-docs-primary) 85%, var(--api-docs-on-surface));
    --scalar-button-1-color: var(--api-docs-primary-contrast);
    --scalar-link-color: var(--api-docs-on-surface);
    --scalar-link-color-hover: var(--api-docs-on-surface);
  }

  .api-docs-card > .api-docs-wrapper {
    display: flex;
    flex: 1 1 auto;
    flex-direction: column;
    min-height: 0;
  }

  .api-docs-wrapper > div {
    display: flex;
    flex: 1 1 auto;
    flex-direction: column;
    min-height: 0;
  }

  .api-docs-card .references-layout,
  body > .scalar-app .references-layout {
    --full-height: 100% !important;
    flex: 1 1 auto;
    height: auto;
    min-height: 0 !important;
    max-height: 100%;
  }

  .api-docs-card .references-layout {
    grid-template-rows: var(--scalar-header-height, 0px) minmax(0, 1fr) auto;
  }

  .api-docs-card .t-doc__sidebar {
    height: auto !important;
    max-height: 100% !important;
    min-height: 0 !important;
    overflow: hidden;
  }

  .api-docs-card .t-doc__sidebar > :first-child,
  .api-docs-card .t-doc__sidebar > .darklight-reference {
    flex: 0 0 auto;
  }

  .api-docs-card .t-doc__sidebar > .flex-1 {
    flex: 0 0 0;
  }

  .api-docs-card .t-doc__sidebar > :first-child {
    min-height: 0;
  }

  .api-docs-card .scalar-sidebar-items {
    flex: 1 1 0%;
    min-height: 0;
    overflow-y: auto;
  }

  .api-docs-card main.references-rendered {
    height: 100%;
    min-height: 0;
    overflow-y: auto;
    position: relative;
    background: transparent;
  }

  .api-docs-card .references-footer {
    border-top: 1px solid var(--api-docs-muted-border);
  }

  .api-docs-card .t-doc__header {
    border-bottom: 1px solid var(--api-docs-muted-border);
  }

  .api-docs-card .scalar-app .custom-scroll {
    scrollbar-color: color-mix(in srgb, var(--api-docs-on-surface) 25%, transparent) transparent;
  }

  @media (width < 1000px) {
    html:has(.api-docs-card),
    body:has(.api-docs-card) {
      overflow-y: auto;
    }

    .api-docs-card {
      flex: none;
      height: auto;
      min-height: 0;
    }

    .api-docs-card .references-layout {
      height: auto;
      max-height: none;
    }

    .api-docs-card main.references-rendered {
      height: auto;
      overflow: visible;
    }
  }

  dialog.scalar-dialog.scalar-modal[open],
  dialog.scalar-modal[open] {
    opacity: 1 !important;
    animation: none !important;
    transform: none !important;
    pointer-events: auto;
    visibility: visible;
  }

  dialog.scalar-dialog.scalar-modal::backdrop {
    animation: none !important;
    opacity: 1;
  }
</style>
