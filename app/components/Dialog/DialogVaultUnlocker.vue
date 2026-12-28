<script setup>
  defineProps({
    suppressed: {
      type: Boolean,
      default: false
    }
  });

  const { user } = storeToRefs(useAuthStore());
  const { isUnlocked, unlock, getHint } = useVaultSecurity();
  const router = useRouter();

  const passwordInput = ref('');
  const errorMessage = ref('');
  const forget = ref(true);
  const checking = ref(false);
  const hint = ref(null);
  const { isOpen } = useDialog('dialog', { autoOpen: () => !!user.value?.publicKey && !isUnlocked.value });

  watch(isOpen, async (open) => {
    if (!open || !user.value?.publicKey) {
      return;
    }

    errorMessage.value = '';
    passwordInput.value = '';

    try {
      hint.value = await getHint();
    } catch (error) {
      console.error(error);
      hint.value = null;
    }
  }, { immediate: true });

  watch(passwordInput, () => {
    errorMessage.value = '';
  });

  const cancel = () => {
    // Return to the previous page when /vault was opened in-app.
    if (window.history.state?.back) {
      router.back();
    } else {
      navigateTo('/');
    }
  };

  const check = async () => {
    if (!passwordInput.value || checking.value) {
      return;
    }

    checking.value = true;
    errorMessage.value = '';

    try {
      const unlocked = await unlock(passwordInput.value, {
        expiresIn: forget.value ? 60 * 60 * 1000 : null
      });

      if (unlocked) {
        passwordInput.value = '';
      } else {
        errorMessage.value = 'Incorrect password. Please try again.';
      }
    } catch (error) {
      console.error(error);
      errorMessage.value = 'Something went wrong while unlocking your vault.';
    } finally {
      checking.value = false;
    }
  };
</script>

<template>
  <div>
    <dialog-vault-security v-if="!user.publicKey" />

    <s-dialog
      v-else-if="!isUnlocked && !suppressed"
      ref="dialog"
      :close-on-back="false"
      max-width="500"
      persistent
    >
      <v-card data-tour="vault-unlock-dialog">
        <v-card-title>
          Enter your vault password
        </v-card-title>
        <v-card-text>
          <input-password
            v-model="passwordInput"
            :error-messages="errorMessage"
            :hint="hint || ''"
            persistent-hint
            :rules="[]"
            @keyup.enter="check"
          />
          <v-checkbox
            v-model="forget"
            hide-details
            label="Forget after 1 hour"
          />
        </v-card-text>
        <v-card-actions>
          <v-btn
            variant="text"
            @click="cancel"
          >
            Cancel
          </v-btn>
          <v-spacer />
          <nuxt-link
            class="text-error text-decoration-underline"
            :to="{ path: '/vault', query: { action: 'manage' } }"
          >
            <small class="d-none d-sm-block">Forgot password? Reset vault here</small>
            <small class="d-block d-sm-none">Reset vault</small>
          </nuxt-link>
          <v-spacer />
          <v-btn
            :disabled="!passwordInput || checking"
            :loading="checking"
            variant="tonal"
            @click="check"
          >
            Submit
          </v-btn>
        </v-card-actions>
      </v-card>
    </s-dialog>
  </div>
</template>
