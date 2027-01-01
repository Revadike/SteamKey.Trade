<script setup>
  import debounce from 'lodash/debounce';

  const props = defineProps({
    id: {
      type: String,
      default: null
    },
    counterId: {
      type: String,
      default: null
    },
    copyId: {
      type: String,
      default: null
    },
    sender: {
      type: String,
      default: null
    },
    receiver: {
      type: String,
      default: null
    },
    senderSelected: {
      type: Array,
      default: () => []
    },
    receiverSelected: {
      type: Array,
      default: () => []
    }
  });

  const { user } = useAuthStore();
  const { App, Trade, Collection, Tag } = useORM();
  const { getRegionWarning } = useRegions();
  const snackbarStore = useSnackbarStore();
  const tagsStore = useTagsStore();
  const { notify } = useTutorial();
  const router = useRouter();
  const supabase = useSupabaseClient();

  const sides = ['sender', 'receiver'];
  const currentSide = ref(sides[0]);
  const isNew = !props.id;
  const isCounter = !!props.counterId;
  const isCopy = !!props.copyId;

  let tradeKey = 'trade-edit';
  let appsKey = 'trade-edit-apps';
  if (props.id) {
    tradeKey = `trade-edit-${props.id}`;
    appsKey = `trade-edit-apps-${props.id}`;
  } else if (props.copyId) {
    tradeKey = `trade-edit-copy-${props.copyId}`;
    appsKey = `trade-edit-apps-copy-${props.copyId}`;
  } else if (props.counterId) {
    tradeKey = `trade-edit-counter-${props.counterId}`;
    appsKey = `trade-edit-apps-counter-${props.counterId}`;
  } else if (isNew) {
    tradeKey = 'trade-edit-new';
    appsKey = 'trade-edit-apps-new';
  }

  const { data: trade, status: tradeStatus, error: tradeError } = useLazyAsyncData(tradeKey, async () => {
    const id = props.id || props.counterId || props.copyId;
    const instance = new Trade(id);
    if (!isNew || isCopy || isCounter) {
      try {
        await instance.load();
      } catch (err) {
        if (err.code === 'PGRST116') {
          let message = 'The trade you are looking for does not exist';
          if (isCounter) {
            message = 'The trade you are trying to counter does not exist';
          } else if (isCopy) {
            message = 'The trade you are trying to copy does not exist';
          }

          throw createError({
            statusCode: 404,
            statusMessage: 'Trade not found',
            message,
            fatal: true
          });
        }

        throw err;
      }
    }

    const data = instance.toObject();

    if (isCounter && data.receiverId !== user.id) {
      throw createError({
        statusCode: 403,
        statusMessage: 'Forbidden',
        message: 'You are not allowed to counter this trade',
        fatal: true
      });
    }

    if (isCounter) {
      data.id = null;
      data.originalId = id;
      data.status = Trade.enums.status.pending;

      const {
        senderId,
        senderDisputed,
        senderVaultless,
        senderTotal,
        receiverId,
        receiverDisputed,
        receiverVaultless,
        receiverTotal
      } = data;

      data.senderId = receiverId;
      data.senderDisputed = receiverDisputed;
      data.senderVaultless = receiverVaultless;
      data.senderTotal = receiverTotal;
      data.receiverId = senderId;
      data.receiverDisputed = senderDisputed;
      data.receiverVaultless = senderVaultless;
      data.receiverTotal = senderTotal;
    } else if (isCopy) {
      data.id = null;
      data.status = Trade.enums.status.pending;
    }

    data.senderId = props.sender || user.id;
    data.receiverId = props.receiver || data.receiverId;
    return data;
  });

  const { data: tradeApps, status: appsStatus, error: appsError } = useLazyAsyncData(appsKey, async () => {
    if (isNew && !isCounter && !isCopy) {
      return { sender: [], receiver: [] };
    }

    const id = props.id || props.counterId || props.copyId;
    const instance = new Trade(id);
    const apps = await instance.getApps(true);

    return {
      sender: apps.filter(app => app.trade[isCounter ? 'receiverId' : 'senderId'] === app.userId),
      receiver: apps.filter(app => app.trade[isCounter ? 'senderId' : 'receiverId'] === app.userId)
    };
  });

  watch(() => tradeError.value || appsError.value, (error) => {
    if (error) {
      console.error(error);
      throw error;
    }
  });

  const users = ref({ sender: props.sender || user.id, receiver: props.receiver });
  const selectedCollections = ref({ sender: null, receiver: null });
  const selectedApps = ref({ sender: [], receiver: [] });
  const selectedAppIds = computed(() => ({
    sender: [...new Set((selectedApps.value.sender || []).map(app => Number(app.id)))].sort((a, b) => a - b),
    receiver: [...new Set((selectedApps.value.receiver || []).map(app => Number(app.id)))].sort((a, b) => a - b)
  }));
  const mandatoryApps = ref({ sender: [], receiver: [] });
  const combinedSiblings = ref({
    sender: {},
    receiver: {}
  });
  const previousSelectedIds = {
    sender: new Set(),
    receiver: new Set()
  };
  const updatePreviousSelectedIds = (side, apps = []) => {
    previousSelectedIds[side] = new Set((apps || []).map(app => Number(app.id)));
  };

  const { data: senderProfile } = useSupabaseData('user', { id: () => users.value.sender });
  const { data: receiverProfile } = useSupabaseData('user', { id: () => users.value.receiver });
  const senderRegion = computed(() => senderProfile.value?.region || null);
  const receiverRegion = computed(() => receiverProfile.value?.region || null);

  const getRegionLockTokens = app => [...(app[Collection.stockTags.table] ?? []), ...(app.collection?.[0]?.tags ?? [])]
    .filter(tag => (tag?.slug || tagsStore.resolveTag(tag)?.slug) === 'region_lock')
    .flatMap(tag => Tag.resolveValue(tag, 'region_lock') || [])
    .filter(Boolean);

  const regionTokensBySide = ref({
    sender: {},
    receiver: {}
  });
  let regionTokensRequestId = 0;

  const loadRegionTokens = async () => {
    const requestId = ++regionTokensRequestId;
    await tagsStore.refreshTags();
    const regionLockTagId = tagsStore.getIdBySlug('region_lock');
    if (regionLockTagId == null) {
      return;
    }

    const entries = await Promise.all(sides.map(async (side) => {
      const userId = users.value[side];
      const appIds = selectedAppIds.value[side];
      if (!userId || !appIds.length) {
        return [side, {}];
      }

      const byApp = {};
      try {
        const rows = await Collection.getStockTags(supabase, { userId, appIds, tagId: regionLockTagId });
        for (const row of rows) {
          const tokens = Tag.resolveValue(row, 'region_lock') || [];
          if (tokens.length) {
            byApp[row.appId] = [...(byApp[row.appId] ?? []), ...tokens];
          }
        }
      } catch (error) {
        console.error(error);
      }

      return [side, byApp];
    }));

    if (requestId === regionTokensRequestId) {
      regionTokensBySide.value = Object.fromEntries(entries);
    }
  };

  watch(
    () => sides.map(side => `${side}:${users.value[side] || ''}:${selectedAppIds.value[side].join(',')}`).join('|'),
    loadRegionTokens,
    { immediate: true }
  );

  const regionWarnings = computed(() => {
    const warnings = { sender: {}, receiver: {} };
    for (const side of sides) {
      const targetRegion = side === 'sender' ? receiverRegion.value : senderRegion.value;
      if (!targetRegion) {
        continue;
      }

      for (const app of selectedApps.value[side] || []) {
        const tokens = regionTokensBySide.value[side]?.[app.id] ?? getRegionLockTokens(app);
        const warning = getRegionWarning(tokens, targetRegion);
        if (warning) {
          warnings[side][app.id] = warning;
        }
      }
    }

    return warnings;
  });

  const { data: senderMasterCollections } = useSupabaseData('master-collections', { userId: () => users.value.sender });
  const { data: receiverMasterCollections } = useSupabaseData('master-collections', { userId: () => users.value.receiver });

  const getPartnerSide = side => side === 'sender' ? 'receiver' : 'sender';

  const partnerMasterCollections = computed(() => ({
    sender: senderMasterCollections.value || [],
    receiver: receiverMasterCollections.value || []
  }));

  const partnerBlacklistCollections = computed(() => {
    const collections = {};
    for (const side of sides) {
      const partnerCollections = partnerMasterCollections.value[getPartnerSide(side)] || [];
      const blacklistCollection = partnerCollections.find(collection => collection.type === Collection.enums.type.blacklist);
      collections[side] = blacklistCollection ? [blacklistCollection.id] : [];
    }
    return collections;
  });

  const getQuickFilters = (side) => {
    // Quick filters are built from prefetched partner master collections.
    const collections = partnerMasterCollections.value[getPartnerSide(side)] || [];
    const wishlistCollection = collections.find(collection => collection.type === Collection.enums.type.wishlist);
    const libraryCollection = collections.find(collection => collection.type === Collection.enums.type.library);
    const quickFilters = [];

    if (wishlistCollection?.id) {
      quickFilters.push({
        title: 'Wished',
        value: {
          fields: [],
          collections: {
            any: false,
            only: [wishlistCollection.id],
            exclude: []
          }
        }
      });
    }

    if (libraryCollection?.id) {
      quickFilters.push({
        title: 'Unowned',
        value: {
          fields: [],
          collections: {
            any: false,
            only: [],
            exclude: [libraryCollection.id]
          }
        }
      });
    }

    return quickFilters;
  };

  const quickFilters = computed(() => ({
    sender: getQuickFilters('sender'),
    receiver: getQuickFilters('receiver')
  }));

  const partnerBlacklist = shallowRef({ sender: new Set(), receiver: new Set() });
  let blacklistRequestId = 0;

  const fetchPartnerBlacklist = async () => {
    const requestId = ++blacklistRequestId;
    try {
      const [sender, receiver] = await Promise.all(sides.map(async (side) => {
        const partnerId = users.value[getPartnerSide(side)];
        const appIds = [...new Set(selectedApps.value[side].map(({ id }) => Number(id)))];
        if (!partnerId || !appIds.length) {
          return [];
        }

        const apps = await Collection.getMasterCollectionsApps(
          supabase,
          partnerId,
          null,
          [Collection.enums.type.blacklist],
          appIds
        );
        return (apps?.blacklist || []).map(Number);
      }));
      if (requestId === blacklistRequestId) {
        partnerBlacklist.value = { sender: new Set(sender), receiver: new Set(receiver) };
      }
    } catch (error) {
      console.error(error);
    }
  };

  const schedulePartnerBlacklist = debounce(fetchPartnerBlacklist, 250);

  const flushPartnerBlacklist = async () => {
    schedulePartnerBlacklist.cancel();
    await fetchPartnerBlacklist();
  };

  watch(
    [
      () => users.value.sender,
      () => users.value.receiver,
      () => selectedApps.value.sender,
      () => selectedApps.value.receiver
    ],
    () => {
      blacklistRequestId++;
      schedulePartnerBlacklist();
    },
    { immediate: true }
  );

  watch([() => users.value.sender, () => users.value.receiver], () => {
    partnerBlacklist.value = { sender: new Set(), receiver: new Set() };
  });

  onBeforeUnmount(schedulePartnerBlacklist.cancel);

  const hasBlacklistedSelection = computed(() => sides.some((side) => {
    const blacklist = partnerBlacklist.value[side];
    return selectedApps.value[side].some(app => blacklist.has(Number(app.id)));
  }));

  // If apps are connected to a vault entry, headless mode is enabled
  const headless = ref(false);

  // Local reactive form objects to separate editable state from async data
  const tradeForm = reactive({
    id: null,
    originalId: null,
    senderTotal: 0,
    receiverTotal: 0,
    senderId: props.sender || user.id,
    receiverId: props.receiver || null,
    senderDisputed: false,
    receiverDisputed: false,
    senderVaultless: false,
    receiverVaultless: false,
    status: Trade.enums.status.pending
  });

  const tradeAppsForm = reactive({
    sender: [],
    receiver: []
  });

  // Stored totals of existing trades are kept; new trades default to the max
  const totalsTouched = { sender: !isNew || isCounter || isCopy, receiver: !isNew || isCounter || isCopy };

  /** Total range of a side: at least 1 (never 0), never below the mandatory apps. */
  const getTotalRange = (side) => {
    const max = selectedApps.value[side].length;
    return { min: Math.min(Math.max(1, mandatoryApps.value[side].length), max), max };
  };

  const totalRanges = computed(() => ({
    sender: getTotalRange('sender'),
    receiver: getTotalRange('receiver')
  }));

  /** Untouched totals follow the app count, touched totals are only clamped. */
  const syncTotal = (side) => {
    const { min, max } = getTotalRange(side);
    const key = `${side}Total`;

    if (!max) {
      tradeForm[key] = 0;
      return;
    }

    tradeForm[key] = totalsTouched[side] ? Math.min(Math.max(tradeForm[key] || min, min), max) : max;
  };

  const updateTotal = (side, value) => {
    totalsTouched[side] = true;
    const { min, max } = getTotalRange(side);
    tradeForm[`${side}Total`] = Math.min(Math.max(Math.round(Number(value)) || min, min), max);
  };

  const getTradeApp = (side, appId) => tradeAppsForm[side].find(({ appId: tradeAppId }) => tradeAppId === appId);

  const setAppTotal = (side, appId, value) => {
    const tradeApp = getTradeApp(side, appId);
    if (tradeApp) {
      tradeApp.total = Math.max(1, Math.round(Number(value)) || 1);
    }
  };

  const getMandatoryIdSet = side => new Set(mandatoryApps.value[side].map(({ id }) => Number(id)));
  const getSelectedAppMap = side => new Map((selectedApps.value[side] || []).map(app => [Number(app.id), app]));

  const getCombinedGroupMemberIds = (side, appId) => [...new Set([
    Number(appId),
    ...(combinedSiblings.value[side]?.[appId] || []).map(member => Number(member.id))
  ])];

  const fetchCombinedRows = async (userId, appIds) => {
    const rows = await Collection.getCombinedTradelistApps(supabase, userId, appIds);
    return (rows || []).filter(row => !row.hasStandalone && row.siblingAppIds?.length);
  };

  const buildCombinedGroups = (side, rows) => {
    const appById = getSelectedAppMap(side);
    return rows
      .map(row => ({
        row,
        members: [...new Set([row.appId, ...row.siblingAppIds])]
          .filter(id => appById.has(id))
          .map(id => ({ id, title: appById.get(id)?.title || `App ${id}` }))
      }))
      .filter(({ members }) => members.length > 1);
  };

  const syncTradeAppsMandatory = (side) => {
    const mandatoryIds = new Set((mandatoryApps.value[side] || []).map(app => Number(app.id)));
    for (const tradeApp of tradeAppsForm[side] || []) {
      tradeApp.mandatory = mandatoryIds.has(Number(tradeApp.appId));
    }
  };

  let syncingMandatory = false;
  const previousMandatoryIds = { sender: new Set(), receiver: new Set() };

  const syncMandatoryState = (side, { propagateExisting = false } = {}) => {
    if (syncingMandatory) {
      return;
    }

    syncingMandatory = true;
    try {
      const selectedById = getSelectedAppMap(side);
      const seen = new Set();
      const valid = (mandatoryApps.value[side] || []).filter((app) => {
        const id = Number(app.id);
        if (!selectedById.has(id) || seen.has(id)) {
          return false;
        }

        seen.add(id);
        return true;
      });

      const validIds = new Set(valid.map(app => Number(app.id)));
      const previousIds = previousMandatoryIds[side];
      const removalIds = new Set();
      const additionIds = new Set();

      for (const id of previousIds) {
        if (!validIds.has(id)) {
          getCombinedGroupMemberIds(side, id).forEach(member => removalIds.add(member));
        }
      }

      const seedAdditions = propagateExisting
        ? [...validIds]
        : [...validIds].filter(id => !previousIds.has(id));
      for (const id of seedAdditions) {
        const members = getCombinedGroupMemberIds(side, id);
        if (!members.some(member => removalIds.has(member))) {
          members.forEach(member => additionIds.add(member));
        }
      }

      let next = removalIds.size ? valid.filter(app => !removalIds.has(Number(app.id))) : valid;
      const nextIds = new Set(next.map(app => Number(app.id)));
      const additions = [...additionIds]
        .filter(id => !nextIds.has(id))
        .map(id => selectedById.get(id))
        .filter(Boolean);

      if (additions.length) {
        next = [...next, ...additions];
      }

      if (next.length !== (mandatoryApps.value[side]?.length || 0) || next.some((app, i) => Number(app.id) !== Number(mandatoryApps.value[side][i]?.id))) {
        mandatoryApps.value[side] = next;
      }

      previousMandatoryIds[side] = new Set(next.map(app => Number(app.id)));
      syncTradeAppsMandatory(side);
      syncTotal(side);
    } finally {
      syncingMandatory = false;
    }
  };

  watch(
    () => sides
      .map(side => (mandatoryApps.value[side] || [])
        .map(app => Number(app.id))
        .sort((a, b) => a - b)
        .join(','))
      .join('|'),
    () => {
      for (const side of sides) {
        syncMandatoryState(side);
      }
    },
    { flush: 'sync' }
  );

  const setCombinedSiblings = (side, groups = []) => {
    const selectedById = getSelectedAppMap(side);
    const merged = { ...(combinedSiblings.value[side] || {}) };
    for (const { members } of groups) {
      for (const member of members) {
        merged[member.id] = members.filter(other => other.id !== member.id);
      }
    }

    const next = {};
    for (const [key, members] of Object.entries(merged)) {
      const id = Number(key);
      if (!selectedById.has(id)) {
        continue;
      }

      const siblingIds = (members || [])
        .map(member => Number(member.id))
        .filter(memberId => selectedById.has(memberId) && memberId !== id);
      if (!siblingIds.length) {
        continue;
      }

      const memberIds = [...new Set([id, ...siblingIds])];
      for (const memberId of memberIds) {
        next[memberId] = memberIds
          .filter(otherId => otherId !== memberId)
          .map(otherId => ({
            id: otherId,
            title: selectedById.get(otherId)?.title || `App ${otherId}`
          }));
      }
    }

    combinedSiblings.value[side] = next;
    syncMandatoryState(side, { propagateExisting: true });
  };

  const resolveCombinedSiblings = async (side, newIds) => {
    const userId = users.value[side];
    if (!userId || !selectedCollections.value?.[side]?.length || !newIds.length) {
      return;
    }

    const requestedIds = new Set(newIds.map(Number));
    const stillSelected = () => Boolean(selectedCollections.value?.[side]?.length)
      && (selectedApps.value[side] || []).some(app => requestedIds.has(Number(app.id)));

    let combinedRows;
    try {
      combinedRows = await fetchCombinedRows(userId, newIds);
    } catch (error) {
      console.error(error);
      return;
    }

    if (!stillSelected() || !combinedRows.length) {
      return;
    }

    const selectedSet = new Set((selectedApps.value[side] || []).map(app => Number(app.id)));
    const missingIds = [...new Set(combinedRows.flatMap(row => row.siblingAppIds))]
      .filter(id => !selectedSet.has(id));

    const addedIds = new Set();
    if (missingIds.length) {
      try {
        const instances = await App.get(supabase, missingIds);
        if (!stillSelected()) {
          return;
        }

        const currentSet = new Set((selectedApps.value[side] || []).map(app => Number(app.id)));
        const additions = instances
          .map(instance => App.toDB(instance.toObject()))
          .filter(app => !currentSet.has(Number(app.id)));
        if (additions.length) {
          selectedApps.value[side] = selectedApps.value[side].concat(additions);
          for (const app of additions) {
            addedIds.add(Number(app.id));
            previousSelectedIds[side].add(Number(app.id));
          }
        }
      } catch (error) {
        console.error(error);
      }
    }

    const groups = buildCombinedGroups(side, combinedRows);
    const addedTitles = new Map();
    for (const { row, members } of groups) {
      const groupKey = row.groupKey || `group:${members.map(({ id }) => id).join(',')}`;
      for (const { id, title } of members) {
        if (!addedIds.has(id)) {
          continue;
        }

        const titles = addedTitles.get(groupKey) || new Set();
        titles.add(title);
        addedTitles.set(groupKey, titles);
      }
    }

    for (const titles of addedTitles.values()) {
      snackbarStore.set('info', `Also selected ${[...titles].join(', ')} (combined key)`);
    }

    setCombinedSiblings(side, groups);
  };

  const loadedCombinedKeys = { sender: null, receiver: null };
  const resolveLoadedCombinedSiblings = async () => {
    for (const side of sides) {
      const userId = users.value[side];
      const appIds = selectedAppIds.value[side];
      if (!userId || !appIds.length) {
        continue;
      }

      const key = `${userId}:${appIds.join(',')}`;
      if (loadedCombinedKeys[side] === key) {
        continue;
      }

      loadedCombinedKeys[side] = key;
      try {
        const combinedRows = await fetchCombinedRows(userId, appIds);
        if (combinedRows.length) {
          setCombinedSiblings(side, buildCombinedGroups(side, combinedRows));
        }
      } catch (error) {
        console.error(error);
        loadedCombinedKeys[side] = null;
      }
    }
  };

  let combinedProcessing = false;
  let combinedPending = false;

  const processCombinedSelection = async () => {
    for (const side of sides) {
      const previousIds = previousSelectedIds[side];
      let currentIds = (selectedApps.value[side] || []).map(app => Number(app.id));
      let currentSet = new Set(currentIds);
      const removedIds = [...previousIds].filter(id => !currentSet.has(id));

      if (removedIds.length) {
        const linkedRemovalIds = new Set(removedIds);
        for (const id of removedIds) {
          for (const member of getCombinedGroupMemberIds(side, id)) {
            linkedRemovalIds.add(member);
          }
        }

        const selectedLinkedIds = [...linkedRemovalIds]
          .filter(id => currentSet.has(id) && !removedIds.includes(id));
        if (selectedLinkedIds.length) {
          selectedApps.value[side] = (selectedApps.value[side] || [])
            .filter(app => !linkedRemovalIds.has(Number(app.id)));
          mandatoryApps.value[side] = (mandatoryApps.value[side] || [])
            .filter(app => !linkedRemovalIds.has(Number(app.id)));
          currentIds = (selectedApps.value[side] || []).map(app => Number(app.id));
          currentSet = new Set(currentIds);
        }

        for (const id of linkedRemovalIds) {
          previousIds.delete(id);
        }
      }

      const newIds = currentIds.filter(id => !previousIds.has(id));
      for (const id of newIds) {
        previousIds.add(id);
      }

      if (newIds.length) {
        await resolveCombinedSiblings(side, newIds);
      }

      setCombinedSiblings(side);
    }
  };

  // Everything the offer shape card needs to render both sides
  const tradeAppTotalMaps = computed(() => ({
    sender: new Map(tradeAppsForm.sender.map(({ appId, total }) => [Number(appId), total || 1])),
    receiver: new Map(tradeAppsForm.receiver.map(({ appId, total }) => [Number(appId), total || 1]))
  }));

  const offerSides = computed(() => sides.map(side => ({
    key: side,
    apps: selectedApps.value[side],
    blacklisted: partnerBlacklist.value[side],
    combined: combinedSiblings.value[side],
    mandatory: getMandatoryIdSet(side),
    copies: tradeAppTotalMaps.value[side],
    regionWarnings: regionWarnings.value[side],
    total: tradeForm[`${side}Total`],
    ...totalRanges.value[side]
  })));

  // Sync async trade data to local form when loaded
  watch(
    () => trade.value,
    (value) => {
      if (!value) {
        return;
      }

      Object.assign(tradeForm, structuredClone(toRaw(value)));
      users.value.sender = value.senderId;
      users.value.receiver = value.receiverId;

      // Stored totals may predate the current app selection
      for (const side of sides) {
        if (selectedApps.value[side].length) {
          syncTotal(side);
        }
      }
    },
    { immediate: true }
  );

  // Sync async tradeApps data to local form when loaded
  watch(
    () => tradeApps.value,
    (value) => {
      if (value && value.sender && value.receiver && (!isNew || isCounter || isCopy)) {
        // Sync to local form
        tradeAppsForm.sender = structuredClone(toRaw(value.sender));
        tradeAppsForm.receiver = structuredClone(toRaw(value.receiver));

        if (value.sender?.length) {
          headless.value = headless.value || value.sender.every(({ vaultEntries, total }) => vaultEntries && vaultEntries.filter(Boolean).length === total);
        }

        for (const side of sides) {
          const collectionIds = value[side].map(app => app.collectionId);

          if (!selectedCollections.value[side]) {
            selectedCollections.value[side] = [];
          }

          for (const id of collectionIds) {
            if (!selectedCollections.value[side].includes(id)) {
              selectedCollections.value[side].push(id);
            }
          }
        }

        const allApps = Array.from(
          new Map([...value.sender, ...value.receiver]
            .filter(({ app }) => app?.id)
            .map(({ app }) => [app.id, App.toDB(app)]))
            .values()
        );

        selectedApps.value.sender = allApps.filter(app =>
          value.sender.some(({ appId }) => appId === app.id)
        );
        selectedApps.value.receiver = allApps.filter(app =>
          value.receiver.some(({ appId }) => appId === app.id)
        );
        mandatoryApps.value.sender = allApps.filter(app =>
          value.sender.some(({ appId, mandatory }) => appId === app.id && mandatory)
        );
        mandatoryApps.value.receiver = allApps.filter(app =>
          value.receiver.some(({ appId, mandatory }) => appId === app.id && mandatory)
        );
        updatePreviousSelectedIds('sender', selectedApps.value.sender);
        updatePreviousSelectedIds('receiver', selectedApps.value.receiver);
      }
    },
    { immediate: true }
  );

  // Pre-select apps for new trades if senderSelected/receiverSelected are provided
  let appliedSelectionKey = null;
  watch(
    [() => selectedCollections.value, () => props.senderSelected, () => props.receiverSelected],
    async ([collections, senderIds, receiverIds]) => {
      if (
        // Only for brand new trades
        (!isNew || isCounter || isCopy)
        // Only if both collections are ready
        || (!collections.sender || !collections.receiver)
        // Only if senderSelected/receiverSelected are non-empty
        || (!senderIds?.length && !receiverIds?.length)
      ) {
        return;
      }

      // Apply each selection only once so re-renders (e.g. quick filter toggles)
      // don't re-add apps the user removed.
      const selectionKey = `${senderIds.join(',')}|${receiverIds.join(',')}`;
      if (appliedSelectionKey === selectionKey) {
        return;
      }

      appliedSelectionKey = selectionKey;

      const senderIdSet = new Set(senderIds.map(Number));
      const receiverIdSet = new Set(receiverIds.map(Number));
      const allIds = [...new Set([...senderIdSet, ...receiverIdSet])];
      const appInstances = await App.get(supabase, allIds);

      const allApps = appInstances.map(instance => App.toDB(instance.toObject()));
      const existingSenderIds = new Set(selectedApps.value.sender.map(app => Number(app.id)));
      const existingReceiverIds = new Set(selectedApps.value.receiver.map(app => Number(app.id)));

      selectedApps.value.sender = selectedApps.value.sender.concat(
        allApps.filter(app => senderIdSet.has(Number(app.id)) && !existingSenderIds.has(Number(app.id)))
      );

      selectedApps.value.receiver = selectedApps.value.receiver.concat(
        allApps.filter(app => receiverIdSet.has(Number(app.id)) && !existingReceiverIds.has(Number(app.id)))
      );
    },
    { immediate: true, deep: true }
  );

  const reconcileTradeApps = (side) => {
    const existing = new Map(tradeAppsForm[side].map(tradeApp => [Number(tradeApp.appId), tradeApp]));
    const mandatoryIds = getMandatoryIdSet(side);
    const userId = side === 'sender' ? users.value.sender : users.value.receiver;

    tradeAppsForm[side] = selectedApps.value[side].map((app) => {
      const appId = Number(app.id);
      const existingTradeApp = existing.get(appId);

      if (existingTradeApp) {
        existingTradeApp.appId = appId;
        existingTradeApp.collectionId = existingTradeApp.collectionId || app.collection?.[0]?.[Collection.apps.fields.collectionId] || app.collection?.[0]?.collectionId || selectedCollections.value?.[side]?.[0] || null;
        existingTradeApp.vaultEntries = existingTradeApp.vaultEntries || [];
        existingTradeApp.userId = userId;
        existingTradeApp.mandatory = mandatoryIds.has(appId);
        existingTradeApp.selected = false;
        return existingTradeApp;
      }

      return {
        appId,
        collectionId: app.collection?.[0]?.[Collection.apps.fields.collectionId] || app.collection?.[0]?.collectionId || selectedCollections.value?.[side]?.[0] || null,
        vaultEntries: [],
        userId,
        mandatory: mandatoryIds.has(appId),
        selected: false,
        total: 1
      };
    });

    syncTotal(side);
  };

  watch(
    [() => selectedApps.value.sender, () => selectedApps.value.receiver],
    () => {
      for (const side of sides) {
        syncMandatoryState(side);
        reconcileTradeApps(side);
      }
    }
  );

  watch(
    [() => mandatoryApps.value.sender, () => mandatoryApps.value.receiver],
    () => {
      for (const side of sides) {
        const mandatoryIds = getMandatoryIdSet(side);
        for (const tradeApp of tradeAppsForm[side]) {
          const mandatory = mandatoryIds.has(Number(tradeApp.appId));
          if (tradeApp.mandatory !== mandatory) {
            tradeApp.mandatory = mandatory;
          }
        }
      }
    }
  );

  watch(
    () => sides.map(side => (selectedApps.value[side] || []).map(app => Number(app.id)).join(',')),
    () => {
      if (combinedProcessing) {
        combinedPending = true;
        return;
      }

      combinedProcessing = true;
      (async () => {
        try {
          do {
            combinedPending = false;
            await processCombinedSelection();
          } while (combinedPending);
        } finally {
          combinedProcessing = false;
        }
      })();
    },
    { immediate: true }
  );

  watch(
    () => [trade.value, tradeApps.value, users.value.sender, users.value.receiver],
    () => {
      if (isNew && !isCounter && !isCopy) {
        return;
      }

      resolveLoadedCombinedSiblings();
    },
    { immediate: true }
  );

  watch(() => users.value, async () => {
    if (users.value.sender === users.value.receiver) {
      snackbarStore.set('warning', 'You cannot trade with yourself');
      users.value.receiver = null;
      return;
    }

    if (isNew && !isCounter && !isCopy) {
      // Set default collection for each side to the user's master tradelist
      for (const side of sides) {
        if (users.value[side]) {
          const masterTradelist = await Collection.getMasterTradelist(supabase, users.value[side]);
          selectedCollections.value[side] = masterTradelist?.id ? [masterTradelist.id] : null;
        } else {
          selectedCollections.value[side] = null;
        }
      }
    }

    if (users.value.sender !== tradeForm.senderId) {
      tradeForm.senderId = users.value.sender;
    }
    if (users.value.receiver !== tradeForm.receiverId) {
      tradeForm.receiverId = users.value.receiver;
    }
  }, { deep: true, immediate: true });

  const isValid = computed(() => {
    return !!(selectedApps.value.sender.length
      && tradeForm.senderTotal
      && selectedApps.value.sender.length >= tradeForm.senderTotal
      && mandatoryApps.value.sender.length <= tradeForm.senderTotal
      && selectedApps.value.receiver.length
      && tradeForm.receiverTotal
      && selectedApps.value.receiver.length >= tradeForm.receiverTotal
      && mandatoryApps.value.receiver.length <= tradeForm.receiverTotal
    );
  });

  watch(() => users.value.receiver, (receiver) => {
    if (receiver) {
      notify('partner-selected');
    }
  });

  watch(isValid, (valid) => {
    if (valid) {
      notify('apps-ready');
    }
  });

  const isLoading = computed(() => {
    return tradeStatus.value === 'pending' || appsStatus.value === 'pending';
  });

  const submit = async () => {
    if (!isValid.value) {
      snackbarStore.set('warning', 'Trade offer is incomplete');
      return;
    }

    try {
      await flushPartnerBlacklist();

      if (hasBlacklistedSelection.value) {
        snackbarStore.set('warning', 'Remove apps on the other trader\'s blacklist from this offer');
        return;
      }

      tradeForm.status = Trade.enums.status.pending;

      const instance = new Trade(tradeForm.id);
      Object.assign(instance, tradeForm);
      instance.senderId = users.value.sender;
      instance.receiverId = users.value.receiver;

      const savedInstance = await instance.save();

      try {
        await savedInstance.setApps([...tradeAppsForm.sender, ...tradeAppsForm.receiver], false, true);
      } catch (error) {
        if (!tradeForm.id) {
          await savedInstance.delete().catch(console.error);
        }

        throw error;
      }

      // decline original trade if countered
      if (props.counterId && tradeForm.originalId) {
        const originalTrade = new Trade(tradeForm.originalId);
        await originalTrade.decline();
      }

      // Force trade view to refetch data and show the updated trade
      clearNuxtData(`trade-${savedInstance.id}`);
      clearNuxtData(`trade-apps-${savedInstance.id}`);

      snackbarStore.set('success', isNew ? 'Trade sent' : 'Trade saved');
      await navigateTo(`/trade/${savedInstance.id}`);
    } catch (error) {
      snackbarStore.set('error', error.message);
    }
  };

  const removeApp = (side, appId) => {
    const removedIds = new Set(getCombinedGroupMemberIds(side, appId));
    removedIds.add(Number(appId));
    selectedApps.value[side] = (selectedApps.value[side] || []).filter(app => !removedIds.has(Number(app.id)));
    mandatoryApps.value[side] = (mandatoryApps.value[side] || []).filter(app => !removedIds.has(Number(app.id)));
    setCombinedSiblings(side);
  };

  // Calculate total apps count (including quantities) for each side
  const calculateTotalApps = (side) => {
    const apps = tradeAppsForm[side] || [];
    return apps.reduce((sum, app) => sum + (app.total || 1), 0);
  };

  // Calculate total market value for each side
  const calculateTotalMarketValue = (side) => {
    const apps = selectedApps.value[side] || [];
    const totals = tradeAppTotalMaps.value[side];
    return apps.reduce((sum, app) => {
      const quantity = totals.get(Number(app.id)) || 1;
      const price = app[App.fields.marketPrice] || 0;
      return sum + price * quantity;
    }, 0);
  };

  // Computed properties for each side
  const senderTotalApps = computed(() => calculateTotalApps('sender'));
  const receiverTotalApps = computed(() => calculateTotalApps('receiver'));
  const senderTotalValue = computed(() => calculateTotalMarketValue('sender'));
  const receiverTotalValue = computed(() => calculateTotalMarketValue('receiver'));

  const title = isNew ? 'New trade' : 'Editing trade';
  const breadcrumbs = [
    { title: 'Home', to: '/' },
    { title: 'Trades', to: '/trades' },
    { title: isNew ? 'New' : 'Edit', disabled: true }
  ];

  useSeoMeta({ title, ogTitle: title });
