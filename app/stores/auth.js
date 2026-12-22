let expirer = null;
let userChannel = null;
let activeUserId = null;

/**
 * Store your authentication state data.
 *
 * @type {StoreDefinition<"auth", {
 *   user: null | Object
 *   preferences: null | Object
 *   fromPath: null | string,
 *   password: null | string,
 *   passwordExpiry: null | Number
 * }>}
 */
export const useAuthStore = defineStore('auth', () => {
  const user = ref(null);
  const preferences = ref(null);
  const fromPath = ref(null);
  const password = ref(null);
  const passwordExpiry = ref(null);
  const notificationCount = ref(0);

  const isLoggedIn = computed(() => !!user.value);

  const me = computed(() => {
    if (!user.value) {
      return null;
    }

    const { User } = useORM();
    return new User(user.value);
  });

  const setPassword = (pwd, expiresIn) => {
    password.value = pwd || null;
    if (expirer) {
      clearTimeout(expirer);
      expirer = null;
    }

    // Reset persisted expiry metadata unless a new valid timeout is provided.
    passwordExpiry.value = null;

    if (typeof expiresIn === 'number' && Number.isFinite(expiresIn) && expiresIn > 0) {
      passwordExpiry.value = Date.now() + expiresIn;
      expirer = setTimeout(() => {
        password.value = null;
        passwordExpiry.value = null;
        expirer = null;
      }, expiresIn);
    }
  };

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
    const { User } = useORM();
    const collectionsStore = useCollectionsStore();

    const oldUser = user.value;
    const newUser = session?.user ?? null;
    activeUserId = newUser?.id ?? null;
    const gotLoggedIn = !oldUser && !!newUser;
    const gotLoggedOut = !!oldUser && !newUser;

    if (gotLoggedOut) {
      userChannel = null;
      supabase.removeAllChannels();
      setUser(null);
      setPreferences(null);
      setPassword(null);
      setNotificationCount(0);

      collectionsStore.reset();

      clearNuxtData(); // Remove personalized (or anonymous) cached data

      navigateTo(fromPath.value || '/');
    } else if (gotLoggedIn) {
      clearNuxtData(); // Remove personalized (or anonymous) cached data

      refreshUser(newUser.id).then(() => {
        collectionsStore.refresh();
        collectionsStore.subscribe();
      });
      subscribeUser(newUser.id);

      const userInstance = new User(newUser.id);
      userInstance.getPreferences().then((prefs) => {
        setPreferences(prefs);
      });

      navigateTo(fromPath.value || '/');
    } else if (newUser) {
      // Restored session, e.g. on page load: reload the profile so changes made on other devices are picked up
      refreshUser(newUser.id);
      subscribeUser(newUser.id);

      collectionsStore.refresh();
      collectionsStore.subscribe();
    }

    // Restore the password expiry timer
    if (password.value && passwordExpiry.value) {
      const expiresIn = passwordExpiry.value - Date.now();
      if (expiresIn > 0) {
        setPassword(password.value, expiresIn);
      } else {
        setPassword(null);
      }
    }
  };

  return {
    user,
    preferences,
    fromPath,
    password,
    passwordExpiry,
    notificationCount,
    isLoggedIn,
    me,
    setPassword,
    setUser,
    setPreferences,
    setFromPath,
    setPhotoUrl,
    setPublicKey,
    setNotificationCount,
    onAuthStateChange
  };
}, {
  persist: true
});
