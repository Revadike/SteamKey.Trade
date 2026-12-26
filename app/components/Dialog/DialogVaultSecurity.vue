<script setup>
  import { getHintError, getPasswordError, PASSWORD_HINT_MAX_LENGTH } from '~/assets/js/validate';

  const { loading, onSubmit } = useDialog('dialog', { autoOpen: true });
  const password = ref('');
  const hint = ref('');
  const valid = ref(false);
  const form = ref(null);
  const { setup } = useVaultSecurity();

  const passwordRules = [
    v => getPasswordError(v) || true
  ];

  const hintRules = [
    v => getHintError(v, password.value) || true
  ];

  const submit = onSubmit(async () => {
    if (form.value) {
      const { valid: isValid } = await form.value.validate();
      if (!isValid) {
        return false;
      }
    }

    return setup(password.value, hint.value);
  });
</script>

<template>
  <s-dialog
    ref="dialog"
    persistent
    width="720"
  >
    <v-form
      ref="form"
      v-model="valid"
    >
      <v-card data-tour="vault-setup-dialog">
        <v-card-title>
          Vault Security Setup
        </v-card-title>
        <v-card-text>
          <v-alert
            icon="mdi-information-outline"
            text="It looks like you have not set up your vault security yet. Please enter a secure password for us to generate encryption keys."
            variant="tonal"
          />

          <input-password
            v-model="password"
            autocomplete="new-password"
            class="mt-6"
            label="Password"
            :rules="passwordRules"
            variant="outlined"
          />

          <vault-password-strength
            class="mt-1"
            :password="password"
          />

          <v-alert
            v-if="password"
            class="mt-4"
            icon="mdi-lightbulb-on-outline"
            type="info"
            variant="tonal"
          >
            <p class="mb-2">
              <b>Best practices:</b>
            </p>
            <ul class="pl-4 text-body-2">
              <li>Use a long, unique passphrase you do not use on any other site.</li>
              <li>A few random words with spaces, or a password manager, works well.</li>
              <li>Longer is stronger. You do not need special characters or numbers.</li>
            </ul>
          </v-alert>

          <v-text-field
            v-model="hint"
            class="mt-4"
            counter
            hint="Optional. Shown under the password field on the unlock screen."
            label="Password hint"
            :maxlength="PASSWORD_HINT_MAX_LENGTH"
            persistent-hint
            prepend-inner-icon="mdi-lightbulb-on-outline"
            :rules="hintRules"
            variant="outlined"
          />

          <v-alert
            class="mt-4"
            icon="mdi-shield-outline"
            text="Hints are stored unencrypted and are visible to site administrators. Never include your password in the hint. We do not store your password: if you forget it, your vault cannot be recovered and can only be reset."
            type="warning"
            variant="tonal"
          />
        </v-card-text>
        <v-card-actions>
          <v-btn
            to="/"
            variant="text"
          >
            Cancel
          </v-btn>

          <v-spacer />

          <v-btn
            :disabled="!password || !valid || loading"
            :loading="loading"
            type="submit"
            @click="submit"
          >
            Submit
          </v-btn>
        </v-card-actions>
      </v-card>
    </v-form>
  </s-dialog>
</template>
