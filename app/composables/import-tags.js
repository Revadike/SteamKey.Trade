const NAMED_ENTITIES = Object.freeze({
  amp: '&',
  apos: '\'',
  gt: '>',
  lt: '<',
  nbsp: ' ',
  oslash: 'ø',
  quot: '"'
});

const BRACKET_NOTE_PATTERN = /\s*[([{]\s*([^)\]}]+?)\s*[)\]}]\s*$/;
const DASH_NOTE_PATTERN = /\s+[-–—]\s+([^-–—]{1,24})$/;

/**
 * Titles the importer writes to, matching the tag vocabulary by title.
 */
export const IMPORT_TAGS = Object.freeze({
  count: 'Count',
  expiry: 'Expiry',
  note: 'Note',
  regionLock: 'Region Lock'
});

/**
 * Barter tag IDs that describe a region lock. A null body means the tag does
 * not name a specific region.
 */
export const BARTER_REGION_TAGS = Object.freeze({
  26: null,
  27: 'RU',
  28: 'CIS',
  29: 'SA',
  30: 'SEA',
  31: 'TR',
  34: 'NA',
  35: 'EU',
  346: null,
  364: 'PL',
  376: 'ROW',
  387: 'DE',
  398: 'IN',
  479: 'CN',
  534: 'MEA',
  624: 'JP'
});

const BARTER_EXPIRY_TAGS = Object.freeze([347, 402]);

const BARTER_TYPE_MAP = Object.freeze({
  'curator': 'curator',
  'gift': 'gift',
  'gift-lock': 'gift',
  'gift-trade': 'gift',
  'link': 'link',
  'unrevealed': 'link'
});

/**
 * Decode the numeric and common named HTML entities used by Barter.
 *
 * @param {string} text - The encoded text
 * @returns {string} The decoded text
 */
export const decodeHtml = text => `${text ?? ''}`.replace(/&(#x?[0-9a-f]+|[a-z]+);/gi, (match, entity) => {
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
 * Split a trailing annotation from a title, e.g. "Game (Asia)" or "Game - Asia".
 *
 * @param {string} text - The imported title
 * @returns {{ text: string, note: string|null }} The cleaned title and its note
 */
export const extractTitleNote = (text) => {
  const value = `${text ?? ''}`.trim();
  if (!value) {
    return { text: value, note: null };
  }

  const match = value.match(BRACKET_NOTE_PATTERN) ?? value.match(DASH_NOTE_PATTERN);
  if (!match) {
    return { text: value, note: null };
  }

  const note = match[1].trim();
  const remaining = value.slice(0, match.index).trim();
  if (!note || !remaining) {
    return { text: value, note: null };
  }

  return { text: remaining, note };
};

/**
 * Convert a Barter unix timestamp into a date-only tag value.
 *
 * @param {number|string|null} extras - The Barter tag timestamp
 * @returns {string|null} The date in YYYY-MM-DD format
 */
export const barterExpiryDate = (extras) => {
  const seconds = Number(extras);
  if (!Number.isFinite(seconds) || seconds <= 0) {
    return null;
  }

  const date = new Date(seconds * 1000);
  return Number.isNaN(date.getTime()) ? null : date.toISOString().slice(0, 10);
};

/**
 * Map a Barter delivery type to a vault entry type.
 *
 * @param {string|null} type - The Barter `ci_type`
 * @returns {string} The vault entry type
 */
export const defaultVaultType = type => BARTER_TYPE_MAP[`${type ?? ''}`.toLowerCase()] ?? 'key';

/**
 * Map Barter tags to the supported tag vocabulary.
 *
 * @param {Array<{ id: number, name: string, extras: number|null }>} barterTags - The Barter tags
 * @param {(title: string) => number|null} resolveTagId - Resolves a tag title to its ID
 * @returns {Array<{ tagId: number, body: string|null }>} The mapped tags
 */
export const mapBarterTags = (barterTags = [], resolveTagId = () => null) => {
  const notes = new Set();
  let hasRegion = false;
  let region = null;
  let expiry = null;

  for (const { id, name, extras } of barterTags) {
    const tagId = Number(id);
    if (Object.prototype.hasOwnProperty.call(BARTER_REGION_TAGS, tagId)) {
      hasRegion = true;
      region = BARTER_REGION_TAGS[tagId] ?? region;
    } else if (BARTER_EXPIRY_TAGS.includes(tagId)) {
      const date = barterExpiryDate(extras);
      if (date) {
        expiry = date;
      } else if (name) {
        notes.add(decodeHtml(name));
      }
    } else if (name) {
      notes.add(decodeHtml(name));
    }
  }

  const tags = [];
  const push = (title, body) => {
    const tagId = Number(resolveTagId(title));
    if (tagId) {
      tags.push({ tagId, body: body || null });
    }
  };

  if (hasRegion) {
    push(IMPORT_TAGS.regionLock, region);
  }

  if (expiry) {
    push(IMPORT_TAGS.expiry, expiry);
  }

  if (notes.size > 0) {
    push(IMPORT_TAGS.note, [...notes].join(', '));
  }

  return tags;
};

/**
 * Detect a title annotation and turn it into a Note tag.
 *
 * @param {string} text - The imported title
 * @param {(title: string) => number|null} resolveTagId - Resolves a tag title to its ID
 * @returns {{ text: string, tags: Array<{ tagId: number, body: string }> }} The cleaned title and tags
 */
export const detectTitleTags = (text, resolveTagId = () => null) => {
  const { text: cleaned, note } = extractTitleNote(text);
  const tagId = note ? Number(resolveTagId(IMPORT_TAGS.note)) : null;

  return {
    text: cleaned,
    tags: tagId ? [{ tagId, body: note }] : []
  };
};

/**
 * Import tag helpers bound to the loaded tag vocabulary.
 *
 * @returns {{
 *   barterTagsToTags: (barterTags: Array<Object>) => Array<Object>,
 *   decodeHtml: (text: string) => string,
 *   defaultVaultType: (type: string|null) => string,
 *   detectTitleTags: (text: string) => { text: string, tags: Array<Object> },
 *   getItemTags: (item: Object, trackVaultCopies?: boolean) => Array<Object>
 * }} The import tag helpers
 */
export const useImportTags = () => {
  const tagsStore = useTagsStore();
  const tagIds = computed(() => Object.fromEntries(
    Object.entries(tagsStore.getNames()).map(([id, name]) => [name, Number(id)])
  ));

  const resolveTagId = title => tagIds.value[title] ?? null;

  const getItemTags = (item, trackVaultCopies = false) => {
    const tags = [...(item?.tags ?? [])];
    const count = Number(item?.count ?? 1);
    const countTagId = count > 1 && !trackVaultCopies ? resolveTagId(IMPORT_TAGS.count) : null;

    if (countTagId && !tags.some(existing => existing.tagId === countTagId)) {
      tags.push({ tagId: countTagId, body: `${count}`, derived: true });
    }

    return tags;
  };

  return {
    barterTagsToTags: barterTags => mapBarterTags(barterTags, resolveTagId),
    decodeHtml,
    defaultVaultType,
    detectTitleTags: text => detectTitleTags(text, resolveTagId),
    getItemTags
  };
};
