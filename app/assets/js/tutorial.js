export const TUTORIAL_STEP = Object.freeze({
  OFFER: 1,
  CHOICE: 2,
  VAULT_SETUP: 3,
  VAULT_IMPORT: 4,
  VAULT_ENTRIES: 5,
  VAULT_REVIEW: 6,
  VAULT_SUBMIT: 7,
  VAULT_UNLOCK: 8,
  VAULT_OVERVIEW: 9,
  TRADELIST_HEADER: 10,
  TRADELIST_ADD: 11,
  ADD_APPS_DIALOG: 12,
  MATCH_APPS_DIALOG: 13,
  TRADELIST_SAVE: 14,
  MATCHES_FILTERS: 15,
  MATCHES_RESULTS: 16,
  TRADE_PARTNER: 17,
  TRADE_PARTNER_DIALOG: 18,
  TRADE_APPS: 19,
  TRADE_OFFER: 20,
  TRADE_SEND: 21,
  TRADE_SENT: 22
});

const TUTORIAL_STEP_LAST = TUTORIAL_STEP.TRADE_SENT;
const TUTORIAL_STEP_SKIPPED = -2;
const TUTORIAL_STEP_COMPLETED = -1;

const isCollectionView = path => /^\/collection\/[^/]+$/.test(path);
const isTradeView = path => /^\/trade\/[^/]+$/.test(path) && path !== '/trade/new' && !path.endsWith('/edit');

