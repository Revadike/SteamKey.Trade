<script setup>
  import DOMPurify from 'dompurify';
  import MarkdownIt from 'markdown-it';
  import { formatNumber } from '~/assets/js/format';
  import { getGitHubErrorMessage, getGitHubLabelStyle } from '~/assets/js/github';

  const md = new MarkdownIt({ html: false, linkify: true });

  const getHtmlAttribute = (tag, name) => {
    const match = tag.match(new RegExp(`\\b${name}\\s*=\\s*(?:"([^"]*)"|'([^']*)'|([^\\s>]+))`, 'i'));
    return match ? (match[1] ?? match[2] ?? match[3]) : '';
  };

  const decodeHtmlAttribute = value => value
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, '\'')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&amp;/g, '&');

  const renderIssueMarkdown = (source) => {
    const markdown = String(source || '').replace(/<img\b[^>]*>/gi, (tag) => {
      const src = decodeHtmlAttribute(getHtmlAttribute(tag, 'src')).trim();
      if (!src) {
        return '';
      }

      const alt = decodeHtmlAttribute(getHtmlAttribute(tag, 'alt'))
        .replace(/[[\]\\]/g, '\\$&')
        .replace(/\s+/g, ' ');
      const title = decodeHtmlAttribute(getHtmlAttribute(tag, 'title')).trim();
      const url = src.replace(/</g, '%3C').replace(/>/g, '%3E');

      return title
        ? `![${alt}](<${url}> "${title.replace(/"/g, '\\"')}")`
        : `![${alt}](<${url}>)`;
    });

    return DOMPurify.sanitize(md.render(markdown));
  };
  const route = useRoute();
  const supabase = useSupabaseClient();
  const snackbarStore = useSnackbarStore();
  const { isLoggedIn } = storeToRefs(useAuthStore());

  const number = computed(() => {
    const raw = String(route.params.number || '');
    return /^\d+$/.test(raw) ? Number(raw) : NaN;
  });
  const isValidNumber = computed(() => Number.isInteger(number.value) && number.value > 0);

  const { data: issueData, status, error, refresh } = useSupabaseData('github-issue', {
    number: () => isValidNumber.value ? number.value : null
  });

  const issue = computed(() => issueData.value?.issue || null);
  const comments = computed(() => issueData.value?.comments || []);
  const activity = computed(() => issueData.value?.activity || []);
  const { toggleVote, isVoting } = useGitHubIssueVotes(issue);

  const bodyHtml = computed(() => issue.value?.body ? renderIssueMarkdown(issue.value.body) : '');
  const timeline = computed(() => [
    ...comments.value.map(comment => ({
      ...comment,
      kind: 'comment',
      bodyHtml: renderIssueMarkdown(comment.body || '')
    })),
    ...activity.value.map(event => ({ ...event, kind: 'activity' }))
  ].sort((a, b) => new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime()));

  const commentBody = ref('');
  const isSubmittingComment = ref(false);
  const maxCommentLength = 5000;
  const canSubmitComment = computed(() => Boolean(commentBody.value.trim()) && commentBody.value.length <= maxCommentLength && !isSubmittingComment.value);

  const submitComment = async () => {
    if (!isLoggedIn.value || !canSubmitComment.value) {
      return;
    }

    isSubmittingComment.value = true;
    try {
      const { error: invokeError } = await supabase.functions.invoke('github', {
        body: {
          action: 'comment',
          number: number.value,
          body: commentBody.value
        }
      });
      if (invokeError) {
        throw invokeError;
      }

      commentBody.value = '';
      snackbarStore.set('success', 'Comment posted');
      await refresh();
    } catch (err) {
      console.error(err);
      snackbarStore.set('error', await getGitHubErrorMessage(err, 'Unable to post your comment'));
    } finally {
      isSubmittingComment.value = false;
    }
  };

  watch(() => error.value, async (err) => {
    if (!err) {
      return;
    }

    console.error(err);
    snackbarStore.set('error', await getGitHubErrorMessage(err, 'Unable to load this feedback'));
  }, { immediate: true });

  const openExternal = url => navigateTo(url, { external: true, open: { target: '_blank' } });

  const title = computed(() => issue.value ? `#${issue.value.number} ${issue.value.title}` : `Feedback #${route.params.number}`);
  const breadcrumbs = computed(() => [
    { title: 'Home', to: '/' },
    { title: 'Feedback', to: '/feedback' },
    { title: `#${route.params.number}`, disabled: true }
  ]);

  useSeoMeta({ title, ogTitle: title });
</script>

