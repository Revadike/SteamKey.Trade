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

const countryNames = Object.fromEntries(countries.map(({ alpha2, name }) => [alpha2, name]));

export const MACRO_REGIONS = Object.freeze({
  EU: Object.freeze({ code: 'EU', title: 'Europe / EU', countries: Object.freeze(['AT', 'BE', 'BG', 'HR', 'CY', 'CZ', 'DK', 'EE', 'FI', 'FR', 'DE', 'GR', 'HU', 'IE', 'IT', 'LV', 'LT', 'LU', 'MT', 'NL', 'PL', 'PT', 'RO', 'SK', 'SI', 'ES', 'SE', 'GB', 'NO', 'IS', 'LI', 'CH', 'AD', 'MC', 'SM', 'VA', 'GI']) }),
  NA: Object.freeze({ code: 'NA', title: 'North America', countries: Object.freeze(['US', 'CA']) }),
  LATAM: Object.freeze({ code: 'LATAM', title: 'Latin America', countries: Object.freeze(['AR', 'BO', 'BR', 'BZ', 'CL', 'CO', 'CR', 'CU', 'DO', 'EC', 'FK', 'GF', 'GT', 'GY', 'HN', 'HT', 'MX', 'NI', 'PA', 'PE', 'PR', 'PY', 'SR', 'SV', 'UY', 'VE']) }),
  SA: Object.freeze({ code: 'SA', title: 'South America', countries: Object.freeze(['AR', 'BO', 'BR', 'CL', 'CO', 'EC', 'FK', 'GF', 'GY', 'PE', 'PY', 'SR', 'UY', 'VE']) }),
  CIS: Object.freeze({ code: 'CIS', title: 'CIS / RU', countries: Object.freeze(['AM', 'AZ', 'BY', 'GE', 'KG', 'KZ', 'MD', 'RU', 'TJ', 'TM', 'UA', 'UZ']) }),
  SEA: Object.freeze({ code: 'SEA', title: 'Southeast Asia', countries: Object.freeze(['BN', 'ID', 'KH', 'LA', 'MM', 'MY', 'PH', 'SG', 'TH', 'TL', 'VN']) }),
  MENA: Object.freeze({ code: 'MENA', title: 'Middle East & North Africa', countries: Object.freeze(['AE', 'BH', 'DZ', 'EG', 'IL', 'IQ', 'JO', 'KW', 'LB', 'LY', 'MA', 'OM', 'PS', 'QA', 'SA', 'SD', 'SY', 'TN', 'TR', 'YE']) }),
  OCE: Object.freeze({ code: 'OCE', title: 'Oceania', countries: Object.freeze(['AU', 'NZ']) })
});

const macroSets = new Map(Object.entries(MACRO_REGIONS).map(([code, region]) => [code, new Set(region.countries)]));
const rowExcluded = new Set([
  ...MACRO_REGIONS.CIS.countries,
  ...MACRO_REGIONS.LATAM.countries,
  ...MACRO_REGIONS.MENA.countries,
  ...MACRO_REGIONS.SEA.countries,
  'CN',
  'IN',
  'JP',
  'KR'
]);
const emptySet = new Set();

const commonCountryPins = ['US', 'GB', 'DE', 'RU', 'CN', 'JP', 'IN', 'TR', 'PL', 'BR', 'KR', 'AU', 'CA', 'UA'];
const regionTokenOptions = Object.freeze([
  ...Object.values(MACRO_REGIONS).map(({ code, title }) => Object.freeze({ value: code, title, code, type: 'macro' })),
  Object.freeze({ value: 'ROW', title: 'Rest of World', code: 'ROW', type: 'macro' }),
  Object.freeze({ value: 'OTHER', title: 'Region Locked (Unspecified)', code: 'OTHER', type: 'macro' }),
  ...commonCountryPins.map(code => Object.freeze({ value: code, title: countryNames[code] || code, code, type: 'country' })),
  ...countries
    .filter(({ alpha2 }) => !commonCountryPins.includes(alpha2))
    .map(({ alpha2, name }) => Object.freeze({ value: alpha2, title: name, code: alpha2, type: 'country' }))
]);

/**
 * Normalize a region lock token (e.g. " eu " -> "EU", "! ru" -> "!RU").
 *
 * @param {*} token - Raw region token.
 * @returns {string} Normalized token or empty string.
 */
export const normalizeRegionToken = (token) => {
  if (token == null) {
    return '';
  }

  const normalized = String(token).trim()
    .toUpperCase();
  if (!normalized) {
    return '';
  }

  if (normalized.startsWith('!')) {
    const inner = normalized.slice(1).trim();
    return inner ? `!${inner}` : '';
  }

  return normalized;
};

/**
 * Format an array of region lock tokens into a compact display label.
 *
 * @param {string|string[]} tokens - Region lock tokens.
 * @returns {string} Formatted summary (e.g. "EU ≠ RU, CN").
 */
