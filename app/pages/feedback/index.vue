<script setup>
  import { formatDate, formatNumber } from '~/assets/js/format';
  import { getGitHubErrorMessage, getGitHubLabelStyle } from '~/assets/js/github';

  const { isLoggedIn } = storeToRefs(useAuthStore());
  const snackbarStore = useSnackbarStore();

  const labelParam = useSearchParam('label', '', {
    get: value => String(value || ''),
    set: value => String(value || '')
  });
  const selectedLabels = computed(() => labelParam.value ? labelParam.value.split(',').filter(Boolean) : []);
  const sortBy = useSearchParam('sort', 'votes', {
    get: val => ['votes', 'newest'].includes(val) ? val : 'votes'
  });
  const sortOptions = [
    {
      value: 'votes',
      title: 'Top voted',
      icon: 'mdi-thumb-up-outline'
    },
    {
      value: 'newest',
      title: 'Newest',
      icon: 'mdi-clock-outline'
    }
  ];

  const { data: feed, status, error, refresh } = useSupabaseData('github-issues');
  const allIssues = computed(() => feed.value?.items || []);
  const availableLabels = computed(() => {
    const labels = new Map();
    for (const issue of allIssues.value) {
      for (const label of issue.labels || []) {
        labels.set(label.name, label);
      }
    }

    return [...labels.values()].sort((a, b) => a.name.localeCompare(b.name));
  });
  const labelGroups = computed(() => {
    const groups = new Map();
    for (const label of availableLabels.value) {
      const separator = label.name.indexOf(':');
      const group = separator > 0 ? label.name.slice(0, separator).trim() : 'Other';
      if (!groups.has(group)) {
        groups.set(group, []);
      }

      groups.get(group).push(label);
    }

    const groupOrder = ['Type', 'Domain', 'State'];
    const getGroupRank = (name) => {
      const index = groupOrder.indexOf(name);
      if (index !== -1) {
        return index;
      }

      return name === 'Other' ? 99 : groupOrder.length;
    };

    return [...groups.entries()]
      .map(([name, labels]) => ({ name, labels }))
      .sort((a, b) => getGroupRank(a.name) - getGroupRank(b.name) || a.name.localeCompare(b.name));
  });
  const issues = computed(() => {
    const filtered = selectedLabels.value.length
      ? allIssues.value.filter(issue => selectedLabels.value.every(name => (issue.labels || [])
        .some(label => label.name === name)))
      : allIssues.value;

    return [...filtered].sort((a, b) => {
      if (sortBy.value === 'newest') {
        return new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime();
      }

      return (b.voteCount || 0) - (a.voteCount || 0)
        || new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime();
    });
  });

  const { toggleVote, isVoting } = useGitHubIssueVotes();

  const toggleLabel = (name) => {
    const current = new Set(selectedLabels.value);
    if (current.has(name)) {
      current.delete(name);
    } else {
      current.add(name);
    }

    labelParam.value = [...current].join(',');
  };

  const clearLabels = () => {
    labelParam.value = '';
  };

  const showComposer = ref(false);
  const composerType = ref('idea');

  const openIssue = issue => navigateTo(`/feedback/${issue.number}`);

  const openExternal = url => navigateTo(url, { external: true, open: { target: '_blank' } });

  const openComposer = (type) => {
    composerType.value = type;
    showComposer.value = true;
  };

  watch(() => error.value, async (err) => {
    if (!err) {
      return;
    }

    console.error(err);
    snackbarStore.set('error', await getGitHubErrorMessage(err, 'Unable to load feedback'));
  }, { immediate: true });

  const title = 'Feedback';
  const breadcrumbs = [
    { title: 'Home', to: '/' },
    { title, disabled: true }
  ];

  useSeoMeta({ title, ogTitle: title });
</script>

