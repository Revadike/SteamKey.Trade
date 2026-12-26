let driverLoader = null;

const DEFAULT_POPOVER_CLASS = 'skt-driver';

const loadDriver = () => {
  if (!driverLoader) {
    driverLoader = Promise.all([
      import('driver.js'),
      import('driver.js/dist/driver.css'),
      import('~/assets/css/driver.css')
    ])
      .then(([module]) => module.driver)
      .catch((error) => {
        driverLoader = null;
        throw error;
      });
  }

  return driverLoader;
};

const toDriverStep = (step, callbacks) => {
  const popover = {
    title: step.title,
    description: step.description,
    side: step.side || 'bottom',
    align: step.align || 'center',
    popoverClass: [DEFAULT_POPOVER_CLASS, step.popoverClass].filter(Boolean).join(' '),
    showProgress: step.showProgress ?? false,
    showButtons: step.showButtons,
    ...(step.progressText !== undefined ? { progressText: step.progressText } : {}),
    ...(step.nextBtnText !== undefined ? { nextBtnText: step.nextBtnText } : {}),
    ...(step.prevBtnText !== undefined ? { prevBtnText: step.prevBtnText } : {}),
    ...(step.disableButtons !== undefined ? { disableButtons: step.disableButtons } : {}),
    ...(step.instruction !== undefined ? { instruction: step.instruction } : {}),
    ...(callbacks.onNext ? { onNextClick: () => callbacks.onNext(step.data?.step) } : {}),
    ...(callbacks.onPrevious ? { onPrevClick: () => callbacks.onPrevious(step.data?.step) } : {}),
    ...(callbacks.onClose ? { onCloseClick: () => callbacks.onClose(step.data?.step) } : {}),
    ...(callbacks.onDone ? { onDoneClick: () => callbacks.onDone(step.data?.step) } : {})
  };

  return {
    element: step.element,
    data: step.data,
    allowPageInteraction: step.allowPageInteraction,
    advanceOn: step.advanceOn,
    waitForElement: step.waitForElement,
    skipMissingElement: step.skipMissingElement,
    popover
  };
};

/**
 * Lazy driver.js wrapper shared by guided tours.
 *
 * Navigation is delegated to callbacks so tours can change routes and branch
 * between steps. Driver.js handles overlays, popovers, instructions, gating and
 * keyboard/close behavior.
 *
 * @param {Object} options
 * @param {() => Array<Object>} [options.getSteps] Builds current steps.
 * @param {Object} [options.config] Driver options merged into config.
 * @param {Object} [options.callbacks] Navigation/destroy callbacks.
 * @returns {Object} Driver controller.
 */
export const useDriver = ({ getSteps, config = {}, callbacks = {} } = {}) => {
  const active = ref(false);
  let instance = null;
  let launchGeneration = 0;

  const buildSteps = (steps = getSteps?.() || []) => steps.map(step => toDriverStep(step, callbacks));

  const destroy = () => {
    launchGeneration++;
    if (!instance) {
      return;
    }

    const current = instance;
    instance = null;
    active.value = false;
    current.destroy();
  };

  const launch = async (index, { steps } = {}) => {
    const generation = ++launchGeneration;

    if (!instance) {
      const createDriver = await loadDriver();
      if (generation !== launchGeneration) {
        return false;
      }

      instance = createDriver({
        ...config,
        steps: buildSteps(steps),
        onDestroyStarted: (element, step, opts) => {
          const current = instance;
          if (!current) {
            opts.driver.destroy();
            return;
          }

          callbacks.onExit?.(opts.reason);
          if (instance === current) {
            destroy();
          }
        }
      });
    } else if (steps) {
      instance.setSteps(buildSteps(steps));
    }

    if (generation !== launchGeneration) {
      return false;
    }

    active.value = true;
    instance.drive(index);
    return true;
  };

  const moveTo = (index, { steps } = {}) => {
    if (!instance?.isActive()) {
      return false;
    }

    if (steps) {
      instance.setSteps(buildSteps(steps));
    }

    instance.moveTo(index);
    return true;
  };

  return {
    active,
    launch,
    moveTo,
    destroy
  };
};
