export type Json =
  | string
  | number
  | boolean
  | null
  | { [key: string]: Json | undefined }
  | Json[]

export type Database = {
  // Allows to automatically instantiate createClient with right options
  // instead of createClient<Database, { PostgrestVersion: 'XX' }>(URL, KEY)
  __InternalSupabase: {
    PostgrestVersion: "14.17"
  }
  public: {
    Tables: {
      _restore_chunks: {
        Row: {
          body: string | null
          id: number
        }
        ComputedFields: never
        Insert: {
          body?: string | null
          id?: number
        }
        Update: {
          body?: string | null
          id?: number
        }
        Relationships: []
      }
      _restore_errors: {
        Row: {
          err: string | null
          seq: number | null
          state: string | null
          stmt: string | null
          ts: string | null
        }
        ComputedFields: never
        Insert: {
          err?: string | null
          seq?: number | null
          state?: string | null
          stmt?: string | null
          ts?: string | null
        }
        Update: {
          err?: string | null
          seq?: number | null
          state?: string | null
          stmt?: string | null
          ts?: string | null
        }
        Relationships: []
      }
      account_access_protected_functions: {
        Row: {
          function_oid: unknown
          original_definition: string
          protected_at: string
          protected_body_md5: string
          signature: string
        }
        ComputedFields: never
        Insert: {
          function_oid: unknown
          original_definition: string
          protected_at?: string
          protected_body_md5: string
          signature: string
        }
        Update: {
          function_oid?: unknown
          original_definition?: string
          protected_at?: string
          protected_body_md5?: string
          signature?: string
        }
        Relationships: []
      }
      account_access_protected_policies: {
        Row: {
          policy_md5: string
          protected_at: string
          table_oid: unknown
        }
        ComputedFields: never
        Insert: {
          policy_md5: string
          protected_at?: string
          table_oid: unknown
        }
        Update: {
          policy_md5?: string
          protected_at?: string
          table_oid?: unknown
        }
        Relationships: []
      }
      account_contact_preferences: {
        Row: {
          allow_email: boolean
          allow_internal_messages: boolean
          allow_phone: boolean
          allow_text: boolean
          created_at: string
          show_contact_buttons: boolean
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          allow_email?: boolean
          allow_internal_messages?: boolean
          allow_phone?: boolean
          allow_text?: boolean
          created_at?: string
          show_contact_buttons?: boolean
          updated_at?: string
          user_id: string
        }
        Update: {
          allow_email?: boolean
          allow_internal_messages?: boolean
          allow_phone?: boolean
          allow_text?: boolean
          created_at?: string
          show_contact_buttons?: boolean
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      account_deletion_controls: {
        Row: {
          id: boolean
          worker_enabled: boolean
        }
        ComputedFields: never
        Insert: {
          id?: boolean
          worker_enabled?: boolean
        }
        Update: {
          id?: boolean
          worker_enabled?: boolean
        }
        Relationships: []
      }
      account_deletion_jobs: {
        Row: {
          attempts: number
          available_at: string
          completed_at: string | null
          failures: number
          id: string
          last_error_code: string | null
          lease_token: string | null
          lease_until: string | null
          phase: string
          requested_at: string
          status: string
          user_id: string | null
        }
        ComputedFields: never
        Insert: {
          attempts?: number
          available_at?: string
          completed_at?: string | null
          failures?: number
          id?: string
          last_error_code?: string | null
          lease_token?: string | null
          lease_until?: string | null
          phase?: string
          requested_at?: string
          status?: string
          user_id?: string | null
        }
        Update: {
          attempts?: number
          available_at?: string
          completed_at?: string | null
          failures?: number
          id?: string
          last_error_code?: string | null
          lease_token?: string | null
          lease_until?: string | null
          phase?: string
          requested_at?: string
          status?: string
          user_id?: string | null
        }
        Relationships: []
      }
      account_notification_preferences: {
        Row: {
          created_at: string
          listing_activity: boolean
          listing_upgrade_receipts: boolean
          marketing_email: boolean
          message_alerts: boolean
          product_updates: boolean
          review_requests: boolean
          saved_search_matches: boolean
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          listing_activity?: boolean
          listing_upgrade_receipts?: boolean
          marketing_email?: boolean
          message_alerts?: boolean
          product_updates?: boolean
          review_requests?: boolean
          saved_search_matches?: boolean
          updated_at?: string
          user_id: string
        }
        Update: {
          created_at?: string
          listing_activity?: boolean
          listing_upgrade_receipts?: boolean
          marketing_email?: boolean
          message_alerts?: boolean
          product_updates?: boolean
          review_requests?: boolean
          saved_search_matches?: boolean
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      admin_audit_log: {
        Row: {
          action: string
          actor_id: string | null
          after: Json | null
          before: Json | null
          created_at: string
          entity: string
          entity_id: string | null
          id: string
          note: string | null
        }
        ComputedFields: never
        Insert: {
          action: string
          actor_id?: string | null
          after?: Json | null
          before?: Json | null
          created_at?: string
          entity: string
          entity_id?: string | null
          id?: string
          note?: string | null
        }
        Update: {
          action?: string
          actor_id?: string | null
          after?: Json | null
          before?: Json | null
          created_at?: string
          entity?: string
          entity_id?: string | null
          id?: string
          note?: string | null
        }
        Relationships: []
      }
      adzuna_api_requests: {
        Row: {
          created_at: string
          id: number
          query_key: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: never
          query_key: string
        }
        Update: {
          created_at?: string
          id?: never
          query_key?: string
        }
        Relationships: []
      }
      adzuna_search_cache: {
        Row: {
          expires_at: string
          payload: NonNullable<Json>
          query_key: string
        }
        ComputedFields: never
        Insert: {
          expires_at: string
          payload: NonNullable<Json>
          query_key: string
        }
        Update: {
          expires_at?: string
          payload?: NonNullable<Json>
          query_key?: string
        }
        Relationships: []
      }
      analytics_events: {
        Row: {
          id: string
          is_demo: boolean
          name: string
          occurred_at: string
          props: NonNullable<Json>
          session_id: string | null
          user_id: string | null
        }
        ComputedFields: never
        Insert: {
          id?: string
          is_demo?: boolean
          name: string
          occurred_at?: string
          props?: NonNullable<Json>
          session_id?: string | null
          user_id?: string | null
        }
        Update: {
          id?: string
          is_demo?: boolean
          name?: string
          occurred_at?: string
          props?: NonNullable<Json>
          session_id?: string | null
          user_id?: string | null
        }
        Relationships: []
      }
      ask_events: {
        Row: {
          actor_id: string | null
          ask_id: string
          created_at: string
          event_type: Database["public"]["Enums"]["listing_event_type"]
          from_status: Database["public"]["Enums"]["listing_status"] | null
          id: string
          note: string | null
          price_cents: number | null
          to_status: Database["public"]["Enums"]["listing_status"] | null
        }
        ComputedFields: never
        Insert: {
          actor_id?: string | null
          ask_id: string
          created_at?: string
          event_type: Database["public"]["Enums"]["listing_event_type"]
          from_status?: Database["public"]["Enums"]["listing_status"] | null
          id?: string
          note?: string | null
          price_cents?: number | null
          to_status?: Database["public"]["Enums"]["listing_status"] | null
        }
        Update: {
          actor_id?: string | null
          ask_id?: string
          created_at?: string
          event_type?: Database["public"]["Enums"]["listing_event_type"]
          from_status?: Database["public"]["Enums"]["listing_status"] | null
          id?: string
          note?: string | null
          price_cents?: number | null
          to_status?: Database["public"]["Enums"]["listing_status"] | null
        }
        Relationships: [
          {
            foreignKeyName: "ask_events_ask_id_fkey"
            columns: ["ask_id"]
            isOneToOne: false
            referencedRelation: "active_seller_listings"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "ask_events_ask_id_fkey"
            columns: ["ask_id"]
            isOneToOne: false
            referencedRelation: "asks"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "ask_events_ask_id_fkey"
            columns: ["ask_id"]
            isOneToOne: false
            referencedRelation: "variant_sourcing_offers"
            referencedColumns: ["ask_id"]
          },
        ]
      }
      ask_media: {
        Row: {
          ask_id: string
          caption: string | null
          created_at: string
          id: string
          position: number
          storage_path: string
        }
        ComputedFields: never
        Insert: {
          ask_id: string
          caption?: string | null
          created_at?: string
          id?: string
          position?: number
          storage_path: string
        }
        Update: {
          ask_id?: string
          caption?: string | null
          created_at?: string
          id?: string
          position?: number
          storage_path?: string
        }
        Relationships: [
          {
            foreignKeyName: "ask_media_ask_id_fkey"
            columns: ["ask_id"]
            isOneToOne: false
            referencedRelation: "active_seller_listings"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "ask_media_ask_id_fkey"
            columns: ["ask_id"]
            isOneToOne: false
            referencedRelation: "asks"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "ask_media_ask_id_fkey"
            columns: ["ask_id"]
            isOneToOne: false
            referencedRelation: "variant_sourcing_offers"
            referencedColumns: ["ask_id"]
          },
        ]
      }
      asks: {
        Row: {
          acquired_location_id: string | null
          approved_at: string | null
          approved_by: string | null
          created_at: string
          currency: string
          dealer_id: string | null
          evidence_count: number
          expires_at: string
          featured_until: string | null
          fulfillment_window_days: number | null
          id: string
          in_hand: boolean
          is_demo: boolean
          item_condition: Database["public"]["Enums"]["item_condition"]
          matched_order_id: string | null
          parcel_height_in: number | null
          parcel_length_in: number | null
          parcel_weight_lb: number | null
          parcel_width_in: number | null
          price_cents: number
          product_id: string
          promoted_at: string | null
          public_media_count: number
          ranking_at: string
          review_note: string | null
          seller_id: string
          seller_note: string | null
          ship_by_days: number
          sold_at: string | null
          status: Database["public"]["Enums"]["listing_status"]
          updated_at: string
          variant_id: string
          catalog_is_featured: boolean | null
        }
        ComputedFields: "catalog_is_featured"
        Insert: {
          acquired_location_id?: string | null
          approved_at?: string | null
          approved_by?: string | null
          created_at?: string
          currency?: string
          dealer_id?: string | null
          evidence_count?: number
          expires_at?: string
          featured_until?: string | null
          fulfillment_window_days?: number | null
          id?: string
          in_hand?: boolean
          is_demo?: boolean
          item_condition?: Database["public"]["Enums"]["item_condition"]
          matched_order_id?: string | null
          parcel_height_in?: number | null
          parcel_length_in?: number | null
          parcel_weight_lb?: number | null
          parcel_width_in?: number | null
          price_cents: number
          product_id: string
          promoted_at?: string | null
          public_media_count?: number
          ranking_at?: string
          review_note?: string | null
          seller_id: string
          seller_note?: string | null
          ship_by_days?: number
          sold_at?: string | null
          status?: Database["public"]["Enums"]["listing_status"]
          updated_at?: string
          variant_id: string
        }
        Update: {
          acquired_location_id?: string | null
          approved_at?: string | null
          approved_by?: string | null
          created_at?: string
          currency?: string
          dealer_id?: string | null
          evidence_count?: number
          expires_at?: string
          featured_until?: string | null
          fulfillment_window_days?: number | null
          id?: string
          in_hand?: boolean
          is_demo?: boolean
          item_condition?: Database["public"]["Enums"]["item_condition"]
          matched_order_id?: string | null
          parcel_height_in?: number | null
          parcel_length_in?: number | null
          parcel_weight_lb?: number | null
          parcel_width_in?: number | null
          price_cents?: number
          product_id?: string
          promoted_at?: string | null
          public_media_count?: number
          ranking_at?: string
          review_note?: string | null
          seller_id?: string
          seller_note?: string | null
          ship_by_days?: number
          sold_at?: string | null
          status?: Database["public"]["Enums"]["listing_status"]
          updated_at?: string
          variant_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "asks_acquired_location_id_fkey"
            columns: ["acquired_location_id"]
            isOneToOne: false
            referencedRelation: "locations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "asks_dealer_id_fkey"
            columns: ["dealer_id"]
            isOneToOne: false
            referencedRelation: "dealer_profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "asks_matched_order_fk"
            columns: ["matched_order_id"]
            isOneToOne: false
            referencedRelation: "orders"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "asks_product_id_fkey"
            columns: ["product_id"]
            isOneToOne: false
            referencedRelation: "products"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "asks_variant_id_fkey"
            columns: ["variant_id"]
            isOneToOne: false
            referencedRelation: "product_variants"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "asks_variant_id_fkey"
            columns: ["variant_id"]
            isOneToOne: false
            referencedRelation: "variant_market_summary"
            referencedColumns: ["variant_id"]
          },
          {
            foreignKeyName: "asks_variant_id_fkey"
            columns: ["variant_id"]
            isOneToOne: false
            referencedRelation: "variant_watch_counts"
            referencedColumns: ["variant_id"]
          },
        ]
      }
      avantlink_merchandise: {
        Row: {
          active: boolean
          category_slug: string
          description: string
          first_seen_at: string
          id: string
          payload: NonNullable<Json>
          price_cents: number
          scope_key: string
          sku: string
          source_refreshed_at: string
          title: string
        }
        ComputedFields: never
        Insert: {
          active?: boolean
          category_slug: string
          description?: string
          first_seen_at?: string
          id: string
          payload: NonNullable<Json>
          price_cents: number
          scope_key: string
          sku: string
          source_refreshed_at?: string
          title: string
        }
        Update: {
          active?: boolean
          category_slug?: string
          description?: string
          first_seen_at?: string
          id?: string
          payload?: NonNullable<Json>
          price_cents?: number
          scope_key?: string
          sku?: string
          source_refreshed_at?: string
          title?: string
        }
        Relationships: []
      }
      avantlink_merchandise_requests: {
        Row: {
          created_at: string
          id: number
          scope_key: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: never
          scope_key: string
        }
        Update: {
          created_at?: string
          id?: never
          scope_key?: string
        }
        Relationships: []
      }
      avantlink_merchandise_scopes: {
        Row: {
          accepted_count: number
          completed_at: string | null
          generation_started_at: string | null
          last_error: string | null
          lease_until: string | null
          next_offset: number
          received_count: number
          scope_key: string
        }
        ComputedFields: never
        Insert: {
          accepted_count?: number
          completed_at?: string | null
          generation_started_at?: string | null
          last_error?: string | null
          lease_until?: string | null
          next_offset?: number
          received_count?: number
          scope_key: string
        }
        Update: {
          accepted_count?: number
          completed_at?: string | null
          generation_started_at?: string | null
          last_error?: string | null
          lease_until?: string | null
          next_offset?: number
          received_count?: number
          scope_key?: string
        }
        Relationships: []
      }
      bid_events: {
        Row: {
          actor_id: string | null
          bid_id: string
          created_at: string
          event_type: Database["public"]["Enums"]["listing_event_type"]
          from_status: Database["public"]["Enums"]["listing_status"] | null
          id: string
          note: string | null
          price_cents: number | null
          to_status: Database["public"]["Enums"]["listing_status"] | null
        }
        ComputedFields: never
        Insert: {
          actor_id?: string | null
          bid_id: string
          created_at?: string
          event_type: Database["public"]["Enums"]["listing_event_type"]
          from_status?: Database["public"]["Enums"]["listing_status"] | null
          id?: string
          note?: string | null
          price_cents?: number | null
          to_status?: Database["public"]["Enums"]["listing_status"] | null
        }
        Update: {
          actor_id?: string | null
          bid_id?: string
          created_at?: string
          event_type?: Database["public"]["Enums"]["listing_event_type"]
          from_status?: Database["public"]["Enums"]["listing_status"] | null
          id?: string
          note?: string | null
          price_cents?: number | null
          to_status?: Database["public"]["Enums"]["listing_status"] | null
        }
        Relationships: [
          {
            foreignKeyName: "bid_events_bid_id_fkey"
            columns: ["bid_id"]
            isOneToOne: false
            referencedRelation: "bids"
            referencedColumns: ["id"]
          },
        ]
      }
      bids: {
        Row: {
          buyer_id: string
          created_at: string
          currency: string
          expires_at: string
          id: string
          is_demo: boolean
          matched_order_id: string | null
          payment_authorized: boolean
          payment_authorized_at: string | null
          price_cents: number
          product_id: string
          status: Database["public"]["Enums"]["listing_status"]
          updated_at: string
          variant_id: string
        }
        ComputedFields: never
        Insert: {
          buyer_id: string
          created_at?: string
          currency?: string
          expires_at?: string
          id?: string
          is_demo?: boolean
          matched_order_id?: string | null
          payment_authorized?: boolean
          payment_authorized_at?: string | null
          price_cents: number
          product_id: string
          status?: Database["public"]["Enums"]["listing_status"]
          updated_at?: string
          variant_id: string
        }
        Update: {
          buyer_id?: string
          created_at?: string
          currency?: string
          expires_at?: string
          id?: string
          is_demo?: boolean
          matched_order_id?: string | null
          payment_authorized?: boolean
          payment_authorized_at?: string | null
          price_cents?: number
          product_id?: string
          status?: Database["public"]["Enums"]["listing_status"]
          updated_at?: string
          variant_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "bids_matched_order_fk"
            columns: ["matched_order_id"]
            isOneToOne: false
            referencedRelation: "orders"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "bids_product_id_fkey"
            columns: ["product_id"]
            isOneToOne: false
            referencedRelation: "products"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "bids_variant_id_fkey"
            columns: ["variant_id"]
            isOneToOne: false
            referencedRelation: "product_variants"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "bids_variant_id_fkey"
            columns: ["variant_id"]
            isOneToOne: false
            referencedRelation: "variant_market_summary"
            referencedColumns: ["variant_id"]
          },
          {
            foreignKeyName: "bids_variant_id_fkey"
            columns: ["variant_id"]
            isOneToOne: false
            referencedRelation: "variant_watch_counts"
            referencedColumns: ["variant_id"]
          },
        ]
      }
      brands: {
        Row: {
          created_at: string
          id: string
          name: string
          slug: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          name: string
          slug: string
        }
        Update: {
          created_at?: string
          id?: string
          name?: string
          slug?: string
        }
        Relationships: []
      }
      business_listing_attribution: {
        Row: {
          business_key: string
          listing_id: string
          source: string
          title: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          business_key: string
          listing_id: string
          source: string
          title: string
          updated_at?: string
        }
        Update: {
          business_key?: string
          listing_id?: string
          source?: string
          title?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "business_listing_attribution_business_key_fkey"
            columns: ["business_key"]
            isOneToOne: false
            referencedRelation: "business_performance_entities"
            referencedColumns: ["business_key"]
          },
        ]
      }
      business_performance_entities: {
        Row: {
          business_key: string
          canonical_key: string
          metadata: NonNullable<Json>
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          business_key: string
          canonical_key: string
          metadata: NonNullable<Json>
          updated_at?: string
        }
        Update: {
          business_key?: string
          canonical_key?: string
          metadata?: NonNullable<Json>
          updated_at?: string
        }
        Relationships: []
      }
      business_sales_assumptions: {
        Row: {
          business_key: string
          conversion_percent: number | null
          updated_at: string
          updated_by: string
        }
        ComputedFields: never
        Insert: {
          business_key: string
          conversion_percent?: number | null
          updated_at?: string
          updated_by: string
        }
        Update: {
          business_key?: string
          conversion_percent?: number | null
          updated_at?: string
          updated_by?: string
        }
        Relationships: []
      }
      business_tracking_release: {
        Row: {
          id: boolean
          tracking_started_at: string
        }
        ComputedFields: never
        Insert: {
          id?: boolean
          tracking_started_at?: string
        }
        Update: {
          id?: boolean
          tracking_started_at?: string
        }
        Relationships: []
      }
      categories: {
        Row: {
          created_at: string
          id: string
          name: string
          position: number
          slug: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          name: string
          position?: number
          slug: string
        }
        Update: {
          created_at?: string
          id?: string
          name?: string
          position?: number
          slug?: string
        }
        Relationships: []
      }
      checkout_shipping_quotes: {
        Row: {
          address: NonNullable<Json>
          ask_id: string | null
          buyer_id: string
          created_at: string
          expires_at: string
          id: string
          option_ref: string | null
          provider: string
          provider_shipment_id: string | null
          rates: NonNullable<Json>
          variant_id: string | null
        }
        ComputedFields: never
        Insert: {
          address: NonNullable<Json>
          ask_id?: string | null
          buyer_id: string
          created_at?: string
          expires_at?: string
          id?: string
          option_ref?: string | null
          provider?: string
          provider_shipment_id?: string | null
          rates: NonNullable<Json>
          variant_id?: string | null
        }
        Update: {
          address?: NonNullable<Json>
          ask_id?: string | null
          buyer_id?: string
          created_at?: string
          expires_at?: string
          id?: string
          option_ref?: string | null
          provider?: string
          provider_shipment_id?: string | null
          rates?: NonNullable<Json>
          variant_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "checkout_shipping_quotes_ask_id_fkey"
            columns: ["ask_id"]
            isOneToOne: false
            referencedRelation: "active_seller_listings"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "checkout_shipping_quotes_ask_id_fkey"
            columns: ["ask_id"]
            isOneToOne: false
            referencedRelation: "asks"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "checkout_shipping_quotes_ask_id_fkey"
            columns: ["ask_id"]
            isOneToOne: false
            referencedRelation: "variant_sourcing_offers"
            referencedColumns: ["ask_id"]
          },
          {
            foreignKeyName: "checkout_shipping_quotes_variant_id_fkey"
            columns: ["variant_id"]
            isOneToOne: false
            referencedRelation: "product_variants"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "checkout_shipping_quotes_variant_id_fkey"
            columns: ["variant_id"]
            isOneToOne: false
            referencedRelation: "variant_market_summary"
            referencedColumns: ["variant_id"]
          },
          {
            foreignKeyName: "checkout_shipping_quotes_variant_id_fkey"
            columns: ["variant_id"]
            isOneToOne: false
            referencedRelation: "variant_watch_counts"
            referencedColumns: ["variant_id"]
          },
        ]
      }
      classified_listing_details: {
        Row: {
          city: string
          created_at: string
          fulfillment_mode: string
          home_acreage: string | null
          home_acres: number | null
          home_appliances_included: string | null
          home_available: string | null
          home_basement_type: string | null
          home_bathrooms: number | null
          home_bedrooms: number | null
          home_cooling: string | null
          home_exterior_material: string | null
          home_floor_coverings: string | null
          home_garage_parking: string | null
          home_heating: string | null
          home_hoa_fees: string | null
          home_lease_length: string | null
          home_mode: string | null
          home_open_house: string | null
          home_pets_policy: string | null
          home_property_type: string | null
          home_school_district: string | null
          home_smoking_policy: string | null
          home_special_features: string | null
          home_square_feet: number | null
          home_yard: string | null
          home_year_built: number | null
          item_details: NonNullable<Json>
          job_application_external_contact: string | null
          job_application_method: string
          job_category: string | null
          job_education_level: string | null
          job_employer_address: string | null
          job_employer_name: string | null
          job_employment_type: string | null
          job_experience_required: string | null
          job_pay_max: number | null
          job_pay_min: number | null
          job_pay_type: string | null
          job_qualifications: string[] | null
          job_responsibilities: string[] | null
          listing_id: string
          pet_age: string | null
          pet_breed: string | null
          pet_breeding_terms: string | null
          pet_good_with_cats: string | null
          pet_good_with_dogs: string | null
          pet_good_with_kids: string | null
          pet_hypoallergenic: string | null
          pet_indoor_outdoor: string | null
          pet_microchipped: string | null
          pet_name: string | null
          pet_offered_by: string | null
          pet_placement_type: string | null
          pet_records_available: string | null
          pet_sex: string | null
          pet_spayed_neutered: string | null
          pet_special_needs: string | null
          pet_species: string | null
          pet_subcategory: string | null
          pet_vaccinated: string | null
          postal_code: string | null
          powersports_engine_cc: number | null
          powersports_engine_hours: number | null
          powersports_seats: number | null
          region: string
          rv_dry_weight: number | null
          rv_length: number | null
          rv_make_key: string | null
          rv_sleeps: number | null
          rv_slide_outs: number | null
          service_area: string | null
          service_availability: string | null
          service_business_address: string | null
          service_license_lookup_url: string | null
          service_license_number: string | null
          service_offerings: string[] | null
          service_price_max_cents: number | null
          service_pricing_type: string | null
          service_subcategory: string | null
          state: string
          updated_at: string
          vehicle_body_style: string | null
          vehicle_drivetrain: string | null
          vehicle_exterior_color: string | null
          vehicle_fuel_type: string | null
          vehicle_make: string | null
          vehicle_mileage: number | null
          vehicle_model: string | null
          vehicle_title_status: string | null
          vehicle_transmission: string | null
          vehicle_trim: string | null
          vehicle_year: number | null
          vin: string | null
        }
        ComputedFields: never
        Insert: {
          city: string
          created_at?: string
          fulfillment_mode: string
          home_acreage?: string | null
          home_acres?: number | null
          home_appliances_included?: string | null
          home_available?: string | null
          home_basement_type?: string | null
          home_bathrooms?: number | null
          home_bedrooms?: number | null
          home_cooling?: string | null
          home_exterior_material?: string | null
          home_floor_coverings?: string | null
          home_garage_parking?: string | null
          home_heating?: string | null
          home_hoa_fees?: string | null
          home_lease_length?: string | null
          home_mode?: string | null
          home_open_house?: string | null
          home_pets_policy?: string | null
          home_property_type?: string | null
          home_school_district?: string | null
          home_smoking_policy?: string | null
          home_special_features?: string | null
          home_square_feet?: number | null
          home_yard?: string | null
          home_year_built?: number | null
          item_details?: NonNullable<Json>
          job_application_external_contact?: string | null
          job_application_method?: string
          job_category?: string | null
          job_education_level?: string | null
          job_employer_address?: string | null
          job_employer_name?: string | null
          job_employment_type?: string | null
          job_experience_required?: string | null
          job_pay_max?: number | null
          job_pay_min?: number | null
          job_pay_type?: string | null
          job_qualifications?: string[] | null
          job_responsibilities?: string[] | null
          listing_id: string
          pet_age?: string | null
          pet_breed?: string | null
          pet_breeding_terms?: string | null
          pet_good_with_cats?: string | null
          pet_good_with_dogs?: string | null
          pet_good_with_kids?: string | null
          pet_hypoallergenic?: string | null
          pet_indoor_outdoor?: string | null
          pet_microchipped?: string | null
          pet_name?: string | null
          pet_offered_by?: string | null
          pet_placement_type?: string | null
          pet_records_available?: string | null
          pet_sex?: string | null
          pet_spayed_neutered?: string | null
          pet_special_needs?: string | null
          pet_species?: string | null
          pet_subcategory?: string | null
          pet_vaccinated?: string | null
          postal_code?: string | null
          powersports_engine_cc?: never
          powersports_engine_hours?: never
          powersports_seats?: never
          region: string
          rv_dry_weight?: never
          rv_length?: never
          rv_make_key?: never
          rv_sleeps?: never
          rv_slide_outs?: never
          service_area?: string | null
          service_availability?: string | null
          service_business_address?: string | null
          service_license_lookup_url?: string | null
          service_license_number?: string | null
          service_offerings?: string[] | null
          service_price_max_cents?: number | null
          service_pricing_type?: string | null
          service_subcategory?: string | null
          state?: string
          updated_at?: string
          vehicle_body_style?: string | null
          vehicle_drivetrain?: string | null
          vehicle_exterior_color?: string | null
          vehicle_fuel_type?: string | null
          vehicle_make?: string | null
          vehicle_mileage?: number | null
          vehicle_model?: string | null
          vehicle_title_status?: string | null
          vehicle_transmission?: string | null
          vehicle_trim?: string | null
          vehicle_year?: number | null
          vin?: string | null
        }
        Update: {
          city?: string
          created_at?: string
          fulfillment_mode?: string
          home_acreage?: string | null
          home_acres?: number | null
          home_appliances_included?: string | null
          home_available?: string | null
          home_basement_type?: string | null
          home_bathrooms?: number | null
          home_bedrooms?: number | null
          home_cooling?: string | null
          home_exterior_material?: string | null
          home_floor_coverings?: string | null
          home_garage_parking?: string | null
          home_heating?: string | null
          home_hoa_fees?: string | null
          home_lease_length?: string | null
          home_mode?: string | null
          home_open_house?: string | null
          home_pets_policy?: string | null
          home_property_type?: string | null
          home_school_district?: string | null
          home_smoking_policy?: string | null
          home_special_features?: string | null
          home_square_feet?: number | null
          home_yard?: string | null
          home_year_built?: number | null
          item_details?: NonNullable<Json>
          job_application_external_contact?: string | null
          job_application_method?: string
          job_category?: string | null
          job_education_level?: string | null
          job_employer_address?: string | null
          job_employer_name?: string | null
          job_employment_type?: string | null
          job_experience_required?: string | null
          job_pay_max?: number | null
          job_pay_min?: number | null
          job_pay_type?: string | null
          job_qualifications?: string[] | null
          job_responsibilities?: string[] | null
          listing_id?: string
          pet_age?: string | null
          pet_breed?: string | null
          pet_breeding_terms?: string | null
          pet_good_with_cats?: string | null
          pet_good_with_dogs?: string | null
          pet_good_with_kids?: string | null
          pet_hypoallergenic?: string | null
          pet_indoor_outdoor?: string | null
          pet_microchipped?: string | null
          pet_name?: string | null
          pet_offered_by?: string | null
          pet_placement_type?: string | null
          pet_records_available?: string | null
          pet_sex?: string | null
          pet_spayed_neutered?: string | null
          pet_special_needs?: string | null
          pet_species?: string | null
          pet_subcategory?: string | null
          pet_vaccinated?: string | null
          postal_code?: string | null
          powersports_engine_cc?: never
          powersports_engine_hours?: never
          powersports_seats?: never
          region?: string
          rv_dry_weight?: never
          rv_length?: never
          rv_make_key?: never
          rv_sleeps?: never
          rv_slide_outs?: never
          service_area?: string | null
          service_availability?: string | null
          service_business_address?: string | null
          service_license_lookup_url?: string | null
          service_license_number?: string | null
          service_offerings?: string[] | null
          service_price_max_cents?: number | null
          service_pricing_type?: string | null
          service_subcategory?: string | null
          state?: string
          updated_at?: string
          vehicle_body_style?: string | null
          vehicle_drivetrain?: string | null
          vehicle_exterior_color?: string | null
          vehicle_fuel_type?: string | null
          vehicle_make?: string | null
          vehicle_mileage?: number | null
          vehicle_model?: string | null
          vehicle_title_status?: string | null
          vehicle_transmission?: string | null
          vehicle_trim?: string | null
          vehicle_year?: number | null
          vin?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "classified_listing_details_listing_id_fkey"
            columns: ["listing_id"]
            isOneToOne: true
            referencedRelation: "active_seller_listings"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "classified_listing_details_listing_id_fkey"
            columns: ["listing_id"]
            isOneToOne: true
            referencedRelation: "asks"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "classified_listing_details_listing_id_fkey"
            columns: ["listing_id"]
            isOneToOne: true
            referencedRelation: "variant_sourcing_offers"
            referencedColumns: ["ask_id"]
          },
        ]
      }
      classified_listing_metrics: {
        Row: {
          created_at: string
          impressions: number
          listing_id: string
          updated_at: string
          views: number
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          impressions?: number
          listing_id: string
          updated_at?: string
          views?: number
        }
        Update: {
          created_at?: string
          impressions?: number
          listing_id?: string
          updated_at?: string
          views?: number
        }
        Relationships: [
          {
            foreignKeyName: "classified_listing_metrics_listing_id_fkey"
            columns: ["listing_id"]
            isOneToOne: true
            referencedRelation: "active_seller_listings"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "classified_listing_metrics_listing_id_fkey"
            columns: ["listing_id"]
            isOneToOne: true
            referencedRelation: "asks"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "classified_listing_metrics_listing_id_fkey"
            columns: ["listing_id"]
            isOneToOne: true
            referencedRelation: "variant_sourcing_offers"
            referencedColumns: ["ask_id"]
          },
        ]
      }
      classified_listing_report_events: {
        Row: {
          action: string
          actor_id: string
          created_at: string
          id: string
          note: string | null
          report_id: string
        }
        ComputedFields: never
        Insert: {
          action: string
          actor_id: string
          created_at?: string
          id?: string
          note?: string | null
          report_id: string
        }
        Update: {
          action?: string
          actor_id?: string
          created_at?: string
          id?: string
          note?: string | null
          report_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "classified_listing_report_events_report_id_fkey"
            columns: ["report_id"]
            isOneToOne: false
            referencedRelation: "classified_listing_reports"
            referencedColumns: ["id"]
          },
        ]
      }
      classified_listing_reports: {
        Row: {
          created_at: string
          details: string | null
          id: string
          listing_id: string
          reason: string
          reporter_id: string
          resolved_at: string | null
          resolved_by: string | null
          status: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          details?: string | null
          id?: string
          listing_id: string
          reason: string
          reporter_id: string
          resolved_at?: string | null
          resolved_by?: string | null
          status?: string
        }
        Update: {
          created_at?: string
          details?: string | null
          id?: string
          listing_id?: string
          reason?: string
          reporter_id?: string
          resolved_at?: string | null
          resolved_by?: string | null
          status?: string
        }
        Relationships: [
          {
            foreignKeyName: "classified_listing_reports_listing_id_fkey"
            columns: ["listing_id"]
            isOneToOne: false
            referencedRelation: "active_seller_listings"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "classified_listing_reports_listing_id_fkey"
            columns: ["listing_id"]
            isOneToOne: false
            referencedRelation: "asks"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "classified_listing_reports_listing_id_fkey"
            columns: ["listing_id"]
            isOneToOne: false
            referencedRelation: "variant_sourcing_offers"
            referencedColumns: ["ask_id"]
          },
        ]
      }
      collections: {
        Row: {
          created_at: string
          description: string | null
          id: string
          name: string
          slug: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          description?: string | null
          id?: string
          name: string
          slug: string
        }
        Update: {
          created_at?: string
          description?: string | null
          id?: string
          name?: string
          slug?: string
        }
        Relationships: []
      }
      contact_messages: {
        Row: {
          created_at: string
          email: string
          id: string
          message: string
          name: string
          subject: string
          submitted_by: string | null
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          email: string
          id?: string
          message: string
          name: string
          subject: string
          submitted_by?: string | null
        }
        Update: {
          created_at?: string
          email?: string
          id?: string
          message?: string
          name?: string
          subject?: string
          submitted_by?: string | null
        }
        Relationships: []
      }
      conversation_messages: {
        Row: {
          attachment_content_type: string | null
          attachment_path: string | null
          attachment_size: number | null
          body: string
          conversation_id: string
          created_at: string
          id: string
          managed_seller_id: string | null
          sender_id: string
          sender_label: string | null
          source_inquiry_id: string | null
        }
        ComputedFields: never
        Insert: {
          attachment_content_type?: string | null
          attachment_path?: string | null
          attachment_size?: number | null
          body: string
          conversation_id: string
          created_at?: string
          id?: string
          managed_seller_id?: string | null
          sender_id: string
          sender_label?: string | null
          source_inquiry_id?: string | null
        }
        Update: {
          attachment_content_type?: string | null
          attachment_path?: string | null
          attachment_size?: number | null
          body?: string
          conversation_id?: string
          created_at?: string
          id?: string
          managed_seller_id?: string | null
          sender_id?: string
          sender_label?: string | null
          source_inquiry_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "conversation_messages_conversation_id_fkey"
            columns: ["conversation_id"]
            isOneToOne: false
            referencedRelation: "conversations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "conversation_messages_managed_seller_id_fkey"
            columns: ["managed_seller_id"]
            isOneToOne: false
            referencedRelation: "managed_import_sellers"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "conversation_messages_source_inquiry_id_fkey"
            columns: ["source_inquiry_id"]
            isOneToOne: true
            referencedRelation: "listing_inquiries"
            referencedColumns: ["id"]
          },
        ]
      }
      conversation_participants: {
        Row: {
          blocked_at: string | null
          conversation_id: string
          created_at: string
          last_read_at: string | null
          role: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          blocked_at?: string | null
          conversation_id: string
          created_at?: string
          last_read_at?: string | null
          role: string
          user_id: string
        }
        Update: {
          blocked_at?: string | null
          conversation_id?: string
          created_at?: string
          last_read_at?: string | null
          role?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "conversation_participants_conversation_id_fkey"
            columns: ["conversation_id"]
            isOneToOne: false
            referencedRelation: "conversations"
            referencedColumns: ["id"]
          },
        ]
      }
      conversation_reports: {
        Row: {
          admin_note: string | null
          assigned_to: string | null
          conversation_id: string
          created_at: string
          id: string
          reason: string
          reporter_id: string
          resolved_at: string | null
          resolved_by: string | null
          status: string
        }
        ComputedFields: never
        Insert: {
          admin_note?: string | null
          assigned_to?: string | null
          conversation_id: string
          created_at?: string
          id?: string
          reason: string
          reporter_id: string
          resolved_at?: string | null
          resolved_by?: string | null
          status?: string
        }
        Update: {
          admin_note?: string | null
          assigned_to?: string | null
          conversation_id?: string
          created_at?: string
          id?: string
          reason?: string
          reporter_id?: string
          resolved_at?: string | null
          resolved_by?: string | null
          status?: string
        }
        Relationships: [
          {
            foreignKeyName: "conversation_reports_conversation_id_fkey"
            columns: ["conversation_id"]
            isOneToOne: false
            referencedRelation: "conversations"
            referencedColumns: ["id"]
          },
        ]
      }
      conversations: {
        Row: {
          buyer_id: string
          closed_at: string | null
          created_at: string
          dealer_context_title: string | null
          dealer_id: string | null
          dealer_inventory_record_id: string | null
          id: string
          last_message_at: string
          listing_id: string | null
          seller_id: string
        }
        ComputedFields: never
        Insert: {
          buyer_id: string
          closed_at?: string | null
          created_at?: string
          dealer_context_title?: string | null
          dealer_id?: string | null
          dealer_inventory_record_id?: string | null
          id?: string
          last_message_at?: string
          listing_id?: string | null
          seller_id: string
        }
        Update: {
          buyer_id?: string
          closed_at?: string | null
          created_at?: string
          dealer_context_title?: string | null
          dealer_id?: string | null
          dealer_inventory_record_id?: string | null
          id?: string
          last_message_at?: string
          listing_id?: string | null
          seller_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "conversations_dealer_id_fkey"
            columns: ["dealer_id"]
            isOneToOne: false
            referencedRelation: "dealer_profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "conversations_dealer_inventory_record_id_fkey"
            columns: ["dealer_inventory_record_id"]
            isOneToOne: false
            referencedRelation: "dealer_inventory_records"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "conversations_listing_id_fkey"
            columns: ["listing_id"]
            isOneToOne: false
            referencedRelation: "active_seller_listings"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "conversations_listing_id_fkey"
            columns: ["listing_id"]
            isOneToOne: false
            referencedRelation: "asks"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "conversations_listing_id_fkey"
            columns: ["listing_id"]
            isOneToOne: false
            referencedRelation: "variant_sourcing_offers"
            referencedColumns: ["ask_id"]
          },
        ]
      }
      dealer_audit_events: {
        Row: {
          action: string
          actor_user_id: string | null
          created_at: string
          dealer_id: string | null
          id: string
          metadata: NonNullable<Json>
          result: string
          target_id: string | null
          target_type: string
        }
        ComputedFields: never
        Insert: {
          action: string
          actor_user_id?: string | null
          created_at?: string
          dealer_id?: string | null
          id?: string
          metadata?: NonNullable<Json>
          result?: string
          target_id?: string | null
          target_type: string
        }
        Update: {
          action?: string
          actor_user_id?: string | null
          created_at?: string
          dealer_id?: string | null
          id?: string
          metadata?: NonNullable<Json>
          result?: string
          target_id?: string | null
          target_type?: string
        }
        Relationships: [
          {
            foreignKeyName: "dealer_audit_events_dealer_id_fkey"
            columns: ["dealer_id"]
            isOneToOne: false
            referencedRelation: "dealer_profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      dealer_feed_publications: {
        Row: {
          address_line1: string | null
          authorization_reference: string
          authorized_at: string
          authorized_by: string
          city: string
          dealer_id: string | null
          display_name: string
          enabled: boolean
          inbox_enabled: boolean
          phone: string | null
          postal_code: string | null
          revoked_at: string | null
          slug: string
          source_id: string
          state: string
          website: string
        }
        ComputedFields: never
        Insert: {
          address_line1?: string | null
          authorization_reference: string
          authorized_at?: string
          authorized_by: string
          city: string
          dealer_id?: string | null
          display_name: string
          enabled?: boolean
          inbox_enabled?: boolean
          phone?: string | null
          postal_code?: string | null
          revoked_at?: string | null
          slug: string
          source_id: string
          state: string
          website: string
        }
        Update: {
          address_line1?: string | null
          authorization_reference?: string
          authorized_at?: string
          authorized_by?: string
          city?: string
          dealer_id?: string | null
          display_name?: string
          enabled?: boolean
          inbox_enabled?: boolean
          phone?: string | null
          postal_code?: string | null
          revoked_at?: string | null
          slug?: string
          source_id?: string
          state?: string
          website?: string
        }
        Relationships: [
          {
            foreignKeyName: "dealer_feed_publications_dealer_id_fkey"
            columns: ["dealer_id"]
            isOneToOne: false
            referencedRelation: "dealer_profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "dealer_feed_publications_source_id_fkey"
            columns: ["source_id"]
            isOneToOne: true
            referencedRelation: "dealer_inventory_sources"
            referencedColumns: ["id"]
          },
        ]
      }
      dealer_inquiries: {
        Row: {
          abuse_key: string
          attribution: NonNullable<Json>
          created_at: string
          dealership_name: string
          email: string
          fingerprint: string
          id: string
          inventory_count: string
          name: string
          notes: string
          notification_attempts: number
          notification_next_at: string
          notification_sent_at: string | null
          notification_status: string
          notification_token: string | null
          phone: string
          provider: string
          request_key: string
          status: string
          website: string
        }
        ComputedFields: never
        Insert: {
          abuse_key: string
          attribution?: NonNullable<Json>
          created_at?: string
          dealership_name: string
          email: string
          fingerprint: string
          id?: string
          inventory_count?: string
          name: string
          notes?: string
          notification_attempts?: number
          notification_next_at?: string
          notification_sent_at?: string | null
          notification_status?: string
          notification_token?: string | null
          phone?: string
          provider?: string
          request_key: string
          status?: string
          website: string
        }
        Update: {
          abuse_key?: string
          attribution?: NonNullable<Json>
          created_at?: string
          dealership_name?: string
          email?: string
          fingerprint?: string
          id?: string
          inventory_count?: string
          name?: string
          notes?: string
          notification_attempts?: number
          notification_next_at?: string
          notification_sent_at?: string | null
          notification_status?: string
          notification_token?: string | null
          phone?: string
          provider?: string
          request_key?: string
          status?: string
          website?: string
        }
        Relationships: []
      }
      dealer_inventory_controls: {
        Row: {
          dealer_id: string
          reason: string | null
          record_id: string | null
          updated_at: string
          updated_by: string | null
          vehicle_key: string
          visibility: string
        }
        ComputedFields: never
        Insert: {
          dealer_id: string
          reason?: string | null
          record_id?: string | null
          updated_at?: string
          updated_by?: string | null
          vehicle_key: string
          visibility?: string
        }
        Update: {
          dealer_id?: string
          reason?: string | null
          record_id?: string | null
          updated_at?: string
          updated_by?: string | null
          vehicle_key?: string
          visibility?: string
        }
        Relationships: [
          {
            foreignKeyName: "dealer_inventory_controls_dealer_id_fkey"
            columns: ["dealer_id"]
            isOneToOne: false
            referencedRelation: "dealer_profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "dealer_inventory_controls_record_id_fkey"
            columns: ["record_id"]
            isOneToOne: false
            referencedRelation: "dealer_inventory_records"
            referencedColumns: ["id"]
          },
        ]
      }
      dealer_inventory_listing_links: {
        Row: {
          created_at: string
          id: string
          link_type: string
          listing_id: string
          record_id: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          link_type?: string
          listing_id: string
          record_id: string
          updated_at?: string
        }
        Update: {
          created_at?: string
          id?: string
          link_type?: string
          listing_id?: string
          record_id?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "dealer_inventory_listing_links_listing_id_fkey"
            columns: ["listing_id"]
            isOneToOne: false
            referencedRelation: "active_seller_listings"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "dealer_inventory_listing_links_listing_id_fkey"
            columns: ["listing_id"]
            isOneToOne: false
            referencedRelation: "asks"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "dealer_inventory_listing_links_listing_id_fkey"
            columns: ["listing_id"]
            isOneToOne: false
            referencedRelation: "variant_sourcing_offers"
            referencedColumns: ["ask_id"]
          },
          {
            foreignKeyName: "dealer_inventory_listing_links_record_id_fkey"
            columns: ["record_id"]
            isOneToOne: true
            referencedRelation: "dealer_inventory_records"
            referencedColumns: ["id"]
          },
        ]
      }
      dealer_inventory_media: {
        Row: {
          active: boolean
          alt_text: string | null
          content_hash: string
          created_at: string
          id: string
          last_seen_at: string
          media_url: string
          position: number
          record_id: string
        }
        ComputedFields: never
        Insert: {
          active?: boolean
          alt_text?: string | null
          content_hash: string
          created_at?: string
          id?: string
          last_seen_at?: string
          media_url: string
          position?: number
          record_id: string
        }
        Update: {
          active?: boolean
          alt_text?: string | null
          content_hash?: string
          created_at?: string
          id?: string
          last_seen_at?: string
          media_url?: string
          position?: number
          record_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "dealer_inventory_media_record_id_fkey"
            columns: ["record_id"]
            isOneToOne: false
            referencedRelation: "dealer_inventory_records"
            referencedColumns: ["id"]
          },
        ]
      }
      dealer_inventory_records: {
        Row: {
          city: string
          content_hash: string
          created_at: string
          description: string | null
          first_seen_at: string
          id: string
          inventory_status: string
          last_seen_at: string
          last_seen_run_id: string | null
          missed_run_count: number
          postal_code: string | null
          price_cents: number | null
          raw_record: NonNullable<Json>
          source_id: string
          source_record_key: string
          source_updated_at: string | null
          state: string
          stock_number: string | null
          title: string
          updated_at: string
          vehicle_body_style: string | null
          vehicle_drivetrain: string | null
          vehicle_exterior_color: string | null
          vehicle_fuel_type: string | null
          vehicle_make: string | null
          vehicle_mileage: number | null
          vehicle_model: string | null
          vehicle_title_status: string | null
          vehicle_transmission: string | null
          vehicle_trim: string | null
          vehicle_year: number | null
          vin: string | null
        }
        ComputedFields: never
        Insert: {
          city: string
          content_hash: string
          created_at?: string
          description?: string | null
          first_seen_at?: string
          id?: string
          inventory_status?: string
          last_seen_at?: string
          last_seen_run_id?: string | null
          missed_run_count?: number
          postal_code?: string | null
          price_cents?: number | null
          raw_record?: NonNullable<Json>
          source_id: string
          source_record_key: string
          source_updated_at?: string | null
          state: string
          stock_number?: string | null
          title: string
          updated_at?: string
          vehicle_body_style?: string | null
          vehicle_drivetrain?: string | null
          vehicle_exterior_color?: string | null
          vehicle_fuel_type?: string | null
          vehicle_make?: string | null
          vehicle_mileage?: number | null
          vehicle_model?: string | null
          vehicle_title_status?: string | null
          vehicle_transmission?: string | null
          vehicle_trim?: string | null
          vehicle_year?: number | null
          vin?: string | null
        }
        Update: {
          city?: string
          content_hash?: string
          created_at?: string
          description?: string | null
          first_seen_at?: string
          id?: string
          inventory_status?: string
          last_seen_at?: string
          last_seen_run_id?: string | null
          missed_run_count?: number
          postal_code?: string | null
          price_cents?: number | null
          raw_record?: NonNullable<Json>
          source_id?: string
          source_record_key?: string
          source_updated_at?: string | null
          state?: string
          stock_number?: string | null
          title?: string
          updated_at?: string
          vehicle_body_style?: string | null
          vehicle_drivetrain?: string | null
          vehicle_exterior_color?: string | null
          vehicle_fuel_type?: string | null
          vehicle_make?: string | null
          vehicle_mileage?: number | null
          vehicle_model?: string | null
          vehicle_title_status?: string | null
          vehicle_transmission?: string | null
          vehicle_trim?: string | null
          vehicle_year?: number | null
          vin?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "dealer_inventory_records_last_seen_run_id_fkey"
            columns: ["last_seen_run_id"]
            isOneToOne: false
            referencedRelation: "dealer_inventory_sync_runs"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "dealer_inventory_records_source_id_fkey"
            columns: ["source_id"]
            isOneToOne: false
            referencedRelation: "dealer_inventory_sources"
            referencedColumns: ["id"]
          },
        ]
      }
      dealer_inventory_sources: {
        Row: {
          created_at: string
          deactivation_grace_runs: number
          dealer_id: string | null
          feed_url: string | null
          file_format: string
          id: string
          last_error: string | null
          last_error_at: string | null
          last_success_at: string | null
          mapping_profile: NonNullable<Json>
          minimum_row_count: number
          name: string
          owner_user_id: string
          provider_name: string | null
          schedule: string | null
          source_type: string
          status: string
          sync_lease_token: string | null
          sync_lease_until: string | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          deactivation_grace_runs?: number
          dealer_id?: string | null
          feed_url?: string | null
          file_format?: string
          id?: string
          last_error?: string | null
          last_error_at?: string | null
          last_success_at?: string | null
          mapping_profile?: NonNullable<Json>
          minimum_row_count?: number
          name: string
          owner_user_id: string
          provider_name?: string | null
          schedule?: string | null
          source_type?: string
          status?: string
          sync_lease_token?: string | null
          sync_lease_until?: string | null
          updated_at?: string
        }
        Update: {
          created_at?: string
          deactivation_grace_runs?: number
          dealer_id?: string | null
          feed_url?: string | null
          file_format?: string
          id?: string
          last_error?: string | null
          last_error_at?: string | null
          last_success_at?: string | null
          mapping_profile?: NonNullable<Json>
          minimum_row_count?: number
          name?: string
          owner_user_id?: string
          provider_name?: string | null
          schedule?: string | null
          source_type?: string
          status?: string
          sync_lease_token?: string | null
          sync_lease_until?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "dealer_inventory_sources_dealer_id_fkey"
            columns: ["dealer_id"]
            isOneToOne: false
            referencedRelation: "dealer_profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      dealer_inventory_sync_runs: {
        Row: {
          actor_user_id: string | null
          created_count: number
          error_summary: NonNullable<Json>
          finished_at: string | null
          id: string
          invalid_row_count: number
          mode: string
          raw_payload: string | null
          received_row_count: number
          source_checksum: string | null
          source_filename: string | null
          source_id: string
          stale_count: number
          started_at: string
          status: string
          unchanged_count: number
          updated_count: number
          valid_row_count: number
        }
        ComputedFields: never
        Insert: {
          actor_user_id?: string | null
          created_count?: number
          error_summary?: NonNullable<Json>
          finished_at?: string | null
          id?: string
          invalid_row_count?: number
          mode: string
          raw_payload?: string | null
          received_row_count?: number
          source_checksum?: string | null
          source_filename?: string | null
          source_id: string
          stale_count?: number
          started_at?: string
          status?: string
          unchanged_count?: number
          updated_count?: number
          valid_row_count?: number
        }
        Update: {
          actor_user_id?: string | null
          created_count?: number
          error_summary?: NonNullable<Json>
          finished_at?: string | null
          id?: string
          invalid_row_count?: number
          mode?: string
          raw_payload?: string | null
          received_row_count?: number
          source_checksum?: string | null
          source_filename?: string | null
          source_id?: string
          stale_count?: number
          started_at?: string
          status?: string
          unchanged_count?: number
          updated_count?: number
          valid_row_count?: number
        }
        Relationships: [
          {
            foreignKeyName: "dealer_inventory_sync_runs_source_id_fkey"
            columns: ["source_id"]
            isOneToOne: false
            referencedRelation: "dealer_inventory_sources"
            referencedColumns: ["id"]
          },
        ]
      }
      dealer_members: {
        Row: {
          created_at: string
          dealer_id: string
          role: string
          status: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          dealer_id: string
          role?: string
          status?: string
          user_id: string
        }
        Update: {
          created_at?: string
          dealer_id?: string
          role?: string
          status?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "dealer_members_dealer_id_fkey"
            columns: ["dealer_id"]
            isOneToOne: false
            referencedRelation: "dealer_profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      dealer_profiles: {
        Row: {
          address_line1: string | null
          address_line2: string | null
          agreements_accepted_at: string | null
          agreements_version: string | null
          city: string | null
          created_at: string
          description: string | null
          display_name: string
          email: string | null
          id: string
          legal_name: string
          logo_url: string | null
          owner_user_id: string
          phone: string | null
          postal_code: string | null
          price_insights_enabled: boolean
          slug: string
          state: string | null
          status: string
          updated_at: string
          valuation_dealer_type: string | null
          website: string | null
        }
        ComputedFields: never
        Insert: {
          address_line1?: string | null
          address_line2?: string | null
          agreements_accepted_at?: string | null
          agreements_version?: string | null
          city?: string | null
          created_at?: string
          description?: string | null
          display_name: string
          email?: string | null
          id?: string
          legal_name: string
          logo_url?: string | null
          owner_user_id: string
          phone?: string | null
          postal_code?: string | null
          price_insights_enabled?: boolean
          slug: string
          state?: string | null
          status?: string
          updated_at?: string
          valuation_dealer_type?: string | null
          website?: string | null
        }
        Update: {
          address_line1?: string | null
          address_line2?: string | null
          agreements_accepted_at?: string | null
          agreements_version?: string | null
          city?: string | null
          created_at?: string
          description?: string | null
          display_name?: string
          email?: string | null
          id?: string
          legal_name?: string
          logo_url?: string | null
          owner_user_id?: string
          phone?: string | null
          postal_code?: string | null
          price_insights_enabled?: boolean
          slug?: string
          state?: string | null
          status?: string
          updated_at?: string
          valuation_dealer_type?: string | null
          website?: string | null
        }
        Relationships: []
      }
      editorial_articles: {
        Row: {
          author_name: string
          author_url: string | null
          body_html: string
          category_slugs: string[]
          city: string | null
          content_modified_at: string
          created_at: string
          draft_text: string | null
          excerpt: string
          featured: boolean
          guide_path: string | null
          id: string
          image_credit: string | null
          image_rights: string | null
          image_url: string | null
          kind: string
          manual_revision: number
          pending_update: Json | null
          published_at: string
          review_reason: string | null
          slug: string
          source_fingerprint: string | null
          source_hash: string | null
          source_id: string | null
          source_name: string | null
          source_published_at: string | null
          source_url: string | null
          state: string
          status: string
          title: string
          topic: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          author_name?: string
          author_url?: string | null
          body_html?: string
          category_slugs?: string[]
          city?: string | null
          content_modified_at?: string
          created_at?: string
          draft_text?: string | null
          excerpt?: string
          featured?: boolean
          guide_path?: string | null
          id?: string
          image_credit?: string | null
          image_rights?: string | null
          image_url?: string | null
          kind: string
          manual_revision?: number
          pending_update?: Json | null
          published_at?: string
          review_reason?: string | null
          slug: string
          source_fingerprint?: string | null
          source_hash?: string | null
          source_id?: string | null
          source_name?: string | null
          source_published_at?: string | null
          source_url?: string | null
          state?: string
          status?: string
          title: string
          topic?: string
          updated_at?: string
        }
        Update: {
          author_name?: string
          author_url?: string | null
          body_html?: string
          category_slugs?: string[]
          city?: string | null
          content_modified_at?: string
          created_at?: string
          draft_text?: string | null
          excerpt?: string
          featured?: boolean
          guide_path?: string | null
          id?: string
          image_credit?: string | null
          image_rights?: string | null
          image_url?: string | null
          kind?: string
          manual_revision?: number
          pending_update?: Json | null
          published_at?: string
          review_reason?: string | null
          slug?: string
          source_fingerprint?: string | null
          source_hash?: string | null
          source_id?: string | null
          source_name?: string | null
          source_published_at?: string | null
          source_url?: string | null
          state?: string
          status?: string
          title?: string
          topic?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "editorial_articles_source_id_fkey"
            columns: ["source_id"]
            isOneToOne: false
            referencedRelation: "editorial_sources"
            referencedColumns: ["id"]
          },
        ]
      }
      editorial_audit_events: {
        Row: {
          action: string
          actor_user_id: string | null
          article_id: string | null
          created_at: string
          details: NonNullable<Json>
          id: string
          source_id: string | null
        }
        ComputedFields: never
        Insert: {
          action: string
          actor_user_id?: string | null
          article_id?: string | null
          created_at?: string
          details?: NonNullable<Json>
          id?: string
          source_id?: string | null
        }
        Update: {
          action?: string
          actor_user_id?: string | null
          article_id?: string | null
          created_at?: string
          details?: NonNullable<Json>
          id?: string
          source_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "editorial_audit_events_article_id_fkey"
            columns: ["article_id"]
            isOneToOne: false
            referencedRelation: "editorial_articles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "editorial_audit_events_article_id_fkey"
            columns: ["article_id"]
            isOneToOne: false
            referencedRelation: "editorial_public_articles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "editorial_audit_events_source_id_fkey"
            columns: ["source_id"]
            isOneToOne: false
            referencedRelation: "editorial_sources"
            referencedColumns: ["id"]
          },
        ]
      }
      editorial_refresh_runs: {
        Row: {
          created: number
          discovered: number
          error: string | null
          finished_at: string | null
          id: string
          review_count: number
          source_id: string | null
          started_at: string
          status: string
          updated: number
        }
        ComputedFields: never
        Insert: {
          created?: number
          discovered?: number
          error?: string | null
          finished_at?: string | null
          id?: string
          review_count?: number
          source_id?: string | null
          started_at?: string
          status?: string
          updated?: number
        }
        Update: {
          created?: number
          discovered?: number
          error?: string | null
          finished_at?: string | null
          id?: string
          review_count?: number
          source_id?: string | null
          started_at?: string
          status?: string
          updated?: number
        }
        Relationships: [
          {
            foreignKeyName: "editorial_refresh_runs_source_id_fkey"
            columns: ["source_id"]
            isOneToOne: false
            referencedRelation: "editorial_sources"
            referencedColumns: ["id"]
          },
        ]
      }
      editorial_sources: {
        Row: {
          auto_publish: boolean
          enabled: boolean
          etag: string | null
          feed_url: string
          id: string
          images_permitted: boolean
          key: string
          last_attempt_at: string | null
          last_error: string | null
          last_modified: string | null
          last_success_at: string | null
          name: string
          next_refresh_at: string
          permission_note: string
          refresh_lease_until: string | null
          refresh_token: string | null
          state: string
          updated_at: string
          usage: string
          website: string
        }
        ComputedFields: never
        Insert: {
          auto_publish?: boolean
          enabled?: boolean
          etag?: string | null
          feed_url: string
          id?: string
          images_permitted?: boolean
          key: string
          last_attempt_at?: string | null
          last_error?: string | null
          last_modified?: string | null
          last_success_at?: string | null
          name: string
          next_refresh_at?: string
          permission_note?: string
          refresh_lease_until?: string | null
          refresh_token?: string | null
          state: string
          updated_at?: string
          usage?: string
          website: string
        }
        Update: {
          auto_publish?: boolean
          enabled?: boolean
          etag?: string | null
          feed_url?: string
          id?: string
          images_permitted?: boolean
          key?: string
          last_attempt_at?: string | null
          last_error?: string | null
          last_modified?: string | null
          last_success_at?: string | null
          name?: string
          next_refresh_at?: string
          permission_note?: string
          refresh_lease_until?: string | null
          refresh_token?: string | null
          state?: string
          updated_at?: string
          usage?: string
          website?: string
        }
        Relationships: []
      }
      employer_claims: {
        Row: {
          city: string
          contact: string
          created_at: string
          employer_key: string
          employer_name: string
          id: string
          note: string | null
          reviewed_at: string | null
          reviewed_by: string | null
          role: string
          state: string
          status: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          city?: string
          contact: string
          created_at?: string
          employer_key: string
          employer_name: string
          id?: string
          note?: string | null
          reviewed_at?: string | null
          reviewed_by?: string | null
          role: string
          state?: string
          status?: string
          user_id: string
        }
        Update: {
          city?: string
          contact?: string
          created_at?: string
          employer_key?: string
          employer_name?: string
          id?: string
          note?: string | null
          reviewed_at?: string | null
          reviewed_by?: string | null
          role?: string
          state?: string
          status?: string
          user_id?: string
        }
        Relationships: []
      }
      employer_logo_matches: {
        Row: {
          checked_at: string
          domain: string | null
          name_key: string
        }
        ComputedFields: never
        Insert: {
          checked_at?: string
          domain?: string | null
          name_key: string
        }
        Update: {
          checked_at?: string
          domain?: string | null
          name_key?: string
        }
        Relationships: []
      }
      fb_marketplace_import_batches: {
        Row: {
          created_at: string
          id: string
          imported_by: string
          seller_id: string | null
          seller_name: string | null
          source_profile_url: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          imported_by: string
          seller_id?: string | null
          seller_name?: string | null
          source_profile_url: string
        }
        Update: {
          created_at?: string
          id?: string
          imported_by?: string
          seller_id?: string | null
          seller_name?: string | null
          source_profile_url?: string
        }
        Relationships: []
      }
      fb_marketplace_import_items: {
        Row: {
          batch_id: string
          category_slug: string
          city: string
          condition: string | null
          created_at: string
          description: string | null
          evidence_paths: string[]
          fulfillment_mode: string
          id: string
          item_details: NonNullable<Json>
          last_applied_item_details: Json | null
          last_applied_snapshot: Json | null
          listing_id: string | null
          previous_description: string | null
          previous_price_cents: number | null
          price_cents: number
          public_paths: string[]
          region: string
          removed_reason: string | null
          seller_edited: boolean
          seller_id: string | null
          source_profile_url: string
          source_url: string
          state: string
          status: string
          sync_conflict: string | null
          title: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          batch_id: string
          category_slug?: string
          city?: string
          condition?: string | null
          created_at?: string
          description?: string | null
          evidence_paths?: string[]
          fulfillment_mode?: string
          id?: string
          item_details?: NonNullable<Json>
          last_applied_item_details?: Json | null
          last_applied_snapshot?: Json | null
          listing_id?: string | null
          previous_description?: string | null
          previous_price_cents?: number | null
          price_cents: number
          public_paths?: string[]
          region?: string
          removed_reason?: string | null
          seller_edited?: boolean
          seller_id?: string | null
          source_profile_url?: string
          source_url: string
          state?: string
          status?: string
          sync_conflict?: string | null
          title: string
          updated_at?: string
        }
        Update: {
          batch_id?: string
          category_slug?: string
          city?: string
          condition?: string | null
          created_at?: string
          description?: string | null
          evidence_paths?: string[]
          fulfillment_mode?: string
          id?: string
          item_details?: NonNullable<Json>
          last_applied_item_details?: Json | null
          last_applied_snapshot?: Json | null
          listing_id?: string | null
          previous_description?: string | null
          previous_price_cents?: number | null
          price_cents?: number
          public_paths?: string[]
          region?: string
          removed_reason?: string | null
          seller_edited?: boolean
          seller_id?: string | null
          source_profile_url?: string
          source_url?: string
          state?: string
          status?: string
          sync_conflict?: string | null
          title?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "fb_marketplace_import_items_batch_id_fkey"
            columns: ["batch_id"]
            isOneToOne: false
            referencedRelation: "fb_marketplace_import_batches"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "fb_marketplace_import_items_listing_id_fkey"
            columns: ["listing_id"]
            isOneToOne: false
            referencedRelation: "active_seller_listings"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "fb_marketplace_import_items_listing_id_fkey"
            columns: ["listing_id"]
            isOneToOne: false
            referencedRelation: "asks"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "fb_marketplace_import_items_listing_id_fkey"
            columns: ["listing_id"]
            isOneToOne: false
            referencedRelation: "variant_sourcing_offers"
            referencedColumns: ["ask_id"]
          },
        ]
      }
      fee_schedules: {
        Row: {
          active: boolean
          buyer_fee_bps: number
          created_at: string
          created_by: string | null
          currency: string
          effective_end: string | null
          effective_start: string
          id: string
          label: string
          minimum_fee_cents: number
          resort_id: string | null
          seller_fee_bps: number
        }
        ComputedFields: never
        Insert: {
          active?: boolean
          buyer_fee_bps: number
          created_at?: string
          created_by?: string | null
          currency?: string
          effective_end?: string | null
          effective_start?: string
          id?: string
          label: string
          minimum_fee_cents?: number
          resort_id?: string | null
          seller_fee_bps: number
        }
        Update: {
          active?: boolean
          buyer_fee_bps?: number
          created_at?: string
          created_by?: string | null
          currency?: string
          effective_end?: string | null
          effective_start?: string
          id?: string
          label?: string
          minimum_fee_cents?: number
          resort_id?: string | null
          seller_fee_bps?: number
        }
        Relationships: [
          {
            foreignKeyName: "fee_schedules_resort_id_fkey"
            columns: ["resort_id"]
            isOneToOne: false
            referencedRelation: "resorts"
            referencedColumns: ["id"]
          },
        ]
      }
      import_seller_audit: {
        Row: {
          action: string
          actor_id: string
          created_at: string
          details: NonNullable<Json>
          id: string
          managed_seller_id: string
          target_id: string | null
        }
        ComputedFields: never
        Insert: {
          action: string
          actor_id: string
          created_at?: string
          details?: NonNullable<Json>
          id?: string
          managed_seller_id: string
          target_id?: string | null
        }
        Update: {
          action?: string
          actor_id?: string
          created_at?: string
          details?: NonNullable<Json>
          id?: string
          managed_seller_id?: string
          target_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "import_seller_audit_managed_seller_id_fkey"
            columns: ["managed_seller_id"]
            isOneToOne: false
            referencedRelation: "managed_import_sellers"
            referencedColumns: ["id"]
          },
        ]
      }
      import_source_archives: {
        Row: {
          archived_at: string | null
          changed_at: string
          changed_by: string
          source_profile_url: string
        }
        ComputedFields: never
        Insert: {
          archived_at?: string | null
          changed_at?: string
          changed_by: string
          source_profile_url: string
        }
        Update: {
          archived_at?: string | null
          changed_at?: string
          changed_by?: string
          source_profile_url?: string
        }
        Relationships: []
      }
      job_applications: {
        Row: {
          applicant_id: string
          cover_letter: string | null
          created_at: string
          id: string
          listing_id: string
          resume_path: string
          status: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          applicant_id: string
          cover_letter?: string | null
          created_at?: string
          id?: string
          listing_id: string
          resume_path: string
          status?: string
          updated_at?: string
        }
        Update: {
          applicant_id?: string
          cover_letter?: string | null
          created_at?: string
          id?: string
          listing_id?: string
          resume_path?: string
          status?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "job_applications_listing_id_fkey"
            columns: ["listing_id"]
            isOneToOne: false
            referencedRelation: "active_seller_listings"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "job_applications_listing_id_fkey"
            columns: ["listing_id"]
            isOneToOne: false
            referencedRelation: "asks"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "job_applications_listing_id_fkey"
            columns: ["listing_id"]
            isOneToOne: false
            referencedRelation: "variant_sourcing_offers"
            referencedColumns: ["ask_id"]
          },
        ]
      }
      listing_inquiries: {
        Row: {
          buyer_email: string
          buyer_id: string
          buyer_name: string
          created_at: string
          id: string
          listing_id: string
          message: string
          seller_id: string
          status: string
        }
        ComputedFields: never
        Insert: {
          buyer_email: string
          buyer_id: string
          buyer_name: string
          created_at?: string
          id?: string
          listing_id: string
          message: string
          seller_id: string
          status?: string
        }
        Update: {
          buyer_email?: string
          buyer_id?: string
          buyer_name?: string
          created_at?: string
          id?: string
          listing_id?: string
          message?: string
          seller_id?: string
          status?: string
        }
        Relationships: [
          {
            foreignKeyName: "listing_inquiries_listing_id_fkey"
            columns: ["listing_id"]
            isOneToOne: false
            referencedRelation: "active_seller_listings"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "listing_inquiries_listing_id_fkey"
            columns: ["listing_id"]
            isOneToOne: false
            referencedRelation: "asks"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "listing_inquiries_listing_id_fkey"
            columns: ["listing_id"]
            isOneToOne: false
            referencedRelation: "variant_sourcing_offers"
            referencedColumns: ["ask_id"]
          },
        ]
      }
      listing_media: {
        Row: {
          alt_text: string | null
          ask_id: string
          created_at: string
          id: string
          position: number
          rights_attested_at: string
          storage_path: string
        }
        ComputedFields: never
        Insert: {
          alt_text?: string | null
          ask_id: string
          created_at?: string
          id?: string
          position?: number
          rights_attested_at: string
          storage_path: string
        }
        Update: {
          alt_text?: string | null
          ask_id?: string
          created_at?: string
          id?: string
          position?: number
          rights_attested_at?: string
          storage_path?: string
        }
        Relationships: [
          {
            foreignKeyName: "listing_media_ask_id_fkey"
            columns: ["ask_id"]
            isOneToOne: false
            referencedRelation: "active_seller_listings"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "listing_media_ask_id_fkey"
            columns: ["ask_id"]
            isOneToOne: false
            referencedRelation: "asks"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "listing_media_ask_id_fkey"
            columns: ["ask_id"]
            isOneToOne: false
            referencedRelation: "variant_sourcing_offers"
            referencedColumns: ["ask_id"]
          },
        ]
      }
      listing_offers: {
        Row: {
          amount_cents: number
          ask_id: string
          authorization_expires_at: string | null
          buyer_fee_cents: number | null
          buyer_id: string
          buyer_total_cents: number | null
          created_at: string
          currency: string
          expires_at: string
          fee_schedule_id: string | null
          fee_snapshot: Json | null
          id: string
          payment_authorized: boolean
          payment_authorized_at: string | null
          seller_counter_cents: number | null
          seller_fee_cents: number | null
          seller_id: string
          seller_payout_cents: number | null
          shipping_address: Json | null
          shipping_cents: number | null
          shipping_rate_snapshot: Json | null
          status: Database["public"]["Enums"]["listing_offer_status"]
          stripe_charge_id: string | null
          stripe_checkout_attempt: string | null
          stripe_checkout_session_id: string | null
          stripe_payment_intent_id: string | null
          stripe_payment_status: string | null
          tax_cents: number | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          amount_cents: number
          ask_id: string
          authorization_expires_at?: string | null
          buyer_fee_cents?: number | null
          buyer_id: string
          buyer_total_cents?: number | null
          created_at?: string
          currency?: string
          expires_at?: string
          fee_schedule_id?: string | null
          fee_snapshot?: Json | null
          id?: string
          payment_authorized?: boolean
          payment_authorized_at?: string | null
          seller_counter_cents?: number | null
          seller_fee_cents?: number | null
          seller_id: string
          seller_payout_cents?: number | null
          shipping_address?: Json | null
          shipping_cents?: number | null
          shipping_rate_snapshot?: Json | null
          status?: Database["public"]["Enums"]["listing_offer_status"]
          stripe_charge_id?: string | null
          stripe_checkout_attempt?: string | null
          stripe_checkout_session_id?: string | null
          stripe_payment_intent_id?: string | null
          stripe_payment_status?: string | null
          tax_cents?: number | null
          updated_at?: string
        }
        Update: {
          amount_cents?: number
          ask_id?: string
          authorization_expires_at?: string | null
          buyer_fee_cents?: number | null
          buyer_id?: string
          buyer_total_cents?: number | null
          created_at?: string
          currency?: string
          expires_at?: string
          fee_schedule_id?: string | null
          fee_snapshot?: Json | null
          id?: string
          payment_authorized?: boolean
          payment_authorized_at?: string | null
          seller_counter_cents?: number | null
          seller_fee_cents?: number | null
          seller_id?: string
          seller_payout_cents?: number | null
          shipping_address?: Json | null
          shipping_cents?: number | null
          shipping_rate_snapshot?: Json | null
          status?: Database["public"]["Enums"]["listing_offer_status"]
          stripe_charge_id?: string | null
          stripe_checkout_attempt?: string | null
          stripe_checkout_session_id?: string | null
          stripe_payment_intent_id?: string | null
          stripe_payment_status?: string | null
          tax_cents?: number | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "listing_offers_ask_id_fkey"
            columns: ["ask_id"]
            isOneToOne: false
            referencedRelation: "active_seller_listings"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "listing_offers_ask_id_fkey"
            columns: ["ask_id"]
            isOneToOne: false
            referencedRelation: "asks"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "listing_offers_ask_id_fkey"
            columns: ["ask_id"]
            isOneToOne: false
            referencedRelation: "variant_sourcing_offers"
            referencedColumns: ["ask_id"]
          },
          {
            foreignKeyName: "listing_offers_fee_schedule_id_fkey"
            columns: ["fee_schedule_id"]
            isOneToOne: false
            referencedRelation: "fee_schedules"
            referencedColumns: ["id"]
          },
        ]
      }
      listing_thumbnail_links: {
        Row: {
          path: string
          reuse_until: string
          updated_at: string
          url: string
        }
        ComputedFields: never
        Insert: {
          path: string
          reuse_until: string
          updated_at?: string
          url: string
        }
        Update: {
          path?: string
          reuse_until?: string
          updated_at?: string
          url?: string
        }
        Relationships: []
      }
      listing_upgrade_catalog: {
        Row: {
          active: boolean
          amount_cents: number
          code: string
          created_at: string
          description: string
          duration_days: number
          id: string
          name: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          active?: boolean
          amount_cents: number
          code: string
          created_at?: string
          description: string
          duration_days?: number
          id?: string
          name: string
          updated_at?: string
        }
        Update: {
          active?: boolean
          amount_cents?: number
          code?: string
          created_at?: string
          description?: string
          duration_days?: number
          id?: string
          name?: string
          updated_at?: string
        }
        Relationships: []
      }
      listing_upgrade_purchases: {
        Row: {
          amount_cents: number
          created_at: string
          id: string
          listing_id: string
          paid_at: string | null
          receipt_url: string | null
          status: string
          stripe_checkout_session_id: string | null
          stripe_payment_intent_id: string | null
          updated_at: string
          upgrade_id: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          amount_cents: number
          created_at?: string
          id?: string
          listing_id: string
          paid_at?: string | null
          receipt_url?: string | null
          status?: string
          stripe_checkout_session_id?: string | null
          stripe_payment_intent_id?: string | null
          updated_at?: string
          upgrade_id: string
          user_id: string
        }
        Update: {
          amount_cents?: number
          created_at?: string
          id?: string
          listing_id?: string
          paid_at?: string | null
          receipt_url?: string | null
          status?: string
          stripe_checkout_session_id?: string | null
          stripe_payment_intent_id?: string | null
          updated_at?: string
          upgrade_id?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "listing_upgrade_purchases_listing_id_fkey"
            columns: ["listing_id"]
            isOneToOne: false
            referencedRelation: "active_seller_listings"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "listing_upgrade_purchases_listing_id_fkey"
            columns: ["listing_id"]
            isOneToOne: false
            referencedRelation: "asks"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "listing_upgrade_purchases_listing_id_fkey"
            columns: ["listing_id"]
            isOneToOne: false
            referencedRelation: "variant_sourcing_offers"
            referencedColumns: ["ask_id"]
          },
          {
            foreignKeyName: "listing_upgrade_purchases_upgrade_id_fkey"
            columns: ["upgrade_id"]
            isOneToOne: false
            referencedRelation: "listing_upgrade_catalog"
            referencedColumns: ["id"]
          },
        ]
      }
      listing_view_counts: {
        Row: {
          listing_id: string
          updated_at: string
          views: number
        }
        ComputedFields: never
        Insert: {
          listing_id: string
          updated_at?: string
          views?: number
        }
        Update: {
          listing_id?: string
          updated_at?: string
          views?: number
        }
        Relationships: []
      }
      listing_view_visitors: {
        Row: {
          listing_id: string
          seen_on: string
          visitor_hash: string
        }
        ComputedFields: never
        Insert: {
          listing_id: string
          seen_on?: string
          visitor_hash: string
        }
        Update: {
          listing_id?: string
          seen_on?: string
          visitor_hash?: string
        }
        Relationships: []
      }
      locations: {
        Row: {
          active: boolean
          area: string | null
          created_at: string
          granularity: Database["public"]["Enums"]["location_granularity"]
          id: string
          name: string
          park_id: string
          position: number
          slug: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          active?: boolean
          area?: string | null
          created_at?: string
          granularity?: Database["public"]["Enums"]["location_granularity"]
          id?: string
          name: string
          park_id: string
          position?: number
          slug: string
          updated_at?: string
        }
        Update: {
          active?: boolean
          area?: string | null
          created_at?: string
          granularity?: Database["public"]["Enums"]["location_granularity"]
          id?: string
          name?: string
          park_id?: string
          position?: number
          slug?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "locations_park_id_fkey"
            columns: ["park_id"]
            isOneToOne: false
            referencedRelation: "parks"
            referencedColumns: ["id"]
          },
        ]
      }
      managed_import_sellers: {
        Row: {
          authorized_at: string
          claimed_at: string | null
          created_at: string
          dealer_source_id: string | null
          display_name: string
          id: string
          imported_by: string
          original_user_id: string
          owner_user_id: string
          public_username: string
          required_claimant_id: string | null
          source_profile_url: string
          sync_enabled: boolean
        }
        ComputedFields: never
        Insert: {
          authorized_at?: string
          claimed_at?: string | null
          created_at?: string
          dealer_source_id?: string | null
          display_name: string
          id?: string
          imported_by: string
          original_user_id: string
          owner_user_id: string
          public_username?: string
          required_claimant_id?: string | null
          source_profile_url: string
          sync_enabled?: boolean
        }
        Update: {
          authorized_at?: string
          claimed_at?: string | null
          created_at?: string
          dealer_source_id?: string | null
          display_name?: string
          id?: string
          imported_by?: string
          original_user_id?: string
          owner_user_id?: string
          public_username?: string
          required_claimant_id?: string | null
          source_profile_url?: string
          sync_enabled?: boolean
        }
        Relationships: [
          {
            foreignKeyName: "managed_import_sellers_dealer_source_id_fkey"
            columns: ["dealer_source_id"]
            isOneToOne: true
            referencedRelation: "dealer_inventory_sources"
            referencedColumns: ["id"]
          },
        ]
      }
      market_match_events: {
        Row: {
          actor_id: string | null
          created_at: string
          event_type: string
          from_status: Database["public"]["Enums"]["match_status"] | null
          id: string
          match_id: string
          note: string | null
          to_status: Database["public"]["Enums"]["match_status"] | null
        }
        ComputedFields: never
        Insert: {
          actor_id?: string | null
          created_at?: string
          event_type: string
          from_status?: Database["public"]["Enums"]["match_status"] | null
          id?: string
          match_id: string
          note?: string | null
          to_status?: Database["public"]["Enums"]["match_status"] | null
        }
        Update: {
          actor_id?: string | null
          created_at?: string
          event_type?: string
          from_status?: Database["public"]["Enums"]["match_status"] | null
          id?: string
          match_id?: string
          note?: string | null
          to_status?: Database["public"]["Enums"]["match_status"] | null
        }
        Relationships: [
          {
            foreignKeyName: "market_match_events_match_id_fkey"
            columns: ["match_id"]
            isOneToOne: false
            referencedRelation: "market_matches"
            referencedColumns: ["id"]
          },
        ]
      }
      market_matches: {
        Row: {
          ask_id: string | null
          bid_id: string | null
          currency: string
          id: string
          matched_at: string
          order_id: string
          price_cents: number
          release_reason: string | null
          released_at: string | null
          status: Database["public"]["Enums"]["match_status"]
          updated_at: string
          variant_id: string
        }
        ComputedFields: never
        Insert: {
          ask_id?: string | null
          bid_id?: string | null
          currency: string
          id?: string
          matched_at?: string
          order_id: string
          price_cents: number
          release_reason?: string | null
          released_at?: string | null
          status?: Database["public"]["Enums"]["match_status"]
          updated_at?: string
          variant_id: string
        }
        Update: {
          ask_id?: string | null
          bid_id?: string | null
          currency?: string
          id?: string
          matched_at?: string
          order_id?: string
          price_cents?: number
          release_reason?: string | null
          released_at?: string | null
          status?: Database["public"]["Enums"]["match_status"]
          updated_at?: string
          variant_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "market_matches_ask_id_fkey"
            columns: ["ask_id"]
            isOneToOne: false
            referencedRelation: "active_seller_listings"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "market_matches_ask_id_fkey"
            columns: ["ask_id"]
            isOneToOne: false
            referencedRelation: "asks"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "market_matches_ask_id_fkey"
            columns: ["ask_id"]
            isOneToOne: false
            referencedRelation: "variant_sourcing_offers"
            referencedColumns: ["ask_id"]
          },
          {
            foreignKeyName: "market_matches_bid_id_fkey"
            columns: ["bid_id"]
            isOneToOne: false
            referencedRelation: "bids"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "market_matches_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: false
            referencedRelation: "orders"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "market_matches_variant_id_fkey"
            columns: ["variant_id"]
            isOneToOne: false
            referencedRelation: "product_variants"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "market_matches_variant_id_fkey"
            columns: ["variant_id"]
            isOneToOne: false
            referencedRelation: "variant_market_summary"
            referencedColumns: ["variant_id"]
          },
          {
            foreignKeyName: "market_matches_variant_id_fkey"
            columns: ["variant_id"]
            isOneToOne: false
            referencedRelation: "variant_watch_counts"
            referencedColumns: ["variant_id"]
          },
        ]
      }
      market_report_snapshots: {
        Row: {
          month: string
          report: NonNullable<Json>
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          month: string
          report: NonNullable<Json>
          updated_at?: string
        }
        Update: {
          month?: string
          report?: NonNullable<Json>
          updated_at?: string
        }
        Relationships: []
      }
      market_settings: {
        Row: {
          checkout_reservation_minutes: number
          completion_inspection_hours: number
          created_at: string
          custom_sourcing_requests_enabled: boolean
          id: boolean
          live_checkout_enabled: boolean
          pilot_reservation_minutes: number
          shopper_quotes_enabled: boolean
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          checkout_reservation_minutes?: number
          completion_inspection_hours?: number
          created_at?: string
          custom_sourcing_requests_enabled?: boolean
          id?: boolean
          live_checkout_enabled?: boolean
          pilot_reservation_minutes?: number
          shopper_quotes_enabled?: boolean
          updated_at?: string
        }
        Update: {
          checkout_reservation_minutes?: number
          completion_inspection_hours?: number
          created_at?: string
          custom_sourcing_requests_enabled?: boolean
          id?: boolean
          live_checkout_enabled?: boolean
          pilot_reservation_minutes?: number
          shopper_quotes_enabled?: boolean
          updated_at?: string
        }
        Relationships: []
      }
      marketcheck_api_requests: {
        Row: {
          cache_key: string
          created_at: string
          id: number
        }
        ComputedFields: never
        Insert: {
          cache_key: string
          created_at?: string
          id?: never
        }
        Update: {
          cache_key?: string
          created_at?: string
          id?: never
        }
        Relationships: []
      }
      marketcheck_cache: {
        Row: {
          cache_key: string
          expires_at: string
          payload: NonNullable<Json>
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          cache_key: string
          expires_at: string
          payload: NonNullable<Json>
          updated_at?: string
        }
        Update: {
          cache_key?: string
          expires_at?: string
          payload?: NonNullable<Json>
          updated_at?: string
        }
        Relationships: []
      }
      marketplace_message_email_outbox: {
        Row: {
          attempts: number
          created_at: string
          lease_token: string | null
          message_id: string
          next_attempt_at: string
          status: string
        }
        ComputedFields: never
        Insert: {
          attempts?: number
          created_at?: string
          lease_token?: string | null
          message_id: string
          next_attempt_at?: string
          status?: string
        }
        Update: {
          attempts?: number
          created_at?: string
          lease_token?: string | null
          message_id?: string
          next_attempt_at?: string
          status?: string
        }
        Relationships: [
          {
            foreignKeyName: "marketplace_message_email_outbox_message_id_fkey"
            columns: ["message_id"]
            isOneToOne: true
            referencedRelation: "conversation_messages"
            referencedColumns: ["id"]
          },
        ]
      }
      mashvisor_api_requests: {
        Row: {
          created_at: string
          id: number
          query_key: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: never
          query_key: string
        }
        Update: {
          created_at?: string
          id?: never
          query_key?: string
        }
        Relationships: []
      }
      mashvisor_search_cache: {
        Row: {
          expires_at: string
          payload: NonNullable<Json>
          query_key: string
        }
        ComputedFields: never
        Insert: {
          expires_at: string
          payload: NonNullable<Json>
          query_key: string
        }
        Update: {
          expires_at?: string
          payload?: NonNullable<Json>
          query_key?: string
        }
        Relationships: []
      }
      mobile_account_deletions: {
        Row: {
          completed_at: string | null
          error_code: string | null
          requested_at: string
          status: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          completed_at?: string | null
          error_code?: string | null
          requested_at?: string
          status?: string
          user_id: string
        }
        Update: {
          completed_at?: string | null
          error_code?: string | null
          requested_at?: string
          status?: string
          user_id?: string
        }
        Relationships: []
      }
      mobile_ad_consents: {
        Row: {
          advertising: boolean
          att: string
          platform: string
          policy_version: string
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          advertising?: boolean
          att?: string
          platform: string
          policy_version?: string
          updated_at?: string
          user_id: string
        }
        Update: {
          advertising?: boolean
          att?: string
          platform?: string
          policy_version?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      mobile_controls: {
        Row: {
          advertising_enabled: boolean
          id: boolean
          push_enabled: boolean
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          advertising_enabled?: boolean
          id?: boolean
          push_enabled?: boolean
          updated_at?: string
        }
        Update: {
          advertising_enabled?: boolean
          id?: boolean
          push_enabled?: boolean
          updated_at?: string
        }
        Relationships: []
      }
      mobile_dealer_conversations: {
        Row: {
          buyer_id: string
          conversation_id: string
          created_at: string
          dealer_id: string
          seller_id: string
        }
        ComputedFields: never
        Insert: {
          buyer_id: string
          conversation_id: string
          created_at?: string
          dealer_id: string
          seller_id: string
        }
        Update: {
          buyer_id?: string
          conversation_id?: string
          created_at?: string
          dealer_id?: string
          seller_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "mobile_dealer_conversations_conversation_id_fkey"
            columns: ["conversation_id"]
            isOneToOne: true
            referencedRelation: "conversations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "mobile_dealer_conversations_dealer_id_fkey"
            columns: ["dealer_id"]
            isOneToOne: false
            referencedRelation: "dealer_profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      mobile_message_receipts: {
        Row: {
          created_at: string
          input_hash: string
          request_id: string
          result: Json | null
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          input_hash: string
          request_id: string
          result?: Json | null
          user_id: string
        }
        Update: {
          created_at?: string
          input_hash?: string
          request_id?: string
          result?: Json | null
          user_id?: string
        }
        Relationships: []
      }
      mobile_push_devices: {
        Row: {
          id: string
          platform: string
          token: string
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          id?: string
          platform: string
          token: string
          updated_at?: string
          user_id: string
        }
        Update: {
          id?: string
          platform?: string
          token?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      mobile_push_outbox: {
        Row: {
          attempts: number
          available_at: string
          created_at: string
          device_id: string
          id: string
          lease_id: string | null
          lease_until: string | null
          notification_id: string
          sent_at: string | null
          status: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          attempts?: number
          available_at?: string
          created_at?: string
          device_id: string
          id?: string
          lease_id?: string | null
          lease_until?: string | null
          notification_id: string
          sent_at?: string | null
          status?: string
          user_id: string
        }
        Update: {
          attempts?: number
          available_at?: string
          created_at?: string
          device_id?: string
          id?: string
          lease_id?: string | null
          lease_until?: string | null
          notification_id?: string
          sent_at?: string | null
          status?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "mobile_push_outbox_device_id_fkey"
            columns: ["device_id"]
            isOneToOne: false
            referencedRelation: "mobile_push_devices"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "mobile_push_outbox_notification_id_fkey"
            columns: ["notification_id"]
            isOneToOne: false
            referencedRelation: "notifications"
            referencedColumns: ["id"]
          },
        ]
      }
      notifications: {
        Row: {
          body: string
          created_at: string
          destination_url: string | null
          entity_id: string | null
          entity_type: string | null
          id: string
          kind: string
          order_id: string | null
          read_at: string | null
          title: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          body: string
          created_at?: string
          destination_url?: string | null
          entity_id?: string | null
          entity_type?: string | null
          id?: string
          kind: string
          order_id?: string | null
          read_at?: string | null
          title: string
          user_id: string
        }
        Update: {
          body?: string
          created_at?: string
          destination_url?: string | null
          entity_id?: string | null
          entity_type?: string | null
          id?: string
          kind?: string
          order_id?: string | null
          read_at?: string | null
          title?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "notifications_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: false
            referencedRelation: "orders"
            referencedColumns: ["id"]
          },
        ]
      }
      openwebninja_api_requests: {
        Row: {
          account: string
          cache_key: string
          created_at: string
          id: number
          provider: string
        }
        ComputedFields: never
        Insert: {
          account?: string
          cache_key: string
          created_at?: string
          id?: never
          provider?: string
        }
        Update: {
          account?: string
          cache_key?: string
          created_at?: string
          id?: never
          provider?: string
        }
        Relationships: []
      }
      openwebninja_cache: {
        Row: {
          cache_key: string
          expires_at: string
          payload: NonNullable<Json>
        }
        ComputedFields: never
        Insert: {
          cache_key: string
          expires_at: string
          payload: NonNullable<Json>
        }
        Update: {
          cache_key?: string
          expires_at?: string
          payload?: NonNullable<Json>
        }
        Relationships: []
      }
      order_addresses: {
        Row: {
          city: string
          country: string
          created_at: string
          line1: string
          line2: string | null
          order_id: string
          postal_code: string
          recipient_name: string
          region: string
        }
        ComputedFields: never
        Insert: {
          city: string
          country?: string
          created_at?: string
          line1: string
          line2?: string | null
          order_id: string
          postal_code: string
          recipient_name: string
          region: string
        }
        Update: {
          city?: string
          country?: string
          created_at?: string
          line1?: string
          line2?: string | null
          order_id?: string
          postal_code?: string
          recipient_name?: string
          region?: string
        }
        Relationships: [
          {
            foreignKeyName: "order_addresses_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: true
            referencedRelation: "orders"
            referencedColumns: ["id"]
          },
        ]
      }
      order_disputes: {
        Row: {
          created_at: string
          id: string
          opened_by: string
          order_id: string
          reason: string
          resolution_note: string | null
          resolved_at: string | null
          resolved_by: string | null
          status: Database["public"]["Enums"]["dispute_status"]
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          opened_by: string
          order_id: string
          reason: string
          resolution_note?: string | null
          resolved_at?: string | null
          resolved_by?: string | null
          status?: Database["public"]["Enums"]["dispute_status"]
          updated_at?: string
        }
        Update: {
          created_at?: string
          id?: string
          opened_by?: string
          order_id?: string
          reason?: string
          resolution_note?: string | null
          resolved_at?: string | null
          resolved_by?: string | null
          status?: Database["public"]["Enums"]["dispute_status"]
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "order_disputes_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: false
            referencedRelation: "orders"
            referencedColumns: ["id"]
          },
        ]
      }
      order_events: {
        Row: {
          actor_id: string | null
          created_at: string
          from_status: Database["public"]["Enums"]["order_status"] | null
          id: string
          note: string | null
          order_id: string
          to_status: Database["public"]["Enums"]["order_status"]
        }
        ComputedFields: never
        Insert: {
          actor_id?: string | null
          created_at?: string
          from_status?: Database["public"]["Enums"]["order_status"] | null
          id?: string
          note?: string | null
          order_id: string
          to_status: Database["public"]["Enums"]["order_status"]
        }
        Update: {
          actor_id?: string | null
          created_at?: string
          from_status?: Database["public"]["Enums"]["order_status"] | null
          id?: string
          note?: string | null
          order_id?: string
          to_status?: Database["public"]["Enums"]["order_status"]
        }
        Relationships: [
          {
            foreignKeyName: "order_events_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: false
            referencedRelation: "orders"
            referencedColumns: ["id"]
          },
        ]
      }
      order_evidence: {
        Row: {
          confirmed_at: string | null
          confirmed_by: string | null
          created_at: string
          currency: string | null
          id: string
          kind: Database["public"]["Enums"]["order_evidence_kind"]
          order_id: string
          receipt_amount_cents: number | null
          storage_path: string
          uploaded_by: string
        }
        ComputedFields: never
        Insert: {
          confirmed_at?: string | null
          confirmed_by?: string | null
          created_at?: string
          currency?: string | null
          id?: string
          kind: Database["public"]["Enums"]["order_evidence_kind"]
          order_id: string
          receipt_amount_cents?: number | null
          storage_path: string
          uploaded_by: string
        }
        Update: {
          confirmed_at?: string | null
          confirmed_by?: string | null
          created_at?: string
          currency?: string | null
          id?: string
          kind?: Database["public"]["Enums"]["order_evidence_kind"]
          order_id?: string
          receipt_amount_cents?: number | null
          storage_path?: string
          uploaded_by?: string
        }
        Relationships: [
          {
            foreignKeyName: "order_evidence_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: false
            referencedRelation: "orders"
            referencedColumns: ["id"]
          },
        ]
      }
      order_evidence_access_log: {
        Row: {
          actor_id: string
          actor_role: string
          created_at: string
          evidence_id: string
          id: string
          order_id: string
        }
        ComputedFields: never
        Insert: {
          actor_id: string
          actor_role: string
          created_at?: string
          evidence_id: string
          id?: string
          order_id: string
        }
        Update: {
          actor_id?: string
          actor_role?: string
          created_at?: string
          evidence_id?: string
          id?: string
          order_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "order_evidence_access_log_evidence_id_fkey"
            columns: ["evidence_id"]
            isOneToOne: false
            referencedRelation: "order_evidence"
            referencedColumns: ["id"]
          },
        ]
      }
      order_payments: {
        Row: {
          amount_cents: number
          created_at: string
          currency: string
          external_reference: string
          id: string
          kind: Database["public"]["Enums"]["payment_record_kind"]
          note: string | null
          occurred_at: string
          order_id: string
          provider: string
          provider_status: Database["public"]["Enums"]["payment_record_status"]
          recorded_by: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          amount_cents: number
          created_at?: string
          currency?: string
          external_reference: string
          id?: string
          kind: Database["public"]["Enums"]["payment_record_kind"]
          note?: string | null
          occurred_at?: string
          order_id: string
          provider: string
          provider_status: Database["public"]["Enums"]["payment_record_status"]
          recorded_by: string
          updated_at?: string
        }
        Update: {
          amount_cents?: number
          created_at?: string
          currency?: string
          external_reference?: string
          id?: string
          kind?: Database["public"]["Enums"]["payment_record_kind"]
          note?: string | null
          occurred_at?: string
          order_id?: string
          provider?: string
          provider_status?: Database["public"]["Enums"]["payment_record_status"]
          recorded_by?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "order_payments_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: false
            referencedRelation: "orders"
            referencedColumns: ["id"]
          },
        ]
      }
      order_payouts: {
        Row: {
          amount_cents: number
          created_at: string
          currency: string
          external_reference: string | null
          id: string
          note: string | null
          occurred_at: string | null
          order_id: string
          payee_id: string
          provider: string
          recorded_by: string
          status: Database["public"]["Enums"]["payout_status"]
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          amount_cents: number
          created_at?: string
          currency?: string
          external_reference?: string | null
          id?: string
          note?: string | null
          occurred_at?: string | null
          order_id: string
          payee_id: string
          provider: string
          recorded_by: string
          status?: Database["public"]["Enums"]["payout_status"]
          updated_at?: string
        }
        Update: {
          amount_cents?: number
          created_at?: string
          currency?: string
          external_reference?: string | null
          id?: string
          note?: string | null
          occurred_at?: string | null
          order_id?: string
          payee_id?: string
          provider?: string
          recorded_by?: string
          status?: Database["public"]["Enums"]["payout_status"]
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "order_payouts_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: true
            referencedRelation: "orders"
            referencedColumns: ["id"]
          },
        ]
      }
      order_reviews: {
        Row: {
          comment: string | null
          created_at: string
          id: string
          order_id: string
          rating: number
          reviewer_id: string
          subject_id: string
        }
        ComputedFields: never
        Insert: {
          comment?: string | null
          created_at?: string
          id?: string
          order_id: string
          rating: number
          reviewer_id: string
          subject_id: string
        }
        Update: {
          comment?: string | null
          created_at?: string
          id?: string
          order_id?: string
          rating?: number
          reviewer_id?: string
          subject_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "order_reviews_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: false
            referencedRelation: "orders"
            referencedColumns: ["id"]
          },
        ]
      }
      order_shipments: {
        Row: {
          carrier: string
          created_at: string
          delivered_at: string | null
          id: string
          label_url: string | null
          order_id: string
          provider: string | null
          provider_reference: string | null
          rate_cents: number | null
          recorded_by: string
          service_level: string | null
          ship_by: string | null
          shipped_at: string | null
          status: Database["public"]["Enums"]["shipment_status"]
          tracking_number: string
          tracking_url: string | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          carrier: string
          created_at?: string
          delivered_at?: string | null
          id?: string
          label_url?: string | null
          order_id: string
          provider?: string | null
          provider_reference?: string | null
          rate_cents?: number | null
          recorded_by: string
          service_level?: string | null
          ship_by?: string | null
          shipped_at?: string | null
          status?: Database["public"]["Enums"]["shipment_status"]
          tracking_number: string
          tracking_url?: string | null
          updated_at?: string
        }
        Update: {
          carrier?: string
          created_at?: string
          delivered_at?: string | null
          id?: string
          label_url?: string | null
          order_id?: string
          provider?: string | null
          provider_reference?: string | null
          rate_cents?: number | null
          recorded_by?: string
          service_level?: string | null
          ship_by?: string | null
          shipped_at?: string | null
          status?: Database["public"]["Enums"]["shipment_status"]
          tracking_number?: string
          tracking_url?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "order_shipments_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: true
            referencedRelation: "orders"
            referencedColumns: ["id"]
          },
        ]
      }
      orders: {
        Row: {
          ask_id: string | null
          bid_id: string | null
          buyer_fee_cents: number
          buyer_id: string
          checkout_expires_at: string | null
          created_at: string
          currency: string
          fee_schedule_id: string
          fee_snapshot: NonNullable<Json>
          id: string
          is_demo: boolean
          merchandise_cents: number
          order_number: string
          origin: Database["public"]["Enums"]["order_origin"]
          payment_authorized: boolean
          payout_cents: number
          platform_fee_cents: number | null
          product_id: string
          reservation_expires_at: string | null
          seller_fee_cents: number
          seller_id: string | null
          shipping_cents: number
          shipping_rate_snapshot: Json | null
          status: Database["public"]["Enums"]["order_status"]
          stripe_captured_at: string | null
          stripe_charge_id: string | null
          stripe_checkout_session_id: string | null
          stripe_payment_intent_id: string | null
          stripe_payment_status: string | null
          tax_cents: number
          total_cents: number
          updated_at: string
          variant_id: string
        }
        ComputedFields: never
        Insert: {
          ask_id?: string | null
          bid_id?: string | null
          buyer_fee_cents: number
          buyer_id: string
          checkout_expires_at?: string | null
          created_at?: string
          currency?: string
          fee_schedule_id: string
          fee_snapshot: NonNullable<Json>
          id?: string
          is_demo?: boolean
          merchandise_cents: number
          order_number?: string
          origin: Database["public"]["Enums"]["order_origin"]
          payment_authorized?: boolean
          payout_cents: number
          platform_fee_cents?: never
          product_id: string
          reservation_expires_at?: string | null
          seller_fee_cents: number
          seller_id?: string | null
          shipping_cents?: number
          shipping_rate_snapshot?: Json | null
          status?: Database["public"]["Enums"]["order_status"]
          stripe_captured_at?: string | null
          stripe_charge_id?: string | null
          stripe_checkout_session_id?: string | null
          stripe_payment_intent_id?: string | null
          stripe_payment_status?: string | null
          tax_cents?: number
          total_cents: number
          updated_at?: string
          variant_id: string
        }
        Update: {
          ask_id?: string | null
          bid_id?: string | null
          buyer_fee_cents?: number
          buyer_id?: string
          checkout_expires_at?: string | null
          created_at?: string
          currency?: string
          fee_schedule_id?: string
          fee_snapshot?: NonNullable<Json>
          id?: string
          is_demo?: boolean
          merchandise_cents?: number
          order_number?: string
          origin?: Database["public"]["Enums"]["order_origin"]
          payment_authorized?: boolean
          payout_cents?: number
          platform_fee_cents?: never
          product_id?: string
          reservation_expires_at?: string | null
          seller_fee_cents?: number
          seller_id?: string | null
          shipping_cents?: number
          shipping_rate_snapshot?: Json | null
          status?: Database["public"]["Enums"]["order_status"]
          stripe_captured_at?: string | null
          stripe_charge_id?: string | null
          stripe_checkout_session_id?: string | null
          stripe_payment_intent_id?: string | null
          stripe_payment_status?: string | null
          tax_cents?: number
          total_cents?: number
          updated_at?: string
          variant_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "orders_ask_id_fkey"
            columns: ["ask_id"]
            isOneToOne: false
            referencedRelation: "active_seller_listings"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "orders_ask_id_fkey"
            columns: ["ask_id"]
            isOneToOne: false
            referencedRelation: "asks"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "orders_ask_id_fkey"
            columns: ["ask_id"]
            isOneToOne: false
            referencedRelation: "variant_sourcing_offers"
            referencedColumns: ["ask_id"]
          },
          {
            foreignKeyName: "orders_bid_id_fkey"
            columns: ["bid_id"]
            isOneToOne: false
            referencedRelation: "bids"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "orders_fee_schedule_id_fkey"
            columns: ["fee_schedule_id"]
            isOneToOne: false
            referencedRelation: "fee_schedules"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "orders_product_id_fkey"
            columns: ["product_id"]
            isOneToOne: false
            referencedRelation: "products"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "orders_variant_id_fkey"
            columns: ["variant_id"]
            isOneToOne: false
            referencedRelation: "product_variants"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "orders_variant_id_fkey"
            columns: ["variant_id"]
            isOneToOne: false
            referencedRelation: "variant_market_summary"
            referencedColumns: ["variant_id"]
          },
          {
            foreignKeyName: "orders_variant_id_fkey"
            columns: ["variant_id"]
            isOneToOne: false
            referencedRelation: "variant_watch_counts"
            referencedColumns: ["variant_id"]
          },
        ]
      }
      parks: {
        Row: {
          active: boolean
          created_at: string
          id: string
          kind: Database["public"]["Enums"]["park_kind"]
          name: string
          position: number
          resort_id: string
          slug: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          active?: boolean
          created_at?: string
          id?: string
          kind?: Database["public"]["Enums"]["park_kind"]
          name: string
          position?: number
          resort_id: string
          slug: string
          updated_at?: string
        }
        Update: {
          active?: boolean
          created_at?: string
          id?: string
          kind?: Database["public"]["Enums"]["park_kind"]
          name?: string
          position?: number
          resort_id?: string
          slug?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "parks_resort_id_fkey"
            columns: ["resort_id"]
            isOneToOne: false
            referencedRelation: "resorts"
            referencedColumns: ["id"]
          },
        ]
      }
      partner_employers: {
        Row: {
          first_seen_at: string
          name_key: string
        }
        ComputedFields: never
        Insert: {
          first_seen_at?: string
          name_key: string
        }
        Update: {
          first_seen_at?: string
          name_key?: string
        }
        Relationships: []
      }
      partner_job_reports: {
        Row: {
          created_at: string
          details: string | null
          id: string
          listing_id: string
          reason: string
          reporter_id: string
          resolved_at: string | null
          resolved_by: string | null
          status: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          details?: string | null
          id?: string
          listing_id: string
          reason: string
          reporter_id: string
          resolved_at?: string | null
          resolved_by?: string | null
          status?: string
        }
        Update: {
          created_at?: string
          details?: string | null
          id?: string
          listing_id?: string
          reason?: string
          reporter_id?: string
          resolved_at?: string | null
          resolved_by?: string | null
          status?: string
        }
        Relationships: []
      }
      partner_vehicle_reports: {
        Row: {
          created_at: string
          details: string | null
          id: string
          listing_id: string
          reason: string
          reporter_id: string
          resolved_at: string | null
          resolved_by: string | null
          status: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          details?: string | null
          id?: string
          listing_id: string
          reason: string
          reporter_id: string
          resolved_at?: string | null
          resolved_by?: string | null
          status?: string
        }
        Update: {
          created_at?: string
          details?: string | null
          id?: string
          listing_id?: string
          reason?: string
          reporter_id?: string
          resolved_at?: string | null
          resolved_by?: string | null
          status?: string
        }
        Relationships: []
      }
      photo_migration_items: {
        Row: {
          attempts: number
          confirmed_download_bytes: number
          entries: NonNullable<Json>
          last_failure: string | null
          lease_source_reserved: boolean
          lease_token: string | null
          lease_until: string | null
          ordinal: number
          preview_reservations: number
          run_id: string
          source_bytes: number
          status: string
        }
        ComputedFields: never
        Insert: {
          attempts?: number
          confirmed_download_bytes?: number
          entries: NonNullable<Json>
          last_failure?: string | null
          lease_source_reserved?: boolean
          lease_token?: string | null
          lease_until?: string | null
          ordinal: number
          preview_reservations?: number
          run_id: string
          source_bytes: number
          status?: string
        }
        Update: {
          attempts?: number
          confirmed_download_bytes?: number
          entries?: NonNullable<Json>
          last_failure?: string | null
          lease_source_reserved?: boolean
          lease_token?: string | null
          lease_until?: string | null
          ordinal?: number
          preview_reservations?: number
          run_id?: string
          source_bytes?: number
          status?: string
        }
        Relationships: [
          {
            foreignKeyName: "photo_migration_items_run_id_fkey"
            columns: ["run_id"]
            isOneToOne: false
            referencedRelation: "photo_migration_runs"
            referencedColumns: ["id"]
          },
        ]
      }
      photo_migration_runs: {
        Row: {
          captured_at: string
          completed_groups: number
          confirmed_download_bytes: number
          created_at: string
          created_by: string
          failed_groups: number
          id: string
          inventory_sha256: string
          last_failure: string | null
          project_ref: string
          running_groups: number
          source_bytes_reserved: number
          total_groups: number
          total_source_bytes: number
        }
        ComputedFields: never
        Insert: {
          captured_at: string
          completed_groups?: number
          confirmed_download_bytes?: number
          created_at?: string
          created_by: string
          failed_groups?: number
          id: string
          inventory_sha256: string
          last_failure?: string | null
          project_ref: string
          running_groups?: number
          source_bytes_reserved?: number
          total_groups: number
          total_source_bytes: number
        }
        Update: {
          captured_at?: string
          completed_groups?: number
          confirmed_download_bytes?: number
          created_at?: string
          created_by?: string
          failed_groups?: number
          id?: string
          inventory_sha256?: string
          last_failure?: string | null
          project_ref?: string
          running_groups?: number
          source_bytes_reserved?: number
          total_groups?: number
          total_source_bytes?: number
        }
        Relationships: []
      }
      photo_object_receipts: {
        Row: {
          bucket: string
          byte_size: number
          content_type: string
          path: string
          r2_key: string
          sha256: string
          source_etag: string | null
          source_updated_at: string | null
          thumbnail_bytes: number | null
          thumbnail_content_type: string | null
          thumbnail_key: string | null
          thumbnail_sha256: string | null
          verified_at: string
        }
        ComputedFields: never
        Insert: {
          bucket: string
          byte_size: number
          content_type: string
          path: string
          r2_key: string
          sha256: string
          source_etag?: string | null
          source_updated_at?: string | null
          thumbnail_bytes?: number | null
          thumbnail_content_type?: string | null
          thumbnail_key?: string | null
          thumbnail_sha256?: string | null
          verified_at?: string
        }
        Update: {
          bucket?: string
          byte_size?: number
          content_type?: string
          path?: string
          r2_key?: string
          sha256?: string
          source_etag?: string | null
          source_updated_at?: string | null
          thumbnail_bytes?: number | null
          thumbnail_content_type?: string | null
          thumbnail_key?: string | null
          thumbnail_sha256?: string | null
          verified_at?: string
        }
        Relationships: []
      }
      photo_storage_reservations: {
        Row: {
          byte_size: number
          created_at: string
          id: string
          user_id: string | null
        }
        ComputedFields: never
        Insert: {
          byte_size: number
          created_at?: string
          id: string
          user_id?: string | null
        }
        Update: {
          byte_size?: number
          created_at?: string
          id?: string
          user_id?: string | null
        }
        Relationships: []
      }
      photo_upload_tickets: {
        Row: {
          created_at: string
          expires_at: string
          id: string
          mode: string
          path: string
          payload: NonNullable<Json>
          user_id: string
          verification_attempts: number
          verification_lease_until: string | null
          verified_at: string | null
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          expires_at?: string
          id: string
          mode: string
          path: string
          payload: NonNullable<Json>
          user_id: string
          verification_attempts?: number
          verification_lease_until?: string | null
          verified_at?: string | null
        }
        Update: {
          created_at?: string
          expires_at?: string
          id?: string
          mode?: string
          path?: string
          payload?: NonNullable<Json>
          user_id?: string
          verification_attempts?: number
          verification_lease_until?: string | null
          verified_at?: string | null
        }
        Relationships: []
      }
      platform_notices: {
        Row: {
          body: string
          created_at: string
          heading: string
          id: string
          position: number
          published: boolean
          slug: string
        }
        ComputedFields: never
        Insert: {
          body: string
          created_at?: string
          heading: string
          id?: string
          position?: number
          published?: boolean
          slug: string
        }
        Update: {
          body?: string
          created_at?: string
          heading?: string
          id?: string
          position?: number
          published?: boolean
          slug?: string
        }
        Relationships: []
      }
      price_snapshots: {
        Row: {
          active_ask_count: number
          active_bid_count: number
          captured_on: string
          created_at: string
          currency: string
          highest_bid_cents: number | null
          id: string
          last_sale_cents: number | null
          last_verified_sale_at: string | null
          last_verified_sale_cents: number | null
          lowest_ask_cents: number | null
          lowest_sourcing_ask_cents: number | null
          variant_id: string
        }
        ComputedFields: never
        Insert: {
          active_ask_count?: number
          active_bid_count?: number
          captured_on?: string
          created_at?: string
          currency?: string
          highest_bid_cents?: number | null
          id?: string
          last_sale_cents?: number | null
          last_verified_sale_at?: string | null
          last_verified_sale_cents?: number | null
          lowest_ask_cents?: number | null
          lowest_sourcing_ask_cents?: number | null
          variant_id: string
        }
        Update: {
          active_ask_count?: number
          active_bid_count?: number
          captured_on?: string
          created_at?: string
          currency?: string
          highest_bid_cents?: number | null
          id?: string
          last_sale_cents?: number | null
          last_verified_sale_at?: string | null
          last_verified_sale_cents?: number | null
          lowest_ask_cents?: number | null
          lowest_sourcing_ask_cents?: number | null
          variant_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "price_snapshots_variant_id_fkey"
            columns: ["variant_id"]
            isOneToOne: false
            referencedRelation: "product_variants"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "price_snapshots_variant_id_fkey"
            columns: ["variant_id"]
            isOneToOne: false
            referencedRelation: "variant_market_summary"
            referencedColumns: ["variant_id"]
          },
          {
            foreignKeyName: "price_snapshots_variant_id_fkey"
            columns: ["variant_id"]
            isOneToOne: false
            referencedRelation: "variant_watch_counts"
            referencedColumns: ["variant_id"]
          },
        ]
      }
      product_facts: {
        Row: {
          created_at: string
          id: string
          label: string
          position: number
          product_id: string
          value: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          label: string
          position?: number
          product_id: string
          value: string
        }
        Update: {
          created_at?: string
          id?: string
          label?: string
          position?: number
          product_id?: string
          value?: string
        }
        Relationships: [
          {
            foreignKeyName: "product_facts_product_id_fkey"
            columns: ["product_id"]
            isOneToOne: false
            referencedRelation: "products"
            referencedColumns: ["id"]
          },
        ]
      }
      product_images: {
        Row: {
          alt: string | null
          angle_degrees: number | null
          approval_source: string | null
          approved_at: string | null
          approved_by: string | null
          created_at: string
          id: string
          kind: Database["public"]["Enums"]["product_image_kind"]
          position: number
          product_id: string
          storage_path: string
          variant_id: string | null
          view_role: string
        }
        ComputedFields: never
        Insert: {
          alt?: string | null
          angle_degrees?: number | null
          approval_source?: string | null
          approved_at?: string | null
          approved_by?: string | null
          created_at?: string
          id?: string
          kind?: Database["public"]["Enums"]["product_image_kind"]
          position?: number
          product_id: string
          storage_path: string
          variant_id?: string | null
          view_role?: string
        }
        Update: {
          alt?: string | null
          angle_degrees?: number | null
          approval_source?: string | null
          approved_at?: string | null
          approved_by?: string | null
          created_at?: string
          id?: string
          kind?: Database["public"]["Enums"]["product_image_kind"]
          position?: number
          product_id?: string
          storage_path?: string
          variant_id?: string | null
          view_role?: string
        }
        Relationships: [
          {
            foreignKeyName: "product_images_product_id_fkey"
            columns: ["product_id"]
            isOneToOne: false
            referencedRelation: "products"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "product_images_variant_id_fkey"
            columns: ["variant_id"]
            isOneToOne: false
            referencedRelation: "product_variants"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "product_images_variant_id_fkey"
            columns: ["variant_id"]
            isOneToOne: false
            referencedRelation: "variant_market_summary"
            referencedColumns: ["variant_id"]
          },
          {
            foreignKeyName: "product_images_variant_id_fkey"
            columns: ["variant_id"]
            isOneToOne: false
            referencedRelation: "variant_watch_counts"
            referencedColumns: ["variant_id"]
          },
        ]
      }
      product_models: {
        Row: {
          approval_source: string | null
          approved_at: string | null
          approved_by: string | null
          created_at: string
          disclosure: string
          generation_method: string
          id: string
          poster_path: string | null
          product_id: string
          source_image_id: string | null
          status: string
          storage_path: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          approval_source?: string | null
          approved_at?: string | null
          approved_by?: string | null
          created_at?: string
          disclosure?: string
          generation_method?: string
          id?: string
          poster_path?: string | null
          product_id: string
          source_image_id?: string | null
          status?: string
          storage_path: string
          updated_at?: string
        }
        Update: {
          approval_source?: string | null
          approved_at?: string | null
          approved_by?: string | null
          created_at?: string
          disclosure?: string
          generation_method?: string
          id?: string
          poster_path?: string | null
          product_id?: string
          source_image_id?: string | null
          status?: string
          storage_path?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "product_models_product_id_fkey"
            columns: ["product_id"]
            isOneToOne: false
            referencedRelation: "products"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "product_models_source_image_id_fkey"
            columns: ["source_image_id"]
            isOneToOne: false
            referencedRelation: "product_images"
            referencedColumns: ["id"]
          },
        ]
      }
      product_resorts: {
        Row: {
          product_id: string
          resort_id: string
        }
        ComputedFields: never
        Insert: {
          product_id: string
          resort_id: string
        }
        Update: {
          product_id?: string
          resort_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "product_resorts_product_id_fkey"
            columns: ["product_id"]
            isOneToOne: false
            referencedRelation: "products"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "product_resorts_resort_id_fkey"
            columns: ["resort_id"]
            isOneToOne: false
            referencedRelation: "resorts"
            referencedColumns: ["id"]
          },
        ]
      }
      product_sources: {
        Row: {
          created_at: string
          id: string
          label: string
          observed_on: string | null
          position: number
          product_id: string
          source_kind: string
          url: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          label: string
          observed_on?: string | null
          position?: number
          product_id: string
          source_kind: string
          url: string
        }
        Update: {
          created_at?: string
          id?: string
          label?: string
          observed_on?: string | null
          position?: number
          product_id?: string
          source_kind?: string
          url?: string
        }
        Relationships: [
          {
            foreignKeyName: "product_sources_product_id_fkey"
            columns: ["product_id"]
            isOneToOne: false
            referencedRelation: "products"
            referencedColumns: ["id"]
          },
        ]
      }
      product_suggestion_media: {
        Row: {
          caption: string | null
          created_at: string
          id: string
          position: number
          storage_path: string
          suggestion_id: string
        }
        ComputedFields: never
        Insert: {
          caption?: string | null
          created_at?: string
          id?: string
          position?: number
          storage_path: string
          suggestion_id: string
        }
        Update: {
          caption?: string | null
          created_at?: string
          id?: string
          position?: number
          storage_path?: string
          suggestion_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "product_suggestion_media_suggestion_id_fkey"
            columns: ["suggestion_id"]
            isOneToOne: false
            referencedRelation: "product_suggestions"
            referencedColumns: ["id"]
          },
        ]
      }
      product_suggestions: {
        Row: {
          brand_text: string | null
          category_id: string | null
          collection_text: string | null
          created_at: string
          created_product_id: string | null
          id: string
          merged_product_id: string | null
          name: string
          proposed_variations: string | null
          release_notes: string | null
          resort_codes: string[]
          reviewed_at: string | null
          reviewer_id: string | null
          reviewer_note: string | null
          status: Database["public"]["Enums"]["suggestion_status"]
          submitted_by: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          brand_text?: string | null
          category_id?: string | null
          collection_text?: string | null
          created_at?: string
          created_product_id?: string | null
          id?: string
          merged_product_id?: string | null
          name: string
          proposed_variations?: string | null
          release_notes?: string | null
          resort_codes?: string[]
          reviewed_at?: string | null
          reviewer_id?: string | null
          reviewer_note?: string | null
          status?: Database["public"]["Enums"]["suggestion_status"]
          submitted_by: string
          updated_at?: string
        }
        Update: {
          brand_text?: string | null
          category_id?: string | null
          collection_text?: string | null
          created_at?: string
          created_product_id?: string | null
          id?: string
          merged_product_id?: string | null
          name?: string
          proposed_variations?: string | null
          release_notes?: string | null
          resort_codes?: string[]
          reviewed_at?: string | null
          reviewer_id?: string | null
          reviewer_note?: string | null
          status?: Database["public"]["Enums"]["suggestion_status"]
          submitted_by?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "product_suggestions_category_id_fkey"
            columns: ["category_id"]
            isOneToOne: false
            referencedRelation: "categories"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "product_suggestions_created_product_id_fkey"
            columns: ["created_product_id"]
            isOneToOne: false
            referencedRelation: "products"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "product_suggestions_merged_product_id_fkey"
            columns: ["merged_product_id"]
            isOneToOne: false
            referencedRelation: "products"
            referencedColumns: ["id"]
          },
        ]
      }
      product_variants: {
        Row: {
          active: boolean
          color: string | null
          created_at: string
          edition: string | null
          id: string
          position: number
          product_id: string
          size: string | null
          sku_label: string | null
          updated_at: string
          variation_key: string | null
          watch_baseline: number
        }
        ComputedFields: never
        Insert: {
          active?: boolean
          color?: string | null
          created_at?: string
          edition?: string | null
          id?: string
          position?: number
          product_id: string
          size?: string | null
          sku_label?: string | null
          updated_at?: string
          variation_key?: never
          watch_baseline?: number
        }
        Update: {
          active?: boolean
          color?: string | null
          created_at?: string
          edition?: string | null
          id?: string
          position?: number
          product_id?: string
          size?: string | null
          sku_label?: string | null
          updated_at?: string
          variation_key?: never
          watch_baseline?: number
        }
        Relationships: [
          {
            foreignKeyName: "product_variants_product_id_fkey"
            columns: ["product_id"]
            isOneToOne: false
            referencedRelation: "products"
            referencedColumns: ["id"]
          },
        ]
      }
      products: {
        Row: {
          brand_id: string | null
          category_id: string | null
          collection_id: string | null
          created_at: string
          created_by: string | null
          description: string | null
          id: string
          is_demo: boolean
          name: string
          release_date: string | null
          release_type: Database["public"]["Enums"]["release_type"]
          retail_price_cents: number | null
          retail_price_currency: string
          retail_price_observed_at: string | null
          retail_price_source: string | null
          slug: string
          status: Database["public"]["Enums"]["product_status"]
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          brand_id?: string | null
          category_id?: string | null
          collection_id?: string | null
          created_at?: string
          created_by?: string | null
          description?: string | null
          id?: string
          is_demo?: boolean
          name: string
          release_date?: string | null
          release_type?: Database["public"]["Enums"]["release_type"]
          retail_price_cents?: number | null
          retail_price_currency?: string
          retail_price_observed_at?: string | null
          retail_price_source?: string | null
          slug: string
          status?: Database["public"]["Enums"]["product_status"]
          updated_at?: string
        }
        Update: {
          brand_id?: string | null
          category_id?: string | null
          collection_id?: string | null
          created_at?: string
          created_by?: string | null
          description?: string | null
          id?: string
          is_demo?: boolean
          name?: string
          release_date?: string | null
          release_type?: Database["public"]["Enums"]["release_type"]
          retail_price_cents?: number | null
          retail_price_currency?: string
          retail_price_observed_at?: string | null
          retail_price_source?: string | null
          slug?: string
          status?: Database["public"]["Enums"]["product_status"]
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "products_brand_id_fkey"
            columns: ["brand_id"]
            isOneToOne: false
            referencedRelation: "brands"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "products_category_id_fkey"
            columns: ["category_id"]
            isOneToOne: false
            referencedRelation: "categories"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "products_collection_id_fkey"
            columns: ["collection_id"]
            isOneToOne: false
            referencedRelation: "collections"
            referencedColumns: ["id"]
          },
        ]
      }
      profiles: {
        Row: {
          avatar_url: string | null
          created_at: string
          display_name: string | null
          home_resort_code: string | null
          id: string
          onboarded_at: string | null
          primary_intent: Database["public"]["Enums"]["member_intent"] | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          avatar_url?: string | null
          created_at?: string
          display_name?: string | null
          home_resort_code?: string | null
          id: string
          onboarded_at?: string | null
          primary_intent?: Database["public"]["Enums"]["member_intent"] | null
          updated_at?: string
        }
        Update: {
          avatar_url?: string | null
          created_at?: string
          display_name?: string | null
          home_resort_code?: string | null
          id?: string
          onboarded_at?: string | null
          primary_intent?: Database["public"]["Enums"]["member_intent"] | null
          updated_at?: string
        }
        Relationships: []
      }
      rate_limit_events: {
        Row: {
          action: string
          created_at: string
          id: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          action: string
          created_at?: string
          id?: string
          user_id: string
        }
        Update: {
          action?: string
          created_at?: string
          id?: string
          user_id?: string
        }
        Relationships: []
      }
      request_media: {
        Row: {
          caption: string | null
          created_at: string
          id: string
          position: number
          request_id: string
          storage_path: string
        }
        ComputedFields: never
        Insert: {
          caption?: string | null
          created_at?: string
          id?: string
          position?: number
          request_id: string
          storage_path: string
        }
        Update: {
          caption?: string | null
          created_at?: string
          id?: string
          position?: number
          request_id?: string
          storage_path?: string
        }
        Relationships: [
          {
            foreignKeyName: "request_media_request_id_fkey"
            columns: ["request_id"]
            isOneToOne: false
            referencedRelation: "sourcing_requests"
            referencedColumns: ["id"]
          },
        ]
      }
      rescuegroups_api_requests: {
        Row: {
          cache_key: string
          created_at: string
          id: number
        }
        ComputedFields: never
        Insert: {
          cache_key: string
          created_at?: string
          id?: never
        }
        Update: {
          cache_key?: string
          created_at?: string
          id?: never
        }
        Relationships: []
      }
      rescuegroups_cache: {
        Row: {
          cache_key: string
          expires_at: string
          payload: NonNullable<Json>
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          cache_key: string
          expires_at: string
          payload: NonNullable<Json>
          updated_at?: string
        }
        Update: {
          cache_key?: string
          expires_at?: string
          payload?: NonNullable<Json>
          updated_at?: string
        }
        Relationships: []
      }
      resorts: {
        Row: {
          active: boolean
          code: string
          country: string
          created_at: string
          currency: string
          id: string
          name: string
          position: number
          slug: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          active?: boolean
          code: string
          country?: string
          created_at?: string
          currency?: string
          id?: string
          name: string
          position?: number
          slug: string
          updated_at?: string
        }
        Update: {
          active?: boolean
          code?: string
          country?: string
          created_at?: string
          currency?: string
          id?: string
          name?: string
          position?: number
          slug?: string
          updated_at?: string
        }
        Relationships: []
      }
      saved_partner_homes: {
        Row: {
          created_at: string
          listing_id: string
          snapshot: NonNullable<Json>
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          listing_id: string
          snapshot: NonNullable<Json>
          user_id: string
        }
        Update: {
          created_at?: string
          listing_id?: string
          snapshot?: NonNullable<Json>
          user_id?: string
        }
        Relationships: []
      }
      saved_partner_jobs: {
        Row: {
          created_at: string
          listing_id: string
          snapshot: NonNullable<Json>
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          listing_id: string
          snapshot: NonNullable<Json>
          user_id: string
        }
        Update: {
          created_at?: string
          listing_id?: string
          snapshot?: NonNullable<Json>
          user_id?: string
        }
        Relationships: []
      }
      saved_partner_vehicles: {
        Row: {
          created_at: string
          listing_id: string
          snapshot: NonNullable<Json>
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          listing_id: string
          snapshot: NonNullable<Json>
          user_id: string
        }
        Update: {
          created_at?: string
          listing_id?: string
          snapshot?: NonNullable<Json>
          user_id?: string
        }
        Relationships: []
      }
      saved_search_matches: {
        Row: {
          emailed_at: string | null
          id: string
          listing_id: string
          matched_at: string
          saved_search_id: string
        }
        ComputedFields: never
        Insert: {
          emailed_at?: string | null
          id?: string
          listing_id: string
          matched_at?: string
          saved_search_id: string
        }
        Update: {
          emailed_at?: string | null
          id?: string
          listing_id?: string
          matched_at?: string
          saved_search_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "saved_search_matches_listing_id_fkey"
            columns: ["listing_id"]
            isOneToOne: false
            referencedRelation: "active_seller_listings"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "saved_search_matches_listing_id_fkey"
            columns: ["listing_id"]
            isOneToOne: false
            referencedRelation: "asks"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "saved_search_matches_listing_id_fkey"
            columns: ["listing_id"]
            isOneToOne: false
            referencedRelation: "variant_sourcing_offers"
            referencedColumns: ["ask_id"]
          },
          {
            foreignKeyName: "saved_search_matches_saved_search_id_fkey"
            columns: ["saved_search_id"]
            isOneToOne: false
            referencedRelation: "saved_searches"
            referencedColumns: ["id"]
          },
        ]
      }
      saved_searches: {
        Row: {
          created_at: string
          email_alerts: boolean
          id: string
          last_match_at: string | null
          name: string
          paused: boolean
          search: NonNullable<Json>
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          email_alerts?: boolean
          id?: string
          last_match_at?: string | null
          name: string
          paused?: boolean
          search?: NonNullable<Json>
          updated_at?: string
          user_id: string
        }
        Update: {
          created_at?: string
          email_alerts?: boolean
          id?: string
          last_match_at?: string | null
          name?: string
          paused?: boolean
          search?: NonNullable<Json>
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      seller_claim_tokens: {
        Row: {
          consumed_at: string | null
          created_at: string
          created_by: string
          expires_at: string
          id: string
          managed_seller_id: string
          revoked_at: string | null
          token_hash: string
        }
        ComputedFields: never
        Insert: {
          consumed_at?: string | null
          created_at?: string
          created_by: string
          expires_at?: string
          id?: string
          managed_seller_id: string
          revoked_at?: string | null
          token_hash: string
        }
        Update: {
          consumed_at?: string | null
          created_at?: string
          created_by?: string
          expires_at?: string
          id?: string
          managed_seller_id?: string
          revoked_at?: string | null
          token_hash?: string
        }
        Relationships: [
          {
            foreignKeyName: "seller_claim_tokens_managed_seller_id_fkey"
            columns: ["managed_seller_id"]
            isOneToOne: false
            referencedRelation: "managed_import_sellers"
            referencedColumns: ["id"]
          },
        ]
      }
      seller_claim_transfers: {
        Row: {
          claim_token_id: string
          claimant_id: string
          completed_at: string | null
          created_at: string
          id: string
          lease_until: string
          manifest: NonNullable<Json>
          status: string
        }
        ComputedFields: never
        Insert: {
          claim_token_id: string
          claimant_id: string
          completed_at?: string | null
          created_at?: string
          id?: string
          lease_until?: string
          manifest?: NonNullable<Json>
          status?: string
        }
        Update: {
          claim_token_id?: string
          claimant_id?: string
          completed_at?: string | null
          created_at?: string
          id?: string
          lease_until?: string
          manifest?: NonNullable<Json>
          status?: string
        }
        Relationships: [
          {
            foreignKeyName: "seller_claim_transfers_claim_token_id_fkey"
            columns: ["claim_token_id"]
            isOneToOne: false
            referencedRelation: "seller_claim_tokens"
            referencedColumns: ["id"]
          },
        ]
      }
      seller_listing_requests: {
        Row: {
          converted_ask_id: string | null
          created_at: string
          currency: string
          evidence_paths: string[]
          id: string
          item_condition: Database["public"]["Enums"]["item_condition"]
          parcel_height_in: number | null
          parcel_length_in: number | null
          parcel_weight_lb: number | null
          parcel_width_in: number | null
          price_cents: number
          public_media_paths: string[]
          seller_id: string
          seller_note: string | null
          status: string
          suggestion_id: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          converted_ask_id?: string | null
          created_at?: string
          currency?: string
          evidence_paths: string[]
          id?: string
          item_condition: Database["public"]["Enums"]["item_condition"]
          parcel_height_in?: number | null
          parcel_length_in?: number | null
          parcel_weight_lb?: number | null
          parcel_width_in?: number | null
          price_cents: number
          public_media_paths: string[]
          seller_id: string
          seller_note?: string | null
          status?: string
          suggestion_id: string
          updated_at?: string
        }
        Update: {
          converted_ask_id?: string | null
          created_at?: string
          currency?: string
          evidence_paths?: string[]
          id?: string
          item_condition?: Database["public"]["Enums"]["item_condition"]
          parcel_height_in?: number | null
          parcel_length_in?: number | null
          parcel_weight_lb?: number | null
          parcel_width_in?: number | null
          price_cents?: number
          public_media_paths?: string[]
          seller_id?: string
          seller_note?: string | null
          status?: string
          suggestion_id?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "seller_listing_requests_converted_ask_id_fkey"
            columns: ["converted_ask_id"]
            isOneToOne: false
            referencedRelation: "active_seller_listings"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "seller_listing_requests_converted_ask_id_fkey"
            columns: ["converted_ask_id"]
            isOneToOne: false
            referencedRelation: "asks"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "seller_listing_requests_converted_ask_id_fkey"
            columns: ["converted_ask_id"]
            isOneToOne: false
            referencedRelation: "variant_sourcing_offers"
            referencedColumns: ["ask_id"]
          },
          {
            foreignKeyName: "seller_listing_requests_suggestion_id_fkey"
            columns: ["suggestion_id"]
            isOneToOne: true
            referencedRelation: "product_suggestions"
            referencedColumns: ["id"]
          },
        ]
      }
      seller_profiles: {
        Row: {
          bio: string | null
          created_at: string
          default_handling_days: number | null
          default_shipping_method: string | null
          ship_from_city: string | null
          ship_from_country: string
          ship_from_line1: string | null
          ship_from_line2: string | null
          ship_from_name: string | null
          ship_from_phone: string | null
          ship_from_postal_code: string | null
          ship_from_region: string | null
          slug: string
          status: string
          stripe_account_id: string | null
          stripe_account_mode: string | null
          stripe_charges_enabled: boolean
          stripe_details_submitted: boolean
          stripe_payouts_enabled: boolean
          stripe_status_checked_at: string | null
          terms_accepted_at: string | null
          terms_version: string | null
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          bio?: string | null
          created_at?: string
          default_handling_days?: number | null
          default_shipping_method?: string | null
          ship_from_city?: string | null
          ship_from_country?: string
          ship_from_line1?: string | null
          ship_from_line2?: string | null
          ship_from_name?: string | null
          ship_from_phone?: string | null
          ship_from_postal_code?: string | null
          ship_from_region?: string | null
          slug: string
          status?: string
          stripe_account_id?: string | null
          stripe_account_mode?: string | null
          stripe_charges_enabled?: boolean
          stripe_details_submitted?: boolean
          stripe_payouts_enabled?: boolean
          stripe_status_checked_at?: string | null
          terms_accepted_at?: string | null
          terms_version?: string | null
          updated_at?: string
          user_id: string
        }
        Update: {
          bio?: string | null
          created_at?: string
          default_handling_days?: number | null
          default_shipping_method?: string | null
          ship_from_city?: string | null
          ship_from_country?: string
          ship_from_line1?: string | null
          ship_from_line2?: string | null
          ship_from_name?: string | null
          ship_from_phone?: string | null
          ship_from_postal_code?: string | null
          ship_from_region?: string | null
          slug?: string
          status?: string
          stripe_account_id?: string | null
          stripe_account_mode?: string | null
          stripe_charges_enabled?: boolean
          stripe_details_submitted?: boolean
          stripe_payouts_enabled?: boolean
          stripe_status_checked_at?: string | null
          terms_accepted_at?: string | null
          terms_version?: string | null
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      seller_review_flags: {
        Row: {
          created_at: string
          flagger_id: string
          id: string
          reason: string | null
          resolution: string | null
          resolved_at: string | null
          resolved_by: string | null
          review_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          flagger_id: string
          id?: string
          reason?: string | null
          resolution?: string | null
          resolved_at?: string | null
          resolved_by?: string | null
          review_id: string
        }
        Update: {
          created_at?: string
          flagger_id?: string
          id?: string
          reason?: string | null
          resolution?: string | null
          resolved_at?: string | null
          resolved_by?: string | null
          review_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "seller_review_flags_review_id_fkey"
            columns: ["review_id"]
            isOneToOne: false
            referencedRelation: "seller_reviews"
            referencedColumns: ["id"]
          },
        ]
      }
      seller_reviews: {
        Row: {
          comment: string | null
          created_at: string
          id: string
          rating: number
          reviewer_id: string
          seller_id: string
          status: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          comment?: string | null
          created_at?: string
          id?: string
          rating: number
          reviewer_id: string
          seller_id: string
          status?: string
          updated_at?: string
        }
        Update: {
          comment?: string | null
          created_at?: string
          id?: string
          rating?: number
          reviewer_id?: string
          seller_id?: string
          status?: string
          updated_at?: string
        }
        Relationships: []
      }
      service_business_api_reservations: {
        Row: {
          actual_businesses: number | null
          created_at: string
          directory_id: string
          id: number
          request_key: string
          reserved_businesses: number
          response_payload: Json | null
          settled_at: string | null
          status: string
        }
        ComputedFields: never
        Insert: {
          actual_businesses?: number | null
          created_at?: string
          directory_id: string
          id?: never
          request_key: string
          reserved_businesses: number
          response_payload?: Json | null
          settled_at?: string | null
          status?: string
        }
        Update: {
          actual_businesses?: number | null
          created_at?: string
          directory_id?: string
          id?: never
          request_key?: string
          reserved_businesses?: number
          response_payload?: Json | null
          settled_at?: string | null
          status?: string
        }
        Relationships: []
      }
      service_directory: {
        Row: {
          address: string | null
          category_labels: string[]
          city: string
          claimed_at: string | null
          claimed_by: string | null
          email: string | null
          enriched_at: string | null
          enrichment: Json | null
          facebook_id: string | null
          hidden: boolean
          id: string
          imported_at: string
          instagram: string | null
          latitude: number | null
          longitude: number | null
          name: string
          phone: string | null
          phone_digits: string | null
          postcode: string | null
          priority: number
          source_refreshed_at: string | null
          state: string
          trade: string
          trades: string[]
          updated_at: string
          website: string | null
        }
        ComputedFields: never
        Insert: {
          address?: string | null
          category_labels?: string[]
          city: string
          claimed_at?: string | null
          claimed_by?: string | null
          email?: string | null
          enriched_at?: string | null
          enrichment?: Json | null
          facebook_id?: string | null
          hidden?: boolean
          id: string
          imported_at?: string
          instagram?: string | null
          latitude?: number | null
          longitude?: number | null
          name: string
          phone?: string | null
          phone_digits?: never
          postcode?: string | null
          priority?: number
          source_refreshed_at?: string | null
          state?: string
          trade: string
          trades?: string[]
          updated_at?: string
          website?: string | null
        }
        Update: {
          address?: string | null
          category_labels?: string[]
          city?: string
          claimed_at?: string | null
          claimed_by?: string | null
          email?: string | null
          enriched_at?: string | null
          enrichment?: Json | null
          facebook_id?: string | null
          hidden?: boolean
          id?: string
          imported_at?: string
          instagram?: string | null
          latitude?: number | null
          longitude?: number | null
          name?: string
          phone?: string | null
          phone_digits?: never
          postcode?: string | null
          priority?: number
          source_refreshed_at?: string | null
          state?: string
          trade?: string
          trades?: string[]
          updated_at?: string
          website?: string | null
        }
        Relationships: []
      }
      service_directory_claims: {
        Row: {
          contact: string
          created_at: string
          directory_id: string
          id: string
          note: string | null
          reviewed_at: string | null
          reviewed_by: string | null
          role: string
          status: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          contact: string
          created_at?: string
          directory_id: string
          id?: string
          note?: string | null
          reviewed_at?: string | null
          reviewed_by?: string | null
          role: string
          status?: string
          user_id: string
        }
        Update: {
          contact?: string
          created_at?: string
          directory_id?: string
          id?: string
          note?: string | null
          reviewed_at?: string | null
          reviewed_by?: string | null
          role?: string
          status?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "service_directory_claims_directory_id_fkey"
            columns: ["directory_id"]
            isOneToOne: false
            referencedRelation: "service_directory"
            referencedColumns: ["id"]
          },
        ]
      }
      service_enrichment_requests: {
        Row: {
          created_at: string
          directory_id: string
          id: number
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          directory_id: string
          id?: never
        }
        Update: {
          created_at?: string
          directory_id?: string
          id?: never
        }
        Relationships: []
      }
      shipping_quotes: {
        Row: {
          created_at: string
          expires_at: string
          id: string
          label_purchase_started_at: string | null
          label_purchase_status: string
          order_id: string
          provider: string
          provider_shipment_id: string
          rates: NonNullable<Json>
          selected_rate_cents: number | null
          selected_rate_id: string | null
          seller_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          expires_at?: string
          id?: string
          label_purchase_started_at?: string | null
          label_purchase_status?: string
          order_id: string
          provider: string
          provider_shipment_id: string
          rates: NonNullable<Json>
          selected_rate_cents?: number | null
          selected_rate_id?: string | null
          seller_id: string
        }
        Update: {
          created_at?: string
          expires_at?: string
          id?: string
          label_purchase_started_at?: string | null
          label_purchase_status?: string
          order_id?: string
          provider?: string
          provider_shipment_id?: string
          rates?: NonNullable<Json>
          selected_rate_cents?: number | null
          selected_rate_id?: string | null
          seller_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "shipping_quotes_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: false
            referencedRelation: "orders"
            referencedColumns: ["id"]
          },
        ]
      }
      shopper_applications: {
        Row: {
          applicant_note: string | null
          created_at: string
          decision_note: string | null
          home_resort_id: string | null
          id: string
          id_document_path: string
          park_frequency: string
          reviewed_at: string | null
          reviewer_id: string | null
          status: Database["public"]["Enums"]["shopper_application_status"]
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          applicant_note?: string | null
          created_at?: string
          decision_note?: string | null
          home_resort_id?: string | null
          id?: string
          id_document_path: string
          park_frequency: string
          reviewed_at?: string | null
          reviewer_id?: string | null
          status?: Database["public"]["Enums"]["shopper_application_status"]
          updated_at?: string
          user_id: string
        }
        Update: {
          applicant_note?: string | null
          created_at?: string
          decision_note?: string | null
          home_resort_id?: string | null
          id?: string
          id_document_path?: string
          park_frequency?: string
          reviewed_at?: string | null
          reviewer_id?: string | null
          status?: Database["public"]["Enums"]["shopper_application_status"]
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "shopper_applications_home_resort_id_fkey"
            columns: ["home_resort_id"]
            isOneToOne: false
            referencedRelation: "resorts"
            referencedColumns: ["id"]
          },
        ]
      }
      shopper_coverage: {
        Row: {
          created_at: string
          id: string
          location_id: string | null
          park_id: string | null
          profile_id: string
          resort_id: string | null
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          location_id?: string | null
          park_id?: string | null
          profile_id: string
          resort_id?: string | null
        }
        Update: {
          created_at?: string
          id?: string
          location_id?: string | null
          park_id?: string | null
          profile_id?: string
          resort_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "shopper_coverage_location_id_fkey"
            columns: ["location_id"]
            isOneToOne: false
            referencedRelation: "locations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "shopper_coverage_park_id_fkey"
            columns: ["park_id"]
            isOneToOne: false
            referencedRelation: "parks"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "shopper_coverage_profile_id_fkey"
            columns: ["profile_id"]
            isOneToOne: false
            referencedRelation: "shopper_service_profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "shopper_coverage_resort_id_fkey"
            columns: ["resort_id"]
            isOneToOne: false
            referencedRelation: "resorts"
            referencedColumns: ["id"]
          },
        ]
      }
      shopper_quotes: {
        Row: {
          availability_note: string | null
          buyer_fee_estimate_cents: number
          created_at: string
          currency: string
          delivered_estimate_cents: number
          expires_at: string
          fulfillment_window_days: number
          id: string
          is_demo: boolean
          matched_order_id: string | null
          merch_cost_cents: number
          request_id: string
          shipping_estimate_cents: number
          shopper_comp_cents: number
          shopper_id: string
          status: Database["public"]["Enums"]["shopper_quote_status"]
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          availability_note?: string | null
          buyer_fee_estimate_cents: number
          created_at?: string
          currency?: string
          delivered_estimate_cents: number
          expires_at: string
          fulfillment_window_days: number
          id?: string
          is_demo?: boolean
          matched_order_id?: string | null
          merch_cost_cents: number
          request_id: string
          shipping_estimate_cents: number
          shopper_comp_cents: number
          shopper_id: string
          status?: Database["public"]["Enums"]["shopper_quote_status"]
          updated_at?: string
        }
        Update: {
          availability_note?: string | null
          buyer_fee_estimate_cents?: number
          created_at?: string
          currency?: string
          delivered_estimate_cents?: number
          expires_at?: string
          fulfillment_window_days?: number
          id?: string
          is_demo?: boolean
          matched_order_id?: string | null
          merch_cost_cents?: number
          request_id?: string
          shipping_estimate_cents?: number
          shopper_comp_cents?: number
          shopper_id?: string
          status?: Database["public"]["Enums"]["shopper_quote_status"]
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "shopper_quotes_matched_order_id_fkey"
            columns: ["matched_order_id"]
            isOneToOne: false
            referencedRelation: "orders"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "shopper_quotes_request_id_fkey"
            columns: ["request_id"]
            isOneToOne: false
            referencedRelation: "sourcing_requests"
            referencedColumns: ["id"]
          },
        ]
      }
      shopper_service_profiles: {
        Row: {
          available: boolean
          available_until: string | null
          avatar_url: string | null
          bio: string | null
          created_at: string
          currency: string
          flat_fee_cents: number
          id: string
          max_active_orders: number
          offer_across_catalog: boolean
          public_location: string | null
          purchase_window_days: number
          shopper_id: string
          slug: string | null
          stripe_account_id: string | null
          stripe_account_mode: string | null
          stripe_charges_enabled: boolean
          stripe_details_submitted: boolean
          stripe_payouts_enabled: boolean
          stripe_status_checked_at: string | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          available?: boolean
          available_until?: string | null
          avatar_url?: string | null
          bio?: string | null
          created_at?: string
          currency?: string
          flat_fee_cents?: number
          id?: string
          max_active_orders?: number
          offer_across_catalog?: boolean
          public_location?: string | null
          purchase_window_days?: number
          shopper_id: string
          slug?: string | null
          stripe_account_id?: string | null
          stripe_account_mode?: string | null
          stripe_charges_enabled?: boolean
          stripe_details_submitted?: boolean
          stripe_payouts_enabled?: boolean
          stripe_status_checked_at?: string | null
          updated_at?: string
        }
        Update: {
          available?: boolean
          available_until?: string | null
          avatar_url?: string | null
          bio?: string | null
          created_at?: string
          currency?: string
          flat_fee_cents?: number
          id?: string
          max_active_orders?: number
          offer_across_catalog?: boolean
          public_location?: string | null
          purchase_window_days?: number
          shopper_id?: string
          slug?: string | null
          stripe_account_id?: string | null
          stripe_account_mode?: string | null
          stripe_charges_enabled?: boolean
          stripe_details_submitted?: boolean
          stripe_payouts_enabled?: boolean
          stripe_status_checked_at?: string | null
          updated_at?: string
        }
        Relationships: []
      }
      shopping_accounts: {
        Row: {
          alerts_updated_at: string | null
          alerts_version: string | null
          delivery_blocked: boolean
          history_after: string
          marketing_preferences: NonNullable<Json>
          mobile_alerts_updated_at: string | null
          mobile_shopping_alerts: boolean
          mobile_terms_accepted_at: string | null
          mobile_terms_version: string | null
          shopping_alerts: boolean | null
          suppressed_at: string | null
          terms_accepted_at: string | null
          terms_version: string | null
          unsubscribe_token: string
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          alerts_updated_at?: string | null
          alerts_version?: string | null
          delivery_blocked?: boolean
          history_after?: string
          marketing_preferences?: NonNullable<Json>
          mobile_alerts_updated_at?: string | null
          mobile_shopping_alerts?: boolean
          mobile_terms_accepted_at?: string | null
          mobile_terms_version?: string | null
          shopping_alerts?: boolean | null
          suppressed_at?: string | null
          terms_accepted_at?: string | null
          terms_version?: string | null
          unsubscribe_token?: string
          updated_at?: string
          user_id: string
        }
        Update: {
          alerts_updated_at?: string | null
          alerts_version?: string | null
          delivery_blocked?: boolean
          history_after?: string
          marketing_preferences?: NonNullable<Json>
          mobile_alerts_updated_at?: string | null
          mobile_shopping_alerts?: boolean
          mobile_terms_accepted_at?: string | null
          mobile_terms_version?: string | null
          shopping_alerts?: boolean | null
          suppressed_at?: string | null
          terms_accepted_at?: string | null
          terms_version?: string | null
          unsubscribe_token?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      shopping_ad_outbox: {
        Row: {
          attempts: number
          created_at: string
          id: string
          name: string
          payload: NonNullable<Json>
          provider: string
          status: string
          subject: string
          user_id: string | null
        }
        ComputedFields: never
        Insert: {
          attempts?: number
          created_at?: string
          id: string
          name: string
          payload: NonNullable<Json>
          provider: string
          status?: string
          subject: string
          user_id?: string | null
        }
        Update: {
          attempts?: number
          created_at?: string
          id?: string
          name?: string
          payload?: NonNullable<Json>
          provider?: string
          status?: string
          subject?: string
          user_id?: string | null
        }
        Relationships: []
      }
      shopping_choices: {
        Row: {
          choice_at: string | null
          dismissed: boolean
          listing_id: string
          purchased_at: string | null
          reminder_anchor: number
          reminder_step: number
          subject: string
          updated_at: string
          user_id: string | null
        }
        ComputedFields: never
        Insert: {
          choice_at?: string | null
          dismissed?: boolean
          listing_id: string
          purchased_at?: string | null
          reminder_anchor?: number
          reminder_step?: number
          subject: string
          updated_at?: string
          user_id?: string | null
        }
        Update: {
          choice_at?: string | null
          dismissed?: boolean
          listing_id?: string
          purchased_at?: string | null
          reminder_anchor?: number
          reminder_step?: number
          subject?: string
          updated_at?: string
          user_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "shopping_choices_subject_fkey"
            columns: ["subject"]
            isOneToOne: false
            referencedRelation: "shopping_privacy"
            referencedColumns: ["subject"]
          },
        ]
      }
      shopping_consents: {
        Row: {
          allowed: boolean
          id: string
          purpose: string
          recorded_at: string
          source: string
          subject: string
          user_id: string | null
          version: string
        }
        ComputedFields: never
        Insert: {
          allowed: boolean
          id?: string
          purpose: string
          recorded_at?: string
          source?: string
          subject: string
          user_id?: string | null
          version: string
        }
        Update: {
          allowed?: boolean
          id?: string
          purpose?: string
          recorded_at?: string
          source?: string
          subject?: string
          user_id?: string | null
          version?: string
        }
        Relationships: []
      }
      shopping_controls: {
        Row: {
          advertising: boolean
          catalog_ready_at: string | null
          embeddings: boolean
          id: boolean
          learning: boolean
          lease_until: string | null
          marketing_started_at: string
          model: NonNullable<Json>
          model_version: string
          notifications: boolean
          recommendations: boolean
          tracking: boolean
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          advertising?: boolean
          catalog_ready_at?: string | null
          embeddings?: boolean
          id?: boolean
          learning?: boolean
          lease_until?: string | null
          marketing_started_at?: string
          model?: NonNullable<Json>
          model_version?: string
          notifications?: boolean
          recommendations?: boolean
          tracking?: boolean
          updated_at?: string
        }
        Update: {
          advertising?: boolean
          catalog_ready_at?: string | null
          embeddings?: boolean
          id?: boolean
          learning?: boolean
          lease_until?: string | null
          marketing_started_at?: string
          model?: NonNullable<Json>
          model_version?: string
          notifications?: boolean
          recommendations?: boolean
          tracking?: boolean
          updated_at?: string
        }
        Relationships: []
      }
      shopping_deliveries: {
        Row: {
          attempts: number
          clicked_at: string | null
          created_at: string
          email_sent: boolean
          id: string
          lease_until: string | null
          opened_at: string | null
          provider_delivered_at: string | null
          provider_id: string | null
          provider_status: string | null
          queue_ids: string[]
          sent_at: string | null
          status: string
          tracking_token: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          attempts?: number
          clicked_at?: string | null
          created_at?: string
          email_sent?: boolean
          id?: string
          lease_until?: string | null
          opened_at?: string | null
          provider_delivered_at?: string | null
          provider_id?: string | null
          provider_status?: string | null
          queue_ids: string[]
          sent_at?: string | null
          status?: string
          tracking_token?: string
          user_id: string
        }
        Update: {
          attempts?: number
          clicked_at?: string | null
          created_at?: string
          email_sent?: boolean
          id?: string
          lease_until?: string | null
          opened_at?: string | null
          provider_delivered_at?: string | null
          provider_id?: string | null
          provider_status?: string | null
          queue_ids?: string[]
          sent_at?: string | null
          status?: string
          tracking_token?: string
          user_id?: string
        }
        Relationships: []
      }
      shopping_email_receipts: {
        Row: {
          created_at: string
          id: string
          kind: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id: string
          kind: string
        }
        Update: {
          created_at?: string
          id?: string
          kind?: string
        }
        Relationships: []
      }
      shopping_embeddings: {
        Row: {
          content_hash: string
          embedding: string
          listing_id: string
          model_version: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          content_hash: string
          embedding: string
          listing_id: string
          model_version: string
          updated_at?: string
        }
        Update: {
          content_hash?: string
          embedding?: string
          listing_id?: string
          model_version?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "shopping_embeddings_listing_id_fkey"
            columns: ["listing_id"]
            isOneToOne: true
            referencedRelation: "shopping_inventory"
            referencedColumns: ["listing_id"]
          },
        ]
      }
      shopping_events: {
        Row: {
          context: NonNullable<Json>
          id: string
          kind: string
          listing_id: string | null
          occurred_at: string
          search: NonNullable<Json>
          session_id: string
          subject: string
          user_id: string | null
        }
        ComputedFields: never
        Insert: {
          context?: NonNullable<Json>
          id: string
          kind: string
          listing_id?: string | null
          occurred_at?: string
          search?: NonNullable<Json>
          session_id: string
          subject: string
          user_id?: string | null
        }
        Update: {
          context?: NonNullable<Json>
          id?: string
          kind?: string
          listing_id?: string | null
          occurred_at?: string
          search?: NonNullable<Json>
          session_id?: string
          subject?: string
          user_id?: string | null
        }
        Relationships: []
      }
      shopping_experiments: {
        Row: {
          assigned_at: string
          holdout: boolean
          subject: string
        }
        ComputedFields: never
        Insert: {
          assigned_at?: string
          holdout: boolean
          subject: string
        }
        Update: {
          assigned_at?: string
          holdout?: boolean
          subject?: string
        }
        Relationships: []
      }
      shopping_favorites: {
        Row: {
          listing_id: string
          saved_at: string
          subject: string
        }
        ComputedFields: never
        Insert: {
          listing_id: string
          saved_at?: string
          subject: string
        }
        Update: {
          listing_id?: string
          saved_at?: string
          subject?: string
        }
        Relationships: []
      }
      shopping_inventory: {
        Row: {
          card: NonNullable<Json>
          category: string
          content_hash: string
          first_seen_at: string
          last_seen_at: string
          listing_id: string
          previous_price_cents: number | null
          price_cents: number
          price_changed_at: string | null
          price_version: string
          valid_until: string
        }
        ComputedFields: never
        Insert: {
          card: NonNullable<Json>
          category: string
          content_hash: string
          first_seen_at?: string
          last_seen_at?: string
          listing_id: string
          previous_price_cents?: number | null
          price_cents: number
          price_changed_at?: string | null
          price_version?: string
          valid_until: string
        }
        Update: {
          card?: NonNullable<Json>
          category?: string
          content_hash?: string
          first_seen_at?: string
          last_seen_at?: string
          listing_id?: string
          previous_price_cents?: number | null
          price_cents?: number
          price_changed_at?: string | null
          price_version?: string
          valid_until?: string
        }
        Relationships: []
      }
      shopping_listing_alerts: {
        Row: {
          email: boolean
          enabled: boolean
          id: string
          kind: string
          listing_id: string
          listing_title: string
          remind_at: string | null
          revision: string
          target_cents: number | null
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          email?: boolean
          enabled?: boolean
          id?: string
          kind: string
          listing_id: string
          listing_title: string
          remind_at?: string | null
          revision: string
          target_cents?: number | null
          updated_at?: string
          user_id: string
        }
        Update: {
          email?: boolean
          enabled?: boolean
          id?: string
          kind?: string
          listing_id?: string
          listing_title?: string
          remind_at?: string | null
          revision?: string
          target_cents?: number | null
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      shopping_model_evaluations: {
        Row: {
          baseline: NonNullable<Json>
          challenger: NonNullable<Json>
          created_at: string
          outcomes: number
          promoted: boolean
          week: string
        }
        ComputedFields: never
        Insert: {
          baseline: NonNullable<Json>
          challenger: NonNullable<Json>
          created_at?: string
          outcomes: number
          promoted?: boolean
          week: string
        }
        Update: {
          baseline?: NonNullable<Json>
          challenger?: NonNullable<Json>
          created_at?: string
          outcomes?: number
          promoted?: boolean
          week?: string
        }
        Relationships: []
      }
      shopping_privacy: {
        Row: {
          advertising: boolean
          history_after: string
          personalization: boolean
          subject: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          advertising?: boolean
          history_after?: string
          personalization?: boolean
          subject: string
          updated_at?: string
        }
        Update: {
          advertising?: boolean
          history_after?: string
          personalization?: boolean
          subject?: string
          updated_at?: string
        }
        Relationships: []
      }
      shopping_queue: {
        Row: {
          attempts: number
          available_at: string
          created_at: string
          delivery_id: string | null
          event_key: string
          id: string
          kind: string
          lease_until: string | null
          listing_id: string
          notification_id: string
          payload: NonNullable<Json>
          requested: boolean
          search_id: string | null
          sent_at: string | null
          status: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          attempts?: number
          available_at?: string
          created_at?: string
          delivery_id?: string | null
          event_key: string
          id?: string
          kind: string
          lease_until?: string | null
          listing_id: string
          notification_id?: string
          payload?: NonNullable<Json>
          requested?: boolean
          search_id?: string | null
          sent_at?: string | null
          status?: string
          user_id: string
        }
        Update: {
          attempts?: number
          available_at?: string
          created_at?: string
          delivery_id?: string | null
          event_key?: string
          id?: string
          kind?: string
          lease_until?: string | null
          listing_id?: string
          notification_id?: string
          payload?: NonNullable<Json>
          requested?: boolean
          search_id?: string | null
          sent_at?: string | null
          status?: string
          user_id?: string
        }
        Relationships: []
      }
      sighting_confirmations: {
        Row: {
          created_at: string
          id: string
          kind: string
          sighting_id: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          kind: string
          sighting_id: string
          user_id: string
        }
        Update: {
          created_at?: string
          id?: string
          kind?: string
          sighting_id?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "sighting_confirmations_sighting_id_fkey"
            columns: ["sighting_id"]
            isOneToOne: false
            referencedRelation: "sightings"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "sighting_confirmations_sighting_id_fkey"
            columns: ["sighting_id"]
            isOneToOne: false
            referencedRelation: "variant_sightings_public"
            referencedColumns: ["sighting_id"]
          },
        ]
      }
      sightings: {
        Row: {
          availability: Database["public"]["Enums"]["sighting_availability"]
          confirmation_count: number
          created_at: string
          currency: string
          evidence_path: string | null
          flag_count: number
          hidden: boolean
          id: string
          is_demo: boolean
          location_id: string
          note: string | null
          price_cents: number | null
          reporter_id: string
          seen_at: string
          source_type: Database["public"]["Enums"]["price_evidence_source"]
          updated_at: string
          variant_id: string
          verified_at: string | null
          verified_by: string | null
        }
        ComputedFields: never
        Insert: {
          availability: Database["public"]["Enums"]["sighting_availability"]
          confirmation_count?: number
          created_at?: string
          currency?: string
          evidence_path?: string | null
          flag_count?: number
          hidden?: boolean
          id?: string
          is_demo?: boolean
          location_id: string
          note?: string | null
          price_cents?: number | null
          reporter_id: string
          seen_at: string
          source_type?: Database["public"]["Enums"]["price_evidence_source"]
          updated_at?: string
          variant_id: string
          verified_at?: string | null
          verified_by?: string | null
        }
        Update: {
          availability?: Database["public"]["Enums"]["sighting_availability"]
          confirmation_count?: number
          created_at?: string
          currency?: string
          evidence_path?: string | null
          flag_count?: number
          hidden?: boolean
          id?: string
          is_demo?: boolean
          location_id?: string
          note?: string | null
          price_cents?: number | null
          reporter_id?: string
          seen_at?: string
          source_type?: Database["public"]["Enums"]["price_evidence_source"]
          updated_at?: string
          variant_id?: string
          verified_at?: string | null
          verified_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "sightings_location_id_fkey"
            columns: ["location_id"]
            isOneToOne: false
            referencedRelation: "locations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "sightings_variant_id_fkey"
            columns: ["variant_id"]
            isOneToOne: false
            referencedRelation: "product_variants"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "sightings_variant_id_fkey"
            columns: ["variant_id"]
            isOneToOne: false
            referencedRelation: "variant_market_summary"
            referencedColumns: ["variant_id"]
          },
          {
            foreignKeyName: "sightings_variant_id_fkey"
            columns: ["variant_id"]
            isOneToOne: false
            referencedRelation: "variant_watch_counts"
            referencedColumns: ["variant_id"]
          },
        ]
      }
      sourcing_assignments: {
        Row: {
          actual_cost_cents: number | null
          balance_due_cents: number
          buyer_id: string
          buyer_max_purchase_cents: number
          coverage_label: string
          created_at: string
          currency: string
          id: string
          is_demo: boolean
          order_id: string
          platform_service_fee_cents: number | null
          purchase_confirmed_at: string | null
          purchase_deadline: string
          reference_confidence: string
          reference_observed_at: string
          reference_price_cents: number
          refund_completed_at: string | null
          refund_due_cents: number
          shopper_fee_cents: number
          shopper_id: string
          shopper_profile_id: string
          shopping_started_at: string | null
          status: Database["public"]["Enums"]["sourcing_assignment_status"]
          updated_at: string
          variant_id: string
        }
        ComputedFields: never
        Insert: {
          actual_cost_cents?: number | null
          balance_due_cents?: number
          buyer_id: string
          buyer_max_purchase_cents: number
          coverage_label: string
          created_at?: string
          currency: string
          id?: string
          is_demo?: boolean
          order_id: string
          platform_service_fee_cents?: number | null
          purchase_confirmed_at?: string | null
          purchase_deadline: string
          reference_confidence: string
          reference_observed_at: string
          reference_price_cents: number
          refund_completed_at?: string | null
          refund_due_cents?: number
          shopper_fee_cents: number
          shopper_id: string
          shopper_profile_id: string
          shopping_started_at?: string | null
          status?: Database["public"]["Enums"]["sourcing_assignment_status"]
          updated_at?: string
          variant_id: string
        }
        Update: {
          actual_cost_cents?: number | null
          balance_due_cents?: number
          buyer_id?: string
          buyer_max_purchase_cents?: number
          coverage_label?: string
          created_at?: string
          currency?: string
          id?: string
          is_demo?: boolean
          order_id?: string
          platform_service_fee_cents?: number | null
          purchase_confirmed_at?: string | null
          purchase_deadline?: string
          reference_confidence?: string
          reference_observed_at?: string
          reference_price_cents?: number
          refund_completed_at?: string | null
          refund_due_cents?: number
          shopper_fee_cents?: number
          shopper_id?: string
          shopper_profile_id?: string
          shopping_started_at?: string | null
          status?: Database["public"]["Enums"]["sourcing_assignment_status"]
          updated_at?: string
          variant_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "sourcing_assignments_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: true
            referencedRelation: "orders"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "sourcing_assignments_shopper_profile_id_fkey"
            columns: ["shopper_profile_id"]
            isOneToOne: false
            referencedRelation: "shopper_service_profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "sourcing_assignments_variant_id_fkey"
            columns: ["variant_id"]
            isOneToOne: false
            referencedRelation: "product_variants"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "sourcing_assignments_variant_id_fkey"
            columns: ["variant_id"]
            isOneToOne: false
            referencedRelation: "variant_market_summary"
            referencedColumns: ["variant_id"]
          },
          {
            foreignKeyName: "sourcing_assignments_variant_id_fkey"
            columns: ["variant_id"]
            isOneToOne: false
            referencedRelation: "variant_watch_counts"
            referencedColumns: ["variant_id"]
          },
        ]
      }
      sourcing_balance_checkouts: {
        Row: {
          amount_cents: number
          attempt: number
          buyer_id: string
          created_at: string
          currency: string
          expires_at: string | null
          id: string
          order_id: string
          status: string
          stripe_checkout_session_id: string | null
          stripe_create_params: Json | null
          stripe_payment_intent_id: string | null
          stripe_refund_id: string | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          amount_cents: number
          attempt?: number
          buyer_id: string
          created_at?: string
          currency?: string
          expires_at?: string | null
          id?: string
          order_id: string
          status?: string
          stripe_checkout_session_id?: string | null
          stripe_create_params?: Json | null
          stripe_payment_intent_id?: string | null
          stripe_refund_id?: string | null
          updated_at?: string
        }
        Update: {
          amount_cents?: number
          attempt?: number
          buyer_id?: string
          created_at?: string
          currency?: string
          expires_at?: string | null
          id?: string
          order_id?: string
          status?: string
          stripe_checkout_session_id?: string | null
          stripe_create_params?: Json | null
          stripe_payment_intent_id?: string | null
          stripe_refund_id?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "sourcing_balance_checkouts_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: true
            referencedRelation: "orders"
            referencedColumns: ["id"]
          },
        ]
      }
      sourcing_events: {
        Row: {
          actor_id: string | null
          created_at: string
          event_type: string
          id: string
          note: string | null
          quote_id: string | null
          request_id: string
        }
        ComputedFields: never
        Insert: {
          actor_id?: string | null
          created_at?: string
          event_type: string
          id?: string
          note?: string | null
          quote_id?: string | null
          request_id: string
        }
        Update: {
          actor_id?: string | null
          created_at?: string
          event_type?: string
          id?: string
          note?: string | null
          quote_id?: string | null
          request_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "sourcing_events_quote_id_fkey"
            columns: ["quote_id"]
            isOneToOne: false
            referencedRelation: "shopper_quotes"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "sourcing_events_request_id_fkey"
            columns: ["request_id"]
            isOneToOne: false
            referencedRelation: "sourcing_requests"
            referencedColumns: ["id"]
          },
        ]
      }
      sourcing_receipt_tax_quotes: {
        Row: {
          actual_cost_cents: number
          calculation_id: string
          created_at: string
          merchandise_cents: number
          order_id: string
          original_tax_cents: number
          original_total_cents: number
          payment_intent_id: string
          platform_fee_cents: number
          shipping_cents: number
          tax_cents: number
        }
        ComputedFields: never
        Insert: {
          actual_cost_cents: number
          calculation_id: string
          created_at?: string
          merchandise_cents: number
          order_id: string
          original_tax_cents: number
          original_total_cents: number
          payment_intent_id: string
          platform_fee_cents: number
          shipping_cents: number
          tax_cents: number
        }
        Update: {
          actual_cost_cents?: number
          calculation_id?: string
          created_at?: string
          merchandise_cents?: number
          order_id?: string
          original_tax_cents?: number
          original_total_cents?: number
          payment_intent_id?: string
          platform_fee_cents?: number
          shipping_cents?: number
          tax_cents?: number
        }
        Relationships: [
          {
            foreignKeyName: "sourcing_receipt_tax_quotes_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: false
            referencedRelation: "orders"
            referencedColumns: ["id"]
          },
        ]
      }
      sourcing_requests: {
        Row: {
          accepted_quote_id: string | null
          buyer_id: string
          buyer_note: string | null
          created_at: string
          currency: string
          expires_at: string
          id: string
          is_demo: boolean
          matched_order_id: string | null
          max_budget_cents: number | null
          media_count: number
          needed_by: string | null
          product_id: string
          quote_count: number
          status: Database["public"]["Enums"]["sourcing_request_status"]
          target_location_id: string | null
          updated_at: string
          variant_id: string
        }
        ComputedFields: never
        Insert: {
          accepted_quote_id?: string | null
          buyer_id: string
          buyer_note?: string | null
          created_at?: string
          currency?: string
          expires_at?: string
          id?: string
          is_demo?: boolean
          matched_order_id?: string | null
          max_budget_cents?: number | null
          media_count?: number
          needed_by?: string | null
          product_id: string
          quote_count?: number
          status?: Database["public"]["Enums"]["sourcing_request_status"]
          target_location_id?: string | null
          updated_at?: string
          variant_id: string
        }
        Update: {
          accepted_quote_id?: string | null
          buyer_id?: string
          buyer_note?: string | null
          created_at?: string
          currency?: string
          expires_at?: string
          id?: string
          is_demo?: boolean
          matched_order_id?: string | null
          max_budget_cents?: number | null
          media_count?: number
          needed_by?: string | null
          product_id?: string
          quote_count?: number
          status?: Database["public"]["Enums"]["sourcing_request_status"]
          target_location_id?: string | null
          updated_at?: string
          variant_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "sourcing_requests_accepted_quote_fk"
            columns: ["accepted_quote_id"]
            isOneToOne: false
            referencedRelation: "shopper_quotes"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "sourcing_requests_matched_order_id_fkey"
            columns: ["matched_order_id"]
            isOneToOne: false
            referencedRelation: "orders"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "sourcing_requests_product_id_fkey"
            columns: ["product_id"]
            isOneToOne: false
            referencedRelation: "products"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "sourcing_requests_target_location_id_fkey"
            columns: ["target_location_id"]
            isOneToOne: false
            referencedRelation: "locations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "sourcing_requests_variant_id_fkey"
            columns: ["variant_id"]
            isOneToOne: false
            referencedRelation: "product_variants"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "sourcing_requests_variant_id_fkey"
            columns: ["variant_id"]
            isOneToOne: false
            referencedRelation: "variant_market_summary"
            referencedColumns: ["variant_id"]
          },
          {
            foreignKeyName: "sourcing_requests_variant_id_fkey"
            columns: ["variant_id"]
            isOneToOne: false
            referencedRelation: "variant_watch_counts"
            referencedColumns: ["variant_id"]
          },
        ]
      }
      sourcing_tips: {
        Row: {
          amount_cents: number
          buyer_id: string
          completed_at: string | null
          created_at: string
          currency: string
          id: string
          order_id: string
          shopper_id: string
          status: string
          stripe_checkout_session_id: string | null
          stripe_create_params: Json | null
          stripe_payment_intent_id: string | null
          stripe_transfer_id: string | null
        }
        ComputedFields: never
        Insert: {
          amount_cents: number
          buyer_id: string
          completed_at?: string | null
          created_at?: string
          currency?: string
          id?: string
          order_id: string
          shopper_id: string
          status?: string
          stripe_checkout_session_id?: string | null
          stripe_create_params?: Json | null
          stripe_payment_intent_id?: string | null
          stripe_transfer_id?: string | null
        }
        Update: {
          amount_cents?: number
          buyer_id?: string
          completed_at?: string | null
          created_at?: string
          currency?: string
          id?: string
          order_id?: string
          shopper_id?: string
          status?: string
          stripe_checkout_session_id?: string | null
          stripe_create_params?: Json | null
          stripe_payment_intent_id?: string | null
          stripe_transfer_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "sourcing_tips_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: false
            referencedRelation: "orders"
            referencedColumns: ["id"]
          },
        ]
      }
      stripe_webhook_events: {
        Row: {
          created_at: string
          error: string | null
          event_type: string
          id: string
          processed_at: string | null
          stripe_event_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          error?: string | null
          event_type: string
          id?: string
          processed_at?: string | null
          stripe_event_id: string
        }
        Update: {
          created_at?: string
          error?: string | null
          event_type?: string
          id?: string
          processed_at?: string | null
          stripe_event_id?: string
        }
        Relationships: []
      }
      user_roles: {
        Row: {
          created_at: string
          granted_by: string | null
          id: string
          role: Database["public"]["Enums"]["app_role"]
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          granted_by?: string | null
          id?: string
          role: Database["public"]["Enums"]["app_role"]
          user_id: string
        }
        Update: {
          created_at?: string
          granted_by?: string | null
          id?: string
          role?: Database["public"]["Enums"]["app_role"]
          user_id?: string
        }
        Relationships: []
      }
      vehicle_price_insight_cache: {
        Row: {
          cache_key: string
          expires_at: string
          locked_until: string
          payload: Json | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          cache_key: string
          expires_at?: string
          locked_until?: string
          payload?: Json | null
          updated_at?: string
        }
        Update: {
          cache_key?: string
          expires_at?: string
          locked_until?: string
          payload?: Json | null
          updated_at?: string
        }
        Relationships: []
      }
      vehicle_valuation_provider_state: {
        Row: {
          blocked_until: string
          provider: string
          reason: string
        }
        ComputedFields: never
        Insert: {
          blocked_until: string
          provider: string
          reason: string
        }
        Update: {
          blocked_until?: string
          provider?: string
          reason?: string
        }
        Relationships: []
      }
      vehicle_valuation_requests: {
        Row: {
          cache_key: string
          created_at: string
          id: number
          provider: string
        }
        ComputedFields: never
        Insert: {
          cache_key: string
          created_at?: string
          id?: never
          provider: string
        }
        Update: {
          cache_key?: string
          created_at?: string
          id?: never
          provider?: string
        }
        Relationships: []
      }
      verified_sales: {
        Row: {
          confirmed_by: string
          created_at: string
          currency: string
          id: string
          is_live: boolean
          order_id: string
          origin: Database["public"]["Enums"]["order_origin"]
          price_cents: number
          product_id: string
          sold_at: string
          variant_id: string
        }
        ComputedFields: never
        Insert: {
          confirmed_by: string
          created_at?: string
          currency: string
          id?: string
          is_live?: boolean
          order_id: string
          origin: Database["public"]["Enums"]["order_origin"]
          price_cents: number
          product_id: string
          sold_at: string
          variant_id: string
        }
        Update: {
          confirmed_by?: string
          created_at?: string
          currency?: string
          id?: string
          is_live?: boolean
          order_id?: string
          origin?: Database["public"]["Enums"]["order_origin"]
          price_cents?: number
          product_id?: string
          sold_at?: string
          variant_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "verified_sales_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: true
            referencedRelation: "orders"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "verified_sales_product_id_fkey"
            columns: ["product_id"]
            isOneToOne: false
            referencedRelation: "products"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "verified_sales_variant_id_fkey"
            columns: ["variant_id"]
            isOneToOne: false
            referencedRelation: "product_variants"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "verified_sales_variant_id_fkey"
            columns: ["variant_id"]
            isOneToOne: false
            referencedRelation: "variant_market_summary"
            referencedColumns: ["variant_id"]
          },
          {
            foreignKeyName: "verified_sales_variant_id_fkey"
            columns: ["variant_id"]
            isOneToOne: false
            referencedRelation: "variant_watch_counts"
            referencedColumns: ["variant_id"]
          },
        ]
      }
      watchlist: {
        Row: {
          created_at: string
          id: string
          user_id: string
          variant_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          user_id: string
          variant_id: string
        }
        Update: {
          created_at?: string
          id?: string
          user_id?: string
          variant_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "watchlist_variant_id_fkey"
            columns: ["variant_id"]
            isOneToOne: false
            referencedRelation: "product_variants"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "watchlist_variant_id_fkey"
            columns: ["variant_id"]
            isOneToOne: false
            referencedRelation: "variant_market_summary"
            referencedColumns: ["variant_id"]
          },
          {
            foreignKeyName: "watchlist_variant_id_fkey"
            columns: ["variant_id"]
            isOneToOne: false
            referencedRelation: "variant_watch_counts"
            referencedColumns: ["variant_id"]
          },
        ]
      }
    }
    Views: {
      active_seller_listings: {
        Row: {
          created_at: string | null
          currency: string | null
          default_shipping_method: string | null
          id: string | null
          item_condition: Database["public"]["Enums"]["item_condition"] | null
          media_paths: string[] | null
          payout_verified: boolean | null
          price_cents: number | null
          product_id: string | null
          seller_display_name: string | null
          seller_note: string | null
          seller_rating: number | null
          seller_slug: string | null
          ship_by_days: number | null
          ship_from_city: string | null
          ship_from_country: string | null
          ship_from_region: string | null
          variant_id: string | null
        }
        ComputedFields: never
        Relationships: [
          {
            foreignKeyName: "asks_product_id_fkey"
            columns: ["product_id"]
            isOneToOne: false
            referencedRelation: "products"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "asks_variant_id_fkey"
            columns: ["variant_id"]
            isOneToOne: false
            referencedRelation: "product_variants"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "asks_variant_id_fkey"
            columns: ["variant_id"]
            isOneToOne: false
            referencedRelation: "variant_market_summary"
            referencedColumns: ["variant_id"]
          },
          {
            foreignKeyName: "asks_variant_id_fkey"
            columns: ["variant_id"]
            isOneToOne: false
            referencedRelation: "variant_watch_counts"
            referencedColumns: ["variant_id"]
          },
        ]
      }
      editorial_public_articles: {
        Row: {
          author_name: string | null
          author_url: string | null
          body_html: string | null
          category_slugs: string[] | null
          city: string | null
          content_modified_at: string | null
          created_at: string | null
          draft_text: string | null
          excerpt: string | null
          featured: boolean | null
          guide_path: string | null
          id: string | null
          image_credit: string | null
          image_rights: string | null
          image_url: string | null
          kind: string | null
          manual_revision: number | null
          pending_update: Json | null
          published_at: string | null
          review_reason: string | null
          slug: string | null
          source_fingerprint: string | null
          source_hash: string | null
          source_id: string | null
          source_images_permitted: boolean | null
          source_name: string | null
          source_published_at: string | null
          source_url: string | null
          state: string | null
          status: string | null
          title: string | null
          topic: string | null
          updated_at: string | null
        }
        ComputedFields: never
        Relationships: [
          {
            foreignKeyName: "editorial_articles_source_id_fkey"
            columns: ["source_id"]
            isOneToOne: false
            referencedRelation: "editorial_sources"
            referencedColumns: ["id"]
          },
        ]
      }
      public_profile_display: {
        Row: {
          avatar_url: string | null
          display_name: string | null
          id: string | null
        }
        ComputedFields: never
        Insert: {
          avatar_url?: string | null
          display_name?: string | null
          id?: string | null
        }
        Update: {
          avatar_url?: string | null
          display_name?: string | null
          id?: string | null
        }
        Relationships: []
      }
      seller_storefronts: {
        Row: {
          active_listing_count: number | null
          avatar_url: string | null
          bio: string | null
          completed_sales_count: number | null
          default_handling_days: number | null
          default_shipping_method: string | null
          display_name: string | null
          member_since: string | null
          payout_verified: boolean | null
          rating_average: number | null
          review_count: number | null
          ship_from_city: string | null
          ship_from_country: string | null
          ship_from_region: string | null
          slug: string | null
          user_id: string | null
        }
        ComputedFields: never
        Relationships: []
      }
      variant_ask_depth_public: {
        Row: {
          currency: string | null
          first_listed_at: string | null
          item_condition: Database["public"]["Enums"]["item_condition"] | null
          price_cents: number | null
          product_id: string | null
          quantity: number | null
          variant_id: string | null
        }
        ComputedFields: never
        Relationships: [
          {
            foreignKeyName: "asks_product_id_fkey"
            columns: ["product_id"]
            isOneToOne: false
            referencedRelation: "products"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "asks_variant_id_fkey"
            columns: ["variant_id"]
            isOneToOne: false
            referencedRelation: "product_variants"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "asks_variant_id_fkey"
            columns: ["variant_id"]
            isOneToOne: false
            referencedRelation: "variant_market_summary"
            referencedColumns: ["variant_id"]
          },
          {
            foreignKeyName: "asks_variant_id_fkey"
            columns: ["variant_id"]
            isOneToOne: false
            referencedRelation: "variant_watch_counts"
            referencedColumns: ["variant_id"]
          },
        ]
      }
      variant_bid_depth_public: {
        Row: {
          currency: string | null
          first_placed_at: string | null
          price_cents: number | null
          product_id: string | null
          quantity: number | null
          variant_id: string | null
        }
        ComputedFields: never
        Relationships: [
          {
            foreignKeyName: "bids_product_id_fkey"
            columns: ["product_id"]
            isOneToOne: false
            referencedRelation: "products"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "bids_variant_id_fkey"
            columns: ["variant_id"]
            isOneToOne: false
            referencedRelation: "product_variants"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "bids_variant_id_fkey"
            columns: ["variant_id"]
            isOneToOne: false
            referencedRelation: "variant_market_summary"
            referencedColumns: ["variant_id"]
          },
          {
            foreignKeyName: "bids_variant_id_fkey"
            columns: ["variant_id"]
            isOneToOne: false
            referencedRelation: "variant_watch_counts"
            referencedColumns: ["variant_id"]
          },
        ]
      }
      variant_market_summary: {
        Row: {
          active_ask_count: number | null
          active_bid_count: number | null
          active_sourcing_ask_count: number | null
          authorized_bid_count: number | null
          highest_bid_cents: number | null
          lowest_ask_cents: number | null
          lowest_sourcing_ask_cents: number | null
          product_id: string | null
          variant_id: string | null
        }
        ComputedFields: never
        Insert: {
          active_ask_count?: never
          active_bid_count?: never
          active_sourcing_ask_count?: never
          authorized_bid_count?: never
          highest_bid_cents?: never
          lowest_ask_cents?: never
          lowest_sourcing_ask_cents?: never
          product_id?: string | null
          variant_id?: string | null
        }
        Update: {
          active_ask_count?: never
          active_bid_count?: never
          active_sourcing_ask_count?: never
          authorized_bid_count?: never
          highest_bid_cents?: never
          lowest_ask_cents?: never
          lowest_sourcing_ask_cents?: never
          product_id?: string | null
          variant_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "product_variants_product_id_fkey"
            columns: ["product_id"]
            isOneToOne: false
            referencedRelation: "products"
            referencedColumns: ["id"]
          },
        ]
      }
      variant_sightings_public: {
        Row: {
          availability:
            | Database["public"]["Enums"]["sighting_availability"]
            | null
          confirmation_count: number | null
          currency: string | null
          location_area: string | null
          location_granularity:
            | Database["public"]["Enums"]["location_granularity"]
            | null
          location_id: string | null
          location_name: string | null
          note: string | null
          park_name: string | null
          price_cents: number | null
          resort_code: string | null
          resort_name: string | null
          seen_at: string | null
          sighting_id: string | null
          variant_id: string | null
        }
        ComputedFields: never
        Relationships: [
          {
            foreignKeyName: "sightings_location_id_fkey"
            columns: ["location_id"]
            isOneToOne: false
            referencedRelation: "locations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "sightings_variant_id_fkey"
            columns: ["variant_id"]
            isOneToOne: false
            referencedRelation: "product_variants"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "sightings_variant_id_fkey"
            columns: ["variant_id"]
            isOneToOne: false
            referencedRelation: "variant_market_summary"
            referencedColumns: ["variant_id"]
          },
          {
            foreignKeyName: "sightings_variant_id_fkey"
            columns: ["variant_id"]
            isOneToOne: false
            referencedRelation: "variant_watch_counts"
            referencedColumns: ["variant_id"]
          },
        ]
      }
      variant_sourcing_offers: {
        Row: {
          ask_id: string | null
          avg_rating: number | null
          created_at: string | null
          currency: string | null
          fulfillment_window_days: number | null
          price_cents: number | null
          product_id: string | null
          review_count: number | null
          shopper_label: string | null
          variant_id: string | null
        }
        ComputedFields: never
        Relationships: [
          {
            foreignKeyName: "asks_product_id_fkey"
            columns: ["product_id"]
            isOneToOne: false
            referencedRelation: "products"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "asks_variant_id_fkey"
            columns: ["variant_id"]
            isOneToOne: false
            referencedRelation: "product_variants"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "asks_variant_id_fkey"
            columns: ["variant_id"]
            isOneToOne: false
            referencedRelation: "variant_market_summary"
            referencedColumns: ["variant_id"]
          },
          {
            foreignKeyName: "asks_variant_id_fkey"
            columns: ["variant_id"]
            isOneToOne: false
            referencedRelation: "variant_watch_counts"
            referencedColumns: ["variant_id"]
          },
        ]
      }
      variant_verified_sales_public: {
        Row: {
          currency: string | null
          origin: Database["public"]["Enums"]["order_origin"] | null
          price_cents: number | null
          product_id: string | null
          sold_at: string | null
          variant_id: string | null
        }
        ComputedFields: never
        Relationships: [
          {
            foreignKeyName: "verified_sales_product_id_fkey"
            columns: ["product_id"]
            isOneToOne: false
            referencedRelation: "products"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "verified_sales_variant_id_fkey"
            columns: ["variant_id"]
            isOneToOne: false
            referencedRelation: "product_variants"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "verified_sales_variant_id_fkey"
            columns: ["variant_id"]
            isOneToOne: false
            referencedRelation: "variant_market_summary"
            referencedColumns: ["variant_id"]
          },
          {
            foreignKeyName: "verified_sales_variant_id_fkey"
            columns: ["variant_id"]
            isOneToOne: false
            referencedRelation: "variant_watch_counts"
            referencedColumns: ["variant_id"]
          },
        ]
      }
      variant_watch_counts: {
        Row: {
          variant_id: string | null
          watcher_count: number | null
        }
        ComputedFields: never
        Relationships: []
      }
    }
    Functions: {
      _apply_classified_category_details: {
        Args: {
          _home?: Json
          _job?: Json
          _listing_id: string
          _service?: Json
        }
        Returns: undefined
      }
      _apply_classified_pet_details: {
        Args: { _listing_id: string; _pet?: Json }
        Returns: undefined
      }
      accept_dealer_inquiry: {
        Args: {
          _abuse_key: string
          _fingerprint: string
          _key: string
          _payload: Json
        }
        Returns: Json
      }
      accept_shopper_quote: { Args: { _quote_id: string }; Returns: string }
      account_access_coverage: {
        Args: Record<PropertyKey, never>
        Returns: Json
      }
      account_current_session_active: {
        Args: Record<PropertyKey, never>
        Returns: boolean
      }
      account_deletion_lease_current: {
        Args: { _id: string; _lease: string; _phase: string; _user: string }
        Returns: boolean
      }
      account_session_state: {
        Args: { _session: string; _user: string }
        Returns: string
      }
      acknowledge_photo_migration_prepared_source: {
        Args: {
          _actor: string
          _bytes: number
          _digest: string
          _expires: string
          _lease: string
          _max_bytes: number
          _max_groups: number
          _ordinal: number
          _run: string
        }
        Returns: undefined
      }
      admin_add_product_image: {
        Args: {
          _alt?: string
          _position?: number
          _product_id: string
          _storage_path: string
          _view_role?: string
        }
        Returns: string
      }
      admin_advance_order: {
        Args: {
          _note?: string
          _order_id: string
          _to: Database["public"]["Enums"]["order_status"]
        }
        Returns: undefined
      }
      admin_ask_review_queue: {
        Args: Record<PropertyKey, never>
        Returns: {
          approved_at: string
          ask_id: string
          created_at: string
          evidence_count: number
          evidence_paths: string[]
          in_hand: boolean
          item_condition: Database["public"]["Enums"]["item_condition"]
          listing_media_paths: string[]
          price_cents: number
          product_name: string
          product_slug: string
          public_media_count: number
          seller_display_name: string
          seller_handle: string
          seller_note: string
          variant_label: string
        }[]
      }
      admin_confirm_evidence: {
        Args: { _evidence_id: string; _note?: string }
        Returns: undefined
      }
      admin_confirm_verified_sale: {
        Args: { _note?: string; _order_id: string }
        Returns: string
      }
      admin_create_product: {
        Args: {
          _brand_text?: string
          _category_id: string
          _collection_text?: string
          _description?: string
          _name: string
          _release_date?: string
          _release_type?: Database["public"]["Enums"]["release_type"]
          _resort_codes: string[]
          _retail_price_cents?: number
          _retail_price_source?: string
          _slug: string
          _status?: Database["public"]["Enums"]["product_status"]
          _suggestion_id?: string
          _variations?: string[]
        }
        Returns: string
      }
      admin_delete_product_image: {
        Args: { _image_id: string }
        Returns: undefined
      }
      admin_product_detail: { Args: { _product_id: string }; Returns: Json }
      admin_product_search: {
        Args: { _limit?: number; _query?: string }
        Returns: {
          image_count: number
          is_demo: boolean
          name: string
          product_id: string
          slug: string
          status: Database["public"]["Enums"]["product_status"]
          updated_at: string
          variant_count: number
        }[]
      }
      admin_record_order_payment: {
        Args: {
          _amount_cents: number
          _currency: string
          _external_reference: string
          _kind: Database["public"]["Enums"]["payment_record_kind"]
          _note?: string
          _occurred_at?: string
          _order_id: string
          _provider: string
          _provider_status: Database["public"]["Enums"]["payment_record_status"]
        }
        Returns: string
      }
      admin_record_payout: {
        Args: {
          _amount_cents: number
          _currency: string
          _external_reference: string
          _note?: string
          _occurred_at?: string
          _order_id: string
          _provider: string
          _status: Database["public"]["Enums"]["payout_status"]
        }
        Returns: string
      }
      admin_resolve_conversation_report: {
        Args: { _action: string; _admin_note?: string; _report_id: string }
        Returns: undefined
      }
      admin_resolve_dispute: {
        Args: {
          _dispute_id: string
          _note?: string
          _order_status?: Database["public"]["Enums"]["order_status"]
          _status: Database["public"]["Enums"]["dispute_status"]
        }
        Returns: undefined
      }
      admin_resolve_review_flag: {
        Args: { _action: string; _review_id: string }
        Returns: undefined
      }
      admin_review_ask: {
        Args: { _approve: boolean; _ask_id: string; _note?: string }
        Returns: undefined
      }
      admin_review_product_suggestion: {
        Args: {
          _merged_product_id?: string
          _note?: string
          _status: Database["public"]["Enums"]["suggestion_status"]
          _suggestion_id: string
        }
        Returns: undefined
      }
      admin_save_variant: {
        Args: {
          _active?: boolean
          _color?: string
          _edition?: string
          _label: string
          _position?: number
          _product_id: string
          _size?: string
          _variant_id?: string
        }
        Returns: string
      }
      admin_suggestion_queue: {
        Args: Record<PropertyKey, never>
        Returns: {
          brand_text: string
          category_id: string
          collection_text: string
          created_at: string
          created_product_id: string
          name: string
          proposed_variations: string
          release_notes: string
          resort_codes: string[]
          reviewer_note: string
          status: Database["public"]["Enums"]["suggestion_status"]
          suggestion_id: string
        }[]
      }
      admin_update_ask_price: {
        Args: { _ask_id: string; _note?: string; _price_cents: number }
        Returns: undefined
      }
      admin_update_classified_listing_report: {
        Args: { _action: string; _note?: string; _report_id: string }
        Returns: undefined
      }
      admin_update_product: {
        Args: {
          _brand_text?: string
          _category_id: string
          _collection_text?: string
          _description?: string
          _name: string
          _product_id: string
          _release_date?: string
          _release_type?: Database["public"]["Enums"]["release_type"]
          _resort_codes: string[]
          _retail_price_cents?: number
          _retail_price_source?: string
          _slug: string
          _status?: Database["public"]["Enums"]["product_status"]
        }
        Returns: undefined
      }
      admin_update_product_image:
        | {
            Args: { _alt?: string; _image_id: string; _position?: number }
            Returns: undefined
          }
        | {
            Args: {
              _alt?: string
              _image_id: string
              _position?: number
              _storage_path?: string
              _view_role?: string
            }
            Returns: undefined
          }
      advance_account_deletion: {
        Args: { _done: boolean; _id: string; _lease: string; _phase: string }
        Returns: boolean
      }
      apply_as_shopper: {
        Args: {
          _applicant_note?: string
          _home_resort_id: string
          _id_document_path: string
          _park_frequency: string
        }
        Returns: string
      }
      apply_managed_import_item: {
        Args: { _actor: string; _item: string; _paths?: string[] }
        Returns: string
      }
      apply_managed_import_item_core_20261020: {
        Args: { _actor: string; _item: string; _paths?: string[] }
        Returns: string
      }
      apply_sftp_inventory_delivery: {
        Args: {
          _delivery_id: string
          _filename: string
          _received_at: string
          _records: Json
          _source_id: string
        }
        Returns: Json
      }
      approve_revised_max: {
        Args: { _new_max_cents: number; _order_id: string }
        Returns: undefined
      }
      assert_current_account_access: {
        Args: Record<PropertyKey, never>
        Returns: undefined
      }
      assert_import_operator: { Args: { _actor: string }; Returns: undefined }
      begin_listing_offer_checkout: {
        Args: { _offer_id: string }
        Returns: string
      }
      begin_private_photo_upload: {
        Args: { _ticket: Json }
        Returns: undefined
      }
      begin_sourcing_balance_checkout: {
        Args: { _buyer_id: string; _order_id: string }
        Returns: Json
      }
      begin_sourcing_tip_checkout: {
        Args: {
          _amount_cents: number
          _buyer_id: string
          _order_id: string
          _params: Json
        }
        Returns: Json
      }
      block_conversation: {
        Args: { _conversation_id: string }
        Returns: undefined
      }
      browse_dealer_inventory_prefix:
        | { Args: { p_limit: number }; Returns: Json }
        | {
            Args: { p_include_description: boolean; p_limit: number }
            Returns: Json
          }
      browse_merchandise_prefix: {
        Args: {
          p_category: string
          p_limit: number
          p_max_cents: number
          p_min_cents: number
          p_ordinary_scopes: string[]
          p_term_pattern: string
        }
        Returns: Json
      }
      buy_now: { Args: { _variant_id: string }; Returns: string }
      can_read_approved_classified_media: {
        Args: { _storage_path: string }
        Returns: boolean
      }
      cancel_ask: { Args: { _ask_id: string }; Returns: undefined }
      cancel_bid: { Args: { _bid_id: string }; Returns: undefined }
      cancel_sourcing_request: {
        Args: { _request_id: string }
        Returns: undefined
      }
      capture_price_snapshots: {
        Args: Record<PropertyKey, never>
        Returns: number
      }
      catalog_is_featured: {
        Args: { "": Database["public"]["Tables"]["asks"]["Row"] }
        Returns: {
          error: true
        } & "the function public.catalog_is_featured with parameter or with a single unnamed json/jsonb parameter, but no matches were found in the schema cache"
      }
      claim_account_deletion: {
        Args: Record<PropertyKey, never>
        Returns: {
          attempts: number
          available_at: string
          completed_at: string | null
          failures: number
          id: string
          last_error_code: string | null
          lease_token: string | null
          lease_until: string | null
          phase: string
          requested_at: string
          status: string
          user_id: string | null
        }[]
        SetofOptions: {
          from: "*"
          to: "account_deletion_jobs"
          isOneToOne: false
          isSetofReturn: true
        }
      }
      claim_dealer_inquiry_notifications: {
        Args: { _id?: string }
        Returns: {
          abuse_key: string
          attribution: NonNullable<Json>
          created_at: string
          dealership_name: string
          email: string
          fingerprint: string
          id: string
          inventory_count: string
          name: string
          notes: string
          notification_attempts: number
          notification_next_at: string
          notification_sent_at: string | null
          notification_status: string
          notification_token: string | null
          phone: string
          provider: string
          request_key: string
          status: string
          website: string
        }[]
        SetofOptions: {
          from: "*"
          to: "dealer_inquiries"
          isOneToOne: false
          isSetofReturn: true
        }
      }
      claim_dealer_inventory_source: {
        Args: { _last_success_at: string; _source_id: string }
        Returns: string
      }
      claim_marketplace_message_email: {
        Args: { p_limit?: number; p_message?: string }
        Returns: {
          attempts: number
          lease_token: string
          message_id: string
        }[]
      }
      claim_mobile_push_delivery: {
        Args: Record<PropertyKey, never>
        Returns: {
          attempts: number
          available_at: string
          created_at: string
          device_id: string
          id: string
          lease_id: string | null
          lease_until: string | null
          notification_id: string
          sent_at: string | null
          status: string
          user_id: string
        }[]
        SetofOptions: {
          from: "*"
          to: "mobile_push_outbox"
          isOneToOne: false
          isSetofReturn: true
        }
      }
      claim_shopping_delivery: {
        Args: Record<PropertyKey, never>
        Returns: {
          attempts: number
          clicked_at: string | null
          created_at: string
          email_sent: boolean
          id: string
          lease_until: string | null
          opened_at: string | null
          provider_delivered_at: string | null
          provider_id: string | null
          provider_status: string | null
          queue_ids: string[]
          sent_at: string | null
          status: string
          tracking_token: string
          user_id: string
        }[]
        SetofOptions: {
          from: "*"
          to: "shopping_deliveries"
          isOneToOne: false
          isSetofReturn: true
        }
      }
      claim_sourcing_tip_payment: {
        Args: {
          _amount_cents: number
          _intent_id: string
          _order_id: string
          _session_id: string
          _tip_id: string
        }
        Returns: boolean
      }
      claim_vehicle_price_insight: { Args: { _key: string }; Returns: boolean }
      clear_shopping_history: {
        Args: { subject_key: string }
        Returns: undefined
      }
      complete_captured_stripe_offer: {
        Args: { _amount_total: number; _charge: string; _offer_id: string }
        Returns: string
      }
      complete_dealer_onboarding: {
        Args: {
          _actor: string
          _owner: string
          _profile: Json
          _source?: string
        }
        Returns: string
      }
      complete_exact_ask_order: {
        Args: {
          _actor_id: string
          _ask_id: string
          _buyer_id: string
          _merchandise_cents: number
          _note: string
        }
        Returns: string
      }
      complete_shipping_label_purchase: {
        Args: {
          _carrier: string
          _label_url: string
          _provider: string
          _provider_reference: string
          _quote_id: string
          _rate_cents: number
          _rate_id: string
          _service_level: string
          _tracking_number: string
          _tracking_url: string
        }
        Returns: undefined
      }
      compute_order_totals: {
        Args: {
          _currency: string
          _merchandise_cents: number
          _resort_id?: string
        }
        Returns: Json
      }
      compute_sourcing_platform_fee: {
        Args: { _merchandise_and_shopper_cents: number }
        Returns: number
      }
      confirm_delivery: {
        Args: { _order_id: string; _proof_path?: string }
        Returns: undefined
      }
      create_classified_listing:
        | {
            Args: {
              _category_id: string
              _city: string
              _description: string
              _evidence_paths: string[]
              _fulfillment_mode: string
              _item_condition: Database["public"]["Enums"]["item_condition"]
              _parcel_height_in: number
              _parcel_length_in: number
              _parcel_weight_lb: number
              _parcel_width_in: number
              _postal_code: string
              _price_cents: number
              _public_media_paths: string[]
              _region: string
              _seller_note: string
              _title: string
              _vehicle?: Json
            }
            Returns: string
          }
        | {
            Args: {
              _category_id: string
              _city: string
              _description: string
              _evidence_paths: string[]
              _fulfillment_mode: string
              _item_condition: Database["public"]["Enums"]["item_condition"]
              _parcel_height_in: number
              _parcel_length_in: number
              _parcel_weight_lb: number
              _parcel_width_in: number
              _postal_code: string
              _price_cents: number
              _public_media_paths: string[]
              _region: string
              _seller_note: string
              _state: string
              _title: string
              _vehicle?: Json
            }
            Returns: string
          }
        | {
            Args: {
              _category_id: string
              _city: string
              _description: string
              _evidence_paths: string[]
              _fulfillment_mode: string
              _home: Json
              _item_condition: Database["public"]["Enums"]["item_condition"]
              _job: Json
              _parcel_height_in: number
              _parcel_length_in: number
              _parcel_weight_lb: number
              _parcel_width_in: number
              _postal_code: string
              _price_cents: number
              _public_media_paths: string[]
              _region: string
              _seller_note: string
              _service: Json
              _state: string
              _title: string
              _vehicle: Json
            }
            Returns: string
          }
        | {
            Args: {
              _category_id: string
              _city: string
              _description: string
              _evidence_paths: string[]
              _fulfillment_mode: string
              _home: Json
              _item_condition: Database["public"]["Enums"]["item_condition"]
              _job: Json
              _parcel_height_in: number
              _parcel_length_in: number
              _parcel_weight_lb: number
              _parcel_width_in: number
              _pet: Json
              _postal_code: string
              _price_cents: number
              _public_media_paths: string[]
              _region: string
              _seller_note: string
              _service: Json
              _state: string
              _title: string
              _vehicle: Json
            }
            Returns: string
          }
      create_free_pet_listing: {
        Args: {
          _category_id: string
          _city: string
          _description: string
          _evidence_paths: string[]
          _fulfillment_mode: string
          _home: Json
          _item_condition: Database["public"]["Enums"]["item_condition"]
          _job: Json
          _parcel_height_in: number
          _parcel_length_in: number
          _parcel_weight_lb: number
          _parcel_width_in: number
          _pet: Json
          _postal_code: string
          _price_cents: number
          _public_media_paths: string[]
          _region: string
          _seller_note: string
          _service: Json
          _state: string
          _title: string
          _vehicle: Json
        }
        Returns: string
      }
      create_import_listing: {
        Args: {
          _category_id: string
          _city: string
          _description: string
          _evidence_paths: string[]
          _fulfillment_mode: string
          _import_actor: string
          _import_owner: string
          _item_condition: Database["public"]["Enums"]["item_condition"]
          _parcel_height_in: number
          _parcel_length_in: number
          _parcel_weight_lb: number
          _parcel_width_in: number
          _postal_code: string
          _price_cents: number
          _public_media_paths: string[]
          _region: string
          _seller_note: string
          _title: string
          _vehicle?: Json
        }
        Returns: string
      }
      create_listing_inquiry: {
        Args: { _listing_id: string; _message: string }
        Returns: string
      }
      create_sourcing_request: {
        Args: {
          _buyer_note?: string
          _max_budget_cents?: number
          _media_paths?: string[]
          _needed_by?: string
          _target_location_id?: string
          _variant_id: string
        }
        Returns: string
      }
      current_shopping_alert_price: {
        Args: { _listing: string }
        Returns: number
      }
      dealer_inventory_vehicle_key: {
        Args: { _source: string; _source_key: string; _vin: string }
        Returns: string
      }
      dealer_onboarding_owner: {
        Args: { _actor: string; _email: string }
        Returns: string
      }
      delete_seller_review: { Args: { _seller_id: string }; Returns: undefined }
      dispatch_review_email_worker: {
        Args: Record<PropertyKey, never>
        Returns: undefined
      }
      editorial_performance: { Args: { _days?: number }; Returns: Json }
      effective_fee_schedule: {
        Args: { _currency: string; _resort_id?: string }
        Returns: {
          active: boolean
          buyer_fee_bps: number
          created_at: string
          created_by: string | null
          currency: string
          effective_end: string | null
          effective_start: string
          id: string
          label: string
          minimum_fee_cents: number
          resort_id: string | null
          seller_fee_bps: number
        }
        SetofOptions: {
          from: "*"
          to: "fee_schedules"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      enforce_rate_limit: {
        Args: { _action: string; _max: number; _window: string }
        Returns: undefined
      }
      expire_shopper_availability: {
        Args: Record<PropertyKey, never>
        Returns: number
      }
      expire_sourcing_balance_checkout: {
        Args: { _session_id: string }
        Returns: undefined
      }
      fail_listing_offer_checkout: {
        Args: { _attempt: string; _offer_id: string }
        Returns: undefined
      }
      fail_photo_migration_item: {
        Args: {
          _actor: string
          _lease: string
          _ordinal: number
          _reason: string
          _run: string
        }
        Returns: undefined
      }
      finalize_dispute_stripe_refund: {
        Args: {
          _admin_id: string
          _dispute_id: string
          _note?: string
          _payout_reversal?: string
          _refunds: Json
        }
        Returns: undefined
      }
      finalize_sourcing_balance_payment: {
        Args: {
          _amount_cents: number
          _charge: string
          _checkout_session: string
          _order_id: string
          _payment_intent: string
          _tax_cents?: number
        }
        Returns: string
      }
      finalize_sourcing_refund: {
        Args: {
          _amount_cents: number
          _order_id: string
          _refund_reference: string
        }
        Returns: undefined
      }
      finalize_sourcing_tip: {
        Args: {
          _amount_cents: number
          _checkout_session: string
          _order_id: string
          _payment_intent: string
          _transfer: string
        }
        Returns: undefined
      }
      finalize_stripe_offer_authorization: {
        Args: {
          _address: Json
          _amount_total: number
          _authorization_expires_at: string
          _charge: string
          _checkout_session: string
          _offer_id: string
          _payment_intent: string
          _shipping_cents: number
          _shipping_rate: Json
          _tax_cents: number
        }
        Returns: undefined
      }
      finalize_stripe_order_payment: {
        Args: {
          _amount_total: number
          _charge: string
          _checkout_session: string
          _offer_id?: string
          _order_id: string
          _payment_intent: string
          _payment_status: string
          _tax_cents: number
        }
        Returns: undefined
      }
      finish_photo_migration_item: {
        Args: {
          _actor: string
          _downloaded: number
          _lease: string
          _ordinal: number
          _run: string
        }
        Returns: undefined
      }
      finish_seller_claim: {
        Args: {
          _accept_terms: boolean
          _claimant: string
          _sync: boolean
          _transfer: string
        }
        Returns: undefined
      }
      flag_seller_review: {
        Args: { _reason?: string; _review_id: string }
        Returns: undefined
      }
      get_my_profile: {
        Args: Record<PropertyKey, never>
        Returns: {
          avatar_url: string
          created_at: string
          display_name: string
          home_resort_code: string
          onboarded_at: string
          primary_intent: string
        }[]
      }
      has_authorized_dealer_website_inventory: {
        Args: { _dealer: string }
        Returns: boolean
      }
      has_role: {
        Args: {
          _role: Database["public"]["Enums"]["app_role"]
          _user_id: string
        }
        Returns: boolean
      }
      homepage_merchandise_previews: {
        Args: { p_per_scope?: number }
        Returns: {
          first_seen_at: string
          id: string
          product: Json
          source_refreshed_at: string
        }[]
      }
      homepage_service_previews: {
        Args: { p_per_trade?: number; p_trades: string[] }
        Returns: {
          address: string | null
          category_labels: string[]
          city: string
          claimed_at: string | null
          claimed_by: string | null
          email: string | null
          enriched_at: string | null
          enrichment: Json | null
          facebook_id: string | null
          hidden: boolean
          id: string
          imported_at: string
          instagram: string | null
          latitude: number | null
          longitude: number | null
          name: string
          phone: string | null
          phone_digits: string | null
          postcode: string | null
          priority: number
          source_refreshed_at: string | null
          state: string
          trade: string
          trades: string[]
          updated_at: string
          website: string | null
        }[]
        SetofOptions: {
          from: "*"
          to: "service_directory"
          isOneToOne: false
          isSetofReturn: true
        }
      }
      import_listing_description: {
        Args: { _description: string; _title: string }
        Returns: string
      }
      is_staff: { Args: { _user_id: string }; Returns: boolean }
      is_trusted_operation: {
        Args: Record<PropertyKey, never>
        Returns: boolean
      }
      keep_bluebird_import_version: {
        Args: { _actor: string; _item: string }
        Returns: undefined
      }
      lease_photo_migration_item: {
        Args: {
          _actor: string
          _digest: string
          _expires: string
          _lease: string
          _max_bytes: number
          _max_groups: number
          _retry?: boolean
          _run: string
        }
        Returns: Json
      }
      lease_private_photo_upload: {
        Args: { _id: string; _user: string }
        Returns: Json
      }
      make_listing_offer: {
        Args: { _amount_cents: number; _ask_id: string }
        Returns: string
      }
      managed_seller_public_status:
        | { Args: { _user: string }; Returns: Json }
        | { Args: { _listing: string; _user: string }; Returns: Json }
      mark_ask_sold: { Args: { _ask_id: string }; Returns: undefined }
      mark_conversation_read: {
        Args: { _conversation_id: string }
        Returns: undefined
      }
      mark_notifications_read: { Args: { _ids?: string[] }; Returns: number }
      marketplace_validation_counts: {
        Args: { p_names: string[]; p_since: string; p_until: string }
        Returns: {
          bucket: string
          name: string
          total: number
        }[]
      }
      member_performance: { Args: { _user_id: string }; Returns: Json }
      mobile_accept_terms: {
        Args: { _shopping_alerts: boolean; _user: string; _version: string }
        Returns: undefined
      }
      mobile_clear_shopping_history: {
        Args: { _subject: string; _user: string }
        Returns: undefined
      }
      mobile_commit_attachment: {
        Args: {
          _body: string
          _content_type: string
          _conversation: string
          _path: string
          _request: string
          _size: number
        }
        Returns: Json
      }
      mobile_commit_job_application: {
        Args: {
          _cover_letter?: string
          _listing: string
          _request: string
          _resume_path: string
        }
        Returns: Json
      }
      mobile_commit_listing: {
        Args: { _input: Json; _request: string }
        Returns: Json
      }
      mobile_commit_message: {
        Args: {
          _body: string
          _operation: string
          _request: string
          _target: string
        }
        Returns: Json
      }
      mobile_commit_saved_search: {
        Args: {
          _input: Json
          _operation: string
          _request: string
          _target: string
        }
        Returns: Json
      }
      mobile_listing_editor_snapshot: {
        Args: { _listing: string }
        Returns: Json
      }
      mobile_listing_management_capabilities: {
        Args: Record<PropertyKey, never>
        Returns: Json
      }
      mobile_listing_scope_allowed: {
        Args: { _category: string; _description: string; _title: string }
        Returns: boolean
      }
      mobile_listing_snapshot_internal: {
        Args: { _actor: string; _listing: string }
        Returns: Json
      }
      mobile_lock_listing_actor: {
        Args: Record<PropertyKey, never>
        Returns: string
      }
      mobile_manage_listing: {
        Args: {
          _action: string
          _expected: string
          _input?: Json
          _listing: string
          _request: string
        }
        Returns: Json
      }
      mobile_messaging_capabilities: {
        Args: Record<PropertyKey, never>
        Returns: Json
      }
      mobile_register_device: {
        Args: { _platform: string; _token: string; _user: string }
        Returns: undefined
      }
      mobile_request_deletion: { Args: { _user: string }; Returns: undefined }
      mobile_set_personalization: {
        Args: { _allowed: boolean; _subject: string; _user: string }
        Returns: undefined
      }
      mobile_start_dealer_conversation: {
        Args: { _body: string; _dealer: string; _request: string }
        Returns: Json
      }
      my_dealer_inventory: { Args: Record<PropertyKey, never>; Returns: Json }
      next_managed_seller_username: {
        Args: Record<PropertyKey, never>
        Returns: string
      }
      notify_member: {
        Args: {
          _body: string
          _kind: string
          _order_id?: string
          _title: string
          _user_id: string
        }
        Returns: undefined
      }
      open_dispute: {
        Args: { _order_id: string; _reason: string }
        Returns: string
      }
      order_evidence_file: { Args: { _evidence_id: string }; Returns: string }
      order_funding_committed: { Args: { _order_id: string }; Returns: boolean }
      order_payment_captured: { Args: { _order_id: string }; Returns: boolean }
      pending_requested_shopping_inbox: {
        Args: { _after: string }
        Returns: {
          id: string
          user_id: string
        }[]
      }
      photo_source_cleanup_targets: { Args: { _targets: Json }; Returns: Json }
      pilot_feature_enabled: { Args: { _feature: string }; Returns: boolean }
      place_ask: {
        Args: {
          _acquired_location_id?: string
          _evidence_paths: string[]
          _item_condition: Database["public"]["Enums"]["item_condition"]
          _price_cents: number
          _seller_note?: string
          _variant_id: string
        }
        Returns: string
      }
      place_ask_v2: {
        Args: {
          _evidence_paths: string[]
          _item_condition: Database["public"]["Enums"]["item_condition"]
          _parcel_height_in?: number
          _parcel_length_in?: number
          _parcel_weight_lb?: number
          _parcel_width_in?: number
          _price_cents: number
          _public_media_paths: string[]
          _seller_note?: string
          _variant_id: string
        }
        Returns: string
      }
      place_bid: {
        Args: { _price_cents: number; _variant_id: string }
        Returns: string
      }
      place_sourcing_ask: {
        Args: {
          _fulfillment_window_days: number
          _price_cents: number
          _seller_note?: string
          _variant_id: string
        }
        Returns: string
      }
      prepare_photo_migration: {
        Args: {
          _actor: string
          _captured: string
          _digest: string
          _groups: Json
          _id: string
          _project: string
        }
        Returns: string
      }
      prepare_seller_claim: {
        Args: { _claimant: string; _hash: string }
        Returns: Json
      }
      prepare_sourcing_balance_checkout: {
        Args: {
          _attempt: number
          _buyer_id: string
          _checkout_id: string
          _order_id: string
          _params: Json
        }
        Returns: Json
      }
      prepare_stripe_listing_offer: {
        Args: { _amount_cents: number; _ask_id: string }
        Returns: string
      }
      private_photo_exists: {
        Args: { _bucket: string; _path: string }
        Returns: boolean
      }
      protect_account_access_boundaries: {
        Args: Record<PropertyKey, never>
        Returns: Json
      }
      public_shopper_profile: { Args: { _slug: string }; Returns: Json }
      queue_requested_listing_alerts: {
        Args: Record<PropertyKey, never>
        Returns: number
      }
      quotes_for_my_requests: {
        Args: Record<PropertyKey, never>
        Returns: {
          availability_note: string
          buyer_fee_estimate_cents: number
          created_at: string
          currency: string
          delivered_estimate_cents: number
          expires_at: string
          fulfillment_window_days: number
          matched_order_id: string
          merch_cost_cents: number
          quote_id: string
          request_id: string
          shipping_estimate_cents: number
          shopper_comp_cents: number
          status: Database["public"]["Enums"]["shopper_quote_status"]
        }[]
      }
      rank_native_browse_ids: { Args: { p_limit: number }; Returns: Json }
      read_managed_import_inbox: {
        Args: { _actor: string; _legacy?: boolean; _thread?: string }
        Returns: Json
      }
      read_published_dealer_inventory:
        | {
            Args: {
              _dealer_slug?: string
              _full_photos?: boolean
              _record_id?: string
            }
            Returns: Json
          }
        | {
            Args: {
              _dealer_slug: string
              _full_photos: boolean
              _record_id: string
              _rv_specs: boolean
            }
            Returns: Json
          }
      reconcile_dealer_inventory_records: {
        Args: { _records: Json; _run_id: string; _source_id: string }
        Returns: Json
      }
      record_classified_listing_impressions: {
        Args: { _listing_ids: string[] }
        Returns: undefined
      }
      record_classified_listing_view: {
        Args: { _listing_id: string }
        Returns: undefined
      }
      record_duplicate_sourcing_balance_refund: {
        Args: {
          _amount_cents: number
          _checkout_session: string
          _order_id: string
          _payment_intent: string
          _refund_id: string
        }
        Returns: undefined
      }
      record_listing_view: {
        Args: { _listing_id: string; _visitor_hash: string }
        Returns: number
      }
      record_private_photo: { Args: { _receipt: Json }; Returns: undefined }
      record_provider_shipment: {
        Args: {
          _carrier: string
          _label_url: string
          _order_id: string
          _provider: string
          _provider_reference: string
          _rate_cents: number
          _service_level: string
          _tracking_number: string
          _tracking_url: string
        }
        Returns: undefined
      }
      record_purchase_evidence: {
        Args: {
          _item_photo_path: string
          _order_id: string
          _receipt_amount_cents: number
          _receipt_path: string
        }
        Returns: undefined
      }
      record_shipment: {
        Args: { _carrier: string; _order_id: string; _tracking_number: string }
        Returns: undefined
      }
      record_shopping_email_feedback: {
        Args: {
          _kind: string
          _provider_id: string
          _receipt_id: string
          _tagged_delivery: string
        }
        Returns: undefined
      }
      record_sourcing_balance_checkout: {
        Args: {
          _attempt: number
          _buyer_id: string
          _checkout_id: string
          _expires_at: string
          _order_id: string
          _session_id: string
        }
        Returns: undefined
      }
      recover_requested_price_alerts: {
        Args: Record<PropertyKey, never>
        Returns: undefined
      }
      register_managed_import_seller: {
        Args: {
          _actor: string
          _candidate: string
          _linked?: boolean
          _name: string
          _profile: string
        }
        Returns: {
          authorized_at: string
          claimed_at: string | null
          created_at: string
          dealer_source_id: string | null
          display_name: string
          id: string
          imported_by: string
          original_user_id: string
          owner_user_id: string
          public_username: string
          required_claimant_id: string | null
          source_profile_url: string
          sync_enabled: boolean
        }
        SetofOptions: {
          from: "*"
          to: "managed_import_sellers"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      release_authorized_offer_capture_reservation: {
        Args: {
          _authorization_still_valid: boolean
          _note: string
          _offer_id: string
          _order_id: string
          _payment_status: string
        }
        Returns: undefined
      }
      release_dealer_inventory_source: {
        Args: { _lease_token: string; _source_id: string }
        Returns: undefined
      }
      release_expired_reservations: {
        Args: Record<PropertyKey, never>
        Returns: number
      }
      release_sourcing_checkout_order: {
        Args: { _note?: string; _order_id: string }
        Returns: undefined
      }
      release_stripe_checkout_order: {
        Args: { _note: string; _order_id: string }
        Returns: undefined
      }
      relist_ask: { Args: { _ask_id: string }; Returns: undefined }
      replace_listing_media: {
        Args: { _ask_id: string; _paths: string[] }
        Returns: undefined
      }
      reply_managed_import_conversation: {
        Args: { _actor: string; _body: string; _conversation: string }
        Returns: string
      }
      reply_managed_import_inquiry: {
        Args: { _actor: string; _body: string; _inquiry: string }
        Returns: string
      }
      report_conversation: {
        Args: { _conversation_id: string; _reason: string }
        Returns: string
      }
      report_dealer_inventory_details: {
        Args: { _details: string; _record_id: string }
        Returns: Json
      }
      report_sighting: {
        Args: {
          _availability: Database["public"]["Enums"]["sighting_availability"]
          _location_id: string
          _note?: string
          _price_cents?: number
          _seen_at?: string
          _variant_id: string
        }
        Returns: string
      }
      request_exact_ask: { Args: { _ask_id: string }; Returns: string }
      request_sourcing_ask: { Args: { _ask_id: string }; Returns: string }
      require_photo_migration_admin: {
        Args: { _actor: string }
        Returns: undefined
      }
      reservation_window: { Args: Record<PropertyKey, never>; Returns: string }
      reserve_adzuna_search: { Args: { p_query_key: string }; Returns: Json }
      reserve_authorized_offer_for_capture: {
        Args: { _offer_id: string; _seller_id: string }
        Returns: Json
      }
      reserve_avantlink_merchandise_page: {
        Args: { p_scope_key: string }
        Returns: Json
      }
      reserve_editorial_refresh: {
        Args: { _force?: boolean; _source_id: string }
        Returns: string
      }
      reserve_exact_ask_for_stripe: {
        Args: {
          _ask_id: string
          _buyer_id: string
          _merchandise_cents: number
          _offer_id?: string
          _shipping_address: Json
          _shipping_cents: number
          _shipping_rate: Json
        }
        Returns: string
      }
      reserve_marketcheck_call: {
        Args: { p_cache_key: string; p_monthly_limit?: number }
        Returns: Json
      }
      reserve_mashvisor_search: { Args: { p_query_key: string }; Returns: Json }
      reserve_openwebninja_account_call: {
        Args: { p_account: string; p_cache_key: string; p_provider: string }
        Returns: Json
      }
      reserve_openwebninja_call: {
        Args: { p_cache_key: string }
        Returns: Json
      }
      reserve_openwebninja_home_call: {
        Args: {
          p_account: string
          p_accounts: string[]
          p_cache_key: string
          p_provider: string
          p_reserved_searches: number
        }
        Returns: Json
      }
      reserve_openwebninja_provider_call: {
        Args: { p_cache_key: string; p_provider: string }
        Returns: Json
      }
      reserve_photo_migration_download: {
        Args: {
          _actor: string
          _bytes: number
          _digest: string
          _expires: string
          _lease: string
          _max_bytes: number
          _ordinal: number
          _run: string
        }
        Returns: undefined
      }
      reserve_photo_migration_preview: {
        Args: {
          _actor: string
          _digest: string
          _expires: string
          _max_bytes: number
          _max_groups: number
          _run: string
        }
        Returns: Json
      }
      reserve_private_photo_bytes: {
        Args: { _actor?: string; _bytes: number; _id: string }
        Returns: undefined
      }
      reserve_rescuegroups_call: {
        Args: { p_cache_key: string; p_daily_limit?: number }
        Returns: Json
      }
      reserve_service_business_credits: {
        Args: {
          p_directory_id: string
          p_request_key: string
          p_requested_businesses?: number
        }
        Returns: Json
      }
      reserve_service_enrichment: {
        Args: { p_directory_id: string }
        Returns: boolean
      }
      reserve_shipping_label_purchase: {
        Args: { _quote_id: string; _rate_cents: number; _rate_id: string }
        Returns: Json
      }
      reserve_sourcing_order_for_stripe: {
        Args: {
          _buyer_id: string
          _max_purchase_cents: number
          _option_ref: string
          _shipping_address: Json
          _shipping_cents: number
          _shipping_rate: Json
          _variant_id: string
        }
        Returns: string
      }
      reserve_vehicle_valuation_call: {
        Args: {
          _key: string
          _lifetime_limit: number
          _monthly_limit: number
          _provider: string
        }
        Returns: Json
      }
      respond_to_listing_offer: {
        Args: { _action: string; _counter_cents?: number; _offer_id: string }
        Returns: string
      }
      respond_to_sighting: {
        Args: { _kind: string; _sighting_id: string }
        Returns: undefined
      }
      restore_held_facebook_photos: {
        Args: {
          _actor: string
          _item: string
          _paths: string[]
          _price: number
          _source_url: string
          _title: string
        }
        Returns: undefined
      }
      retain_shopping_data: {
        Args: Record<PropertyKey, never>
        Returns: undefined
      }
      retry_account_deletion: {
        Args: { _code: string; _id: string; _lease: string; _phase: string }
        Returns: boolean
      }
      review_shopper_application: {
        Args: { _application_id: string; _approve: boolean; _note?: string }
        Returns: undefined
      }
      review_shopping_ranking: {
        Args: { _expected_version: string; _week: string }
        Returns: Json
      }
      rotate_seller_claim: {
        Args: {
          _actor: string
          _hash: string
          _revoke?: boolean
          _seller: string
        }
        Returns: string
      }
      save_seller_profile: {
        Args: {
          _accept_terms: boolean
          _bio: string
          _default_handling_days: number
          _default_shipping_method: string
          _ship_from_city: string
          _ship_from_country: string
          _ship_from_line1: string
          _ship_from_line2: string
          _ship_from_name: string
          _ship_from_phone: string
          _ship_from_postal_code: string
          _ship_from_region: string
          _slug: string
        }
        Returns: undefined
      }
      save_shopper_public_profile: {
        Args: {
          _avatar_url?: string
          _bio?: string
          _display_name: string
          _public_location?: string
          _slug: string
        }
        Returns: undefined
      }
      save_shopper_service_profile:
        | {
            Args: {
              _flat_fee_cents: number
              _location_ids?: string[]
              _max_active_orders: number
              _offer_across_catalog: boolean
              _park_ids?: string[]
              _purchase_window_days: number
              _resort_ids?: string[]
            }
            Returns: string
          }
        | {
            Args: {
              _bio?: string
              _flat_fee_cents: number
              _location_ids?: string[]
              _max_active_orders: number
              _offer_across_catalog: boolean
              _park_ids?: string[]
              _purchase_window_days: number
              _resort_ids?: string[]
            }
            Returns: string
          }
      save_shopper_shipping: { Args: { _shipping: Json }; Returns: undefined }
      sell_now: { Args: { _variant_id: string }; Returns: string }
      send_conversation_message: {
        Args: { _body: string; _conversation_id: string }
        Returns: string
      }
      send_conversation_message_with_attachment: {
        Args: {
          _attachment_content_type: string
          _attachment_path: string
          _attachment_size: number
          _body: string
          _conversation_id: string
        }
        Returns: string
      }
      service_directory_nearby: {
        Args: {
          p_lat: number
          p_limit?: number
          p_lon: number
          p_miles: number
          p_offset?: number
          p_q?: string
          p_trade?: string
        }
        Returns: {
          id: string
          total: number
        }[]
      }
      service_directory_trade_counts: {
        Args: Record<PropertyKey, never>
        Returns: {
          n: number
          trade: string
        }[]
      }
      set_dealer_inventory_visibility: {
        Args: { _reason?: string; _record_id: string; _visibility: string }
        Returns: Json
      }
      set_import_source_archived: {
        Args: { _actor: string; _archived: boolean; _profile: string }
        Returns: undefined
      }
      set_import_sync: {
        Args: { _enabled: boolean; _seller: string; _user: string }
        Returns: undefined
      }
      set_shopper_availability: {
        Args: { _available: boolean; _hours?: number }
        Returns: string
      }
      set_shopping_account: {
        Args: {
          accept_terms: boolean
          alerts: boolean
          member_id: string
          policy: string
        }
        Returns: undefined
      }
      set_shopping_marketing_preferences: {
        Args: { member_id: string; preferences: Json }
        Returns: undefined
      }
      set_shopping_privacy: {
        Args: {
          advertise: boolean
          member_id: string
          personalize: boolean
          policy: string
          subject_key: string
        }
        Returns: undefined
      }
      settle_service_business_credits: {
        Args: {
          p_actual_businesses: number
          p_reservation_id: number
          p_response_payload?: Json
        }
        Returns: boolean
      }
      shopper_active_assignment_count: {
        Args: { _shopper_id: string }
        Returns: number
      }
      shopper_application_document: {
        Args: { _application_id: string }
        Returns: string
      }
      shopper_confirm_purchase: {
        Args: {
          _actual_cost_cents: number
          _order_id: string
          _receipt_path: string
        }
        Returns: Json
      }
      shopper_mark_unavailable: {
        Args: { _note?: string; _order_id: string }
        Returns: undefined
      }
      shopper_start_shopping: {
        Args: { _order_id: string }
        Returns: undefined
      }
      shopping_attributed_connections: {
        Args: Record<PropertyKey, never>
        Returns: {
          impression_id: string
          inquiry_id: string
          seller_replied: boolean
        }[]
      }
      shopping_embedding_candidates: {
        Args: { batch_size?: number }
        Returns: {
          card: Json
          content_hash: string
          listing_id: string
        }[]
      }
      shopping_foundation_report: {
        Args: Record<PropertyKey, never>
        Returns: Json
      }
      shopping_marketing_priority: {
        Args: { kind: string; payload: Json }
        Returns: number
      }
      shopping_ranking_review_ready: {
        Args: Record<PropertyKey, never>
        Returns: boolean
      }
      shopping_report: { Args: Record<PropertyKey, never>; Returns: Json }
      shopping_saved_interests: {
        Args: { member_id: string }
        Returns: {
          listing_id: string
          saved_at: string
        }[]
      }
      shopping_training_rows: {
        Args: Record<PropertyKey, never>
        Returns: {
          contact: boolean
          context: Json
          listing: string
          session: string
          subject: string
        }[]
      }
      shopping_visual_candidates: {
        Args: { seed_ids: string[] }
        Returns: {
          card: Json
          listing_id: string
          seed_id: string
          similarity: number
        }[]
      }
      sourcing_board: {
        Args: Record<PropertyKey, never>
        Returns: {
          buyer_note: string
          created_at: string
          currency: string
          expires_at: string
          max_budget_cents: number
          media_count: number
          my_quote_id: string
          needed_by: string
          product_name: string
          product_slug: string
          quote_count: number
          request_id: string
          variant_color: string
          variant_edition: string
          variant_id: string
          variant_size: string
        }[]
      }
      sourcing_option_shipment_context: {
        Args: { _option_ref: string; _variant_id: string }
        Returns: Json
      }
      sourcing_options: {
        Args: { _variant_id: string }
        Returns: {
          available_until: string
          avatar_url: string
          avg_rating: number
          cancelled_orders: number
          capacity_remaining: number
          completed_orders: number
          coverage_label: string
          currency: string
          estimated_buyer_total_cents: number
          fee_cents: number
          is_live_now: boolean
          is_priceable: boolean
          option_ref: string
          profile_slug: string
          purchase_window_days: number
          reference_confidence: string
          reference_location: string
          reference_observed_at: string
          reference_price_cents: number
          review_count: number
          satisfaction_pct: number
          shopper_label: string
        }[]
      }
      sourcing_request_media: {
        Args: { _caller: string; _request_id: string }
        Returns: {
          caption: string
          media_id: string
          sort_position: number
          storage_path: string
        }[]
      }
      start_conversation: {
        Args: { _body: string; _listing_id: string }
        Returns: string
      }
      start_dealer_conversation: {
        Args: { _body: string; _dealer_id: string; _record_id: string }
        Returns: string
      }
      start_sourcing_purchase: {
        Args: {
          _max_purchase_cents: number
          _option_ref: string
          _variant_id: string
        }
        Returns: string
      }
      submit_job_application: {
        Args: {
          _cover_letter?: string
          _listing_id: string
          _resume_path: string
        }
        Returns: string
      }
      submit_missing_product_listing: {
        Args: {
          _brand_text: string
          _category_id: string
          _collection_text: string
          _evidence_paths: string[]
          _item_condition: Database["public"]["Enums"]["item_condition"]
          _name: string
          _parcel_height_in: number
          _parcel_length_in: number
          _parcel_weight_lb: number
          _parcel_width_in: number
          _price_cents: number
          _proposed_variations: string
          _public_media_paths: string[]
          _release_notes: string
          _resort_codes: string[]
          _seller_note: string
        }
        Returns: string
      }
      submit_order_review: {
        Args: { _comment?: string; _order_id: string; _rating: number }
        Returns: string
      }
      submit_product_suggestion: {
        Args: {
          _brand_text?: string
          _category_id?: string
          _collection_text?: string
          _name: string
          _proposed_variations?: string
          _release_notes?: string
          _resort_codes?: string[]
        }
        Returns: string
      }
      submit_seller_review: {
        Args: { _comment?: string; _rating: number; _seller_id: string }
        Returns: string
      }
      submit_shopper_quote: {
        Args: {
          _availability_note?: string
          _fulfillment_window_days: number
          _merch_cost_cents: number
          _request_id: string
          _shipping_estimate_cents: number
          _shopper_comp_cents: number
          _valid_for_days?: number
        }
        Returns: string
      }
      suppress_account_deletion: { Args: { _user: string }; Returns: undefined }
      suppressed_dealer_listing_ids: {
        Args: { _ids: string[] }
        Returns: string[]
      }
      sync_dealer_website_listing: {
        Args: { _listing: string }
        Returns: undefined
      }
      touch_dealer_inventory_source: {
        Args: { _error?: string; _ok: boolean; _source_id: string }
        Returns: undefined
      }
      traffic_report_event_page: {
        Args: {
          p_after_at?: string
          p_after_id?: string
          p_limit: number
          p_names: string[]
          p_since: string
          p_until: string
        }
        Returns: Json
      }
      traffic_report_staff_exclusions: {
        Args: { p_staff_ids: string[]; p_until: string }
        Returns: Json
      }
      update_ask: {
        Args: {
          _ask_id: string
          _item_condition: Database["public"]["Enums"]["item_condition"]
          _parcel_height_in: number
          _parcel_length_in: number
          _parcel_weight_lb: number
          _parcel_width_in: number
          _price_cents: number
          _seller_note: string
        }
        Returns: undefined
      }
      update_classified_listing:
        | {
            Args: {
              _category_id: string
              _city: string
              _description: string
              _fulfillment_mode: string
              _item_condition: Database["public"]["Enums"]["item_condition"]
              _listing_id: string
              _parcel_height_in: number
              _parcel_length_in: number
              _parcel_weight_lb: number
              _parcel_width_in: number
              _postal_code: string
              _price_cents: number
              _region: string
              _seller_note: string
              _state: string
              _title: string
              _vehicle?: Json
            }
            Returns: undefined
          }
        | {
            Args: {
              _category_id: string
              _city: string
              _description: string
              _fulfillment_mode: string
              _home: Json
              _item_condition: Database["public"]["Enums"]["item_condition"]
              _job: Json
              _listing_id: string
              _parcel_height_in: number
              _parcel_length_in: number
              _parcel_weight_lb: number
              _parcel_width_in: number
              _postal_code: string
              _price_cents: number
              _region: string
              _seller_note: string
              _service: Json
              _state: string
              _title: string
              _vehicle: Json
            }
            Returns: undefined
          }
        | {
            Args: {
              _category_id: string
              _city: string
              _description: string
              _fulfillment_mode: string
              _home: Json
              _item_condition: Database["public"]["Enums"]["item_condition"]
              _job: Json
              _listing_id: string
              _parcel_height_in: number
              _parcel_length_in: number
              _parcel_weight_lb: number
              _parcel_width_in: number
              _pet: Json
              _postal_code: string
              _price_cents: number
              _region: string
              _seller_note: string
              _service: Json
              _state: string
              _title: string
              _vehicle: Json
            }
            Returns: undefined
          }
      update_free_pet_listing: {
        Args: {
          _category_id: string
          _city: string
          _description: string
          _fulfillment_mode: string
          _home: Json
          _item_condition: Database["public"]["Enums"]["item_condition"]
          _job: Json
          _listing_id: string
          _parcel_height_in: number
          _parcel_length_in: number
          _parcel_weight_lb: number
          _parcel_width_in: number
          _pet: Json
          _postal_code: string
          _price_cents: number
          _region: string
          _seller_note: string
          _service: Json
          _state: string
          _title: string
          _vehicle: Json
        }
        Returns: undefined
      }
      update_job_application_status: {
        Args: { _application_id: string; _status: string }
        Returns: undefined
      }
      variant_price_reference: {
        Args: { _variant_id: string }
        Returns: {
          confidence: string
          is_priceable: boolean
          location_label: string
          observation_count: number
          observed_at: string
          price_cents: number
        }[]
      }
      variant_watch_baseline: { Args: { _variant_id: string }; Returns: number }
      verified_sale_eligibility: { Args: { _order_id: string }; Returns: Json }
      withdraw_shopper_quote: {
        Args: { _quote_id: string }
        Returns: undefined
      }
      write_shopping_listing_alert: {
        Args: {
          _email: boolean
          _enabled: boolean
          _kind: string
          _listing: string
          _previous: string
          _remind_at: string
          _revision: string
          _target: number
          _title: string
          _user: string
        }
        Returns: boolean
      }
    }
    Enums: {
      app_role: "user" | "shopper" | "moderator" | "admin"
      dispute_status:
        | "open"
        | "under_review"
        | "resolved_buyer"
        | "resolved_seller"
        | "withdrawn"
      item_condition:
        | "new_with_tags"
        | "new_without_tags"
        | "used_excellent"
        | "used_good"
        | "not_applicable"
      listing_event_type:
        | "created"
        | "price_changed"
        | "cancelled"
        | "expired"
        | "matched"
        | "released"
        | "evidence_added"
      listing_offer_status:
        | "pending"
        | "countered"
        | "accepted"
        | "declined"
        | "withdrawn"
        | "expired"
      listing_status: "active" | "matched" | "cancelled" | "expired"
      location_granularity: "store" | "district" | "park"
      match_status: "active" | "released" | "completed" | "cancelled"
      member_intent: "buying" | "selling" | "shopping_in_park" | "browsing"
      order_evidence_kind:
        | "purchase_receipt"
        | "item_photo"
        | "delivery_proof"
        | "dispute_evidence"
      order_origin:
        | "buy_now"
        | "sell_now"
        | "sourcing_quote"
        | "admin_validation"
        | "sourcing_ask"
        | "sourcing_shopper"
      order_status:
        | "inquiry"
        | "awaiting_payment"
        | "paid"
        | "sourcing"
        | "ready_to_ship"
        | "shipped"
        | "delivered"
        | "completed"
        | "cancelled"
        | "refunded"
        | "disputed"
        | "awaiting_authorization"
        | "authorized"
        | "shopper_assigned"
        | "purchase_confirmed"
        | "unavailable"
        | "payment_captured"
      park_kind: "park" | "district"
      payment_record_kind: "authorization" | "capture" | "payment" | "refund"
      payment_record_status: "succeeded" | "pending" | "failed" | "voided"
      payout_status:
        | "pending"
        | "processing"
        | "completed"
        | "failed"
        | "reversed"
      price_evidence_source:
        | "member_report"
        | "approved_shopper"
        | "receipt_verified"
        | "admin_verified"
      product_image_kind: "canonical" | "seller_evidence"
      product_status:
        | "draft"
        | "pending_review"
        | "published"
        | "rejected"
        | "archived"
      release_type:
        | "open_edition"
        | "limited_edition"
        | "seasonal"
        | "event_exclusive"
        | "annual_passholder"
        | "unknown"
        | "limited_release"
      shipment_status:
        | "pending"
        | "label_created"
        | "shipped"
        | "in_transit"
        | "delivered"
        | "exception"
      shopper_application_status:
        | "submitted"
        | "in_review"
        | "approved"
        | "rejected"
      shopper_quote_status:
        | "submitted"
        | "accepted"
        | "declined"
        | "expired"
        | "withdrawn"
      sighting_availability: "in_stock" | "limited" | "sold_out"
      sourcing_assignment_status:
        | "assigned"
        | "purchase_confirmed"
        | "unavailable"
        | "completed"
        | "cancelled"
      sourcing_request_status:
        | "open"
        | "quote_accepted"
        | "cancelled"
        | "expired"
      suggestion_status:
        | "submitted"
        | "in_review"
        | "approved"
        | "rejected"
        | "merged_duplicate"
    }
    CompositeTypes: {
      [_ in never]: never
    }
  }
}

type DatabaseWithoutInternals = Omit<Database, "__InternalSupabase">

type DefaultSchema = DatabaseWithoutInternals[Extract<keyof Database, "public">]

export type Tables<
  DefaultSchemaTableNameOrOptions extends
    | keyof (DefaultSchema["Tables"] & DefaultSchema["Views"])
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
        DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
      DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])[TableName] extends {
      Row: infer R
    }
    ? R
    : never
  : DefaultSchemaTableNameOrOptions extends keyof (DefaultSchema["Tables"] &
        DefaultSchema["Views"])
    ? (DefaultSchema["Tables"] &
        DefaultSchema["Views"])[DefaultSchemaTableNameOrOptions] extends {
        Row: infer R
      }
      ? R
      : never
    : never

