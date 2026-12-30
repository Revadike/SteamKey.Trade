import EResult from 'npm:steam-user/enums/EResult.js';
import { serve } from '../_helpers/edge.js';
import { supabaseAdmin } from '../_helpers/supabase.js';
import { steamApiRequest, getSteamProfile } from '../_helpers/steamAPI.js';
import { User, Collection } from '../_entities/index.js';

/**
 * Generic function to sync a collection with Steam data
 * @param {import('@supabase/supabase-js').SupabaseClient} supabase - Supabase client
 * @param {User} user - User object
 * @param {string} collectionType - Type of collection to sync (wishlist or library)
 * @param {Function} fetchApps - Function to fetch apps from Steam API
 * @returns {Promise<Collection>} - Updated collection object
 */
const syncCollection = async (supabase, user, collectionType, fetchApps) => {
  // Get the appropriate collection based on type
  let collection;
  if (collectionType === Collection.enums.type.wishlist) {
    collection = await Collection.getMasterWishlist(supabase, user.id);
  } else if (collectionType === Collection.enums.type.library) {
    collection = await Collection.getMasterLibrary(supabase, user.id);
  }

  if (!collection) {
    throw new Error(`Could not find your master ${collectionType} collection. Please refresh and try again.`);
  }

  // Do not sync more than once per hour
  if (Date.now() - new Date(collection.syncedAt) < 1000 * 60 * 60) {
    const name = collectionType.charAt(0).toUpperCase() + collectionType.slice(1);
    const minutesRemaining = Math.ceil((1000 * 60 * 60 - (Date.now() - new Date(collection.syncedAt))) / (1000 * 60));
    throw new Error(`${name} was synchronized too recently. Please wait ${minutesRemaining} more minutes before syncing again.`);
  }

  let newApps;
  try {
    newApps = await fetchApps();
  } catch (error) {
    console.error(error);
    if (error.status === 401 || error.status === 403 || error.eresult === EResult.AccessDenied) {
      throw new Error('Your Steam profile or game details are private. Make your Steam profile public at https://steamcommunity.com/my/edit/settings and try again.', { cause: error });
    }

    throw new Error(`Could not load your Steam ${collectionType}. Please try again later.`, { cause: error });
  }

  const newAppIds = newApps.map(({ appId }) => Number(appId));

  const syncedCollectionsApps = await Collection.getMasterCollectionsApps(
    supabase,
    user.id,
    Collection.enums.source.sync,
    [collectionType]
  );
  const collectionsApps = await Collection.getMasterCollectionsApps(
    supabase,
    user.id,
    null,
    [collectionType]
  );
  const existingSyncedApps = syncedCollectionsApps?.[collectionType] || [];
  const existingApps = collectionsApps?.[collectionType] || [];

  const { fields, table } = Collection.apps;
  const newAppIdSet = new Set(newAppIds);
  const existingAppSet = new Set(existingApps);
  const appsToRemove = existingSyncedApps.filter(appId => !newAppIdSet.has(appId));
  const appsToAdd = newAppIds.filter(appId => !existingAppSet.has(appId));

  if (appsToRemove.length > 0) {
    const batchSize = 500;

    // Split into batches for better performance
    for (let i = 0; i < appsToRemove.length; i += batchSize) {
      const batchApps = appsToRemove.slice(i, i + batchSize);
      const { error: deleteError } = await supabase
        .from(table)
        .delete()
        .eq(fields.collectionId, collection.id)
        .in(fields.appId, batchApps)
        // Avoid deleting apps manually added by users (only delete synced apps)
        .eq(fields.source, Collection.enums.source.sync);

      if (deleteError) {
        console.error(deleteError);
        throw new Error(`Could not update your Steam ${collectionType}. Please try again later.`);
      }
    }
  }

  if (appsToAdd.length > 0) {
    const batchSize = 500;

    // Split into batches for better performance
    for (let i = 0; i < appsToAdd.length; i += batchSize) {
      const batchApps = appsToAdd.slice(i, i + batchSize);
      const appsToInsert = batchApps.map(appId => ({
        [fields.collectionId]: collection.id,
        [fields.appId]: appId,
        [fields.source]: Collection.enums.source.sync
      }));

      const { error: insertError } = await supabase
        .from(Collection.apps.table)
        .insert(appsToInsert);

      if (insertError) {
        console.error(insertError);
        throw new Error(`Could not update your Steam ${collectionType}. Please try again later.`);
      }
    }
  }

  collection.syncedAt = new Date();
  await collection.save();
  return collection;
};

/**
 * Fetch wishlist items from Steam API
 */
const fetchWishlist = async (steamId) => {
  const { items = [] } = await steamApiRequest('IWishlistService', 'GetWishlist', 'v1', {
    params: { steamid: steamId }
  });

  // TODO: Save date_added and priority as tag
  return items.map(({ appid, date_added }) => ({
    appId: Number(appid),
    createdAt: new Date(date_added * 1000)
  }));
};

/**
 * Fetch library items from Steam API
 */
const fetchLibrary = async (steamId) => {
  const { games = [] } = await steamApiRequest('IPlayerService', 'GetOwnedGames', 'v1', {
    params: {
      steamid: steamId,
      include_appinfo: false,
      include_played_free_games: true,
      include_free_sub: true,
      language: 'english',
      skip_unvetted_apps: false
    }
  });

  // TODO: Save playtime as tag
  return games.map(({ appid }) => ({ appId: Number(appid) }));
};

/**
 * Sync user's wishlist with Steam
 */
const syncMyWishlist = (supabase, user) => {
  return syncCollection(
    supabase,
    user,
    Collection.enums.type.wishlist,
    () => fetchWishlist(user.steamId)
  );
};

/**
 * Sync user's library with Steam
 */
const syncMyLibrary = (supabase, user) => {
  return syncCollection(
    supabase,
    user,
    Collection.enums.type.library,
    () => fetchLibrary(user.steamId)
  );
};

/**
 * Main handler for Steam sync endpoints
 */
const steamSync = async ({ userId, type }) => {
  if (!userId) {
    const { error, data } = await supabaseAdmin.auth.getUser();
    if (error) {
      throw new Error('Either provide a user ID or authenticate the request');
    }

    userId = data.user.id;
  }

  const user = new User(supabaseAdmin, userId);
  await user.load();

  if (!type) {
    const [wishlistCollection, libraryCollection] = await Promise.all([
      syncMyWishlist(supabaseAdmin, user),
      syncMyLibrary(supabaseAdmin, user)
    ]);
    return {
      success: true,
      wishlist: wishlistCollection.id,
      library: libraryCollection.id
    };
  } else if (type === Collection.enums.type.wishlist) {
    const collection = await syncMyWishlist(supabaseAdmin, user);
    return { success: true, wishlist: collection.id };
  } else if (type === Collection.enums.type.library) {
    const collection = await syncMyLibrary(supabaseAdmin, user);
    return { success: true, library: collection.id };
  } else if (type === 'profile') {
    const profile = await getSteamProfile(user.steamId);
    return { success: true, profile };
  } else {
    throw new Error(`Invalid sync type: ${type}`);
  }
};

serve(steamSync);
