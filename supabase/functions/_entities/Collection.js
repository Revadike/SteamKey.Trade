import { FunctionsHttpError } from '@supabase/supabase-js';
import { Entity } from './BaseEntity.js';
import { App } from './App.js';
import { Tag } from './Tag.js';
import { User } from './User.js';

export class Collection extends Entity {
  static get table() {
    return 'collections';
  }

  static get fields() {
    return Object.freeze({
      id: 'id',
      private: 'private',
      userId: 'user_id',
      type: 'type',
      master: 'master',
      title: 'title',
      description: 'description',
      links: 'links',
      startsAt: 'starts_at',
      endsAt: 'ends_at',
      updatedAt: 'updated_at',
      createdAt: 'created_at',
      syncedAt: 'synced_at'
    });
  }

  static get relations() {
    return Object.freeze({
      table: 'collection_relations',
      fields: Object.freeze({
        collectionId: 'collection_id',
        parentId: 'parent_id'
      })
    });
  }

  static get apps() {
    return Object.freeze({
      table: 'collection_apps',
      fields: Object.freeze({
        collectionId: 'collection_id',
        appId: 'app_id',
        source: 'source',
        addedAt: 'added_at',
        createdAt: 'created_at'
      })
    });
  }

  static get tags() {
    return Object.freeze({
      table: 'collection_tags',
      fields: Object.freeze({
        collectionId: 'collection_id',
        appId: 'app_id',
        tagId: 'tag_id',
        valueNumber: 'value_number',
        valueDate: 'value_date',
        valueText: 'value_text',
        valueTexts: 'value_texts',
        private: 'private',
        updatedAt: 'updated_at',
        createdAt: 'created_at'
      })
    });
  }

  static get stockTags() {
    return Object.freeze({
      table: 'stock_tags',
      fields: Object.freeze({
        userId: 'user_id',
        appId: 'app_id',
        tagId: 'tag_id',
        private: 'private',
        source: 'source',
        valueNumber: 'value_number',
        valueDate: 'value_date',
        valueText: 'value_text',
        valueTexts: 'value_texts',
        updatedAt: 'updated_at'
      })
    });
  }

  static get enums() {
    return Object.freeze({
      type: {
        app: 'app',
        blacklist: 'blacklist',
        bundle: 'bundle',
        custom: 'custom',
        giveaway: 'giveaway',
        library: 'library',
        steamBundle: 'steambundle',
        steamPackage: 'steampackage',
        tradelist: 'tradelist',
        wishlist: 'wishlist'
      },
      source: {
        user: 'user',
        sync: 'sync'
      }
    });
  }

  static get labels() {
    return Object.freeze({
      ...super.labels,
      app: 'App',
      blacklist: 'Blacklist',
      bundle: 'Bundle',
      custom: 'Custom',
      giveaway: 'Giveaway',
      library: 'Library',
      steambundle: 'Steam Bundle',
      steamBundle: 'Steam Bundle',
      steampackage: 'Steam Package',
      steamPackage: 'Steam Package',
      tradelist: 'Tradelist',
      wishlist: 'Wishlist',
      apps: 'Apps',
      subcollections: 'Subcollections'
    });
  }

  static get icons() {
    return Object.freeze({
      app: 'mdi-gamepad-variant-outline',
      blacklist: 'mdi-block-helper',
      bundle: 'mdi-package-variant-closed',
      custom: 'mdi-pencil-circle-outline',
      giveaway: 'mdi-gift-outline',
      library: 'mdi-bookshelf',
      steambundle: 'mdi-steam',
      steampackage: 'mdi-steam',
      tradelist: 'mdi-swap-horizontal-circle-outline',
      wishlist: 'mdi-heart-circle-outline'
    });
  }

  static get colors() {
    return Object.freeze({
      blacklist: 'disabled',
      library: 'success',
      tradelist: 'info',
      wishlist: 'error'
    });
  }

  static get schema() {
    return Object.freeze({
      type: 'object',
      required: ['id', 'type', 'title'],
      properties: {
        id: {
          type: 'string',
          format: 'uuid',
          title: 'ID',
          description: 'The unique identifier of the collection.'
        },
        private: {
          type: 'boolean',
          default: false,
          title: 'Private',
          description: 'Whether the collection is private.'
        },
        userId: {
          type: 'string',
          format: 'uuid',
          title: 'Created By',
          description: 'The ID of the user who owns this collection.'
        },
        type: {
          type: 'string',
          enum: Object.values(this.enums.type),
          title: 'Type',
          description: 'The type of collection.'
        },
        master: {
          type: 'boolean',
          default: false,
          title: 'Master',
          description: 'Indicates whether this is a master collection.'
        },
        title: {
          type: 'string',
          title: 'Title',
          description: 'The title of the collection.'
        },
        description: {
          type: 'string',
          nullable: true,
          title: 'Description',
          description: 'A description of the collection.'
        },
        links: {
          type: 'object',
          nullable: true,
          title: 'External Links',
          description: 'Additional links related to the collection.'
        },
        startsAt: {
          type: 'string',
          format: 'date-time',
          nullable: true,
          title: 'Starts At',
          description: 'When this collection begins, e.g. for giveaways or bundles.'
        },
        endsAt: {
          type: 'string',
          format: 'date-time',
          nullable: true,
          title: 'Ends At',
          description: 'When this collection ends, e.g. for giveaways or bundles.'
        },
        updatedAt: {
          type: 'string',
          format: 'date-time',
          nullable: true,
          title: 'Updated At',
          description: 'Timestamp when the collection was last updated.'
        },
        createdAt: {
          type: 'string',
          format: 'date-time',
          title: 'Created At',
          description: 'The date when the collection was created.'
        },
        syncedAt: {
          type: 'string',
          format: 'date-time',
          nullable: true,
          title: 'Synced At',
          description: 'Timestamp of the last synchronization with an external source, e.g. Steam.'
        }
      }
    });
  }

