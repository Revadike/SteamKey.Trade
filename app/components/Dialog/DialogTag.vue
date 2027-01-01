<script setup>
  const props = defineProps({
    apps: {
      type: Array,
      default: () => []
    },
    collectionType: {
      type: String,
      default: null
    },
    context: {
      type: String,
      default: null
    },
    defer: {
      type: Boolean,
      default: false
    },
    groupIds: {
      type: Array,
      default: () => []
    },
    mode: {
      type: String,
      default: 'collection'
    },
    ownerId: {
      type: String,
      default: null
    },
    tag: {
      type: Object,
      default: null
    }
  });

  const emit = defineEmits(['submit']);

  const { loading, onSubmit, close, isOpen, open } = useDialog('dialog');
  const supabase = useSupabaseClient();
  const { Collection, Tag, VaultEntry } = useORM();
  const tagsStore = useTagsStore();
  const snackbarStore = useSnackbarStore();
  const authStore = useAuthStore();

  const selectedSlug = ref(null);
  const value = ref(null);
  const isPrivate = ref(false);
  const vaultBackedIds = ref(new Set());
  const stockLoading = ref(false);
  let stockRequestId = 0;

  const isEditing = computed(() => Boolean(props.tag));
  const contextType = computed(() => props.context || (props.mode === 'vault' ? 'vault' : props.collectionType));
  const isTradelist = computed(() => props.collectionType === Collection.enums.type.tradelist || contextType.value === Collection.enums.type.tradelist);
  const effectiveOwnerId = computed(() => props.ownerId || authStore.user?.id || null);

  const selectedDefinition = computed(() => (
    selectedSlug.value ? tagsStore.resolveTag(selectedSlug.value) : (isEditing.value ? tagsStore.resolveTag(props.tag) : null)
  ));
  const activeTagId = computed(() => (
    isEditing.value ? (props.tag?.tagId ?? selectedDefinition.value?.id ?? null) : (selectedDefinition.value?.id ?? null)
  ));

  const availableTags = computed(() => {
    if (props.context) {
      return tagsStore.getDefinitionsForContext(props.context);
    }

    if (props.mode === 'import') {
      return Tag.definitions
        .filter(definition => !Tag.COUNT_SLUGS.includes(definition.slug))
        .filter(definition => definition.types.includes('vault') || [Tag.enums.slug.mayKeep, Tag.enums.slug.noOffers, Tag.enums.slug.note].includes(definition.slug))
        .map(definition => tagsStore.resolveTag(definition.slug) || definition);
    }

    return tagsStore.getDefinitionsForContext(contextType.value);
  });

  const target = computed(() => {
    if (props.mode === 'import' || props.mode === 'vault') {
      return props.mode;
    }

    if (isEditing.value) {
      return props.tag?.target || (Object.values(Tag.enums.stockSource).includes(props.tag?.source) ? 'stock' : 'collection');
    }

    return isTradelist.value && selectedDefinition.value?.scope === Tag.enums.scope.stock ? 'stock' : 'collection';
  });

  const targetGroupIds = computed(() => {
    if (props.mode !== 'vault') {
      return [];
    }

    const editGroupId = props.tag?.vaultGroupId ?? null;
    if (isEditing.value && editGroupId) {
      return [editGroupId];
    }

    return [...new Set([...(props.groupIds || []), editGroupId].filter(Boolean))];
  });

  const collectionTargets = computed(() => {
    const editCollectionId = props.tag?.collectionId ?? null;
    const editAppId = props.tag?.appId ?? null;
    const targets = props.apps.map((app) => {
      const embedded = app?.collection?.[0];
      const collectionId = embedded?.collectionId
        ?? embedded?.[Collection.apps.fields.collectionId]
        ?? (editCollectionId && Number(app.id) === Number(editAppId) ? editCollectionId : null);

      return collectionId ? { app, collectionId } : null;
    }).filter(Boolean);

    return targets.length || !editCollectionId || editAppId == null
      ? targets
      : [{ app: { id: editAppId }, collectionId: editCollectionId }];
  });

  const stockTargetApps = computed(() => (
    props.apps.length ? props.apps : (props.tag?.appId != null ? [{ id: props.tag.appId }] : [])
  ));
  const stockEligibleApps = computed(() => props.apps.filter(app => !vaultBackedIds.value.has(String(app.id))));
  const skippedVaultCount = computed(() => props.apps.length - stockEligibleApps.value.length);

  const isVaultDerivedEdit = computed(() => target.value === 'stock' && props.tag?.source === Tag.enums.stockSource.vault);
  const isVaultDerivedCountEdit = computed(() => isVaultDerivedEdit.value && Tag.COUNT_SLUGS.includes(selectedDefinition.value?.slug));
  const isVaultDerivedReadOnly = computed(() => isVaultDerivedEdit.value && (!isVaultDerivedCountEdit.value || props.defer));
  const showDelete = computed(() => isEditing.value && !isVaultDerivedEdit.value);

  const vaultLink = computed(() => {
    const app = (props.tag?.appId != null && props.apps.find(item => Number(item.id) === Number(props.tag.appId))) || props.apps[0];
    return app ? `/vault?appid=${app.id}` : null;
  });

  const stockSkipMessage = computed(() => {
    if (target.value !== 'stock' || isEditing.value || !skippedVaultCount.value) {
      return null;
    }

    if (!stockEligibleApps.value.length) {
      return 'All selected apps are tracked in your vault. Edit this tag in your vault instead.';
    }

    const n = skippedVaultCount.value;
    return `${n} selected ${n === 1 ? 'app is' : 'apps are'} tracked in your vault and will be skipped. Edit ${n === 1 ? 'it' : 'them'} in your vault instead.`;
  });

  const collectionWarning = computed(() => (
    target.value === 'collection' && !props.defer && selectedDefinition.value && !collectionTargets.value.length
      ? 'Select at least one app from a collection first.'
      : null
  ));

  const normalizedValue = computed(() => {
    const definition = selectedDefinition.value;
    if (!definition) {
      return null;
    }

    if (definition.valueType === Tag.enums.valueType.boolean) {
      return true;
    }

    return Tag.fromTypedRow(Tag.toTypedColumns(definition.slug, value.value), definition);
  });

  const payloadAppIds = computed(() => (
    target.value === 'stock' && !isEditing.value ? stockEligibleApps.value.map(app => app.id) : props.apps.map(app => app.id)
  ));

  const targetCount = computed(() => (
    target.value === 'vault' ? targetGroupIds.value.length : payloadAppIds.value.length
  ));

  const targetSummary = computed(() => {
    if (target.value === 'import') {
      return isEditing.value ? 'Editing local import tag' : 'Adding local import tag';
    }

    return targetCount.value > 1 ? `Applying to ${targetCount.value} ${target.value === 'vault' ? 'groups' : 'apps'}` : '';
  });

  const saveLabel = computed(() => (
    isEditing.value
      ? 'Save'
      : (targetCount.value > 1 ? `Add to ${targetCount.value} ${target.value === 'vault' ? 'groups' : 'apps'}` : 'Add')
  ));

  const canSubmit = computed(() => {
    if (!selectedDefinition.value || isVaultDerivedReadOnly.value) {
      return false;
    }

    if (target.value === 'stock') {
      return Boolean(effectiveOwnerId.value) && (isEditing.value ? stockTargetApps.value.length > 0 : !stockLoading.value && stockEligibleApps.value.length > 0);
    }
    if (target.value === 'collection') {
      return props.defer ? props.apps.length > 0 : collectionTargets.value.length > 0;
    }
    if (target.value === 'vault') {
      return targetGroupIds.value.length > 0;
    }

    return target.value === 'import';
  });

  const getEmptyValue = (definition) => {
    const { boolean, multiSelect, regionList, packageId, text } = Tag.enums.valueType;
    if ([multiSelect, regionList, packageId].includes(definition?.valueType)) {
      return [];
    }
    if (definition?.valueType === boolean) {
      return true;
    }

    return definition?.valueType === text ? '' : null;
  };

  const toEditorValue = (definition, raw) => {
    const { boolean, number, date, multiSelect, regionList, packageId, select, text } = Tag.enums.valueType;
    if (definition.valueType === boolean) {
      return true;
    }
    if (definition.valueType === number) {
      return raw == null || raw === '' ? null : Number(raw);
    }
    if (definition.valueType === date) {
      return Tag.toDateString(raw);
    }
    if ([multiSelect, regionList, packageId].includes(definition.valueType)) {
      return (Array.isArray(raw) ? raw : (raw ? [raw] : [])).map(String);
    }
    if (definition.valueType === select) {
      return Array.isArray(raw) ? (raw[0] ?? null) : (raw ?? null);
    }
    if (definition.valueType === text) {
      return Array.isArray(raw) ? raw.join(', ') : (raw ?? '');
    }

    return raw;
  };

  const selectTag = (definition) => {
    if (isEditing.value || selectedSlug.value === definition.slug) {
      return;
    }

    const vaultLike = props.mode === 'vault' || contextType.value === 'vault' || props.mode === 'import';
    selectedSlug.value = definition.slug;
    isPrivate.value = Boolean(definition.defaultPrivate || (vaultLike && [Tag.enums.slug.note, Tag.enums.slug.source].includes(definition.slug)));
    value.value = getEmptyValue(definition);
  };

  const buildPayload = (remove = false) => ({
    appIds: payloadAppIds.value,
    groupIds: target.value === 'vault' ? targetGroupIds.value : [],
    tagId: activeTagId.value,
    slug: selectedDefinition.value?.slug ?? props.tag?.slug ?? null,
    scope: selectedDefinition.value?.scope ?? null,
    ...(remove ? {} : { value: normalizedValue.value, private: Boolean(isPrivate.value), source: target.value === 'stock' ? Tag.enums.stockSource.manual : undefined }),
    target: target.value,
    remove,
    previous: isEditing.value ? { tagId: activeTagId.value, private: Boolean(props.tag?.private), target: props.tag?.target || target.value } : null
  });

  // Saving replaces the value of the tag wherever it already exists.
  const save = onSubmit(async () => {
    const definition = selectedDefinition.value;
    const tagId = activeTagId.value;
    if (!definition || tagId == null) {
      snackbarStore.set('warning', !definition ? 'No tag selected' : 'Tag is unavailable');
      return false;
    }

    if (isVaultDerivedReadOnly.value || !canSubmit.value) {
      if (stockLoading.value) {
        snackbarStore.set('info', 'Loading vault information, please try again.');
      } else if (stockSkipMessage.value) {
        snackbarStore.set('warning', stockSkipMessage.value);
      }

      return false;
    }

    if (props.defer) {
      emit('submit', buildPayload(false));
      return true;
    }

    const priv = Boolean(isPrivate.value);
    const currentTarget = target.value;

    if (currentTarget === 'vault') {
      const columns = Tag.toTypedColumns(definition.slug, normalizedValue.value);
      await VaultEntry.upsertGroupTags(supabase, targetGroupIds.value.map(vaultGroupId => ({
        vaultGroupId,
        tagId,
        private: priv,
        ...columns
      })));
    } else if (isVaultDerivedCountEdit.value) {
      const app = props.apps[0] ?? stockTargetApps.value[0];
      await Collection.updateStockTag(supabase, { userId: effectiveOwnerId.value, appId: app.id, tagId }, { private: priv });
    } else if (currentTarget === 'stock') {
      await Collection.saveAppTags(supabase, {
        userId: effectiveOwnerId.value,
        rows: (isEditing.value ? stockTargetApps.value : stockEligibleApps.value).map(app => ({
          appId: app.id,
          tagId,
          slug: definition.slug,
          value: normalizedValue.value,
          private: priv,
          target: 'stock'
        }))
      });
    } else {
      await Collection.saveAppTags(supabase, {
        rows: collectionTargets.value.map(({ app, collectionId }) => ({
          collectionId,
          appId: app.id,
          tagId,
          slug: definition.slug,
          value: normalizedValue.value,
          private: priv,
          target: 'collection'
        }))
      });
    }

    emit('submit', buildPayload(false));
    snackbarStore.set('success', isEditing.value ? 'Tag updated' : 'Tag added');
    return true;
  }, {
    error: 'Failed to save tag'
  });

  const remove = onSubmit(async () => {
    const tagId = activeTagId.value;
    if (!isEditing.value || !props.tag || isVaultDerivedEdit.value || !selectedDefinition.value || tagId == null) {
      return false;
    }

    if (props.defer) {
      emit('submit', buildPayload(true));
      return true;
    }

    if (target.value === 'vault') {
      await Promise.all(targetGroupIds.value.map(vaultGroupId => VaultEntry.deleteGroupTag(supabase, { vaultGroupId, tagId })));
    } else {
      const rows = target.value === 'stock'
        ? stockTargetApps.value.map(app => ({ appId: app.id, tagId, target: 'stock', remove: true }))
        : collectionTargets.value.map(({ app, collectionId }) => ({ collectionId, appId: app.id, tagId, target: 'collection', remove: true }));

      if (!rows.length) {
        snackbarStore.set('warning', 'No target available');
        return false;
      }

      await Collection.saveAppTags(supabase, { userId: effectiveOwnerId.value, rows });
    }

    emit('submit', buildPayload(true));
    snackbarStore.set('success', 'Tag removed');
    return true;
  }, {
    error: 'Failed to delete tag'
  });

  const loadVaultBacked = async () => {
    const requestId = ++stockRequestId;
    const shouldLoad = props.mode === 'collection' && props.apps.length > 0 && Boolean(effectiveOwnerId.value)
      && (isEditing.value ? target.value === 'stock' : isTradelist.value);

    vaultBackedIds.value = new Set(isEditing.value && props.tag?.source === Tag.enums.stockSource.vault ? props.apps.map(app => String(app.id)) : []);
    if (!shouldLoad) {
      stockLoading.value = false;
      return;
    }

    stockLoading.value = true;
    try {
      const rows = await Collection.getStockTags(supabase, {
        userId: effectiveOwnerId.value,
        appIds: props.apps.map(app => app.id)
      });

      if (requestId === stockRequestId) {
        const ids = new Set(rows.filter(row => row.source === Tag.enums.stockSource.vault).map(row => String(row.appId)));
        if (isEditing.value && props.tag?.source === Tag.enums.stockSource.vault) {
          props.apps.forEach(app => ids.add(String(app.id)));
        }

        vaultBackedIds.value = ids;
      }
    } catch (error) {
      console.error(error);
    } finally {
      if (requestId === stockRequestId) {
        stockLoading.value = false;
      }
    }
  };

  // Reset the form each time the dialog opens; editing pre-fills the given tag.
  watch(isOpen, async (openValue) => {
    if (!openValue) {
      stockRequestId += 1;
      stockLoading.value = false;
      return;
    }

    await tagsStore.refreshTags();
    if (props.tag) {
      const meta = tagsStore.resolveTag(props.tag);
      selectedSlug.value = props.tag.slug ?? meta?.slug ?? null;
      isPrivate.value = Boolean(props.tag.private);
      value.value = meta ? toEditorValue(meta, Tag.resolveValue(props.tag, meta)) : null;
    } else {
      selectedSlug.value = null;
      isPrivate.value = false;
      value.value = null;
    }

    loadVaultBacked();
  });

  defineExpose({ open, close });
