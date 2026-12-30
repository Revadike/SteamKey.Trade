<script setup>
  import DOMPurify from 'dompurify';
  import MarkdownIt from 'markdown-it';
  import { getErrorMessage } from '~/assets/js/errors';

  const props = defineProps({
    user: {
      type: Object,
      required: true
    }
  });

  const emit = defineEmits(['synced']);

  const snackbarStore = useSnackbarStore();
  const { setUser } = useAuthStore();
  const { user: authUser } = storeToRefs(useAuthStore());
  const { User } = useORM();
  const { isOpen, loading, onSubmit, close } = useDialog('dialog');

  const profile = ref(null);
  const selected = ref({});
  const fetching = ref(false);
  const loadError = ref(null);

  const md = new MarkdownIt({ html: false, linkify: true });
  const defaultLinkOpen = md.renderer.rules.link_open || ((tokens, idx, options, env, self) => self.renderToken(tokens, idx, options));
  md.renderer.rules.link_open = (tokens, idx, options, env, self) => {
    tokens[idx].attrSet('target', '_blank');
    tokens[idx].attrSet('rel', 'noopener noreferrer');
    return defaultLinkOpen(tokens, idx, options, env, self);
  };
  const loadErrorHtml = computed(() => DOMPurify.sanitize(md.renderInline(loadError.value ?? ''), {
    ADD_ATTR: ['target'],
    USE_PROFILES: { html: true }
  }));

  const fields = [
    { key: 'displayName', label: User.labels.displayName, type: 'text' },
    { key: 'customUrl', label: User.labels.customUrl, type: 'text' },
    { key: 'region', label: User.labels.region, type: 'text' },
    { key: 'avatar', label: User.labels.avatar, type: 'image' },
    { key: 'background', label: User.labels.background, type: 'image' }
  ];

  const normalizeImageUrl = value => value ? String(value).split(/[?#]/)[0] : null;

  const getComparableValue = (key, value) => {
    if (value === null || value === undefined || value === '') {
      return null;
    }

    return key === 'avatar' || key === 'background'
      ? normalizeImageUrl(value)
      : String(value);
  };

  const getRegionLabel = (value) => {
    if (!value) {
      return null;
    }

    return User.labels[value] || value;
  };

  const getFieldText = (key, value) => {
    if (!value) {
      return null;
    }

    return key === 'region' ? getRegionLabel(value) : String(value);
  };

  const rows = computed(() => fields.map((field) => {
    const current = props.user?.[field.key] ?? null;
    const next = profile.value?.[field.key] ?? null;
    const changed = Boolean(next)
      && getComparableValue(field.key, current) !== getComparableValue(field.key, next);

    return {
      ...field,
      current,
      next,
      currentText: getFieldText(field.key, current),
      nextText: getFieldText(field.key, next),
      selectable: changed,
      changed
    };
  }));

  const selectableRows = computed(() => rows.value.filter(row => row.selectable));
  const hasSelection = computed(() => selectableRows.value.some(row => selected.value[row.key]));

  const resetSelection = () => {
    selected.value = Object.fromEntries(rows.value.map(row => [row.key, row.selectable]));
  };

  const fetchProfile = async () => {
    fetching.value = true;
    loadError.value = null;
    profile.value = null;
    selected.value = {};

    try {
      profile.value = await new User(authUser.value.id).getSteamProfile();
      resetSelection();
    } catch (error) {
      console.error(error);
      loadError.value = await getErrorMessage(error, 'Could not load your Steam profile. Make sure your Steam profile is public at https://steamcommunity.com/my/edit/settings.');
      snackbarStore.set('error', loadError.value);
    } finally {
      fetching.value = false;
    }
  };

  watch(isOpen, (open) => {
    if (open) {
      fetchProfile();
    } else {
      profile.value = null;
      selected.value = {};
      loadError.value = null;
    }
  });

  const save = onSubmit(async () => {
    const keys = selectableRows.value
      .filter(row => selected.value[row.key])
      .map(row => row.key);

    if (!keys.length) {
      return false;
    }

    const instance = new User(authUser.value.id);
    for (const key of keys) {
      instance[key] = profile.value[key];
    }

    try {
      await instance.save();
    } catch (error) {
      if (error.code === '23505' && keys.includes('customUrl') && /custom_url/.test(error.message || '')) {
        snackbarStore.set('error', 'That custom URL is already in use by another user');
        return false;
      }

      throw error;
    }

    const updatedUser = instance.toObject();
    setUser({ ...authUser.value, ...updatedUser });
    emit('synced', updatedUser);
    return true;
  }, {
    success: 'Profile synced with Steam',
    error: 'Failed to update profile'
  });
</script>

<template>
  <s-dialog
    ref="dialog"
    width="640"
  >
    <template #activator="attrs">
      <slot
        name="activator"
        v-bind="attrs"
      />
    </template>
    <v-card :loading="fetching || loading">
      <v-card-title>
        Sync with Steam
      </v-card-title>
      <v-card-text>
        <p class="text-body-2 text-medium-emphasis mb-4">
          Choose which details to overwrite with the ones from your Steam profile.
        </p>

        <v-alert
          v-if="loadError"
          density="compact"
          type="error"
          variant="tonal"
        >
          <div class="d-flex align-center flex-wrap ga-2">
            <!-- eslint-disable vue/no-v-html -->
            <span v-html="loadErrorHtml" />
            <!-- eslint-enable vue/no-v-html -->
            <v-spacer />
            <v-btn
              size="small"
              variant="text"
              @click="fetchProfile"
            >
              Retry
            </v-btn>
          </div>
        </v-alert>

        <v-skeleton-loader
          v-else-if="fetching"
          type="list-item-avatar-three-line@5"
        />

        <template v-else-if="profile">
          <v-alert
            v-if="!selectableRows.length && !rows.some(row => row.next)"
            density="compact"
            type="info"
            variant="tonal"
          >
            No Steam profile details could be found. Make sure your Steam profile is public.
            <a
              class="text-decoration-underline"
              href="https://steamcommunity.com/my/edit/settings"
              rel="noopener noreferrer"
              target="_blank"
            >Update Steam privacy settings</a>
          </v-alert>

          <v-alert
            v-else-if="!selectableRows.length"
            density="compact"
            type="info"
            variant="tonal"
          >
            Your profile is already in sync with Steam.
          </v-alert>

          <v-table
            v-else
            class="sync-table"
          >
            <thead>
              <tr>
                <th class="sync-table__check" />
                <th class="sync-table__detail">
                  Detail
                </th>
                <th>Current</th>
                <th class="sync-table__arrow" />
                <th>Steam</th>
              </tr>
            </thead>
            <tbody>
              <tr
                v-for="row in rows"
                :key="row.key"
                :class="{ 'sync-table__row--disabled': !row.selectable }"
              >
                <td class="sync-table__check">
                  <v-checkbox-btn
                    :disabled="!row.selectable"
                    :model-value="selected[row.key]"
                    @update:model-value="selected[row.key] = $event"
                  />
                </td>
                <td>
                  <div class="d-flex align-center flex-wrap ga-2">
                    <span class="font-weight-medium">{{ row.label }}</span>
                    <v-chip
                      v-if="!row.next"
                      size="x-small"
                      variant="tonal"
                    >
                      Not on Steam
                    </v-chip>
                    <v-chip
                      v-else-if="!row.changed"
                      color="success"
                      size="x-small"
                      variant="tonal"
                    >
                      Up to date
                    </v-chip>
                  </div>
                </td>
                <td>
                  <div
                    v-if="row.type === 'image'"
                    class="sync-preview"
                    :class="{ 'sync-preview--background': row.key === 'background' }"
                  >
                    <img
                      v-if="row.current"
                      :alt="`Current ${row.label.toLowerCase()}`"
                      :src="row.current"
                    >
                    <span v-else>Not set</span>
                  </div>
                  <span
                    v-else
                    :class="{ 'text-disabled': !row.currentText }"
                  >
                    {{ row.currentText || 'Not set' }}
                  </span>
                </td>
                <td class="sync-table__arrow">
                  <v-icon
                    class="text-medium-emphasis"
                    icon="mdi-arrow-right"
                    size="small"
                  />
                </td>
                <td>
                  <div
                    v-if="row.type === 'image'"
                    class="sync-preview"
                    :class="{ 'sync-preview--background': row.key === 'background' }"
                  >
                    <img
                      v-if="row.next"
                      :alt="`Steam ${row.label.toLowerCase()}`"
                      :src="row.next"
                    >
                    <span v-else>None</span>
                  </div>
                  <span
                    v-else
                    :class="{ 'text-disabled': !row.nextText }"
                  >
                    {{ row.nextText || 'None' }}
                  </span>
                </td>
              </tr>
            </tbody>
          </v-table>
        </template>
      </v-card-text>
      <v-divider />
      <v-card-actions>
        <v-btn
          :disabled="loading"
          variant="text"
          @click="close"
        >
          Cancel
        </v-btn>
        <v-spacer />
        <v-btn
          color="primary"
          :disabled="!hasSelection || fetching || loading"
          :loading="loading"
          variant="tonal"
          @click="save"
        >
          Save
        </v-btn>
      </v-card-actions>
    </v-card>
  </s-dialog>
</template>

<style lang="scss" scoped>
  .sync-table {
    background: transparent;

    th, td {
      padding: 8px 12px;
    }

    .sync-table__check {
      width: 40px;
      padding-left: 4px;
      padding-right: 0;
    }

    .sync-table__arrow {
      width: 40px;
      padding: 8px 4px;
      text-align: center;
    }

    .sync-table__row--disabled td:not(:first-child) {
      opacity: 0.55;
    }

    .sync-preview {
      margin: 4px 0;
    }

    tbody tr:last-child td {
      border-bottom: 0;
    }
  }

  .sync-preview {
    display: flex;
    align-items: center;
    justify-content: center;

    width: 64px;
    height: 64px;
    overflow: hidden;

    border: 1px solid rgba(var(--v-border-color), var(--v-border-opacity));
    border-radius: 4px;

    background: rgba(var(--v-theme-on-surface), 0.04);

    font-size: 0.7rem;
    color: rgba(var(--v-theme-on-surface), 0.6);

    img {
      width: 100%;
      height: 100%;
      object-fit: cover;
    }
  }

  .sync-preview--background {
    width: 128px;
    height: 72px;
  }
</style>