  async syncWithSteam() {
    if (!this.master) {
      throw new Error('Cannot sync non-master collection');
    }

    if (![
      Collection.enums.type.wishlist,
      Collection.enums.type.library
    ].includes(this.type)) {
      throw new Error('Cannot sync collection of this type');
    }

    const { error } = await this._client.functions.invoke('steam-sync', {
      body: { type: this.type, userId: this.userId }
    });

    if (error) {
      if (error instanceof FunctionsHttpError) {
        const message = await error.context.json();
        throw new Error(message.error);
      }

      throw error;
    }
  }

  /**
   * Recursively get all subcollections of this collection.
   * @param {boolean} [deep=false] - Whether to get subcollections recursively.
   * @returns {Promise<Collection[]>} The subcollections. Note these are unloaded, use `load()` to load the data.
   */
  async getSubcollections(deep = false) {
    const { table, fields } = Collection.relations;
    const { data, error } = await this._client
      .from(table)
      .select(fields.collectionId)
      .eq(fields.parentId, this.id);

    if (error) {
      throw error;
    }

    const subcollections = data.map(item => new Collection(this._client, item[fields.collectionId]));
    if (!deep) {
      return subcollections;
    }

    for (const subcollection of subcollections) {
      const subsubcollections = await subcollection.getSubcollections(deep);
      subcollections.push(...subsubcollections);
    }

    return subcollections;
  }

  /**
   * Add a subcollection to this collection.
   * @param {Collection} subcollection - The subcollection to add.
   * @returns {Promise<boolean>} Whether the subcollection was added.
   * @throws Will throw an error if the subcollection cannot be added.
   */
  async addSubcollection(subcollection) {
    if (!(subcollection instanceof Collection)) {
      throw new Error('Invalid subcollection');
    }

    if (subcollection.id === this.id) {
      throw new Error('Cannot add self as subcollection');
    }

    const { error } = await this._client
      .from(Collection.relations.table)
      .upsert({
        [Collection.relations.fields.collectionId]: subcollection.id,
        [Collection.relations.fields.parentId]: this.id
      }, {
        ignoreDuplicates: true
      });

    if (error) {
      throw error;
    }

    await this.refreshUpdatedAt();
    return true;
  }

  /**
   * Remove a subcollection from this collection.
   * @param {Collection} subcollection - The subcollection to remove.
   * @returns {Promise<boolean>} Whether the subcollection was removed.
   * @throws Will throw an error if the subcollection cannot be removed.
   */
  async removeSubcollection(subcollection) {
    if (!(subcollection instanceof Collection)) {
      throw new Error('Invalid subcollection');
    }

    const { error } = await this._client
      .from(Collection.relations.table)
      .delete()
      .eq(Collection.relations.fields.collectionId, subcollection.id)
      .eq(Collection.relations.fields.parentId, this.id);

    if (error) {
      throw error;
    }

    await this.refreshUpdatedAt();
    return true;
  }

  // TODO: Only returns max 1000 results. Remove this? Make a postgresql view instead?
  /**
   * Get all apps in this collection.
   * @param {Object} [options] - Options for fetching apps.
   * @param {boolean} [options.includeDetails=false] - Whether to include app details.
   * @param {boolean} [options.includeSubcollections=false] - Whether to include apps from subcollections.
   * @param {boolean} [options.includeTags=false] - Whether to include tags.
   * @returns {Promise<Object[]>} The apps in this collection
   */
  async getApps({
    includeDetails = false,
    includeSubcollections = false,
    includeTags = false
  } = {}) {
    const collectionIds = [this.id];
    if (includeSubcollections) {
      const subcollections = await this.getSubcollections(true);
      collectionIds.push(...subcollections.map(subcollection => subcollection.id));
    }

    const { data: apps, error: appsError } = await this._client
      .from(Collection.apps.table)
      .select('*')
      .in(Collection.apps.fields.collectionId, collectionIds);

    if (appsError) {
      throw appsError;
    }

    let appDetails = [];
    if (includeDetails && apps.length > 0) {
      const appIds = apps.map(app => app.app_id);
      appDetails = await App.query(this._client, [{
        filter: 'in',
        params: [App.fields.id, appIds]
      }]);
    }

    let tags = [];
    if (includeTags && apps.length > 0) {
      const { data: tagsData, error: tagsError } = await this._client
        .from(Collection.tags.table)
        .select('*')
        .in(Collection.tags.fields.collectionId, collectionIds);

      if (tagsError) {
        throw tagsError;
      }

      tags = this.constructor.fromDB(tagsData, Collection.tags.fields);
    }

    return apps.map(app => ({
      ...Collection.fromDB(app, Collection.apps.fields),
      ...(includeDetails ? { details: appDetails.find(({ id }) => id === app.app_id) } : {}),
      ...(includeTags ? { tags: tags.filter(tag => tag.appId === app.app_id && tag.collectionId === app.collection_id) } : {})
    }));
  }