<template>
  <s-page-content
    :breadcrumbs="breadcrumbs"
    :loading="status === 'pending' && !issue"
  >
    <template #actions>
      <template v-if="issue">
        <v-btn
          :color="issue.voted ? 'success' : undefined"
          :disabled="!isLoggedIn || isVoting(issue.number)"
          :loading="isVoting(issue.number)"
          variant="tonal"
          @click="toggleVote()"
        >
          <v-icon
            :icon="issue.voted ? 'mdi-thumb-up' : 'mdi-thumb-up-outline'"
            start
          />
          {{ formatNumber(issue.voteCount || 0) }} {{ issue.voteCount === 1 ? 'vote' : 'votes' }}
        </v-btn>
        <v-btn
          :loading="status === 'pending'"
          variant="tonal"
          @click="refresh()"
        >
          <v-icon
            icon="mdi-refresh"
            start
          />
          Refresh
        </v-btn>
        <v-btn
          variant="tonal"
          @click="openExternal(issue.url)"
        >
          <v-icon
            icon="mdi-open-in-new"
            start
          />
          GitHub
        </v-btn>
      </template>
    </template>

    <v-card
      v-if="isValidNumber && (issue || status === 'pending' || error)"
      class="d-flex flex-column fill-height"
    >
      <template v-if="issue">
        <v-card-title class="text-wrap d-flex align-center flex-wrap ga-2">
          <span>{{ issue.title }}</span>
          <span class="text-disabled">#{{ issue.number }}</span>
        </v-card-title>

        <v-card-subtitle class="d-flex flex-wrap align-center ga-3 pb-2">
          <span v-if="issue.author">
            {{ issue.author.login }}
          </span>
          <span>
            <v-icon
              icon="mdi-clock-outline"
              size="14"
            />
            opened
            <rich-date :date="issue.createdAt" />
          </span>
          <span>
            <v-icon
              icon="mdi-comment-outline"
              size="14"
            />
            {{ issue.commentsCount || 0 }} comments
          </span>
        </v-card-subtitle>

        <div
          v-if="issue.labels?.length"
          class="d-flex flex-wrap ga-2 px-4 pb-3"
        >
          <v-chip
            v-for="label in issue.labels"
            :key="label.name"
            class="border"
            size="small"
            :style="getGitHubLabelStyle(label.color)"
            variant="flat"
          >
            {{ label.name }}
          </v-chip>
        </div>

        <v-divider class="mx-4" />

        <v-card-text class="flex-grow-1 overflow-y-auto">
          <div class="message-bubble">
            <!-- eslint-disable vue/no-v-html -->
            <article
              v-if="bodyHtml"
              class="markdown-body"
              v-html="bodyHtml"
            />
            <!-- eslint-enable vue/no-v-html -->
            <p
              v-else
              class="feedback-empty font-italic"
            >
              No description provided.
            </p>
          </div>

          <v-divider class="my-6" />

          <section class="timeline">
            <div class="d-flex align-center ga-2">
              <v-icon
                icon="mdi-comment-multiple-outline"
                size="20"
              />
              <h3 class="text-subtitle-1 font-weight-bold ma-0">
                Activity
              </h3>
            </div>

            <div
              v-if="!timeline.length"
              class="text-disabled font-italic"
            >
              No comments or activity yet.
            </div>

            <div
              v-for="(item, index) in timeline"
              :key="`${item.kind}-${item.id ?? index}`"
              class="timeline-item"
            >
              <div
                v-if="item.kind === 'comment'"
                class="feedback-comment"
              >
                <v-avatar
                  class="feedback-comment__avatar"
                  size="40"
                >
                  <v-img
                    v-if="item.actor?.avatarUrl"
                    :alt="item.actor.login"
                    :src="item.actor.avatarUrl"
                  />
                  <v-icon
                    v-else
                    icon="mdi-account-circle-outline"
                  />
                </v-avatar>
                <div class="message-bubble feedback-comment__bubble">
                  <div class="feedback-comment__meta">
                    <strong>{{ item.actor?.login || 'ghost' }}</strong>
                    <rich-date
                      class="text-caption text-medium-emphasis"
                      :date="item.createdAt"
                    />
                  </div>
                  <!-- eslint-disable vue/no-v-html -->
                  <div
                    class="markdown-body"
                    v-html="item.bodyHtml"
                  />
                  <!-- eslint-enable vue/no-v-html -->
                </div>
              </div>

              <div
                v-else
                class="timeline-event"
              >
                <v-icon
                  icon="mdi-record-circle-outline"
                  size="16"
                />
                <strong>{{ item.actor?.login || 'ghost' }}</strong>
                <span>{{ item.description }}</span>
                <v-chip
                  v-if="item.label"
                  class="border text-caption"
                  size="x-small"
                  :style="getGitHubLabelStyle(item.label.color)"
                  variant="flat"
                >
                  {{ item.label.name }}
                </v-chip>
                <rich-date :date="item.createdAt" />
              </div>
            </div>
          </section>
        </v-card-text>

        <v-divider />

        <v-card-actions class="flex-wrap pa-3">
          <template v-if="isLoggedIn">
            <v-textarea
              v-model="commentBody"
              auto-grow
              class="w-100"
              :disabled="isSubmittingComment"
              hide-details="auto"
              label="Add a comment"
              rows="2"
              :rules="[v => !v || v.length <= maxCommentLength || `Maximum ${maxCommentLength} characters`]"
            />
            <v-spacer />
            <v-btn
              class="mt-2"
              :disabled="!canSubmitComment"
              :loading="isSubmittingComment"
              variant="tonal"
              @click="submitComment"
            >
              <v-icon
                icon="mdi-send"
                start
              />
              Comment
            </v-btn>
          </template>
          <template v-else>
            <span class="text-disabled">Log in to join the discussion.</span>
            <v-spacer />
            <v-btn
              to="/login"
              variant="tonal"
            >
              Log in
            </v-btn>
          </template>
        </v-card-actions>
      </template>

      <v-card-text
        v-else-if="error"
        class="d-flex flex-column align-center justify-center pa-8 text-center"
      >
        <v-icon
          class="mb-2"
          color="error"
          icon="mdi-alert-circle-outline"
          size="48"
        />
        <span class="text-disabled">Unable to load this feedback.</span>
        <v-btn
          class="mt-4"
          to="/feedback"
          variant="tonal"
        >
          Back to feedback
        </v-btn>
      </v-card-text>
    </v-card>

    <v-card
      v-else
      class="pa-8 text-center"
    >
      <v-icon
        class="mb-2"
        color="disabled"
        icon="mdi-help-circle-outline"
        size="48"
      />
      <div class="text-h6">
        Feedback not found
      </div>
      <v-btn
        class="mt-4"
        to="/feedback"
        variant="tonal"
      >
        Back to feedback
      </v-btn>
    </v-card>
  </s-page-content>
