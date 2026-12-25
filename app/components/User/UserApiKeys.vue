<script setup>
  import { formatDate, relativeDate } from '~/assets/js/format';

  const { user: authUser } = useAuthStore();
  const supabase = useSupabaseClient();
  const { ApiKey } = useORM();
  const snackbarStore = useSnackbarStore();

  const { data: apiKeys, status, error, refresh } = useSupabaseData('api-keys', { userId: authUser.id });

  const { isOpen: createDialogOpen, loading: creating, open: openCreateDialog, close: closeCreateDialog } = useDialog('createDialog');
  const { isOpen: keyDialogOpen, open: openKeyDialog, close: closeKeyDialog } = useDialog('keyDialog');
  const { isOpen: revokeDialogOpen, loading: revoking, open: openRevokeDialog, close: closeRevokeDialog, onSubmit: onRevokeSubmit } = useDialog('revokeDialog');

  const createForm = ref(null);
  const label = ref('Default');
  const revealedKey = ref(null);
  const revokeTarget = ref(null);

  const labelRules = [
    v => (v || '').trim().length <= 64 || 'Label must be 64 characters or fewer'
  ];

  watch(createDialogOpen, async (open) => {
    if (!open) {
      return;
    }

    label.value = 'Default';
    revealedKey.value = null;

    await nextTick();
    createForm.value?.resetValidation();
  });

  watch(keyDialogOpen, (open) => {
    if (!open) {
      revealedKey.value = null;
    }
  });

  watch(revokeDialogOpen, (open) => {
    if (!open) {
      revokeTarget.value = null;
    }
  });

  watch(() => error.value, (err) => {
    if (err) {
      console.error(err);
      snackbarStore.set('error', 'Failed to load API keys');
    }
  }, { immediate: true });

  const copyKey = async () => {
    if (!revealedKey.value) {
      return;
    }

    try {
      await navigator.clipboard.writeText(revealedKey.value);
      snackbarStore.set('success', 'API key copied to clipboard');
    } catch (err) {
      console.error(err);
      snackbarStore.set('error', 'Failed to copy API key');
    }
  };

  const createKey = async () => {
    if (creating.value) {
      return;
    }

    if (createForm.value) {
      const { valid } = await createForm.value.validate();
      if (!valid) {
        return;
      }
    }

    creating.value = true;

    try {
      const { key } = await ApiKey.createKey(supabase, label.value.trim() || 'Default');
      revealedKey.value = key;

      await refresh();
      closeCreateDialog();
      await nextTick();

      if (revealedKey.value) {
        openKeyDialog();
      }
    } catch (err) {
      console.error(err);
      snackbarStore.set('error', 'Failed to create API key');
    } finally {
      creating.value = false;
    }
  };

  const startRevoke = (apiKey) => {
    revokeTarget.value = apiKey;
    openRevokeDialog();
  };

  const revokeKey = onRevokeSubmit(async () => {
    if (!revokeTarget.value) {
      return false;
    }

    await ApiKey.revoke(supabase, revokeTarget.value.id);

    await refresh();
  }, {
    success: 'API key revoked',
    error: 'Failed to revoke API key'
  });
</script>

