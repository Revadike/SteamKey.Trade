<script setup>
  defineProps({
    sides: {
      type: Array,
      required: true
    }
  });

  const emit = defineEmits(['remove', 'update:copies', 'update:total']);

  const sideMeta = {
    sender: { title: 'Offered', icon: 'mdi-arrow-top-right' },
    receiver: { title: 'Requested', icon: 'mdi-arrow-bottom-left' }
  };

  const getCopies = (side, appId) => side.copies[appId] || 1;

  const isBlacklisted = (side, appId) => side.blacklisted?.includes(Number(appId)) ?? false;

  const updateCopies = (side, appId, value) => {
    emit('update:copies', side.key, appId, Math.max(1, Math.round(Number(value)) || 1));
  };

  // Wide tiles capped at 160px: the basis keeps them from shrinking below the
  // intended column count, while wide cards fit as many as possible per row
  const getTilesStyle = (count) => {
    if (!count) {
      return {};
    }

    const columns = count > 4 ? 3 : Math.min(count, 2);
    return { '--app-tile-basis': `calc((100% - ${(columns - 1) * 8}px) / ${columns})` };
  };
</script>

<template>
  <v-card class="offer-shape d-flex flex-column">
    <v-card-title class="text-button">
      <v-icon
        v-tooltip:bottom="'Choose how many apps from each side make up the trade'"
        icon="mdi-information"
        start
      />
      Shape your offer
    </v-card-title>

    <v-divider />

    <v-card-text class="offer-shape__body pa-0">
      <template
        v-for="(side, index) in sides"
        :key="side.key"
      >
        <div class="offer-side">
          <div class="offer-side__header d-flex align-center justify-space-between ga-2">
            <span class="offer-side__label text-overline d-flex align-center ga-1">
              <v-icon
                :icon="sideMeta[side.key].icon"
                size="14"
              />
              {{ sideMeta[side.key].title }}
            </span>

            <v-number-input
              v-if="side.apps.length"
              class="offer-side__total"
              control-variant="hidden"
              density="compact"
              hide-details
              :max="side.max"
              :min="side.min"
              :model-value="side.total"
              :suffix="`/ ${side.max}`"
              variant="plain"
              @update:model-value="value => emit('update:total', side.key, value)"
            />
          </div>

          <v-slider
            v-if="side.max > side.min"
            class="offer-side__slider"
            color="primary"
            hide-details
            :max="side.max"
            :min="side.min"
            :model-value="side.total"
            step="1"
            thumb-label
            track-color="on-surface"
            track-size="6"
            type="number"
            variant="plain"
            @update:model-value="value => emit('update:total', side.key, value)"
          />

          <div class="offer-side__content">
            <div
              v-if="!side.apps.length"
              class="offer-side__empty text-medium-emphasis"
            >
              <v-icon
                icon="mdi-gamepad-variant-outline"
                size="22"
              />
              <span class="text-caption">Select apps to trade</span>
            </div>

            <div
              v-else
              class="app-tiles"
              :style="getTilesStyle(side.apps.length)"
            >
              <div
                v-for="app in side.apps"
                :key="app.id"
                class="app-tile"
                :class="{ 'app-tile--blacklisted': isBlacklisted(side, app.id) }"
              >
                <v-btn
                  v-tooltip:top="`Remove ${app.title || `Unknown app ${app.id}`}`"
                  class="app-tile__remove"
                  icon="mdi-close"
                  size="x-small"
                  @click.stop="emit('remove', side.key, app.id)"
                />
                <v-icon
                  v-if="side.mandatory.includes(app.id)"
                  v-tooltip:top="'Always included in this trade'"
                  class="app-tile__lock"
                  color="warning"
                  icon="mdi-lock"
                  size="12"
                />
                <div
                  v-if="isBlacklisted(side, app.id)"
                  v-tooltip:top="`${app.title || `Unknown app ${app.id}`} is blacklisted, please remove`"
                  class="app-tile__blacklist"
                >
                  <v-icon
                    icon="mdi-block-helper"
                    size="18"
                  />
                  <span>Blacklisted</span>
                </div>
                <nuxt-link
                  class="app-tile__media d-block"
                  rel="noopener"
                  target="_blank"
                  :to="`/app/${app.id}`"
                >
                  <v-img
                    v-ripple
                    v-tooltip:top="app.title || `Unknown app ${app.id}`"
                    :alt="app.title"
                    class="h-100 w-100"
                    cover
                    lazy-src="/applogo.svg"
                    :src="app.header || `https://shared.cloudflare.steamstatic.com/store_item_assets/steam/apps/${app.id}/header.jpg`"
                  />
                </nuxt-link>
                <v-number-input
                  control-variant="split"
                  density="compact"
                  hide-details
                  inset
                  :min="1"
                  :model-value="getCopies(side, app.id)"
                  tile
                  variant="solo"
                  @update:model-value="value => updateCopies(side, app.id, value)"
                >
                  <template #decrement="{ props }">
                    <v-btn
                      v-bind="props"
                      density="comfortable"
                      size="small"
                    />
                  </template>
                  <template #increment="{ props }">
                    <v-btn
                      v-bind="props"
                      density="comfortable"
                      size="small"
                    />
                  </template>
                </v-number-input>
              </div>
            </div>
          </div>
        </div>

        <div
          v-if="index === 0"
          class="offer-divider d-flex align-center ga-2"
        >
          <v-divider />
          <v-icon
            class="offer-divider__icon"
            icon="mdi-swap-vertical"
            size="24"
          />
          <v-divider />
        </div>
      </template>
    </v-card-text>
  </v-card>
