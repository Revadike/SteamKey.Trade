import { execSync } from 'node:child_process';
import { createClient } from '@supabase/supabase-js';
import { App, Collection, Tag, Trade, User } from './functions/_entities/index.js';

const LOCAL_USERS = [
  { key: 'sender', steamId: '76561198000000001', displayName: 'Local Sender', region: 'US' },
  { key: 'receiver', steamId: '76561198000000002', displayName: 'Local Receiver', region: 'DE' }
];

const LOCAL_APPS = [
  { id: 10, title: 'Test Game Alpha', type: 'game', marketPrice: 9.99 },
  { id: 20, title: 'Test Game Beta', type: 'game', marketPrice: 4.99 }
];

const REQUIRED_TAG_SLUGS = [
  'quantity',
  'steam_key',
  'steam_gift',
  'region_lock',
  'expiry',
  'package_id',
  'edition',
  'must_redeem',
  'source',
  'may_keep',
  'no_offers',
  'note'
];

const TRADE_ID = '11111111-1111-4111-8111-111111111111';

const getLocalSupabase = () => {
  if (process.env.SUPABASE_URL && process.env.SUPABASE_SERVICE_ROLE_KEY) {
    return {
      url: process.env.SUPABASE_URL,
      serviceRoleKey: process.env.SUPABASE_SERVICE_ROLE_KEY
    };
  }

  const status = JSON.parse(execSync('npx supabase status -o json', {
    encoding: 'utf8',
    stdio: ['ignore', 'pipe', 'ignore']
  }));

  return {
    url: status.API_URL,
    serviceRoleKey: status.SERVICE_ROLE_KEY
  };
};

const ensureAuthUser = async (supabase, { steamId }) => {
  const email = `${steamId}@steam`;
  const { data: { users }, error } = await supabase.auth.admin.listUsers({ page: 1, perPage: 1000 });

  if (error) {
    throw error;
  }

  let user = users.find(candidate => candidate.email === email);

  if (!user) {
    const { data, error: createError } = await supabase.auth.admin.createUser({
      email,
      email_confirm: true,
      app_metadata: { steamid: steamId }
    });

    if (createError) {
      throw createError;
    }

    return data.user;
  }

  if (user.app_metadata?.steamid !== steamId) {
    const { data, error: updateError } = await supabase.auth.admin.updateUserById(user.id, {
      app_metadata: { ...user.app_metadata, steamid: steamId }
    });

    if (updateError) {
      throw updateError;
    }

    user = data.user;
  }

  return user;
};

const ensurePublicUser = async (supabase, authUser, { steamId, displayName, region = null }) => {
  const existing = await User.query(supabase, [
    { filter: 'eq', params: [User.fields.id, authUser.id] }
  ]);

  const user = existing.length ? existing[0] : await User.create(supabase, {
    id: authUser.id,
    steamId,
    displayName
  });

  const update = {};

  if (user.displayName !== displayName) {
    update.displayName = displayName;
  }
  if (region && user.region !== region) {
    update.region = region;
  }

  if (Object.keys(update).length) {
    Object.assign(user, update);
    await user.save();
  }

  return user;
};

const ensurePreferences = async (user) => {
  await user.savePreferences({
    automaticLibrarySync: false,
    automaticWishlistSync: false,
    automaticTradeSync: false
  });
};

const ensureMasterCollections = async (supabase, user) => {
  const types = [
    Collection.enums.type.tradelist,
    Collection.enums.type.wishlist,
    Collection.enums.type.library,
    Collection.enums.type.blacklist
  ];
  const collections = {};

  for (const type of types) {
    let collection = await Collection.getMasterCollection(supabase, user.id, type);

    if (!collection) {
      collection = await Collection.createMasterCollection(supabase, user.id, type);
    }

    collections[type] = collection;
  }

  return collections;
};

const ensureApps = async (supabase) => {
  const apps = {};

  for (const app of LOCAL_APPS) {
    const existing = await App.query(supabase, [
      { filter: 'eq', params: [App.fields.id, app.id] }
    ]);

    apps[app.id] = existing.length ? existing[0] : await App.create(supabase, app);
  }

  return apps;
};

const ensureTags = async (supabase) => {
  const data = await Tag.getAll(supabase);
  const tags = Object.fromEntries(data.map(tag => [tag.slug, tag]));

  for (const slug of REQUIRED_TAG_SLUGS) {
    if (!tags[slug]) {
      throw new Error(`Missing canonical tag "${slug}". Apply database migrations before seeding.`);
    }
  }

  return tags;
};

const typedTag = (slug, value, options = {}) => ({
  slug,
  ...Tag.toTypedColumns(slug, value, options)
});

const ensureTrade = async (supabase, { sender, receiver, senderCollection, receiverCollection }) => {
  const existing = await Trade.query(supabase, [
    { filter: 'eq', params: [Trade.fields.id, TRADE_ID] }
  ]);
  let trade = existing[0];

  if (!trade) {
    trade = await Trade.create(supabase, {
      id: TRADE_ID,
      status: Trade.enums.status.pending,
      senderId: sender.id,
      receiverId: receiver.id,
      senderTotal: 1,
      receiverTotal: 1
    });
  }

  const { table, fields } = Trade.apps;
  const { error: deleteError } = await supabase
    .from(table)
    .delete()
    .eq(fields.tradeId, trade.id);

  if (deleteError) {
    throw deleteError;
  }

  const { error: insertError } = await supabase
    .from(table)
    .insert([
      {
        [fields.tradeId]: trade.id,
        [fields.appId]: 10,
        [fields.collectionId]: senderCollection.id,
        [fields.userId]: sender.id,
        [fields.total]: 1,
        [fields.selected]: true
      },
      {
        [fields.tradeId]: trade.id,
        [fields.appId]: 20,
        [fields.collectionId]: receiverCollection.id,
        [fields.userId]: receiver.id,
        [fields.total]: 1,
        [fields.selected]: true
      }
    ]);

  if (insertError) {
    throw insertError;
  }

  return trade;
};