<template>
  <v-card class="mb-4">
    <v-card-title class="d-flex flex-wrap align-center ga-2">
      <span>API Keys</span>
      <v-spacer />
      <v-btn
        color="primary"
        prepend-icon="mdi-plus"
        type="button"
        variant="tonal"
        @click="openCreateDialog"
      >
        Create API key
      </v-btn>
    </v-card-title>
    <v-card-text>
      <p class="text-body-2 text-medium-emphasis mb-4">
        Create personal keys for third-party API access. Keys act as your account under row-level security, so keep them secret. Send a key in the <code>X-API-Key</code> header when making requests, and see the <nuxt-link to="/docs">API documentation</nuxt-link> for details.
      </p>

      <v-progress-linear
        v-if="status === 'pending'"
        indeterminate
      />
      <div
        v-else-if="!apiKeys?.length"
        class="text-center text-disabled py-4"
      >
        {{ error ? 'Failed to load API keys' : 'No API keys yet' }}
      </div>
      <v-table
        v-else
        density="compact"
      >
        <thead>
          <tr>
            <th>Label</th>
            <th>Key</th>
            <th>Created</th>
            <th>Last used</th>
            <th class="text-right">
              Actions
            </th>
          </tr>
        </thead>
        <tbody>
          <tr
            v-for="apiKey in apiKeys"
            :key="apiKey.id"
          >
            <td>{{ apiKey.label }}</td>
            <td class="text-mono">
              {{ apiKey.keyPrefix }}…
            </td>
            <td>{{ formatDate(apiKey.createdAt) }}</td>
            <td>{{ apiKey.lastUsedAt ? relativeDate(apiKey.lastUsedAt) : 'Never' }}</td>
            <td class="text-right">
              <v-btn
                color="error"
                size="small"
                type="button"
                variant="text"
                @click="startRevoke(apiKey)"
              >
                <v-icon
                  icon="mdi-delete"
                  start
                />
                Revoke
              </v-btn>
            </td>
          </tr>
        </tbody>
      </v-table>
    </v-card-text>
  </v-card>

  <s-dialog
    ref="createDialog"
    width="500"
  >
    <v-form
      ref="createForm"
      @submit.prevent="createKey"
    >
      <v-card :loading="creating">
        <v-card-title>Create API key</v-card-title>
        <v-card-text>
          <v-text-field
            v-model="label"
            autocomplete="off"
            counter
            hint="Use a label to identify where this key is used"
            label="Label"
            :maxlength="64"
            persistent-hint
            :rules="labelRules"
            variant="outlined"
          />

          <v-alert
            class="mt-4"
            density="compact"
            type="warning"
            variant="tonal"
          >
            API keys are shown only once. Copy and store the key securely after creating it.
          </v-alert>
        </v-card-text>
        <v-divider />
        <v-card-actions>
          <v-spacer />
          <v-btn
            :disabled="creating"
            type="button"
            variant="text"
            @click="closeCreateDialog"
          >
            Cancel
          </v-btn>
          <v-btn
            color="primary"
            :disabled="creating"
            :loading="creating"
            type="button"
            variant="tonal"
            @click="createKey"
          >
            Create
          </v-btn>
        </v-card-actions>
      </v-card>
    </v-form>
  </s-dialog>

  <s-dialog
    ref="keyDialog"
    width="600"
  >
    <v-card>
      <v-card-title>API key created</v-card-title>
      <v-card-text>
        <p class="text-body-2 mb-4">
          Copy your API key now. <strong>This key will not be shown again.</strong>
        </p>

        <v-text-field
          class="text-mono"
          label="API key"
          :model-value="revealedKey"
          readonly
          variant="outlined"
        >
          <template #append-inner>
            <v-btn
              aria-label="Copy API key"
              icon="mdi-content-copy"
              size="small"
              type="button"
              variant="text"
              @click="copyKey"
            />
          </template>
        </v-text-field>

        <p class="text-caption text-medium-emphasis mt-2">
          Send this key in the <code>X-API-Key</code> request header.
        </p>
      </v-card-text>
      <v-divider />
      <v-card-actions>
        <v-spacer />
        <v-btn
          color="primary"
          type="button"
          variant="tonal"
          @click="closeKeyDialog"
        >
          Close
        </v-btn>
      </v-card-actions>
    </v-card>
  </s-dialog>

  <s-dialog
    ref="revokeDialog"
    width="500"
  >
    <v-card :loading="revoking">
      <v-card-title>Revoke API key?</v-card-title>
      <v-card-text>
        <p v-if="revokeTarget">
          The key <strong>{{ revokeTarget.label }}</strong>
          (<span class="text-mono">{{ revokeTarget.keyPrefix }}…</span>)
          will stop working immediately. This cannot be undone.
        </p>
      </v-card-text>
      <v-divider />
      <v-card-actions>
        <v-btn
          :disabled="revoking"
          type="button"
          variant="text"
          @click="closeRevokeDialog"
        >
          Cancel
        </v-btn>
        <v-spacer />
        <v-btn
          color="error"
          :disabled="revoking"
          :loading="revoking"
          type="button"
          variant="tonal"
          @click="revokeKey"
        >
          Revoke
        </v-btn>
      </v-card-actions>
    </v-card>
  </s-dialog>
</template>
