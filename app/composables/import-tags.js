// Barter tag IDs that name a region lock; OTHER means no specific region.
const REGION_TAGS = Object.freeze({
  26: 'OTHER',
  27: 'RU',
  28: 'CIS',
  29: 'SA',
  30: 'SEA',
  31: 'TR',
  34: 'NA',
  35: 'EU',
  346: 'OTHER',
  364: 'PL',
  376: 'ROW',
  387: 'DE',
  398: 'IN',
  479: 'CN',
  534: 'MENA',
  624: 'JP'
});

// Barter tags that name an activation deadline (the deadline is in `extras`).
const EXPIRY_TAGS = [347, 402];

// Barter tags that carry a Steam package ID in `extras`; subID takes precedence over combined.
const PACKAGE_ID_TAGS = [336, 475];
const SUBID_TAG = 475;
const EDITION_TAGS = [1, 2, 6, 32, 337, 338, 476];
const CONDITION_TAGS = Object.freeze({
  353: 'already_used',
  382: 'revoked',
  357: 'censored',
  370: 'alpha_beta',
  335: 'giftable_only'
});

// Barter delivery type to vault entry type.
const VAULT_TYPES = Object.freeze({
  'curator': 'curator',
  'gift': 'gift',
  'gift-lock': 'gift',
  'gift-trade': 'gift',
  'link': 'link',
  'unrevealed': 'link'
});

const NAMED_ENTITIES = Object.freeze({
  amp: '&',
  apos: '\'',
  gt: '>',
  lt: '<',
  nbsp: ' ',
  oslash: 'ø',
  quot: '"'
});

const TAB_NOTE_PATTERN = /\t+\s*(.+?)\s*$/;
const BRACKET_NOTE_PATTERN = /\s*[([{]\s*([^)\]}]+?)\s*[)\]}]\s*$/;
const DASH_NOTE_PATTERN = /\s+[-–—]\s+([^-–—]{1,24})$/;

/**
 * Normalize a title for comparing an imported title with an app title.
 *
 * @param {string} text - The title to normalize
 * @returns {string} The lowercase, punctuation-free title
 */
const normalizeTitle = text => `${text ?? ''}`.toLowerCase()
  .replace(/[^a-z0-9]+/g, ' ')
  .trim();

/**
 * Decode the numeric and common named HTML entities used by Barter.
 *
 * @param {string} text - The encoded text
 * @returns {string} The decoded text
 */
const decodeHtml = text => `${text ?? ''}`.replace(/&(#x?[0-9a-f]+|[a-z]+);/gi, (match, entity) => {
  if (entity.startsWith('#')) {
    const code = entity[1].toLowerCase() === 'x' ? parseInt(entity.slice(2), 16) : parseInt(entity.slice(1), 10);
    if (!Number.isInteger(code) || code <= 0 || code > 0x10ffff) {
      return match;
    }

    return String.fromCodePoint(code);
  }

  return NAMED_ENTITIES[entity.toLowerCase()] ?? match;
});

/**
 * Split a trailing annotation from a title, e.g. "Game (Asia)", "Game - Asia" or "Game\tMay be used".
 *
 * @param {string} text - The imported title
 * @param {string} matchedTitle - The title of the app the import was matched to
 * @returns {string|null} The note, when the annotation is not part of the app title
 */
const extractNote = (text, matchedTitle) => {
  const value = `${text ?? ''}`.trim();
  const match = value.match(TAB_NOTE_PATTERN) ?? value.match(BRACKET_NOTE_PATTERN) ?? value.match(DASH_NOTE_PATTERN);
  const note = match ? match[1].trim() : null;
  const remainder = match ? normalizeTitle(value.slice(0, match.index)) : '';

  // Only a note when the app is named after what remains, so titles that merely
  // contain " - " (e.g. "Railway Islands - Puzzle") never lose part of their name.
  return note && remainder && remainder === normalizeTitle(matchedTitle) ? note : null;
};

/**
 * Convert a Barter package ID value into a normalized numeric string.
 *
 * @param {number|null} extras - The Barter tag package ID
 * @returns {string|null} The package ID, when valid
 */
const toPackageId = (extras) => {
  const value = Number(extras);
  return Number.isInteger(value) && value > 0 ? `${value}` : null;
};

/**
 * Convert a Barter unix timestamp into a date-only tag value.
 *
 * @param {number|null} extras - The Barter tag timestamp
 * @returns {string|null} The date in YYYY-MM-DD format
 */
const toDate = (extras) => {
  const seconds = Number(extras);
  if (!Number.isFinite(seconds) || seconds <= 0) {
    return null;
  }

  const date = new Date(seconds * 1000);
  return Number.isNaN(date.getTime()) ? null : date.toISOString().slice(0, 10);
};

/**
 * Import tag helpers bound to the loaded tag vocabulary.
 *
 * @returns {{
 *   barterTagsToTags: (barterTags: Array<Object>) => Array<Object>,
 *   decodeHtml: (text: string) => string,
 *   defaultVaultType: (type: string|null) => string,
 *   getItemTags: (item: Object, options?: Object) => Array<Object>,
 *   getTitleTags: (text: string, matchedTitle: string|null) => Array<Object>,
 *   saveImportTags: (collectionId: string, rows: Array<Object>, options?: Object) => Promise<void>
 * }} The import tag helpers
 */