export type TablesInsert<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Insert: infer I
    }
    ? I
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Insert: infer I
      }
      ? I
      : never
    : never

export type TablesUpdate<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Update: infer U
    }
    ? U
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Update: infer U
      }
      ? U
      : never
    : never

export type Enums<
  DefaultSchemaEnumNameOrOptions extends
    | keyof DefaultSchema["Enums"]
    | { schema: keyof DatabaseWithoutInternals },
  EnumName extends (DefaultSchemaEnumNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"]
    : never) = never,
> = DefaultSchemaEnumNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"][EnumName]
  : DefaultSchemaEnumNameOrOptions extends keyof DefaultSchema["Enums"]
    ? DefaultSchema["Enums"][DefaultSchemaEnumNameOrOptions]
    : never

export type CompositeTypes<
  PublicCompositeTypeNameOrOptions extends
    | keyof DefaultSchema["CompositeTypes"]
    | { schema: keyof DatabaseWithoutInternals },
  CompositeTypeName extends (PublicCompositeTypeNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"]
    : never) = never,
> = PublicCompositeTypeNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"][CompositeTypeName]
  : PublicCompositeTypeNameOrOptions extends keyof DefaultSchema["CompositeTypes"]
    ? DefaultSchema["CompositeTypes"][PublicCompositeTypeNameOrOptions]
    : never

