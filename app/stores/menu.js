/**
 * Store for navigation menu UI state.
 */
export const useMenuStore = defineStore('menu', () => {
  const collectionsExpanded = ref(true);

  return {
    collectionsExpanded
  };
}, {
  persist: true
});
