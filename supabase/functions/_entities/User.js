import { FunctionsHttpError } from '@supabase/supabase-js';
import { Entity } from './BaseEntity.js';
import countries from '../_assets/countries.json' with { type: 'json' };

export class User extends Entity {
  static get table() {
    return 'users';
  }

  static get fields() {
    return Object.freeze({
      id: 'id',
      steamId: 'steam_id',
      discordId: 'discord_id',
      customUrl: 'custom_url',
      displayName: 'display_name',
      avatar: 'avatar',
      background: 'background',
      bio: 'bio',
      region: 'region',
      publicKey: 'public_key',
      updatedAt: 'updated_at',
      createdAt: 'created_at'
    });
  }

  static get credentials() {
    return Object.freeze({
      table: 'credentials',
      fields: Object.freeze({
        userId: 'user_id',
        encryptedData: 'encrypted_data',
        iv: 'iv',
        version: 'version',
        salt: 'salt',
        hint: 'hint',
        updatedAt: 'updated_at',
        createdAt: 'created_at'
      })
    });
  }

  static get preferences() {
    return Object.freeze({
      table: 'preferences',
      fields: Object.freeze({
        userId: 'user_id',
        appLinks: 'app_links',
        appColumns: 'app_columns',
        darkMode: 'dark_mode',
        dashboardWidgets: 'dashboard_widgets',
        enabledNotifications: 'enabled_notifications',
        trackVaultCopies: 'track_vault_copies',
        automaticLibrarySync: 'automatic_library_sync',
        automaticWishlistSync: 'automatic_wishlist_sync',
        automaticTradeSync: 'automatic_trade_sync',
        incomingCriteria: 'incoming_criteria',
        exportFormats: 'export_formats',
        tutorialStep: 'tutorial_step',
        updatedAt: 'updated_at',
        createdAt: 'created_at'
      })
    });
  }

  static get notifications() {
    return Object.freeze({
      table: 'notifications',
      fields: Object.freeze({
        id: 'id',
        userId: 'user_id',
        type: 'type',
        link: 'link',
        read: 'read',
        createdAt: 'created_at'
      })
    });
  }

  static get statistics() {
    return Object.freeze({
      table: 'user_statistics',
      fields: Object.freeze({
        userId: 'user_id',
        lastActiveAt: 'last_active_at',
        avgCommunication: 'avg_communication',
        avgFairness: 'avg_fairness',
        avgHelpfulness: 'avg_helpfulness',
        avgSpeed: 'avg_speed',
        lastGivenReview: 'last_given_review_id',
        lastReceivedReview: 'last_received_review_id',
        lastTrade: 'latest_trade_id',
        lastVaultReceived: 'latest_received_app_id',
        totalAbortedTrades: 'trades_aborted',
        totalAcceptedTrades: 'trades_accepted',
        totalBlacklist: 'master_blacklist_apps',
        totalCollections: 'total_collections',
        totalCompletedTrades: 'trades_completed',
        totalCounteredTrades: 'trades_countered',
        totalDeclinedTrades: 'trades_declined',
        totalDisputedTrades: 'trades_disputed',
        totalLibrary: 'master_library_apps',
        totalPendingTrades: 'trades_pending',
        totalReviews: 'total_reviews',
        totalReviewsGiven: 'reviews_given',
        totalReviewsReceived: 'reviews_received',
        totalTradelist: 'master_tradelist_apps',
        totalUniqueTrades: 'completed_trades_distinct_users',
        totalVaultMine: 'vault_entries_mine',
        totalVaultReceived: 'vault_entries_received',
        totalWishlist: 'master_wishlist_apps'
      })
    });
  }

  static get tradePartners() {
    return Object.freeze({
      table: 'trade_partners',
      fields: Object.freeze({
        userId: 'user_id',
        partnerId: 'partner_id',
        totalCompletedTrades: 'total_completed_trades'
      })
    });
  }

