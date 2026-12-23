import {
  clearVaultKey,
  credentialFingerprint,
  decryptCredential,
  encryptCredential,
  generateKeyPair,
  importPrivateKey,
  loadVaultKey,
  privateDecrypt,
  publicEncrypt,
  storeVaultKey
} from '~/assets/js/crypto';
import { getHintError, getPasswordError } from '~/assets/js/validate';

const UNLOCK_DURATION = 60 * 60 * 1000;
const MASKED_VALUE = '********';

// Shared across every component so the unlocked state stays in sync.
const isUnlocked = ref(false);
const unlockExpiry = ref(null);
// Raw private key kept only in memory while unlocked in this page session so the
// password can be changed without asking for the current one again. Never persisted.
const unlockedPrivateKey = shallowRef(null);

let unlockedKey = null;
let unlockedUserId = null;
let unlockedFingerprint = null;
let expiryTimer = null;
// Incremented on every lock so in-flight async work can be discarded.
let stateGeneration = 0;

const getAuthStore = () => useAuthStore();

const setError = (message) => {
  useSnackbarStore().set('error', message);
};

const fetchCredential = (userId) => {
  const { User } = useORM();
  return new User(userId).getCredential();
};

const normalizeHint = hint => (typeof hint === 'string' ? hint.trim() : '');

const clearExpiryTimer = () => {
  if (expiryTimer) {
    clearTimeout(expiryTimer);
    expiryTimer = null;
  }
};

const vaultChannel = typeof window !== 'undefined' && typeof BroadcastChannel !== 'undefined'
  ? new BroadcastChannel('steamkey-trade-vault')
  : null;

const lockLocal = () => {
  stateGeneration += 1;
  unlockedKey = null;
  unlockedUserId = null;
  unlockedFingerprint = null;
  unlockedPrivateKey.value = null;
  unlockExpiry.value = null;
  clearExpiryTimer();
  isUnlocked.value = false;
};

const lockIfExpired = () => {
  if (!unlockExpiry.value || unlockExpiry.value > Date.now()) {
    return false;
  }

  lockLocal();
  clearVaultKey();
  vaultChannel?.postMessage({ type: 'lock' });
  return true;
};

if (typeof window !== 'undefined') {
  document.addEventListener('visibilitychange', lockIfExpired);
  window.addEventListener('focus', lockIfExpired);
}

vaultChannel?.addEventListener('message', ({ data }) => {
  if (data?.type === 'lock') {
    lockLocal();
  } else if (data?.type === 'credential-updated' && unlockedUserId && data.userId === unlockedUserId) {
    unlockedFingerprint = data.fingerprint;
  }
});

/**
 * Vault unlock state and credential operations.
 *
 * The raw vault password is never stored. Unlocking decrypts the stored private key
 * into a non-extractable CryptoKey kept in memory, optionally remembered in IndexedDB
 * for the chosen duration. All state is shared across components.
 */