<template>
  <s-page-content :breadcrumbs="breadcrumbs">
    <template #actions>
      <template v-if="isLoggedIn">
        <v-btn
          v-tooltip:top="'Suggest an idea you have'"
          variant="flat"
          @click="openComposer('idea')"
        >
          <v-icon
            icon="mdi-plus"
            start
          />
          Idea
        </v-btn>
        <v-btn
          v-tooltip:top="'Report a bug or issue you encountered'"
          variant="flat"
          @click="openComposer('bug')"
        >
          <v-icon
            icon="mdi-plus"
            start
          />
          Bug
        </v-btn>

        <dialog-issue-submit
          v-model="showComposer"
          :type="composerType"
          @created="refresh()"
        />
      </template>
    </template>

    <div class="feedback-layout d-flex ga-4 align-start">
      <v-card class="feedback-main d-flex flex-column flex-grow-1 fill-height">
        <div
          v-if="!$vuetify.display.mdAndUp"
          class="feedback-toolbar d-flex align-center ga-2 px-2 py-2"
        >
          <v-slide-group
            v-if="availableLabels.length"
            class="label-strip flex-grow-1"
            show-arrows
          >
            <feedback-label-filters
              :groups="labelGroups"
              inline
              :selected="selectedLabels"
              @toggle="toggleLabel"
            />
          </v-slide-group>

          <v-btn
            v-if="selectedLabels.length"
            class="flex-shrink-0"
            prepend-icon="mdi-filter-off-outline"
            size="small"
            variant="text"
            @click="clearLabels"
          >
            Reset filters
          </v-btn>

          <v-btn
            v-tooltip:top="'Refresh feedback'"
            class="flex-shrink-0"
            icon="mdi-refresh"
            :loading="status === 'pending'"
            size="small"
            variant="text"
            @click="refresh()"
          />

          <feedback-sort-select
            v-model="sortBy"
            class="sort-select flex-shrink-0 ml-auto"
            density="compact"
            :items="sortOptions"
          />
        </div>

        <v-divider v-if="!$vuetify.display.mdAndUp" />

        <v-card-text class="flex-grow-1 pa-0 d-flex flex-column">
          <div
            v-if="status === 'pending' && !issues.length"
            class="pa-4"
          >
            <v-skeleton-loader
              v-for="index in 5"
              :key="index"
              class="mb-2"
              type="list-item-two-line"
            />
          </div>

          <div
            v-else-if="status === 'error' && !issues.length"
            class="d-flex flex-column flex-grow-1 align-center justify-center pa-8 text-center"
          >
            <v-icon
              class="mb-2"
              color="error"
              icon="mdi-alert-circle-outline"
              size="48"
            />
            <span class="text-disabled">Unable to load feedback right now.</span>
            <v-btn
              class="mt-4"
              variant="tonal"
              @click="refresh()"
            >
              Try again
            </v-btn>
          </div>

          <div
            v-else-if="!issues.length"
            class="d-flex flex-column flex-grow-1 align-center justify-center pa-8 text-center"
          >
            <v-icon
              class="mb-2"
              color="disabled"
              icon="mdi-forum-outline"
              size="48"
            />
            <span class="text-disabled">No ideas or bugs found</span>
          </div>

          <v-list
            v-else
            class="py-0"
            lines="two"
          >
            <transition-group
              class="feedback-list"
              name="feedback-list"
              tag="div"
            >
              <v-list-item
                v-for="issue in issues"
                :key="issue.number"
                class="cursor-pointer"
                @click="openIssue(issue)"
              >
                <template #prepend>
                  <v-btn
                    class="mr-2"
                    :color="issue.voted ? 'success' : 'default'"
                    :disabled="!isLoggedIn || isVoting(issue.number)"
                    :loading="isVoting(issue.number)"
                    size="small"
                    stacked
                    variant="tonal"
                    @click.stop="toggleVote(issue)"
                  >
                    <v-icon
                      :icon="issue.voted ? 'mdi-thumb-up' : 'mdi-thumb-up-outline'"
                      size="18"
                    />
                    {{ formatNumber(issue.voteCount || 0) }}
                  </v-btn>
                </template>

                <template #title>
                  <div class="d-flex align-center flex-wrap ga-2">
                    <span class="text-h6 font-weight-bold text-primary">
                      {{ issue.title }}
                    </span>
                    <span class="text-disabled">
                      #{{ issue.number }}
                    </span>
                  </div>
                </template>

                <template #subtitle>
                  <div class="d-flex align-center flex-wrap ga-2 mt-1">
                    <v-chip
                      v-for="label in issue.labels"
                      :key="label.name"
                      class="border text-caption"
                      size="x-small"
                      :style="getGitHubLabelStyle(label.color)"
                      variant="flat"
                    >
                      {{ label.name }}
                    </v-chip>
                    <span class="text-caption text-disabled">
                      {{ issue.author?.login || 'ghost' }}
                    </span>
                    <span class="text-caption text-disabled">
                      <v-icon
                        icon="mdi-comment-outline"
                        size="14"
                      />
                      {{ issue.commentsCount || 0 }}
                    </span>
                    <span
                      v-tooltip:top="formatDate(issue.updatedAt)"
                      class="text-caption text-disabled"
                    >
                      {{ formatDate(issue.updatedAt) }}
                    </span>
                  </div>
                </template>

                <template #append>
                  <v-btn
                    :aria-label="`Open issue #${issue.number} on GitHub`"
                    icon="mdi-open-in-new"
                    size="small"
                    variant="text"
                    @click.stop="openExternal(issue.url)"
                  />
                </template>
              </v-list-item>
            </transition-group>
          </v-list>
        </v-card-text>
      </v-card>

      <v-card
        v-if="$vuetify.display.mdAndUp"
        class="feedback-sidebar flex-shrink-0 pa-4"
        rounded="lg"
        width="300"
      >
        <div class="d-flex align-center justify-space-between ga-2">
          <span class="text-overline text-medium-emphasis">Filters</span>
          <div class="d-flex align-center ga-1">
            <v-btn
              v-if="selectedLabels.length"
              prepend-icon="mdi-filter-off-outline"
              size="small"
              variant="text"
              @click="clearLabels"
            >
              Reset filters
            </v-btn>
            <v-btn
              v-tooltip:top="'Refresh feedback'"
              icon="mdi-refresh"
              :loading="status === 'pending'"
              size="small"
              variant="text"
              @click="refresh()"
            />
          </div>
        </div>

        <feedback-label-filters
          class="mb-4"
          :groups="labelGroups"
          :selected="selectedLabels"
          @toggle="toggleLabel"
        />

        <v-divider class="mb-4" />

        <div class="text-overline text-medium-emphasis mb-1">
          Sort
        </div>
        <feedback-sort-select
          v-model="sortBy"
          :items="sortOptions"
        />
      </v-card>
    </div>
  </s-page-content>
</template>

<style scoped lang="scss">
  .cursor-pointer {
    cursor: pointer;
  }

  .feedback-layout {
    flex-grow: 1;
    width: 100%;
  }

  .feedback-main {
    min-width: 0;
  }

  .feedback-sidebar {
    max-height: calc(100vh - 96px);
    overflow-y: auto;
    position: sticky;
    top: 80px;
  }

  .label-strip {
    min-width: 0;

    :deep(.v-slide-group__content) {
      align-items: center;
      gap: 12px;
      justify-content: center;
    }

    :deep(.v-slide-group__prev--disabled),
    :deep(.v-slide-group__next--disabled) {
      display: none;
    }
  }

  .sort-select {
    flex: 0 0 170px;
    width: 170px;
  }

  .feedback-list {
    position: relative;
  }

  .feedback-list-enter-active,
  .feedback-list-leave-active,
  .feedback-list-move {
    transition: opacity 0.2s ease, transform 0.2s ease;
  }

  .feedback-list-enter-from,
  .feedback-list-leave-to {
    opacity: 0;
    transform: translateY(-6px);
  }

  .feedback-list-leave-active {
    position: absolute;
    width: 100%;
  }
</style>
