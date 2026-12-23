<script setup>
  import { formatDate } from '~/assets/js/format';
  import { getHintError, getPasswordError, PASSWORD_HINT_MAX_LENGTH } from '~/assets/js/validate';

  const emit = defineEmits(['reset']);
  const model = defineModel({ type: Boolean, default: false });

  const snackbarStore = useSnackbarStore();
  const { setPublicKey } = useAuthStore();
  const supabase = useSupabaseClient();
  const { isUnlocked, unlockExpiry, requiresCurrentPasswordForChange, lock, changePassword, getHint, updateHint } = useVaultSecurity();
  const { close, isOpen, loading, onSubmit } = useDialog('dialog');

  const currentPassword = ref('');
  const newPassword = ref('');
  const confirmPassword = ref('');
  const passwordForm = ref(null);

  const hint = ref('');
  const hintPassword = ref('');
  const hintForm = ref(null);

  const RESET_CONFIRMATION = 'This cannot be undone';

  const resettingVault = ref(false);
  const resetConfirmOpen = ref(false);
  const resetConfirmation = ref('');
  const resetConfirmed = computed(() => resetConfirmation.value.trim().toLowerCase() === RESET_CONFIRMATION.toLowerCase());

  watch(resetConfirmOpen, (open) => {
    if (!open) {
      resetConfirmation.value = '';
    }
  });

  const passwordsMatch = computed(() => newPassword.value === confirmPassword.value);
  const canChangePassword = computed(() =>
    (!requiresCurrentPasswordForChange.value || !!currentPassword.value)
    && !!newPassword.value
    && passwordsMatch.value
    && !getPasswordError(newPassword.value)
  );

  const currentPasswordRules = [
    v => !!v || 'Enter your current password'
  ];

  const newPasswordRules = [
    v => getPasswordError(v) || true
  ];

  const confirmPasswordRules = [
    v => !!v || 'Confirm your new password',
    v => v === newPassword.value || 'Passwords do not match'
  ];

  const hintRules = [
    v => getHintError(v) || true
  ];

  watch(isOpen, async (open) => {
    currentPassword.value = '';
    newPassword.value = '';
    confirmPassword.value = '';
    hintPassword.value = '';

    if (!open) {
      return;
    }

    try {
      hint.value = await getHint() || '';
    } catch (error) {
      console.error(error);
      hint.value = '';
    }
  });

  const submitPassword = onSubmit(async () => {
    if (passwordForm.value) {
      const { valid } = await passwordForm.value.validate();
      if (!valid) {
        return false;
      }
    }

    return changePassword(newPassword.value, requiresCurrentPasswordForChange.value ? currentPassword.value : undefined);
  }, {
    error: 'Failed to change vault password'
  });

  const submitHint = onSubmit(async () => {
    if (hintForm.value) {
      const { valid } = await hintForm.value.validate();
      if (!valid) {
        return false;
      }
    }

    return updateHint(hint.value || '', isUnlocked.value ? undefined : hintPassword.value);
  }, {
    success: 'Password hint saved',
    error: 'Failed to save password hint'
  });

  const lockVault = async () => {
    await lock();
    snackbarStore.set('info', 'Your vault has been locked.');
    close();
  };

  const resetVault = async () => {
    resettingVault.value = true;

    try {
      const { error } = await supabase.rpc('reset_vault');
      if (error) {
        throw error;
      }

      clearNuxtData();
      snackbarStore.set('success', 'Your vault has been reset.');
      model.value = false;
      // Emit before clearing the public key, which unmounts this dialog.
      emit('reset');
      setPublicKey(null);
      await lock();
    } catch (error) {
      console.error(error);
      snackbarStore.set('error', 'Failed to reset vault');
    } finally {
      resettingVault.value = false;
    }
  };
</script>

