import { FunctionsHttpError } from '@supabase/supabase-js';

/**
 * Resolves an error into a readable, user-facing message.
 *
 * @param {unknown} error - Error thrown or returned by an async operation.
 * @param {string} [fallback='Something went wrong. Please try again.'] - Fallback message.
 * @returns {Promise<string>}
 */
export const getErrorMessage = async (error, fallback = 'Something went wrong. Please try again.') => {
  const source = error instanceof FunctionsHttpError
    ? error
    : error?.cause instanceof FunctionsHttpError
      ? error.cause
      : null;

  if (source) {
    try {
      const payload = await source.context.json();
      if (payload?.error) {
        return String(payload.error);
      }
    } catch {
      // Fall back to the provided message when the response is not JSON.
    }

    return fallback;
  }

  if (typeof error === 'string' && error) {
    return error;
  }

  if (error instanceof Error && error.message) {
    return error.message;
  }

  return fallback;
};
