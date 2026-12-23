// TODO: Use ajv for validation

/**
 * Is numeric
 *
 * @param {any} value
 *
 * @returns {boolean}
 */
export const isNumeric = value => !!value && /^\d+$/.test(value);

/**
 * Is aspect ratio
 *
 * @param {string} value
 *
 * @returns {boolean}
 */
export const isAspectRatio = value => !!value && /^\d{1,4}:\d{1,4}$/.test(value);

/**
 * Is email
 *
 * @param {string} value
 *
 * @returns {boolean}
 */
export const isEmail = value => !!value && /^[^@]+@[^.]+\..{2,}$/.test(value);

/**
 * Is Steam ID 64
 * @see https://developer.valvesoftware.com/wiki/SteamID
 *
 * @param {string} value
 *
 * @returns {boolean}
 */
export const isSteamID64 = value => !!value && /^7656119\d{10}$/.test(value);

/**
 * Is url
 *
 * @param {string} value
 *
 * @returns {boolean}
 */
export const isUrl = value => !!value && /^https?:\/\/(www\.)?[-a-zA-Z0-9@:%._+~#=]{1,256}\.[a-zA-Z0-9()]{1,6}\b([-a-zA-Z0-9()@:%_+.~#?&//=]*)$/.test(value);

const PASSWORD_MIN_LENGTH = 8;

/** Maximum length of an optional password hint. */
export const PASSWORD_HINT_MAX_LENGTH = 120;

const COMMON_PASSWORDS = new Set([
  '12345678',
  '123456789',
  '1234567890',
  'abc12345',
  'admin123',
  'baseball1',
  'dragon123',
  'football1',
  'iloveyou1',
  'letmein1',
  'monkey123',
  'password',
  'password1',
  'password123',
  'princess1',
  'qwerty123',
  'qwertyuiop',
  'sunshine1',
  'trustno1',
  'welcome1'
]);

const isRepeatedPattern = value => /^(.+)\1+$/.test(value);

/**
 * Validates a new vault password. Longer passphrases are encouraged, but no character
 * composition rules are enforced.
 *
 * @param {string} value
 *
 * @returns {string|null} A validation message, or null when the password is accepted.
 */
export const getPasswordError = (value) => {
  if (!value || !value.trim()) {
    return 'Enter a password';
  }

  if (value.length < PASSWORD_MIN_LENGTH) {
    return `Use at least ${PASSWORD_MIN_LENGTH} characters`;
  }

  if (COMMON_PASSWORDS.has(value.toLowerCase())) {
    return 'This password is too common';
  }

  if (isRepeatedPattern(value)) {
    return 'Avoid repeating the same characters';
  }

  return null;
};

/**
 * Validates an optional password hint. When the password is known, the hint must not
 * contain it.
 *
 * @param {string} [value='']
 * @param {string} [password]
 *
 * @returns {string|null} A validation message, or null when the hint is accepted.
 */
export const getHintError = (value = '', password) => {
  const hint = typeof value === 'string' ? value.trim() : '';

  if (hint.length > PASSWORD_HINT_MAX_LENGTH) {
    return `Use at most ${PASSWORD_HINT_MAX_LENGTH} characters`;
  }

  if (password && hint.toLowerCase().includes(password.toLowerCase())) {
    return 'Your hint cannot contain your password';
  }

  return null;
};

/**
 * Estimates password strength for guidance only. The estimate is based on the character
 * pool and length, capped for common or repeated passwords.
 *
 * @param {string} [value='']
 *
 * @returns {{ score: number, label: string, color: string, percent: number }}
 */
export const getPasswordStrength = (value = '') => {
  if (!value) {
    return { score: 0, label: '', color: 'grey', percent: 0 };
  }

  let pool = 0;
  if (/[a-z]/.test(value)) {
    pool += 26;
  }
  if (/[A-Z]/.test(value)) {
    pool += 26;
  }
  if (/\d/.test(value)) {
    pool += 10;
  }
  if (/\s/.test(value)) {
    pool += 1;
  }
  if (/[^a-zA-Z0-9\s]/.test(value)) {
    pool += 33;
  }
  if (/[^\x20-\x7e]/.test(value)) {
    pool += 64;
  }

  let entropy = value.length * Math.log2(Math.max(pool, 2));
  if (COMMON_PASSWORDS.has(value.toLowerCase()) || isRepeatedPattern(value)) {
    entropy = Math.min(entropy, 20);
  }

  if (entropy < 45) {
    return { score: 1, label: 'Weak', color: 'error', percent: 20 };
  }

  if (entropy < 65) {
    return { score: 2, label: 'Fair', color: 'warning', percent: 45 };
  }

  if (entropy < 85) {
    return { score: 3, label: 'Good', color: 'success', percent: 70 };
  }

  return { score: 4, label: 'Strong', color: 'success', percent: 100 };
};
