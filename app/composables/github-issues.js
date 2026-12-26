import { getGitHubErrorMessage } from '~/assets/js/github';

/**
 * A composable that toggles an issue vote through the GitHub edge function with
 * optimistic updates and per-issue pending state.
 *
 * @param {import('vue').Ref<object|null>} [target] - A single issue ref when no explicit issue is passed.
 * @returns {{ toggleVote: (issue?: object) => Promise<void>, isVoting: (number: number) => boolean }}
 */
export const useGitHubIssueVotes = (target) => {
  const supabase = useSupabaseClient();
  const snackbarStore = useSnackbarStore();
  const authStore = useAuthStore();
  const nuxtApp = useNuxtApp();
  const isLoggedIn = computed(() => authStore.isLoggedIn);
  const pending = ref(new Set());

  const syncCachedListVote = (number, voted, voteCount) => {
    const key = `github-issues-open-${authStore.user?.id || 'anon'}`;
    const item = nuxtApp.payload?.data?.[key]?.items?.find(entry => entry.number === number);
    if (item) {
      item.voted = voted;
      item.voteCount = voteCount;
    }
  };

  const isVoting = number => pending.value.has(number);

  const setPending = (number, value) => {
    const next = new Set(pending.value);
    if (value) {
      next.add(number);
    } else {
      next.delete(number);
    }

    pending.value = next;
  };

  /**
   * Toggles a vote for an issue, optimistically updates the UI, and rolls back on failure.
   *
   * @param {object} [issue] - Explicit issue object (defaults to the target ref).
   * @returns {Promise<void>}
   */
  const toggleVote = async (issue) => {
    const current = issue || toValue(target);
    if (!current || !current.number || !isLoggedIn.value || isVoting(current.number)) {
      return;
    }

    const previousVoted = Boolean(current.voted);
    const previousCount = Number(current.voteCount) || 0;
    const nextVoted = !previousVoted;

    current.voted = nextVoted;
    current.voteCount = Math.max(0, previousCount + (nextVoted ? 1 : -1));
    syncCachedListVote(current.number, current.voted, current.voteCount);
    setPending(current.number, true);

    try {
      const { data, error } = await supabase.functions.invoke('github', {
        body: {
          action: 'vote',
          number: current.number,
          vote: nextVoted
        }
      });
      if (error) {
        throw error;
      }

      current.voted = Boolean(data?.voted);
      current.voteCount = Number(data?.count) || 0;
      syncCachedListVote(current.number, current.voted, current.voteCount);
    } catch (error) {
      current.voted = previousVoted;
      current.voteCount = previousCount;
      syncCachedListVote(current.number, current.voted, current.voteCount);
      console.error(error);
      snackbarStore.set('error', await getGitHubErrorMessage(error, 'Unable to save your vote'));
    } finally {
      setPending(current.number, false);
    }
  };

  return { toggleVote, isVoting };
};
