<script setup>
  const props = defineProps({
    titles: {
      type: Object,
      default: () => ({})
    },
    height: {
      type: Number,
      default: 150
    }
  });

  const appIds = defineModel({
    type: Array,
    default: () => []
  });

  const getTitle = appId => props.titles[appId] || `App ${appId}`;

  const getHeader = appId => `https://shared.cloudflare.steamstatic.com/store_item_assets/steam/apps/${appId}/header.jpg`;

  const removeApp = (appId) => {
    appIds.value = appIds.value.filter(id => id !== appId);
  };
</script>

<template>
  <div class="vault-key-apps">
    <div class="vault-key-apps__images d-flex">
      <div
        v-for="(appId, index) in appIds"
        :key="appId"
        class="vault-key-apps__item"
      >
        <nuxt-link
          rel="noopener"
          target="_blank"
          :to="`/app/${appId}`"
        >
          <v-img
            v-ripple
            :alt="getTitle(appId)"
            cover
            :height="height"
            lazy-src="/applogo.svg"
            :src="getHeader(appId)"
          />
        </nuxt-link>
        <v-btn
          v-if="index"
          v-tooltip:bottom="`Remove ${getTitle(appId)}`"
          class="vault-key-apps__remove"
          icon="mdi-close"
          size="x-small"
          @click="removeApp(appId)"
        />
      </div>
    </div>
  </div>
</template>

<style lang="scss" scoped>
  .vault-key-apps {
    display: flex;
    align-items: center;
    gap: 8px;

    &__images {
      flex: 1 1 auto;
      min-width: 0;
    }

    &__item {
      position: relative;
      flex: 1 1 0;
      min-width: 0;

      &:hover,
      &:focus-within {
        .vault-key-apps__remove {
          opacity: 1;
        }
      }
    }

    &__remove {
      position: absolute;
      top: 2px;
      right: 2px;
      z-index: 2;
      background: rgba(var(--v-theme-surface), 0.8);
      opacity: 0;
      transition: opacity 0.2s ease;
    }
  }

  @media (hover: none) {
    .vault-key-apps__remove {
      opacity: 1;
    }
  }
</style>