/**
 * Generates a single-use email token that a browser can exchange for a session
 * via `supabase.auth.verifyOtp({ token_hash, type: 'email' })`.
 *
 * @param {Object} supabase - Local Supabase admin client.
 * @param {string} email - Auth user email.
 * @returns {Promise<string>} The hashed token.
 */
const createLoginToken = async (supabase, email) => {
  const { data, error } = await supabase.auth.admin.generateLink({
    type: 'magiclink',
    email
  });

  if (error) {
    throw error;
  }

  return data.properties.hashed_token;
};

const seed = async () => {
  const { url, serviceRoleKey } = getLocalSupabase();
  const supabase = createClient(url, serviceRoleKey, {
    auth: { persistSession: false, autoRefreshToken: false }
  });

  const apps = await ensureApps(supabase);
  const tags = await ensureTags(supabase);
  const users = {};
  const collections = {};

  for (const config of LOCAL_USERS) {
    const authUser = await ensureAuthUser(supabase, config);
    const user = await ensurePublicUser(supabase, authUser, config);
    await ensurePreferences(user);
    users[config.key] = user;
    collections[config.key] = await ensureMasterCollections(supabase, user);
  }

  const senderTradelist = collections.sender[Collection.enums.type.tradelist];
  const receiverTradelist = collections.receiver[Collection.enums.type.tradelist];

  await senderTradelist.addApps([apps[10].id]);
  await receiverTradelist.addApps([apps[20].id]);

  const collectionTags = [];
  const stockTags = [];

  for (const collectionTag of [
    { collection: senderTradelist, appId: apps[10].id, slug: 'may_keep', value: true },
    { collection: senderTradelist, appId: apps[10].id, slug: 'note', value: 'Starter note' },
    { collection: receiverTradelist, appId: apps[20].id, slug: 'may_keep', value: true }
  ]) {
    const tag = tags[collectionTag.slug];

    collectionTags.push({
      collectionId: collectionTag.collection.id,
      appId: collectionTag.appId,
      tagId: tag.id,
      private: collectionTag.slug === 'note',
      ...typedTag(collectionTag.slug, collectionTag.value)
    });
  }

  for (const stockTag of [
    { user: users.sender, appId: apps[10].id, slug: 'steam_key', value: 2 },
    { user: users.sender, appId: apps[10].id, slug: 'region_lock', value: ['US'] },
    { user: users.sender, appId: apps[10].id, slug: 'expiry', value: '2027-02-01' },
    { user: users.sender, appId: apps[10].id, slug: 'edition', value: 'Deluxe' },
    { user: users.receiver, appId: apps[20].id, slug: 'region_lock', value: ['US'] }
  ]) {
    const tag = tags[stockTag.slug];

    stockTags.push({
      userId: stockTag.user.id,
      appId: stockTag.appId,
      tagId: tag.id,
      private: false,
      source: Tag.enums.stockSource.manual,
      ...typedTag(stockTag.slug, stockTag.value, { isRollup: true })
    });
  }

  await Collection.upsertTags(supabase, collectionTags);

  const involvedUserIds = [...new Set(stockTags.map(tag => tag.userId))];
  const involvedAppIds = [...new Set(stockTags.map(tag => tag.appId))];
  const { data: vaultRows, error: vaultError } = await supabase
    .from('vault_entries')
    .select('user_id, app_id')
    .in('user_id', involvedUserIds)
    .in('app_id', involvedAppIds)
    .is('trade_id', null);

  if (vaultError) {
    throw vaultError;
  }

  const vaultBacked = new Set((vaultRows || []).map(row => `${row.user_id}:${row.app_id}`));
  const writableStockTags = stockTags.filter(tag => !vaultBacked.has(`${tag.userId}:${tag.appId}`));

  if (writableStockTags.length > 0) {
    await Collection.upsertStockTags(supabase, writableStockTags);
  }

  const trade = await ensureTrade(supabase, {
    sender: users.sender,
    receiver: users.receiver,
    senderCollection: senderTradelist,
    receiverCollection: receiverTradelist
  });

  const tradeUrl = `http://localhost:3000/trade/${trade.id}`;
  const senderToken = await createLoginToken(supabase, `${LOCAL_USERS[0].steamId}@steam`);
  const receiverToken = await createLoginToken(supabase, `${LOCAL_USERS[1].steamId}@steam`);

  console.info(JSON.stringify({
    tradeId: trade.id,
    tradeUrl,
    sender: {
      id: users.sender.id,
      steamId: LOCAL_USERS[0].steamId,
      email: `${LOCAL_USERS[0].steamId}@steam`,
      tokenHash: senderToken
    },
    receiver: {
      id: users.receiver.id,
      steamId: LOCAL_USERS[1].steamId,
      email: `${LOCAL_USERS[1].steamId}@steam`,
      tokenHash: receiverToken
    }
  }, null, 2));
};

seed().catch((error) => {
  console.error(error);
  process.exit(1);
});
