import {
  MACRO_REGIONS,
  evaluateCopyRegion,
  expandRegionToken,
  formatRegionTokens,
  getRegionLabel,
  getRegionTokenOptions,
  getRegionWarning,
  normalizeRegionToken
} from '@@/supabase/functions/_helpers/region.js';

const regionHelpers = Object.freeze({
  MACRO_REGIONS,
  evaluateCopyRegion,
  expandRegionToken,
  formatRegionTokens,
  getRegionLabel,
  getRegionTokenOptions,
  getRegionWarning,
  normalizeRegionToken
});

/**
 * Shared Steam activation region helpers.
 *
 * @returns {Object} Region options, label, normalization, and compatibility helpers.
 */
export const useRegions = () => regionHelpers;