  static get matchResultFields() {
    return Object.freeze({
      userId: 'user_id',
      steamId: 'steam_id',
      customUrl: 'custom_url',
      displayName: 'display_name',
      avatar: 'avatar',
      bio: 'bio',
      region: 'region',
      discordNotifiable: 'discord_notifiable',
      lastActiveAt: 'last_active_at',
      tradesCompleted: 'trades_completed',
      tradesDisputed: 'trades_disputed',
      tradesWithCaller: 'trades_with_caller',
      haveAppIds: 'have_app_ids',
      wantAppIds: 'want_app_ids',
      haveCount: 'have_count',
      wantCount: 'want_count',
      matchScore: 'match_score',
      totalCount: 'total_count'
    });
  }

  static get enums() {
    return Object.freeze({
      country: countries.reduce((acc, country) => {
        acc[country.alpha2] = country.alpha2;
        return acc;
      }, {}),
      widget: Object.freeze({
        welcome: 'welcome',
        usersOnline: 'users_online',
        stats: 'stats',
        tradeActivity: 'trade_activity',
        bundles: 'bundles',
        changelog: 'changelog'
      }),
      notification: Object.freeze({
        newTrade: 'new_trade',
        acceptedTrade: 'accepted_trade',
        newVaultEntry: 'new_vault_entry',
        unreadMessages: 'unread_messages',
        disputedTrade: 'disputed_trade',
        resolvedTrade: 'resolved_trade'
      })
    });
  }

  static get schema() {
    return Object.freeze({
      type: 'object',
      required: ['id', 'steamId'],
      properties: {
        id: { type: 'string', format: 'uuid', title: 'ID', description: 'The unique identifier of the user.' },
        steamId: { type: 'string', title: 'Steam ID', description: 'The SteamID64 of the linked Steam account.' },
        discordId: { type: 'string', nullable: true, title: 'Discord ID', description: 'The User ID of the linked Discord account.' },
        customUrl: { type: 'string', nullable: true, title: 'Custom URL', description: 'Your unique profile URL.' },
        displayName: { type: 'string', nullable: true, title: 'Display Name', description: 'The name that will be displayed to other users.' },
        avatar: { type: 'string', nullable: true, title: 'Avatar', description: 'Set a custom avatar, or leave blank to use your Steam avatar.' },
        background: { type: 'string', nullable: true, title: 'Background', description: 'Image that will be displayed as the background of your profile.' },
        bio: { type: 'string', nullable: true, title: 'Bio', description: 'A short description of yourself or anything you want to tell other traders.' },
        region: {
          type: 'string',
          enum: Object.values(this.enums.country),
          nullable: true,
          title: 'Region',
          description: 'The Steam account region that will be used to activate product keys on Steam.'
        },
        publicKey: { type: 'string', nullable: true, title: 'Encryption Key', description: 'Public key for vault encryption.' },
        updatedAt: { type: 'string', format: 'date-time', nullable: true, title: 'Modified', description: 'The timestamp when the user was last updated.' },
        createdAt: { type: 'string', format: 'date-time', title: 'Joined', description: 'The date you joined the site.' }
      }
    });
  }

  static get labels() {
    return Object.freeze({
      ...super.labels,
      ...countries.reduce((acc, country) => {
        acc[country.alpha2] = country.name;
        return acc;
      }, {}),

      welcome: 'Welcome',
      changelog: 'Changelog',
      stats: 'Statistics',
      tradeActivity: 'Trade Activity',
      usersOnline: 'Users Online',
      bundles: 'Active Bundles',

      newTrade: 'New Trade',
      acceptedTrade: 'Accepted Trade',
      newVaultEntry: 'New Vault Entry',
      unreadMessages: 'Unread Messages',
      disputedTrade: 'Disputed Trade',
      resolvedTrade: 'Resolved Trade',

      avgCommunication: 'Average Communication',
      avgFairness: 'Average Fairness',
      avgHelpfulness: 'Average Helpfulness',
      avgSpeed: 'Average Responsiveness Speed',

      totalAbortedTrades: 'Total Aborted Trades',
      totalAcceptedTrades: 'Total Accepted Trades',
      totalBlacklist: 'Total Apps in Blacklist',
      totalCollections: 'Total Collections',
      totalCompletedTrades: 'Total Completed Trades',
      totalCounteredTrades: 'Total Countered Trades',
      totalDeclinedTrades: 'Total Declined Trades',
      totalDisputedTrades: 'Total Disputed Trades',
      totalLibrary: 'Total Apps in Library',
      totalPendingTrades: 'Total Trades Pending',
      totalReviews: 'Total Reviews',
      totalReviewsGiven: 'Total Reviews Given',
      totalReviewsReceived: 'Total Reviews Received',
      totalTradelist: 'Total Apps in Tradelist',
      totalUniqueTrades: 'Total trades with unique users',
      totalVaultMine: 'My Total Vault Entries',
      totalVaultReceived: 'Total Vault Entries Received',
      totalWishlist: 'Total Apps in Wishlist',

      trackVaultCopies: 'Track Vault Counts',
      automaticLibrarySync: 'Automatic Library Sync',
      automaticWishlistSync: 'Automatic Wishlist Sync',
      automaticTradeSync: 'Automatic Trade Sync',
      tutorialStep: 'Tutorial Step'
    });
  }