const TUTORIAL_STEPS = Object.freeze([
  {
    step: TUTORIAL_STEP.OFFER,
    title: 'Want a quick tutorial?',
    description: `<ul>
<li>Set up your tradelist</li>
<li>Add a vault (optional)</li>
<li>Make your first trade</li>
</ul>`,
    offer: true
  },
  {
    step: TUTORIAL_STEP.CHOICE,
    title: 'How do you want to start?',
    description: `<ul>
<li><strong>With vault</strong> — games + encrypted keys</li>
<li><strong>Without vault</strong> — games only</li>
</ul>`,
    choice: true
  },
  {
    step: TUTORIAL_STEP.VAULT_SETUP,
    route: '/vault/import',
    selector: '[data-tour="vault-setup-dialog"]',
    title: 'Set up your vault',
    description: 'Keys are encrypted in your browser. Pick a password you will remember.',
    instruction: 'Enter a password and press <strong>Submit</strong>.',
    allowPageInteraction: true,
    modal: true,
    events: { 'vault-ready': TUTORIAL_STEP.VAULT_IMPORT },
    side: 'right'
  },
  {
    step: TUTORIAL_STEP.VAULT_IMPORT,
    route: '/vault/import',
    selector: '[data-tour="vault-import-methods"]',
    title: 'Import your games',
    description: 'Pick a source to load your trade list. Manual works with a pasted list.',
    instruction: 'Import at least one game to continue.',
    allowPageInteraction: true,
    popoverClass: 'skt-driver-vault-import',
    events: { 'vault-imported': TUTORIAL_STEP.VAULT_ENTRIES }
  },
  {
    step: TUTORIAL_STEP.VAULT_ENTRIES,
    route: '/vault/import',
    selector: '[data-tour="vault-import-card"]',
    title: 'Add vault entries',
    description: 'Paste a key or link for a game. One key can cover several apps.',
    instruction: 'Enter a key for at least one game.',
    allowPageInteraction: true,
    events: { 'vault-values': TUTORIAL_STEP.VAULT_REVIEW },
    side: 'right'
  },
  {
    step: TUTORIAL_STEP.VAULT_REVIEW,
    route: '/vault/import',
    selector: '[data-tour="vault-import-encrypt"]',
    title: 'Encrypt your entries',
    description: 'Encrypting locks the keys before they are stored.',
    instruction: 'Press <strong>Encrypt</strong>.',
    allowPageInteraction: true,
    events: { 'vault-encrypted': TUTORIAL_STEP.VAULT_SUBMIT },
    align: 'end'
  },
  {
    step: TUTORIAL_STEP.VAULT_SUBMIT,
    route: '/vault/import',
    selector: '[data-tour="vault-import-submit"]',
    title: 'Save to vault',
    description: 'Saves encrypted keys and adds these games to your tradelist.',
    instruction: 'Press <strong>Submit</strong>.',
    allowPageInteraction: true,
    advanceOnRouteChange: true,
    routeComplete: path => path === '/vault',
    align: 'end'
  },
  {
    step: TUTORIAL_STEP.VAULT_UNLOCK,
    route: '/vault',
    selector: '[data-tour="vault-unlock-dialog"]',
    title: 'Unlock your vault',
    description: 'Enter your password to view and use entries.',
    instruction: 'Unlock to continue.',
    allowPageInteraction: true,
    modal: true,
    events: { 'vault-unlocked': TUTORIAL_STEP.VAULT_OVERVIEW },
    side: 'right'
  },
  {
    step: TUTORIAL_STEP.VAULT_OVERVIEW,
    route: '/vault',
    selector: '[data-tour="vault-tabs"]',
    title: 'Your vault',
    description: 'Unsent, Sent, and Received track keys across trades.'
  },
  {
    step: TUTORIAL_STEP.TRADELIST_HEADER,
    route: 'tradelist',
    selector: '[data-tour="collection-header"]',
    title: 'Your master tradelist',
    description: 'Games here are offered in trades.'
  },
  {
    step: TUTORIAL_STEP.TRADELIST_ADD,
    route: 'tradelist',
    selector: '[data-tour="collection-add-bulk"]',
    title: 'Add your games',
    description: 'Bulk add several games at once.',
    instruction: 'Press <strong>Add multiple apps</strong>.',
    allowPageInteraction: true,
    advanceOn: 'click',
    align: 'end'
  },
  {
    step: TUTORIAL_STEP.ADD_APPS_DIALOG,
    route: 'tradelist',
    selector: '[data-tour="add-apps-dialog"]',
    title: 'Bulk add apps',
    description: 'Paste titles (one per line) or switch to AppIDs.',
    instruction: 'Paste games and press <strong>Match titles</strong> or <strong>Save apps</strong>.',
    allowPageInteraction: true,
    modal: true,
    events: {
      'add-apps-matching': TUTORIAL_STEP.MATCH_APPS_DIALOG,
      'apps-added': TUTORIAL_STEP.TRADELIST_SAVE
    },
    side: 'right'
  },
  {
    step: TUTORIAL_STEP.MATCH_APPS_DIALOG,
    route: 'tradelist',
    selector: '[data-tour="match-apps-dialog"]',
    title: 'Match your games',
    description: 'Check the suggested matches and pick a game where needed.',
    instruction: 'Fix any unmatched games, then press <strong>Save Apps</strong>.',
    allowPageInteraction: true,
    modal: true,
    events: { 'apps-added': TUTORIAL_STEP.TRADELIST_SAVE },
    side: 'right'
  },
  {
    step: TUTORIAL_STEP.TRADELIST_SAVE,
    route: 'tradelist',
    selector: '[data-tour="collection-save"]',
    title: 'Save your tradelist',
    description: 'Your tradelist is used to find matches and build offers.',
    instruction: 'Press <strong>Save</strong>.',
    allowPageInteraction: true,
    advanceOnRouteChange: true,
    routeComplete: path => isCollectionView(path),
    side: 'top'
  },
  {
    step: TUTORIAL_STEP.MATCHES_FILTERS,
    route: '/matches',
    selector: '[data-tour="matches-filters"]',
    title: 'Find matches',
    description: 'Pick <strong>Match Type</strong> (e.g. Everything) or filter by game.'
  },
  {
    step: TUTORIAL_STEP.MATCHES_RESULTS,
    route: '/matches',
    selector: '[data-tour="matches-results"]',
    target: () => document.querySelector('[data-tour="matches-card"]') || document.querySelector('[data-tour="matches-results"]'),
    title: 'Pick a partner',
    description: 'Use <strong>Trade</strong> on a match, or press Next to choose one.'
  },
  {
    step: TUTORIAL_STEP.TRADE_PARTNER,
    route: 'partner',
    selector: '[data-tour="trade-partner-select"]',
    title: 'Choose a partner',
    description: 'Pick the trader you want to swap with.',
    instruction: 'Press <strong>Select a trader</strong>.',
    allowPageInteraction: true,
    events: { 'partner-dialog-open': TUTORIAL_STEP.TRADE_PARTNER_DIALOG },
    align: 'start'
  },
  {
    step: TUTORIAL_STEP.TRADE_PARTNER_DIALOG,
    route: '/trade/new',
    selector: '[data-tour="trade-partner-dialog"]',
    title: 'Select a trader',
    description: 'Search by name or pick a suggested user.',
    instruction: 'Choose a trader and press <strong>Select</strong>.',
    allowPageInteraction: true,
    modal: true,
    events: { 'partner-selected': TUTORIAL_STEP.TRADE_APPS },
    side: 'right'
  },
  {
    step: TUTORIAL_STEP.TRADE_APPS,
    route: '/trade/new',
    selector: '[data-tour="trade-builder"]',
    title: 'Pick games',
    description: 'Pick at least one game on each side. Switch tabs for both tradelists; blacklisted apps are hidden.',
    instruction: 'Pick a game from each side to continue.',
    allowPageInteraction: true,
    events: { 'apps-ready': TUTORIAL_STEP.TRADE_OFFER },
    side: 'top',
    align: 'start'
  },
  {
    step: TUTORIAL_STEP.TRADE_OFFER,
    route: '/trade/new',
    selector: '[data-tour="trade-offer"]',
    title: 'Check your offer',
    description: 'Review what each side gives and receives.',
    side: 'left',
    align: 'start'
  },
  {
    step: TUTORIAL_STEP.TRADE_SEND,
    route: '/trade/new',
    selector: '[data-tour="trade-send"]',
    title: 'Send your offer',
    description: 'Your partner can accept, counter, or decline.',
    instruction: 'Press <strong>Send</strong>.',
    allowPageInteraction: true,
    advanceOnRouteChange: true,
    routeComplete: path => isTradeView(path),
    side: 'top',
    align: 'end'
  },
  {
    step: TUTORIAL_STEP.TRADE_SENT,
    route: 'trade',
    selector: '[data-tour="trade-sent"]',
    title: 'Offer sent!',
    description: 'You finished the basics. Your partner can now respond.'
  }
]);

