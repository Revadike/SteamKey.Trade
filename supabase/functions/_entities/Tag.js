import { Entity } from './BaseEntity.js';
import { formatRegionTokens, normalizeRegionToken } from '../_helpers/region.js';

const definitions = Object.freeze([
  {
    slug: 'quantity',
    title: 'Quantity',
    valueType: 'number',
    scope: 'stock',
    types: ['tradelist'],
    color: 'pink',
    icon: 'mdi-pound',
    defaultPrivate: false,
    sortOrder: 1,
    description: 'Total stock quantity across all delivery types'
  },
  {
    slug: 'steam_key',
    title: 'Steam Key',
    valueType: 'number',
    scope: 'stock',
    types: ['tradelist'],
    color: 'blue',
    icon: 'mdi-key',
    defaultPrivate: false,
    sortOrder: 2,
    description: 'Number of Steam keys available'
  },
  {
    slug: 'steam_gift',
    title: 'Steam Gift',
    valueType: 'number',
    scope: 'stock',
    types: ['tradelist'],
    color: 'purple',
    icon: 'mdi-gift',
    defaultPrivate: false,
    sortOrder: 3,
    description: 'Number of Steam inventory gifts available'
  },
  {
    slug: 'bundle_link',
    title: 'Bundle Link',
    valueType: 'number',
    scope: 'stock',
    types: ['tradelist'],
    color: 'cyan',
    icon: 'mdi-link',
    defaultPrivate: false,
    sortOrder: 4,
    description: 'Number of giftable bundle links available'
  },
  {
    slug: 'curator',
    title: 'Curator Connect',
    valueType: 'number',
    scope: 'stock',
    types: ['tradelist'],
    color: 'indigo',
    icon: 'mdi-steam',
    defaultPrivate: false,
    sortOrder: 5,
    description: 'Number of Curator Connect copies available'
  },
  {
    slug: 'region_lock',
    title: 'Region Lock',
    valueType: 'region_list',
    scope: 'stock',
    types: ['vault', 'tradelist', 'custom'],
    color: 'teal',
    icon: 'mdi-earth',
    defaultPrivate: false,
    sortOrder: 10,
    description: 'Regions where this item can or cannot be activated'
  },
  {
    slug: 'expiry',
    title: 'Expiry',
    valueType: 'date',
    scope: 'stock',
    types: ['vault', 'tradelist', 'bundle', 'giveaway', 'custom'],
    color: 'orange',
    icon: 'mdi-calendar-clock',
    defaultPrivate: false,
    sortOrder: 11,
    description: 'Date after which this item may expire'
  },
  {
    slug: 'package_id',
    title: 'Package ID',
    valueType: 'package_id',
    scope: 'stock',
    types: ['vault', 'tradelist', 'custom', 'steam_bundle', 'steam_package'],
    color: 'indigo',
    icon: 'mdi-steam',
    defaultPrivate: false,
    sortOrder: 12,
    description: 'Steam package activated by this item'
  },
  {
    slug: 'edition',
    title: 'Edition',
    valueType: 'text',
    scope: 'stock',
    types: ['vault', 'tradelist', 'wishlist', 'bundle', 'giveaway', 'custom', 'steam_bundle', 'steam_package'],
    color: 'deep-purple',
    icon: 'mdi-star',
    defaultPrivate: false,
    sortOrder: 13,
    description: 'Version or extras included with this item, such as Deluxe, Special, GOTY, or +DLC',
    suggestions: ['Deluxe', 'GOTY', 'Complete', 'Ultimate', 'Special', '+DLC', '+Soundtrack', 'Season Pass', 'Base Only', 'Episode 1 Only']
  },
  {
    slug: 'must_redeem',
    title: 'Must Redeem',
    valueType: 'boolean',
    scope: 'stock',
    types: ['vault', 'tradelist'],
    color: 'amber',
    icon: 'mdi-timer-sand',
    defaultPrivate: false,
    sortOrder: 14,
    description: 'Redeem immediately after the trade'
  },
  {
    slug: 'condition',
    title: 'Condition',
    valueType: 'multi_select',
    scope: 'stock',
    types: ['vault', 'tradelist'],
    color: 'red',
    icon: 'mdi-clipboard-edit-outline',
    defaultPrivate: false,
    sortOrder: 15,
    description: 'Caveats about this item\'s condition',
    options: [
      { value: 'already_used', title: 'Already used?' },
      { value: 'revoked', title: 'Revoked?' },
      { value: 'censored', title: 'Censored' },
      { value: 'alpha_beta', title: 'Alpha / Beta' },
      { value: 'giftable_only', title: 'Giftable only' }
    ]
  },
  {
    slug: 'non_steam',
    title: 'Non-Steam',
    valueType: 'boolean',
    scope: 'stock',
    types: ['vault', 'tradelist'],
    color: 'brown',
    icon: 'mdi-alert-outline',
    defaultPrivate: false,
    sortOrder: 16,
    description: 'Unsupported non-steam item'
  },
  {
    slug: 'source',
    title: 'Source',
    valueType: 'text',
    scope: 'stock',
    types: ['vault', 'tradelist'],
    color: 'blue-grey',
    icon: 'mdi-store-outline',
    defaultPrivate: true,
    sortOrder: 17,
    description: 'Where this item came from',
    suggestions: ['Humble Bundle', 'Humble Choice', 'Fanatical', 'IndieGala', 'Steam Store', 'Dev / Publisher', 'Trade', 'Giveaway']
  },
  {
    slug: 'may_keep',
    title: 'May Keep',
    valueType: 'boolean',
    scope: 'collection',
    types: ['tradelist'],
    color: 'green',
    icon: 'mdi-bookmark-outline',
    defaultPrivate: false,
    sortOrder: 20,
    description: 'May keep for myself'
  },
  {
    slug: 'no_offers',
    title: 'No Offers',
    valueType: 'boolean',
    scope: 'collection',
    types: ['tradelist'],
    color: 'red',
    icon: 'mdi-cancel',
    defaultPrivate: false,
    sortOrder: 21,
    description: 'Do not send offers for this app'
  },
  {
    slug: 'note',
    title: 'Note',
    valueType: 'text',
    scope: 'collection',
    types: ['vault', 'tradelist', 'wishlist', 'library', 'blacklist', 'bundle', 'giveaway', 'custom', 'steam_bundle', 'steam_package'],
    color: 'blue-grey',
    icon: 'mdi-note-text-outline',
    defaultPrivate: false,
    sortOrder: 22,
    description: 'Free-form note'
  },
  {
    slug: 'priority',
    title: 'Priority',
    valueType: 'number',
    scope: 'collection',
    types: ['wishlist', 'custom'],
    color: 'amber',
    icon: 'mdi-flag-outline',
    defaultPrivate: false,
    sortOrder: 23,
    description: 'Wishlist priority rank'
  },
  {
    slug: 'playtime',
    title: 'Playtime',
    valueType: 'number',
    scope: 'collection',
    types: ['library', 'custom'],
    color: 'blue',
    icon: 'mdi-clock-outline',
    defaultPrivate: false,
    sortOrder: 24,
    description: 'Playtime in hours'
  }
]);

