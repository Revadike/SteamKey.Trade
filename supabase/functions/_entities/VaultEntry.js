import { FunctionsHttpError } from '@supabase/supabase-js';
import { App } from './App.js';
import { Entity } from './BaseEntity.js';
import { Tag } from './Tag.js';

export class VaultEntry extends Entity {
  static get table() {
    return 'vault_entries';
  }

  static get fields() {
    return Object.freeze({
      id: 'id',
      userId: 'user_id',
      appId: 'app_id',
      tradeId: 'trade_id',
      groupId: 'group_id',
      type: 'type',
      revealedAt: 'revealed_at',
      updatedAt: 'updated_at',
      createdAt: 'created_at'
    });
  }

  static get values() {
    return Object.freeze({
      table: 'vault_values',
      fields: Object.freeze({
        vaultEntryId: 'vault_entry_id',
        receiverId: 'receiver_id',
        value: 'value',
        createdAt: 'created_at'
      })
    });
  }

  static get groups() {
    return Object.freeze({
      table: 'vault_groups',
      fields: Object.freeze({
        id: 'id',
        userId: 'user_id',
        createdAt: 'created_at'
      })
    });
  }

  static get tags() {
    return Object.freeze({
      table: 'vault_tags',
      fields: Object.freeze({
        vaultGroupId: 'vault_group_id',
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

  static get enums() {
    return Object.freeze({
      type: {
        key: 'key',
        gift: 'gift',
        link: 'link',
        curator: 'curator'
      }
    });
  }

  static get schema() {
    return Object.freeze({
      type: 'object',
      required: ['id', 'userId', 'appId', 'type'],
      properties: {
        id: {
          type: 'string',
          format: 'uuid',
          title: 'Vault Entry ID',
          description: 'The unique identifier of the vault entry.'
        },
        userId: {
          type: 'string',
          format: 'uuid',
          title: 'Owner',
          description: 'The ID of the user who owns this vault entry.'
        },
        appId: {
          type: 'integer',
          title: 'AppID',
          description: 'The ID of the associated app.'
        },
        tradeId: {
          type: 'string',
          format: 'uuid',
          nullable: true,
          title: 'Trade',
          description: 'The ID of the trade associated with this entry (if applicable).'
        },
        groupId: {
          type: 'string',
          format: 'uuid',
          title: 'Key Group',
          description: 'Entries created from the same key (one per app it activates) share a group.'
        },
        type: {
          type: 'string',
          enum: Object.values(this.enums.type),
          title: 'Type',
          description: 'The type of vault entry (received or mine).'
        },
        revealedAt: {
          type: 'string',
          format: 'date-time',
          nullable: true,
          title: 'Revealed At',
          description: 'The timestamp when the entry was revealed.'
        },
        updatedAt: {
          type: 'string',
          format: 'date-time',
          nullable: true,
          title: 'Modified',
          description: 'The timestamp when the entry was last updated.'
        },
        createdAt: {
          type: 'string',
          format: 'date-time',
          title: 'Added',
          description: 'The timestamp when the entry was created.'
        }
      }
    });
  }

  static get icons() {
    return Object.freeze({
      key: 'mdi-key',
      gift: 'mdi-gift',
      link: 'mdi-link',
      curator: 'mdi-account-group'
    });
  }

  static get labels() {
    return {
      ...super.labels,
      value: 'Value',
      tags: 'Tags',
      from: 'Received From',
      to: 'Sent To',
      key: 'Steam Key',
      gift: 'Steam Gift',
      link: 'Bundle Link',
      curator: 'Curator Connect'
    };
  }

  /**
   * Fetch all vault entries for export (including `group_id` for tag lookup).
   *
   * @param {import('@supabase/supabase-js').SupabaseClient} supabase - The Supabase client.
   * @param {string} userId - The owner user ID.
   * @returns {Promise<Object[]>} Raw export rows from `get_vault_entries`.
   */
  static async getExportEntries(supabase, userId) {
    if (!supabase || !userId) {
      throw new Error('Missing required parameters');
    }

    const { data, error } = await supabase.rpc('get_vault_entries', {
      p_user_id: userId
    });

    if (error) {
      throw error;
    }

    return data || [];
  }

  async addValue(receiverId, value) {
    if (!this.id) {
      throw new Error('Cannot add value to an entry without an ID');
    }

    const { table, fields } = VaultEntry.values;
    const { error } = await this._client
      .from(table)
      .insert({
        [fields.vaultEntryId]: this.id,
        [fields.receiverId]: receiverId,
        [fields.value]: value
      });

    // ignore duplicate key error
    if (error && error.code !== '23505') {
      throw error;
    }

    return true;
  }

  static async getValues(supabase, userId, unsent = true, appids = [], receiverId = null) {
    if (!supabase) {
      throw new Error('Missing required parameters');
    }

    const entries = (await Promise.all(appids.map(async (appid) => {
      let query = supabase
        .from(VaultEntry.table)
        .select(`*,
          values:${VaultEntry.values.table}!${VaultEntry.values.fields.vaultEntryId}(
            ${VaultEntry.values.fields.value}
          )
        `);

      if (unsent) {
        query = query.is(VaultEntry.fields.tradeId, null);
      }

      if (receiverId) {
        query = query.eq(`values.${VaultEntry.values.fields.receiverId}`, userId);
      }

      const { data, error } = await query
        .eq(VaultEntry.fields.appId, appid)
        .eq(VaultEntry.fields.userId, userId)
        .order(VaultEntry.fields.createdAt, { ascending: false });

      if (error) {
        throw error;
      }

      return data.map((entry) => {
        const values = entry.values.map(value => value.value);
        return {
          ...VaultEntry.fromDB(entry),
          [VaultEntry.values.fields.value]: values[0]
        };
      });
    }))).flat();

    const groupIds = [...new Set(entries.map(entry => entry.groupId).filter(Boolean))];
    if (groupIds.length === 0) {
      return entries.map(entry => ({
        ...entry,
        tags: []
      }));
    }

    const groupTags = await VaultEntry.getGroupTags(supabase, groupIds);
    const tagsByGroup = {};
    for (const tag of groupTags) {
      (tagsByGroup[tag.vaultGroupId] ||= []).push(tag);
    }

    return entries.map(entry => ({
      ...entry,
      tags: tagsByGroup[entry.groupId] || []
    }));
  }

  /**
   * Get the tags of the given vault groups.
   * @param {import('@supabase/supabase-js').SupabaseClient} supabase - The Supabase client.
   * @param {Array<string>} groupIds - The vault group IDs.
   * @returns {Promise<Object[]>} The vault tag rows.
   */
  static async getGroupTags(supabase, groupIds) {
    if (!supabase) {
      throw new Error('Missing required parameters');
    }

    if (!Array.isArray(groupIds)) {
      throw new Error('Invalid group IDs');
    }

    const ids = [...new Set(groupIds)].filter(Boolean);
    if (ids.length === 0) {
      return [];
    }

    const { fields, table } = VaultEntry.tags;
    const batchSize = 200;
    const rows = [];

    for (let i = 0; i < ids.length; i += batchSize) {
      const batchIds = ids.slice(i, i + batchSize);
      const { data, error } = await supabase
        .from(table)
        .select('*')
        .in(fields.vaultGroupId, batchIds);

      if (error) {
        throw error;
      }

      rows.push(...data);
    }

    return rows.map(record => VaultEntry.fromDB(record, fields));
  }

  /**
   * Create or update vault group tags.
   * @param {import('@supabase/supabase-js').SupabaseClient} supabase - The Supabase client.
   * @param {Object|Object[]} data - The vault tag rows.
   * @param {Object} [options] - Options.
   * @param {boolean} [options.overwrite=true] - Whether existing tags are replaced.
   * @returns {Promise<Object[]>} The upserted vault tag rows.
   */
  static async upsertGroupTags(supabase, data, { overwrite = true } = {}) {
    if (!supabase || !data) {
      throw new Error('Missing required parameters');
    }

    const { fields, table } = VaultEntry.tags;
    const onConflict = [fields.vaultGroupId, fields.tagId].join(',');
    const records = (Array.isArray(data) ? data : [data]).map(record => VaultEntry.toDB(record, fields));
    const batchSize = 500;
    const upsertedRows = [];

    for (let i = 0; i < records.length; i += batchSize) {
      const batchRecords = records.slice(i, i + batchSize);
      const { data: upserted, error } = await supabase
        .from(table)
        .upsert(batchRecords, { onConflict, ignoreDuplicates: !overwrite })
        .select();

      if (error) {
        throw error;
      }

      upsertedRows.push(...upserted);
    }

    return upsertedRows.map(record => VaultEntry.fromDB(record, fields));
  }

  /**
   * Update a vault group tag.
   * @param {import('@supabase/supabase-js').SupabaseClient} supabase - The Supabase client.
   * @param {Object} key - The vault tag identity (`vaultGroupId`, `tagId`).
   * @param {Object} patch - The camelCase fields to update.
   * @returns {Promise<Object[]>} The updated vault tag rows.
   */
  static async updateGroupTag(supabase, { vaultGroupId, tagId }, patch) {
    if (!supabase || !vaultGroupId || !tagId || !patch) {
      throw new Error('Missing required parameters');
    }

    const { fields, table } = VaultEntry.tags;
    const { data: updated, error } = await supabase
      .from(table)
      .update(VaultEntry.toDB(patch, fields))
      .match(VaultEntry.toDB({ vaultGroupId, tagId }, fields))
      .select();

    if (error) {
      throw error;
    }

    return updated.map(record => VaultEntry.fromDB(record, fields));
  }

  /**
   * Delete a vault group tag.
   * @param {import('@supabase/supabase-js').SupabaseClient} supabase - The Supabase client.
   * @param {Object} key - The vault tag identity (`vaultGroupId`, `tagId`).
   * @returns {Promise<Object[]>} The deleted vault tag rows.
   */
  static async deleteGroupTag(supabase, { vaultGroupId, tagId }) {
    if (!supabase || !vaultGroupId || !tagId) {
      throw new Error('Missing required parameters');
    }

    const { fields, table } = VaultEntry.tags;
    const { data: deleted, error } = await supabase
      .from(table)
      .delete()
      .match(VaultEntry.toDB({ vaultGroupId, tagId }, fields))
      .select();

    if (error) {
      throw error;
    }

    return deleted.map(record => VaultEntry.fromDB(record, fields));
  }

  /**
   * Get the vault entries that share the given key groups, with their app titles.
   * @param {import('@supabase/supabase-js').SupabaseClient} supabase - The Supabase client.
   * @param {string} userId - The ID of the user.
   * @param {Array<string>} groupIds - The key group IDs to look up.
   * @param {number} [chunkSize=50] - The number of group IDs per request.
   * @returns {Promise<Array<{ groupId: string, appId: number, title: string | null }>>} The group entries.
   */
  static async getGroupApps(supabase, userId, groupIds, chunkSize = 50) {
    if (!supabase) {
      throw new Error('Missing required parameters');
    }

    const ids = [...new Set(groupIds)].filter(Boolean);
    const results = [];
    for (let i = 0; i < ids.length; i += chunkSize) {
      const { data, error } = await supabase
        .from(VaultEntry.table)
        .select(`${VaultEntry.fields.groupId}, ${VaultEntry.fields.appId}, app:${App.table}(${App.fields.title})`)
        .eq(VaultEntry.fields.userId, userId)
        .in(VaultEntry.fields.groupId, ids.slice(i, i + chunkSize));

      if (error) {
        throw error;
      }

      results.push(...data.map(entry => ({
        groupId: entry[VaultEntry.fields.groupId],
        appId: entry[VaultEntry.fields.appId],
        title: entry.app?.[App.fields.title] ?? null
      })));
    }

    return results;
  }

  /**
   * Count the user's unspent vault copies per app.
   * @param {import('@supabase/supabase-js').SupabaseClient} supabase - The Supabase client.
   * @param {string} userId - The ID of the user.
   * @param {Array<number|string>} appIds - The apps to count copies for.
   * @param {number} [chunkSize=200] - The number of app IDs per request.
   * @returns {Promise<Object<number, number>>} Copy counts keyed by AppID.
   */
  static async getUnspentCounts(supabase, userId, appIds, chunkSize = 200) {
    const ids = [...new Set(appIds.map(Number).filter(Number.isInteger))];
    const counts = {};

    for (let i = 0; i < ids.length; i += chunkSize) {
      const { data, error } = await supabase
        .from(VaultEntry.table)
        .select(VaultEntry.fields.appId)
        .eq(VaultEntry.fields.userId, userId)
        .is(VaultEntry.fields.tradeId, null)
        .in(VaultEntry.fields.appId, ids.slice(i, i + chunkSize));

      if (error) {
        throw error;
      }

      for (const entry of data) {
        const appId = entry[VaultEntry.fields.appId];
        counts[appId] = (counts[appId] ?? 0) + 1;
      }
    }

    return counts;
  }

  /**
   * Add vault entries and values to your vault.
   * @param {import('@supabase/supabase-js').SupabaseClient} supabase - The Supabase client.
   * @param {string} userId - The ID of the user.
   * @param {Array<Object>} items - An array of vault entries which contain the appid, appids, type, and values.
   *   `appids` lists every app the key activates (defaults to `[appid]`); one entry per app is created per value,
   *   linked by a shared group.
   * @returns {Promise<Array<Object>>} The created vault entries (`{ id, appId, groupId }`), one per app and value.
   * @throws Will throw an error if the apps cannot be added.
   */
  static async addValues(supabase, userId, items) {
    if (!supabase) {
      throw new Error('Missing required parameters');
    }

    if (items.length === 0) {
      return [];
    }

    const groups = [];
    const groupIds = new Set();
    const entries = [];
    const values = [];
    const tags = [];
    const created = [];
    for (const item of items) {
      if (!Object.values(this.enums.type).includes(item.type)) {
        throw new Error(`Invalid type: ${item.type}`);
      }

      const appids = [...new Set([item.appid, ...(item.appids || [])].map(appid => parseInt(appid)))];
      const itemTags = Array.isArray(item.tags) ? item.tags : [];
      // Every vault item (key/gift/link) has a vault entry per activated app and every vault
      // entry has 1 or more values (1 encrypted value per designated user)
      for (const value of item.values) {
        const groupId = this.generateID();
        if (!groupIds.has(groupId)) {
          groupIds.add(groupId);
          groups.push({
            [VaultEntry.groups.fields.id]: groupId,
            [VaultEntry.groups.fields.userId]: userId
          });
        }

        for (const appid of appids) {
          const entryId = this.generateID();
          entries.push({
            [VaultEntry.fields.id]: entryId,
            [VaultEntry.fields.userId]: userId,
            [VaultEntry.fields.appId]: appid,
            [VaultEntry.fields.groupId]: groupId,
            [VaultEntry.fields.type]: item.type
          });

          values.push({
            [VaultEntry.values.fields.vaultEntryId]: entryId,
            [VaultEntry.values.fields.receiverId]: userId,
            [VaultEntry.values.fields.value]: value
          });

          created.push({ id: entryId, appId: appid, groupId });
        }

        const uniqueTags = new Map();
        for (const tag of itemTags) {
          if (!tag) {
            continue;
          }

          const tagId = tag.tagId ?? tag.tag_id;
          if (tagId == null) {
            continue;
          }

          uniqueTags.set(tagId, tag);
        }

        for (const [tagId, tag] of uniqueTags) {
          const definition = tag.slug ? Tag.getBySlug(tag.slug) : null;
          const typed = tag.slug ? Tag.toTypedColumns(tag.slug, tag.value) : tag;

          tags.push({
            value_number: null,
            value_date: null,
            value_text: null,
            value_texts: null,
            ...VaultEntry.toDB({
              vaultGroupId: groupId,
              tagId,
              ...typed,
              private: tag.private ?? definition?.defaultPrivate ?? false
            }, VaultEntry.tags.fields)
          });
        }
      }
    }

    const bulkInsert = async (pTable, records) => {
      if (records.length === 0) {
        return;
      }

      const { error } = await supabase.rpc('bulk_insert', {
        p_table: pTable,
        p_records: records
      });

      if (error) {
        if (error instanceof FunctionsHttpError) {
          const message = await error.context.json();
          throw new Error(message.error);
        }

        throw error;
      }
    };

    await bulkInsert(VaultEntry.groups.table, groups);
    await bulkInsert(VaultEntry.table, entries);
    await bulkInsert(VaultEntry.values.table, values);
    await bulkInsert(VaultEntry.tags.table, tags);

    return created;
  }
}