const STEPS_WITH_VAULT = [
  TUTORIAL_STEP.OFFER,
  TUTORIAL_STEP.CHOICE,
  TUTORIAL_STEP.VAULT_SETUP,
  TUTORIAL_STEP.VAULT_IMPORT,
  TUTORIAL_STEP.VAULT_ENTRIES,
  TUTORIAL_STEP.VAULT_REVIEW,
  TUTORIAL_STEP.VAULT_SUBMIT,
  TUTORIAL_STEP.VAULT_UNLOCK,
  TUTORIAL_STEP.VAULT_OVERVIEW
];

const STEPS_WITHOUT_VAULT = [
  TUTORIAL_STEP.OFFER,
  TUTORIAL_STEP.CHOICE,
  TUTORIAL_STEP.TRADELIST_HEADER,
  TUTORIAL_STEP.TRADELIST_ADD,
  TUTORIAL_STEP.ADD_APPS_DIALOG,
  TUTORIAL_STEP.MATCH_APPS_DIALOG,
  TUTORIAL_STEP.TRADELIST_SAVE
];

const SHARED_STEPS = [
  TUTORIAL_STEP.MATCHES_FILTERS,
  TUTORIAL_STEP.MATCHES_RESULTS,
  TUTORIAL_STEP.TRADE_PARTNER,
  TUTORIAL_STEP.TRADE_PARTNER_DIALOG,
  TUTORIAL_STEP.TRADE_APPS,
  TUTORIAL_STEP.TRADE_OFFER,
  TUTORIAL_STEP.TRADE_SEND,
  TUTORIAL_STEP.TRADE_SENT
];

const OFFER_ROUTES = new Set([
  '/',
  '/apps',
  '/collections',
  '/matches',
  '/trades',
  '/vault'
]);

const getStep = stepNumber => TUTORIAL_STEPS.find(entry => entry.step === stepNumber) || null;

export const getTutorialResumeStep = value => (
  Number.isInteger(value) && value >= 2 && value <= TUTORIAL_STEP_LAST ? value : null
);

export const isTutorialFinished = value => (
  value === TUTORIAL_STEP_COMPLETED || value === TUTORIAL_STEP_SKIPPED
);

