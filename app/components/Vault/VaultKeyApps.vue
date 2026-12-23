<script setup>
  const props = defineProps({
    titles: {
      type: Object,
      default: () => ({})
    },
    height: {
      type: Number,
      default: 150
    },
    disabled: {
      type: Boolean,
      default: false
    },
    hideAdd: {
      type: Boolean,
      default: false
    }
  });

  const appIds = defineModel({
    type: Array,
    default: () => []
  });

  const addedTitles = reactive({});
  const menuOpen = ref(false);
  const selectedApp = ref(null);

  const getTitle = appId => props.titles[appId] || addedTitles[appId] || `App ${appId}`;

  const getHeader = appId => `https://shared.cloudflare.steamstatic.com/store_item_assets/steam/apps/${appId}/header.jpg`;

  const addApp = ({ appid, title }) => {
    addedTitles[appid] = title;

    if (!appIds.value.includes(appid)) {
      appIds.value = [...appIds.value, appid];
    }

    selectedApp.value = null;
    menuOpen.value = false;
  };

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
    <v-menu
      v-if="!disabled && !hideAdd"
      v-model="menuOpen"
      :close-on-content-click="false"
      location="bottom end"
    >
      <template #activator="{ props: activatorProps }">
        <v-btn
          v-tooltip:left="'Also activates another app'"
          v-bind="activatorProps"
          class="vault-key-apps__add"
          icon="mdi-plus-box-multiple"
          size="small"
          variant="tonal"
        />
      </template>
      <v-card>
        <v-card-text>
          <input-app-search
            v-model="selectedApp"
            autofocus
            label="Search app"
            @select="addApp"
          />
        </v-card-text>
      </v-card>
    </v-menu>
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

    &__add {
      flex: 0 0 auto;
    }
  }

  @media (hover: none) {
    .vault-key-apps__remove {
      opacity: 1;
    }
  }
</style>
