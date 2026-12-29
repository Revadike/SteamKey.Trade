// Barter tag IDs that name a region lock; a null body means no specific region.
const REGION_TAGS = Object.freeze({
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

// Barter tags that name an activation deadline (the deadline is in `extras`).
const EXPIRY_TAGS = [347, 402];

// Barter tags that carry a Steam package ID in `extras`; subID takes precedence over combined.
const PACKAGE_ID_TAGS = [336, 475];
const SUBID_TAG = 475;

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
 * Convert a Barter package ID value into a tag body.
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
 *   countTagId: import('vue').ComputedRef<number|null>,
 *   decodeHtml: (text: string) => string,
 *   defaultVaultType: (type: string|null) => string,
 *   getItemTags: (item: Object) => Array<Object>,
 *   getTitleTags: (text: string, matchedTitle: string|null) => Array<Object>,
 *   saveImportTags: (collectionId: string, rows: Array<Object>) => Promise<void>
 * }} The import tag helpers
 */
export const useImportTags = () => {
  const { Collection } = useORM();
  const supabase = useSupabaseClient();
  const tagsStore = useTagsStore();
  const tagIds = computed(() => Object.fromEntries(
    Object.entries(tagsStore.getNames()).map(([id, name]) => [name, Number(id)])
  ));

  const resolveTagId = title => tagIds.value[title] ?? null;

  const getTitleTags = (text, matchedTitle = null) => {
    const note = extractNote(text, matchedTitle);
    const tagId = note ? resolveTagId('Note') : null;

    return tagId ? [{ tagId, body: note }] : [];
  };

  const barterTagsToTags = (barterTags = []) => {
    const notes = new Set();
    let hasRegion = false;
    let region = null;
    let expiry = null;
    let packageId = null;

    for (const { id, name, extras } of barterTags) {
      const tagId = Number(id);

      if (Object.prototype.hasOwnProperty.call(REGION_TAGS, tagId)) {
        hasRegion = true;
        region = REGION_TAGS[tagId] ?? region;
        continue;
      }

      if (PACKAGE_ID_TAGS.includes(tagId)) {
        const value = toPackageId(extras);
        if (value && (tagId === SUBID_TAG || !packageId)) {
          packageId = value;
        }

        continue;
      }

      const date = EXPIRY_TAGS.includes(tagId) ? toDate(extras) : null;
      if (date) {
        expiry = date;
      } else if (name) {
        const note = decodeHtml(name).trim();
        notes.add(note ? `${note[0].toUpperCase()}${note.slice(1)}` : note);
      }
    }

    const tags = [];
    const push = (title, body) => {
      const tagId = resolveTagId(title);
      if (tagId) {
        tags.push({ tagId, body: body || null });
      }
    };

    if (hasRegion) {
      push('Region Lock', region);
    }

    if (expiry) {
      push('Expiry', expiry);
    }

    if (packageId) {
      push('Package ID', packageId);
    }

    if (notes.size > 0) {
      push('Note', [...notes].join(', '));
    }

    return tags;
  };

  const countTagId = computed(() => resolveTagId('Count'));

  const getItemTags = (item, { trackVaultCopies = false, existingVaultCounts = {} } = {}) => {
    const tags = [...(item?.tags ?? [])].filter(tag => tag.tagId !== countTagId.value);
    const valuesCount = item?.values?.filter(Boolean).length ?? 0;
    const appId = Number(item?.appid ?? item?.appids?.[0] ?? null);
    const count = trackVaultCopies
      ? (Number(existingVaultCounts?.[appId]) || 0) + valuesCount
      : Number(item?.count ?? 1);
    const includeCount = trackVaultCopies ? count > 0 : count > 1;

    // Tracked counts reflect unspent vault copies; otherwise imports record their duplicate count.
    if (countTagId.value && includeCount && !tags.some(existing => existing.tagId === countTagId.value)) {
      tags.push({ tagId: countTagId.value, body: `${count}`, derived: true });
    }

    return tags;
  };

  const saveImportTags = async (collectionId, rows) => {
    if (!rows.length) {
      return;
    }

    const withCollection = rows.map(row => ({
      ...row,
      collectionId: row.collectionId ?? collectionId
    }));
    const countRows = countTagId.value ? withCollection.filter(row => row.tagId === countTagId.value) : [];
    const otherRows = countTagId.value ? withCollection.filter(row => row.tagId !== countTagId.value) : withCollection;

    if (otherRows.length > 0) {
      await Collection.upsertTags(supabase, otherRows, { overwrite: false });
    }

    if (countRows.length === 0) {
      return;
    }

    const countsByApp = new Map();
    for (const row of countRows) {
      const count = Number(row.body);
      if (!Number.isFinite(count) || count <= 0) {
        continue;
      }

      countsByApp.set(row.appId, (countsByApp.get(row.appId) ?? 0) + count);
    }

    if (countsByApp.size === 0) {
      return;
    }

    const appIds = [...countsByApp.keys()];
    const existing = await Collection.getTags(supabase, {
      collectionId,
      tagId: countTagId.value,
      appIds
    });

    const currentCounts = new Map(existing.map(tag => [
      tag.appId,
      Number.parseInt(tag.body, 10) || 0
    ]));

    await Collection.upsertTags(supabase, [...countsByApp].map(([appId, count]) => ({
      collectionId,
      appId,
      tagId: countTagId.value,
      body: `${(currentCounts.get(appId) ?? 0) + count}`
    })));
  };

  return {
    barterTagsToTags,
    countTagId,
    decodeHtml,
    defaultVaultType: type => VAULT_TYPES[`${type ?? ''}`.toLowerCase()] ?? 'key',
    getItemTags,
    getTitleTags,
    saveImportTags
  };
};