  static get shortLabels() {
    return Object.freeze({
      avgSpeed: 'Speed',
      totalAcceptedTrades: 'Accepted Trades',
      totalCompletedTrades: 'Completed Trades',
      totalDeclinedTrades: 'Declined Trades',
      totalDisputedTrades: 'Disputed Trades',
      totalLibrary: 'Library',
      totalReviewsReceived: 'Reviews Received',
      totalUniqueTrades: 'Unique Trades'
    });
  }

  static get descriptions() {
    return Object.freeze({
      ...super.descriptions,
      newTrade: 'You received a new trade offer',
      acceptedTrade: 'Your trade offer was accepted',
      newVaultEntry: 'You received a new item in your vault',
      unreadMessages: 'You have unread messages',
      disputedTrade: 'Your trade has been disputed',
      resolvedTrade: 'Your trade dispute has been resolved',
      trackVaultCopies: 'Automatically updates the \'Count\' tag in your tradelist to match the number of unspent copies you own in your vault.',
      automaticLibrarySync: 'Periodically synchronize your Steam library with your master collection',
      automaticWishlistSync: 'Periodically synchronize your Steam wishlist with your master collection',
      automaticTradeSync: 'Automatically update your collections after each trade. Received apps enter your library and leave your wishlist. Traded apps leave their tradelist unless a \'Count\' tag is decremented instead, dropping the app at zero.'
    });
  }

  /**
   * Logs in a user with a Steam OpenID login.
   * @param {SupabaseClient} supabase - The Supabase client.
   * @param {string} verify - The OpenID verification URL.
   * @param {string} impersonate - The SteamID64 of the user to impersonate (admin-only).
   * @returns {Promise<User>} The logged-in user.
   * @throws {Error} If the login fails.
   */
  static async login(supabase, verify, impersonate) {
    const { data, error: loginError } = await supabase.functions.invoke('login', {
      body: { verify, impersonate }
    });

    if (loginError) {
      if (loginError instanceof FunctionsHttpError) {
        const message = await loginError.context.json();
        throw new Error(message.error);
      }

      throw loginError;
    }

    const loginToken = data?.loginToken;
    if (!loginToken) {
      throw new Error('Received no login token');
    }

    await supabase.auth.signOut();

    const { data: { user: authUser }, error } = await supabase.auth.verifyOtp({
      token_hash: loginToken,
      type: 'email'
    });

    if (error) {
      throw error;
    }

    return new User(supabase, authUser.id);
  }

  /**
   * Loads the user's latest public Steam profile details.
   * @returns {Promise<Object>} The Steam profile data.
   * @throws {Error} If the request fails.
   */
  async getSteamProfile() {
    const { data, error } = await this._client.functions.invoke('steam-sync', {
      body: { userId: this.id, type: 'profile' }
    });

    if (error) {
      if (error instanceof FunctionsHttpError) {
        const message = await error.context.json();
        throw new Error(message.error);
      }

      throw error;
    }

    if (!data?.profile) {
      throw new Error('Steam returned no profile data');
    }

    return data.profile;
  }

  static getNotificationText(type) {
    const normalizedType = Object.entries(this.enums.notification).find(([key, value]) => value === type || key === type);

    if (!normalizedType) {
      throw new Error(`Invalid notification type: ${type}`);
    }

    const [key] = normalizedType;
    return this.descriptions[key];
  }

