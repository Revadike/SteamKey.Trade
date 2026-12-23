import { execSync } from 'node:child_process';
import { createClient } from '@supabase/supabase-js';
import { App, Collection, Trade, User } from './functions/_entities/index.js';

const LOCAL_USERS = [
  { key: 'sender', steamId: '76561198000000001', displayName: 'Local Sender' },
  { key: 'receiver', steamId: '76561198000000002', displayName: 'Local Receiver' }
];

const LOCAL_APPS = [
  { id: 10, title: 'Test Game Alpha', type: 'game', marketPrice: 9.99 },
  { id: 20, title: 'Test Game Beta', type: 'game', marketPrice: 4.99 }
];

const LOCAL_TAGS = [
  { title: 'Keep', types: ['tradelist'], color: 'green', icon: 'mdi-star' },
  { title: 'Bundle', types: ['tradelist'], color: 'blue', icon: 'mdi-package-variant' }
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

const ensurePublicUser = async (supabase, authUser, { steamId, displayName }) => {
  const existing = await User.query(supabase, [
    { filter: 'eq', params: [User.fields.id, authUser.id] }
  ]);

  if (existing.length) {
    return existing[0];
  }

  return User.create(supabase, {
    id: authUser.id,
    steamId,
    displayName
  });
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
  const tags = {};

  for (const tag of LOCAL_TAGS) {
    const { data, error } = await supabase
      .from('tags')
      .upsert(tag, { onConflict: 'title' })
      .select()
      .single();

    if (error) {
      throw error;
    }

    tags[tag.title] = data;
  }

  return tags;
};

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

  await Collection.upsertTags(supabase, [
    { collectionId: senderTradelist.id, appId: apps[10].id, tagId: tags.Keep.id, body: 'keep me' },
    { collectionId: senderTradelist.id, appId: apps[10].id, tagId: tags.Bundle.id, body: null },
    { collectionId: receiverTradelist.id, appId: apps[20].id, tagId: tags.Keep.id, body: null }
  ]);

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
