const PBKDF2_ITERATIONS = 600000;
const KEY_LENGTH = 256;
const GCM_TAG_LENGTH = 16;

const encoder = new TextEncoder();
const decoder = new TextDecoder();

/**
 * Generate a cryptographically random 128-bit salt encoded as lowercase hex.
 * @returns {string}
 */
const generateSalt = () => arrayBufferToHex(crypto.getRandomValues(new Uint8Array(16)));

/**
 * Decrypts a credential that was encrypted using the legacy fixed-salt PBKDF2/AES-CBC format.
 * @param {Object} message - An object containing the IV (Initialization Vector) and the encrypted message.
 * @param {string} message.iv - The initialization vector.
 * @param {string} message.encryptedData - The encrypted message.
 * @param {string} key - The password used for decryption.
 * @returns {Promise<string>} The decrypted credential.
 */
const decryptLegacy = async ({ iv, encryptedData }, key) => {
  const derivedKey = await crypto.subtle.importKey('raw', encoder.encode(key), 'PBKDF2', false, ['deriveKey']);
  // Legacy credentials used a fixed salt and 100k PBKDF2 iterations.
  const derivedKeyMaterial = await crypto.subtle.deriveKey(
    { name: 'PBKDF2', salt: new Uint8Array([1, 2, 3, 4, 5, 6, 7, 8]), iterations: 100000, hash: 'SHA-256' },
    derivedKey,
    { name: 'AES-CBC', length: KEY_LENGTH },
    true,
    ['encrypt', 'decrypt']
  );
  const derivedIV = hexToBytes(iv);
  const decryptedBuffer = await crypto.subtle.decrypt({ name: 'AES-CBC', iv: derivedIV }, derivedKeyMaterial, hexToBytes(encryptedData));
  return decoder.decode(decryptedBuffer);
};

/**
 * Derives an AES key from a secret using PBKDF2-SHA256.
 * @param {string} secret - The password to derive from.
 * @param {string} salt - The salt as lowercase hex.
 * @param {number} iterations - The PBKDF2 iteration count.
 * @param {Object} algorithm - The WebCrypto key algorithm.
 * @param {string[]} usages - The key usages to allow.
 * @returns {Promise<CryptoKey>} The derived key.
 */
const deriveKey = async (secret, salt, iterations, algorithm, usages) => {
  const baseKey = await crypto.subtle.importKey('raw', encoder.encode(secret), 'PBKDF2', false, ['deriveKey']);
  return crypto.subtle.deriveKey(
    { name: 'PBKDF2', salt: hexToBytes(salt), iterations, hash: 'SHA-256' },
    baseKey,
    algorithm,
    false,
    usages
  );
};

/**
 * Encrypts a message using PBKDF2-SHA256 (600k iterations) and authenticated AES-256-GCM.
 * @param {string} data - The message to be encrypted.
 * @param {string} key - The password used for encryption.
 * @param {string} [salt] - 128-bit salt as 32 hex characters.
 * @returns {Promise<Object>} The IV, encrypted data and salt.
 */
const encryptV2 = async (data, key, salt = generateSalt()) => {
  if (!/^[0-9a-f]{32}$/.test(salt)) {
    throw new Error('Invalid salt');
  }

  const derivedKeyMaterial = await deriveKey(key, salt, PBKDF2_ITERATIONS, { name: 'AES-GCM', length: KEY_LENGTH }, ['encrypt']);
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const encryptedBuffer = await crypto.subtle.encrypt({ name: 'AES-GCM', iv, tagLength: GCM_TAG_LENGTH * 8 }, derivedKeyMaterial, encoder.encode(data));
  return {
    iv: arrayBufferToHex(iv),
    encryptedData: arrayBufferToHex(encryptedBuffer),
    salt
  };
};

/**
 * Decrypts a message that was encrypted using AES-256-GCM with a per-user salt.
 * @param {Object} message - The encrypted credential.
 * @param {string} message.iv - The 96-bit initialization vector.
 * @param {string} message.encryptedData - The ciphertext with appended authentication tag.
 * @param {string} message.salt - The 128-bit salt as 32 hex characters.
 * @param {string} key - The password used for decryption.
 * @returns {Promise<string>} The decrypted message.
 */
