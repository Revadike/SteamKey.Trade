import { Entity } from './BaseEntity.js';

const normalizeIssueNumbers = (issueNumbers = []) => [...new Set(
  issueNumbers
    .map(value => Number(value))
    .filter(value => Number.isInteger(value) && value > 0)
)];

export class IssueVote extends Entity {
  static get table() {
    return 'issue_votes';
  }

  static get fields() {
    return Object.freeze({
      issueNumber: 'issue_number',
      userId: 'user_id',
      createdAt: 'created_at'
    });
  }

  static get schema() {
    return Object.freeze({
      type: 'object',
      required: ['issueNumber', 'userId'],
      properties: {
        issueNumber: {
          type: 'integer',
          minimum: 1,
          title: 'Issue Number',
          description: 'The GitHub issue number in the configured repository.'
        },
        userId: {
          type: 'string',
          format: 'uuid',
          title: 'Voter',
          description: 'The user who cast the vote.'
        },
        createdAt: {
          type: 'string',
          format: 'date-time',
          title: 'Created At',
          description: 'When the vote was cast.'
        }
      }
    });
  }

  /**
   * Counts votes for each issue number.
   *
   * @param {import('@supabase/supabase-js').SupabaseClient} supabase - Supabase client.
   * @param {number[]} issueNumbers - Issue numbers to count votes for.
   * @returns {Promise<Record<number, number>>} Vote count per issue number.
   */
  static async counts(supabase, issueNumbers = []) {
    if (!supabase) {
      throw new Error('Supabase client is required');
    }

    const numbers = normalizeIssueNumbers(issueNumbers);
    if (numbers.length === 0) {
      return {};
    }

    const { table, fields } = this;
    const counts = Object.fromEntries(numbers.map(number => [number, 0]));
    const pageSize = 1000;
    for (let from = 0; ; from += pageSize) {
      const { data, error } = await supabase
        .from(table)
        .select(fields.issueNumber)
        .in(fields.issueNumber, numbers)
        .range(from, from + pageSize - 1);

      if (error) {
        throw error;
      }

      const rows = data || [];
      for (const row of rows) {
        const number = row[fields.issueNumber];
        if (number in counts) {
          counts[number] += 1;
        }
      }

      if (rows.length < pageSize) {
        break;
      }
    }

    return counts;
  }

  /**
   * Returns the issue numbers a user has voted on.
   *
   * @param {import('@supabase/supabase-js').SupabaseClient} supabase - Supabase client.
   * @param {Object} options - Query options.
   * @param {number[]} [options.issueNumbers] - Optional issue number filter.
   * @param {string} [options.userId] - User ID.
   * @returns {Promise<number[]>} Voted issue numbers for the user.
   */
  static async forUser(supabase, { issueNumbers = [], userId } = {}) {
    if (!supabase || !userId) {
      return [];
    }

    const { table, fields } = this;
    let query = supabase
      .from(table)
      .select(fields.issueNumber)
      .eq(fields.userId, userId);

    const numbers = normalizeIssueNumbers(issueNumbers);
    if (numbers.length) {
      query = query.in(fields.issueNumber, numbers);
    }

    const { data, error } = await query;
    if (error) {
      throw error;
    }

    return (data || []).map(row => row[fields.issueNumber]);
  }

  /**
   * Returns the number of votes for a single issue.
   *
   * @param {import('@supabase/supabase-js').SupabaseClient} supabase - Supabase client.
   * @param {number} issueNumber - Issue number.
   * @returns {Promise<number>} Vote count.
   */
  static async count(supabase, issueNumber) {
    if (!supabase || !Number.isInteger(Number(issueNumber)) || Number(issueNumber) < 1) {
      throw new Error('A valid issue number is required');
    }

    const { table, fields } = this;
    const { count, error } = await supabase
      .from(table)
      .select('*', { count: 'exact', head: true })
      .eq(fields.issueNumber, issueNumber);

    if (error) {
      throw error;
    }

    return count || 0;
  }

  /**
   * Adds a vote for a user on an issue.
   *
   * @param {import('@supabase/supabase-js').SupabaseClient} supabase - Supabase client.
   * @param {Object} options - Vote options.
   * @param {number} options.issueNumber - Issue number.
   * @param {string} options.userId - User ID.
   * @returns {Promise<void>}
   */
  static async vote(supabase, { issueNumber, userId }) {
    if (!supabase || !userId || !Number.isInteger(Number(issueNumber)) || Number(issueNumber) < 1) {
      throw new Error('A valid issue number and user are required');
    }

    const { table, fields } = this;
    const { error } = await supabase
      .from(table)
      .insert(this.toDB({ issueNumber: Number(issueNumber), userId }, fields));

    if (error && error.code !== '23505') {
      throw error;
    }
  }

  /**
   * Removes a user's vote from an issue.
   *
   * @param {import('@supabase/supabase-js').SupabaseClient} supabase - Supabase client.
   * @param {Object} options - Vote options.
   * @param {number} options.issueNumber - Issue number.
   * @param {string} options.userId - User ID.
   * @returns {Promise<void>}
   */
  static async unvote(supabase, { issueNumber, userId }) {
    if (!supabase || !userId || !Number.isInteger(Number(issueNumber)) || Number(issueNumber) < 1) {
      throw new Error('A valid issue number and user are required');
    }

    const { table, fields } = this;
    const { error } = await supabase
      .from(table)
      .delete()
      .eq(fields.issueNumber, Number(issueNumber))
      .eq(fields.userId, userId);

    if (error) {
      throw error;
    }
  }
}