  /**
   * Add apps to this collection. Apps already in the collection are ignored.
   * @param {Number[]|String[]} appIds - The collection app IDs to add.
   * @param {string} [source='user'] - The source of the apps.
   * @param {Object} [options] - Optional metadata.
   * @param {Map<number, string>} [options.addedAtByAppId] - Optional `added_at` ISO timestamp per app ID.
   * @returns {Promise<boolean>} Whether the apps were added
   * @throws Will throw an error if the apps cannot be added.
   */
  async addApps(appIds, source = Collection.enums.source.user, { addedAtByAppId = null } = {}) {
    if (!appIds || !Array.isArray(appIds)) {
      throw new Error('No apps to add');
    }

    if (appIds.length === 0) {
      return true;
    }

    if (!Object.values(Collection.enums.source).includes(source)) {
      throw new Error('Invalid source');
    }

    const records = appIds.map((rawAppId) => {
      const appId = Number(rawAppId);
      const addedAt = addedAtByAppId?.get(appId);
      return this.constructor.toDB({
        collectionId: this.id,
        appId,
        source,
        ...(addedAt ? { addedAt } : {})
      }, Collection.apps.fields);
    });

    const batchSize = 1000;

    // Split into batches for better performance
    for (let i = 0; i < records.length; i += batchSize) {
      const batchRecords = records.slice(i, i + batchSize);
      const { error } = await this._client
        .from(Collection.apps.table)
        .upsert(batchRecords, {
          ignoreDuplicates: true
        });

      if (error) {
        throw error;
      }
    }

    await this.refreshUpdatedAt();
    return true;
  }

  /**
   * Backfill missing `added_at` timestamps on existing members of this collection.
   * @param {Map<number, string>} addedAtByAppId - Map of app ID to ISO timestamp.
   * @returns {Promise<number>} Number of updated rows.
   */
  async backfillAddedAt(addedAtByAppId) {
    if (!addedAtByAppId?.size) {
      return 0;
    }

    const { table, fields } = Collection.apps;
    const candidates = [...addedAtByAppId.keys()];
    const updates = [];
    const batchSize = 500;

    for (let i = 0; i < candidates.length; i += batchSize) {
      const { data, error } = await this._client
        .from(table)
        .select(fields.appId)
        .eq(fields.collectionId, this.id)
        .is(fields.addedAt, null)
        .in(fields.appId, candidates.slice(i, i + batchSize));

      if (error) {
        throw error;
      }

      for (const row of data || []) {
        const appId = Number(row[fields.appId]);
        const addedAt = addedAtByAppId.get(appId);
        if (addedAt) {
          updates.push(this.constructor.toDB({ collectionId: this.id, appId, addedAt }, fields));
        }
      }
    }

    const onConflict = [fields.collectionId, fields.appId].join(',');
    for (let i = 0; i < updates.length; i += batchSize) {
      const { error } = await this._client
        .from(table)
        .upsert(updates.slice(i, i + batchSize), { onConflict });

      if (error) {
        throw error;
      }
    }

    return updates.length;
  }

  /**
   * Remove apps from this collection.
   * @param {string[]|number[]} appIds - The IDs of the apps to remove.
   * @returns {Promise<boolean>} Whether the apps were removed.
   * @throws Will throw an error if the apps cannot be removed.
   */
  async removeApps(appIds) {
    if (!appIds || !Array.isArray(appIds)) {
      throw new Error('No apps to remove');
    }

    if (appIds.length === 0) {
      return true;
    }

    const uniqueAppIds = [...new Set(appIds)];
    const batchSize = 2000;

    // Batch sequentially to avoid statement timeouts and lock contention on master/matches triggers
    for (let i = 0; i < uniqueAppIds.length; i += batchSize) {
      const batchApps = uniqueAppIds.slice(i, i + batchSize);
      const { error } = await this._client.rpc('bulk_remove_collection_apps', {
        p_collection_id: this.id,
        p_apps: batchApps
      });

      if (error) {
        if (error instanceof FunctionsHttpError) {
          const message = await error.context.json();
          throw new Error(message.error);
        }

        throw error;
      }
    }

    await this.refreshUpdatedAt();
    return true;
  }

  /**
   * Empty all apps from this collection.
   * @returns {Promise<boolean>} Whether the apps were emptied.
   * @throws Will throw an error if the apps cannot be emptied.
   */
  async empty() {
    const { error } = await this._client
      .from(Collection.apps.table)
      .delete()
      .eq(Collection.apps.fields.collectionId, this.id);

    if (error) {
      throw error;
    }

    await this.refreshUpdatedAt();
    return true;
  }