</template>

<style scoped lang="scss">
  .timeline {
    display: flex;
    flex-direction: column;
    gap: 12px;
  }

  .feedback-comment {
    display: flex;
    align-items: flex-start;
    gap: 8px;
    max-width: 100%;
    position: relative;

    &::before {
      content: '';
      position: absolute;
      top: 0;
      left: 26px;
      width: 0;
      height: 0;
      border-style: solid;
      border-width: 0 16px 16px 16px;
      border-color: transparent #3c3c3c transparent transparent;
    }
  }

  .feedback-comment__avatar {
    flex-shrink: 0;
  }

  .message-bubble {
    padding: 5px 10px;
    border-radius: 10px;
    background: #3c3c3c;
    color: #fff;

    :deep(a) {
      color: #90caf9;
    }

    :deep(code),
    :deep(pre) {
      background: rgba(255, 255, 255, 0.12);
      color: inherit;
    }

    :deep(blockquote) {
      border-left-color: rgba(255, 255, 255, 0.35);
      color: rgba(255, 255, 255, 0.75);
    }
  }

  .feedback-comment__bubble {
    flex: 1 1 auto;
    min-width: 0;
  }

  .feedback-empty {
    margin: 0;
    color: rgba(255, 255, 255, 0.6);
  }

  .feedback-comment__meta {
    display: flex;
    align-items: center;
    flex-wrap: wrap;
    gap: 8px;
    margin-bottom: 4px;
    font-size: 0.875rem;

    strong {
      color: #fff;
    }

    .text-medium-emphasis {
      color: #888 !important;
    }
  }

  .timeline-event {
    display: flex;
    align-items: center;
    flex-wrap: wrap;
    gap: 8px;
    margin: 4px 0;
    font-size: 0.75rem;
    color: rgba(var(--v-theme-on-surface), var(--v-medium-emphasis-opacity));

    strong {
      color: rgb(var(--v-theme-primary));
    }
  }

  .markdown-body {
    :deep(p) {
      margin: 0 0 1em;
    }

    :deep(p:last-child) {
      margin-bottom: 0;
    }

    :deep(code) {
      padding: 0.1em 0.35em;
      border-radius: 4px;
      background: rgba(var(--v-theme-on-surface), 0.08);
      font-size: 0.9em;
    }

    :deep(pre) {
      padding: 0.75em;
      overflow-x: auto;
      border-radius: 4px;
      background: rgba(var(--v-theme-on-surface), 0.06);
    }

    :deep(pre code) {
      padding: 0;
      background: none;
    }

    :deep(blockquote) {
      margin: 0 0 1em;
      padding: 0.25em 1em;
      border-left: 3px solid rgba(var(--v-theme-on-surface), 0.25);
      color: rgba(var(--v-theme-on-surface), 0.7);
    }

    :deep(ul),
    :deep(ol) {
      padding-left: 1.5em;
      margin-bottom: 1em;
    }

    :deep(img) {
      max-width: 100%;
      height: auto;
      border-radius: 4px;
      vertical-align: middle;
    }
  }
</style>