export const Constants = {
  public: {
    Enums: {
      app_role: ["user", "shopper", "moderator", "admin"],
      dispute_status: [
        "open",
        "under_review",
        "resolved_buyer",
        "resolved_seller",
        "withdrawn",
      ],
      item_condition: [
        "new_with_tags",
        "new_without_tags",
        "used_excellent",
        "used_good",
        "not_applicable",
      ],
      listing_event_type: [
        "created",
        "price_changed",
        "cancelled",
        "expired",
        "matched",
        "released",
        "evidence_added",
      ],
      listing_offer_status: [
        "pending",
        "countered",
        "accepted",
        "declined",
        "withdrawn",
        "expired",
      ],
      listing_status: ["active", "matched", "cancelled", "expired"],
      location_granularity: ["store", "district", "park"],
      match_status: ["active", "released", "completed", "cancelled"],
      member_intent: ["buying", "selling", "shopping_in_park", "browsing"],
      order_evidence_kind: [
        "purchase_receipt",
        "item_photo",
        "delivery_proof",
        "dispute_evidence",
      ],
      order_origin: [
        "buy_now",
        "sell_now",
        "sourcing_quote",
        "admin_validation",
        "sourcing_ask",
        "sourcing_shopper",
      ],
      order_status: [
        "inquiry",
        "awaiting_payment",
        "paid",
        "sourcing",
        "ready_to_ship",
        "shipped",
        "delivered",
        "completed",
        "cancelled",
        "refunded",
        "disputed",
        "awaiting_authorization",
        "authorized",
        "shopper_assigned",
        "purchase_confirmed",
        "unavailable",
        "payment_captured",
      ],
      park_kind: ["park", "district"],
      payment_record_kind: ["authorization", "capture", "payment", "refund"],
      payment_record_status: ["succeeded", "pending", "failed", "voided"],
      payout_status: [
        "pending",
        "processing",
        "completed",
        "failed",
        "reversed",
      ],
      price_evidence_source: [
        "member_report",
        "approved_shopper",
        "receipt_verified",
        "admin_verified",
      ],
      product_image_kind: ["canonical", "seller_evidence"],
      product_status: [
        "draft",
        "pending_review",
        "published",
        "rejected",
        "archived",
      ],
      release_type: [
        "open_edition",
        "limited_edition",
        "seasonal",
        "event_exclusive",
        "annual_passholder",
        "unknown",
        "limited_release",
      ],
      shipment_status: [
        "pending",
        "label_created",
        "shipped",
        "in_transit",
        "delivered",
        "exception",
      ],
      shopper_application_status: [
        "submitted",
        "in_review",
        "approved",
        "rejected",
      ],
      shopper_quote_status: [
        "submitted",
        "accepted",
        "declined",
        "expired",
        "withdrawn",
      ],
      sighting_availability: ["in_stock", "limited", "sold_out"],
      sourcing_assignment_status: [
        "assigned",
        "purchase_confirmed",
        "unavailable",
        "completed",
        "cancelled",
      ],
      sourcing_request_status: [
        "open",
        "quote_accepted",
        "cancelled",
        "expired",
      ],
      suggestion_status: [
        "submitted",
        "in_review",
        "approved",
        "rejected",
        "merged_duplicate",
      ],
    },
  },
} as const
