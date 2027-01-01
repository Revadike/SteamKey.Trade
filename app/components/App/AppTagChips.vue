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
    },
    hoverAdd: {
      type: Boolean,
      default: false
    },
    max: {
      type: Number,
      default: 4
    }
  });

  const emit = defineEmits(['add', 'tag-click', 'tag-remove']);

  const { Tag } = useORM();
  const tagsStore = useTagsStore();

  const createResolvedItem = (tag, index) => {
    if (!tag) {
      return null;
    }

    const meta = tagsStore.resolveTag(tag);
    const slug = tag.slug || meta?.slug || null;
    const fallbackStyle = tagsStore.getStyle(meta?.id ?? tag.tagId);
    const style = {
      color: meta?.color || fallbackStyle.color,
      icon: meta?.icon || fallbackStyle.icon
    };
    const value = slug ? Tag.resolveValue(tag, meta || slug) : null;
    const display = slug
      ? Tag.formatDisplay(slug, value, { compact: true })
      : { chipText: '', tooltip: meta?.title || 'Tag', linkUrl: null };

    return {
      tag,
      meta,
      slug,
      style,
      chipText: display.chipText || '',
      tooltip: display.tooltip || meta?.title || '',
      linkUrl: display.linkUrl || null,
      isPrivate: Boolean(tag.private),
      isDerived: Boolean(tag.derived),
      isStaged: Boolean(tag.staged),
      sortOrder: meta?.sortOrder ?? 1000,
      sortTitle: meta?.title || slug || '',
      key: `${tag.tagId ?? slug ?? 'tag'}-${index}`
    };
  };

  const resolvedTags = computed(() => {
    const items = props.tags.map(createResolvedItem).filter(Boolean);
    const presentSlugs = new Set(items.map(item => item.slug).filter(Boolean));
    const hasCountBreakdown = Tag.STOCK_COUNT_SLUGS.some(slug => presentSlugs.has(slug));

    return items
      .filter(item => !(hasCountBreakdown && item.slug === 'quantity'))
      .sort((a, b) => (a.sortOrder - b.sortOrder) || a.sortTitle.localeCompare(b.sortTitle));
  });

  const hasOverflow = computed(() => props.max > 0 && resolvedTags.value.length > props.max);
  const visibleTags = computed(() => (hasOverflow.value ? resolvedTags.value.slice(0, props.max) : resolvedTags.value));
  const hiddenTags = computed(() => (hasOverflow.value ? resolvedTags.value.slice(props.max) : []));

  const getChipClass = item => [
    'app-tag-chips__chip',
    `bg-${item.style.color}-darken-3`,
    'text-white',
    {
      'app-tag-chips__chip--staged': item.isStaged,
      'app-tag-chips__chip--private': item.isPrivate
    }
  ];

  const getChipHref = item => (!props.link && item.linkUrl ? item.linkUrl : undefined);

  const onChipClick = (item) => {
    if (props.link) {
      emit('tag-click', item.tag);
    }
  };

  const onMenuTagClick = (item) => {
    if (!props.link && item.linkUrl) {
      navigateTo(item.linkUrl, { external: true, open: { target: '_blank' } });
      return;
    }

    if (props.link) {
      emit('tag-click', item.tag);
    }
  };
</script>

<template>
  <div :class="['app-tag-chips', { 'app-tag-chips--hover-add': hoverAdd }]">
    <v-chip
      v-for="item in visibleTags"
      :key="item.key"
      v-tooltip:top="item.tooltip"
      :aria-label="item.tooltip || item.meta?.title || 'Tag'"
      :class="getChipClass(item)"
      :closable="closable && !item.isDerived"
      density="compact"
      :href="getChipHref(item)"
      :link="Boolean(getChipHref(item) || link)"
      :rel="getChipHref(item) ? 'noopener' : undefined"
      size="small"
      :target="getChipHref(item) ? '_blank' : undefined"
      @click.stop="onChipClick(item)"
      @click:close="emit('tag-remove', item.tag)"
    >
      <v-icon
        :icon="item.style.icon"
        size="14"
        :start="Boolean(item.chipText)"
      />
      <span v-if="item.chipText">{{ item.chipText }}</span>
      <v-icon
        v-if="item.isPrivate"
        class="app-tag-chips__lock"
        icon="mdi-lock"
        size="10"
      />
    </v-chip>

    <v-menu
      v-if="hiddenTags.length"
      location="top start"
    >
      <template #activator="{ props: menuProps }">
        <v-chip
          v-tooltip:top="`${hiddenTags.length} more tag${hiddenTags.length === 1 ? '' : 's'}`"
          v-bind="menuProps"
          :aria-label="`Show ${hiddenTags.length} more tag${hiddenTags.length === 1 ? '' : 's'}`"
          class="app-tag-chips__chip app-tag-chips__overflow bg-grey-darken-3 text-white"
          density="compact"
          size="small"
          @click.stop
        >
          +{{ hiddenTags.length }}
        </v-chip>
      </template>
      <v-list
        class="app-tag-chips__menu"
        density="compact"
        @click.stop
      >
        <v-list-item
          v-for="item in hiddenTags"
          :key="item.key"
          v-tooltip:top="item.tooltip"
          density="compact"
          :title="item.chipText || item.meta?.title || ''"
          @click.stop="onMenuTagClick(item)"
        >
          <template #prepend>
            <v-icon
              :color="item.style.color"
              :icon="item.style.icon"
              size="18"
            />
          </template>
          <template
            v-if="item.isPrivate"
            #append
          >
            <v-icon
              icon="mdi-lock"
              size="12"
            />
          </template>
        </v-list-item>
      </v-list>
    </v-menu>

    <v-chip
      v-if="showAdd"
      v-tooltip:top="'Add tag'"
      aria-label="Add tag"
      class="app-tag-chips__chip app-tag-chips__add bg-blue-darken-3 text-white"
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
    gap: 4px;
    align-items: center;
    max-width: 100%;
  }

  .app-tag-chips__chip {
    flex: 0 0 auto;
    padding: 0 8px;
    color: #fff !important;
    border: 1px solid rgba(0, 0, 0, 0.35);
    border-radius: 6px;
    box-shadow: 0 1px 3px rgba(0, 0, 0, 0.35);
    text-shadow: 0 1px 1px rgba(0, 0, 0, 0.45);
    font-weight: 600;
    letter-spacing: 0.01em;
    pointer-events: auto;
    transition: transform 0.15s ease, box-shadow 0.15s ease, filter 0.15s ease;

    :deep(.v-chip__underlay) {
      display: none;
    }

    &.v-chip--link:hover {
      box-shadow: 0 2px 6px rgba(0, 0, 0, 0.45);
      filter: brightness(1.12);
      transform: translateY(-1px);
    }
  }

  .app-tag-chips__chip--staged {
    border-style: dashed;
  }

  .app-tag-chips__lock {
    margin-left: 3px;
    opacity: 0.85;
  }

  .app-tag-chips__overflow {
    cursor: pointer;
  }

  .app-tag-chips__menu {
    max-width: 320px;
    max-height: 280px;
    overflow-y: auto;
  }

  .app-tag-chips--hover-add .app-tag-chips__add {
    opacity: 0;
    transition: opacity 0.15s ease;
  }
</style>
