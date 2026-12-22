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
    tag: {
      type: Object,
      default: null
    },
    defer: {
      type: Boolean,
      default: false
    }
  });

  const emit = defineEmits(['submit']);

  const { loading, onSubmit, close, isOpen, open } = useDialog('dialog');
  const supabase = useSupabaseClient();
  const { Collection } = useORM();
  const tagsStore = useTagsStore();
  const snackbarStore = useSnackbarStore();

  const isEditing = computed(() => Boolean(props.tag));

  const selectedTag = ref(null);
  const tagBody = ref('');

  const tagItems = computed(() => {
    return Object.entries(tagsStore.getNames(props.collectionType)).map(([id, title]) => ({
      value: Number(id),
      title
    }));
  });

  // Reset the form each time the dialog opens; editing pre-fills the given tag.
  watch(isOpen, (value) => {
    if (!value) {
      return;
    }

    selectedTag.value = props.tag?.tagId ?? null;
    tagBody.value = props.tag?.body ?? '';
  });

  // Saving replaces the value of the tag wherever it already exists.
  const overwriteWarning = computed(() => {
    if (isEditing.value || !selectedTag.value) {
      return null;
    }

    const { fields } = Collection.tags;
    const existing = props.apps.filter(app =>
      (app.snapshot?.tags ?? app.collection?.[0]?.tags ?? []).some(tag =>
        tag[fields.appId] === app.id && tag[fields.tagId] === selectedTag.value
      )
    ).length;

    if (existing) {
      return `${existing} of ${props.apps.length} apps already have this tag and will be overwritten.`;
    }

    return props.apps.length > 1 ? 'Tags already on the selected apps will be overwritten.' : null;
  });

  const submit = onSubmit(async () => {
    if (!selectedTag.value) {
      snackbarStore.set('warning', 'No tag selected');
      return false;
    }

    const body = tagBody.value || null;

    if (props.defer) {
      emit('submit', {
        appIds: props.apps.map(app => app.id),
        tagId: selectedTag.value,
        body,
        previousTagId: isEditing.value ? props.tag.tagId : null
      });
      return;
    }

    if (isEditing.value) {
      const { collectionId, appId, tagId } = props.tag;

      if (selectedTag.value === tagId) {
        await Collection.updateTag(supabase, { collectionId, appId, tagId }, body);
      } else {
        // The tag is part of the primary key, so changing it replaces the row.
        await Collection.deleteTag(supabase, { collectionId, appId, tagId });
        await Collection.upsertTags(supabase, { collectionId, appId, tagId: selectedTag.value, body });
      }

      snackbarStore.set('success', 'Tag updated');
    } else {
      const tags = props.apps.map(app => ({
        collectionId: app.collection[0][Collection.tags.fields.collectionId],
        appId: app.id,
        tagId: selectedTag.value,
        body
      }));

      await Collection.upsertTags(supabase, tags);
      snackbarStore.set('success', `Tag added to ${tags.length} app${tags.length === 1 ? '' : 's'}`);
    }

    emit('submit');
  }, {
    error: 'Failed to save tag'
  });

  const remove = onSubmit(async () => {
    if (props.defer) {
      emit('submit', {
        appIds: props.apps.map(app => app.id),
        tagId: props.tag.tagId,
        remove: true
      });
      return;
    }

    const { collectionId, appId, tagId } = props.tag;

    await Collection.deleteTag(supabase, { collectionId, appId, tagId });

    emit('submit');
    snackbarStore.set('success', 'Tag removed');
  }, {
    error: 'Failed to delete tag'
  });

  defineExpose({ open, close });
</script>

<template>
  <s-dialog
    ref="dialog"
    width="500"
  >
    <template #activator="attrs">
      <slot
        name="activator"
        v-bind="attrs"
      />
    </template>
    <v-card :loading="loading">
      <v-card-title>
        <v-icon
          class="mr-2"
          :icon="isEditing ? 'mdi-tag-edit' : 'mdi-tag-plus'"
          size="24"
        />
        <span>{{ isEditing ? 'Edit tag' : 'Add tag' }}</span>
      </v-card-title>
      <v-card-text>
        <v-row>
          <v-col cols="12">
            <v-select
              v-model="selectedTag"
              hide-details
              item-title="title"
              item-value="value"
              :items="tagItems"
              label="Tag"
            >
              <template #item="{ item: { title, value }, props: itemProps }">
                <v-list-item
                  v-bind="itemProps"
                  :prepend-icon="tagsStore.getStyle(value).icon"
                  :title="title"
                />
              </template>
              <template #selection="{ item }">
                <v-icon
                  class="mr-2"
                  :color="tagsStore.getStyle(item.value).color"
                  :icon="tagsStore.getStyle(item.value).icon"
                />
                {{ item.title }}
              </template>
            </v-select>
          </v-col>
        </v-row>

        <v-row v-if="selectedTag">
          <v-col cols="12">
            <v-text-field
              v-model="tagBody"
              hide-details
              label="Optional value"
            />
          </v-col>
        </v-row>

        <v-row v-if="overwriteWarning">
          <v-col cols="12">
            <v-alert
              density="compact"
              type="warning"
              variant="tonal"
            >
              {{ overwriteWarning }}
            </v-alert>
          </v-col>
        </v-row>
      </v-card-text>
      <v-divider />
      <v-card-actions>
        <v-btn
          v-if="isEditing"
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
          Cancel
        </v-btn>
        <v-btn
          :disabled="!selectedTag"
          variant="tonal"
          @click="submit"
        >
          {{ isEditing ? 'Save' : (props.apps.length > 1 ? `Add to ${props.apps.length} apps` : 'Add') }}
        </v-btn>
      </v-card-actions>
    </v-card>
  </s-dialog>
</template>
