<script setup>
  import { getGitHubErrorMessage } from '~/assets/js/github';

  const props = defineProps({
    type: {
      type: String,
      default: 'idea',
      validator: value => ['idea', 'bug'].includes(value)
    }
  });

  const emit = defineEmits(['created']);

  const supabase = useSupabaseClient();
  const snackbarStore = useSnackbarStore();
  const authStore = useAuthStore();
  const { close, loading, onSubmit } = useDialog('dialog');

  const model = defineModel({ type: Boolean, default: false });
  const formValid = ref(false);
  const title = ref('');
  const description = ref('');
  const useCase = ref('');
  const steps = ref('');
  const expected = ref('');
  const titleMax = 256;
  const bodyMax = 10000;

  const isBug = computed(() => props.type === 'bug');
  const dialogTitle = computed(() => isBug.value ? 'Report a bug' : 'Share an idea');
  const dialogIcon = computed(() => isBug.value ? 'mdi-bug-outline' : 'mdi-lightbulb-outline');
  const canSubmit = computed(() => formValid.value && Boolean(title.value.trim()));

  const siteUser = computed(() => {
    const user = authStore.user;
    if (!user) {
      return null;
    }

    return {
      name: user.displayName || user.steamId || 'Unknown user',
      slug: user.customUrl || user.steamId
    };
  });

  watch(() => props.type, () => {
    description.value = '';
    useCase.value = '';
    steps.value = '';
    expected.value = '';
  });

  const resetFields = () => {
    title.value = '';
    description.value = '';
    useCase.value = '';
    steps.value = '';
    expected.value = '';
  };

  const buildBody = () => {
    const sections = [];
    const add = (heading, value) => {
      const text = value.trim();
      if (text) {
        sections.push(`### ${heading}\n${text}`);
      }
    };

    if (isBug.value) {
      add('What happened', description.value);
      add('Steps to reproduce', steps.value);
      add('Expected behavior', expected.value);
    } else {
      add('Idea', description.value);
      add('How would it help', useCase.value);
    }

    return sections.join('\n\n');
  };

  const submit = onSubmit(async () => {
    if (!title.value.trim()) {
      snackbarStore.set('error', 'A title is required');
      return false;
    }

    const { data, error } = await supabase.functions.invoke('github', {
      body: {
        action: 'create',
        type: props.type,
        title: title.value.slice(0, titleMax),
        body: buildBody().slice(0, bodyMax)
      }
    });
    if (error) {
      snackbarStore.set('error', await getGitHubErrorMessage(error, 'Unable to submit your feedback'));
      return false;
    }

    resetFields();
    emit('created', data);
    if (data?.number) {
      await navigateTo(`/feedback/${data.number}`);
    }

    return true;
  }, {
    success: 'Feedback submitted',
    error: 'Unable to submit your feedback'
  });
</script>

<template>
  <s-dialog
    ref="dialog"
    v-model="model"
    width="620"
  >
    <v-card :loading="loading">
      <v-form
        v-model="formValid"
        @submit.prevent="submit"
      >
        <v-card-title>
          <v-icon
            :icon="dialogIcon"
            start
          />
          {{ dialogTitle }}
        </v-card-title>

        <v-card-text>
          <v-alert
            class="mb-4"
            density="compact"
            icon="mdi-information-outline"
            type="info"
            variant="tonal"
          >
            Posted publicly on GitHub as
            <template v-if="siteUser">
              <nuxt-link :to="`/user/${encodeURIComponent(siteUser.slug || '')}`">
                <strong>{{ siteUser.name }}</strong>
              </nuxt-link>.
            </template>
          </v-alert>

          <v-text-field
            v-model="title"
            autofocus
            class="mb-3"
            label="Title"
            :maxlength="titleMax"
            placeholder="Short summary"
            :rules="[v => Boolean(v && v.trim()) || 'A title is required']"
          />

          <template v-if="isBug">
            <v-textarea
              v-model="description"
              auto-grow
              class="mb-3"
              label="What happened?"
              placeholder="Describe the bug or issue you encountered"
              rows="3"
            />
            <v-textarea
              v-model="steps"
              auto-grow
              class="mb-3"
              label="Steps to reproduce"
              placeholder="What steps led to the issue?"
              rows="3"
            />
            <v-text-field
              v-model="expected"
              label="Expected behavior"
              placeholder="What did you expect to happen?"
            />
          </template>

          <template v-else>
            <v-textarea
              v-model="description"
              auto-grow
              class="mb-3"
              label="Describe your idea"
              placeholder="What would you like to see?"
              rows="3"
            />
            <v-textarea
              v-model="useCase"
              auto-grow
              label="How would it help?"
              placeholder="What problem does it solve?"
              rows="3"
            />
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
            :disabled="!canSubmit || loading"
            :loading="loading"
            type="submit"
            variant="tonal"
          >
            Submit
          </v-btn>
        </v-card-actions>
      </v-form>
    </v-card>
  </s-dialog>
</template>
