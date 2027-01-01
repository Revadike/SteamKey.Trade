<script setup>
  import { validate } from 'uuid';
  import { relativeDate } from '~/assets/js/date';
  import { getErrorMessage } from '~/assets/js/errors';

  const props = defineProps({
    id: {
      type: String,
      required: true
    }
  });

  if (!validate(props.id)) {
    throw createError({
      statusCode: 400,
      statusMessage: 'Trade ID invalid',
      message: 'This is not a valid trade',
      fatal: true
    });
  }

  const { user, isLoggedIn } = useAuthStore();
  const { Collection, Tag, Trade, Review } = useORM();
  const { getRegionWarning } = useRegions();
  const snackbarStore = useSnackbarStore();
  const supabase = useSupabaseClient();

  const { data: trade, status: tradeStatus, error: tradeError, refresh: tradeRefresh } = useSupabaseData('trade', { id: props.id });
  const { data: tradeApps, status: appsStatus, error: appsError, refresh: appsRefresh } = useSupabaseData('trade-apps', { id: props.id });

  watch(() => tradeError.value || appsError.value, (error) => {
    if (error) {
      console.error(error);
      throw error;
    }
  });

  const refresh = () => Promise.all([
    tradeRefresh(),
    appsRefresh()
  ]);

  const { data: tradeViews } = useSupabaseData('trade-views', { id: props.id });
  const { data: senderProfile } = useSupabaseData('user', { id: () => trade.value?.senderId });
  const { data: receiverProfile } = useSupabaseData('user', { id: () => trade.value?.receiverId });
  const senderRegion = computed(() => senderProfile.value?.region || null);
  const receiverRegion = computed(() => receiverProfile.value?.region || null);

  const avatarGroupItems = computed(() => {
    if (!tradeViews.value) {
      return [];
    }

    return tradeViews.value.map(view => ({
      image: view.user?.avatar || undefined,
      icon: view.user?.avatar ? undefined : 'mdi-account',
      _raw: view // Store the original data
    }));
  });

  onMounted(async () => {
    if (!isLoggedIn) {
      return;
    }

    const instance = new Trade(props.id);
    await instance.view(user.id); // Mark the trade as viewed
  });

  const apps = ref({ sender: [], receiver: [] });
  const selectedApps = ref({ sender: [], receiver: [] });
  const mandatoryApps = ref({ sender: [], receiver: [] });

  const getSnapshotRegionTokens = app => (app.snapshot?.tags ?? [])
    .filter(tag => tag?.slug === 'region_lock')
    .flatMap(tag => Tag.resolveValue(tag, 'region_lock') || [])
    .filter(Boolean);

  const regionWarnings = computed(() => {
    const warnings = { sender: [], receiver: [] };
    for (const side of ['sender', 'receiver']) {
      const targetRegion = side === 'sender' ? receiverRegion.value : senderRegion.value;
      if (!targetRegion) {
        continue;
      }

      for (const app of apps.value[side] || []) {
        const warning = getRegionWarning(getSnapshotRegionTokens(app), targetRegion);
        if (warning) {
          warnings[side].push({
            appId: app.id,
            title: app.title || `App ${app.id}`,
            ...warning
          });
        }
      }
    }

    return warnings;
  });

  const getRegionWarningType = warnings => (warnings.some(({ status }) => status === 'mismatch') ? 'error' : 'warning');
  const getRegionWarningText = warnings => warnings.map(({ title, message }) => `${title}: ${message}`).join('; ');

  watch(() => tradeApps.value, (newTradeApps, oldTradeApps) => {
    // If `newTradeApps` is valid and contains both sender and receiver
    if (!newTradeApps?.sender || !newTradeApps?.receiver) {
      return;
    }

    // Extract the unique appIds from sender and receiver
    const newSenderAppIds = newTradeApps.sender.map(app => app.appId);
    const newReceiverAppIds = newTradeApps.receiver.map(app => app.appId);

    // Identify added or removed apps by comparing new vs old appIds
    const oldSenderAppIds = oldTradeApps?.sender?.map(app => app.appId) || [];
    const oldReceiverAppIds = oldTradeApps?.receiver?.map(app => app.appId) || [];

    // Determine which apps have been added or removed
    const addedSenderApps = newSenderAppIds.filter(appId => !oldSenderAppIds.includes(appId));
    const removedSenderApps = oldSenderAppIds.filter(appId => !newSenderAppIds.includes(appId));

    const addedReceiverApps = newReceiverAppIds.filter(appId => !oldReceiverAppIds.includes(appId));
    const removedReceiverApps = oldReceiverAppIds.filter(appId => !newReceiverAppIds.includes(appId));

    const appsChanged = addedSenderApps.length || removedSenderApps.length || addedReceiverApps.length || removedReceiverApps.length;
    // A new object reference means the trade apps were refreshed from the server;
    // in-place mutations come from local selection changes.
    const refreshed = newTradeApps !== oldTradeApps;

    if (!appsChanged && !refreshed) {
      return;
    }

    // Helper function to map embedded app data with snapshot information
    const mapAppsWithSnapshot = (sourceApps, filterFn = () => true) => {
      return sourceApps
        .filter(app => app.app && filterFn(app))
        .map(source => ({
          ...source.app,
          snapshot: source.snapshot,
          total: source.total, // pass total to TableApps
          collection: source.collectionId ? [{
            [Collection.tags.fields.collectionId]: source.collectionId,
            [Collection.fields.userId]: source.userId,
            [Collection.fields.type]: Collection.enums.type.tradelist
          }] : undefined
        }));
    };

    // Update `sender` and `receiver` arrays based on the current state
    apps.value.sender = mapAppsWithSnapshot(newTradeApps.sender);
    apps.value.receiver = mapAppsWithSnapshot(newTradeApps.receiver);

    // Update `mandatoryApps` for both sender and receiver
    mandatoryApps.value.sender = mapAppsWithSnapshot(newTradeApps.sender, ({ mandatory }) => mandatory);
    mandatoryApps.value.receiver = mapAppsWithSnapshot(newTradeApps.receiver, ({ mandatory }) => mandatory);

    // Set `selectedApps` based on the current state
    if (isAccepting.value) {
      // Keep the receiver's local selection across refreshes; only reset it when the app list changes
      if (appsChanged) {
        // When accepting, selected apps are the same as mandatory apps, or all selected if required total matches total offered apps
        selectedApps.value.sender = apps.value.sender.length === trade.value.senderTotal ? [...apps.value.sender] : [...mandatoryApps.value.sender];
        selectedApps.value.receiver = apps.value.receiver.length === trade.value.receiverTotal ? [...apps.value.receiver] : [...mandatoryApps.value.receiver];
      }
    } else {
      // Otherwise, use the selected flag from trade apps
      selectedApps.value.sender = mapAppsWithSnapshot(newTradeApps.sender, ({ selected }) => selected);
      selectedApps.value.receiver = mapAppsWithSnapshot(newTradeApps.receiver, ({ selected }) => selected);
    }
  }, { deep: true, immediate: true });

  const onTagsChanged = async (items) => {
    try {
      const updated = await Promise.all((Array.isArray(items) ? items : []).map(async (item) => {
        const collection = item.collection?.[0];
        if (!collection) {
          return null;
        }

        const tags = await Trade.updateAppSnapshotTags(supabase, {
          tradeId: props.id,
          userId: collection[Collection.fields.userId],
          appId: item.id,
          collectionId: collection[Collection.tags.fields.collectionId]
        });
        return { appId: item.id, tags };
      }));

      const matches = updated.filter(Boolean);
      for (const side of ['sender', 'receiver']) {
        for (const list of [apps.value[side], selectedApps.value[side], mandatoryApps.value[side]]) {
          for (const app of list || []) {
            const match = matches.find(({ appId }) => appId === app.id);
            if (match) {
              app.snapshot = { ...app.snapshot, tags: match.tags };
            }
          }
        }
      }
    } catch (error) {
      snackbarStore.set('error', await getErrorMessage(error, 'Failed to update tags'));
    }
  };

  watch(() => selectedApps.value, () => {
    for (const type of ['sender', 'receiver']) {
      for (let i = 0; i < tradeApps.value[type].length; i++) {
        const isSelected = mandatoryApps.value[type].some(app => app.id === tradeApps.value[type][i].appId)
          || selectedApps.value[type].some(app => app.id === tradeApps.value[type][i].appId);

        tradeApps.value[type][i].selected = isSelected;
      }
    }
  }, { deep: true });

  const isValid = computed(() => {
    return selectedApps.value.sender.length === trade.value.senderTotal
      && selectedApps.value.receiver.length === trade.value.receiverTotal;
  });

  const isLoading = computed(() => {
    return tradeStatus.value === 'pending' || appsStatus.value === 'pending';
  });

  const isAccepting = computed(() => {
    return isLoggedIn && trade.value && user.id && trade.value.receiverId === user.id && trade.value.status === Trade.enums.status.pending;
  });

  const submitting = ref(false);

  const getVaultComplete = () => {
    return ['sender', 'receiver'].every((side) => {
      const selected = selectedApps.value[side];
      if (selected.length !== trade.value[`${side}Total`]) {
        return false;
      }

      const selectedIds = new Set(selected.map(app => app.id));
      return tradeApps.value[side]
        .filter(({ appId }) => selectedIds.has(appId))
        .every(({ vaultEntries, total }) => vaultEntries && vaultEntries.filter(Boolean).length === total);
    });
  };

  const saveTrade = async (changes, { saveApps = false, successMessage } = {}) => {
    submitting.value = true;
    try {
      const instance = new Trade(props.id);

      if (saveApps) {
        if (!isValid.value) {
          snackbarStore.set('error', 'Please select all apps');
          return;
        }

        const apps = Object.values(tradeApps.value).flat();
        await instance.setApps(apps, true); // Update selection and connected vault entries
      }

      Object.assign(instance, changes);
      await instance.save();

      snackbarStore.set('success', successMessage || `Trade ${changes.status}`);
    } catch (error) {
      snackbarStore.set('error', error.message);
    } finally {
      submitting.value = false;
      await refresh();
    }
  };

  const acceptTrade = async ({ vaultless = false } = {}) => {
    const senderVaultless = !!trade.value.senderVaultless;
    const receiverVaultless = vaultless || !!trade.value.receiverVaultless;
    const bothVaultless = senderVaultless && receiverVaultless;
    const vaultComplete = !senderVaultless && !receiverVaultless && getVaultComplete();
    const status = bothVaultless || vaultComplete
      ? Trade.enums.status.completed
      : Trade.enums.status.accepted;

    let successMessage = 'Trade accepted';
    if (status === Trade.enums.status.completed) {
      successMessage = 'Trade completed';
    } else if (receiverVaultless && !senderVaultless) {
      successMessage = 'Off-platform exchange requested';
    }

    await saveTrade({
      status,
      senderVaultless,
      receiverVaultless
    }, {
      saveApps: true,
      successMessage
    });
  };

  const completeTrade = async ({ vaultless = false } = {}) => {
    const receiverVaultless = !!trade.value.receiverVaultless;
    const senderVaultless = vaultless;
    const bothVaultless = senderVaultless && receiverVaultless;
    const vaultComplete = !senderVaultless && !receiverVaultless && getVaultComplete();
    const status = bothVaultless || vaultComplete
      ? Trade.enums.status.completed
      : Trade.enums.status.accepted;

    let successMessage = 'Vault entries saved';
    if (status === Trade.enums.status.completed) {
      successMessage = 'Trade completed';
    } else if (senderVaultless && !receiverVaultless) {
      successMessage = 'Off-platform exchange requested';
    }

    await saveTrade({
      status,
      senderVaultless,
      receiverVaultless
    }, {
      saveApps: !vaultless,
      successMessage
    });
  };

  const agreeOffPlatform = async () => {
    const senderVaultless = isSender.value ? true : !!trade.value.senderVaultless;
    const receiverVaultless = isSender.value ? !!trade.value.receiverVaultless : true;

    await saveTrade({
      status: Trade.enums.status.completed,
      senderVaultless,
      receiverVaultless
    }, {
      successMessage: 'Trade completed'
    });
  };

  const proposeOffPlatform = async () => {
    const senderVaultless = isSender.value ? true : !!trade.value.senderVaultless;
    const receiverVaultless = isSender.value ? !!trade.value.receiverVaultless : true;

    await saveTrade({
      status: Trade.enums.status.accepted,
      senderVaultless,
      receiverVaultless
    }, {
      successMessage: 'Off-platform exchange requested'
    });
  };

  const cancelOffPlatform = async () => {
    const senderVaultless = isSender.value ? false : !!trade.value.senderVaultless;
    const receiverVaultless = isSender.value ? !!trade.value.receiverVaultless : false;

    await saveTrade({
      status: Trade.enums.status.accepted,
      senderVaultless,
      receiverVaultless
    }, {
      successMessage: 'Off-platform request cancelled'
    });
  };

  const abortTrade = () => saveTrade({ status: Trade.enums.status.aborted }, { successMessage: 'Trade aborted' });
  const declineTrade = () => saveTrade({ status: Trade.enums.status.declined }, { successMessage: 'Trade declined' });
  const declineOffPlatform = () => abortTrade();

  const isSender = computed(() => trade.value?.senderId === user.id);
  const isAccepted = computed(() => trade.value?.status === Trade.enums.status.accepted);
  const bothVaultless = computed(() => isAccepted.value && trade.value.senderVaultless && trade.value.receiverVaultless);
  const senderProposedOffPlatform = computed(() => isAccepted.value && trade.value.senderVaultless && !trade.value.receiverVaultless);
  const receiverProposedOffPlatform = computed(() => isAccepted.value && trade.value.receiverVaultless && !trade.value.senderVaultless);
  const offPlatformProposed = computed(() => senderProposedOffPlatform.value || receiverProposedOffPlatform.value);
  const isProposer = computed(() => {
    if (!trade.value || !user.id) {
      return false;
    }

    return (isSender.value && senderProposedOffPlatform.value)
      || (!isSender.value && receiverProposedOffPlatform.value);
  });

  const isDisputed = computed(() => trade.value && (trade.value.senderDisputed || trade.value.receiverDisputed));
  const reportTrade = async (value) => {
    submitting.value = true;
    const key = trade.value.receiverId === user.id ? 'receiverDisputed' : 'senderDisputed';
    try {
      const instance = new Trade(props.id);
      instance[key] = value;
      await instance.save();

      snackbarStore.set('success', 'Dispute status updated');
    } catch (error) {
      snackbarStore.set('error', error.message);
    }
    submitting.value = false;
  };

  const deleteTrade = async () => {
    submitting.value = true;
    try {
      const instance = new Trade(props.id);
      await instance.delete();
      snackbarStore.set('success', 'Trade deleted');
      await navigateTo('/trades');
    } catch (error) {
      snackbarStore.set('error', error.message);
    }
    submitting.value = false;
  };

  const showReviewDialog = ref(false);
  const reviewChecked = ref(false);

  watch(() => trade.value?.status, async (status) => {
    const currentTrade = trade.value;
    const isCompleted = status === Trade.enums.status.completed;
    const isReceivedFinal = [
      Trade.enums.status.declined,
      Trade.enums.status.aborted
    ].includes(status) && user?.id === currentTrade?.receiverId;
    const isParticipant = isLoggedIn && currentTrade && (
      user?.id === currentTrade.senderId || user?.id === currentTrade.receiverId
    );

    if (!isParticipant || !(isCompleted || isReceivedFinal)) {
      showReviewDialog.value = false;
      reviewChecked.value = false;
      return;
    }

    if (reviewChecked.value) {
      return;
    }

    // Determine partner userId
    const partnerId = user.id === currentTrade.senderId ? currentTrade.receiverId : currentTrade.senderId;
    if (!partnerId) {
      return;
    }

    // Check if review exists
    const reviews = await Review.query(supabase, [
      { filter: 'eq', params: [Review.fields.subjectId, partnerId] },
      { filter: 'eq', params: [Review.fields.userId, user.id] }
    ]);

    if (!reviews.length) {
      showReviewDialog.value = true;
    }

    reviewChecked.value = true;
  }, { immediate: true });

  const footerVisible = computed(() => {
    return isLoggedIn && trade.value && [
      trade.value.receiverId,
      trade.value.senderId
    ].includes(user.id) && ![
      Trade.enums.status.declined,
      Trade.enums.status.aborted
    ].includes(trade.value.status);
  });

  // Helper function to calculate total market value for a given side
  const calculateTotal = (side) => {
    const sideApps = (apps.value?.[side] || []).filter(app =>
      selectedApps.value[side].some(selected => selected.id === app.id)
    );

    return sideApps.reduce((sum, app) => {
      const quantity = app.total || 1;
      const price = app.marketPrice || 0;
      return sum + price * quantity;
    }, 0);
  };

  const senderTotalValue = computed(() => calculateTotal('sender'));
  const receiverTotalValue = computed(() => calculateTotal('receiver'));

  const title = computed(() => `${Trade.labels[trade.value?.status] || 'Loading'} trade`);
  const description = computed(() => `Trade offering ${trade.value?.senderTotal || 0} ${trade.value?.senderTotal === 1 ? 'app' : 'apps'} in exchange for ${trade.value?.receiverTotal || 0} ${trade.value?.receiverTotal === 1 ? 'app' : 'apps'}`);
  const breadcrumbs = computed(() => [
    { title: 'Home', to: '/' },
    { title: 'Trades', to: '/trades' },
    { title: title.value, disabled: true }
  ]);

  useSeoMeta({
    title,
    ogTitle: title,
    description,
    ogDescription: description
  });
