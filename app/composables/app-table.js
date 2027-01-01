let cachedConfig = null;

/**
 * Shared app table configuration and column/link helpers.
 *
 * @returns {Object} App field lists, default columns/links, link tokens, and helpers.
 */
export const useAppTable = () => {
  if (cachedConfig) {
    return cachedConfig;
  }

  const { App, Collection, Tag } = useORM();
  const addedAtField = Collection.apps.fields.addedAt;
  const VIRTUAL_APP_FIELDS = Object.freeze([addedAtField, 'quantity']);
  const TAG_APP_FIELDS = Object.freeze(['expiry', 'priority', 'playtime']);

  const fieldByDb = Object.freeze({
    ...Object.fromEntries(Object.entries(App.fields).map(([property, field]) => [field, property])),
    ...Object.fromEntries([...VIRTUAL_APP_FIELDS, ...TAG_APP_FIELDS].map(field => [field, field]))
  });

  const getAppFieldProperty = field => fieldByDb[field] || field;

  const getAppFieldLabel = (field) => {
    if (field === addedAtField) {
      return 'Added';
    }

    if (field === 'quantity' || TAG_APP_FIELDS.includes(field)) {
      return Tag.labels[field] || field;
    }

    const property = getAppFieldProperty(field);
    return App.labels[property] || App.labels[field] || field;
  };

  const getAppColumn = (field) => {
    const property = getAppFieldProperty(field);
    return {
      key: App.fields[property] || field,
      label: getAppFieldLabel(field)
    };
  };

  const DEFAULT_APP_LINKS = Object.freeze([
    { title: 'Homepage', url: '{website}' },
    { title: 'Steam Store', url: 'https://store.steampowered.com/app/{appid}' },
    { title: 'Steam Community', url: 'https://steamcommunity.com/app/{appid}' },
    { title: 'SteamDB', url: 'https://steamdb.info/app/{appid}/' },
    { title: 'GG.deals', url: 'https://gg.deals/steam/app/{appid}/' }
  ]);

  const getAppLinkVars = link => (link.match(/\{(.+?)\}/g) ?? []).map(varName => varName.slice(1, -1));
  const getAppLinkValue = (app, varName) => app[varName === 'appid' ? App.fields.id : varName];

  const resolveAppLink = (app, link) => {
    const vars = getAppLinkVars(link);
    if (!vars.length) {
      return link;
    }

    return vars.reduce((acc, varName) => acc.replace(`{${varName}}`, getAppLinkValue(app, varName) ?? ''), link);
  };

  const getVisibleAppLinks = (app, links = DEFAULT_APP_LINKS) => links.filter(({ url }) => (
    getAppLinkVars(url).every((varName) => {
      const value = getAppLinkValue(app, varName);
      return value !== undefined && value !== null;
    })
  ));

  cachedConfig = Object.freeze({
    APP_FIELDS: Object.freeze([...Object.values(App.fields), ...VIRTUAL_APP_FIELDS, ...TAG_APP_FIELDS]),
    VIRTUAL_APP_FIELDS,
    TAG_APP_FIELDS,
    DEFAULT_APP_COLUMNS: Object.freeze([
      App.fields.title,
      App.fields.type,
      'quantity',
      App.fields.retailPrice,
      App.fields.marketPrice,
      App.fields.plusOne,
      App.fields.cards,
      App.fields.achievements,
      App.fields.tradelists,
      App.fields.wishlists,
      addedAtField
    ]),
    DEFAULT_APP_LINKS,
    APP_LINK_TOKENS: Object.freeze(Object.entries(App.fields).map(([property, field]) => ({
      token: property === 'id' ? 'appid' : field,
      label: App.labels[property] || field
    }))),
    getAppFieldProperty,
    getAppFieldLabel,
    getAppColumn,
    isTagAppField: field => TAG_APP_FIELDS.includes(field),
    resolveAppLink,
    getVisibleAppLinks
  });

  return cachedConfig;
};
