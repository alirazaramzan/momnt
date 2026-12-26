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
    PostgrestVersion: "14.18"
  }
  graphql_public: {
    Tables: {
      [_ in never]: never
    }
    Views: {
      [_ in never]: never
    }
    Functions: {
      graphql: {
        Args: {
          extensions?: Json
          operationName?: string
          query?: string
          variables?: Json
        }
        Returns: Json
      }
    }
    Enums: {
      [_ in never]: never
    }
    CompositeTypes: {
      [_ in never]: never
    }
  }
  public: {
    Tables: {
      availability: {
        Row: {
          created_at: string
          date: string
          id: string
          photographer_id: string
          status: Database["public"]["Enums"]["availability_status"]
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          date: string
          id?: string
          photographer_id: string
          status?: Database["public"]["Enums"]["availability_status"]
          updated_at?: string
        }
        Update: {
          created_at?: string
          date?: string
          id?: string
          photographer_id?: string
          status?: Database["public"]["Enums"]["availability_status"]
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "availability_photographer_id_fkey"
            columns: ["photographer_id"]
            isOneToOne: false
            referencedRelation: "photographer_profiles"
            referencedColumns: ["profile_id"]
          },
          {
            foreignKeyName: "availability_photographer_id_fkey"
            columns: ["photographer_id"]
            isOneToOne: false
            referencedRelation: "photographer_search_cards"
            referencedColumns: ["id"]
          },
        ]
      }
      bids: {
        Row: {
          created_at: string
          gig_id: string
          id: string
          message: string | null
          package_id: string | null
          photographer_id: string | null
          portfolio_image_ids: string[]
          price: number
          status: Database["public"]["Enums"]["bid_status"]
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          gig_id: string
          id?: string
          message?: string | null
          package_id?: string | null
          photographer_id?: string | null
          portfolio_image_ids?: string[]
          price: number
          status?: Database["public"]["Enums"]["bid_status"]
          updated_at?: string
        }
        Update: {
          created_at?: string
          gig_id?: string
          id?: string
          message?: string | null
          package_id?: string | null
          photographer_id?: string | null
          portfolio_image_ids?: string[]
          price?: number
          status?: Database["public"]["Enums"]["bid_status"]
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "bids_gig_id_fkey"
            columns: ["gig_id"]
            isOneToOne: false
            referencedRelation: "gigs"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "bids_package_id_fkey"
            columns: ["package_id"]
            isOneToOne: false
            referencedRelation: "packages"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "bids_photographer_id_fkey"
            columns: ["photographer_id"]
            isOneToOne: false
            referencedRelation: "photographer_profiles"
            referencedColumns: ["profile_id"]
          },
          {
            foreignKeyName: "bids_photographer_id_fkey"
            columns: ["photographer_id"]
            isOneToOne: false
            referencedRelation: "photographer_search_cards"
            referencedColumns: ["id"]
          },
        ]
      }
      bookings: {
        Row: {
          budget: number | null
          cancellation_reason: string | null
          cancelled_at: string | null
          cancelled_by: string | null
          client_id: string | null
          created_at: string
          deposit_amount: number | null
          duration_hours: number | null
          event_date: string
          event_type: string
          guests: number | null
          id: string
          location: string
          package_id: string | null
          photographer_id: string | null
          price: number | null
          proposal_note: string | null
          proposed_date: string | null
          proposed_package_id: string | null
          requirements: string | null
          source_gig_id: string | null
          start_time: string | null
          status: Database["public"]["Enums"]["booking_status"]
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          budget?: number | null
          cancellation_reason?: string | null
          cancelled_at?: string | null
          cancelled_by?: string | null
          client_id?: string | null
          created_at?: string
          deposit_amount?: number | null
          duration_hours?: number | null
          event_date: string
          event_type: string
          guests?: number | null
          id?: string
          location: string
          package_id?: string | null
          photographer_id?: string | null
          price?: number | null
          proposal_note?: string | null
          proposed_date?: string | null
          proposed_package_id?: string | null
          requirements?: string | null
          source_gig_id?: string | null
          start_time?: string | null
          status?: Database["public"]["Enums"]["booking_status"]
          updated_at?: string
        }
        Update: {
          budget?: number | null
          cancellation_reason?: string | null
          cancelled_at?: string | null
          cancelled_by?: string | null
          client_id?: string | null
          created_at?: string
          deposit_amount?: number | null
          duration_hours?: number | null
          event_date?: string
          event_type?: string
          guests?: number | null
          id?: string
          location?: string
          package_id?: string | null
          photographer_id?: string | null
          price?: number | null
          proposal_note?: string | null
          proposed_date?: string | null
          proposed_package_id?: string | null
          requirements?: string | null
          source_gig_id?: string | null
          start_time?: string | null
          status?: Database["public"]["Enums"]["booking_status"]
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "bookings_cancelled_by_fkey"
            columns: ["cancelled_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "bookings_cancelled_by_fkey"
            columns: ["cancelled_by"]
            isOneToOne: false
            referencedRelation: "profiles_public"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "bookings_client_id_fkey"
            columns: ["client_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "bookings_client_id_fkey"
            columns: ["client_id"]
            isOneToOne: false
            referencedRelation: "profiles_public"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "bookings_package_id_fkey"
            columns: ["package_id"]
            isOneToOne: false
            referencedRelation: "packages"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "bookings_photographer_id_fkey"
            columns: ["photographer_id"]
            isOneToOne: false
            referencedRelation: "photographer_profiles"
            referencedColumns: ["profile_id"]
          },
          {
            foreignKeyName: "bookings_photographer_id_fkey"
            columns: ["photographer_id"]
            isOneToOne: false
            referencedRelation: "photographer_search_cards"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "bookings_proposed_package_id_fkey"
            columns: ["proposed_package_id"]
            isOneToOne: false
            referencedRelation: "packages"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "bookings_source_gig_id_fkey"
            columns: ["source_gig_id"]
            isOneToOne: false
            referencedRelation: "gigs"
            referencedColumns: ["id"]
          },
        ]
      }
      gigs: {
        Row: {
          bid_deadline: string
          budget_max: number | null
          budget_min: number | null
          city: string
          client_id: string | null
          created_at: string
          description: string | null
          event_date: string
          event_type: string
          hours: number | null
          id: string
          reference_images: string[]
          status: Database["public"]["Enums"]["gig_status"]
          title: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          bid_deadline: string
          budget_max?: number | null
          budget_min?: number | null
          city: string
          client_id?: string | null
          created_at?: string
          description?: string | null
          event_date: string
          event_type: string
          hours?: number | null
          id?: string
          reference_images?: string[]
          status?: Database["public"]["Enums"]["gig_status"]
          title: string
          updated_at?: string
        }
        Update: {
          bid_deadline?: string
          budget_max?: number | null
          budget_min?: number | null
          city?: string
          client_id?: string | null
          created_at?: string
          description?: string | null
          event_date?: string
          event_type?: string
          hours?: number | null
          id?: string
          reference_images?: string[]
          status?: Database["public"]["Enums"]["gig_status"]
          title?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "gigs_client_id_fkey"
            columns: ["client_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "gigs_client_id_fkey"
            columns: ["client_id"]
            isOneToOne: false
            referencedRelation: "profiles_public"
            referencedColumns: ["id"]
          },
        ]
      }
      notifications: {
        Row: {
          created_at: string
          id: string
          payload: NonNullable<Json>
          read_at: string | null
          type: string
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          payload?: NonNullable<Json>
          read_at?: string | null
          type: string
          updated_at?: string
          user_id: string
        }
        Update: {
          created_at?: string
          id?: string
          payload?: NonNullable<Json>
          read_at?: string | null
          type?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "notifications_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "notifications_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles_public"
            referencedColumns: ["id"]
          },
        ]
      }
      packages: {
        Row: {
          addons: NonNullable<Json>
          created_at: string
          delivery_days: number
          edited_photos: number
          hours: number
          id: string
          name: string
          num_photographers: number
          photographer_id: string
          price: number
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          addons?: NonNullable<Json>
          created_at?: string
          delivery_days: number
          edited_photos?: number
          hours: number
          id?: string
          name: string
          num_photographers?: number
          photographer_id: string
          price: number
          updated_at?: string
        }
        Update: {
          addons?: NonNullable<Json>
          created_at?: string
          delivery_days?: number
          edited_photos?: number
          hours?: number
          id?: string
          name?: string
          num_photographers?: number
          photographer_id?: string
          price?: number
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "packages_photographer_id_fkey"
            columns: ["photographer_id"]
            isOneToOne: false
            referencedRelation: "photographer_profiles"
            referencedColumns: ["profile_id"]
          },
          {
            foreignKeyName: "packages_photographer_id_fkey"
            columns: ["photographer_id"]
            isOneToOne: false
            referencedRelation: "photographer_search_cards"
            referencedColumns: ["id"]
          },
        ]
      }
      photographer_profiles: {
        Row: {
          bio: string | null
          created_at: string
          is_videographer: boolean
          profile_id: string
          social_links: NonNullable<Json>
          specializations: string[]
          styles: string[]
          updated_at: string
          verification_status: Database["public"]["Enums"]["verification_status"]
          years_experience: number | null
        }
        ComputedFields: never
        Insert: {
          bio?: string | null
          created_at?: string
          is_videographer?: boolean
          profile_id: string
          social_links?: NonNullable<Json>
          specializations?: string[]
          styles?: string[]
          updated_at?: string
          verification_status?: Database["public"]["Enums"]["verification_status"]
          years_experience?: number | null
        }
        Update: {
          bio?: string | null
          created_at?: string
          is_videographer?: boolean
          profile_id?: string
          social_links?: NonNullable<Json>
          specializations?: string[]
          styles?: string[]
          updated_at?: string
          verification_status?: Database["public"]["Enums"]["verification_status"]
          years_experience?: number | null
        }
        Relationships: [
          {
            foreignKeyName: "photographer_profiles_profile_id_fkey"
            columns: ["profile_id"]
            isOneToOne: true
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "photographer_profiles_profile_id_fkey"
            columns: ["profile_id"]
            isOneToOne: true
            referencedRelation: "profiles_public"
            referencedColumns: ["id"]
          },
        ]
      }
      portfolio_images: {
        Row: {
          caption: string | null
          created_at: string
          id: string
          photographer_id: string
          sort_order: number
          storage_path: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          caption?: string | null
          created_at?: string
          id?: string
          photographer_id: string
          sort_order?: number
          storage_path: string
          updated_at?: string
        }
        Update: {
          caption?: string | null
          created_at?: string
          id?: string
          photographer_id?: string
          sort_order?: number
          storage_path?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "portfolio_images_photographer_id_fkey"
            columns: ["photographer_id"]
            isOneToOne: false
            referencedRelation: "photographer_profiles"
            referencedColumns: ["profile_id"]
          },
          {
            foreignKeyName: "portfolio_images_photographer_id_fkey"
            columns: ["photographer_id"]
            isOneToOne: false
            referencedRelation: "photographer_search_cards"
            referencedColumns: ["id"]
          },
        ]
      }
      profiles: {
        Row: {
          avatar_url: string | null
          business_name: string | null
          city: string | null
          created_at: string
          full_name: string | null
          id: string
          phone: string | null
          role: Database["public"]["Enums"]["user_role"]
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          avatar_url?: string | null
          business_name?: string | null
          city?: string | null
          created_at?: string
          full_name?: string | null
          id: string
          phone?: string | null
          role?: Database["public"]["Enums"]["user_role"]
          updated_at?: string
        }
        Update: {
          avatar_url?: string | null
          business_name?: string | null
          city?: string | null
          created_at?: string
          full_name?: string | null
          id?: string
          phone?: string | null
          role?: Database["public"]["Enums"]["user_role"]
          updated_at?: string
        }
        Relationships: []
      }
      reviews: {
        Row: {
          booking_id: string
          comment: string | null
          created_at: string
          id: string
          photographer_id: string | null
          rating: number
          reviewer_id: string | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          booking_id: string
          comment?: string | null
          created_at?: string
          id?: string
          photographer_id?: string | null
          rating: number
          reviewer_id?: string | null
          updated_at?: string
        }
        Update: {
          booking_id?: string
          comment?: string | null
          created_at?: string
          id?: string
          photographer_id?: string | null
          rating?: number
          reviewer_id?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "reviews_booking_id_fkey"
            columns: ["booking_id"]
            isOneToOne: true
            referencedRelation: "bookings"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "reviews_photographer_id_fkey"
            columns: ["photographer_id"]
            isOneToOne: false
            referencedRelation: "photographer_profiles"
            referencedColumns: ["profile_id"]
          },
          {
            foreignKeyName: "reviews_photographer_id_fkey"
            columns: ["photographer_id"]
            isOneToOne: false
            referencedRelation: "photographer_search_cards"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "reviews_reviewer_id_fkey"
            columns: ["reviewer_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "reviews_reviewer_id_fkey"
            columns: ["reviewer_id"]
            isOneToOne: false
            referencedRelation: "profiles_public"
            referencedColumns: ["id"]
          },
        ]
      }
      verification_requests: {
        Row: {
          admin_note: string | null
          cnic_back_path: string | null
          cnic_front_path: string | null
          created_at: string
          decision: string | null
          id: string
          reviewed_at: string | null
          reviewed_by: string | null
          role_requested: Database["public"]["Enums"]["user_role"]
          status: Database["public"]["Enums"]["verification_status"]
          submitted_details: NonNullable<Json>
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          admin_note?: string | null
          cnic_back_path?: string | null
          cnic_front_path?: string | null
          created_at?: string
          decision?: string | null
          id?: string
          reviewed_at?: string | null
          reviewed_by?: string | null
          role_requested: Database["public"]["Enums"]["user_role"]
          status?: Database["public"]["Enums"]["verification_status"]
          submitted_details?: NonNullable<Json>
          updated_at?: string
          user_id: string
        }
        Update: {
          admin_note?: string | null
          cnic_back_path?: string | null
          cnic_front_path?: string | null
          created_at?: string
          decision?: string | null
          id?: string
          reviewed_at?: string | null
          reviewed_by?: string | null
          role_requested?: Database["public"]["Enums"]["user_role"]
          status?: Database["public"]["Enums"]["verification_status"]
          submitted_details?: NonNullable<Json>
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "verification_requests_reviewed_by_fkey"
            columns: ["reviewed_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "verification_requests_reviewed_by_fkey"
            columns: ["reviewed_by"]
            isOneToOne: false
            referencedRelation: "profiles_public"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "verification_requests_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "verification_requests_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles_public"
            referencedColumns: ["id"]
          },
        ]
      }
    }
    Views: {
      photographer_search_cards: {
        Row: {
          avatar_url: string | null
          avg_response_hours: number | null
          bio: string | null
          city: string | null
          created_at: string | null
          full_name: string | null
          id: string | null
          is_verified: boolean | null
          is_videographer: boolean | null
          next_free_date: string | null
          package_count: number | null
          packages: Json | null
          portfolio_preview: Json | null
          rating: number | null
          review_count: number | null
          specializations: string[] | null
          starting_price: number | null
          styles: string[] | null
          verification_status:
            | Database["public"]["Enums"]["verification_status"]
            | null
          years_experience: number | null
        }
        ComputedFields: never
        Relationships: [
          {
            foreignKeyName: "photographer_profiles_profile_id_fkey"
            columns: ["id"]
            isOneToOne: true
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "photographer_profiles_profile_id_fkey"
            columns: ["id"]
            isOneToOne: true
            referencedRelation: "profiles_public"
            referencedColumns: ["id"]
          },
        ]
      }
      profiles_public: {
        Row: {
          avatar_url: string | null
          business_name: string | null
          city: string | null
          created_at: string | null
          full_name: string | null
          id: string | null
          role: Database["public"]["Enums"]["user_role"] | null
        }
        ComputedFields: never
        Insert: {
          avatar_url?: string | null
          business_name?: string | null
          city?: string | null
          created_at?: string | null
          full_name?: string | null
          id?: string | null
          role?: Database["public"]["Enums"]["user_role"] | null
        }
        Update: {
          avatar_url?: string | null
          business_name?: string | null
          city?: string | null
          created_at?: string | null
          full_name?: string | null
          id?: string | null
          role?: Database["public"]["Enums"]["user_role"] | null
        }
        Relationships: []
      }
    }
    Functions: {
      account_deletion_blockers: {
        Args: { p_user_id: string }
        Returns: {
          active_bookings: number
          gigs_in_progress: number
        }[]
      }
      admin_booking_status_counts: {
        Args: Record<PropertyKey, never>
        Returns: {
          accepted_count: number
          all_count: number
          cancelled_count: number
          completed_count: number
          delivered_count: number
          deposit_paid_count: number
          rejected_count: number
          requested_count: number
          shoot_done_count: number
        }[]
      }
      admin_close_gig: {
        Args: { p_gig_id: string; p_reason: string }
        Returns: {
          client_id: string
          gig_id: string
          gig_title: string
          reason: string
          rejected_bid_count: number
          rejected_photographer_ids: string[]
        }[]
      }
      admin_get_user_email: { Args: { p_user_id: string }; Returns: string }
      admin_gig_status_counts: {
        Args: Record<PropertyKey, never>
        Returns: {
          all_count: number
          awarded_count: number
          closed_count: number
          expired_count: number
          open_count: number
        }[]
      }
      admin_list_bookings: {
        Args: {
          p_date_from?: string
          p_date_to?: string
          p_page?: number
          p_page_size?: number
          p_search?: string
          p_status?: string
        }
        Returns: {
          budget: number
          client_business_name: string
          client_id: string
          client_name: string
          created_at: string
          deposit_amount: number
          event_date: string
          event_type: string
          id: string
          location: string
          package_id: string
          package_name: string
          package_price: number
          photographer_id: string
          photographer_name: string
          source_gig_id: string
          status: Database["public"]["Enums"]["booking_status"]
          total_count: number
        }[]
      }
      admin_list_gigs: {
        Args: {
          p_city?: string
          p_event_type?: string
          p_page?: number
          p_page_size?: number
          p_search?: string
          p_status?: string
        }
        Returns: {
          bid_count: number
          bid_deadline: string
          budget_max: number
          budget_min: number
          city: string
          client_id: string
          created_at: string
          event_date: string
          event_type: string
          id: string
          poster_business_name: string
          poster_name: string
          status: Database["public"]["Enums"]["gig_status"]
          title: string
          total_count: number
        }[]
      }
      admin_list_users: {
        Args: {
          p_page?: number
          p_page_size?: number
          p_role?: string
          p_search?: string
          p_sort?: string
          p_verification_status?: string
        }
        Returns: {
          avatar_url: string
          business_name: string
          city: string
          created_at: string
          email: string
          full_name: string
          id: string
          latest_verification_request_id: string
          role: Database["public"]["Enums"]["user_role"]
          total_count: number
          verification_decision: string
          verification_status: Database["public"]["Enums"]["verification_status"]
        }[]
      }
      admin_user_role_counts: {
        Args: Record<PropertyKey, never>
        Returns: {
          admin_count: number
          agency_count: number
          all_count: number
          client_count: number
          photographer_count: number
          vendor_count: number
        }[]
      }
      award_gig_bid: {
        Args: { p_actor_id: string; p_bid_id: string; p_gig_id: string }
        Returns: {
          awarded_bid_id: string
          booking_id: string
          deposit_amount: number
          gig_id: string
          price: number
          rejected_photographer_ids: string[]
          winning_photographer_id: string
        }[]
      }
      can_read_gig_reference: {
        Args: { p_object_name: string }
        Returns: boolean
      }
      current_user_role: {
        Args: Record<PropertyKey, never>
        Returns: Database["public"]["Enums"]["user_role"]
      }
      expire_overdue_gigs: { Args: Record<PropertyKey, never>; Returns: number }
      get_photographers_for_compare: {
        Args: { p_event_date?: string; p_ids: string[] }
        Returns: {
          availability_on_date: string
          avatar_url: string
          avg_response_hours: number
          bio: string
          city: string
          created_at: string
          full_name: string
          id: string
          is_verified: boolean
          is_videographer: boolean
          next_free_date: string
          package_count: number
          packages: Json
          portfolio_preview: Json
          rating: number
          review_count: number
          specializations: string[]
          starting_price: number
          styles: string[]
          verification_status: Database["public"]["Enums"]["verification_status"]
          years_experience: number
        }[]
      }
      gig_open_for_bids: { Args: { p_gig_id: string }; Returns: boolean }
      has_bid_on_gig: { Args: { p_gig_id: string }; Returns: boolean }
      is_admin: { Args: Record<PropertyKey, never>; Returns: boolean }
      is_verified_photographer: {
        Args: { p_user_id: string }
        Returns: boolean
      }
      owns_gig: { Args: { p_gig_id: string }; Returns: boolean }
      owns_gig_folder: { Args: { p_object_name: string }; Returns: boolean }
      paths_in_folder: {
        Args: { p_folder: string; p_paths: string[] }
        Returns: boolean
      }
      search_photographers: {
        Args: {
          p_available_date?: string
          p_city?: string
          p_event_type?: string
          p_max_budget?: number
          p_min_budget?: number
          p_page?: number
          p_page_size?: number
          p_role?: string
          p_sort?: string
          p_style?: string
          p_verified_only?: boolean
        }
        Returns: {
          avatar_url: string
          avg_response_hours: number
          bio: string
          city: string
          created_at: string
          full_name: string
          id: string
          is_verified: boolean
          is_videographer: boolean
          next_free_date: string
          package_count: number
          packages: Json
          portfolio_preview: Json
          rating: number
          review_count: number
          specializations: string[]
          starting_price: number
          styles: string[]
          total_count: number
          verification_status: Database["public"]["Enums"]["verification_status"]
          years_experience: number
        }[]
      }
    }
    Enums: {
      availability_status: "available" | "booked" | "unavailable"
      bid_status: "submitted" | "shortlisted" | "awarded" | "rejected"
      booking_status:
        | "requested"
        | "accepted"
        | "deposit_paid"
        | "shoot_done"
        | "delivered"
        | "completed"
        | "rejected"
        | "cancelled"
      gig_status: "open" | "closed" | "awarded" | "expired"
      user_role: "client" | "agency" | "photographer" | "vendor" | "admin"
      verification_status: "pending" | "under_review" | "verified" | "rejected"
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
  graphql_public: {
    Enums: {},
  },
  public: {
    Enums: {
      availability_status: ["available", "booked", "unavailable"],
      bid_status: ["submitted", "shortlisted", "awarded", "rejected"],
      booking_status: [
        "requested",
        "accepted",
        "deposit_paid",
        "shoot_done",
        "delivered",
        "completed",
        "rejected",
        "cancelled",
      ],
      gig_status: ["open", "closed", "awarded", "expired"],
      user_role: ["client", "agency", "photographer", "vendor", "admin"],
      verification_status: ["pending", "under_review", "verified", "rejected"],
    },
  },
} as const
