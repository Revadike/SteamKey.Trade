<script setup>
  const props = defineProps({
    apps: {
      type: Array,
      default: () => []
    },
    collectionType: {
      type: String,
      required: true
    }
  });

  const emit = defineEmits(['submit']);

  const { loading, onSubmit, close } = useDialog('dialog');
  const supabase = useSupabaseClient();
  const { Collection } = useORM();
  const tagsStore = useTagsStore();
  const snackbarStore = useSnackbarStore();

  const selectedTag = ref(null);
  const tagBody = ref('');

  const availableTags = computed(() => {
    return tagsStore.getNames(props.collectionType);
  });

  const tagItems = computed(() => {
    return Object.entries(availableTags.value).map(([id, title]) => ({
      value: Number(id),
      title
    }));
  });

  const submit = onSubmit(async () => {
    if (!selectedTag.value) {
      snackbarStore.set('warning', 'No tag selected');
      return false;
    }

    const tags = [];
    // Create tag entries for each app and the selected tag
    props.apps.forEach((app) => {
      tags.push({
        collectionId: app.collection[0][Collection.tags.fields.collectionId],
        appId: app.id,
        tagId: selectedTag.value,
        body: tagBody.value || null
      });
    });

    // Insert tags using bulk insert
    const { error } = await supabase.rpc('bulk_insert', {
      p_table: Collection.tags.table,
      p_records: tags.map(tag => Collection.toDB(tag, Collection.tags.fields))
    });

    if (error) {
      throw error;
    }

    emit('submit');
  }, {
    success: `Tag added to ${props.apps.length} apps`,
    error: 'Failed to add tag'
  });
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
          icon="mdi-tag-plus"
          size="24"
        />
        <span>Add tag</span>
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
            />
          </v-col>
        </v-row>

        <!-- Allow adding a body/note for the tag -->
        <v-row v-if="selectedTag">
          <v-col cols="12">
            <v-text-field
              v-model="tagBody"
              hide-details
              label="Optional value"
            />
          </v-col>
        </v-row>
      </v-card-text>
      <v-divider />
      <v-card-actions>
        <v-btn
          variant="text"
          @click="close"
        >
          Cancel
        </v-btn>
        <v-spacer />
        <v-btn
          :disabled="!selectedTag"
          variant="tonal"
          @click="submit"
        >
          Add to {{ props.apps.length }} apps
        </v-btn>
      </v-card-actions>
    </v-card>
  </s-dialog>
</template>