  /**
   * Gets the user's preferences.
   * @returns {Promise<Object>} The user's preferences.
   * @throws {Error} If the request fails.
   */
  async getPreferences() {
    const { table, fields } = this.constructor.preferences;
    const { data, error } = await this._client
      .from(table)
      .select()
      .eq(fields.userId, this.id)
      .single();

    if (error) {
      throw error;
    }

    return this.constructor.fromDB(data, fields);
  }

  /**
   * Saves the user's preferences.
   * @param {Object} preferences - The user's updated preference values.
   * @returns {Promise<Object>} The updated preferences.
   */
  async savePreferences(preferences) {
    const { table, fields } = this.constructor.preferences;
    const { data, error } = await this._client
      .from(table)
      .upsert({
        ...this.constructor.toDB(preferences, fields),
        [fields.userId]: this.id
      })
      .select()
      .single();

    if (error) {
      throw error;
    }

    return this.constructor.fromDB(data, fields);
  }

  /**
   * Gets the user's encrypted vault credential.
   * @returns {Promise<Object|null>} The credential fields, or null when no vault is set up.
   * @throws {Error} If the request fails.
   */
  async getCredential() {
    const { table, fields } = this.constructor.credentials;
    const { data, error } = await this._client
      .from(table)
      .select()
      .eq(fields.userId, this.id)
      .maybeSingle();

    if (error) {
      throw error;
    }

    return data ? this.constructor.fromDB(data, fields) : null;
  }

  /**
   * Creates the user's vault credential. Fails when one already exists.
   * @param {Object} credential - The credential fields to store.
   * @returns {Promise<void>}
   * @throws {Error} If the request fails.
   */
  async createCredential(credential) {
    const { table, fields } = this.constructor.credentials;
    const { error } = await this._client
      .from(table)
      .insert({
        ...this.constructor.toDB(credential, fields),
        [fields.userId]: this.id
      });

    if (error) {
      throw error;
    }
  }

  /**
   * Updates the user's vault credential fields.
   * @param {Object} credential - The credential fields to update.
   * @returns {Promise<void>}
   * @throws {Error} If the request fails or no credential exists.
   */
  async updateCredential(credential) {
    const { table, fields } = this.constructor.credentials;
    const { data, error } = await this._client
      .from(table)
      .update(this.constructor.toDB(credential, fields))
      .eq(fields.userId, this.id)
      .select(fields.userId);

    if (error) {
      throw error;
    }

    if (!data?.length) {
      throw new Error('Failed to update vault credentials');
    }
  }

  /**
   * Retrieves user statistics.
   * @returns {Promise<Object>} The user statistics object.
   * @throws {Error} If there is an error retrieving the data from the database.
   */
  async getStatistics() {
    const { table, fields } = this.constructor.statistics;
    const { data, error } = await this._client
      .from(table)
      .select()
      .eq(fields.userId, this.id)
      .maybeSingle();

    if (error) {
      throw error;
    }

    if (!data) {
      return null;
    }

    const result = this.constructor.fromDB(data, fields);
    delete result.userId;
    return result;
  }

  /**
   * Retrieves the total number of completed trades with a specific user.
   * @param {number} userId - The ID of the trade partner.
   * @returns {Promise<number>} The total number of trades with the specified user.
   * @throws {Error} If there is an error retrieving the data from the database.
   */
  async getTotalTradesWithUser(userId) {
    const { table, fields } = this.constructor.tradePartners;
    const { data, error } = await this._client
      .from(table)
      .select(fields.totalCompletedTrades)
      .or(`${fields.userId}.eq.${this.id},${fields.partnerId}.eq.${this.id}`)
      .or(`${fields.userId}.eq.${userId},${fields.partnerId}.eq.${userId}`)
      .maybeSingle();

    if (error) {
      throw error;
    }

    return { total: data?.[fields.totalCompletedTrades] || 0 };
  }

