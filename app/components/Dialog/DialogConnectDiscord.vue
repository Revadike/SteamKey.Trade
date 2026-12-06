<script setup>
  const { setUser } = useAuthStore();
  const { user } = storeToRefs(useAuthStore());
  const { User } = useORM();

  const discordId = ref('');
  const valid = ref(false);

  // Check if dialog should be shown
  const shouldShowDialog = computed(() => {
    if (!user.value) {
      return false;
    }

    // If user already has Discord ID, don't show
    if (user.value.discordId) {
      return false;
    }

    // Check if updatedAt is null or before max(createdAt, 2025-09-16)
    const cutoffDate = new Date('2025-09-16');
    const createdAt = user.value.createdAt ? new Date(user.value.createdAt) : null;
    const updatedAt = user.value.updatedAt ? new Date(user.value.updatedAt) : null;

    // Use the later of createdAt or cutoff date
    const thresholdDate = createdAt && createdAt > cutoffDate ? createdAt : cutoffDate;

    // Show dialog if updatedAt is null or before threshold
    return !updatedAt || updatedAt < thresholdDate;
  });

  const { loading, onSubmit } = useDialog('dialog', { autoOpen: shouldShowDialog });

  const submitDiscordId = onSubmit(async () => {
    if (!valid.value) {
      return false;
    }

    const userInstance = new User(user.value.id);
    userInstance.discordId = discordId.value;

    await userInstance.save();

    setUser({ ...user.value, discordId: discordId.value });
  }, {
    success: 'Discord ID saved successfully!',
    error: 'Failed to save Discord ID. Please try again.'
  });

  const dismiss = onSubmit(async () => {
    const userInstance = new User(user.value.id);
    // Just save without any changes to update the updatedAt timestamp
    await userInstance.save();

    setUser({ ...user.value, updatedAt: new Date().toISOString() });
  }, {
    error: 'Something went wrong. Please try again.'
  });
</script>

<template>
  <s-dialog
    ref="dialog"
    max-width="600"
    persistent
  >
    <v-form
      v-model="valid"
      @submit.prevent="submitDiscordId"
    >
      <v-card>
        <v-card-title class="d-flex align-center">
          <v-icon
            class="mr-2"
            icon="icon-discord"
          />
          Connect Your Discord Account
        </v-card-title>

        <v-card-text>
          <p>
            Connect your Discord account to receive notifications on our <a
              href="/discord"
              target="_blank"
            >
              {{ 'Discord server' }}
            </a> for new and accepted trade offers. Alternatively, receive notifications via the <a href="steam://friends/joinchat/103582791474397691">group chat</a> of our <a
              href="/steam"
              target="_blank"
            >Steam group</a>.
          </p>
          <p class="mt-2 mb-6">
            You can always add or change your Discord ID later in your <nuxt-link to="/settings">
              {{ 'profile settings' }}
            </nuxt-link>.
          </p>

          <v-text-field
            v-model="discordId"
            class="mb-6"
            clearable
            :hint="User.descriptions.discordId"
            :label="User.labels.discordId"
            persistent-hint
            prepend-inner-icon="icon-discord"
            :rules="[
              v => !!v || 'Discord ID is required',
              v => /^\d{17,19}$/.test(v) || 'Invalid Discord ID format',
            ]"
            variant="outlined"
          />

          <v-card
            class="mt-4"
            color="surface-variant"
            variant="tonal"
          >
            <v-card-text>
              <div class="d-flex align-start">
                <div class="flex-grow-1">
                  <h4 class="mb-2">
                    How to find your Discord User ID:
                  </h4>
                  <ol class="pl-4">
                    <li>Open Discord and go to User Settings (gear icon)</li>
                    <li>Navigate to Advanced settings</li>
                    <li>Enable "Developer Mode"</li>
                    <li>Right-click on your username and select "Copy User ID"</li>
                  </ol>
                </div>
                <v-img
                  alt="Discord User ID location"
                  src="/discord.png"
                  width="250"
                />
              </div>
            </v-card-text>
          </v-card>
        </v-card-text>

        <v-card-actions>
          <v-btn
            :disabled="loading"
            variant="text"
            @click="dismiss"
          >
            Maybe Later
          </v-btn>

          <v-spacer />

          <v-btn
            color="primary"
            :disabled="!valid || loading"
            :loading="loading"
            type="submit"
            variant="tonal"
          >
            Connect Discord
          </v-btn>
        </v-card-actions>
      </v-card>
    </v-form>
  </s-dialog>
</template>