export const useImportTags = () => {
  const { Collection } = useORM();
  const supabase = useSupabaseClient();
  const tagsStore = useTagsStore();

  const makeTag = (slug, value) => {
    const meta = tagsStore.resolveTag(slug);
    const tagId = meta?.id ?? null;
    if (!meta || tagId == null) {
      return null;
    }

    return {
      tagId,
      slug,
      scope: meta.scope,
      value,
      private: Boolean(meta.defaultPrivate)
    };
  };

  const pushTag = (tags, slug, value) => {
    if (value === undefined || value === null || value === '' || (Array.isArray(value) && value.length === 0)) {
      return;
    }

    const tag = makeTag(slug, value);
    if (tag) {
      tags.push(tag);
    }
  };

  const getTitleTags = (text, matchedTitle = null) => {
    const note = extractNote(text, matchedTitle);
    return note ? [makeTag('note', note)].filter(Boolean) : [];
  };

  const barterTagsToTags = (barterTags = []) => {
    const notes = new Set();
    const regions = new Set();
    const conditions = new Set();
    const editions = new Set();
    let hasRegion = false;
    let expiry = null;
    let packageId = null;
    let nonSteam = false;
    let mayKeep = false;
    let noOffers = false;

    for (const { id, name, extras } of barterTags) {
      const tagId = Number(id);

      if (Object.prototype.hasOwnProperty.call(REGION_TAGS, tagId)) {
        hasRegion = true;
        regions.add(REGION_TAGS[tagId]);
        continue;
      }

      if (PACKAGE_ID_TAGS.includes(tagId)) {
        const value = toPackageId(extras);
        if (value && (tagId === SUBID_TAG || !packageId)) {
          packageId = value;
        }

        continue;
      }

      if (EXPIRY_TAGS.includes(tagId)) {
        const date = toDate(extras);
        if (date) {
          expiry = date;
          continue;
        }
      }

      if (tagId === 10) {
        mayKeep = true;
        continue;
      }

      if (tagId === 369) {
        noOffers = true;
        continue;
      }

      if (Object.prototype.hasOwnProperty.call(CONDITION_TAGS, tagId)) {
        conditions.add(CONDITION_TAGS[tagId]);
        continue;
      }

      if (EDITION_TAGS.includes(tagId)) {
        const value = decodeHtml(name || extras || '').trim();
        if (value) {
          editions.add(value);
        }

        continue;
      }

      if (tagId === 612) {
        nonSteam = true;
        continue;
      }

      const value = decodeHtml(name || '').trim();
      if (value) {
        notes.add(value[0].toUpperCase() + value.slice(1));
      }
    }

    const tags = [];
    const regionTokens = [...regions].filter(token => token !== 'OTHER' || regions.size === 1);
    if (hasRegion) {
      pushTag(tags, 'region_lock', regionTokens.length ? regionTokens : ['OTHER']);
    }
    if (expiry) {
      pushTag(tags, 'expiry', expiry);
    }
    if (packageId) {
      pushTag(tags, 'package_id', [packageId]);
    }
    if (conditions.size) {
      pushTag(tags, 'condition', [...conditions]);
    }
    if (editions.size) {
      pushTag(tags, 'edition', [...editions].join(', '));
    }
    if (nonSteam) {
      pushTag(tags, 'non_steam', true);
    }
    if (mayKeep) {
      pushTag(tags, 'may_keep', true);
    }
    if (noOffers) {
      pushTag(tags, 'no_offers', true);
    }
    if (notes.size) {
      pushTag(tags, 'note', [...notes].join(', '));
    }

    return tags;
  };

  const getItemTags = (item, { contextType = null, count = null } = {}) => {
    const tags = [...(item?.tags ?? [])].map((tag) => {
      if (tag.slug && tag.tagId != null) {
        const meta = tagsStore.resolveTag(tag.slug);
        return {
          ...tag,
          scope: tag.scope || meta?.scope || 'collection',
          private: tag.private ?? Boolean(meta?.defaultPrivate)
        };
      }

      return tag;
    });

    const quantityTagId = tagsStore.getIdBySlug('quantity');
    const copyCount = Number(count ?? item?.count ?? 1);
    const includeQuantity = contextType === Collection.enums.type.tradelist
      && Number.isFinite(copyCount)
      && copyCount > 1
      && quantityTagId != null
      && !tags.some(tag => tag.tagId === quantityTagId);

    if (includeQuantity) {
      const quantityTag = makeTag('quantity', copyCount);
      if (quantityTag) {
        tags.push(quantityTag);
      }
    }

    return tags;
  };

  /**
   * Persist import tags for a collection after apps exist.
   *
   * @param {string} collectionId - Target collection.
   * @param {Array<Object>} rows - Tag assignments with appId, tagId, slug, value, private, target.
   * @param {Object} [options] - Options.
   * @param {string} [options.ownerId] - Owner user id for stock tags.
   * @returns {Promise<void>}
   */
  const saveImportTags = (collectionId, rows, { ownerId = null } = {}) => Collection.saveAppTags(supabase, {
    collectionId,
    userId: ownerId,
    rows,
    overwrite: false
  });

  return {
    barterTagsToTags,
    decodeHtml,
    defaultVaultType: type => VAULT_TYPES[`${type ?? ''}`.toLowerCase()] ?? 'key',
    getItemTags,
    getTitleTags,
    saveImportTags
  };
};