</script>

<template>
  <s-page-content
    :breadcrumbs="breadcrumbs"
    :loading="isLoading"
  >
    <v-form
      class="d-flex flex-column flex-grow-1"
      @submit.prevent="submit"
    >
      <v-row>
        <v-col
          cols="12"
          lg="8"
          order="2"
          order-lg="1"
        >
          <v-card
            class="d-flex flex-column fill-height"
            data-tour="trade-builder"
          >
            <div class="d-block">
              <v-tabs
                v-model="currentSide"
                class="tabs"
                data-tour="trade-partner"
              >
                <template
                  v-for="tab in sides"
                  :key="tab"
                >
                  <v-tab
                    class="w-50"
                    :disabled="currentSide === tab || !users[tab]"
                    :value="tab"
                  >
                    <v-hover>
                      <template #default="{ isHovering, props: hoverProps }">
                        <div style="position: relative">
                          <rich-profile-link
                            v-if="users[tab]"
                            :key="users[tab]"
                            hide-reputation
                            no-link
                            :style="{ pointerEvents: 'none' }"
                            :user-id="users[tab]"
                          />
                          <template v-if="selectedApps[tab]?.length">
                            <v-icon icon="mdi-circle-small" />
                            {{ tab === 'sender' ? senderTotalApps : receiverTotalApps }}
                            <v-icon icon="mdi-circle-small" />
                            ${{ (tab === 'sender' ? senderTotalValue : receiverTotalValue).toFixed(2) }}
                          </template>

                          <dialog-select-user
                            v-if="tab !== 'sender'"
                            :title="`${users[tab] ? 'Change' : 'Select'} trade ${Trade.labels[tab].toLowerCase()}`"
                            tour-id="trade-partner-dialog"
                            @select:user="userId => users[tab] = userId"
                          >
                            <template #activator="{ props: dialogProps }">
                              <v-btn
                                v-bind="{ ...hoverProps, ...dialogProps }"
                                data-tour="trade-partner-select"
                                icon
                                size="x-small"
                                :style="users[tab] ? 'left: 1px; top: -1px; position: absolute;' : 'margin-right: 8px;'"
                                :variant="isHovering ? 'tonal' : 'text'"
                              >
                                <v-icon
                                  v-if="isHovering || !users[tab]"
                                  :class="!isHovering && tab === 'to' ? 'flipped' : ''"
                                  :icon="isHovering ? 'mdi-pencil' : tab === 'from' ? 'mdi-account-arrow-right' : 'mdi-account-arrow-left'"
                                  size="x-large"
                                />
                              </v-btn>
                              <span v-if="!users[tab]">Select a trader</span>
                            </template>
                          </dialog-select-user>
                        </div>
                      </template>
                    </v-hover>
                  </v-tab>

                  <v-divider
                    v-if="tab !== sides[sides.length - 1]"
                    vertical
                  />
                </template>
              </v-tabs>
              <v-divider />
            </div>
            <v-window
              v-model="currentSide"
              class="fill-height trade-window"
            >
              <v-window-item
                v-for="tab in sides"
                :key="tab"
                class="fill-height"
                eager
                :value="tab"
              >
                <v-container
                  class="d-flex flex-column fill-height"
                  data-tour="trade-apps"
                >
                  <dialog-select-collection
                    v-if="users[tab]"
                    multiple
                    :table-props="{
                      showSelect: true,
                      onlyUsers: [users[tab]],
                      onlyTypes: [Collection.enums.type.tradelist],
                    }"
                    @select="items => selectedCollections[tab] = items.map(({ id }) => id)"
                  >
                    <template #activator="{ props: dialogProps }">
                      <v-btn
                        v-bind="dialogProps"
                        block
                        class="flex-grow-0"
                        variant="tonal"
                      >
                        <v-icon
                          icon="mdi-pencil"
                          start
                        />
                        Tradelist selection
                      </v-btn>
                    </template>
                  </dialog-select-collection>

                  <table-apps
                    v-if="selectedCollections[tab]"
                    v-model="selectedApps[tab]"
                    v-model:mandatory="mandatoryApps[tab]"
                    class="flex-grow-1"
                    :collection-owner-id="users[tab]"
                    :collection-type="Collection.enums.type.tradelist"
                    :exclude-collections="partnerBlacklistCollections[tab]"
                    :only-collections="selectedCollections[tab]"
                    :quick-filters="quickFilters[tab]"
                    show-select
                  />
                </v-container>
              </v-window-item>
            </v-window>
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
            v-if="id"
            :trade-id="id"
          />

          <trade-offer-shape
            data-tour="trade-offer"
            :sides="offerSides"
            @remove="removeApp"
            @update:copies="setAppTotal"
            @update:total="updateTotal"
          />
        </v-col>
      </v-row>

      <v-footer
        class="mt-6 flex-grow-0"
        data-tour="trade-send"
        rounded
      >
        <v-btn
          variant="text"
          @click="router.back"
        >
          Cancel
        </v-btn>
        <v-spacer />
        <div class="d-flex flex-row align-center h-100">
          <v-switch
            v-model="headless"
            :color="headless ? 'warning' : undefined"
            hide-details
            true-icon="mdi-exclamation-thick"
          >
            <template #label>
              <span class="d-sm-block d-none">Auto-complete</span>

              <v-icon
                v-tooltip:left="'Ensures all offered apps are connected to a vault entry,\nand automatically completes the trade when accepted'"
                end
                icon="mdi-information-outline"
                size="20"
              />
            </template>
          </v-switch>
          <v-btn
            v-if="!headless || !tradeForm.receiverId"
            class="ml-4"
            color="success"
            data-tour="trade-send-button"
            :disabled="!isValid"
            type="submit"
            variant="tonal"
          >
            {{ isNew ? 'Send' : 'Save' }}
          </v-btn>
          <dialog-vault-selector
            v-else
            v-model="tradeAppsForm.sender"
            :only-apps="selectedApps.sender"
            :user-id="tradeForm.receiverId"
            @submit="submit"
            @vaultless="tradeForm.senderVaultless = true; submit()"
          >
            <template #activator="attrs">
              <v-btn
                v-bind="attrs.props"
                class="ml-4"
                color="success"
                :disabled="!isValid"
                variant="tonal"
              >
                {{ isNew ? 'Send' : 'Save' }}
              </v-btn>
            </template>
          </dialog-vault-selector>
        </div>
      </v-footer>
    </v-form>
  </s-page-content>
</template>

<style lang="scss" scoped>
  .flipped {
    transform: scaleX(-1);
  }

  .tabs {
    ::v-deep(.v-btn--disabled) {
      opacity: inherit;
      pointer-events: inherit;
    }
  }

  // Absolute flex window items misplace the zoomed data table during the slide transition.
  .trade-window {
    ::v-deep(.v-window-item) {
      display: block;
    }
  }
</style>
