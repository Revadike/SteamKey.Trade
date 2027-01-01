export type Json = string | number | boolean | null | { [key: string]: Json | undefined } | Json[];

export type Database = {
  graphql_public: {
    Tables: {
      [_ in never]: never;
    }
    Views: {
      [_ in never]: never;
    }
    Functions: {
      graphql: {
        Args: { extensions?: Json, operationName?: string, query?: string, variables?: Json }
        Returns: Json
      }
    }
    Enums: {
      [_ in never]: never;
    }
    CompositeTypes: {
      [_ in never]: never;
    }
  }
  public: {
    Tables: {
      api_keys: {
        Row: {
          created_at: string | null
          id: string
          key_hash: string
          key_prefix: string
          label: string
          last_used_at: string | null
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string | null
          id?: string
          key_hash: string
          key_prefix: string
          label?: string
          last_used_at?: string | null
          user_id: string
        }
        Update: {
          created_at?: string | null
          id?: string
          key_hash?: string
          key_prefix?: string
          label?: string
          last_used_at?: string | null
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: 'api_keys_user_id_fkey'
            columns: ['user_id']
            isOneToOne: false
            referencedRelation: 'user_statistics'
            referencedColumns: ['user_id']
          },
          {
            foreignKeyName: 'api_keys_user_id_fkey'
            columns: ['user_id']
            isOneToOne: false
            referencedRelation: 'users'
            referencedColumns: ['id']
          }
        ]
      }
      apps: {
        Row: {
          achievements: number | null
          alt_titles: string[] | null
          blacklists: number | null
          bundles: number | null
          cards: number | null
          change_number: number | null
          created_at: string | null
          description: string | null
          developers: string[] | null
          discounted_price: number | null
          exfgls: boolean | null
          free: boolean | null
          giveaways: number | null
          header: string | null
          historical_low: number | null
          id: number
          languages: string[] | null
          libraries: number | null
          market_price: number | null
          negative_reviews: number | null
          parent_id: number | null
          platforms: string[] | null
          plus_one: boolean | null
          positive_reviews: number | null
          publishers: string[] | null
          released_at: string | null
          removed_as: string | null
          removed_at: string | null
          retail_price: number | null
          screenshots: string[] | null
          search_text: string | null
          steam_bundles: number | null
          steam_packages: number | null
          steamdeck: string | null
          tags: string[] | null
          title: string | null
          tradelists: number | null
          type: Database['public']['Enums']['app_type']
          updated_at: string | null
          videos: string[] | null
          website: string | null
          wilson_score: number | null
          wishlists: number | null
        }
        ComputedFields: never
        Insert: {
          achievements?: number | null
          alt_titles?: string[] | null
          blacklists?: number | null
          bundles?: number | null
          cards?: number | null
          change_number?: number | null
          created_at?: string | null
          description?: string | null
          developers?: string[] | null
          discounted_price?: number | null
          exfgls?: boolean | null
          free?: boolean | null
          giveaways?: number | null
          header?: string | null
          historical_low?: number | null
          id: number
          languages?: string[] | null
          libraries?: number | null
          market_price?: number | null
          negative_reviews?: number | null
          parent_id?: number | null
          platforms?: string[] | null
          plus_one?: boolean | null
          positive_reviews?: number | null
          publishers?: string[] | null
          released_at?: string | null
          removed_as?: string | null
          removed_at?: string | null
          retail_price?: number | null
          screenshots?: string[] | null
          search_text?: string | null
          steam_bundles?: number | null
          steam_packages?: number | null
          steamdeck?: string | null
          tags?: string[] | null
          title?: string | null
          tradelists?: number | null
          type?: Database['public']['Enums']['app_type']
          updated_at?: string | null
          videos?: string[] | null
          website?: string | null
          wilson_score?: number | null
          wishlists?: number | null
        }
        Update: {
          achievements?: number | null
          alt_titles?: string[] | null
          blacklists?: number | null
          bundles?: number | null
          cards?: number | null
          change_number?: number | null
          created_at?: string | null
          description?: string | null
          developers?: string[] | null
          discounted_price?: number | null
          exfgls?: boolean | null
          free?: boolean | null
          giveaways?: number | null
          header?: string | null
          historical_low?: number | null
          id?: number
          languages?: string[] | null
          libraries?: number | null
          market_price?: number | null
          negative_reviews?: number | null
          parent_id?: number | null
          platforms?: string[] | null
          plus_one?: boolean | null
          positive_reviews?: number | null
          publishers?: string[] | null
          released_at?: string | null
          removed_as?: string | null
          removed_at?: string | null
          retail_price?: number | null
          screenshots?: string[] | null
          search_text?: string | null
          steam_bundles?: number | null
          steam_packages?: number | null
          steamdeck?: string | null
          tags?: string[] | null
          title?: string | null
          tradelists?: number | null
          type?: Database['public']['Enums']['app_type']
          updated_at?: string | null
          videos?: string[] | null
          website?: string | null
          wilson_score?: number | null
          wishlists?: number | null
        }
        Relationships: [
          {
            foreignKeyName: 'apps_parent_id_fkey'
            columns: ['parent_id']
            isOneToOne: false
            referencedRelation: 'apps'
            referencedColumns: ['id']
          }
        ]
      }
      collection_apps: {
        Row: {
          added_at: string | null
          app_id: number
          collection_id: string
          source: Database['public']['Enums']['collection_apps_source']
        }
        ComputedFields: never
        Insert: {
          added_at?: string | null
          app_id: number
          collection_id: string
          source?: Database['public']['Enums']['collection_apps_source']
        }
        Update: {
          added_at?: string | null
          app_id?: number
          collection_id?: string
          source?: Database['public']['Enums']['collection_apps_source']
        }
        Relationships: [
          {
            foreignKeyName: 'collection_apps_app_id_fkey'
            columns: ['app_id']
            isOneToOne: false
            referencedRelation: 'apps'
            referencedColumns: ['id']
          },
          {
            foreignKeyName: 'collection_apps_collection_id_fkey'
            columns: ['collection_id']
            isOneToOne: false
            referencedRelation: 'collections'
            referencedColumns: ['id']
          }
        ]
      }
      collection_relations: {
        Row: {
          collection_id: string
          parent_id: string
        }
        ComputedFields: never
        Insert: {
          collection_id: string
          parent_id: string
        }
        Update: {
          collection_id?: string
          parent_id?: string
        }
        Relationships: [
          {
            foreignKeyName: 'collection_relations_collection_id_fkey'
            columns: ['collection_id']
            isOneToOne: false
            referencedRelation: 'collections'
            referencedColumns: ['id']
          },
          {
            foreignKeyName: 'collection_relations_parent_id_fkey'
            columns: ['parent_id']
            isOneToOne: false
            referencedRelation: 'collections'
            referencedColumns: ['id']
          }
        ]
      }
      collection_tags: {
        Row: {
          app_id: number
          collection_id: string
          created_at: string | null
          private: boolean
          tag_id: number
          updated_at: string | null
          value_date: string | null
          value_number: number | null
          value_text: string | null
          value_texts: string[] | null
        }
        ComputedFields: never
        Insert: {
          app_id: number
          collection_id: string
          created_at?: string | null
          private?: boolean
          tag_id: number
          updated_at?: string | null
          value_date?: string | null
          value_number?: number | null
          value_text?: string | null
          value_texts?: string[] | null
        }
        Update: {
          app_id?: number
          collection_id?: string
          created_at?: string | null
          private?: boolean
          tag_id?: number
          updated_at?: string | null
          value_date?: string | null
          value_number?: number | null
          value_text?: string | null
          value_texts?: string[] | null
        }
        Relationships: [
          {
            foreignKeyName: 'collection_tags_collection_app_fkey'
            columns: ['collection_id', 'app_id']
            isOneToOne: false
            referencedRelation: 'collection_apps'
            referencedColumns: ['collection_id', 'app_id']
          },
          {
            foreignKeyName: 'collection_tags_tag_id_fkey'
            columns: ['tag_id']
            isOneToOne: false
            referencedRelation: 'tags'
            referencedColumns: ['id']
          }
        ]
      }
      collections: {
        Row: {
          created_at: string | null
          description: string | null
          ends_at: string | null
          id: string
          links: Json | null
          master: boolean | null
          private: boolean | null
          starts_at: string | null
          synced_at: string | null
          title: string
          type: Database['public']['Enums']['collection_type']
          updated_at: string | null
          user_id: string | null
        }
        ComputedFields: never
        Insert: {
          created_at?: string | null
          description?: string | null
          ends_at?: string | null
          id?: string
          links?: Json | null
          master?: boolean | null
          private?: boolean | null
          starts_at?: string | null
          synced_at?: string | null
          title: string
          type?: Database['public']['Enums']['collection_type']
          updated_at?: string | null
          user_id?: string | null
        }
        Update: {
          created_at?: string | null
          description?: string | null
          ends_at?: string | null
          id?: string
          links?: Json | null
          master?: boolean | null
          private?: boolean | null
          starts_at?: string | null
          synced_at?: string | null
          title?: string
          type?: Database['public']['Enums']['collection_type']
          updated_at?: string | null
          user_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: 'collections_user_id_fkey'
            columns: ['user_id']
            isOneToOne: false
            referencedRelation: 'user_statistics'
            referencedColumns: ['user_id']
          },
          {
            foreignKeyName: 'collections_user_id_fkey'
            columns: ['user_id']
            isOneToOne: false
            referencedRelation: 'users'
            referencedColumns: ['id']
          }
        ]
      }
      credentials: {
        Row: {
          created_at: string | null
          encrypted_data: string
          hint: string | null
          iv: string
          salt: string | null
          updated_at: string | null
          user_id: string
          version: number
        }
        ComputedFields: never
        Insert: {
          created_at?: string | null
          encrypted_data: string
          hint?: string | null
          iv: string
          salt?: string | null
          updated_at?: string | null
          user_id: string
          version?: number
        }
        Update: {
          created_at?: string | null
          encrypted_data?: string
          hint?: string | null
          iv?: string
          salt?: string | null
          updated_at?: string | null
          user_id?: string
          version?: number
        }
        Relationships: [
          {
            foreignKeyName: 'credentials_user_id_fkey'
            columns: ['user_id']
            isOneToOne: true
            referencedRelation: 'user_statistics'
            referencedColumns: ['user_id']
          },
          {
            foreignKeyName: 'credentials_user_id_fkey'
            columns: ['user_id']
            isOneToOne: true
            referencedRelation: 'users'
            referencedColumns: ['id']
          }
        ]
      }
      issue_votes: {
        Row: {
          created_at: string
          issue_number: number
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          issue_number: number
          user_id: string
        }
        Update: {
          created_at?: string
          issue_number?: number
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: 'issue_votes_user_id_fkey'
            columns: ['user_id']
            isOneToOne: false
            referencedRelation: 'user_statistics'
            referencedColumns: ['user_id']
          },
          {
            foreignKeyName: 'issue_votes_user_id_fkey'
            columns: ['user_id']
            isOneToOne: false
            referencedRelation: 'users'
            referencedColumns: ['id']
          }
        ]
      }
      matches: {
        Row: {
          tradelist: number[]
          tradelist_count: number | null
          updated_at: string | null
          user_id: string
          wishlist: number[]
          wishlist_count: number | null
        }
        ComputedFields: never
        Insert: {
          tradelist?: number[]
          tradelist_count?: never
          updated_at?: string | null
          user_id: string
          wishlist?: number[]
          wishlist_count?: never
        }
        Update: {
          tradelist?: number[]
          tradelist_count?: never
          updated_at?: string | null
          user_id?: string
          wishlist?: number[]
          wishlist_count?: never
        }
        Relationships: [
          {
            foreignKeyName: 'matches_user_id_fkey'
            columns: ['user_id']
            isOneToOne: true
            referencedRelation: 'user_statistics'
            referencedColumns: ['user_id']
          },
          {
            foreignKeyName: 'matches_user_id_fkey'
            columns: ['user_id']
            isOneToOne: true
            referencedRelation: 'users'
            referencedColumns: ['id']
          }
        ]
      }
      notifications: {
        Row: {
          created_at: string | null
          id: string
          link: string | null
          read: boolean
          type: Database['public']['Enums']['notification']
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string | null
          id?: string
          link?: string | null
          read?: boolean
          type: Database['public']['Enums']['notification']
          user_id: string
        }
        Update: {
          created_at?: string | null
          id?: string
          link?: string | null
          read?: boolean
          type?: Database['public']['Enums']['notification']
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: 'notifications_user_id_fkey'
            columns: ['user_id']
            isOneToOne: false
            referencedRelation: 'user_statistics'
            referencedColumns: ['user_id']
          },
          {
            foreignKeyName: 'notifications_user_id_fkey'
            columns: ['user_id']
            isOneToOne: false
            referencedRelation: 'users'
            referencedColumns: ['id']
          }
        ]
      }
      preferences: {
        Row: {
          app_columns: string[] | null
          app_links: Json | null
          automatic_library_sync: boolean | null
          automatic_trade_sync: boolean | null
          automatic_wishlist_sync: boolean | null
          created_at: string | null
          dark_mode: boolean | null
          dashboard_widgets: Database['public']['Enums']['widget'][] | null
          enabled_notifications: Database['public']['Enums']['notification'][] | null
          export_formats: Json | null
          incoming_criteria: Json | null
          tutorial_step: number | null
          updated_at: string | null
          user_id: string
        }
        ComputedFields: never
        Insert: {
          app_columns?: string[] | null
          app_links?: Json | null
          automatic_library_sync?: boolean | null
          automatic_trade_sync?: boolean | null
          automatic_wishlist_sync?: boolean | null
          created_at?: string | null
          dark_mode?: boolean | null
          dashboard_widgets?: Database['public']['Enums']['widget'][] | null
          enabled_notifications?: Database['public']['Enums']['notification'][] | null
          export_formats?: Json | null
          incoming_criteria?: Json | null
          tutorial_step?: number | null
          updated_at?: string | null
          user_id: string
        }
        Update: {
          app_columns?: string[] | null
          app_links?: Json | null
          automatic_library_sync?: boolean | null
          automatic_trade_sync?: boolean | null
          automatic_wishlist_sync?: boolean | null
          created_at?: string | null
          dark_mode?: boolean | null
          dashboard_widgets?: Database['public']['Enums']['widget'][] | null
          enabled_notifications?: Database['public']['Enums']['notification'][] | null
          export_formats?: Json | null
          incoming_criteria?: Json | null
          tutorial_step?: number | null
          updated_at?: string | null
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: 'preferences_user_id_fkey'
            columns: ['user_id']
            isOneToOne: true
            referencedRelation: 'user_statistics'
            referencedColumns: ['user_id']
          },
          {
            foreignKeyName: 'preferences_user_id_fkey'
            columns: ['user_id']
            isOneToOne: true
            referencedRelation: 'users'
            referencedColumns: ['id']
          }
        ]
      }
      reviews: {
        Row: {
          body: string | null
          communication: number
          created_at: string | null
          fairness: number
          helpfulness: number
          id: string
          speed: number
          subject_id: string
          updated_at: string | null
          user_id: string
        }
        ComputedFields: never
        Insert: {
          body?: string | null
          communication: number
          created_at?: string | null
          fairness: number
          helpfulness: number
          id?: string
          speed: number
          subject_id: string
          updated_at?: string | null
          user_id: string
        }
        Update: {
          body?: string | null
          communication?: number
          created_at?: string | null
          fairness?: number
          helpfulness?: number
          id?: string
          speed?: number
          subject_id?: string
          updated_at?: string | null
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: 'reviews_subject_id_fkey'
            columns: ['subject_id']
            isOneToOne: false
            referencedRelation: 'user_statistics'
            referencedColumns: ['user_id']
          },
          {
            foreignKeyName: 'reviews_subject_id_fkey'
            columns: ['subject_id']
            isOneToOne: false
            referencedRelation: 'users'
            referencedColumns: ['id']
          },
          {
            foreignKeyName: 'reviews_user_id_fkey'
            columns: ['user_id']
            isOneToOne: false
            referencedRelation: 'user_statistics'
            referencedColumns: ['user_id']
          },
          {
            foreignKeyName: 'reviews_user_id_fkey'
            columns: ['user_id']
            isOneToOne: false
            referencedRelation: 'users'
            referencedColumns: ['id']
          }
        ]
      }
      stock_tags: {
        Row: {
          app_id: number
          private: boolean
          source: Database['public']['Enums']['stock_tag_source']
          tag_id: number
          updated_at: string | null
          user_id: string
          value_date: string | null
          value_number: number | null
          value_text: string | null
          value_texts: string[] | null
        }
        ComputedFields: never
        Insert: {
          app_id: number
          private?: boolean
          source?: Database['public']['Enums']['stock_tag_source']
          tag_id: number
          updated_at?: string | null
          user_id: string
          value_date?: string | null
          value_number?: number | null
          value_text?: string | null
          value_texts?: string[] | null
        }
        Update: {
          app_id?: number
          private?: boolean
          source?: Database['public']['Enums']['stock_tag_source']
          tag_id?: number
          updated_at?: string | null
          user_id?: string
          value_date?: string | null
          value_number?: number | null
          value_text?: string | null
          value_texts?: string[] | null
        }
        Relationships: [
          {
            foreignKeyName: 'stock_tags_app_id_fkey'
            columns: ['app_id']
            isOneToOne: false
            referencedRelation: 'apps'
            referencedColumns: ['id']
          },
          {
            foreignKeyName: 'stock_tags_tag_id_fkey'
            columns: ['tag_id']
            isOneToOne: false
            referencedRelation: 'tags'
            referencedColumns: ['id']
          },
          {
            foreignKeyName: 'stock_tags_user_id_fkey'
            columns: ['user_id']
            isOneToOne: false
            referencedRelation: 'user_statistics'
            referencedColumns: ['user_id']
          },
          {
            foreignKeyName: 'stock_tags_user_id_fkey'
            columns: ['user_id']
            isOneToOne: false
            referencedRelation: 'users'
            referencedColumns: ['id']
          }
        ]
      }
      tags: {
        Row: {
          color: string | null
          created_at: string | null
          default_private: boolean
          icon: string | null
          id: number
          scope: Database['public']['Enums']['tag_scope']
          slug: string
          sort_order: number
          title: string
          types: Database['public']['Enums']['tag_type'][]
          updated_at: string | null
          value_type: Database['public']['Enums']['tag_value_type']
        }
        ComputedFields: never
        Insert: {
          color?: string | null
          created_at?: string | null
          default_private?: boolean
          icon?: string | null
          id?: number
          scope?: Database['public']['Enums']['tag_scope']
          slug: string
          sort_order?: number
          title: string
          types?: Database['public']['Enums']['tag_type'][]
          updated_at?: string | null
          value_type?: Database['public']['Enums']['tag_value_type']
        }
        Update: {
          color?: string | null
          created_at?: string | null
          default_private?: boolean
          icon?: string | null
          id?: number
          scope?: Database['public']['Enums']['tag_scope']
          slug?: string
          sort_order?: number
          title?: string
          types?: Database['public']['Enums']['tag_type'][]
          updated_at?: string | null
          value_type?: Database['public']['Enums']['tag_value_type']
        }
        Relationships: []
      }
      trade_activity: {
        Row: {
          created_at: string | null
          id: string
          trade_id: string
          type: Database['public']['Enums']['trade_activity_type']
          updated_at: string | null
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string | null
          id?: string
          trade_id: string
          type: Database['public']['Enums']['trade_activity_type']
          updated_at?: string | null
          user_id: string
        }
        Update: {
          created_at?: string | null
          id?: string
          trade_id?: string
          type?: Database['public']['Enums']['trade_activity_type']
          updated_at?: string | null
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: 'trade_activity_trade_id_fkey'
            columns: ['trade_id']
            isOneToOne: false
            referencedRelation: 'trades'
            referencedColumns: ['id']
          },
          {
            foreignKeyName: 'trade_activity_user_id_fkey'
            columns: ['user_id']
            isOneToOne: false
            referencedRelation: 'user_statistics'
            referencedColumns: ['user_id']
          },
          {
            foreignKeyName: 'trade_activity_user_id_fkey'
            columns: ['user_id']
            isOneToOne: false
            referencedRelation: 'users'
            referencedColumns: ['id']
          }
        ]
      }
      trade_apps: {
        Row: {
          app_id: number
          collection_id: string | null
          created_at: string | null
          mandatory: boolean | null
          selected: boolean | null
          snapshot: Json | null
          total: number
          trade_id: string
          updated_at: string | null
          user_id: string
          vault_entries: string[] | null
        }
        ComputedFields: never
        Insert: {
          app_id: number
          collection_id?: string | null
          created_at?: string | null
          mandatory?: boolean | null
          selected?: boolean | null
          snapshot?: Json | null
          total?: number
          trade_id: string
          updated_at?: string | null
          user_id: string
          vault_entries?: string[] | null
        }
        Update: {
          app_id?: number
          collection_id?: string | null
          created_at?: string | null
          mandatory?: boolean | null
          selected?: boolean | null
          snapshot?: Json | null
          total?: number
          trade_id?: string
          updated_at?: string | null
          user_id?: string
          vault_entries?: string[] | null
        }
        Relationships: [
          {
            foreignKeyName: 'trade_apps_app_id_fkey'
            columns: ['app_id']
            isOneToOne: false
            referencedRelation: 'apps'
            referencedColumns: ['id']
          },
          {
            foreignKeyName: 'trade_apps_collection_id_fkey'
            columns: ['collection_id']
            isOneToOne: false
            referencedRelation: 'collections'
            referencedColumns: ['id']
          },
          {
            foreignKeyName: 'trade_apps_trade_id_fkey'
            columns: ['trade_id']
            isOneToOne: false
            referencedRelation: 'trades'
            referencedColumns: ['id']
          },
          {
            foreignKeyName: 'trade_apps_user_id_fkey'
            columns: ['user_id']
            isOneToOne: false
            referencedRelation: 'user_statistics'
            referencedColumns: ['user_id']
          },
          {
            foreignKeyName: 'trade_apps_user_id_fkey'
            columns: ['user_id']
            isOneToOne: false
            referencedRelation: 'users'
            referencedColumns: ['id']
          }
        ]
      }
      trade_messages: {
        Row: {
          body: string
          created_at: string | null
          id: string
          trade_id: string
          updated_at: string | null
          user_id: string | null
        }
        ComputedFields: never
        Insert: {
          body: string
          created_at?: string | null
          id?: string
          trade_id: string
          updated_at?: string | null
          user_id?: string | null
        }
        Update: {
          body?: string
          created_at?: string | null
          id?: string
          trade_id?: string
          updated_at?: string | null
          user_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: 'trade_messages_trade_id_fkey'
            columns: ['trade_id']
            isOneToOne: false
            referencedRelation: 'trades'
            referencedColumns: ['id']
          },
          {
            foreignKeyName: 'trade_messages_user_id_fkey'
            columns: ['user_id']
            isOneToOne: false
            referencedRelation: 'user_statistics'
            referencedColumns: ['user_id']
          },
          {
            foreignKeyName: 'trade_messages_user_id_fkey'
            columns: ['user_id']
            isOneToOne: false
            referencedRelation: 'users'
            referencedColumns: ['id']
          }
        ]
      }
      trade_views: {
        Row: {
          created_at: string | null
          trade_id: string
          updated_at: string | null
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string | null
          trade_id: string
          updated_at?: string | null
          user_id: string
        }
        Update: {
          created_at?: string | null
          trade_id?: string
          updated_at?: string | null
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: 'trade_views_trade_id_fkey'
            columns: ['trade_id']
            isOneToOne: false
            referencedRelation: 'trades'
            referencedColumns: ['id']
          },
          {
            foreignKeyName: 'trade_views_user_id_fkey'
            columns: ['user_id']
            isOneToOne: false
            referencedRelation: 'user_statistics'
            referencedColumns: ['user_id']
          },
          {
            foreignKeyName: 'trade_views_user_id_fkey'
            columns: ['user_id']
            isOneToOne: false
            referencedRelation: 'users'
            referencedColumns: ['id']
          }
        ]
      }
      trades: {
        Row: {
          created_at: string | null
          criteria: Json | null
          id: string
          original_id: string | null
          receiver_disputed: boolean | null
          receiver_id: string | null
          receiver_total: number | null
          receiver_vaultless: boolean | null
          sender_disputed: boolean | null
          sender_id: string | null
          sender_total: number | null
          sender_vaultless: boolean | null
          status: Database['public']['Enums']['trade_status']
          updated_at: string | null
        }
        ComputedFields: never
        Insert: {
          created_at?: string | null
          criteria?: Json | null
          id?: string
          original_id?: string | null
          receiver_disputed?: boolean | null
          receiver_id?: string | null
          receiver_total?: number | null
          receiver_vaultless?: boolean | null
          sender_disputed?: boolean | null
          sender_id?: string | null
          sender_total?: number | null
          sender_vaultless?: boolean | null
          status: Database['public']['Enums']['trade_status']
          updated_at?: string | null
        }
        Update: {
          created_at?: string | null
          criteria?: Json | null
          id?: string
          original_id?: string | null
          receiver_disputed?: boolean | null
          receiver_id?: string | null
          receiver_total?: number | null
          receiver_vaultless?: boolean | null
          sender_disputed?: boolean | null
          sender_id?: string | null
          sender_total?: number | null
          sender_vaultless?: boolean | null
          status?: Database['public']['Enums']['trade_status']
          updated_at?: string | null
        }
        Relationships: [
          {
            foreignKeyName: 'trades_original_id_fkey'
            columns: ['original_id']
            isOneToOne: false
            referencedRelation: 'trades'
            referencedColumns: ['id']
          },
          {
            foreignKeyName: 'trades_receiver_id_fkey'
            columns: ['receiver_id']
            isOneToOne: false
            referencedRelation: 'user_statistics'
            referencedColumns: ['user_id']
          },
          {
            foreignKeyName: 'trades_receiver_id_fkey'
            columns: ['receiver_id']
            isOneToOne: false
            referencedRelation: 'users'
            referencedColumns: ['id']
          },
          {
            foreignKeyName: 'trades_sender_id_fkey'
            columns: ['sender_id']
            isOneToOne: false
            referencedRelation: 'user_statistics'
            referencedColumns: ['user_id']
          },
          {
            foreignKeyName: 'trades_sender_id_fkey'
            columns: ['sender_id']
            isOneToOne: false
            referencedRelation: 'users'
            referencedColumns: ['id']
          }
        ]
      }
      updater_queue: {
        Row: {
          created_at: string | null
          id: string
          type: Database['public']['Enums']['updater_queue_type']
          value: string | null
        }
        ComputedFields: never
        Insert: {
          created_at?: string | null
          id?: string
          type: Database['public']['Enums']['updater_queue_type']
          value?: string | null
        }
        Update: {
          created_at?: string | null
          id?: string
          type?: Database['public']['Enums']['updater_queue_type']
          value?: string | null
        }
        Relationships: []
      }
      users: {
        Row: {
          avatar: string | null
          background: string | null
          bio: string | null
          created_at: string | null
          custom_url: string | null
          discord_id: string | null
          display_name: string | null
          id: string
          public_key: string | null
          region: Database['public']['Enums']['country_code'] | null
          steam_id: string
          updated_at: string | null
        }
        ComputedFields: never
        Insert: {
          avatar?: string | null
          background?: string | null
          bio?: string | null
          created_at?: string | null
          custom_url?: string | null
          discord_id?: string | null
          display_name?: string | null
          id: string
          public_key?: string | null
          region?: Database['public']['Enums']['country_code'] | null
          steam_id: string
          updated_at?: string | null
        }
        Update: {
          avatar?: string | null
          background?: string | null
          bio?: string | null
          created_at?: string | null
          custom_url?: string | null
          discord_id?: string | null
          display_name?: string | null
          id?: string
          public_key?: string | null
          region?: Database['public']['Enums']['country_code'] | null
          steam_id?: string
          updated_at?: string | null
        }
        Relationships: []
      }
      vault_entries: {
        Row: {
          app_id: number
          created_at: string | null
          group_id: string
          id: string
          revealed_at: string | null
          trade_id: string | null
          type: Database['public']['Enums']['vault_entry_type']
          updated_at: string | null
          user_id: string
          is_sent: boolean | null
        }
        ComputedFields: 'is_sent'
        Insert: {
          app_id: number
          created_at?: string | null
          group_id?: string
          id?: string
          revealed_at?: string | null
          trade_id?: string | null
          type: Database['public']['Enums']['vault_entry_type']
          updated_at?: string | null
          user_id: string
        }
        Update: {
          app_id?: number
          created_at?: string | null
          group_id?: string
          id?: string
          revealed_at?: string | null
          trade_id?: string | null
          type?: Database['public']['Enums']['vault_entry_type']
          updated_at?: string | null
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: 'vault_entries_app_id_fkey'
            columns: ['app_id']
            isOneToOne: false
            referencedRelation: 'apps'
            referencedColumns: ['id']
          },
          {
            foreignKeyName: 'vault_entries_group_id_user_id_fkey'
            columns: ['group_id', 'user_id']
            isOneToOne: false
            referencedRelation: 'vault_groups'
            referencedColumns: ['id', 'user_id']
          },
          {
            foreignKeyName: 'vault_entries_trade_id_fkey'
            columns: ['trade_id']
            isOneToOne: false
            referencedRelation: 'trades'
            referencedColumns: ['id']
          },
          {
            foreignKeyName: 'vault_entries_user_id_fkey'
            columns: ['user_id']
            isOneToOne: false
            referencedRelation: 'user_statistics'
            referencedColumns: ['user_id']
          },
          {
            foreignKeyName: 'vault_entries_user_id_fkey'
            columns: ['user_id']
            isOneToOne: false
            referencedRelation: 'users'
            referencedColumns: ['id']
          }
        ]
      }
      vault_groups: {
        Row: {
          created_at: string | null
          id: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string | null
          id?: string
          user_id: string
        }
        Update: {
          created_at?: string | null
          id?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: 'vault_groups_user_id_fkey'
            columns: ['user_id']
            isOneToOne: false
            referencedRelation: 'user_statistics'
            referencedColumns: ['user_id']
          },
          {
            foreignKeyName: 'vault_groups_user_id_fkey'
            columns: ['user_id']
            isOneToOne: false
            referencedRelation: 'users'
            referencedColumns: ['id']
          }
        ]
      }
      vault_tags: {
        Row: {
          created_at: string | null
          private: boolean
          tag_id: number
          updated_at: string | null
          value_date: string | null
          value_number: number | null
          value_text: string | null
          value_texts: string[] | null
          vault_group_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string | null
          private?: boolean
          tag_id: number
          updated_at?: string | null
          value_date?: string | null
          value_number?: number | null
          value_text?: string | null
          value_texts?: string[] | null
          vault_group_id: string
        }
        Update: {
          created_at?: string | null
          private?: boolean
          tag_id?: number
          updated_at?: string | null
          value_date?: string | null
          value_number?: number | null
          value_text?: string | null
          value_texts?: string[] | null
          vault_group_id?: string
        }
        Relationships: [
          {
            foreignKeyName: 'vault_tags_tag_id_fkey'
            columns: ['tag_id']
            isOneToOne: false
            referencedRelation: 'tags'
            referencedColumns: ['id']
          },
          {
            foreignKeyName: 'vault_tags_vault_group_id_fkey'
            columns: ['vault_group_id']
            isOneToOne: false
            referencedRelation: 'vault_groups'
            referencedColumns: ['id']
          }
        ]
      }
      vault_values: {
        Row: {
          created_at: string | null
          receiver_id: string
          value: string
          vault_entry_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string | null
          receiver_id: string
          value: string
          vault_entry_id: string
        }
        Update: {
          created_at?: string | null
          receiver_id?: string
          value?: string
          vault_entry_id?: string
        }
        Relationships: [
          {
            foreignKeyName: 'vault_values_receiver_id_fkey'
            columns: ['receiver_id']
            isOneToOne: false
            referencedRelation: 'user_statistics'
            referencedColumns: ['user_id']
          },
          {
            foreignKeyName: 'vault_values_receiver_id_fkey'
            columns: ['receiver_id']
            isOneToOne: false
            referencedRelation: 'users'
            referencedColumns: ['id']
          },
          {
            foreignKeyName: 'vault_values_vault_entry_id_fkey'
            columns: ['vault_entry_id']
            isOneToOne: false
            referencedRelation: 'vault_entries'
            referencedColumns: ['id']
          }
        ]
      }
    }
    Views: {
      app_facets: {
        Row: {
          developers: string[] | null
          languages: string[] | null
          platforms: string[] | null
          publishers: string[] | null
          removed_as: string[] | null
          steamdeck: string[] | null
          tags: string[] | null
        }
        ComputedFields: never
        Relationships: []
      }
      site_statistics: {
        Row: {
          avg_trades: number | null
          disputed_trades: number | null
          top_region1: Database['public']['Enums']['country_code'] | null
          top_region2: Database['public']['Enums']['country_code'] | null
          top_region3: Database['public']['Enums']['country_code'] | null
          total_traded_volume: number | null
          total_trades: number | null
          total_users: number | null
          total_vault_entries: number | null
          trades_aborted: number | null
          trades_accepted: number | null
          trades_completed: number | null
          trades_declined: number | null
          trades_pending: number | null
          vault_entries_mine: number | null
          vault_entries_received: number | null
        }
        ComputedFields: never
        Relationships: []
      }
      trade_partners: {
        Row: {
          partner_id: string | null
          total_completed_trades: number | null
          user_id: string | null
        }
        ComputedFields: never
        Relationships: []
      }
      user_statistics: {
        Row: {
          avg_communication: number | null
          avg_fairness: number | null
          avg_helpfulness: number | null
          avg_speed: number | null
          completed_trades_distinct_users: number | null
          last_active_at: string | null
          last_given_review_id: string | null
          last_received_review_id: string | null
          latest_received_app_id: number | null
          latest_trade_id: string | null
          master_blacklist_apps: number | null
          master_library_apps: number | null
          master_tradelist_apps: number | null
          master_wishlist_apps: number | null
          reviews_given: number | null
          reviews_received: number | null
          total_collections: number | null
          total_reviews: number | null
          trades_aborted: number | null
          trades_accepted: number | null
          trades_completed: number | null
          trades_countered: number | null
          trades_declined: number | null
          trades_disputed: number | null
          trades_pending: number | null
          user_id: string
          vault_entries_mine: number | null
          vault_entries_received: number | null
        }
        ComputedFields: never
        Relationships: [
          {
            foreignKeyName: 'vault_entries_app_id_fkey'
            columns: ['latest_received_app_id']
            isOneToOne: false
            referencedRelation: 'apps'
            referencedColumns: ['id']
          }
        ]
      }
    }
    Functions: {
      add_collection_app: {
        Args: { p_app_id: number, p_collection_id: string, p_title: string }
        Returns: undefined
      }
      app_title_match_score: { Args: { p_query: string, p_title: string }, Returns: number }
      apply_matches_delta: {
        Args: {
          p_app_ids: number[]
          p_is_insert: boolean
          p_type: Database['public']['Enums']['collection_type']
          p_user_id: string
        }
        Returns: undefined
      }
      bulk_insert: { Args: { p_records: Json, p_table: string }, Returns: undefined }
      bulk_remove_collection_apps: {
        Args: { p_apps: number[], p_collection_id: string }
        Returns: undefined
      }
      bulk_upsert: {
        Args: {
          p_conflict_fields: string[]
          p_records: Json
          p_table: string
          p_update_fields: string[]
        }
        Returns: number
      }
      call_edge_function: { Args: { p_body?: Json, p_name: string }, Returns: undefined }
      clean_app_collections: {
        Args: { p_do_collections?: boolean, p_do_counts?: boolean }
        Returns: undefined
      }
      create_api_key: {
        Args: { p_label?: string }
        Returns: {
          api_key: string
          created_at: string
          id: string
          key_prefix: string
          label: string
        }[]
      }
      find_matches: {
        Args: {
          p_discord_only?: boolean
          p_have_app_id?: number
          p_limit?: number
          p_match_type?: string
          p_offset?: number
          p_regions?: Database['public']['Enums']['country_code'][]
          p_sort_by?: string
          p_user_id?: string
          p_want_app_id?: number
          p_wishlist_collection_id?: string
        }
        Returns: {
          avatar: string
          bio: string
          custom_url: string
          discord_notifiable: boolean
          display_name: string
          have_app_ids: number[]
          have_count: number
          last_active_at: string
          match_score: number
          region: Database['public']['Enums']['country_code']
          steam_id: string
          total_count: number
          trades_completed: number
          trades_disputed: number
          trades_with_caller: number
          user_id: string
          want_app_ids: number[]
          want_count: number
        }[]
      }
      get_apps_metadata: { Args: Record<PropertyKey, never>, Returns: Json }
      get_collection_filtered_apps: {
        Args: {
          p_any_collections?: boolean
          p_base_collection_ids?: string[]
          p_exclude_app_ids?: number[]
          p_exclude_collection_ids?: string[]
          p_include_app_ids?: number[]
          p_only_app_ids?: number[]
          p_only_collection_ids?: string[]
          p_sort_by?: string
          p_sort_order?: string
          p_tag_filters?: Json
        }
        Returns: {
          achievements: number | null
          alt_titles: string[] | null
          blacklists: number | null
          bundles: number | null
          cards: number | null
          change_number: number | null
          created_at: string | null
          description: string | null
          developers: string[] | null
          discounted_price: number | null
          exfgls: boolean | null
          free: boolean | null
          giveaways: number | null
          header: string | null
          historical_low: number | null
          id: number
          languages: string[] | null
          libraries: number | null
          market_price: number | null
          negative_reviews: number | null
          parent_id: number | null
          platforms: string[] | null
          plus_one: boolean | null
          positive_reviews: number | null
          publishers: string[] | null
          released_at: string | null
          removed_as: string | null
          removed_at: string | null
          retail_price: number | null
          screenshots: string[] | null
          search_text: string | null
          steam_bundles: number | null
          steam_packages: number | null
          steamdeck: string | null
          tags: string[] | null
          title: string | null
          tradelists: number | null
          type: Database['public']['Enums']['app_type']
          updated_at: string | null
          videos: string[] | null
          website: string | null
          wilson_score: number | null
          wishlists: number | null
        }[]
        SetofOptions: {
          from: '*'
          to: 'apps'
          isOneToOne: false
          isSetofReturn: true
        }
      }
      get_combined_tradelist_apps: {
        Args: { p_app_ids: number[], p_user_id: string }
        Returns: {
          app_id: number
          group_key: string
          has_standalone: boolean
          sibling_app_ids: number[]
        }[]
      }
      get_master_collections_apps: {
        Args: {
          p_app_ids?: number[]
          p_source?: Database['public']['Enums']['collection_apps_source']
          p_types?: Database['public']['Enums']['collection_type'][]
          p_user_id: string
        }
        Returns: {
          blacklist: Json
          library: Json
          tradelist: Json
          wishlist: Json
        }[]
      }
      get_tradelist_collection_ids: { Args: { p_user_id: string }, Returns: string[] }
      get_vault_entries: {
        Args: { p_user_id: string }
        Returns: {
          app_id: number
          created_at: string
          group_id: string
          revealed_at: string
          trade_id: string
          type: Database['public']['Enums']['vault_entry_type']
          updated_at: string
          value: string
        }[]
      }
      immutable_unaccent: { Args: { p_text: string }, Returns: string }
      is_allowed_host: { Args: { allowed_hosts: string[], url: string }, Returns: boolean }
      is_sent: {
        Args: {
          ve: Omit<
            Database['public']['Tables']['vault_entries']['Row'],
            Database['public']['Tables']['vault_entries']['ComputedFields']
          >
        }
        Returns: boolean
      }
      list_api_keys: {
        Args: Record<PropertyKey, never>
        Returns: {
          created_at: string
          id: string
          key_prefix: string
          label: string
          last_used_at: string
        }[]
      }
      normalize_app_title: { Args: { p_title: string }, Returns: string }
      process_automatic_steam_syncs: { Args: Record<PropertyKey, never>, Returns: undefined }
      process_unread_message_notifications: {
        Args: Record<PropertyKey, never>
        Returns: undefined
      }
      refresh_user_matches: {
        Args: { p_type: Database['public']['Enums']['collection_type'], p_user_id: string }
        Returns: undefined
      }
      refresh_user_matches_for_collections: {
        Args: { p_collection_ids: string[] }
        Returns: undefined
      }
      refresh_user_statistics: { Args: Record<PropertyKey, never>, Returns: undefined }
      remove_collection_app: {
        Args: { p_app_id: number, p_collection_id: string }
        Returns: undefined
      }
      reset_vault: { Args: Record<PropertyKey, never>, Returns: undefined }
      revoke_api_key: { Args: { p_id: string }, Returns: undefined }
      search_app: {
        Args: { p_limit?: number, p_query: string }
        Returns: {
          alt_titles: string[]
          confidence: number
          header: string
          id: number
          query: string
          title: string
          type: Database['public']['Enums']['app_type']
        }[]
      }
      search_apps: {
        Args: { p_limit?: number, p_queries: string[] }
        Returns: {
          alt_titles: string[]
          confidence: number
          header: string
          id: number
          query: string
          title: string
          type: Database['public']['Enums']['app_type']
        }[]
      }
      send_discord_notification: {
        Args: {
          p_notification_type: string
          p_trade: Omit<
            Database['public']['Tables']['trades']['Row'],
            Database['public']['Tables']['trades']['ComputedFields']
          >
        }
        Returns: undefined
      }
      slugify: { Args: { v: string }, Returns: string }
      sync_user_app_stock: { Args: { p_app_ids: number[], p_user_id: string }, Returns: undefined }
      touch_master_collections: { Args: { p_collection_ids: string[] }, Returns: undefined }
      trades_sync_collections: { Args: { p_trade_id: string }, Returns: undefined }
      updater_dequeue: { Args: { p_count: number }, Returns: number[] }
      updater_enqueue: { Args: { p_appids: number[] }, Returns: undefined }
      wilson_lower_bound: {
        Args: { p_negative: number, p_positive: number, p_z?: number }
        Returns: number
      }
    }
    Enums: {
      app_type:
        | 'unknown'
        | 'advertising'
        | 'application'
        | 'beta'
        | 'comic'
        | 'config'
        | 'demo'
        | 'depotonly'
        | 'dlc'
        | 'driver'
        | 'episode'
        | 'franchise'
        | 'game'
        | 'guide'
        | 'hardware'
        | 'media'
        | 'mod'
        | 'movie'
        | 'music'
        | 'plugin'
        | 'series'
        | 'shortcut'
        | 'software'
        | 'tool'
        | 'video'
      collection_apps_source: 'user' | 'sync'
      collection_type:
        | 'app'
        | 'blacklist'
        | 'bundle'
        | 'custom'
        | 'giveaway'
        | 'library'
        | 'steambundle'
        | 'steampackage'
        | 'tradelist'
        | 'wishlist'
      country_code:
        | 'AF'
        | 'AL'
        | 'DZ'
        | 'AS'
        | 'AD'
        | 'AO'
        | 'AI'
        | 'AQ'
        | 'AG'
        | 'AR'
        | 'AM'
        | 'AW'
        | 'AU'
        | 'AT'
        | 'AZ'
        | 'BS'
        | 'BH'
        | 'BD'
        | 'BB'
        | 'BY'
        | 'BE'
        | 'BZ'
        | 'BJ'
        | 'BM'
        | 'BT'
        | 'BO'
        | 'BQ'
        | 'BA'
        | 'BW'
        | 'BV'
        | 'BR'
        | 'IO'
        | 'BN'
        | 'BG'
        | 'BF'
        | 'BI'
        | 'CV'
        | 'KH'
        | 'CM'
        | 'CA'
        | 'KY'
        | 'CF'
        | 'TD'
        | 'CL'
        | 'CN'
        | 'CX'
        | 'CC'
        | 'CO'
        | 'KM'
        | 'CD'
        | 'CG'
        | 'CK'
        | 'CR'
        | 'HR'
        | 'CU'
        | 'CW'
        | 'CY'
        | 'CZ'
        | 'CI'
        | 'DK'
        | 'DJ'
        | 'DM'
        | 'DO'
        | 'EC'
        | 'EG'
        | 'SV'
        | 'GQ'
        | 'ER'
        | 'EE'
        | 'SZ'
        | 'ET'
        | 'FK'
        | 'FO'
        | 'FJ'
        | 'FI'
        | 'FR'
        | 'GF'
        | 'PF'
        | 'TF'
        | 'GA'
        | 'GM'
        | 'GE'
        | 'DE'
        | 'GH'
        | 'GI'
        | 'GR'
        | 'GL'
        | 'GD'
        | 'GP'
        | 'GU'
        | 'GT'
        | 'GG'
        | 'GN'
        | 'GW'
        | 'GY'
        | 'HT'
        | 'HM'
        | 'VA'
        | 'HN'
        | 'HK'
        | 'HU'
        | 'IS'
        | 'IN'
        | 'ID'
        | 'IR'
        | 'IQ'
        | 'IE'
        | 'IM'
        | 'IL'
        | 'IT'
        | 'JM'
        | 'JP'
        | 'JE'
        | 'JO'
        | 'KZ'
        | 'KE'
        | 'KI'
        | 'KP'
        | 'KR'
        | 'KW'
        | 'KG'
        | 'LA'
        | 'LV'
        | 'LB'
        | 'LS'
        | 'LR'
        | 'LY'
        | 'LI'
        | 'LT'
        | 'LU'
        | 'MO'
        | 'MG'
        | 'MW'
        | 'MY'
        | 'MV'
        | 'ML'
        | 'MT'
        | 'MH'
        | 'MQ'
        | 'MR'
        | 'MU'
        | 'YT'
        | 'MX'
        | 'FM'
        | 'MD'
        | 'MC'
        | 'MN'
        | 'ME'
        | 'MS'
        | 'MA'
        | 'MZ'
        | 'MM'
        | 'NA'
        | 'NR'
        | 'NP'
        | 'NL'
        | 'NC'
        | 'NZ'
        | 'NI'
        | 'NE'
        | 'NG'
        | 'NU'
        | 'NF'
        | 'MP'
        | 'NO'
        | 'OM'
        | 'PK'
        | 'PW'
        | 'PS'
        | 'PA'
        | 'PG'
        | 'PY'
        | 'PE'
        | 'PH'
        | 'PN'
        | 'PL'
        | 'PT'
        | 'PR'
        | 'QA'
        | 'MK'
        | 'RO'
        | 'RU'
        | 'RW'
        | 'RE'
        | 'BL'
        | 'SH'
        | 'KN'
        | 'LC'
        | 'MF'
        | 'PM'
        | 'VC'
        | 'WS'
        | 'SM'
        | 'ST'
        | 'SA'
        | 'SN'
        | 'RS'
        | 'SC'
        | 'SL'
        | 'SG'
        | 'SX'
        | 'SK'
        | 'SI'
        | 'SB'
        | 'SO'
        | 'ZA'
        | 'GS'
        | 'SS'
        | 'ES'
        | 'LK'
        | 'SD'
        | 'SR'
        | 'SJ'
        | 'SE'
        | 'CH'
        | 'SY'
        | 'TW'
        | 'TJ'
        | 'TZ'
        | 'TH'
        | 'TL'
        | 'TG'
        | 'TK'
        | 'TO'
        | 'TT'
        | 'TN'
        | 'TR'
        | 'TM'
        | 'TC'
        | 'TV'
        | 'UG'
        | 'UA'
        | 'AE'
        | 'GB'
        | 'UM'
        | 'US'
        | 'UY'
        | 'UZ'
        | 'VU'
        | 'VE'
        | 'VN'
        | 'VG'
        | 'VI'
        | 'WF'
        | 'EH'
        | 'YE'
        | 'ZM'
        | 'ZW'
        | 'AX'
      notification:
        | 'new_trade'
        | 'accepted_trade'
        | 'new_vault_entry'
        | 'unread_messages'
        | 'disputed_trade'
        | 'resolved_trade'
      stock_tag_source: 'vault' | 'manual'
      tag_scope: 'stock' | 'collection'
      tag_type:
        | 'vault'
        | 'blacklist'
        | 'bundle'
        | 'custom'
        | 'giveaway'
        | 'library'
        | 'steam_bundle'
        | 'steam_package'
        | 'tradelist'
        | 'wishlist'
      tag_value_type:
        | 'boolean'
        | 'number'
        | 'date'
        | 'text'
        | 'select'
        | 'multi_select'
        | 'region_list'
        | 'package_id'
      trade_activity_type:
        | 'edited'
        | 'created'
        | 'accepted'
        | 'declined'
        | 'aborted'
        | 'completed'
        | 'disputed'
        | 'resolved'
        | 'countered'
      trade_status: 'pending' | 'accepted' | 'declined' | 'aborted' | 'completed'
      updater_queue_type:
        | 'app_names_check'
        | 'app_types_check'
        | 'app_cards_check'
        | 'app_removals_check'
        | 'app_list_check'
        | 'change_number'
        | 'ggdeals_deals_check'
        | 'ggdeals_bundles_check'
        | 'app_update'
        | 'steam_library_sync'
        | 'steam_wishlist_sync'
      vault_entry_type: 'key' | 'gift' | 'link' | 'curator'
      widget: 'welcome' | 'stats' | 'trade_activity' | 'users_online' | 'bundles' | 'changelog'
    }
    CompositeTypes: {
      [_ in never]: never;
    }
  }
};

