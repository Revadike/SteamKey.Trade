import { getErrorMessage } from './errors.js';

/**
 * Resolves an error into a readable, user-facing message.
 *
 * @param {unknown} error - Error thrown or returned by an async operation.
 * @param {string} [fallback='Something went wrong while talking to GitHub'] - Fallback message.
 * @returns {Promise<string>}
 */
export const getGitHubErrorMessage = (error, fallback = 'Something went wrong while talking to GitHub') => getErrorMessage(error, fallback);

/**
 * Formats a GitHub hex label color into an inline CSS style readable on both themes.
 *
 * @param {string} color - Hex color without the leading `#`.
 * @returns {{ backgroundColor: string, borderColor: string, color: string }}
 */
export const getGitHubLabelStyle = (color) => {
  const hex = /^[0-9a-f]{6}$/i.test(color || '') ? color : '808080';
  return {
    backgroundColor: `#${hex}22`,
    borderColor: `#${hex}88`,
    color: `#${hex}`
  };
};