export const isTutorialOfferRoute = path => OFFER_ROUTES.has(path);

export const getTutorialBranch = (stepNumber) => {
  if (stepNumber >= TUTORIAL_STEP.VAULT_SETUP && stepNumber <= TUTORIAL_STEP.VAULT_OVERVIEW) {
    return 'vault';
  }

  if (stepNumber >= TUTORIAL_STEP.TRADELIST_HEADER && stepNumber <= TUTORIAL_STEP.TRADELIST_SAVE) {
    return 'manual';
  }

  return null;
};

export const getTutorialDefaultBranch = (stepNumber, hasVault) => (
  stepNumber >= TUTORIAL_STEP.MATCHES_FILTERS && stepNumber <= TUTORIAL_STEP_LAST
    ? (hasVault ? 'vault' : 'manual')
    : null
);

export const getTutorialSkippedStep = (stepNumber, { hasVault, isUnlocked }) => {
  if (stepNumber === TUTORIAL_STEP.VAULT_SETUP && hasVault) {
    return TUTORIAL_STEP.VAULT_IMPORT;
  }

  if (stepNumber === TUTORIAL_STEP.VAULT_UNLOCK && hasVault && isUnlocked) {
    return TUTORIAL_STEP.VAULT_OVERVIEW;
  }

  return null;
};

export const getTutorialNextStep = (stepNumber, branch) => {
  if (stepNumber === TUTORIAL_STEP.CHOICE) {
    return branch === 'vault' ? TUTORIAL_STEP.VAULT_SETUP : branch === 'manual' ? TUTORIAL_STEP.TRADELIST_HEADER : null;
  }

  if (stepNumber === TUTORIAL_STEP.VAULT_OVERVIEW || stepNumber === TUTORIAL_STEP.TRADELIST_SAVE) {
    return TUTORIAL_STEP.MATCHES_FILTERS;
  }

  if (stepNumber === TUTORIAL_STEP.MATCHES_FILTERS) {
    return TUTORIAL_STEP.MATCHES_RESULTS;
  }

  if (stepNumber === TUTORIAL_STEP.MATCHES_RESULTS) {
    return TUTORIAL_STEP.TRADE_PARTNER;
  }

  if (stepNumber === TUTORIAL_STEP.TRADE_SENT) {
    return null;
  }

  return stepNumber < TUTORIAL_STEP_LAST ? stepNumber + 1 : null;
};

export const getTutorialPreviousStep = (stepNumber, branch) => {
  if (stepNumber <= TUTORIAL_STEP.CHOICE) {
    return null;
  }

  if (stepNumber === TUTORIAL_STEP.VAULT_SETUP || stepNumber === TUTORIAL_STEP.TRADELIST_HEADER) {
    return TUTORIAL_STEP.CHOICE;
  }

  if (stepNumber === TUTORIAL_STEP.MATCHES_FILTERS) {
    return branch === 'vault' ? TUTORIAL_STEP.VAULT_OVERVIEW : branch === 'manual' ? TUTORIAL_STEP.TRADELIST_SAVE : null;
  }

  if (stepNumber === TUTORIAL_STEP.TRADE_PARTNER) {
    return TUTORIAL_STEP.MATCHES_RESULTS;
  }

  if (stepNumber === TUTORIAL_STEP.TRADE_SENT) {
    return TUTORIAL_STEP.TRADE_SEND;
  }

  return stepNumber - 1;
};

export const getTutorialStepEventNext = (stepNumber, event) => getStep(stepNumber)?.events?.[event] || null;

export const isTutorialRouteAdvanceStep = stepNumber => !!getStep(stepNumber)?.advanceOnRouteChange;

export const isTutorialRouteComplete = (stepNumber, path) => !!getStep(stepNumber)?.routeComplete?.(path);

export const getTutorialStaticRoute = (stepNumber) => {
  const step = getStep(stepNumber);
  return step && step.route && step.route.startsWith('/') ? step.route : null;
};