  /**
   * Refreshes the `updated_at` timestamp of the collection to the current time.
   * @returns {Promise<boolean>} Whether the timestamp was refreshed.
   * @throws Will throw an error if the timestamp cannot be refreshed.
   */
  async refreshUpdatedAt() {
    const { error } = await this._client
      .from(Collection.table)
      .update({ [Collection.fields.updatedAt]: new Date().toISOString() })
      .eq(Collection.fields.id, this.id);

    if (error) {
      throw error;
    }

    return true;
  }

  /**
   * Get a master collection by type.
   * @param {import('@supabase/supabase-js').SupabaseClient} supabase - The Supabase client.
   * @param {string} userId - The ID of the user.
   * @param {string} type - The type of collection.
   * @returns {Promise<Collection|null>} The master collection, or null if not found.
   */
  static async getMasterCollection(supabase, userId, type) {
    if (!supabase || !userId || !type) {
      throw new Error('Missing required parameters');
    }

    if (![
      this.enums.type.tradelist,
      this.enums.type.wishlist,
      this.enums.type.library,
      this.enums.type.blacklist
    ].includes(type)) {
      throw new Error('Invalid collection type');
    }

    const { data, error } = await supabase
      .from(this.table)
      .select('*')
      .eq(this.fields.userId, userId)
      .eq(this.fields.master, true)
      .eq(this.fields.type, type);

    if (error) {
      throw error;
    }

    if (!data || data.length === 0) {
      return null;
    }

    return new Collection(supabase, this.fromDB(data[0]));
  }

  static getMasterLibrary(supabase, userId) {
    return this.getMasterCollection(supabase, userId, this.enums.type.library);
  }

  static getMasterTradelist(supabase, userId) {
    return this.getMasterCollection(supabase, userId, this.enums.type.tradelist);
  }

  static getMasterWishlist(supabase, userId) {
    return this.getMasterCollection(supabase, userId, this.enums.type.wishlist);
  }

  static getMasterBlacklist(supabase, userId) {
    return this.getMasterCollection(supabase, userId, this.enums.type.blacklist);
  }

  /**
   * Get all app IDs of the user master collection.
   * @param {import('@supabase/supabase-js').SupabaseClient} supabase - The Supabase client.
   * @param {string} userId - The ID of the user.
   * @param {string} [source] - The source of the apps.
   * @param {string[]} [types] - Limit to these master collection types.
   * @param {number[]} [appIds] - Limit results to these app IDs.
   * @returns {Promise<Object>} The app IDs list per collection type.
   */
  static async getMasterCollectionsApps(supabase, userId, source, types, appIds) {
    if (!supabase || !userId) {
      throw new Error('Missing required parameters');
    }

    if (source && !Object.values(Collection.enums.source).includes(source)) {
      throw new Error('Invalid source');
    }

    if (appIds && !Array.isArray(appIds)) {
      throw new Error('Invalid app IDs');
    }

    const { data, error } = await supabase
      .rpc('get_master_collections_apps', {
        p_user_id: userId,
        p_source: source,
        p_types: types,
        p_app_ids: appIds
      })
      .single();

    if (error) {
      throw error;
    }

    if (!data) {
      return null;
    }

    return data;
  }

  /**
   * Get filtered app IDs of the user collections.
   * @param {import('@supabase/supabase-js').SupabaseClient} supabase - The Supabase client.
   * @param {Object} [options] - Options for filtering apps.
   * @param {string[]} [options.onlyCollectionIds] - Only include apps from these collection IDs.
   * @param {string[]} [options.excludeCollectionIds] - Exclude apps from these collection IDs.
   * @param {boolean} [options.anyCollections=false] - Whether to use OR instead of AND when filtering by multiple collection IDs.
   * @param {number[]} [options.includeAppIds] - Include these app IDs in addition to collection filters.
   * @param {number[]} [options.excludeAppIds] - Exclude these app IDs.
   * @param {number[]} [options.onlyAppIds] - Only include these app IDs.
   * @param {string[]} [options.baseCollectionIds] - Restrict results to direct members of these collections (plus `includeAppIds`).
   * @param {Object[]} [options.tagFilters] - Tag filter descriptors passed to the RPC.
   * @param {string} [options.sortBy] - Sort field.
   * @param {string} [options.sortOrder='asc'] - Sort direction.
   * @returns {Promise<Object[]>} The filtered app IDs list.
   */
  static getCollectionFilteredApps(supabase, {
    onlyCollectionIds = null,
    excludeCollectionIds = null,
    anyCollections = false,
    includeAppIds = null,
    excludeAppIds = null,
    onlyAppIds = null,
    baseCollectionIds = null,
    tagFilters = null,
    sortBy = null,
    sortOrder = 'asc'
  } = {}) {
    if (!supabase) {
      throw new Error('Missing required parameters');
    }

    if ([onlyCollectionIds, excludeCollectionIds, includeAppIds, excludeAppIds, onlyAppIds, baseCollectionIds].some(ids => ids && !Array.isArray(ids))) {
      throw new Error('Invalid collection IDs');
    }

    if (tagFilters != null && !Array.isArray(tagFilters)) {
      throw new Error('Invalid tag filters');
    }

    return supabase.rpc('get_collection_filtered_apps', {
      p_only_collection_ids: onlyCollectionIds,
      p_exclude_collection_ids: excludeCollectionIds,
      p_any_collections: Boolean(anyCollections),
      p_include_app_ids: includeAppIds,
      p_exclude_app_ids: excludeAppIds,
      p_only_app_ids: onlyAppIds,
      p_base_collection_ids: baseCollectionIds,
      p_tag_filters: tagFilters,
      p_sort_by: sortBy,
      p_sort_order: sortOrder
    });
  }

