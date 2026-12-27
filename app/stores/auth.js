let userChannel = null;
let activeUserId = null;

const LEGACY_PASSWORD_FIELDS = ['password', 'passwordExpiry'];

const clearLegacyPersistedPassword = () => {
  if (typeof localStorage === 'undefined') {
    return;
  }

  try {
    const stored = localStorage.getItem('auth');
    if (!stored) {
      return;
    }

    const state = JSON.parse(stored);
    if (!state || typeof state !== 'object' || !LEGACY_PASSWORD_FIELDS.some(field => field in state)) {
      return;
    }

    for (const field of LEGACY_PASSWORD_FIELDS) {
      delete state[field];
    }

    localStorage.setItem('auth', JSON.stringify(state));
  } catch (error) {
    console.warn('Failed to remove legacy vault password from storage:', error);
  }
};

/**
 * Store your authentication state data.
 *
 * @type {StoreDefinition<"auth", {
 *   user: null | Object
 *   preferences: null | Object
 *   fromPath: null | string,
 *   notificationCount: number
 * }>}
 */
export const useAuthStore = defineStore('auth', () => {
  clearLegacyPersistedPassword();

  const user = ref(null);
  const preferences = ref(null);
  const preferencesLoaded = ref(false);
  const fromPath = ref(null);
  const notificationCount = ref(0);

  const { lock, restore } = useVaultSecurity();

  const isLoggedIn = computed(() => !!user.value);

  const me = computed(() => {
    if (!user.value) {
      return null;
    }

    const { User } = useORM();
    return new User(user.value);
  });

  const setUser = (userData) => {
    user.value = userData;
  };

  const setPreferences = (preferencesData) => {
    preferences.value = preferencesData;
  };

  const setFromPath = (path) => {
    if (path?.startsWith('/login') || path?.startsWith('/logout')) {
      return;
    }

    fromPath.value = (typeof path === 'string' && path) || null;
  };

  const setPhotoUrl = (url) => {
    if (user.value) {
      user.value.avatar = url;
    }
  };

  const setPublicKey = (publicKey) => {
    if (user.value) {
      user.value.publicKey = publicKey;
    }
  };

  const setNotificationCount = (count) => {
    notificationCount.value = count;
  };

  const refreshUser = async (userId) => {
    const { User } = useORM();

    try {
      const userInstance = new User(userId);
      await userInstance.load();

      if (activeUserId !== userId) {
        return;
      }

      setUser(userInstance.toObject());
    } catch (error) {
      console.error('Error loading user:', error);
    }
  };

  const refreshPreferences = async (userId) => {
    const { User } = useORM();

    try {
      const prefs = await new User(userId).getPreferences();
      if (activeUserId === userId) {
        setPreferences(prefs);
      }
    } catch (error) {
      console.error('Error loading preferences:', error);
    } finally {
      if (activeUserId === userId) {
        preferencesLoaded.value = true;
      }
    }
  };

  const subscribeUser = (userId) => {
    if (userChannel) {
      return;
    }

    const supabase = useSupabaseClient();
    const { User } = useORM();

    userChannel = supabase
      .channel(`user-${userId}`)
      .on('postgres_changes', {
        event: 'UPDATE',
        schema: 'public',
        table: User.table,
        filter: `${User.fields.id}=eq.${userId}`
      }, (payload) => {
        if (user.value?.id === userId) {
          setUser({ ...user.value, ...User.fromDB(payload.new) });
        }
      })
      .subscribe();
  };

  const onAuthStateChange = (authEvent, session) => {
    const supabase = useSupabaseClient();
    const collectionsStore = useCollectionsStore();

    const oldUser = user.value;
    const newUser = session?.user ?? null;
    activeUserId = newUser?.id ?? null;
    const gotLoggedIn = !oldUser && !!newUser;
    const gotLoggedOut = !!oldUser && !newUser;
    const gotSwitchedUser = !!oldUser && !!newUser && oldUser.id !== newUser.id;

    if (gotLoggedOut || gotSwitchedUser) {
      userChannel = null;
      supabase.removeAllChannels();
      setUser(null);
      setPreferences(null);
      preferencesLoaded.value = false;
      setNotificationCount(0);
      lock();

      collectionsStore.reset();

      clearNuxtData(); // Remove personalized (or anonymous) cached data
    }

    if (gotLoggedIn) {
      clearNuxtData(); // Remove personalized (or anonymous) cached data
    }

    if (gotLoggedIn || gotSwitchedUser) {
      refreshUser(newUser.id).then(() => {
        collectionsStore.refresh();
        collectionsStore.subscribe();
      });
      subscribeUser(newUser.id);

      refreshPreferences(newUser.id);

      restore(newUser.id).catch(error => console.error('Error restoring vault key:', error));

      navigateTo(fromPath.value || '/');
    } else if (gotLoggedOut) {
      navigateTo(fromPath.value || '/');
    } else if (newUser && authEvent === 'INITIAL_SESSION') {
      // Restored session on page load: reload the profile so changes made on other devices are picked up.
      // Supabase re-emits SIGNED_IN when a tab becomes visible again; ignore repeats so they don't churn auth state.
      refreshUser(newUser.id);
      subscribeUser(newUser.id);

      if (!preferencesLoaded.value) {
        refreshPreferences(newUser.id);
      }

      collectionsStore.refresh();
      collectionsStore.subscribe();

      restore(newUser.id).catch(error => console.error('Error restoring vault key:', error));
    }
  };

  return {
    user,
    preferences,
    preferencesLoaded,
    fromPath,
    notificationCount,
    isLoggedIn,
    me,
    setUser,
    setPreferences,
    setFromPath,
    setPhotoUrl,
    setPublicKey,
    setNotificationCount,
    onAuthStateChange
  };
}, {
  persist: {
    pick: ['user', 'preferences', 'fromPath', 'notificationCount']
  }
});
