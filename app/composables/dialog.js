/**
 * Imperative controller for an `<s-dialog ref="...">`.
 *
 * The dialog owns its open state, so nothing has to be registered in the
 * component: pass the template ref name and use `open`/`close`/`toggle`.
 *
 * @param {string} name Template ref name of the `<s-dialog>`.
 * @param {Object} [options={}]
 * @param {import('vue').MaybeRefOrGetter<boolean>} [options.autoOpen] Condition that opens the dialog, applied after mount.
 * @returns {{
 *   dialog: import('vue').Ref<import('vue').ComponentPublicInstance | undefined>,
 *   isOpen: import('vue').ComputedRef<boolean>,
 *   loading: import('vue').Ref<boolean>,
 *   open: () => void,
 *   close: () => void,
 *   toggle: () => void,
 *   onSubmit: (action: () => Promise<unknown>, messages?: { success?: string, error?: string }) => () => Promise<boolean>
 * }}
 */
export const useDialog = (name, { autoOpen } = {}) => {
  const dialog = useTemplateRef(name);
  const loading = ref(false);
  const snackbarStore = useSnackbarStore();

  const isOpen = computed(() => !!dialog.value?.isOpen);

  const open = () => dialog.value?.open();
  const close = () => dialog.value?.close();
  const toggle = () => dialog.value?.toggle();

  // The dialog only exists after mount; opening earlier would run Vuetify's
  // scroll strategy before the overlay root is rendered.
  if (autoOpen !== undefined) {
    const mounted = ref(false);

    onMounted(() => {
      mounted.value = true;
    });

    watch([() => dialog.value, () => toValue(autoOpen), mounted], ([instance, shouldOpen, isMounted]) => {
      if (!instance || !isMounted) {
        return;
      }

      if (shouldOpen) {
        instance.open();
      } else {
        instance.close();
      }
    }, { immediate: true });
  }

  /**
   * Wraps an async action as the dialog's submit handler: shows the loading
   * state, closes the dialog and reports success, or keeps it open and reports
   * the error. Returning `false` from the action aborts without closing.
   *
   * @param {() => Promise<unknown>} action
   * @param {{ success?: string, error?: string }} [messages]
   * @returns {() => Promise<boolean>}
   */
  const onSubmit = (action, { success, error = 'Something went wrong' } = {}) => async () => {
    loading.value = true;

    try {
      if (await action() === false) {
        return false;
      }

      if (success) {
        snackbarStore.set('success', success);
      }

      close();

      return true;
    } catch (err) {
      console.error(err);
      snackbarStore.set('error', error);

      return false;
    } finally {
      loading.value = false;
    }
  };

  return { dialog, isOpen, loading, open, close, toggle, onSubmit };
};