type DatabaseWithoutInternals = Omit<Database, '__InternalSupabase'>;

type DefaultSchema = DatabaseWithoutInternals[Extract<keyof Database, 'public'>];

export type Tables<
  DefaultSchemaTableNameOrOptions extends
  | keyof (DefaultSchema['Tables'] & DefaultSchema['Views'])
  | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions['schema']]['Tables']
      & DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions['schema']]['Views'])
    : never) = never
> = DefaultSchemaTableNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions['schema']]['Tables']
    & DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions['schema']]['Views'])[TableName] extends {
    Row: infer R
  }
    ? R
    : never
  : DefaultSchemaTableNameOrOptions extends keyof (DefaultSchema['Tables'] & DefaultSchema['Views'])
    ? (DefaultSchema['Tables'] & DefaultSchema['Views'])[DefaultSchemaTableNameOrOptions] extends {
      Row: infer R
    }
      ? R
      : never
    : never;

export type TablesInsert<
  DefaultSchemaTableNameOrOptions extends
  | keyof DefaultSchema['Tables']
  | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions['schema']]['Tables']
    : never) = never
> = DefaultSchemaTableNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions['schema']]['Tables'][TableName] extends {
    Insert: infer I
  }
    ? I
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema['Tables']
    ? DefaultSchema['Tables'][DefaultSchemaTableNameOrOptions] extends {
      Insert: infer I
    }
      ? I
      : never
    : never;