const decryptV2 = async ({ iv, encryptedData, salt }, key) => {
  if (!/^[0-9a-f]{32}$/.test(salt)) {
    throw new Error('Invalid salt');
  }

  if (!/^[0-9a-f]{24}$/.test(iv)) {
    throw new Error('Invalid IV');
  }

  if (!/^[0-9a-f]+$/.test(encryptedData) || encryptedData.length % 2 !== 0 || encryptedData.length <= GCM_TAG_LENGTH * 2) {
    throw new Error('Invalid ciphertext');
  }

  const derivedKeyMaterial = await deriveKey(key, salt, PBKDF2_ITERATIONS, { name: 'AES-GCM', length: KEY_LENGTH }, ['decrypt']);
  const decryptedBuffer = await crypto.subtle.decrypt(
    { name: 'AES-GCM', iv: hexToBytes(iv), tagLength: GCM_TAG_LENGTH * 8 },
    derivedKeyMaterial,
    hexToBytes(encryptedData)
  );
  return decoder.decode(decryptedBuffer);
};

/**
 * Encrypts a credential with the current format (version 2, unique salt).
 * @param {string} data - The plaintext credential.
 * @param {string} password - The vault password.
 * @param {string} [salt] - Optional salt, generated when omitted.
 * @returns {Promise<Object>} The versioned credential fields.
 */
export const encryptCredential = async (data, password, salt = generateSalt()) => ({
  version: 2,
  ...(await encryptV2(data, password, salt))
});

/**
 * Decrypts a stored credential, routing legacy records (version 1 / no salt) to the legacy scheme.
 * @param {Object} message - The stored credential.
 * @param {string} password - The vault password.
 * @returns {Promise<string>} The decrypted credential.
 */
export const decryptCredential = async ({ iv, encryptedData, version, salt }, password) => {
  if (version >= 2 || salt) {
    return decryptV2({ iv, encryptedData, salt }, password);
  }

  return decryptLegacy({ iv, encryptedData }, password);
};

/**
 * Computes a stable fingerprint of a stored credential so remembered unlock keys
 * can be invalidated when the credential (e.g. password) changes elsewhere.
 * @param {Object} credential - The stored credential fields.
 * @param {string} [credential.iv] - The initialization vector.
 * @param {string} [credential.encryptedData] - The encrypted credential.
 * @param {number} [credential.version] - The wrapping format version.
 * @param {string|null} [credential.salt] - The per-user salt.
 * @returns {Promise<string>} The SHA-256 fingerprint as hex.
 */
export const credentialFingerprint = async ({ iv, encryptedData, version = 1, salt = null }) => {
  const payload = `${version}\n${salt ?? ''}\n${iv}\n${encryptedData}`;
  const digest = await crypto.subtle.digest('SHA-256', encoder.encode(payload));
  return arrayBufferToHex(digest);
};

/**
 * Generate key pair for asymmetric encryption.
 * @returns {Promise<Object>} An object containing the public and private keys.
 */
export const generateKeyPair = async () => {
  const keyPair = await crypto.subtle.generateKey(
    {
      name: 'RSA-OAEP',
      modulusLength: 4096,
      publicExponent: new Uint8Array([0x01, 0x00, 0x01]),
      hash: { name: 'SHA-256' }
    },
    true,
    ['encrypt', 'decrypt']
  );

  // Convert CryptoKey objects to hex strings
  const publicKey = await crypto.subtle.exportKey('spki', keyPair.publicKey);
  const privateKey = await crypto.subtle.exportKey('pkcs8', keyPair.privateKey);

  return {
    publicKey: arrayBufferToHex(publicKey),
    privateKey: arrayBufferToHex(privateKey)
  };
};

/**
 * Encrypts a message using asymmetric encryption.
 * @param {string} data - The message to be encrypted.
 * @param {string} publicKey - The public key used for encryption.
 * @returns {Promise<string>} The encrypted message.
 */
export const publicEncrypt = async (data, publicKey) => {
  const publicKeyObj = await crypto.subtle.importKey(
    'spki',
    hexToArrayBuffer(publicKey),
    { name: 'RSA-OAEP', hash: { name: 'SHA-256' } },
    false,
    ['encrypt']
  );

  const encryptedBuffer = await crypto.subtle.encrypt(
    { name: 'RSA-OAEP' },
    publicKeyObj,
    encoder.encode(data)
  );

  return arrayBufferToHex(encryptedBuffer);
};

/**
 * Imports a hex-encoded PKCS#8 private key as a non-extractable CryptoKey.
 * @param {string} privateKey - The hex-encoded private key.
 * @returns {Promise<CryptoKey>} The non-extractable private key.
 */
export const importPrivateKey = async (privateKey) => {
  if (typeof privateKey !== 'string' || !/^[0-9a-f]+$/i.test(privateKey) || privateKey.length % 2 !== 0) {
    throw new Error('Invalid private key');
  }

  return crypto.subtle.importKey(
    'pkcs8',
    hexToArrayBuffer(privateKey),
    { name: 'RSA-OAEP', hash: { name: 'SHA-256' } },
    false,
    ['decrypt']
  );
};