  /**
   * Get all app IDs in a collection. Loads the full list, so prefer `filterAppIds`
   * when only checking membership of specific apps.
   * @param {import('@supabase/supabase-js').SupabaseClient} supabase - The Supabase client.
   * @param {string} collectionId - The collection ID.
   * @returns {Promise<number[]>} The app IDs in the collection.
   * @throws Will throw an error if the apps cannot be fetched.
   */
  static async getAppIds(supabase, collectionId) {
    if (!supabase || !collectionId) {
      throw new Error('Missing required parameters');
    }

    const batchSize = 1000;
    const appIds = [];
    let rangeStart = 0;

    while (true) {
      const { data, error } = await supabase
        .from(Collection.apps.table)
        .select(Collection.apps.fields.appId)
        .eq(Collection.apps.fields.collectionId, collectionId)
        .order(Collection.apps.fields.appId)
        .range(rangeStart, rangeStart + batchSize - 1);

      if (error) {
        throw error;
      }

      if (!data?.length) {
        break;
      }

      appIds.push(...data.map(record => record[Collection.apps.fields.appId]));

      if (data.length < batchSize) {
        break;
      }

      rangeStart += batchSize;
    }

    return appIds;
  }

  /**
   * Filter the given app IDs down to the ones that are in a collection.
   * @param {import('@supabase/supabase-js').SupabaseClient} supabase - The Supabase client.
   * @param {string} collectionId - The collection ID.
   * @param {number[]} appIds - The app IDs to filter.
   * @returns {Promise<number[]>} The app IDs that belong to the collection.
   * @throws Will throw an error if the apps cannot be fetched.
   */
  static async filterAppIds(supabase, collectionId, appIds) {
    if (!supabase || !collectionId) {
      throw new Error('Missing required parameters');
    }

    if (!appIds?.length) {
      return [];
    }

    const uniqueAppIds = [...new Set(appIds)];
    const batchSize = 500;
    const matchedAppIds = [];

    // Split into batches to stay within PostgREST URL limits
    for (let i = 0; i < uniqueAppIds.length; i += batchSize) {
      const batchAppIds = uniqueAppIds.slice(i, i + batchSize);
      const { data, error } = await supabase
        .from(Collection.apps.table)
        .select(Collection.apps.fields.appId)
        .eq(Collection.apps.fields.collectionId, collectionId)
        .in(Collection.apps.fields.appId, batchAppIds);

      if (error) {
        throw error;
      }

      matchedAppIds.push(...data.map(record => record[Collection.apps.fields.appId]));
    }

    return matchedAppIds;
  }

  /**
   * Create a master collection.
   * @param {import('@supabase/supabase-js').SupabaseClient} supabase - The Supabase client.
   * @param {string} userId - The ID of the user.
   * @param {string} type - The type of collection.
   * @returns {Promise<Collection>} The created master collection.
   * @throws Will throw an error if the master collection cannot be created (e.g. already exists).
   */
  static async createMasterCollection(supabase, userId, type) {
    if (!supabase || !userId || !type) {
      throw new Error('Missing required parameters');
    }

    if (![
      this.enums.type.tradelist,
      this.enums.type.wishlist,
      this.enums.type.library,
      this.enums.type.blacklist
    ].includes(type)) {
      throw new Error('Invalid collection type');
    }

    try {
      const user = new User(supabase, userId);
      await user.load();

      let title, description, links;
      switch (type) {
        case this.enums.type.tradelist:
          title = `${user.displayName || user.steamId}'s tradelist`;
          description = 'Everything I have for trade';
          links = [];
          break;
        case this.enums.type.wishlist:
          title = `${user.displayName || user.steamId}'s wishlist`;
          description = 'Everything I want to have';
          links = [{
            title: 'Steam Wishlist',
            icon: 'mdi-steam',
            url: `https://store.steampowered.com/wishlist/profiles/${user.steamId}`
          }];
          break;
        case this.enums.type.library:
          title = `${user.displayName || user.steamId}'s library`;
          description = 'Everything I own';
          links = [{
            title: 'Steam Library',
            icon: 'mdi-steam',
            url: `https://steamcommunity.com/profiles/${user.steamId}/games/?tab=all`
          }, {
            title: 'SteamDB Calculator',
            icon: 'icon-steamdb',
            url: `https://steamdb.info/calculator/${user.steamId}?all_games`
          }];
          break;
        case this.enums.type.blacklist:
          title = `${user.displayName || user.steamId}'s blacklist`;
          description = 'Everything I don\'t want';
          links = [];
          break;
        default:
          break;
      }

      const collection = new Collection(supabase, {
        private: false,
        userId,
        type,
        master: true,
        title,
        description,
        links
      });

      await collection.save();
      return collection;
    } catch (error) {
      error.error = error.message;
      error.type = type;
      error.userId = userId;
      error.message = 'Failed to create master collection';
      throw error;
    }
  }