<template>
  <s-dialog
    ref="dialog"
    v-model="model"
    scrollable
    width="720"
  >
    <template #activator="attrs">
      <slot
        name="activator"
        v-bind="attrs"
      />
    </template>

    <v-card :loading="loading">
      <v-card-title>
        Vault Management
      </v-card-title>

      <v-card-text>
        <div class="d-flex align-center flex-wrap ga-2">
          <v-chip
            :color="isUnlocked ? 'success' : 'warning'"
            :prepend-icon="isUnlocked ? 'mdi-lock-open-variant' : 'mdi-lock'"
            variant="tonal"
          >
            {{ isUnlocked ? 'Unlocked' : 'Locked' }}
          </v-chip>
          <span
            v-if="isUnlocked && unlockExpiry"
            class="text-caption text-medium-emphasis"
          >
            Locks automatically at {{ formatDate(unlockExpiry) }}
          </span>
          <span
            v-else-if="isUnlocked"
            class="text-caption text-medium-emphasis"
          >
            Stays unlocked until you lock it or sign out
          </span>
          <v-spacer />
          <v-btn
            :disabled="!isUnlocked"
            prepend-icon="mdi-lock"
            variant="tonal"
            @click="lockVault"
          >
            Lock vault
          </v-btn>
        </div>

        <v-divider class="my-4" />

        <p class="text-subtitle-1 mb-1">
          Change vault password
        </p>
        <p class="mb-3 text-body-2 text-medium-emphasis">
          Your vault entries and trades stay intact. Your vault key is re-encrypted with your new password.
          If you forget it, your vault can only be reset.
        </p>

        <v-form
          ref="passwordForm"
          @submit.prevent="submitPassword"
        >
          <input-password
            v-if="requiresCurrentPasswordForChange"
            v-model="currentPassword"
            autocomplete="current-password"
            label="Current password"
            :rules="currentPasswordRules"
            variant="outlined"
          />
          <input-password
            v-model="newPassword"
            autocomplete="new-password"
            label="New password"
            :rules="newPasswordRules"
            variant="outlined"
          />
          <vault-password-strength
            class="mb-3"
            :password="newPassword"
          />
          <input-password
            v-model="confirmPassword"
            autocomplete="new-password"
            label="Confirm new password"
            :rules="confirmPasswordRules"
            variant="outlined"
          />
          <div class="d-flex justify-end mt-2">
            <v-btn
              :disabled="!canChangePassword || loading"
              :loading="loading"
              type="submit"
              variant="tonal"
            >
              Change password
            </v-btn>
          </div>
        </v-form>

        <v-divider class="my-4" />

        <p class="text-subtitle-1 mb-1">
          Password hint
        </p>
        <p class="mb-3 text-body-2 text-medium-emphasis">
          Shown under the password field on the unlock screen. Hints are stored unencrypted and visible to site administrators, so never include your password.
        </p>

        <v-form
          ref="hintForm"
          @submit.prevent="submitHint"
        >
          <v-text-field
            v-model="hint"
            clearable
            counter
            label="Password hint (optional)"
            :maxlength="PASSWORD_HINT_MAX_LENGTH"
            prepend-inner-icon="mdi-lightbulb-on-outline"
            :rules="hintRules"
            variant="outlined"
          />
          <input-password
            v-if="!isUnlocked"
            v-model="hintPassword"
            autocomplete="current-password"
            label="Current password"
            :rules="currentPasswordRules"
            variant="outlined"
          />
          <div class="d-flex justify-end mt-2">
            <v-btn
              :disabled="loading || (!isUnlocked && !hintPassword)"
              :loading="loading"
              type="submit"
              variant="tonal"
            >
              Save hint
            </v-btn>
          </div>
        </v-form>

        <v-divider class="my-4" />

        <p class="text-subtitle-1 mb-1">
          Reset vault
        </p>
        <p class="mb-3 text-body-2 text-medium-emphasis">
          Permanently destroy your vault and every entry in it. This cannot be undone.
        </p>
        <dialog-confirm
          v-model="resetConfirmOpen"
          color="error"
          :confirm-disabled="!resetConfirmed"
          confirm-text="Reset vault"
          :loading="resettingVault"
          title="Reset your vault?"
          @confirm="resetVault"
        >
          <template #activator="attrs">
            <v-btn
              v-bind="attrs.props"
              color="red"
              prepend-icon="mdi-delete-forever-outline"
              variant="outlined"
            >
              Reset vault
            </v-btn>
          </template>

          <template #body>
            <v-alert
              icon="mdi-alert"
              type="error"
              variant="outlined"
            >
              <p>This will permanently destroy your entire vault.</p>
              <br>
              <p><b>This cannot be undone.</b> Your stored and received vault entries will be permanently deleted. There is no way to recover them.</p>
              <br>
              <p>Items you have already sent to other users in completed trades will remain in their vaults.</p>
            </v-alert>
            <div class="pa-4">
              <p class="text-body-2 mb-2">
                Type <b>{{ RESET_CONFIRMATION }}</b> to confirm.
              </p>
              <v-text-field
                v-model="resetConfirmation"
                autocomplete="off"
                hide-details
                label="Confirmation"
                variant="outlined"
              />
            </div>
          </template>
        </dialog-confirm>
      </v-card-text>

      <v-divider />

      <v-card-actions>
        <v-spacer />
        <v-btn
          variant="text"
          @click="close"
        >
          Close
        </v-btn>
      </v-card-actions>
    </v-card>
  </s-dialog>
</template>