/**
 * Decrypts a message that was encrypted using asymmetric encryption.
 * @param {string} encryptedData - The encrypted message.
 * @param {string|CryptoKey} privateKey - The private key used for decryption, as hex or an imported CryptoKey.
 * @returns {Promise<string>} The decrypted message.
 */
export const privateDecrypt = async (encryptedData, privateKey) => {
  const privateKeyObj = typeof privateKey === 'string' ? await importPrivateKey(privateKey) : privateKey;

  const encryptedBuffer = await crypto.subtle.decrypt(
    { name: 'RSA-OAEP' },
    privateKeyObj,
    hexToArrayBuffer(encryptedData)
  );

  return decoder.decode(encryptedBuffer);
};

/**
 * Wraps an IndexedDB request in a promise.
 * @param {IDBRequest} request
 * @returns {Promise<*>}
 */
const requestToPromise = request => new Promise((resolve, reject) => {
  request.onsuccess = () => resolve(request.result);
  request.onerror = () => reject(request.error);
});

/**
 * Runs an operation against the vault key store and closes the database afterward.
 * @param {IDBTransactionMode} mode - The transaction mode.
 * @param {(store: IDBObjectStore) => Promise<*>} action - The request to execute.
 * @returns {Promise<*>}
 */
const runKeyRequest = async (mode, action) => {
  if (typeof indexedDB === 'undefined') {
    return null;
  }

  const db = await new Promise((resolve, reject) => {
    const request = indexedDB.open('steamkey-trade-vault', 1);
    request.onupgradeneeded = () => request.result.createObjectStore('keys', { keyPath: 'userId' });
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });

  try {
    const store = db.transaction('keys', mode).objectStore('keys');
    return await action(store);
  } finally {
    db.close();
  }
};

/**
 * Persists a non-extractable vault key in IndexedDB, bound to the user and optional expiry.
 * @param {string} userId - The owner of the key.
 * @param {CryptoKey} key - The non-extractable private key.
 * @param {number|null} [expiresAt] - Absolute expiry timestamp, or null for no expiry.
 * @param {string|null} [fingerprint] - Fingerprint of the credential the key was unwrapped from.
 * @returns {Promise<void>}
 */
export const storeVaultKey = async (userId, key, expiresAt = null, fingerprint = null) => {
  try {
    await runKeyRequest('readwrite', store => requestToPromise(store.put({ userId, key, expiresAt, fingerprint })));
  } catch (error) {
    console.warn('Unable to persist vault key:', error);
  }
};

/**
 * Loads a persisted vault key if it belongs to the user and has not expired.
 * @param {string} userId - The owner of the key.
 * @returns {Promise<{ key: CryptoKey, expiresAt: number|null, fingerprint: string|null }|null>}
 */
export const loadVaultKey = async (userId) => {
  try {
    const record = await runKeyRequest('readonly', store => requestToPromise(store.get(userId)));
    if (!record?.key) {
      return null;
    }

    if (record.expiresAt && record.expiresAt <= Date.now()) {
      await clearVaultKey(userId);
      return null;
    }

    return { key: record.key, expiresAt: record.expiresAt ?? null, fingerprint: record.fingerprint ?? null };
  } catch (error) {
    console.warn('Unable to restore vault key:', error);
    return null;
  }
};

/**
 * Deletes the persisted vault key for a user, or all persisted keys when no user is given.
 * @param {string} [userId] - The owner of the key.
 * @returns {Promise<void>}
 */
export const clearVaultKey = async (userId) => {
  try {
    await runKeyRequest('readwrite', store => requestToPromise(userId ? store.delete(userId) : store.clear()));
  } catch (error) {
    console.warn('Unable to clear vault key:', error);
  }
};

/**
 * Convert ArrayBuffer to hex string.
 * @param {ArrayBuffer|Uint8Array} buffer - The buffer to be converted.
 * @returns {string} The hex string.
 */
const arrayBufferToHex = (buffer) => {
  const byteArray = new Uint8Array(buffer);
  return Array.from(byteArray, byte => byte.toString(16).padStart(2, '0')).join('');
};

/**
 * Convert hex string to Uint8Array.
 * @param {string} hex - The hex string to be converted.
 * @returns {Uint8Array} The resulting bytes.
 */
const hexToBytes = (hex) => {
  const bytes = new Uint8Array(hex.match(/[\da-f]{2}/gi).map(h => parseInt(h, 16)));
  return bytes;
};

/**
 * Convert hex string to ArrayBuffer.
 * @param {string} hex - The hex string to be converted.
 * @returns {ArrayBuffer} The resulting ArrayBuffer.
 */
const hexToArrayBuffer = hex => hexToBytes(hex).buffer;