</script>

<template>
  <s-dialog
    ref="dialog"
    width="600"
  >
    <template #activator="attrs">
      <slot
        name="activator"
        v-bind="attrs"
      />
    </template>
    <v-card :loading="loading || stockLoading">
      <v-card-title>
        <v-icon
          class="mr-2"
          :icon="isEditing ? (selectedDefinition?.icon || 'mdi-tag-edit') : 'mdi-tag-plus'"
          size="24"
        />
        <span>{{ isEditing ? `Edit ${selectedDefinition?.title || 'tag'}` : 'Add tag' }}</span>
      </v-card-title>
      <v-card-text>
        <div
          v-if="targetSummary"
          class="text-caption text-medium-emphasis mb-3"
        >
          {{ targetSummary }}
        </div>

        <div
          v-if="!isEditing"
          class="mb-4"
        >
          <div class="text-subtitle-2 mb-2">
            Choose a tag
          </div>
          <div
            v-if="availableTags.length"
            class="d-flex flex-wrap ga-2"
          >
            <v-chip
              v-for="definition in availableTags"
              :key="definition.id ?? definition.slug"
              v-tooltip:top="definition.description || definition.title"
              :aria-label="definition.description || definition.title"
              :color="definition.color"
              density="compact"
              :prepend-icon="definition.icon"
              size="small"
              :variant="selectedSlug === definition.slug ? 'flat' : 'tonal'"
              @click="selectTag(definition)"
            >
              {{ definition.title }}
            </v-chip>
          </div>
          <div
            v-else
            class="text-caption text-medium-emphasis"
          >
            No tags available for this context.
          </div>
        </div>

        <v-alert
          v-if="isVaultDerivedEdit"
          class="mb-3"
          density="compact"
          type="info"
          variant="tonal"
        >
          <div>{{ isVaultDerivedCountEdit ? 'This count comes from your vault. Edit copies in the vault.' : 'This tag comes from your vault. Edit copies in the vault.' }}</div>
          <v-btn
            v-if="vaultLink"
            class="mt-2"
            size="small"
            :to="vaultLink"
            variant="tonal"
          >
            Open vault
          </v-btn>
        </v-alert>

        <v-alert
          v-if="stockSkipMessage"
          class="mb-3"
          density="compact"
          type="warning"
          variant="tonal"
        >
          {{ stockSkipMessage }}
        </v-alert>

        <v-alert
          v-if="collectionWarning"
          class="mb-3"
          density="compact"
          type="warning"
          variant="tonal"
        >
          {{ collectionWarning }}
        </v-alert>

        <input-tag-value
          v-if="selectedDefinition?.slug"
          v-model="value"
          :disabled="isVaultDerivedEdit"
          :tag="selectedDefinition.slug"
        />
        <div
          v-else-if="isEditing"
          class="text-medium-emphasis"
        >
          Tag definition unavailable.
        </div>

        <v-switch
          v-model="isPrivate"
          class="mt-2"
          color="primary"
          density="compact"
          :disabled="!selectedDefinition || isVaultDerivedReadOnly"
          hide-details
          label="Hidden from other users"
        />
      </v-card-text>
      <v-divider />
      <v-card-actions>
        <v-btn
          v-if="showDelete"
          color="error"
          variant="text"
          @click="remove"
        >
          <v-icon
            icon="mdi-delete"
            start
          />
          Delete
        </v-btn>
        <v-spacer />
        <v-btn
          variant="text"
          @click="close"
        >
          {{ isVaultDerivedReadOnly ? 'Close' : 'Cancel' }}
        </v-btn>
        <v-btn
          v-if="!isVaultDerivedReadOnly"
          :disabled="!canSubmit || loading"
          variant="tonal"
          @click="save"
        >
          {{ saveLabel }}
        </v-btn>
      </v-card-actions>
    </v-card>
  </s-dialog>
</template>
