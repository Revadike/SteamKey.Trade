import countries from '../_assets/countries.json' with { type: 'json' };

const normalize = value => String(value)
  .normalize('NFKD')
  .replace(/[\u0300-\u036f]/g, '')
  .toLowerCase()
  .replace(/&/g, ' and ')
  .replace(/[^a-z0-9]+/g, ' ')
  .trim();

const COUNTRY_CODES = new Set(countries.map(({ alpha2 }) => alpha2));
const BY_ALPHA3 = new Map(countries.map(({ alpha3, alpha2 }) => [alpha3.toUpperCase(), alpha2]));
const BY_NUMERIC = new Map(countries.map(({ numeric, alpha2 }) => [numeric, alpha2]));
const BY_NAME = new Map();
const AMBIGUOUS_NAMES = new Set();
const displayNames = new Intl.DisplayNames(['en'], { type: 'region', fallback: 'none' });

const addName = (name, alpha2) => {
  const key = normalize(name);
  if (!key || AMBIGUOUS_NAMES.has(key)) {
    return;
  }

  const existing = BY_NAME.get(key);
  if (existing && existing !== alpha2) {
    BY_NAME.delete(key);
    AMBIGUOUS_NAMES.add(key);
    return;
  }

  BY_NAME.set(key, alpha2);
};

for (const { name, alpha2 } of countries) {
  addName(name, alpha2);
  const displayName = displayNames.of(alpha2);
  if (displayName) {
    addName(displayName, alpha2);
  }
}

// Names that differ from ISO/CLDR labels in countries.json (aliases, official long forms and legacy names).
const ALIASES = new Map(Object.entries({
  'UK': 'GB',
  'Great Britain': 'GB',
  'USA': 'US',
  'Czech Republic': 'CZ',
  'Republic of Korea': 'KR',
  'Korea (the Republic of)': 'KR',
  'Korea, Republic of': 'KR',
  'DPRK': 'KP',
  'Korea (the Democratic People\'s Republic of)': 'KP',
  'Korea, Democratic People\'s Republic of': 'KP',
  'Ivory Coast': 'CI',
  'Macau': 'MO',
  'Swaziland': 'SZ',
  'East Timor': 'TL',
  'Macedonia': 'MK',
  'Republic of Moldova': 'MD',
  'Congo (the Democratic Republic of the)': 'CD',
  'Congo, The Democratic Republic of the': 'CD',
  'Congo, Democratic Republic of the': 'CD',
  'Democratic Republic of the Congo': 'CD',
  'DR Congo': 'CD',
  'Congo DRC': 'CD',
  'Congo-Kinshasa': 'CD',
  'Republic of the Congo': 'CG',
  'Congo-Brazzaville': 'CG',
  'Virgin Islands (British)': 'VG',
  'Virgin Islands, British': 'VG',
  'British Virgin Islands': 'VG',
  'Virgin Islands (U.S.)': 'VI',
  'Virgin Islands, U.S.': 'VI',
  'U.S. Virgin Islands': 'VI',
  'Palestine': 'PS'
}).map(([name, code]) => [normalize(name), code]));

const stripParenthetical = value => String(value).replace(/\s*\([^)]*\)\s*/g, ' ');

const resolveName = (value) => {
  const cleaned = stripParenthetical(value);
  const parenthetical = String(value).match(/\(([^)]+)\)/);
  for (const candidate of [value, cleaned, parenthetical?.[1]]) {
    if (!candidate) {
      continue;
    }

    const key = normalize(candidate);
    const region = BY_NAME.get(key) || ALIASES.get(key);
    if (region) {
      return region;
    }
  }
  return null;
};

/**
 * Resolves an ISO alpha-2/alpha-3/numeric code, country name, or Steam location string
 * to a supported ISO alpha-2 region code.
 *
 * @param {string|null|undefined} value - Region code, country name, or comma-separated Steam location.
 * @returns {string|null} The ISO alpha-2 country code, or null when unrecognized.
 */
export const resolveRegion = (value) => {
  if (!value) {
    return null;
  }

  const raw = String(value).trim();
  const upper = raw.toUpperCase();

  if (COUNTRY_CODES.has(upper)) {
    return upper;
  }

  const code = BY_ALPHA3.get(upper) || BY_NUMERIC.get(raw);
  if (code) {
    return code;
  }

  const direct = resolveName(raw);
  if (direct) {
    return direct;
  }

  const parts = raw
    .split(',')
    .map(part => part.trim())
    .filter(Boolean);

  for (let index = parts.length - 1; index >= 0; index--) {
    const region = resolveName(parts[index]);
    if (region) {
      return region;
    }
  }

  return null;
};