  static async #fetchBatched(buildQuery, { appIds = null, appIdField, batchSize = 500, orderFields = [] }) {
    const rows = [];

    if (appIds) {
      const uniqueAppIds = [...new Set(appIds)];

      // Split into batches to stay within PostgREST URL limits
      for (let i = 0; i < uniqueAppIds.length; i += batchSize) {
        const { data, error } = await buildQuery().in(appIdField, uniqueAppIds.slice(i, i + batchSize));
        if (error) {
          throw error;
        }

        rows.push(...data);
      }

      return rows;
    }

    const pageSize = 1000;
    for (let rangeStart = 0; ; rangeStart += pageSize) {
      let query = buildQuery();
      for (const field of orderFields) {
        query = query.order(field);
      }

      const { data, error } = await query.range(rangeStart, rangeStart + pageSize - 1);
      if (error) {
        throw error;
      }

      if (!data?.length) {
        break;
      }

      rows.push(...data);

      if (data.length < pageSize) {
        break;
      }
    }

    return rows;
  }

  static async #upsertBatched(supabase, { table, fields }, data, onConflictFields, { overwrite = true, batchSize = 1000 } = {}) {
    const onConflict = onConflictFields.join(',');
    const records = (Array.isArray(data) ? data : [data]).map(record => Collection.toDB(record, fields));
    const upsertedRows = [];

    for (let i = 0; i < records.length; i += batchSize) {
      const { data: upserted, error } = await supabase
        .from(table)
        .upsert(records.slice(i, i + batchSize), { onConflict, ignoreDuplicates: !overwrite })
        .select();

      if (error) {
        throw error;
      }

      upsertedRows.push(...upserted);
    }

    return upsertedRows.map(record => Collection.fromDB(record, fields));
  }

  /**
   * Get tags for a collection.
   * @param {import('@supabase/supabase-js').SupabaseClient} supabase - The Supabase client.
   * @param {Object} filter - The filter options.
   * @param {string} filter.collectionId - The collection ID.
   * @param {number} [filter.tagId] - Only include this tag ID.
   * @param {number[]} [filter.appIds] - Only include these app IDs.
   * @returns {Promise<Object[]>} The tag rows.
   */
  static async getTags(supabase, { collectionId, tagId = null, appIds = null } = {}) {
    if (!supabase || !collectionId) {
      throw new Error('Missing required parameters');
    }

    if (appIds?.length === 0) {
      return [];
    }

    const { fields, table } = Collection.tags;
    const rows = await Collection.#fetchBatched(() => {
      const query = supabase.from(table).select('*')
        .eq(fields.collectionId, collectionId);
      return tagId != null ? query.eq(fields.tagId, tagId) : query;
    }, {
      appIds,
      appIdField: fields.appId,
      orderFields: [fields.appId, fields.tagId]
    });

    return rows.map(record => Collection.fromDB(record, fields));
  }

  /**
   * Attach tags to apps in a collection, optionally overwriting the value of tags that already exist.
   * @param {import('@supabase/supabase-js').SupabaseClient} supabase - The Supabase client.
   * @param {Object|Object[]} data - Tag row data (`collectionId`, `appId`, `tagId` and typed value columns), or an array of rows.
   * @param {Object} [options] - Options.
   * @param {boolean} [options.overwrite=true] - Whether an existing tag value is replaced.
   * @returns {Promise<Object[]>} The created (or updated) tag rows.
   */
  static async upsertTags(supabase, data, { overwrite = true } = {}) {
    if (!supabase || !data) {
      throw new Error('Missing required parameters');
    }

    const { fields } = Collection.tags;
    return Collection.#upsertBatched(supabase, Collection.tags, data, [fields.collectionId, fields.appId, fields.tagId], { overwrite });
  }

  /**
   * Update the value of a tag attached to an app in a collection.
   * @param {import('@supabase/supabase-js').SupabaseClient} supabase - The Supabase client.
   * @param {Object} key - The tag row identity (`collectionId`, `appId`, `tagId`).
   * @param {Object} patch - The camelCase fields to update (e.g. `{ valueNumber: 2, private: true }`).
   * @returns {Promise<Object[]>} The updated tag rows.
   */
  static async updateTag(supabase, { collectionId, appId, tagId }, patch) {
    if (!supabase || !collectionId || !appId || !tagId || !patch) {
      throw new Error('Missing required parameters');
    }

    const { data: updated, error } = await supabase
      .from(Collection.tags.table)
      .update(Collection.toDB(patch, Collection.tags.fields))
      .match(Collection.toDB({ collectionId, appId, tagId }, Collection.tags.fields))
      .select();

    if (error) {
      throw error;
    }

    return updated.map(record => Collection.fromDB(record, Collection.tags.fields));
  }

  /**
   * Remove a tag from an app in a collection.
   * @param {import('@supabase/supabase-js').SupabaseClient} supabase - The Supabase client.
   * @param {Object} key - The tag row identity (`collectionId`, `appId`, `tagId`).
   * @returns {Promise<Object[]>} The removed tag rows.
   */
  static async deleteTag(supabase, { collectionId, appId, tagId }) {
    if (!supabase || !collectionId || !appId || !tagId) {
      throw new Error('Missing required parameters');
    }

    const { data: deleted, error } = await supabase
      .from(Collection.tags.table)
      .delete()
      .match(Collection.toDB({ collectionId, appId, tagId }, Collection.tags.fields))
      .select();

    if (error) {
      throw error;
    }

    return deleted.map(record => Collection.fromDB(record, Collection.tags.fields));
  }

  /**
   * Remove a tag from several apps in a collection.
   * @param {import('@supabase/supabase-js').SupabaseClient} supabase - The Supabase client.
   * @param {Object} key - The tag filter.
   * @param {string} key.collectionId - The collection ID.
   * @param {number} key.tagId - The tag ID.
   * @param {number[]} key.appIds - The app IDs.
   * @returns {Promise<boolean>} Whether the tags were removed.
   */
  static async deleteTags(supabase, { collectionId, tagId, appIds }) {
    if (!supabase || !collectionId || !tagId || !Array.isArray(appIds)) {
      throw new Error('Missing required parameters');
    }

    const uniqueAppIds = [...new Set(appIds)];
    if (uniqueAppIds.length === 0) {
      return true;
    }

    const { fields } = Collection.tags;
    const batchSize = 500;

    for (let i = 0; i < uniqueAppIds.length; i += batchSize) {
      const batchAppIds = uniqueAppIds.slice(i, i + batchSize);
      const { error } = await supabase
        .from(Collection.tags.table)
        .delete()
        .eq(fields.collectionId, collectionId)
        .eq(fields.tagId, tagId)
        .in(fields.appId, batchAppIds);

      if (error) {
        throw error;
      }
    }

    return true;
  }

  /**
   * Get stock tags.
   * @param {import('@supabase/supabase-js').SupabaseClient} supabase - The Supabase client.
   * @param {Object} [filter] - The filter options.
   * @param {string} [filter.userId] - Only include this user's stock tags.
   * @param {number[]} [filter.appIds] - Only include these app IDs.
   * @param {number} [filter.tagId] - Only include this tag ID.
   * @returns {Promise<Object[]>} The stock tag rows.
   */
  static async getStockTags(supabase, { userId = null, appIds = null, tagId = null } = {}) {
    if (!supabase) {
      throw new Error('Missing required parameters');
    }

    if (appIds && !Array.isArray(appIds)) {
      throw new Error('Invalid app IDs');
    }

    if (appIds?.length === 0) {
      return [];
    }

    const { fields, table } = Collection.stockTags;
    const rows = await Collection.#fetchBatched(() => {
      let query = supabase.from(table).select('*');
      if (userId) {
        query = query.eq(fields.userId, userId);
      }
      if (tagId != null) {
        query = query.eq(fields.tagId, tagId);
      }

      return query;
    }, {
      appIds,
      appIdField: fields.appId,
      batchSize: 200,
      orderFields: [fields.appId, fields.tagId]
    });

    return rows.map(record => Collection.fromDB(record, fields));
  }

  /**
   * Create or update stock tags.
   * @param {import('@supabase/supabase-js').SupabaseClient} supabase - The Supabase client.
   * @param {Object|Object[]} data - The stock tag rows.
   * @param {Object} [options] - Options.
   * @param {boolean} [options.overwrite=true] - Whether existing stock tags are replaced.
   * @returns {Promise<Object[]>} The upserted stock tag rows.
   */
  static async upsertStockTags(supabase, data, { overwrite = true } = {}) {
    if (!supabase || !data) {
      throw new Error('Missing required parameters');
    }

    const { fields } = Collection.stockTags;
    return Collection.#upsertBatched(supabase, Collection.stockTags, data, [fields.userId, fields.appId, fields.tagId], { overwrite });
  }

  /**
   * Update a stock tag.
   * @param {import('@supabase/supabase-js').SupabaseClient} supabase - The Supabase client.
   * @param {Object} key - The stock tag identity (`userId`, `appId`, `tagId`).
   * @param {Object} patch - The camelCase fields to update.
   * @returns {Promise<Object[]>} The updated stock tag rows.
   */
  static async updateStockTag(supabase, { userId, appId, tagId }, patch) {
    if (!supabase || !userId || !appId || !tagId || !patch) {
      throw new Error('Missing required parameters');
    }

    const { fields, table } = Collection.stockTags;
    const { data: updated, error } = await supabase
      .from(table)
      .update(Collection.toDB(patch, fields))
      .match(Collection.toDB({ userId, appId, tagId }, fields))
      .select();

    if (error) {
      throw error;
    }

    return updated.map(record => Collection.fromDB(record, fields));
  }

  /**
   * Delete a stock tag.
   * @param {import('@supabase/supabase-js').SupabaseClient} supabase - The Supabase client.
   * @param {Object} key - The stock tag identity (`userId`, `appId`, `tagId`).
   * @returns {Promise<Object[]>} The deleted stock tag rows.
   */
  static async deleteStockTag(supabase, { userId, appId, tagId }) {
    if (!supabase || !userId || !appId || !tagId) {
      throw new Error('Missing required parameters');
    }

    const { fields, table } = Collection.stockTags;
    const { data: deleted, error } = await supabase
      .from(table)
      .delete()
      .match(Collection.toDB({ userId, appId, tagId }, fields))
      .select();

    if (error) {
      throw error;
    }

    return deleted.map(record => Collection.fromDB(record, fields));
  }

  /**
   * Save a mixed batch of collection-scoped and manual stock-scoped app tags,
   * automatically skipping vault-backed apps for manual stock writes.
   *
   * @param {import('@supabase/supabase-js').SupabaseClient} supabase - The Supabase client.
   * @param {Object} options - Save options.
   * @param {string} [options.collectionId] - Default collection ID for collection-scoped rows.
   * @param {string} [options.userId] - Owner user ID for stock-scoped rows.
   * @param {Object[]} options.rows - Tag rows (`appId`, `tagId`, `slug`, `value`, `private`, `target`, `remove`).
   * @param {boolean} [options.overwrite=true] - Whether existing collection tag values are replaced.
   * @returns {Promise<void>}
   */
  static async saveAppTags(supabase, { collectionId = null, userId = null, rows = [], overwrite = true } = {}) {
    if (!supabase || !rows.length) {
      return;
    }

    const removals = rows.filter(row => row.remove);
    const upserts = rows.filter(row => !row.remove);

    if (removals.length > 0) {
      await Promise.all(removals.map(row => (
        row.target === 'stock' && userId
          ? Collection.deleteStockTag(supabase, { userId, appId: row.appId, tagId: row.tagId })
          : Collection.deleteTag(supabase, { collectionId: row.collectionId ?? collectionId, appId: row.appId, tagId: row.tagId })
      )));
    }

    const collectionRows = upserts.filter(row => row.target !== 'stock');
    if (collectionRows.length > 0) {
      await Collection.upsertTags(supabase, collectionRows.map(row => ({
        collectionId: row.collectionId ?? collectionId,
        appId: row.appId,
        tagId: row.tagId,
        private: Boolean(row.private),
        ...Tag.toTypedColumns(row.slug, row.value)
      })), { overwrite });
    }

    const stockRows = upserts.filter(row => row.target === 'stock' && userId);
    if (stockRows.length > 0) {
      const existingStock = await Collection.getStockTags(supabase, {
        userId,
        appIds: [...new Set(stockRows.map(row => row.appId))]
      });
      const vaultBacked = new Set(existingStock
        .filter(row => row.source === Tag.enums.stockSource.vault)
        .map(row => String(row.appId)));
      const writable = stockRows.filter(row => !vaultBacked.has(String(row.appId)));

      if (writable.length > 0) {
        await Collection.upsertStockTags(supabase, writable.map(row => ({
          userId,
          appId: row.appId,
          tagId: row.tagId,
          private: Boolean(row.private),
          source: Tag.enums.stockSource.manual,
          ...Tag.toTypedColumns(row.slug, row.value, { isRollup: true })
        })));
      }
    }
  }

  /**
   * Get all collection IDs in a user's master tradelist hierarchy.
   *
   * @param {import('@supabase/supabase-js').SupabaseClient} supabase - The Supabase client.
   * @param {string} userId - The user ID.
   * @returns {Promise<string[]>} Collection IDs in the tradelist hierarchy.
   */
  static async getTradelistIds(supabase, userId) {
    if (!supabase || !userId) {
      return [];
    }

    const { data, error } = await supabase.rpc('get_tradelist_collection_ids', {
      p_user_id: userId
    });

    if (error) {
      throw error;
    }

    return data || [];
  }

  /**
   * Get combined tradelist apps for a user.
   * @param {import('@supabase/supabase-js').SupabaseClient} supabase - The Supabase client.
   * @param {string} userId - The user ID.
   * @param {number[]} appIds - The app IDs.
   * @returns {Promise<Array<{ appId: number, groupKey: string, siblingAppIds: number[], hasStandalone: boolean }>>} The combined tradelist app rows.
   */
  static async getCombinedTradelistApps(supabase, userId, appIds) {
    if (!supabase || !userId) {
      throw new Error('Missing required parameters');
    }

    if (appIds != null && !Array.isArray(appIds)) {
      throw new Error('Invalid app IDs');
    }

    if (!appIds?.length) {
      return [];
    }

    const { data, error } = await supabase.rpc('get_combined_tradelist_apps', {
      p_user_id: userId,
      p_app_ids: appIds
    });

    if (error) {
      throw error;
    }

    return (data || []).map(row => ({
      appId: Number(row.app_id),
      groupKey: row.group_key,
      siblingAppIds: (row.sibling_app_ids || []).map(Number),
      hasStandalone: Boolean(row.has_standalone)
    }));
  }
}
