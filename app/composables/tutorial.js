import {
  TUTORIAL_STEP,
  getTutorialBranch,
  getTutorialCompletedStep,
  getTutorialDefaultBranch,
  getTutorialDriverConfig,
  getTutorialNextStep,
  getTutorialPreviousStep,
  getTutorialResumeStep,
  getTutorialSkipStep,
  getTutorialSkippedStep,
  getTutorialStepDefinition,
  getTutorialStepEventNext,
  getTutorialStepNumbersForBranch,
  getTutorialStepRoute,
  isTutorialFinished,
  isTutorialOfferRoute,
  isTutorialRouteAdvanceStep,
  isTutorialRouteComplete,
  isTutorialStepBlockedByVault,
  isTutorialVaultDialogBlocking
} from '~/assets/js/tutorial';
import { useDriver } from './driver.js';

let store = null;

const getStore = () => {
  if (!store) {
    store = {
      isActive: ref(false),
      isTransitioning: ref(false),
      branch: ref(null),
      activeRoute: ref(null),
      activeStep: ref(null),
      reviewStep: ref(null)
    };
  }

  return store;
};

const createTutorialController = () => {
  const state = getStore();
  const authStore = useAuthStore();
  const { user, preferences, preferencesLoaded, isLoggedIn } = storeToRefs(authStore);
  const { setPreferences } = authStore;
  const route = useRoute();
  const snackbarStore = useSnackbarStore();
  const { isUnlocked } = useVaultSecurity();
  const supabase = useSupabaseClient();
  const { Collection, User } = useORM();

  let driver = null;
  let tradelistId = null;
  let dismissedRoute = null;
  const queuedEvents = [];
  const completedSteps = new Set();

  const tutorialStep = computed(() => (Number.isInteger(preferences.value?.tutorialStep) ? preferences.value.tutorialStep : null));
  const isDone = computed(() => isTutorialFinished(tutorialStep.value));
  const resumeStep = computed(() => getTutorialResumeStep(tutorialStep.value));

  const vaultState = () => ({
    hasVault: !!user.value?.publicKey,
    isUnlocked: isUnlocked.value
  });

  const saveStep = async (value, { rethrow = false } = {}) => {
    if (preferences.value) {
      setPreferences({ ...preferences.value, tutorialStep: value });
    }

    const userId = user.value?.id;
    if (!userId) {
      return;
    }

    try {
      const saved = await new User(userId).savePreferences({ tutorialStep: value });
      if (user.value?.id === userId && tutorialStep.value === value) {
        setPreferences(saved);
      }
    } catch (error) {
      console.error('Failed to save tutorial progress:', error);
      if (rethrow) {
        throw error;
      }
    }
  };

  const getTradelistId = async () => {
    const userId = user.value?.id;
    if (!userId) {
      throw new Error('User is not logged in');
    }

    if (tradelistId) {
      return tradelistId;
    }

    const collection = await Collection.getMasterTradelist(supabase, userId)
      || await Collection.createMasterCollection(supabase, userId, Collection.enums.type.tradelist);
    tradelistId = collection.id;
    return tradelistId;
  };

  const getStepRoute = (stepNumber, path = route.path) => getTutorialStepRoute(stepNumber, getTradelistId, { path });

  const getSteps = () => getTutorialStepNumbersForBranch(state.branch.value)
    .map((stepNumber, index) => getTutorialStepDefinition({
      stepNumber,
      resuming: !!resumeStep.value,
      progress: index + 1,
      review: state.reviewStep.value === stepNumber || completedSteps.has(stepNumber)
    }))
    .filter(Boolean);

  const getStepIndex = (stepNumber, steps) => steps.findIndex(step => step.data?.step === stepNumber);

  const isStepTargetAvailable = (stepNumber) => {
    if (typeof document === 'undefined') {
      return true;
    }

    const target = getTutorialStepDefinition({
      stepNumber,
      resuming: !!resumeStep.value,
      progress: 1
    })?.element;

    if (!target) {
      return true;
    }

    if (typeof target === 'function') {
      return !!target();
    }

    return typeof target !== 'string' || !!document.querySelector(target);
  };

  const clearDriver = () => {
    state.isActive.value = false;
    state.activeRoute.value = null;
    state.activeStep.value = null;
    driver?.destroy();
  };

  const endTutorial = (value) => {
    void saveStep(value);
    clearDriver();
    state.branch.value = null;
    state.reviewStep.value = null;
    completedSteps.clear();
  };

  const dismissTutorial = () => {
    dismissedRoute = route.path;
    clearDriver();
  };

  const handleNext = async (stepNumber) => {
    completedSteps.add(stepNumber);

    if (stepNumber === TUTORIAL_STEP.OFFER) {
      await goToStep(resumeStep.value || TUTORIAL_STEP.CHOICE);
      return;
    }

    if (stepNumber === TUTORIAL_STEP.CHOICE) {
      state.branch.value = 'vault';
      await goToStep(TUTORIAL_STEP.VAULT_SETUP);
      return;
    }

    if (stepNumber === TUTORIAL_STEP.MATCHES_RESULTS) {
      const tradeUrl = document.querySelector('[data-tour="matches-card"] a[href^="/trade/new"]')?.getAttribute('href');
      if (tradeUrl) {
        completedSteps.add(TUTORIAL_STEP.TRADE_PARTNER);
        completedSteps.add(TUTORIAL_STEP.TRADE_PARTNER_DIALOG);
        completedSteps.add(TUTORIAL_STEP.TRADE_APPS);
        await goToStep(TUTORIAL_STEP.TRADE_OFFER, { route: tradeUrl });
        return;
      }
    }

    let nextStep = getTutorialNextStep(stepNumber, state.branch.value);
    let guard = 0;
    while (nextStep && guard++ < 30) {
      const targetRoute = await getStepRoute(nextStep).catch(() => null);
      const targetPath = targetRoute?.split('?')[0] || null;
      if ((!targetPath || targetPath === route.path) && !isStepTargetAvailable(nextStep)) {
        completedSteps.add(nextStep);
        nextStep = getTutorialNextStep(nextStep, state.branch.value);
        continue;
      }

      break;
    }

    if (nextStep) {
      await goToStep(nextStep);
    } else {
      endTutorial(getTutorialCompletedStep());
    }
  };

  const handlePrevious = async (stepNumber) => {
    if (stepNumber === TUTORIAL_STEP.OFFER) {
      endTutorial(getTutorialSkipStep());
      return;
    }

    if (stepNumber === TUTORIAL_STEP.CHOICE) {
      state.branch.value = 'manual';
      await goToStep(TUTORIAL_STEP.TRADELIST_HEADER);
      return;
    }

    let previousStep = getTutorialPreviousStep(stepNumber, state.branch.value);
    const vault = vaultState();
    let guard = 0;
    while (previousStep && guard++ < 30) {
      if (getTutorialSkippedStep(previousStep, vault)) {
        previousStep = getTutorialPreviousStep(previousStep, getTutorialBranch(previousStep) || state.branch.value);
        continue;
      }

      const targetRoute = await getStepRoute(previousStep).catch(() => null);
      const targetPath = targetRoute?.split('?')[0] || null;
      if ((!targetPath || targetPath === route.path) && !isStepTargetAvailable(previousStep)) {
        previousStep = getTutorialPreviousStep(previousStep, state.branch.value);
        continue;
      }

      break;
    }

    if (previousStep) {
      await goToStep(previousStep, { direction: 'backward' });
    }
  };

  const driverInstance = () => {
    if (!driver) {
      driver = useDriver({
        getSteps,
        config: getTutorialDriverConfig(),
        callbacks: {
          onNext: handleNext,
          onPrevious: handlePrevious,
          onClose: dismissTutorial,
          onDone: () => endTutorial(getTutorialCompletedStep()),
          onExit: reason => (reason === 'done' ? endTutorial(getTutorialCompletedStep()) : dismissTutorial())
        }
      });
    }

    return driver;
  };

  const launchDriver = async (stepNumber, targetRoute) => {
    const steps = getSteps();
    const index = getStepIndex(stepNumber, steps);
    if (index < 0) {
      return;
    }

    state.activeRoute.value = targetRoute;
    state.activeStep.value = stepNumber;
    const instance = driverInstance();
    await instance.launch(index, { steps });
    state.isActive.value = instance.active.value;
  };

  const showOffer = async () => {
    if (state.isActive.value || state.isTransitioning.value) {
      return;
    }

    state.isTransitioning.value = true;
    try {
      state.reviewStep.value = null;
      await launchDriver(TUTORIAL_STEP.OFFER, route.path);
    } catch (error) {
      console.error('Failed to show tutorial offer:', error);
      snackbarStore.set('error', 'Unable to start the tutorial');
    } finally {
      state.isTransitioning.value = false;
    }
  };

  const goToStep = async (stepNumber, { persist = true, route: routeOverride, direction = 'forward' } = {}) => {
    const vault = vaultState();
    let guard = 0;
    while (stepNumber && guard++ < 30) {
      const skipped = getTutorialSkippedStep(stepNumber, vault);
      if (skipped) {
        stepNumber = direction === 'backward'
          ? getTutorialPreviousStep(stepNumber, getTutorialBranch(stepNumber) || state.branch.value)
          : skipped;
        continue;
      }

      if (isTutorialStepBlockedByVault(stepNumber, vault)) {
        stepNumber = direction === 'backward'
          ? getTutorialPreviousStep(stepNumber, state.branch.value)
          : (stepNumber < TUTORIAL_STEP.VAULT_UNLOCK ? TUTORIAL_STEP.VAULT_SETUP : TUTORIAL_STEP.VAULT_UNLOCK);
        continue;
      }

      break;
    }

    if (!stepNumber) {
      endTutorial(getTutorialCompletedStep());
      return;
    }

    if (state.isTransitioning.value) {
      return;
    }

    state.isTransitioning.value = true;

    try {
      const branch = getTutorialBranch(stepNumber);
      if (branch) {
        state.branch.value = branch;
      } else if (stepNumber === TUTORIAL_STEP.CHOICE) {
        state.branch.value = null;
      } else if (!state.branch.value) {
        state.branch.value = getTutorialDefaultBranch(stepNumber, vault.hasVault);
      }

      state.reviewStep.value = direction === 'backward' ? stepNumber : null;

      const fallbackBackward = async () => {
        if (direction !== 'backward') {
          return false;
        }

        const previousStep = getTutorialPreviousStep(stepNumber, state.branch.value);
        if (!previousStep) {
          return false;
        }

        state.isTransitioning.value = false;
        await goToStep(previousStep, { persist, direction: 'backward' });
        return true;
      };

      const targetRoute = routeOverride || await getStepRoute(stepNumber);
      const targetPath = targetRoute?.split('?')[0] || null;

      if (persist) {
        void saveStep(stepNumber);
      }

      const steps = getSteps();
      const index = getStepIndex(stepNumber, steps);

      if (index >= 0 && targetPath === route.path && driver?.active.value) {
        await nextTick();
        if (direction === 'backward' && !isStepTargetAvailable(stepNumber)) {
          if (await fallbackBackward()) {
            return;
          }
        }

        if (driver.moveTo(index, { steps })) {
          state.activeStep.value = stepNumber;
          state.activeRoute.value = targetPath;
          return;
        }
      }

      if (driver?.active.value) {
        clearDriver();
      }

      if (targetPath && route.path !== targetPath) {
        await navigateTo(targetRoute);
        await nextTick();
      }

      if (direction === 'backward' && !isStepTargetAvailable(stepNumber)) {
        if (await fallbackBackward()) {
          return;
        }
      }

      if (index >= 0) {
        await launchDriver(stepNumber, targetPath || route.path);
      }
    } catch (error) {
      console.error('Failed to run tutorial step:', error);
      snackbarStore.set('error', 'Unable to continue the tutorial');
    } finally {
      state.isTransitioning.value = false;
      if (queuedEvents.length) {
        const events = queuedEvents.splice(0);
        events.forEach(event => notify(event));
      }
    }
  };

  const notify = (event) => {
    if (!state.isActive.value || !state.activeStep.value) {
      return;
    }

    if (state.isTransitioning.value) {
      queuedEvents.push(event);
      return;
    }

    const nextStep = getTutorialStepEventNext(state.activeStep.value, event);
    if (nextStep) {
      completedSteps.add(state.activeStep.value);
      void goToStep(nextStep);
    }
  };

  const syncTutorial = async () => {
    if (isDone.value || state.isActive.value || state.isTransitioning.value || dismissedRoute === route.path) {
      return;
    }

    if (isTutorialVaultDialogBlocking(route.path, vaultState()) && !resumeStep.value) {
      return;
    }

    const stepNumber = resumeStep.value;
    if (stepNumber) {
      const targetRoute = await getStepRoute(stepNumber).catch(() => null);
      const anchored = targetRoute ? route.path === targetRoute.split('?')[0] : isTutorialOfferRoute(route.path);
      if (anchored) {
        await goToStep(stepNumber, { persist: false });
        return;
      }
    }

    if (isTutorialOfferRoute(route.path)) {
      await showOffer();
    }
  };

  const resetTutorial = async () => {
    const previous = tutorialStep.value;
    clearDriver();
    state.branch.value = null;
    state.reviewStep.value = null;
    completedSteps.clear();
    dismissedRoute = null;

    try {
      await saveStep(null, { rethrow: true });
    } catch (error) {
      if (preferences.value) {
        setPreferences({ ...preferences.value, tutorialStep: previous });
      }

      throw error;
    }
  };

  const handleRouteChange = () => {
    if (state.isTransitioning.value) {
      return;
    }

    if (!state.isActive.value || !state.activeStep.value) {
      return;
    }

    if (isTutorialRouteAdvanceStep(state.activeStep.value) && isTutorialRouteComplete(state.activeStep.value, route.path)) {
      completedSteps.add(state.activeStep.value);
      const nextStep = getTutorialNextStep(state.activeStep.value, state.branch.value);
      if (nextStep) {
        void goToStep(nextStep);
      } else {
        endTutorial(getTutorialCompletedStep());
      }

      return;
    }

    if (state.activeRoute.value && route.path !== state.activeRoute.value) {
      clearDriver();
    }
  };

  const initialize = () => {
    const scope = effectScope(true);
    scope.run(() => {
      let syncScheduled = false;
      const scheduleSync = () => {
        if (!isLoggedIn.value || !preferencesLoaded.value || !preferences.value) {
          return;
        }

        if (syncScheduled) {
          return;
        }

        syncScheduled = true;
        nextTick(() => {
          syncScheduled = false;
          syncTutorial();
        });
      };

      let lastPath = route.path;
      watch(
        [user, preferences, preferencesLoaded, tutorialStep, () => route.path, state.isActive, isUnlocked],
        ([newUser], [oldUser]) => {
          if (route.path !== lastPath) {
            lastPath = route.path;
            dismissedRoute = null;
          }

          if (newUser?.id !== oldUser?.id) {
            clearDriver();
            state.branch.value = null;
            state.reviewStep.value = null;
            completedSteps.clear();
            tradelistId = null;
          }

          handleRouteChange();
          scheduleSync();
        },
        { immediate: true }
      );

      watch(
        [() => user.value?.publicKey, isUnlocked],
        ([hasVault, unlocked]) => {
          if (!state.isActive.value || !state.activeStep.value) {
            return;
          }

          if (state.activeStep.value === TUTORIAL_STEP.VAULT_SETUP && hasVault && unlocked) {
            notify('vault-ready');
          } else if (state.activeStep.value === TUTORIAL_STEP.VAULT_UNLOCK && hasVault && unlocked) {
            notify('vault-unlocked');
          }
        }
      );

      watch(state.isTransitioning, (transitioning) => {
        if (!transitioning) {
          handleRouteChange();
        }
      });
    });
  };

  initialize();

  return {
    resetTutorial,
    notify
  };
};

let controller = null;

export const useTutorial = () => {
  if (!controller) {
    controller = createTutorialController();
  }

  return controller;
};