  /**
   * Retrieves the user's trade partners.
   * @param {number} [top=10] - The number of trade partners to retrieve.
   * @returns {Promise<Array<Object>>} The user's trade partners.
   * @throws {Error} If there is an error retrieving the data from the database.
   */
  async getTradePartners(top = 10) {
    const { table, fields } = this.constructor.tradePartners;
    const { data, error } = await this._client
      .from(table)
      .select()
      .or(`${fields.userId}.eq.${this.id},${fields.partnerId}.eq.${this.id}`)
      .order(fields.totalCompletedTrades, { ascending: false })
      .limit(top);

    if (error) {
      throw error;
    }

    return data.map((row) => {
      const result = this.constructor.fromDB(row, fields);
      result.partnerId = result.userId === this.id ? result.partnerId : result.userId;
      delete result.userId;
      return result;
    });
  }

  /**
   * Finds trade matches for the authenticated user via the `find_matches` RPC.
   *
   * @param {import('@supabase/supabase-js').SupabaseClient} supabase - The Supabase client.
   * @param {Object} [options] - Match filter, sort, and pagination options.
   * @param {'mutual'|'partial'|'all'} [options.matchType='mutual'] - Match overlap mode.
   * @param {number|null} [options.haveAppId=null] - Filter to partners wanting this app.
   * @param {number|null} [options.wantAppId=null] - Filter to partners offering this app.
   * @param {string|null} [options.userId=null] - Filter to a single partner user ID.
   * @param {string|null} [options.wishlistCollectionId=null] - Optional collection ID to use as wishlist.
   * @param {string[]|null} [options.regions=null] - Optional array of ISO alpha-2 country codes.
   * @param {boolean} [options.discordOnly=false] - Only include users notifiable via Discord.
   * @param {'last_active'|'completed_trades'|'match_score'} [options.sortBy='last_active'] - Sort criterion.
   * @param {number} [options.limit=20] - Page size.
   * @param {number} [options.offset=0] - Pagination offset.
   * @returns {Promise<{ items: Array<Object>, totalCount: number }>} Paginated match rows and total count.
   */
  static async findMatches(supabase, {
    matchType = 'mutual',
    haveAppId = null,
    wantAppId = null,
    userId = null,
    wishlistCollectionId = null,
    regions = null,
    discordOnly = false,
    sortBy = 'last_active',
    limit = 20,
    offset = 0
  } = {}) {
    const { data, error } = await supabase.rpc('find_matches', {
      p_match_type: matchType,
      p_have_app_id: haveAppId !== null && haveAppId !== '' ? Number(haveAppId) : null,
      p_want_app_id: wantAppId !== null && wantAppId !== '' ? Number(wantAppId) : null,
      p_user_id: userId || null,
      p_wishlist_collection_id: wishlistCollectionId || null,
      p_regions: regions?.length ? regions : null,
      p_discord_only: Boolean(discordOnly),
      p_sort_by: sortBy,
      p_limit: limit,
      p_offset: offset
    });

    if (error) {
      throw error;
    }

    const items = (data || []).map((record) => {
      const mapped = this.fromDB(record, this.matchResultFields);
      const tradesCompleted = Number(mapped.tradesCompleted || 0);
      const tradesDisputed = Number(mapped.tradesDisputed || 0);
      const tradesWithCaller = Number(mapped.tradesWithCaller || 0);
      const totalCount = Number(mapped.totalCount || 0);

      return {
        ...mapped,
        haveAppIds: mapped.haveAppIds || [],
        wantAppIds: mapped.wantAppIds || [],
        haveCount: Number(mapped.haveCount || 0),
        wantCount: Number(mapped.wantCount || 0),
        matchScore: Number(mapped.matchScore || 0),
        tradesCompleted,
        tradesDisputed,
        tradesWithCaller,
        totalCount,
        userData: {
          id: mapped.userId,
          steamId: mapped.steamId,
          customUrl: mapped.customUrl,
          displayName: mapped.displayName,
          avatar: mapped.avatar,
          bio: mapped.bio,
          region: mapped.region
        },
        statsData: {
          lastActiveAt: mapped.lastActiveAt,
          totalCompletedTrades: tradesCompleted,
          totalDisputedTrades: tradesDisputed
        },
        tradesCommonData: {
          total: tradesWithCaller
        }
      };
    });

    return {
      items,
      totalCount: items[0]?.totalCount ?? 0
    };
  }
}