</script>

<template>
  <s-page-content
    :breadcrumbs="breadcrumbs"
    :loading="isLoading"
  >
    <dialog-user-review
      v-if="trade && user && (user.id === trade.senderId || user.id === trade.receiverId)"
      v-model="showReviewDialog"
      :user-id="user.id === trade.senderId ? trade.receiverId : trade.senderId"
    />

    <v-form
      class="d-flex flex-column flex-grow-1"
      @submit.prevent
    >
      <v-row class="flex-grow-1">
        <v-col
          cols="12"
          lg="8"
          order="2"
          order-lg="1"
        >
          <v-card
            class="fill-height d-flex flex-column"
            data-tour="trade-sent"
            :loading="submitting"
          >
            <v-card-title class="d-flex align-center text-button">
              <span>

                <v-icon
                  class="mr-1"
                  icon="mdi-swap-horizontal"
                />
                Trade offer:
              </span>

              <v-icon
                class="ml-2 mr-1"
                :color="Trade.colors[trade.status]"
                :icon="Trade.icons[trade.status]"
              />
              <span :class="`text-${Trade.colors[trade.status]}`">
                {{ Trade.labels[trade.status] }}
              </span>

              <span
                v-if="trade.originalId"
                class="ml-2 text-disabled"
              >
                (Counter to
                <nuxt-link :to="`/trade/${trade.originalId}`">
                  <v-icon icon="mdi-arrow-right" />
                </nuxt-link>)
              </span>

              <v-spacer class="my-1" />

              <v-avatar-group
                v-if="avatarGroupItems?.length"
                class="ml-2"
                :items="avatarGroupItems"
                :limit="6"
                size="34"
              >
                <template #item="{ props: avatarProps, index }">
                  <nuxt-link :to="`/user/${tradeViews[index].user.customUrl || tradeViews[index].user.steamId}`">
                    <v-avatar
                      v-ripple
                      v-tooltip:top="`Viewed by ${tradeViews[index].user.displayName || tradeViews[index].user.steamId} ${relativeDate(tradeViews[index].updatedAt || tradeViews[index].createdAt)}`"
                      class="trade-view-avatar"
                      color="secondary"
                      v-bind="avatarProps"
                    />
                  </nuxt-link>
                </template>

                <template #overflow="{ overflow }">
                  <div>
                    <v-tooltip
                      location="bottom"
                      open-on-click
                    >
                      <template #activator="attrs">
                        <v-avatar
                          class="trade-view-avatar text-disabled text-caption"
                          color="secondary"
                          v-bind="attrs.props"
                        >
                          +{{ overflow }}
                        </v-avatar>
                      </template>
                      <p class="text-center font-weight-bold">
                        Viewers
                      </p>
                      <p
                        v-for="view in tradeViews.slice(6)"
                        :key="view.userId"
                        class="text-no-wrap d-flex align-center"
                      >
                        {{ view.user.displayName || view.user.steamId }}
                        <v-spacer class="mx-1" />
                        <rich-date :date="view.updatedAt || view.createdAt" />
                      </p>
                    </v-tooltip>
                  </div>
                </template>
              </v-avatar-group>

              <v-chip
                v-if="isDisputed"
                class="ml-4"
                color="error"
                size="large"
                variant="outlined"
              >
                <v-icon
                  class="mr-0 mr-sm-2"
                  icon="mdi-chat-alert"
                  size="20"
                />
                <span class="d-none d-sm-block font-weight-bold">Disputed</span>
              </v-chip>
            </v-card-title>
            <v-divider />
            <v-card-text class="d-flex flex-column flex-grow-1">
              <div class="text-center mb-2 text-disabled">
                <rich-profile-link :user-id="trade.senderId" /> offered
                <strong class="text-primary">{{ trade.senderTotal }}</strong> {{ trade.senderTotal === 1 ? 'app' : 'apps' }}
                <template v-if="senderTotalValue > 0">
                  (<strong
                    v-tooltip:top="`The total market value of the ${trade.senderTotal} selected ${trade.senderTotal === 1 ? 'app' : 'apps'} is ~$${senderTotalValue.toFixed(2)}`"
                    class="text-primary"
                  >${{ senderTotalValue.toFixed(2) }}</strong>)
                </template>:
              </div>

              <v-alert
                v-if="regionWarnings.sender.length"
                class="mb-2"
                density="compact"
                :text="getRegionWarningText(regionWarnings.sender)"
                :type="getRegionWarningType(regionWarnings.sender)"
                variant="tonal"
              />

              <table-apps
                v-model="selectedApps.sender"
                v-model:mandatory="mandatoryApps.sender"
                class="border rounded-lg"
                :items="apps.sender"
                :max-selection="trade.senderTotal"
                no-mandatory
                :show-select="isAccepting"
                @refresh="onTagsChanged"
              />

              <v-spacer />

              <div class="text-center">
                <v-icon
                  class="my-4 mdi-rotate-90"
                  color="primary"
                  icon="mdi-swap-horizontal"
                  size="48"
                />
              </div>

              <v-spacer />

              <div class="text-center mb-2 text-disabled">
                requesting <strong class="text-primary">{{ trade.receiverTotal }}</strong> {{ trade.receiverTotal === 1 ? 'app' : 'apps' }}
                <template v-if="receiverTotalValue > 0">
                  (<strong
                    v-tooltip:top="`The total market value of the ${trade.receiverTotal} selected ${trade.receiverTotal === 1 ? 'app' : 'apps'} is ~$${receiverTotalValue.toFixed(2)}`"
                    class="text-primary"
                  >${{ receiverTotalValue.toFixed(2) }}</strong>)
                </template>
                from <rich-profile-link :user-id="trade.receiverId" />:
              </div>

              <v-alert
                v-if="regionWarnings.receiver.length"
                class="mb-2"
                density="compact"
                :text="getRegionWarningText(regionWarnings.receiver)"
                :type="getRegionWarningType(regionWarnings.receiver)"
                variant="tonal"
              />

              <table-apps
                v-model="selectedApps.receiver"
                v-model:mandatory="mandatoryApps.receiver"
                class="border rounded-lg"
                :items="apps.receiver"
                :max-selection="trade.receiverTotal"
                no-mandatory
                :show-select="isAccepting"
                @refresh="onTagsChanged"
              />
            </v-card-text>
          </v-card>
        </v-col>
        <v-col
          class="d-flex flex-column ga-6"
          cols="12"
          lg="4"
          order="1"
          order-lg="2"
        >
          <chat-container
            class="flex-grow-1"
            :trade-id="props.id"
          />

          <trade-activity
            class="flex-grow-1"
            :trade-id="props.id"
            @update="refresh"
          />
        </v-col>
      </v-row>

      <v-footer
        v-if="footerVisible"
        class="mt-6 flex-grow-0"
        rounded
      >
        <dialog-confirm
          v-if="isAccepting"
          color="error"
          confirm-text="Yes"
          title="Have you tried to counter?"
          @confirm="declineTrade"
        >
          <template #activator="attrs">
            <v-btn
              v-bind="attrs.props"
              class="mr-4"
              color="error"
              variant="tonal"
            >
              Decline
            </v-btn>
          </template>
        </dialog-confirm>

        <v-btn
          v-if="isSender && trade.status === Trade.enums.status.pending"
          color="error"
          variant="tonal"
          @click="deleteTrade"
        >
          Delete
        </v-btn>

        <dialog-confirm
          v-if="isAccepted"
          color="error"
          @confirm="abortTrade"
        >
          <template #activator="attrs">
            <v-btn
              v-bind="attrs.props"
              color="error"
              variant="tonal"
            >
              Abort
            </v-btn>
          </template>
        </dialog-confirm>

        <v-spacer />

        <v-btn
          class="text-disabled"
          :to="`/trade/new?copy=${id}`"
          variant="text"
        >
          Copy
        </v-btn>
        <template v-if="isAccepting">
          <v-btn
            class="mx-4"
            color="warning"
            :to="`/trade/new?counter=${id}`"
            variant="tonal"
          >
            Counter
          </v-btn>
          <span class="text-caption">or</span>
          <dialog-confirm
            v-if="trade.senderVaultless"
            color="warning"
            confirm-text="Agree"
            title="Exchange off-platform"
            @confirm="acceptTrade({ vaultless: true })"
          >
            <template #activator="attrs">
              <v-btn
                v-bind="attrs.props"
                class="ml-4"
                color="success"
                :disabled="!isValid"
                variant="tonal"
              >
                Accept
              </v-btn>
            </template>

            <template #body>
              <v-alert
                icon="mdi-alert"
                type="warning"
                variant="outlined"
              >
                <p>Your trade partner has requested to exchange off-platform. Are you sure you want to proceed?</p>
                <br>
                <p>Beware that trading off-platform carries a higher risk, as tracking the exchange will not be possible. This can make resolving potential disputes significantly more difficult.</p>
                <br>
                <p>To successfully mark this trade as completed, <b>both parties must acknowledge and agree to do the exchange outside the platform.</b> Decline this trade if you do not agree.</p>
              </v-alert>
            </template>
          </dialog-confirm>

          <dialog-vault-selector
            v-else
            v-model="tradeApps.receiver"
            :only-apps="selectedApps.receiver"
            :user-id="trade.senderId"
            @submit="acceptTrade()"
            @vaultless="acceptTrade({ vaultless: true })"
          >
            <template #activator="attrs">
              <v-btn
                v-bind="attrs.props"
                class="ml-4"
                color="success"
                :disabled="!isValid"
                variant="tonal"
              >
                Accept
              </v-btn>
            </template>
          </dialog-vault-selector>
        </template>

        <v-btn
          v-if="isSender && trade.status === Trade.enums.status.pending"
          class="ml-4"
          color="primary"
          :to="`/trade/${id}/edit`"
          variant="tonal"
        >
          Edit
        </v-btn>

        <template v-if="isAccepted">
          <template v-if="bothVaultless">
            <v-chip
              class="ml-4"
              color="success"
              variant="tonal"
            >
              Off-platform agreed
            </v-chip>
            <v-btn
              class="ml-4"
              color="success"
              variant="tonal"
              @click="agreeOffPlatform"
            >
              Complete
            </v-btn>
          </template>
          <template v-else-if="offPlatformProposed">
            <v-chip
              v-if="isProposer"
              class="ml-4"
              color="warning"
              variant="tonal"
            >
              Waiting for partner
            </v-chip>
            <v-btn
              v-if="isProposer"
              class="ml-4"
              color="error"
              variant="tonal"
              @click="cancelOffPlatform"
            >
              Cancel
            </v-btn>
            <template v-else>
              <dialog-confirm
                color="warning"
                confirm-text="Agree"
                title="Exchange off-platform"
                @confirm="agreeOffPlatform"
              >
                <template #activator="attrs">
                  <v-btn
                    v-bind="attrs.props"
                    class="ml-4"
                    color="success"
                    variant="tonal"
                  >
                    Accept (Off-Platform)
                  </v-btn>
                </template>

                <template #body>
                  <v-alert
                    icon="mdi-alert"
                    type="warning"
                    variant="outlined"
                  >
                    <p>Your trade partner has requested to exchange off-platform. Are you sure you want to proceed?</p>
                    <br>
                    <p>Beware that trading off-platform carries a higher risk, as tracking the exchange will not be possible. This can make resolving potential disputes significantly more difficult.</p>
                    <br>
                    <p>To successfully mark this trade as completed, <b>both parties must acknowledge and agree to do the exchange outside the platform.</b> Decline this trade if you do not agree.</p>
                  </v-alert>
                </template>
              </dialog-confirm>
              <v-btn
                class="ml-4"
                color="error"
                variant="tonal"
                @click="declineOffPlatform"
              >
                Decline
              </v-btn>
            </template>
          </template>

          <template v-else>
            <v-btn
              class="ml-4 text-disabled"
              variant="text"
              @click="proposeOffPlatform"
            >
              Off-platform
            </v-btn>
            <dialog-vault-selector
              v-if="isSender"
              v-model="tradeApps.sender"
              :only-apps="selectedApps.sender"
              :user-id="trade.receiverId"
              @submit="completeTrade()"
              @vaultless="completeTrade({ vaultless: true })"
            >
              <template #activator="attrs">
                <v-btn
                  v-bind="attrs.props"
                  class="ml-4"
                  color="success"
                  variant="tonal"
                >
                  Complete
                </v-btn>
              </template>
            </dialog-vault-selector>
          </template>
        </template>
        <dialog-confirm
          v-if="trade.status === Trade.enums.status.completed && !isDisputed"
          color="error"
          confirm-text="Submit a dispute"
          title="Report trade"
          @confirm="() => reportTrade(true)"
        >
          <template #activator="attrs">
            <v-btn
              v-bind="attrs.props"
              color="error"
              variant="tonal"
            >
              <v-icon
                icon="mdi-alert"
                start
              />
              Report
            </v-btn>
          </template>

          <template #body>
            <v-alert
              icon="mdi-alert"
              type="error"
              variant="outlined"
            >
              <p>If you did not receive the expected item(s), you may dispute this offer until it's marked as resolved.</p>
              <br>
              <p>We encourage resolving the dispute by contacting the other party directly. Consider arranging a new trade where they include a replacement for the invalid or lost item.</p>
              <br>
              <p>Remember, you can mark the dispute as resolved at any time, and report again if needed. <b>If the dispute remains unresolved, it will negatively impact the trader's reputation.</b></p>
            </v-alert>
          </template>
        </dialog-confirm>
        <v-btn
          v-if="(trade.senderDisputed && trade.senderId === user.id) || (trade.receiverDisputed && trade.receiverId === user.id)"
          color="success"
          variant="tonal"
          @click="() => reportTrade(false)"
        >
          <v-icon
            icon="mdi-emoticon-happy-outline"
            start
          />
          Dispute resolved
        </v-btn>
      </v-footer>
    </v-form>
  </s-page-content>
</template>

<style lang="scss" scoped>
  .trade-view-avatar {
    border-width: 4px !important;
    border-style: solid !important;
    border-color: rgb(var(--v-theme-surface)) !important;
    margin-right: -8px;
    transition: transform 0.2s ease-in-out;

    &:hover {
      z-index: 1;
      transform: scale(1.25);
      transition: transform 0.2s ease-in-out;
    }
  }
</style>