</template>

<style lang="scss" scoped>
  .offer-shape {
    flex-grow: 1;

    @media (min-width: 1280px) {
      position: sticky;
      top: calc(var(--v-layout-top, 64px) + 16px);
      max-height: calc(100vh - var(--v-layout-top, 64px) - 32px);
    }

    .offer-shape__body {
      display: grid;
      grid-template-rows: 1fr auto 1fr;
      flex: 1 1 auto;
      min-height: 0;
      overflow: hidden;
    }
  }

  .offer-side__label {
    font-size: 0.7rem;
    letter-spacing: 0.1em;
    opacity: 0.7;
  }

  .offer-side__total {
    max-width: 80px;

    ::v-deep(.v-field) {
      border-radius: 4px;
      transition: background-color 0.2s;
    }

    &:hover ::v-deep(.v-field) {
      background: rgba(var(--v-theme-on-surface), 0.08);
    }

    ::v-deep(.v-field--focused) {
      background: rgba(var(--v-theme-on-surface), 0.12);
    }

    ::v-deep(.v-field__input) {
      padding: 0;
    }

    ::v-deep(input) {
      font-weight: 700;
      text-align: right;
      width: 100%;
    }

    ::v-deep(.v-text-field__suffix) {
      height: 100%;
      padding: 0;
    }

    ::v-deep(.v-text-field__suffix__text) {
      padding-inline-start: 4px;
      font-weight: 400;
      opacity: 0.6;
    }
  }

  .offer-side__header {
    flex-shrink: 0;
  }

  .offer-side__slider {
    margin: 2px 0 10px;
    flex: 0 0 auto;

    ::v-deep(.v-slider-thumb__surface) {
      box-shadow: 0 1px 4px rgba(0, 0, 0, 0.35);
    }
  }

  .offer-side__content {
    display: flex;
    flex-direction: column;
    flex: 1 1 auto;
    min-height: 0;
    overflow-x: hidden;
    overflow-y: auto;
    scrollbar-width: thin;
  }

  .offer-side__empty {
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    flex: 1 1 auto;
    gap: 2px;
    width: 100%;
    min-height: 0;
    padding: 18px 0;
    border: 1px dashed rgba(var(--v-border-color), calc(var(--v-border-opacity) * 2));
    border-radius: 8px;
  }

  .offer-side {
    display: flex;
    flex-direction: column;
    min-height: 0;
    padding: 16px 36px;
    overflow: hidden;
  }

  .offer-divider {
    margin: 0;
    flex-shrink: 0;
    opacity: 0.8;

    .offer-divider__icon {
      opacity: 0.6;
    }
  }

  .app-tiles {
    display: flex;
    flex-wrap: wrap;
    flex-shrink: 0;
    gap: 8px;
    justify-content: center;
    align-content: flex-start;
    width: 100%;
    margin: auto 0;
  }

  .app-tile {
    position: relative;
    flex: 0 1 var(--app-tile-basis, 160px);
    max-width: 160px;
    overflow: hidden;
    border: 1px solid rgba(var(--v-border-color), var(--v-border-opacity));
    border-radius: 8px;
    background: rgb(var(--v-theme-surface));
    transition: box-shadow 0.2s;

    &:hover,
    &:focus-within {
      box-shadow: 0 2px 10px rgba(0, 0, 0, 0.3);

      .app-tile__remove {
        opacity: 1;
      }
    }

    &--blacklisted {
      border-color: rgb(var(--v-theme-error));
      box-shadow: 0 0 0 1px rgb(var(--v-theme-error));

      &:hover,
      &:focus-within {
        box-shadow: 0 0 0 1px rgb(var(--v-theme-error)), 0 2px 10px rgba(0, 0, 0, 0.3);
      }

      .app-tile__remove {
        color: rgb(var(--v-theme-error));
        opacity: 1;
      }
    }
  }

  .app-tile__blacklist {
    position: absolute;
    inset: 0;
    z-index: 1;
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    gap: 2px;
    background: rgba(var(--v-theme-error), 0.82);
    color: rgb(var(--v-theme-on-error));
    cursor: not-allowed;
    font-size: 0.65rem;
    font-weight: 700;
    letter-spacing: 0.08em;
    text-transform: uppercase;
    user-select: none;
  }

  .app-tile__media {
    aspect-ratio: 460 / 215;
    background: rgb(var(--v-theme-surface-variant));
  }

  .app-tile__remove {
    position: absolute;
    top: 2px;
    right: 2px;
    z-index: 2;
    background: rgba(var(--v-theme-surface), 0.8);
    opacity: 0;
    transition: opacity 0.2s;
  }

  .app-tile__lock {
    position: absolute;
    top: 3px;
    left: 3px;
    z-index: 2;
    background: rgba(var(--v-theme-surface), 0.8);
    border-radius: 50%;
    padding: 3px;
  }

  @media (hover: none) {
    .app-tile__remove {
      opacity: 1;
    }
  }
</style>
