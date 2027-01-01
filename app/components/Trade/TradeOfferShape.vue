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

  const getCopies = (side, appId) => side.copies?.get(Number(appId)) ?? 1;

  const isBlacklisted = (side, appId) => side.blacklisted?.has(Number(appId)) ?? false;
  const getRegionWarning = (side, appId) => side.regionWarnings?.[appId] || null;
  const getCombinedSiblings = (side, appId) => side.combined?.[appId] || [];
  const getCombinedTooltip = siblings => `Combined with: ${siblings.map(sibling => sibling.title || `App ${sibling.id}`).join(', ')}`;
  const getRegionOverlayLabel = warning => warning.status === 'mismatch' ? 'Region mismatch' : 'Verify region';

  const normalizeCopies = value => Math.max(1, Math.round(Number(value)) || 1);
  const updateCopies = (side, appId, value) => {
    emit('update:copies', side.key, appId, normalizeCopies(value));
  };
  const updateCopiesFromInput = (event, side, appId) => {
    const value = Math.round(Number(event.target.value));
    if (value >= 1) {
      updateCopies(side, appId, value);
    }
  };
  const commitCopies = (event, side, appId) => {
    const value = normalizeCopies(event.target.value);
    updateCopies(side, appId, value);
    event.target.value = value;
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
              <!-- eslint-disable vue/valid-v-memo -->
              <div
                v-for="app in side.apps"
                :key="app.id"
                v-memo="[
                  app.id,
                  app.title,
                  app.header,
                  side.key,
                  isBlacklisted(side, app.id),
                  getRegionWarning(side, app.id)?.status || '',
                  getRegionWarning(side, app.id)?.message || '',
                  getCombinedSiblings(side, app.id).length,
                  getCopies(side, app.id),
                ]"
                class="app-tile"
                :class="{
                  'app-tile--blacklisted': isBlacklisted(side, app.id),
                  'app-tile--region': !isBlacklisted(side, app.id) && Boolean(getRegionWarning(side, app.id)),
                  [`app-tile--region-${getRegionWarning(side, app.id)?.status}`]: !isBlacklisted(side, app.id) && Boolean(getRegionWarning(side, app.id)),
                }"
              >
                <button
                  class="mdi mdi-close app-tile__remove"
                  :title="`Remove ${app.title || `Unknown app ${app.id}`}`"
                  type="button"
                  @click.stop="emit('remove', side.key, app.id)"
                />
                <div
                  v-if="isBlacklisted(side, app.id)"
                  class="app-tile__overlay app-tile__overlay--blocked"
                  :title="`${app.title || `Unknown app ${app.id}`} is blacklisted, please remove`"
                >
                  <i
                    aria-hidden="true"
                    class="mdi mdi-block-helper"
                  />
                  <span>Blacklisted</span>
                </div>
                <div
                  v-else-if="getRegionWarning(side, app.id)"
                  class="app-tile__overlay app-tile__overlay--blocked"
                  :class="`app-tile__overlay--${getRegionWarning(side, app.id).status}`"
                  :title="getRegionWarning(side, app.id).message"
                >
                  <i
                    aria-hidden="true"
                    class="mdi mdi-earth-off"
                  />
                  <span>{{ getRegionOverlayLabel(getRegionWarning(side, app.id)) }}</span>
                </div>
                <div
                  v-else-if="getCombinedSiblings(side, app.id).length"
                  class="app-tile__overlay app-tile__overlay--combined"
                  :title="getCombinedTooltip(getCombinedSiblings(side, app.id))"
                >
                  <i
                    aria-hidden="true"
                    class="mdi mdi-link-variant"
                  />
                  <span>Combined</span>
                </div>
                <a
                  class="app-tile__media d-block"
                  :href="`/app/${app.id}`"
                  rel="noopener"
                  target="_blank"
                  :title="app.title || `Unknown app ${app.id}`"
                >
                  <img
                    :alt="app.title"
                    class="app-tile__image"
                    decoding="async"
                    loading="lazy"
                    :src="app.header || `https://shared.cloudflare.steamstatic.com/store_item_assets/steam/apps/${app.id}/header.jpg`"
                    @error="event => {
                      event.currentTarget.src = '/applogo.svg';
                    }"
                  >
                </a>
                <div class="app-tile__copies">
                  <button
                    aria-label="Decrease copies"
                    class="mdi mdi-minus app-tile__step"
                    :disabled="getCopies(side, app.id) <= 1"
                    :title="getCopies(side, app.id) <= 1 ? 'Minimum is 1' : 'Decrease copies'"
                    type="button"
                    @click.stop="updateCopies(side, app.id, getCopies(side, app.id) - 1)"
                  />
                  <input
                    :aria-label="`Copies of ${app.title || `Unknown app ${app.id}`}`"
                    class="app-tile__count"
                    inputmode="numeric"
                    type="text"
                    :value="getCopies(side, app.id)"
                    @change="event => commitCopies(event, side, app.id)"
                    @input="event => updateCopiesFromInput(event, side, app.id)"
                  >
                  <button
                    aria-label="Increase copies"
                    class="mdi mdi-plus app-tile__step"
                    type="button"
                    @click.stop="updateCopies(side, app.id, getCopies(side, app.id) + 1)"
                  />
                </div>
              </div>
              <!-- eslint-enable vue/valid-v-memo -->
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
    flex: 0 0 auto;
    width: auto;

    ::v-deep(.v-field) {
      width: auto;
      border-radius: 4px;
      transition: background-color 0.2s;
    }

    &:hover ::v-deep(.v-field) {
      background: rgba(var(--v-theme-on-surface), 0.08);
    }

    ::v-deep(.v-field--focused) {
      background: rgba(var(--v-theme-on-surface), 0.12);
    }

    ::v-deep(.v-field__field) {
      flex: 0 0 auto;
      width: auto;
    }

    ::v-deep(.v-field__input) {
      padding: 0;
    }

    ::v-deep(input) {
      flex: 0 0 auto;
      width: auto;
      field-sizing: content;
      font-weight: 700;
      text-align: right;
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
    content-visibility: auto;
    contain-intrinsic-block-size: auto 82px;
    transition: box-shadow 0.2s;

    &:hover,
    &:focus-within {
      box-shadow: 0 2px 10px rgba(0, 0, 0, 0.3);

      .app-tile__remove {
        opacity: 1;
      }
    }

    &--blacklisted,
    &--region {
      border-color: rgb(var(--tile-accent));
      box-shadow: 0 0 0 1px rgb(var(--tile-accent));

      &:hover,
      &:focus-within {
        box-shadow: 0 0 0 1px rgb(var(--tile-accent)), 0 2px 10px rgba(0, 0, 0, 0.3);
      }

      .app-tile__remove {
        opacity: 1;
        color: rgb(var(--tile-accent));
      }
    }

    &--blacklisted,
    &--region-mismatch {
      --tile-accent: var(--v-theme-error);
    }

    &--region-warning {
      --tile-accent: var(--v-theme-warning);
    }
  }

  .app-tile__overlay {
    position: absolute;
    inset: 0;
    z-index: 2;
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    gap: 2px;
    font-size: 0.65rem;
    font-weight: 700;
    letter-spacing: 0.08em;
    line-height: 1.1;
    text-align: center;
    text-transform: uppercase;
    user-select: none;

    i {
      font-size: 18px;
      line-height: 18px;
    }

    &--blocked {
      padding: 4px;
      background: rgba(var(--v-theme-error), 0.82);
      color: rgb(var(--v-theme-on-error));
      cursor: not-allowed;
    }

    &--mismatch {
      background: rgba(var(--v-theme-error), 0.85);
      color: rgb(var(--v-theme-on-error));
    }

    &--warning {
      background: rgba(var(--v-theme-warning), 0.9);
      color: rgb(var(--v-theme-on-warning));
    }

    &--combined {
      inset: 0 0 auto 0;
      aspect-ratio: 460 / 215;
      background: rgba(0, 0, 0, 0.5);
      color: #fff;
      cursor: default;
    }
  }

  .app-tile__media {
    aspect-ratio: 460 / 215;
    overflow: hidden;
    background: rgb(var(--v-theme-surface-variant)) url('/applogo.svg') center / cover no-repeat;
  }

  .app-tile__image {
    display: block;
    width: 100%;
    height: 100%;
    object-fit: cover;
  }

  .app-tile__copies {
    position: relative;
    z-index: 2;
    display: grid;
    grid-template-columns: 28fr 34fr 28fr;
    height: 40px;
    background: rgb(var(--v-theme-surface));
  }

  .app-tile__step {
    position: relative;
    display: grid;
    place-items: center;
    min-width: 0;
    padding: 0;
    border: 0;
    background: transparent;
    color: rgba(var(--v-theme-on-surface), 0.87);
    cursor: pointer;
    font-size: 18px;

    &::after {
      position: absolute;
      top: 9px;
      bottom: 9px;
      width: 1px;
      background: rgba(var(--v-theme-on-surface), 0.12);
      content: '';
    }

    &:first-child::after {
      right: 0;
    }

    &:last-child::after {
      left: 0;
    }

    &:disabled {
      cursor: default;
      opacity: 0.26;
    }

    &:not(:disabled):hover {
      background: rgba(var(--v-theme-on-surface), 0.08);
    }
  }

  .app-tile__count {
    width: 100%;
    min-width: 0;
    height: 100%;
    padding: 0 6px;
    border: 0;
    outline: 0;
    background: transparent;
    color: rgba(var(--v-theme-on-surface), 0.87);
    font: inherit;
    font-size: 16px;
    text-align: center;

    &:focus {
      background: rgba(var(--v-theme-on-surface), 0.08);
    }
  }

  .app-tile__remove {
    position: absolute;
    top: 2px;
    right: 2px;
    z-index: 3;
    display: grid;
    place-items: center;
    width: 32px;
    height: 32px;
    padding: 0;
    border: 0;
    border-radius: 50%;
    background: rgba(var(--v-theme-surface), 0.85);
    box-shadow: rgba(0, 0, 0, 0.2) 0 3px 1px -2px, rgba(0, 0, 0, 0.14) 0 2px 2px 0, rgba(0, 0, 0, 0.12) 0 1px 5px 0;
    color: rgba(var(--v-theme-on-surface), 0.87);
    cursor: pointer;
    font-size: 15px;
    opacity: 0;
    transition: opacity 0.2s;
  }

  .app-tile--blacklisted .app-tile__copies,
  .app-tile--region .app-tile__copies {
    position: static;
    z-index: auto;
  }

  @media (hover: none) {
    .app-tile__remove {
      opacity: 1;
    }
  }
</style>
