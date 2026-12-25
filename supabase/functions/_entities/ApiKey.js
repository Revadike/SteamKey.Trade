import { Entity } from './BaseEntity.js';

/**
 * Personal API key metadata.
 * Direct table access is revoked; use the `create_api_key`, `list_api_keys`,
 * and `revoke_api_key` RPCs through the static helpers below.
 */
export class ApiKey extends Entity {
  static get table() {
    return 'api_keys';
  }

  static get fields() {
    return Object.freeze({
      id: 'id',
      label: 'label',
      keyPrefix: 'key_prefix',
      lastUsedAt: 'last_used_at',
      createdAt: 'created_at'
    });
  }

  static get schema() {
    return Object.freeze({
      type: 'object',
      required: ['id', 'label', 'keyPrefix', 'createdAt'],
      properties: {
        id: {
          type: 'string',
          format: 'uuid',
          title: 'ID',
          description: 'The unique identifier of the API key.'
        },
        label: {
          type: 'string',
          minLength: 1,
          maxLength: 64,
          title: 'Label',
          description: 'A name to identify where the API key is used.'
        },
        keyPrefix: {
          type: 'string',
          minLength: 12,
          maxLength: 12,
          title: 'Key Prefix',
          description: 'The first characters of the raw key, used for identification.'
        },
        lastUsedAt: {
          type: 'string',
          format: 'date-time',
          nullable: true,
          title: 'Last Used',
          description: 'The timestamp when the key last authenticated a request.'
        },
        createdAt: {
          type: 'string',
          format: 'date-time',
          title: 'Created At',
          description: 'The timestamp when the API key was created.'
        }
      }
    });
  }

  /**
   * List the current user's API keys without exposing hashes or raw keys.
   *
   * @param {import('@supabase/supabase-js').SupabaseClient} supabase - The Supabase client.
   * @returns {Promise<ApiKey[]>} The API key instances.
   * @throws Will throw an error if listing fails.
   */
  static async list(supabase) {
    if (!supabase) {
      throw new Error('Supabase client is required');
    }

    const { data, error } = await supabase.rpc('list_api_keys');

    if (error) {
      throw error;
    }

    return (data || []).map(row => new this(supabase, this.fromDB(row)));
  }

  /**
   * Create an API key for the current user and return the raw key once.
   * The entity never contains the raw key.
   *
   * @param {import('@supabase/supabase-js').SupabaseClient} supabase - The Supabase client.
   * @param {string} [label='Default'] - A label to identify where the API key is used.
   * @returns {Promise<{ key: string, entity: ApiKey }>} The raw one-time API key and the created entity.
   * @throws Will throw an error if creation fails.
   */
  static async createKey(supabase, label = 'Default') {
    if (!supabase) {
      throw new Error('Supabase client is required');
    }

    const { data, error } = await supabase.rpc('create_api_key', { p_label: label });

    if (error) {
      throw error;
    }

    const row = Array.isArray(data) ? data[0] : data;
    if (!row?.api_key) {
      throw new Error('Failed to create API key');
    }

    return {
      key: row.api_key,
      entity: new this(supabase, this.fromDB(row))
    };
  }

  /**
   * Revoke one of the current user's API keys.
   *
   * @param {import('@supabase/supabase-js').SupabaseClient} supabase - The Supabase client.
   * @param {string} id - The ID of the API key to revoke.
   * @returns {Promise<void>}
   * @throws Will throw an error if revocation fails.
   */
  static async revoke(supabase, id) {
    if (!supabase || !id) {
      throw new Error('Missing required parameters');
    }

    const { error } = await supabase.rpc('revoke_api_key', { p_id: id });

    if (error) {
      throw error;
    }
  }
}