export const useVaultSecurity = () => {
  const scheduleExpiry = (expiresAt) => {
    clearExpiryTimer();

    if (!expiresAt) {
      return;
    }

    const remaining = expiresAt - Date.now();
    if (remaining <= 0) {
      lock();
      return;
    }

    // setTimeout clamps delays to a signed 32-bit integer.
    expiryTimer = setTimeout(() => {
      expiryTimer = null;

      if (!unlockExpiry.value) {
        return;
      }

      if (unlockExpiry.value <= Date.now()) {
        lock();
      } else {
        scheduleExpiry(unlockExpiry.value);
      }
    }, Math.min(remaining, 2 ** 31 - 1));
  };

  const setUnlocked = (userId, key, expiresAt, privateKey = null, fingerprint = null) => {
    unlockedKey = key;
    unlockedUserId = userId;
    unlockedFingerprint = fingerprint;
    unlockedPrivateKey.value = privateKey;
    unlockExpiry.value = expiresAt || null;
    isUnlocked.value = true;
    scheduleExpiry(expiresAt);
  };

  /**
   * Locks the vault and removes every locally remembered key (memory and IndexedDB).
   * @returns {Promise<void>}
   */
  const lock = async () => {
    lockLocal();
    await clearVaultKey();
    vaultChannel?.postMessage({ type: 'lock' });
  };

  /**
   * Whether changing the password requires entering the current one. That is the case
   * when the vault is locked or was unlocked from the remembered key after a reload,
   * where the unwrapped key material is not available in memory.
   * @returns {ComputedRef<boolean>}
   */
  const requiresCurrentPasswordForChange = computed(() => (
    (unlockExpiry.value !== null && unlockExpiry.value <= Date.now())
    || !(isUnlocked.value && unlockedPrivateKey.value)
  ));

  /**
   * Decrypts the stored private key with the password and keeps the non-extractable
   * CryptoKey in memory for the selected duration.
   * @param {string} password - The vault password.
   * @param {{ expiresIn?: number|null }} [options] - Milliseconds until automatic lock; null to stay unlocked.
   * @returns {Promise<boolean>} Whether the password was correct.
   */
  const unlock = async (password, { expiresIn = UNLOCK_DURATION } = {}) => {
    const userId = getAuthStore().user?.id;
    if (!userId) {
      throw new Error('User is not logged in');
    }

    if (unlockedUserId && unlockedUserId !== userId) {
      await lock();
    }

    const generation = stateGeneration;
    const credential = await fetchCredential(userId);
    if (generation !== stateGeneration || !credential) {
      return false;
    }

    let key;
    let privateKey;
    try {
      privateKey = await decryptCredential(credential, password);
      key = await importPrivateKey(privateKey);
    } catch {
      return false;
    }

    const fingerprint = await credentialFingerprint(credential);
    if (generation !== stateGeneration) {
      return false;
    }

    const expiresAt = typeof expiresIn === 'number' && expiresIn > 0 ? Date.now() + expiresIn : null;
    setUnlocked(userId, key, expiresAt, privateKey, fingerprint);
    await storeVaultKey(userId, key, expiresAt, fingerprint);

    if (generation !== stateGeneration) {
      await clearVaultKey(userId);
      return false;
    }

    return true;
  };

  /**
   * Restores a remembered vault key for the user, unless its credential has changed.
   * @param {string} userId
   * @returns {Promise<boolean>} Whether the vault was unlocked.
   */
  const restore = async (userId) => {
    if (!userId) {
      return false;
    }

    if (lockIfExpired()) {
      return false;
    }

    if (isUnlocked.value && unlockedUserId === userId) {
      return true;
    }

    if (unlockedUserId && unlockedUserId !== userId) {
      await lock();
    }

    const generation = stateGeneration;
    const record = await loadVaultKey(userId);
    if (generation !== stateGeneration || !record?.key) {
      return false;
    }

    let credential = null;
    let credentialUnavailable = false;
    if (record.fingerprint) {
      try {
        credential = await fetchCredential(userId);
      } catch (error) {
        console.error(error);
        credentialUnavailable = true;
      }
    }

    if (generation !== stateGeneration) {
      return false;
    }

    if (credentialUnavailable) {
      return false;
    }

    if (!credential?.encryptedData) {
      await clearVaultKey(userId);
      return false;
    }

    const fingerprint = await credentialFingerprint(credential);
    if (generation !== stateGeneration) {
      return false;
    }

    if (isUnlocked.value) {
      return unlockedUserId === userId;
    }

    if (record.fingerprint !== fingerprint) {
      await clearVaultKey(userId);
      return false;
    }

    setUnlocked(userId, record.key, record.expiresAt, null, record.fingerprint);
    return true;
  };

  /**
   * Creates the vault key pair and stores the wrapped private key (version 2, unique salt).
   * @param {string} password
   * @param {string} [hint='']
   * @returns {Promise<boolean>}
   */
  const setup = async (password, hint = '') => {
    const authStore = getAuthStore();
    const userId = authStore.user?.id;

    if (!authStore.isLoggedIn || !userId) {
      throw new Error('User is not logged in');
    }

    if (authStore.user?.publicKey) {
      setError('Your vault is already set up');
      return false;
    }

    const passwordError = getPasswordError(password);
    if (passwordError) {
      setError(passwordError);
      return false;
    }

    const normalizedHint = normalizeHint(hint);
    const hintError = getHintError(normalizedHint, password);
    if (hintError) {
      setError(hintError);
      return false;
    }

    const { User } = useORM();
    const generation = stateGeneration;

    try {
      const { publicKey, privateKey } = await generateKeyPair();
      const encrypted = await encryptCredential(privateKey, password);

      const user = new User(userId);
      user.publicKey = publicKey;
      await user.save();

      try {
        await user.createCredential({
          encryptedData: encrypted.encryptedData,
          iv: encrypted.iv,
          version: encrypted.version,
          salt: encrypted.salt,
          hint: normalizedHint || null
        });
      } catch (error) {
        user.publicKey = null;
        try {
          await user.save();
        } catch (rollbackError) {
          console.error(rollbackError);
        }

        throw error;
      }

      if (generation !== stateGeneration || getAuthStore().user?.id !== userId) {
        return false;
      }

      authStore.setPublicKey(publicKey);

      const key = await importPrivateKey(privateKey);
      const fingerprint = await credentialFingerprint(encrypted);
      const expiresAt = Date.now() + UNLOCK_DURATION;
      setUnlocked(userId, key, expiresAt, privateKey, fingerprint);
      await storeVaultKey(userId, key, expiresAt, fingerprint);

      if (generation !== stateGeneration || getAuthStore().user?.id !== userId) {
        await clearVaultKey(userId);
        return false;
      }

      useSnackbarStore().set('success', 'Your vault has been set up successfully.');
      return true;
    } catch (error) {
      console.error(error);
      setError('Something went wrong while setting up your vault.');
      return false;
    }
  };

  /**
   * Re-wraps the existing vault private key with a new password and unique salt.
   * Vault entries and the public key are left untouched. While the vault is unlocked
   * in this page session the current password is not needed.
   * @param {string} newPassword
   * @param {string} [currentPassword] - Only required when the vault is locked or was restored from the remembered key.
   * @param {string} [hint] - Provide to also update the hint; omit to keep it.
   * @returns {Promise<boolean>}
   */
  const changePassword = async (newPassword, currentPassword, hint) => {
    const authStore = getAuthStore();
    const userId = authStore.user?.id;

    if (!userId) {
      throw new Error('User is not logged in');
    }

    lockIfExpired();

    const passwordError = getPasswordError(newPassword);
    if (passwordError) {
      setError(passwordError);
      return false;
    }

    let normalizedHint;
    if (hint !== undefined) {
      normalizedHint = normalizeHint(hint);
      const hintError = getHintError(normalizedHint, newPassword);
      if (hintError) {
        setError(hintError);
        return false;
      }
    }

    let privateKey;
    let credential;
    if (isUnlocked.value && unlockedUserId === userId && unlockedPrivateKey.value) {
      try {
        credential = await fetchCredential(userId);
      } catch (error) {
        console.error(error);
        setError('Could not verify your vault. Please try again.');
        return false;
      }

      if (!credential) {
        setError('No vault is set up for this account');
        return false;
      }

      const fingerprint = await credentialFingerprint(credential);
      if (fingerprint !== unlockedFingerprint) {
        setError('Your vault was changed in another session. Lock and unlock your vault, then try again.');
        return false;
      }

      privateKey = unlockedPrivateKey.value;
    } else {
      if (!currentPassword) {
        setError('Enter your current password');
        return false;
      }

      credential = await fetchCredential(userId);
      if (!credential) {
        setError('No vault is set up for this account');
        return false;
      }

      try {
        privateKey = await decryptCredential(credential, currentPassword);
        await importPrivateKey(privateKey);
      } catch {
        setError('Current password is incorrect');
        return false;
      }
    }

    if (normalizedHint === undefined) {
      const hintError = getHintError(credential.hint || '', newPassword);
      if (hintError) {
        setError(hintError);
        return false;
      }
    }

    const encrypted = await encryptCredential(privateKey, newPassword);
    const updates = {
      encryptedData: encrypted.encryptedData,
      iv: encrypted.iv,
      version: encrypted.version,
      salt: encrypted.salt
    };

    if (normalizedHint !== undefined) {
      updates.hint = normalizedHint || null;
    }

    const { User } = useORM();
    await new User(userId).updateCredential(updates);

    const fingerprint = await credentialFingerprint(encrypted);
    if (isUnlocked.value && unlockedUserId === userId) {
      unlockedFingerprint = fingerprint;
      await storeVaultKey(userId, unlockedKey, unlockExpiry.value, fingerprint);
    } else {
      await clearVaultKey(userId);
    }

    vaultChannel?.postMessage({ type: 'credential-updated', userId, fingerprint });

    useSnackbarStore().set('success', 'Your vault password has been changed.');
    return true;
  };

  /**
   * Fetches the optional password hint for the current user.
   * @returns {Promise<string|null>}
   */
  const getHint = async () => {
    const userId = getAuthStore().user?.id;
    if (!userId) {
      return null;
    }

    const credential = await fetchCredential(userId);
    return credential?.hint || null;
  };

  /**
   * Updates or clears the optional password hint. Requires an unlocked vault or the
   * current password and only touches the hint column.
   * @param {string} hint
   * @param {string} [currentPassword]
   * @returns {Promise<boolean>}
   */
  const updateHint = async (hint, currentPassword) => {
    const authStore = getAuthStore();
    const userId = authStore.user?.id;

    if (!userId) {
      throw new Error('User is not logged in');
    }

    lockIfExpired();

    const normalizedHint = normalizeHint(hint);
    const hintError = getHintError(normalizedHint);
    if (hintError) {
      setError(hintError);
      return false;
    }

    if (!isUnlocked.value || unlockedUserId !== userId) {
      if (!currentPassword) {
        setError('Enter your current password to edit the hint');
        return false;
      }

      const credential = await fetchCredential(userId);
      if (!credential) {
        setError('No vault is set up for this account');
        return false;
      }

      try {
        await importPrivateKey(await decryptCredential(credential, currentPassword));
      } catch {
        setError('Current password is incorrect');
        return false;
      }

      const hintPasswordError = getHintError(normalizedHint, currentPassword);
      if (hintPasswordError) {
        setError(hintPasswordError);
        return false;
      }
    }

    const { User } = useORM();
    await new User(userId).updateCredential({ hint: normalizedHint || null });

    return true;
  };

  /**
   * Encrypts a vault value with the user's public key.
   * @param {string} payload
   * @param {string} [publicKey]
   * @returns {Promise<string>}
   */
  const encrypt = (payload, publicKey = getAuthStore().user?.publicKey) => {
    if (!publicKey) {
      throw new Error('No vault public key available');
    }

    return publicEncrypt(payload, publicKey);
  };

  /**
   * Decrypts a vault value while the vault is unlocked, or returns a masked placeholder.
   * @param {string} payload
   * @returns {Promise<string>}
   */
  const decrypt = async (payload) => {
    lockIfExpired();

    if (!unlockedKey) {
      return MASKED_VALUE;
    }

    try {
      const value = await privateDecrypt(payload, unlockedKey);
      return isUnlocked.value && unlockedKey ? value : MASKED_VALUE;
    } catch (error) {
      console.error(error);
      setError('Something went wrong while decrypting your vault.');
    }
  };

  return {
    isUnlocked,
    unlockExpiry,
    requiresCurrentPasswordForChange,
    maskedValue: MASKED_VALUE,
    unlock,
    restore,
    lock,
    setup,
    changePassword,
    getHint,
    updateHint,
    encrypt,
    decrypt
  };
};