export type TablesUpdate<
  DefaultSchemaTableNameOrOptions extends
  | keyof DefaultSchema['Tables']
  | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions['schema']]['Tables']
    : never) = never
> = DefaultSchemaTableNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions['schema']]['Tables'][TableName] extends {
    Update: infer U
  }
    ? U
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema['Tables']
    ? DefaultSchema['Tables'][DefaultSchemaTableNameOrOptions] extends {
      Update: infer U
    }
      ? U
      : never
    : never;

export type Enums<
  DefaultSchemaEnumNameOrOptions extends
  | keyof DefaultSchema['Enums']
  | { schema: keyof DatabaseWithoutInternals },
  EnumName extends (DefaultSchemaEnumNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions['schema']]['Enums']
    : never) = never
> = DefaultSchemaEnumNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions['schema']]['Enums'][EnumName]
  : DefaultSchemaEnumNameOrOptions extends keyof DefaultSchema['Enums']
    ? DefaultSchema['Enums'][DefaultSchemaEnumNameOrOptions]
    : never;

export type CompositeTypes<
  PublicCompositeTypeNameOrOptions extends
  | keyof DefaultSchema['CompositeTypes']
  | { schema: keyof DatabaseWithoutInternals },
  CompositeTypeName extends (PublicCompositeTypeNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions['schema']]['CompositeTypes']
    : never) = never
> = PublicCompositeTypeNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions['schema']]['CompositeTypes'][CompositeTypeName]
  : PublicCompositeTypeNameOrOptions extends keyof DefaultSchema['CompositeTypes']
    ? DefaultSchema['CompositeTypes'][PublicCompositeTypeNameOrOptions]
    : never;

export const Constants = {
  graphql_public: {
    Enums: {}
  },
  public: {
    Enums: {
      app_type: [
        'unknown',
        'advertising',
        'application',
        'beta',
        'comic',
        'config',
        'demo',
        'depotonly',
        'dlc',
        'driver',
        'episode',
        'franchise',
        'game',
        'guide',
        'hardware',
        'media',
        'mod',
        'movie',
        'music',
        'plugin',
        'series',
        'shortcut',
        'software',
        'tool',
        'video'
      ],
      collection_apps_source: ['user', 'sync'],
      collection_type: [
        'app',
        'blacklist',
        'bundle',
        'custom',
        'giveaway',
        'library',
        'steambundle',
        'steampackage',
        'tradelist',
        'wishlist'
      ],
      country_code: [
        'AF',
        'AL',
        'DZ',
        'AS',
        'AD',
        'AO',
        'AI',
        'AQ',
        'AG',
        'AR',
        'AM',
        'AW',
        'AU',
        'AT',
        'AZ',
        'BS',
        'BH',
        'BD',
        'BB',
        'BY',
        'BE',
        'BZ',
        'BJ',
        'BM',
        'BT',
        'BO',
        'BQ',
        'BA',
        'BW',
        'BV',
        'BR',
        'IO',
        'BN',
        'BG',
        'BF',
        'BI',
        'CV',
        'KH',
        'CM',
        'CA',
        'KY',
        'CF',
        'TD',
        'CL',
        'CN',
        'CX',
        'CC',
        'CO',
        'KM',
        'CD',
        'CG',
        'CK',
        'CR',
        'HR',
        'CU',
        'CW',
        'CY',
        'CZ',
        'CI',
        'DK',
        'DJ',
        'DM',
        'DO',
        'EC',
        'EG',
        'SV',
        'GQ',
        'ER',
        'EE',
        'SZ',
        'ET',
        'FK',
        'FO',
        'FJ',
        'FI',
        'FR',
        'GF',
        'PF',
        'TF',
        'GA',
        'GM',
        'GE',
        'DE',
        'GH',
        'GI',
        'GR',
        'GL',
        'GD',
        'GP',
        'GU',
        'GT',
        'GG',
        'GN',
        'GW',
        'GY',
        'HT',
        'HM',
        'VA',
        'HN',
        'HK',
        'HU',
        'IS',
        'IN',
        'ID',
        'IR',
        'IQ',
        'IE',
        'IM',
        'IL',
        'IT',
        'JM',
        'JP',
        'JE',
        'JO',
        'KZ',
        'KE',
        'KI',
        'KP',
        'KR',
        'KW',
        'KG',
        'LA',
        'LV',
        'LB',
        'LS',
        'LR',
        'LY',
        'LI',
        'LT',
        'LU',
        'MO',
        'MG',
        'MW',
        'MY',
        'MV',
        'ML',
        'MT',
        'MH',
        'MQ',
        'MR',
        'MU',
        'YT',
        'MX',
        'FM',
        'MD',
        'MC',
        'MN',
        'ME',
        'MS',
        'MA',
        'MZ',
        'MM',
        'NA',
        'NR',
        'NP',
        'NL',
        'NC',
        'NZ',
        'NI',
        'NE',
        'NG',
        'NU',
        'NF',
        'MP',
        'NO',
        'OM',
        'PK',
        'PW',
        'PS',
        'PA',
        'PG',
        'PY',
        'PE',
        'PH',
        'PN',
        'PL',
        'PT',
        'PR',
        'QA',
        'MK',
        'RO',
        'RU',
        'RW',
        'RE',
        'BL',
        'SH',
        'KN',
        'LC',
        'MF',
        'PM',
        'VC',
        'WS',
        'SM',
        'ST',
        'SA',
        'SN',
        'RS',
        'SC',
        'SL',
        'SG',
        'SX',
        'SK',
        'SI',
        'SB',
        'SO',
        'ZA',
        'GS',
        'SS',
        'ES',
        'LK',
        'SD',
        'SR',
        'SJ',
        'SE',
        'CH',
        'SY',
        'TW',
        'TJ',
        'TZ',
        'TH',
        'TL',
        'TG',
        'TK',
        'TO',
        'TT',
        'TN',
        'TR',
        'TM',
        'TC',
        'TV',
        'UG',
        'UA',
        'AE',
        'GB',
        'UM',
        'US',
        'UY',
        'UZ',
        'VU',
        'VE',
        'VN',
        'VG',
        'VI',
        'WF',
        'EH',
        'YE',
        'ZM',
        'ZW',
        'AX'
      ],
      notification: [
        'new_trade',
        'accepted_trade',
        'new_vault_entry',
        'unread_messages',
        'disputed_trade',
        'resolved_trade'
      ],
      stock_tag_source: ['vault', 'manual'],
      tag_scope: ['stock', 'collection'],
      tag_type: [
        'vault',
        'blacklist',
        'bundle',
        'custom',
        'giveaway',
        'library',
        'steam_bundle',
        'steam_package',
        'tradelist',
        'wishlist'
      ],
      tag_value_type: [
        'boolean',
        'number',
        'date',
        'text',
        'select',
        'multi_select',
        'region_list',
        'package_id'
      ],
      trade_activity_type: [
        'edited',
        'created',
        'accepted',
        'declined',
        'aborted',
        'completed',
        'disputed',
        'resolved',
        'countered'
      ],
      trade_status: ['pending', 'accepted', 'declined', 'aborted', 'completed'],
      updater_queue_type: [
        'app_names_check',
        'app_types_check',
        'app_cards_check',
        'app_removals_check',
        'app_list_check',
        'change_number',
        'ggdeals_deals_check',
        'ggdeals_bundles_check',
        'app_update',
        'steam_library_sync',
        'steam_wishlist_sync'
      ],
      vault_entry_type: ['key', 'gift', 'link', 'curator'],
      widget: ['welcome', 'stats', 'trade_activity', 'users_online', 'bundles', 'changelog']
    }
  }
} as const;