export const getTutorialStepRoute = async (stepNumber, getTradelistId, { path = '' } = {}) => {
  const step = getStep(stepNumber);
  if (!step) {
    throw new Error(`Unknown tutorial step ${stepNumber}`);
  }

  if (!step.route) {
    return null;
  }

  if (step.route === 'tradelist') {
    return `/collection/${await getTradelistId()}/edit`;
  }

  if (step.route === 'partner') {
    return '/trade/new';
  }

  if (step.route === 'trade') {
    return isTradeView(path) ? path : null;
  }

  return step.route;
};

export const isTutorialStepBlockedByVault = (stepNumber, { hasVault, isUnlocked }) => {
  const stepRoute = getTutorialStaticRoute(stepNumber);
  if (stepRoute === '/vault/import') {
    return stepNumber !== TUTORIAL_STEP.VAULT_SETUP && !hasVault;
  }

  if (stepRoute === '/vault') {
    if (stepNumber === TUTORIAL_STEP.VAULT_UNLOCK) {
      return !hasVault;
    }

    return !hasVault || !isUnlocked;
  }

  return false;
};

export const isTutorialVaultDialogBlocking = (path, { hasVault, isUnlocked }) => (
  (path === '/vault' && (!hasVault || !isUnlocked))
  || (path === '/vault/import' && !hasVault)
);

export const getTutorialOfferContent = ({ resuming }) => (resuming
  ? {
    title: 'Continue the tutorial?',
    description: 'Pick up where you left off.'
  }
  : {});

export const getTutorialDriverConfig = () => ({
  animate: true,
  overlayColor: '#000',
  overlayOpacity: 0.55,
  stagePadding: 8,
  stageRadius: 8,
  popoverOffset: 12,
  smoothScroll: true,
  allowClose: true,
  allowKeyboardControl: true,
  overlayClickBehavior: 'none',
  waitForElement: 8000,
  showProgress: false,
  showButtons: ['next', 'previous', 'close'],
  nextBtnText: 'Next',
  prevBtnText: 'Back',
  doneBtnText: 'Finish',
  closeBtnLabel: 'Dismiss'
});

export const getTutorialStepDefinition = ({ stepNumber, resuming, progress, review = false }) => {
  const step = getStep(stepNumber);
  if (!step) {
    return null;
  }

  const isOffer = step.offer || step.choice;
  const offerContent = step.offer ? getTutorialOfferContent({ resuming }) : {};
  const showPrevious = step.step !== TUTORIAL_STEP.TRADE_SENT && !step.modal;
  const hasMatch = typeof document !== 'undefined' && !!document.querySelector('[data-tour="matches-card"]');
  const description = step.step === TUTORIAL_STEP.MATCHES_RESULTS
    ? (hasMatch
      ? 'Press <strong>Next</strong> to trade with the top match, or use <strong>Trade</strong> on another.'
      : 'Press <strong>Next</strong> to choose a partner.')
    : offerContent.description || step.description;

  return {
    element: step.target || step.selector,
    data: { step: step.step },
    title: offerContent.title || step.title,
    description,
    instruction: review ? undefined : step.instruction,
    showProgress: !isOffer,
    progressText: progress ? `Step ${progress}` : undefined,
    showButtons: showPrevious ? ['next', 'previous', 'close'] : ['next', 'close'],
    disableButtons: step.offer ? [] : undefined,
    nextBtnText: step.choice ? 'With vault' : step.offer ? (resuming ? 'Continue' : 'Start') : undefined,
    prevBtnText: step.choice ? 'Without vault' : step.offer ? 'Skip' : undefined,
    allowPageInteraction: step.allowPageInteraction,
    advanceOn: step.advanceOn,
    popoverClass: step.popoverClass,
    side: step.side || 'bottom',
    align: step.align || 'center'
  };
};

export const getTutorialStepNumbersForBranch = (branch) => {
  if (branch === 'vault') {
    return [...STEPS_WITH_VAULT, ...SHARED_STEPS];
  }

  if (branch === 'manual') {
    return [...STEPS_WITHOUT_VAULT, ...SHARED_STEPS];
  }

  return [...STEPS_WITH_VAULT, ...STEPS_WITHOUT_VAULT.slice(2), ...SHARED_STEPS];
};

export const getTutorialSkipStep = () => TUTORIAL_STEP_SKIPPED;
export const getTutorialCompletedStep = () => TUTORIAL_STEP_COMPLETED;
