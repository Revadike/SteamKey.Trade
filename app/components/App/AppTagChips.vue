<script setup>
  const props = defineProps({
    tags: {
      type: Array,
      default: () => []
    },
    link: {
      type: Boolean,
      default: false
    },
    closable: {
      type: Boolean,
      default: false
    },
    showAdd: {
      type: Boolean,
      default: false
    }
  });

  const emit = defineEmits(['add', 'tag-click', 'tag-remove']);

  const tagsStore = useTagsStore();

  const getTagStyle = tagId => tagsStore.getStyle(tagId);
  const tagLabel = tagsStore.getLabel;

  const onTagClick = (tag) => {
    if (props.link) {
      emit('tag-click', tag);
    }
  };
</script>

<template>
  <div class="app-tag-chips">
    <v-chip
      v-for="tag in tags"
      :key="tag.tagId"
      v-tooltip:top="tagLabel(tag)"
      :aria-label="tagLabel(tag)"
      :class="['app-tag-chips__chip', `bg-${getTagStyle(tag.tagId).color}-darken-3`, { 'app-tag-chips__chip--staged': tag.staged }]"
      :closable="closable && !tag.derived"
      density="compact"
      :link="link"
      size="small"
      @click.stop="onTagClick(tag)"
      @click:close="emit('tag-remove', tag)"
    >
      <v-icon
        :icon="getTagStyle(tag.tagId).icon"
        size="14"
        :start="Boolean(tag.body)"
      />
      <span v-if="tag.body">{{ tag.body }}</span>
    </v-chip>
    <v-chip
      v-if="showAdd"
      v-tooltip:top="'Add tag'"
      aria-label="Add tag"
      class="app-tag-chips__chip app-tag-chips__add bg-blue-darken-3"
      density="compact"
      size="small"
      @click.stop="emit('add')"
    >
      <v-icon
        icon="mdi-plus"
        size="14"
      />
    </v-chip>
  </div>
</template>

<style lang="scss" scoped>
  .app-tag-chips {
    display: flex;
    flex-wrap: wrap;
    gap: 5px;
    align-items: center;
  }

  .app-tag-chips__chip {
    flex: 0 0 auto;
    padding: 0 8px;
    border: 1px solid color-mix(in srgb, currentColor 25%, transparent);
    border-radius: 6px;
    box-shadow: 0 1px 2px rgba(0, 0, 0, 0.25);
    font-weight: 600;
    letter-spacing: 0.01em;
    pointer-events: auto;
    transition: transform 0.15s ease, box-shadow 0.15s ease, filter 0.15s ease;

    :deep(.v-chip__underlay) {
      display: none;
    }

    &.v-chip--link:hover {
      box-shadow: 0 2px 5px rgba(0, 0, 0, 0.35);
      filter: brightness(1.12);
      transform: translateY(-1px);
    }
  }

  .app-tag-chips__chip--staged {
    border-style: dashed;
  }

  .app-tag-chips__add {
    opacity: 0;
    transition: opacity 0.15s ease;
  }
</style>