export class Tag extends Entity {
  static #bySlug = Object.freeze(Object.fromEntries(definitions.map(definition => [definition.slug, definition])));
  static #deliverySlugs = Object.freeze({ key: 'steam_key', gift: 'steam_gift', link: 'bundle_link', curator: 'curator' });

  static #toArray(value) {
    return value == null || value === '' ? [] : (Array.isArray(value) ? value : [value]);
  }

  static #uniqueSorted(values) {
    return [...new Set(values.map(value => String(value).trim()).filter(Boolean))].sort();
  }

  static #readTyped(row, camel, snake) {
    return row[camel] ?? row[snake] ?? null;
  }

  static #defaultLocale() {
    return typeof navigator !== 'undefined' && navigator.language ? navigator.language : 'en';
  }

  static get table() {
    return 'tags';
  }

  static get fields() {
    return Object.freeze({
      id: 'id',
      slug: 'slug',
      title: 'title',
      valueType: 'value_type',
      scope: 'scope',
      types: 'types',
      color: 'color',
      icon: 'icon',
      defaultPrivate: 'default_private',
      sortOrder: 'sort_order',
      updatedAt: 'updated_at',
      createdAt: 'created_at'
    });
  }

  static get enums() {
    return Object.freeze({
      slug: Object.freeze({
        quantity: 'quantity',
        steamKey: 'steam_key',
        steamGift: 'steam_gift',
        bundleLink: 'bundle_link',
        curator: 'curator',
        regionLock: 'region_lock',
        expiry: 'expiry',
        packageId: 'package_id',
        edition: 'edition',
        mustRedeem: 'must_redeem',
        condition: 'condition',
        nonSteam: 'non_steam',
        source: 'source',
        mayKeep: 'may_keep',
        noOffers: 'no_offers',
        note: 'note',
        priority: 'priority',
        playtime: 'playtime'
      }),
      valueType: Object.freeze({
        boolean: 'boolean',
        number: 'number',
        date: 'date',
        text: 'text',
        select: 'select',
        multiSelect: 'multi_select',
        regionList: 'region_list',
        packageId: 'package_id'
      }),
      scope: Object.freeze({
        stock: 'stock',
        collection: 'collection'
      }),
      stockSource: Object.freeze({
        vault: 'vault',
        manual: 'manual'
      })
    });
  }

  static get schema() {
    return Object.freeze({
      type: 'object',
      required: ['id', 'slug', 'title', 'valueType', 'scope'],
      properties: {
        id: {
          type: 'integer',
          title: 'ID',
          description: 'The unique identifier of the tag.'
        },
        slug: {
          type: 'string',
          title: 'Slug',
          description: 'Stable code-owned tag identifier.'
        },
        title: {
          type: 'string',
          title: 'Title',
          description: 'Display title of the tag.'
        },
        valueType: {
          type: 'string',
          enum: Object.values(this.enums.valueType),
          title: 'Value Type',
          description: 'Typed value stored for this tag.'
        },
        scope: {
          type: 'string',
          enum: Object.values(this.enums.scope),
          title: 'Scope',
          description: 'Whether the tag is shared stock metadata or collection metadata.'
        },
        types: {
          type: 'array',
          items: { type: 'string' },
          title: 'Types',
          description: 'Collection and vault types that offer this tag.'
        },
        color: {
          type: 'string',
          nullable: true,
          title: 'Color',
          description: 'Display color of the tag.'
        },
        icon: {
          type: 'string',
          nullable: true,
          title: 'Icon',
          description: 'Material Design icon name for the tag.'
        },
        defaultPrivate: {
          type: 'boolean',
          default: false,
          title: 'Default Private',
          description: 'Whether new assignments of this tag default to hidden.'
        },
        sortOrder: {
          type: 'integer',
          default: 0,
          title: 'Sort Order',
          description: 'Display order of the tag.'
        },
        updatedAt: {
          type: 'string',
          format: 'date-time',
          nullable: true,
          title: 'Updated At',
          description: 'Timestamp when the tag was last updated.'
        },
        createdAt: {
          type: 'string',
          format: 'date-time',
          title: 'Created At',
          description: 'Timestamp when the tag was created.'
        }
      }
    });
  }

  static get labels() {
    return Object.freeze({
      ...super.labels,
      ...Object.fromEntries(definitions.map(definition => [definition.slug, definition.title]))
    });
  }

  static get descriptions() {
    return Object.freeze({
      ...super.descriptions,
      ...Object.fromEntries(definitions.map(definition => [definition.slug, definition.description]))
    });
  }

  static get icons() {
    return Object.freeze(Object.fromEntries(definitions.map(definition => [definition.slug, definition.icon])));
  }

  static get colors() {
    return Object.freeze(Object.fromEntries(definitions.map(definition => [definition.slug, definition.color])));
  }

  static get definitions() {
    return definitions;
  }

  static get bySlug() {
    return Tag.#bySlug;
  }

  static get STOCK_COUNT_SLUGS() {
    return Object.freeze(Object.values(Tag.#deliverySlugs));
  }

  static get COUNT_SLUGS() {
    return Object.freeze([Tag.enums.slug.quantity, ...Object.values(Tag.#deliverySlugs)]);
  }

  static deliverySlug(vaultType) {
    return Tag.#deliverySlugs[vaultType] || null;
  }

  static getBySlug(slug) {
    return Tag.#bySlug[slug] || null;
  }

  static forType(type) {
    return type ? definitions.filter(definition => definition.types.includes(type)) : definitions;
  }

  /**
   * Fetch all tag definitions from the database ordered by sort order.
   *
   * @param {import('@supabase/supabase-js').SupabaseClient} supabase - The Supabase client.
   * @returns {Promise<Object[]>} Tag records in camelCase.
   */
  static async getAll(supabase) {
    if (!supabase) {
      throw new Error('Supabase client is required');
    }

    const { data, error } = await supabase
      .from(this.table)
      .select('*')
      .order(this.fields.sortOrder, { ascending: true });

    if (error) {
      throw error;
    }

    return (data || []).map(record => this.fromDB(record));
  }

  static toDateString(value) {
    if (!value) {
      return null;
    }

    const text = typeof value === 'string' ? value.trim() : null;
    if (text && /^\d{4}-\d{2}-\d{2}/.test(text)) {
      return text.slice(0, 10);
    }

    const date = value instanceof Date ? value : new Date(value);
    if (Number.isNaN(date.getTime())) {
      return null;
    }

    return [date.getFullYear(), date.getMonth() + 1, date.getDate()]
      .map(part => String(part).padStart(2, '0'))
      .join('-');
  }

  /**
   * Convert a raw tag value into the four shared typed columns.
   *
   * @param {string} slug - Canonical tag slug.
   * @param {*} rawValue - Raw value from a form or rollup.
   * @param {Object} [options] - Options.
   * @param {boolean} [options.isRollup=false] - Store text-like values in value_texts (stock rollup).
   * @returns {{ value_number: number|null, value_date: string|null, value_text: string|null, value_texts: string[]|null }} Typed columns.
   */
  static toTypedColumns(slug, rawValue, { isRollup = false } = {}) {
    const definition = Tag.#bySlug[slug];
    if (!definition) {
      throw new Error(`Unknown tag: ${slug}`);
    }

    const columns = {
      value_number: null,
      value_date: null,
      value_text: null,
      value_texts: null
    };

    switch (definition.valueType) {
      case 'boolean':
        if (rawValue === true || rawValue === 1 || rawValue === '1' || rawValue === 'true') {
          columns.value_number = 1;
        }

        break;
      case 'number': {
        if (rawValue == null || rawValue === '') {
          break;
        }

        const number = Number(rawValue);
        if (Number.isFinite(number)) {
          columns.value_number = number;
        }

        break;
      }
      case 'date':
        columns.value_date = Tag.toDateString(rawValue);
        break;
      case 'text':
      case 'select': {
        if (isRollup) {
          const values = Tag.#uniqueSorted(Tag.#toArray(rawValue));
          columns.value_texts = values.length ? values : null;
          columns.value_text = values.length === 1 ? values[0] : null;
        } else {
          const value = rawValue == null ? '' : String(rawValue).trim();
          columns.value_text = value || null;
        }

        break;
      }
      case 'multi_select':
      case 'package_id':
      case 'region_list': {
        const normalize = definition.valueType === 'region_list'
          ? normalizeRegionToken
          : definition.valueType === 'package_id'
            ? value => (/^\d+$/.test(String(value).trim()) ? String(value).trim() : '')
            : value => String(value).trim();
        const values = Tag.#uniqueSorted(Tag.#toArray(rawValue).map(normalize));
        columns.value_texts = values.length ? values : null;
        break;
      }
      default:
        break;
    }

    return columns;
  }

  /**
   * Read a typed tag row (camelCase or snake_case) into a normalized JS value.
   *
   * @param {Object} row - Row with valueNumber/value_number, valueDate/value_date, valueText/value_text, valueTexts/value_texts.
   * @param {Object|string} tagMeta - Tag definition or slug.
   * @returns {*} Normalized value.
   */
  static fromTypedRow(row, tagMeta) {
    const definition = typeof tagMeta === 'string' ? Tag.#bySlug[tagMeta] : tagMeta;
    if (!definition || !row) {
      return null;
    }

    const valueNumber = Tag.#readTyped(row, 'valueNumber', 'value_number');
    const valueDate = Tag.#readTyped(row, 'valueDate', 'value_date');
    const valueText = Tag.#readTyped(row, 'valueText', 'value_text');
    const valueTexts = Tag.#readTyped(row, 'valueTexts', 'value_texts');

    switch (definition.valueType) {
      case 'boolean':
        return valueNumber != null ? Number(valueNumber) > 0 : valueText != null || Boolean(valueTexts?.length);
      case 'number':
        return valueNumber == null ? null : Number(valueNumber);
      case 'date':
        return valueDate || null;
      case 'text':
      case 'select':
        if (valueTexts?.length) {
          return valueTexts.length === 1 ? valueTexts[0] : valueTexts;
        }

        return valueText || null;
      case 'multi_select':
      case 'region_list':
      case 'package_id':
        if (valueTexts?.length) {
          return valueTexts;
        }

        return valueText ? [valueText] : [];
      default:
        return null;
    }
  }

  /**
   * Resolve a tag row's normalized value, preferring an explicit `value` property
   * and treating present boolean tag rows as `true`.
   *
   * @param {Object} tag - Tag row or staged tag payload.
   * @param {Object|string} tagMeta - Tag definition or slug.
   * @returns {*} Normalized value.
   */
  static resolveValue(tag, tagMeta) {
    const definition = typeof tagMeta === 'string' ? Tag.#bySlug[tagMeta] : tagMeta;
    if (!tag || !definition) {
      return null;
    }

    if (tag.value !== undefined) {
      return definition.valueType === 'boolean' ? Boolean(tag.value) : tag.value;
    }

    const hasTyped = Tag.#readTyped(tag, 'valueNumber', 'value_number') != null
      || Boolean(Tag.#readTyped(tag, 'valueDate', 'value_date'))
      || Boolean(Tag.#readTyped(tag, 'valueText', 'value_text'))
      || Boolean(Tag.#readTyped(tag, 'valueTexts', 'value_texts')?.length);

    if (definition.valueType === 'boolean' && !hasTyped) {
      return true;
    }

    return Tag.fromTypedRow(tag, definition);
  }

  static formatNumber(value) {
    const number = Number(value);
    if (!Number.isFinite(number)) {
      return '';
    }

    return Number.isInteger(number) ? String(number) : number.toFixed(2).replace(/\.?0+$/, '');
  }

  static formatDate(value, locale = Tag.#defaultLocale()) {
    if (!value) {
      return '';
    }

    const date = new Date(`${value}T00:00:00`);
    if (Number.isNaN(date.getTime())) {
      return String(value);
    }

    return new Intl.DateTimeFormat(locale, { dateStyle: 'medium' }).format(date);
  }

  static formatRegionTokens = formatRegionTokens;

  /**
   * Format a tag value for display.
   *
   * @param {string} slug - Canonical tag slug.
   * @param {*} value - Normalized value.
   * @param {Object} [options] - Formatting options.
   * @param {string} [options.locale] - Locale for dates/numbers (defaults to browser locale or 'en').
   * @param {boolean} [options.compact=false] - Compact display for chips.
   * @returns {{ chipText: string, tooltip: string, linkUrl: string|null }} Display metadata.
   */
  static formatDisplay(slug, value, { locale = Tag.#defaultLocale(), compact = false } = {}) {
    const definition = Tag.#bySlug[slug];
    if (!definition) {
      return { chipText: String(value ?? ''), tooltip: '', linkUrl: null };
    }

    if (definition.valueType === 'boolean') {
      const enabled = Boolean(value);
      return {
        chipText: enabled ? definition.title : '',
        tooltip: enabled ? (definition.description || definition.title) : definition.title,
        linkUrl: null
      };
    }

    switch (slug) {
      case 'quantity': {
        const text = value == null || value === '' ? '' : Tag.formatNumber(value);
        return {
          chipText: text ? `×${text}` : '',
          tooltip: text ? `Quantity: ×${text}` : definition.title,
          linkUrl: null
        };
      }
      case 'steam_key':
      case 'steam_gift':
      case 'bundle_link':
      case 'curator': {
        const formatted = value == null || value === '' ? '' : Tag.formatNumber(value);
        return {
          chipText: formatted ? `×${formatted}` : '',
          tooltip: formatted ? `${definition.title} ×${formatted}` : definition.title,
          linkUrl: null
        };
      }
      case 'playtime': {
        const formatted = value == null || value === '' ? '' : Tag.formatNumber(value);
        return {
          chipText: formatted ? `${formatted}h` : '',
          tooltip: formatted ? `${definition.title}: ${formatted}h` : definition.title,
          linkUrl: null
        };
      }
      case 'priority': {
        const number = Number(value);
        return {
          chipText: Number.isFinite(number) ? String(number) : '',
          tooltip: Number.isFinite(number) ? `${definition.title}: ${number}` : definition.title,
          linkUrl: null
        };
      }
      case 'expiry': {
        const formatted = Tag.formatDate(value, locale);
        return {
          chipText: formatted,
          tooltip: formatted ? `${definition.title}: ${formatted}` : definition.title,
          linkUrl: null
        };
      }
      case 'region_lock': {
        const text = formatRegionTokens(value);
        return {
          chipText: text,
          tooltip: text ? `${definition.title}: ${text}` : definition.title,
          linkUrl: null
        };
      }
      case 'package_id': {
        const values = Tag.#uniqueSorted(Tag.#toArray(value));
        const text = values.join(', ');
        return {
          chipText: text,
          tooltip: values.length ? `Package ID: ${text}` : definition.title,
          linkUrl: values.length ? `https://steamdb.info/sub/${values[0]}/` : null
        };
      }
      case 'condition': {
        const values = Tag.#uniqueSorted(Tag.#toArray(value));
        const text = values
          .map(item => definition.options?.find(option => option.value === item)?.title || item)
          .join(', ');
        return {
          chipText: text,
          tooltip: text ? `${definition.title}: ${text}` : definition.title,
          linkUrl: null
        };
      }
      default: {
        const text = Tag.#uniqueSorted(Tag.#toArray(value)).join(', ');
        return {
          chipText: compact && text.length > 24 ? `${text.slice(0, 23)}…` : text,
          tooltip: text ? `${definition.title}: ${text}` : definition.title,
          linkUrl: null
        };
      }
    }
  }
}
