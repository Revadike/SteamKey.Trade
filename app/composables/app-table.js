import { App } from '@@/supabase/functions/_entities';

const APP_FIELDS = Object.freeze(Object.values(App.fields));

const DEFAULT_APP_COLUMNS = Object.freeze([
  App.fields.title,
  App.fields.type,
  App.fields.retailPrice,
  App.fields.marketPrice,
  App.fields.plusOne,
  App.fields.cards,
  App.fields.achievements,
  App.fields.tradelists,
  App.fields.wishlists
]);

const DEFAULT_APP_LINKS = Object.freeze([
  { title: 'Homepage', url: '{website}' },
  { title: 'Steam Store', url: 'https://store.steampowered.com/app/{appid}' },
  { title: 'Steam Community', url: 'https://steamcommunity.com/app/{appid}' },
  { title: 'SteamDB', url: 'https://steamdb.info/app/{appid}/' },
  { title: 'GG.deals', url: 'https://gg.deals/steam/app/{appid}/' }
]);

const APP_LINK_TOKENS = Object.freeze(Object.entries(App.fields).map(([property, field]) => ({
  token: property === 'id' ? 'appid' : field,
  label: App.labels[property] || field
})));

const APP_FIELD_BY_DB = Object.freeze(Object.fromEntries(
  Object.entries(App.fields).map(([property, field]) => [field, property])
));

export const getAppFieldProperty = field => APP_FIELD_BY_DB[field] || field;

const getAppFieldLabel = (field) => {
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

const getAppLinkVars = link => (link.match(/\{(.+?)\}/g) ?? [])
  .map(varName => varName.slice(1, -1));

const getAppLinkValue = (app, varName) => app[varName === 'appid' ? App.fields.id : varName];

const resolveAppLink = (app, link) => {
  const vars = getAppLinkVars(link);
  if (!vars.length) {
    return link;
  }

  return vars.reduce((acc, varName) => {
    const value = getAppLinkValue(app, varName);
    return acc.replace(`{${varName}}`, value ?? '');
  }, link);
};

const getVisibleAppLinks = (app, links = DEFAULT_APP_LINKS) => links.filter(({ url }) => (
  getAppLinkVars(url).every((varName) => {
    const value = getAppLinkValue(app, varName);
    return value !== undefined && value !== null;
  })
));

const appTableConfig = Object.freeze({
  APP_FIELDS,
  DEFAULT_APP_COLUMNS,
  DEFAULT_APP_LINKS,
  APP_LINK_TOKENS,
  getAppFieldProperty,
  getAppFieldLabel,
  getAppColumn,
  resolveAppLink,
  getVisibleAppLinks
});

/**
 * Shared app table configuration and column/link helpers.
 *
 * @returns {Object} App field lists, default columns/links, link tokens, and helpers.
 */
export const useAppTable = () => appTableConfig;