export const formatRegionTokens = (tokens) => {
  const list = Array.isArray(tokens) ? tokens : (tokens ? [tokens] : []);
  const values = [...new Set(list.map(normalizeRegionToken).filter(Boolean))].sort();
  const positives = values.filter(token => !token.startsWith('!'));
  const negatives = values.filter(token => token.startsWith('!')).map(token => token.slice(1));

  return [
    positives.join(', '),
    negatives.length ? `≠ ${negatives.join(', ')}` : ''
  ].filter(Boolean).join(' ');
};

/**
 * Expand a region lock token into its target country set and metadata.
 *
 * @param {string} token - Region lock token.
 * @returns {{ negated: boolean, code: string, countries: Set<string>, isRow: boolean, isOther: boolean }}
 */
export const expandRegionToken = (token) => {
  const normalized = normalizeRegionToken(token);
  const negated = normalized.startsWith('!');
  const rawCode = negated ? normalized.slice(1) : normalized;
  const code = rawCode === 'MEA' ? 'MENA' : rawCode;

  if (!code) {
    return { negated: false, code: '', countries: emptySet, isRow: false, isOther: false };
  }
  if (code === 'ROW') {
    return { negated, code: 'ROW', countries: emptySet, isRow: true, isOther: false };
  }
  if (code === 'OTHER') {
    return { negated, code: 'OTHER', countries: emptySet, isRow: false, isOther: true };
  }
  if (macroSets.has(code)) {
    return { negated, code, countries: macroSets.get(code), isRow: false, isOther: false };
  }
  if (COUNTRY_CODES.has(code)) {
    return { negated, code, countries: new Set([code]), isRow: false, isOther: false };
  }

  return { negated, code, countries: emptySet, isRow: false, isOther: false };
};

/**
 * Evaluate whether a copy's region lock tokens can activate in a given ISO-2 country.
 *
 * @param {string[]} tokens - Region lock tokens.
 * @param {string|null} userCountryCode - Recipient ISO-2 country code.
 * @returns {'compatible'|'warning'|'mismatch'|'unknown'}
 */
export const evaluateCopyRegion = (tokens, userCountryCode) => {
  if (!userCountryCode || !tokens?.length) {
    return 'unknown';
  }

  const country = String(userCountryCode).trim()
    .toUpperCase();
  const expanded = tokens.map(expandRegionToken).filter(token => token.code);
  if (!expanded.length) {
    return 'unknown';
  }

  if (expanded.some(token => token.negated && token.countries.has(country))) {
    return 'mismatch';
  }

  const positive = expanded.filter(token => !token.negated);
  if (positive.length) {
    const concrete = positive.filter(token => !token.isRow && !token.isOther);
    if (concrete.some(token => token.countries.has(country))) {
      return 'compatible';
    }
    if (positive.some(token => token.isRow)) {
      return rowExcluded.has(country) ? 'warning' : 'compatible';
    }
    if (positive.some(token => token.isOther)) {
      return 'warning';
    }

    return 'mismatch';
  }

  return 'compatible';
};

/**
 * Return a human-readable label for a macro-region or ISO-2 country code.
 *
 * @param {string} code - Macro-region or ISO-2 code.
 * @returns {string} Display label.
 */
export const getRegionLabel = (code) => {
  const raw = String(code || '').trim()
    .toUpperCase();
  const normalized = raw === 'MEA' ? 'MENA' : raw;
  if (MACRO_REGIONS[normalized]) {
    return MACRO_REGIONS[normalized].title;
  }
  if (normalized === 'ROW') {
    return 'Rest of World';
  }
  if (normalized === 'OTHER') {
    return 'Region Locked (Unspecified)';
  }

  return countryNames[normalized] || normalized;
};

/**
 * Evaluate region compatibility and return warning metadata, or null when compatible/unknown.
 *
 * @param {string[]} tokens - Region lock tokens (e.g. `['EU', '!RU']`).
 * @param {string|null} targetCountryCode - Recipient ISO-2 country code.
 * @returns {{ status: 'mismatch'|'warning', color: 'error'|'warning', icon: string, region: string, regionLabel: string, tokens: string[], message: string }|null}
 */
export const getRegionWarning = (tokens, targetCountryCode) => {
  const status = evaluateCopyRegion(tokens, targetCountryCode);
  if (status !== 'mismatch' && status !== 'warning') {
    return null;
  }

  const regionLabel = getRegionLabel(targetCountryCode);
  const formattedTokens = formatRegionTokens(tokens);
  const base = status === 'mismatch'
    ? `Region lock may not activate in ${regionLabel}`
    : `Region lock needs verification for ${regionLabel}`;

  return {
    status,
    color: status === 'mismatch' ? 'error' : 'warning',
    icon: status === 'mismatch' ? 'mdi-earth-off' : 'mdi-earth',
    region: targetCountryCode,
    regionLabel,
    tokens,
    message: formattedTokens ? `${base} (${formattedTokens})` : base
  };
};

export const getRegionTokenOptions = () => regionTokenOptions;
