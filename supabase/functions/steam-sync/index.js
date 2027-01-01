import EResult from 'npm:steam-user/enums/EResult.js';
import { serve } from '../_helpers/edge.js';
import { supabaseAdmin } from '../_helpers/supabase.js';
import { steamApiRequest, getSteamProfile } from '../_helpers/steamAPI.js';
import { User, Collection, Tag } from '../_entities/index.js';

/**
 * Sync a single numeric Steam-derived collection tag (`priority` or `playtime`),
 * writing only non-zero changes and preserving each row's existing privacy flag.
 *
 * @param {import('@supabase/supabase-js').SupabaseClient} supabase - Supabase client.
 * @param {Collection} collection - Target master collection.
 * @param {string} tagSlug - Canonical tag slug (`priority` or `playtime`).
 * @param {Map<number, number>} valuesByApp - AppID to positive numeric value (or 0 to clear).
 * @returns {Promise<void>}
 */
const syncCollectionTag = async (supabase, collection, tagSlug, valuesByApp) => {
  const [tag] = await Tag.query(supabase, [
    { filter: 'eq', params: [Tag.fields.slug, tagSlug] },
    { filter: 'limit', params: [1] }
  ]);
  if (!tag) {
    return;
  }

  const existingRows = await Collection.getTags(supabase, {
    collectionId: collection.id,
    tagId: tag.id,
    appIds: [...valuesByApp.keys()]
  });
  const existingByApp = new Map(existingRows.map(row => [Number(row.appId), row]));

  const upserts = [];
  const deleteAppIds = [];
  for (const [appId, newVal] of valuesByApp) {
    const existing = existingByApp.get(appId);
    if (newVal > 0) {
      if (Number(existing?.valueNumber ?? 0) !== newVal) {
        upserts.push({
          collectionId: collection.id,
          appId,
          tagId: tag.id,
          ...Tag.toTypedColumns(tagSlug, newVal),
          private: Boolean(existing?.private)
        });
      }
    } else if (existing) {
      deleteAppIds.push(appId);
    }
  }

  if (upserts.length > 0) {
    await Collection.upsertTags(supabase, upserts, { overwrite: true });
  }

  if (deleteAppIds.length > 0) {
    await Collection.deleteTags(supabase, {
      collectionId: collection.id,
      tagId: tag.id,
      appIds: deleteAppIds
    });
  }
};

/**
 * Generic function to sync a collection with Steam data
 * @param {import('@supabase/supabase-js').SupabaseClient} supabase - Supabase client
 * @param {User} user - User object
 * @param {string} collectionType - Type of collection to sync (wishlist or library)
 * @param {Function} fetchApps - Function to fetch apps (`{ appId, addedAt?, tagValue? }`) from Steam API
 * @param {string} [tagSlug] - Optional Steam-derived tag slug (`priority` or `playtime`)
 * @returns {Promise<Collection>} - Updated collection object
 */
const syncCollection = async (supabase, user, collectionType, fetchApps, tagSlug = null) => {
  const collection = await Collection.getMasterCollection(supabase, user.id, collectionType);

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
  const addedAtByAppId = new Map(newApps.filter(app => app.addedAt).map(app => [Number(app.appId), app.addedAt]));

  const [syncedCollectionsApps, collectionsApps] = await Promise.all([
    Collection.getMasterCollectionsApps(supabase, user.id, Collection.enums.source.sync, [collectionType]),
    Collection.getMasterCollectionsApps(supabase, user.id, null, [collectionType])
  ]);
  const existingSyncedApps = syncedCollectionsApps?.[collectionType] || [];
  const existingApps = collectionsApps?.[collectionType] || [];

  const { fields, table } = Collection.apps;
  const newAppIdSet = new Set(newAppIds);
  const existingAppSet = new Set(existingApps);
  const appsToRemove = existingSyncedApps.filter(appId => !newAppIdSet.has(appId));
  const appsToAdd = newAppIds.filter(appId => !existingAppSet.has(appId));

  try {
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
          throw deleteError;
        }
      }
    }

    if (appsToAdd.length > 0) {
      await collection.addApps(appsToAdd, Collection.enums.source.sync, { addedAtByAppId });
    }

    if (addedAtByAppId.size > 0) {
      await collection.backfillAddedAt(addedAtByAppId);
    }

    if (tagSlug) {
      const valuesByApp = new Map(newApps.map(app => [Number(app.appId), Number(app.tagValue) || 0]));
      await syncCollectionTag(supabase, collection, tagSlug, valuesByApp);
    }
  } catch (error) {
    console.error(error);
    throw new Error(`Could not update your Steam ${collectionType}. Please try again later.`, { cause: error });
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

  return items.map(({ appid, date_added, priority }) => ({
    appId: Number(appid),
    addedAt: date_added ? new Date(date_added * 1000).toISOString() : null,
    tagValue: Number(priority) || 0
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

  return games.map(({ appid, playtime_forever }) => ({
    appId: Number(appid),
    tagValue: Math.round(((Number(playtime_forever) || 0) / 60) * 100) / 100
  }));
};

/**
 * Sync user's wishlist with Steam
 */
const syncMyWishlist = (supabase, user) => syncCollection(
  supabase,
  user,
  Collection.enums.type.wishlist,
  () => fetchWishlist(user.steamId),
  'priority'
);

/**
 * Sync user's library with Steam
 */
const syncMyLibrary = (supabase, user) => syncCollection(
  supabase,
  user,
  Collection.enums.type.library,
  () => fetchLibrary(user.steamId),
  'playtime'
);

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
