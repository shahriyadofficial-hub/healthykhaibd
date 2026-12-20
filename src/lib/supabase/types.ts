/**
 * Strict TypeScript database schema, RPC contracts, and public DTO projections
 * matching supabase/migrations/001_initial_schema.sql, 002_rls_and_atomic_rpcs.sql,
 * and 005_upcoming_locked_phase2_features.sql.
 * Implements the zero-contact-leakage boundary from docs/03-TRD.md (§2) & docs/04-DATABASE-RLS.md (§3–§4).
 */

/**
 * Recursive JSON value representation compatible with Supabase PostgREST JSONB columns.
 */
export type Json =
  | string
  | number
  | boolean
  | null
  | { [key: string]: Json | undefined }
  | Json[];

export type UserRole = "user" | "kitchen" | "coach" | "admin";
export type WhatsAppVerificationStatus = "pending" | "verified" | "expired";
export type OjonGoalType = "fat_loss" | "muscle_gain" | "budget_clean" | "everyday_fit";
export type KitchenVerificationTier = "listed" | "tasted" | "verified_partner";
export type MenuItemCategory = "demo" | "daily" | "weekly" | "monthly";
export type LeadTargetType = "kitchen" | "coach" | "product";
export type ReviewStatus = "pending" | "approved" | "rejected";
export type WalletEntryType =
  | "review_reward"
  | "voucher_redeem"
  | "withdrawal_request"
  | "withdrawal_paid"
  | "reversal";
export type WalletEntryStatus =
  | "pending"
  | "available"
  | "processing"
  | "completed"
  | "reversed";
export type PayoutMethod = "bkash" | "nagad";
export type DietPlanSourceType =
  | "uploaded"
  | "local_blueprint"
  | "ai_generated"
  | "coach_assigned";
export type KitchenOwnerRole = "owner" | "manager";
export type BatchDeliverySlot = "breakfast" | "lunch" | "dinner";
export type BatchPrepStatus = "scheduled" | "prepping" | "dispatched" | "completed";
export type SubscriptionPlanType = "weekly" | "monthly";
export type SubscriptionMealSlot = "lunch" | "dinner" | "both";
export type SubscriptionStatus = "upcoming_preview" | "paused" | "active" | "cancelled";
export type BuddyAvatarId =
  | "bowl"
  | "dumbbell"
  | "tea_cup"
  | "boiled_egg"
  | "running_shoe";
export type BuddyConnectionStatus = "pending" | "accepted" | "declined" | "blocked";
export type BuddyMessageType = "text" | "cheer";

/**
 * Structured response from `public.reveal_contact_and_log` SECURITY DEFINER RPC.
 */
export type RevealContactRpcResult =
  | {
      ok: true;
      lead_reveal_id: string;
      target_name: string;
      demo_code: string;
      whatsapp_number: string;
      fb_page_url: string | null;
      instagram_url: string | null;
      order_instructions: string | null;
    }
  | {
      ok: false;
      error:
        | "UNAUTHORIZED"
        | "KITCHEN_NOT_FOUND"
        | "COACH_NOT_FOUND"
        | "UNSUPPORTED_TARGET_TYPE";
    };

/**
 * Structured response from `public.submit_review_with_reward` SECURITY DEFINER RPC.
 */
export type SubmitReviewRpcResult =
  | {
      ok: true;
      review_id: string;
      reward_eligible: boolean;
      pending_reward_bdt: number;
    }
  | {
      ok: false;
      error: "KITCHEN_NOT_FOUND" | "SELF_REVIEW_FORBIDDEN" | "DUPLICATE_PHOTO";
    };

/**
 * Structured response from `public.request_wallet_redemption` SECURITY DEFINER RPC.
 */
export type RequestWalletRedemptionRpcResult =
  | {
      ok: true;
      ledger_id: string;
      remaining_balance_bdt: number;
    }
  | {
      ok: false;
      error:
        | "INVALID_REDEMPTION_TYPE"
        | "USER_NOT_FOUND"
        | "MIN_VOUCHER_20_BDT"
        | "KITCHEN_REQUIRED"
        | "MIN_WITHDRAWAL_100_BDT"
        | "INVALID_PAYOUT_DETAILS"
        | "INSUFFICIENT_BALANCE";
      available_bdt?: number;
    };

/**
 * Structured response from `public.moderate_review_atomic` SECURITY DEFINER RPC.
 */
export type ModerateReviewRpcResult =
  | {
      ok: true;
      review_id: string;
      status: "approved" | "rejected";
    }
  | {
      ok: false;
      error:
        | "FORBIDDEN"
        | "INVALID_DECISION"
        | "REVIEW_NOT_FOUND"
        | "ALREADY_MODERATED";
    };

/**
 * Canonical Supabase Database type map for all 19 tables and 5 privileged RPCs.
 */
export type Database = {
  __InternalSupabase: {
    PostgrestVersion: "12";
  };
  public: {
    Tables: {
      areas: {
        Row: {
          slug: string;
          name_en: string;
          name_bn: string;
          cluster_id: string;
          is_active: boolean;
          created_at: string;
        };
        Insert: {
          slug: string;
          name_en: string;
          name_bn: string;
          cluster_id: string;
          is_active?: boolean;
          created_at?: string;
        };
        Update: {
          slug?: string;
          name_en?: string;
          name_bn?: string;
          cluster_id?: string;
          is_active?: boolean;
          created_at?: string;
        };
        Relationships: [];
      };
      area_requests: {
        Row: {
          id: string;
          area_name: string;
          whatsapp_optional: string | null;
          ip_hash: string | null;
          created_at: string;
        };
        Insert: {
          id?: string;
          area_name: string;
          whatsapp_optional?: string | null;
          ip_hash?: string | null;
          created_at?: string;
        };
        Update: {
          id?: string;
          area_name?: string;
          whatsapp_optional?: string | null;
          ip_hash?: string | null;
          created_at?: string;
        };
        Relationships: [];
      };
      users: {
        Row: {
          id: string;
          whatsapp_number: string;
          display_name: string;
          area_slug: string | null;
          role: UserRole;
          whatsapp_opt_out: boolean;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          whatsapp_number: string;
          display_name: string;
          area_slug?: string | null;
          role?: UserRole;
          whatsapp_opt_out?: boolean;
          created_at?: string;
          updated_at?: string;
        };
        Update: {
          id?: string;
          whatsapp_number?: string;
          display_name?: string;
          area_slug?: string | null;
          role?: UserRole;
          whatsapp_opt_out?: boolean;
          created_at?: string;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "users_area_slug_fkey";
            columns: ["area_slug"];
            isOneToOne: false;
            referencedRelation: "areas";
            referencedColumns: ["slug"];
          },
        ];
      };
      whatsapp_verifications: {
        Row: {
          id: string;
          whatsapp_number: string;
          display_name: string;
          nonce: string;
          status: WhatsAppVerificationStatus;
          expires_at: string;
          verified_at: string | null;
          created_at: string;
        };
        Insert: {
          id?: string;
          whatsapp_number: string;
          display_name: string;
          nonce: string;
          status?: WhatsAppVerificationStatus;
          expires_at?: string;
          verified_at?: string | null;
          created_at?: string;
        };
        Update: {
          id?: string;
          whatsapp_number?: string;
          display_name?: string;
          nonce?: string;
          status?: WhatsAppVerificationStatus;
          expires_at?: string;
          verified_at?: string | null;
          created_at?: string;
        };
        Relationships: [];
      };
      ojon_profiles: {
        Row: {
          user_id: string;
          weight_kg: number | null;
          height_cm: number | null;
          goal_type: OjonGoalType | null;
          daily_calorie_target: number | null;
          daily_protein_g: number | null;
          habits_json: Json;
          ojon_score: number | null;
          updated_at: string;
        };
        Insert: {
          user_id: string;
          weight_kg?: number | null;
          height_cm?: number | null;
          goal_type?: OjonGoalType | null;
          daily_calorie_target?: number | null;
          daily_protein_g?: number | null;
          habits_json?: Json;
          ojon_score?: number | null;
          updated_at?: string;
        };
        Update: {
          user_id?: string;
          weight_kg?: number | null;
          height_cm?: number | null;
          goal_type?: OjonGoalType | null;
          daily_calorie_target?: number | null;
          daily_protein_g?: number | null;
          habits_json?: Json;
          ojon_score?: number | null;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "ojon_profiles_user_id_fkey";
            columns: ["user_id"];
            isOneToOne: true;
            referencedRelation: "users";
            referencedColumns: ["id"];
          },
        ];
      };
      kitchens: {
        Row: {
          id: string;
          slug: string;
          name: string;
          tagline: string;
          description: string;
          hero_image_url: string;
          area_slugs: string[];
          min_meal_price: number;
          demo_price: number | null;
          demo_offer_text: string | null;
          diet_tags: string[];
          delivery_slots: string[];
          verification_tier: KitchenVerificationTier;
          agreement_signed_at: string | null;
          avg_rating: number;
          review_count: number;
          complaint_count: number;
          is_active: boolean;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          slug: string;
          name: string;
          tagline: string;
          description: string;
          hero_image_url: string;
          area_slugs?: string[];
          min_meal_price: number;
          demo_price?: number | null;
          demo_offer_text?: string | null;
          diet_tags?: string[];
          delivery_slots?: string[];
          verification_tier?: KitchenVerificationTier;
          agreement_signed_at?: string | null;
          avg_rating?: number;
          review_count?: number;
          complaint_count?: number;
          is_active?: boolean;
          created_at?: string;
          updated_at?: string;
        };
        Update: {
          id?: string;
          slug?: string;
          name?: string;
          tagline?: string;
          description?: string;
          hero_image_url?: string;
          area_slugs?: string[];
          min_meal_price?: number;
          demo_price?: number | null;
          demo_offer_text?: string | null;
          diet_tags?: string[];
          delivery_slots?: string[];
          verification_tier?: KitchenVerificationTier;
          agreement_signed_at?: string | null;
          avg_rating?: number;
          review_count?: number;
          complaint_count?: number;
          is_active?: boolean;
          created_at?: string;
          updated_at?: string;
        };
        Relationships: [];
      };
      kitchen_contacts: {
        Row: {
          kitchen_id: string;
          whatsapp_number: string;
          fb_page_url: string | null;
          instagram_url: string | null;
          order_instructions: string | null;
          updated_at: string;
        };
        Insert: {
          kitchen_id: string;
          whatsapp_number: string;
          fb_page_url?: string | null;
          instagram_url?: string | null;
          order_instructions?: string | null;
          updated_at?: string;
        };
        Update: {
          kitchen_id?: string;
          whatsapp_number?: string;
          fb_page_url?: string | null;
          instagram_url?: string | null;
          order_instructions?: string | null;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "kitchen_contacts_kitchen_id_fkey";
            columns: ["kitchen_id"];
            isOneToOne: true;
            referencedRelation: "kitchens";
            referencedColumns: ["id"];
          },
        ];
      };
      menu_items: {
        Row: {
          id: string;
          kitchen_id: string;
          name: string;
          description: string | null;
          category: MenuItemCategory;
          price_bdt: number;
          calories_est: number | null;
          protein_g_est: number | null;
          image_url: string | null;
          is_available: boolean;
          created_at: string;
        };
        Insert: {
          id?: string;
          kitchen_id: string;
          name: string;
          description?: string | null;
          category: MenuItemCategory;
          price_bdt: number;
          calories_est?: number | null;
          protein_g_est?: number | null;
          image_url?: string | null;
          is_available?: boolean;
          created_at?: string;
        };
        Update: {
          id?: string;
          kitchen_id?: string;
          name?: string;
          description?: string | null;
          category?: MenuItemCategory;
          price_bdt?: number;
          calories_est?: number | null;
          protein_g_est?: number | null;
          image_url?: string | null;
          is_available?: boolean;
          created_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "menu_items_kitchen_id_fkey";
            columns: ["kitchen_id"];
            isOneToOne: false;
            referencedRelation: "kitchens";
            referencedColumns: ["id"];
          },
        ];
      };
      lead_reveals: {
        Row: {
          id: string;
          user_id: string;
          target_type: LeadTargetType;
          target_id: string;
          area_slug: string | null;
          package_interest: string | null;
          demo_code: string;
          utm_source: string | null;
          revealed_at: string;
          followup_sent_at: string | null;
          converted_to_order: boolean;
        };
        Insert: {
          id?: string;
          user_id: string;
          target_type?: LeadTargetType;
          target_id: string;
          area_slug?: string | null;
          package_interest?: string | null;
          demo_code: string;
          utm_source?: string | null;
          revealed_at?: string;
          followup_sent_at?: string | null;
          converted_to_order?: boolean;
        };
        Update: {
          id?: string;
          user_id?: string;
          target_type?: LeadTargetType;
          target_id?: string;
          area_slug?: string | null;
          package_interest?: string | null;
          demo_code?: string;
          utm_source?: string | null;
          revealed_at?: string;
          followup_sent_at?: string | null;
          converted_to_order?: boolean;
        };
        Relationships: [
          {
            foreignKeyName: "lead_reveals_user_id_fkey";
            columns: ["user_id"];
            isOneToOne: false;
            referencedRelation: "users";
            referencedColumns: ["id"];
          },
        ];
      };
      reviews: {
        Row: {
          id: string;
          user_id: string;
          kitchen_id: string;
          lead_reveal_id: string | null;
          demo_code: string | null;
          rating_overall: number;
          rating_taste: number | null;
          rating_hygiene: number | null;
          rating_portion: number | null;
          rating_delivery: number | null;
          comment: string;
          meal_photo_url: string;
          receipt_path: string | null;
          photo_sha256: string;
          hygiene_flag: boolean;
          status: ReviewStatus;
          reward_eligible: boolean;
          moderation_note: string | null;
          created_at: string;
          moderated_at: string | null;
        };
        Insert: {
          id?: string;
          user_id: string;
          kitchen_id: string;
          lead_reveal_id?: string | null;
          demo_code?: string | null;
          rating_overall: number;
          rating_taste?: number | null;
          rating_hygiene?: number | null;
          rating_portion?: number | null;
          rating_delivery?: number | null;
          comment: string;
          meal_photo_url: string;
          receipt_path?: string | null;
          photo_sha256: string;
          hygiene_flag?: boolean;
          status?: ReviewStatus;
          reward_eligible?: boolean;
          moderation_note?: string | null;
          created_at?: string;
          moderated_at?: string | null;
        };
        Update: {
          id?: string;
          user_id?: string;
          kitchen_id?: string;
          lead_reveal_id?: string | null;
          demo_code?: string | null;
          rating_overall?: number;
          rating_taste?: number | null;
          rating_hygiene?: number | null;
          rating_portion?: number | null;
          rating_delivery?: number | null;
          comment?: string;
          meal_photo_url?: string;
          receipt_path?: string | null;
          photo_sha256?: string;
          hygiene_flag?: boolean;
          status?: ReviewStatus;
          reward_eligible?: boolean;
          moderation_note?: string | null;
          created_at?: string;
          moderated_at?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: "reviews_user_id_fkey";
            columns: ["user_id"];
            isOneToOne: false;
            referencedRelation: "users";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "reviews_kitchen_id_fkey";
            columns: ["kitchen_id"];
            isOneToOne: false;
            referencedRelation: "kitchens";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "reviews_lead_reveal_id_fkey";
            columns: ["lead_reveal_id"];
            isOneToOne: false;
            referencedRelation: "lead_reveals";
            referencedColumns: ["id"];
          },
        ];
      };
      wallet_ledger: {
        Row: {
          id: string;
          user_id: string;
          amount_bdt: number;
          entry_type: WalletEntryType;
          reference_id: string | null;
          status: WalletEntryStatus;
          voucher_code: string | null;
          payout_method: PayoutMethod | null;
          payout_number: string | null;
          provider_txn_id: string | null;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          user_id: string;
          amount_bdt: number;
          entry_type: WalletEntryType;
          reference_id?: string | null;
          status?: WalletEntryStatus;
          voucher_code?: string | null;
          payout_method?: PayoutMethod | null;
          payout_number?: string | null;
          provider_txn_id?: string | null;
          created_at?: string;
          updated_at?: string;
        };
        Update: {
          id?: string;
          user_id?: string;
          amount_bdt?: number;
          entry_type?: WalletEntryType;
          reference_id?: string | null;
          status?: WalletEntryStatus;
          voucher_code?: string | null;
          payout_method?: PayoutMethod | null;
          payout_number?: string | null;
          provider_txn_id?: string | null;
          created_at?: string;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "wallet_ledger_user_id_fkey";
            columns: ["user_id"];
            isOneToOne: false;
            referencedRelation: "users";
            referencedColumns: ["id"];
          },
        ];
      };
      diet_plans: {
        Row: {
          id: string;
          user_id: string;
          source_type: DietPlanSourceType;
          plan_json: Json;
          private_file_path: string | null;
          matched_kitchen_ids: string[];
          created_at: string;
        };
        Insert: {
          id?: string;
          user_id: string;
          source_type: DietPlanSourceType;
          plan_json?: Json;
          private_file_path?: string | null;
          matched_kitchen_ids?: string[];
          created_at?: string;
        };
        Update: {
          id?: string;
          user_id?: string;
          source_type?: DietPlanSourceType;
          plan_json?: Json;
          private_file_path?: string | null;
          matched_kitchen_ids?: string[];
          created_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "diet_plans_user_id_fkey";
            columns: ["user_id"];
            isOneToOne: false;
            referencedRelation: "users";
            referencedColumns: ["id"];
          },
        ];
      };
      calorie_logs: {
        Row: {
          id: string;
          user_id: string;
          logged_date: string;
          food_id: string;
          food_name: string;
          servings: number;
          calories_kcal: number;
          protein_g: number;
          carbs_g: number;
          fat_g: number;
          created_at: string;
        };
        Insert: {
          id?: string;
          user_id: string;
          logged_date?: string;
          food_id: string;
          food_name: string;
          servings?: number;
          calories_kcal: number;
          protein_g?: number;
          carbs_g?: number;
          fat_g?: number;
          created_at?: string;
        };
        Update: {
          id?: string;
          user_id?: string;
          logged_date?: string;
          food_id?: string;
          food_name?: string;
          servings?: number;
          calories_kcal?: number;
          protein_g?: number;
          carbs_g?: number;
          fat_g?: number;
          created_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "calorie_logs_user_id_fkey";
            columns: ["user_id"];
            isOneToOne: false;
            referencedRelation: "users";
            referencedColumns: ["id"];
          },
        ];
      };
      coaches: {
        Row: {
          id: string;
          name: string;
          specialty: string;
          fee_bdt: number;
          bio: string;
          avatar_url: string | null;
          is_active: boolean;
          created_at: string;
        };
        Insert: {
          id?: string;
          name: string;
          specialty: string;
          fee_bdt: number;
          bio: string;
          avatar_url?: string | null;
          is_active?: boolean;
          created_at?: string;
        };
        Update: {
          id?: string;
          name?: string;
          specialty?: string;
          fee_bdt?: number;
          bio?: string;
          avatar_url?: string | null;
          is_active?: boolean;
          created_at?: string;
        };
        Relationships: [];
      };
      coach_contacts: {
        Row: {
          coach_id: string;
          whatsapp_number: string;
          booking_note: string | null;
        };
        Insert: {
          coach_id: string;
          whatsapp_number: string;
          booking_note?: string | null;
        };
        Update: {
          coach_id?: string;
          whatsapp_number?: string;
          booking_note?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: "coach_contacts_coach_id_fkey";
            columns: ["coach_id"];
            isOneToOne: true;
            referencedRelation: "coaches";
            referencedColumns: ["id"];
          },
        ];
      };
      ad_pool_cycles: {
        Row: {
          id: string;
          cluster_id: string;
          week_start: string;
          total_spend_bdt: number;
          participating_kitchens: Json;
          leads_generated: number;
          proof_screenshot_url: string | null;
          published_at: string | null;
        };
        Insert: {
          id?: string;
          cluster_id: string;
          week_start: string;
          total_spend_bdt: number;
          participating_kitchens?: Json;
          leads_generated?: number;
          proof_screenshot_url?: string | null;
          published_at?: string | null;
        };
        Update: {
          id?: string;
          cluster_id?: string;
          week_start?: string;
          total_spend_bdt?: number;
          participating_kitchens?: Json;
          leads_generated?: number;
          proof_screenshot_url?: string | null;
          published_at?: string | null;
        };
        Relationships: [];
      };
      admin_audit_logs: {
        Row: {
          id: string;
          admin_id: string;
          action: string;
          target_type: string;
          target_id: string;
          metadata: Json;
          created_at: string;
        };
        Insert: {
          id?: string;
          admin_id: string;
          action: string;
          target_type: string;
          target_id: string;
          metadata?: Json;
          created_at?: string;
        };
        Update: {
          id?: string;
          admin_id?: string;
          action?: string;
          target_type?: string;
          target_id?: string;
          metadata?: Json;
          created_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "admin_audit_logs_admin_id_fkey";
            columns: ["admin_id"];
            isOneToOne: false;
            referencedRelation: "users";
            referencedColumns: ["id"];
          },
        ];
      };
      gym_partners: {
        Row: {
          id: string;
          name: string;
          area_slug: string | null;
          referral_code: string;
          is_active: boolean;
          created_at: string;
        };
        Insert: {
          id?: string;
          name: string;
          area_slug?: string | null;
          referral_code: string;
          is_active?: boolean;
          created_at?: string;
        };
        Update: {
          id?: string;
          name?: string;
          area_slug?: string | null;
          referral_code?: string;
          is_active?: boolean;
          created_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "gym_partners_area_slug_fkey";
            columns: ["area_slug"];
            isOneToOne: false;
            referencedRelation: "areas";
            referencedColumns: ["slug"];
          },
        ];
      };
      products: {
        Row: {
          id: string;
          slug: string;
          title: string;
          category: string;
          price_bdt: number;
          vendor_name: string;
          is_active: boolean;
          created_at: string;
        };
        Insert: {
          id?: string;
          slug: string;
          title: string;
          category: string;
          price_bdt: number;
          vendor_name: string;
          is_active?: boolean;
          created_at?: string;
        };
        Update: {
          id?: string;
          slug?: string;
          title?: string;
          category?: string;
          price_bdt?: number;
          vendor_name?: string;
          is_active?: boolean;
          created_at?: string;
        };
        Relationships: [];
      };
      kitchen_owners: {
        Row: {
          user_id: string;
          kitchen_id: string;
          role: KitchenOwnerRole;
          approved_by_admin_id: string | null;
          approved_at: string | null;
          created_at: string;
        };
        Insert: {
          user_id: string;
          kitchen_id: string;
          role?: KitchenOwnerRole;
          approved_by_admin_id?: string | null;
          approved_at?: string | null;
          created_at?: string;
        };
        Update: {
          user_id?: string;
          kitchen_id?: string;
          role?: KitchenOwnerRole;
          approved_by_admin_id?: string | null;
          approved_at?: string | null;
          created_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "kitchen_owners_user_id_fkey";
            columns: ["user_id"];
            isOneToOne: false;
            referencedRelation: "users";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "kitchen_owners_kitchen_id_fkey";
            columns: ["kitchen_id"];
            isOneToOne: false;
            referencedRelation: "kitchens";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "kitchen_owners_approved_by_admin_id_fkey";
            columns: ["approved_by_admin_id"];
            isOneToOne: false;
            referencedRelation: "users";
            referencedColumns: ["id"];
          },
        ];
      };
      kitchen_inventory_batches: {
        Row: {
          id: string;
          kitchen_id: string;
          batch_date: string;
          delivery_slot: BatchDeliverySlot;
          delivery_window_label: string;
          max_boxes: number;
          orders_count: number;
          prep_status: BatchPrepStatus;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          kitchen_id: string;
          batch_date: string;
          delivery_slot: BatchDeliverySlot;
          delivery_window_label: string;
          max_boxes: number;
          orders_count?: number;
          prep_status?: BatchPrepStatus;
          created_at?: string;
          updated_at?: string;
        };
        Update: {
          id?: string;
          kitchen_id?: string;
          batch_date?: string;
          delivery_slot?: BatchDeliverySlot;
          delivery_window_label?: string;
          max_boxes?: number;
          orders_count?: number;
          prep_status?: BatchPrepStatus;
          created_at?: string;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "kitchen_inventory_batches_kitchen_id_fkey";
            columns: ["kitchen_id"];
            isOneToOne: false;
            referencedRelation: "kitchens";
            referencedColumns: ["id"];
          },
        ];
      };
      kitchen_ingredients: {
        Row: {
          id: string;
          kitchen_id: string;
          name: string;
          unit: string;
          stock_qty: number;
          reorder_threshold: number;
          unit_cost_bdt: number;
          updated_at: string;
        };
        Insert: {
          id?: string;
          kitchen_id: string;
          name: string;
          unit: string;
          stock_qty?: number;
          reorder_threshold?: number;
          unit_cost_bdt?: number;
          updated_at?: string;
        };
        Update: {
          id?: string;
          kitchen_id?: string;
          name?: string;
          unit?: string;
          stock_qty?: number;
          reorder_threshold?: number;
          unit_cost_bdt?: number;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "kitchen_ingredients_kitchen_id_fkey";
            columns: ["kitchen_id"];
            isOneToOne: false;
            referencedRelation: "kitchens";
            referencedColumns: ["id"];
          },
        ];
      };
      menu_item_ingredients: {
        Row: {
          menu_item_id: string;
          ingredient_id: string;
          qty_per_serving: number;
        };
        Insert: {
          menu_item_id: string;
          ingredient_id: string;
          qty_per_serving: number;
        };
        Update: {
          menu_item_id?: string;
          ingredient_id?: string;
          qty_per_serving?: number;
        };
        Relationships: [
          {
            foreignKeyName: "menu_item_ingredients_menu_item_id_fkey";
            columns: ["menu_item_id"];
            isOneToOne: false;
            referencedRelation: "menu_items";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "menu_item_ingredients_ingredient_id_fkey";
            columns: ["ingredient_id"];
            isOneToOne: false;
            referencedRelation: "kitchen_ingredients";
            referencedColumns: ["id"];
          },
        ];
      };
      meal_subscriptions: {
        Row: {
          id: string;
          user_id: string;
          kitchen_id: string;
          plan_type: SubscriptionPlanType;
          meal_slot: SubscriptionMealSlot;
          start_date: string;
          end_date: string;
          custom_dates: string[];
          skipped_dates: string[];
          status: SubscriptionStatus;
          estimated_total_bdt: number;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          user_id: string;
          kitchen_id: string;
          plan_type: SubscriptionPlanType;
          meal_slot: SubscriptionMealSlot;
          start_date: string;
          end_date: string;
          custom_dates?: string[];
          skipped_dates?: string[];
          status?: SubscriptionStatus;
          estimated_total_bdt: number;
          created_at?: string;
          updated_at?: string;
        };
        Update: {
          id?: string;
          user_id?: string;
          kitchen_id?: string;
          plan_type?: SubscriptionPlanType;
          meal_slot?: SubscriptionMealSlot;
          start_date?: string;
          end_date?: string;
          custom_dates?: string[];
          skipped_dates?: string[];
          status?: SubscriptionStatus;
          estimated_total_bdt?: number;
          created_at?: string;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "meal_subscriptions_user_id_fkey";
            columns: ["user_id"];
            isOneToOne: false;
            referencedRelation: "users";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "meal_subscriptions_kitchen_id_fkey";
            columns: ["kitchen_id"];
            isOneToOne: false;
            referencedRelation: "kitchens";
            referencedColumns: ["id"];
          },
        ];
      };
      buddy_profiles: {
        Row: {
          user_id: string;
          handle: string;
          avatar_id: BuddyAvatarId;
          goal_type: OjonGoalType;
          weight_zone: string;
          area_slug: string | null;
          bio_short: string | null;
          streak_count: number;
          ojon_score: number | null;
          is_discoverable: boolean;
          updated_at: string;
        };
        Insert: {
          user_id: string;
          handle: string;
          avatar_id: BuddyAvatarId;
          goal_type: OjonGoalType;
          weight_zone: string;
          area_slug?: string | null;
          bio_short?: string | null;
          streak_count?: number;
          ojon_score?: number | null;
          is_discoverable?: boolean;
          updated_at?: string;
        };
        Update: {
          user_id?: string;
          handle?: string;
          avatar_id?: BuddyAvatarId;
          goal_type?: OjonGoalType;
          weight_zone?: string;
          area_slug?: string | null;
          bio_short?: string | null;
          streak_count?: number;
          ojon_score?: number | null;
          is_discoverable?: boolean;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "buddy_profiles_user_id_fkey";
            columns: ["user_id"];
            isOneToOne: true;
            referencedRelation: "users";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "buddy_profiles_area_slug_fkey";
            columns: ["area_slug"];
            isOneToOne: false;
            referencedRelation: "areas";
            referencedColumns: ["slug"];
          },
        ];
      };
      buddy_connections: {
        Row: {
          id: string;
          requester_id: string;
          addressee_id: string;
          status: BuddyConnectionStatus;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          requester_id: string;
          addressee_id: string;
          status: BuddyConnectionStatus;
          created_at?: string;
          updated_at?: string;
        };
        Update: {
          id?: string;
          requester_id?: string;
          addressee_id?: string;
          status?: BuddyConnectionStatus;
          created_at?: string;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "buddy_connections_requester_id_fkey";
            columns: ["requester_id"];
            isOneToOne: false;
            referencedRelation: "users";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "buddy_connections_addressee_id_fkey";
            columns: ["addressee_id"];
            isOneToOne: false;
            referencedRelation: "users";
            referencedColumns: ["id"];
          },
        ];
      };
      buddy_messages: {
        Row: {
          id: string;
          sender_id: string;
          receiver_id: string;
          message_type: BuddyMessageType;
          body: string;
          created_at: string;
        };
        Insert: {
          id?: string;
          sender_id: string;
          receiver_id: string;
          message_type: BuddyMessageType;
          body: string;
          created_at?: string;
        };
        Update: {
          id?: string;
          sender_id?: string;
          receiver_id?: string;
          message_type?: BuddyMessageType;
          body?: string;
          created_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "buddy_messages_sender_id_fkey";
            columns: ["sender_id"];
            isOneToOne: false;
            referencedRelation: "users";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "buddy_messages_receiver_id_fkey";
            columns: ["receiver_id"];
            isOneToOne: false;
            referencedRelation: "users";
            referencedColumns: ["id"];
          },
        ];
      };
      buddy_reports: {
        Row: {
          id: string;
          reporter_id: string;
          reported_user_id: string;
          reason: string;
          details: string | null;
          created_at: string;
        };
        Insert: {
          id?: string;
          reporter_id: string;
          reported_user_id: string;
          reason: string;
          details?: string | null;
          created_at?: string;
        };
        Update: {
          id?: string;
          reporter_id?: string;
          reported_user_id?: string;
          reason?: string;
          details?: string | null;
          created_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "buddy_reports_reporter_id_fkey";
            columns: ["reporter_id"];
            isOneToOne: false;
            referencedRelation: "users";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "buddy_reports_reported_user_id_fkey";
            columns: ["reported_user_id"];
            isOneToOne: false;
            referencedRelation: "users";
            referencedColumns: ["id"];
          },
        ];
      };
      kitchen_reports: {
        Row: {
          id: string;
          kitchen_id: string;
          reporter_user_id: string | null;
          reason: string;
          details: string | null;
          ip_hash: string | null;
          created_at: string;
        };
        Insert: {
          id?: string;
          kitchen_id: string;
          reporter_user_id?: string | null;
          reason: string;
          details?: string | null;
          ip_hash?: string | null;
          created_at?: string;
        };
        Update: {
          id?: string;
          kitchen_id?: string;
          reporter_user_id?: string | null;
          reason?: string;
          details?: string | null;
          ip_hash?: string | null;
          created_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "kitchen_reports_kitchen_id_fkey";
            columns: ["kitchen_id"];
            isOneToOne: false;
            referencedRelation: "kitchens";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "kitchen_reports_reporter_user_id_fkey";
            columns: ["reporter_user_id"];
            isOneToOne: false;
            referencedRelation: "users";
            referencedColumns: ["id"];
          },
        ];
      };
    };
    Views: {
      [_ in never]: never;
    };
    Functions: {
      reveal_contact_and_log: {
        Args: {
          p_user_id: string;
          p_target_type: LeadTargetType;
          p_target_id: string;
          p_area_slug?: string | null;
          p_package_interest?: string | null;
          p_demo_code?: string | null;
          p_utm_source?: string | null;
        };
        Returns: RevealContactRpcResult;
      };
      check_review_reward_eligibility: {
        Args: {
          p_user_id: string;
          p_kitchen_id: string;
        };
        Returns: boolean;
      };
      submit_review_with_reward: {
        Args: {
          p_user_id: string;
          p_kitchen_id: string;
          p_lead_reveal_id: string | null;
          p_demo_code: string | null;
          p_rating_overall: number;
          p_rating_taste: number | null;
          p_rating_hygiene: number | null;
          p_rating_portion: number | null;
          p_rating_delivery: number | null;
          p_comment: string;
          p_meal_photo_url: string;
          p_receipt_path: string | null;
          p_photo_sha256: string;
        };
        Returns: SubmitReviewRpcResult;
      };
      request_wallet_redemption: {
        Args: {
          p_user_id: string;
          p_entry_type: "voucher_redeem" | "withdrawal_request";
          p_amount_bdt: number;
          p_payout_method?: PayoutMethod | null;
          p_payout_number?: string | null;
          p_reference_id?: string | null;
          p_voucher_code?: string | null;
        };
        Returns: RequestWalletRedemptionRpcResult;
      };
      moderate_review_atomic: {
        Args: {
          p_admin_id: string;
          p_review_id: string;
          p_decision: "approve" | "reject";
          p_reason?: string | null;
        };
        Returns: ModerateReviewRpcResult;
      };
    };
    Enums: {
      [_ in never]: never;
    };
    CompositeTypes: {
      [_ in never]: never;
    };
  };
};

type PublicSchema = Database["public"];

/** Row type helper for a public table. */
export type Tables<T extends keyof PublicSchema["Tables"]> =
  PublicSchema["Tables"][T]["Row"];

/** Insert payload type helper for a public table. */
export type TablesInsert<T extends keyof PublicSchema["Tables"]> =
  PublicSchema["Tables"][T]["Insert"];

/** Update payload type helper for a public table. */
export type TablesUpdate<T extends keyof PublicSchema["Tables"]> =
  PublicSchema["Tables"][T]["Update"];

/** Argument type helper for a public Postgres RPC function. */
export type RpcArgs<F extends keyof PublicSchema["Functions"]> =
  PublicSchema["Functions"][F]["Args"];

/** Return type helper for a public Postgres RPC function. */
export type RpcResult<F extends keyof PublicSchema["Functions"]> =
  PublicSchema["Functions"][F]["Returns"];

/**
 * Explicit public kitchen projection safe for SSR/ISR serialization.
 * Never includes whatsapp_number or private kitchen_contacts fields.
 */
export type PublicKitchenDTO = Pick<
  Tables<"kitchens">,
  | "id"
  | "slug"
  | "name"
  | "tagline"
  | "description"
  | "hero_image_url"
  | "area_slugs"
  | "min_meal_price"
  | "demo_price"
  | "demo_offer_text"
  | "diet_tags"
  | "delivery_slots"
  | "verification_tier"
  | "avg_rating"
  | "review_count"
>;

/**
 * Explicit public menu item projection for kitchen detail pages.
 */
export type PublicMenuItemDTO = Pick<
  Tables<"menu_items">,
  | "id"
  | "kitchen_id"
  | "name"
  | "description"
  | "category"
  | "price_bdt"
  | "calories_est"
  | "protein_g_est"
  | "image_url"
  | "is_available"
>;

/**
 * Explicit public review projection (excludes private receipt_path & photo_sha256).
 */
export type PublicReviewDTO = Pick<
  Tables<"reviews">,
  | "id"
  | "kitchen_id"
  | "rating_overall"
  | "rating_taste"
  | "rating_hygiene"
  | "rating_portion"
  | "rating_delivery"
  | "comment"
  | "meal_photo_url"
  | "created_at"
>;

/**
 * Explicit public coach projection (excludes locked coach_contacts fields).
 */
export type PublicCoachDTO = Pick<
  Tables<"coaches">,
  "id" | "name" | "specialty" | "fee_bdt" | "bio" | "avatar_url"
>;

/**
 * Safe public user representation returned by `/api/auth/me` (excludes internal flags).
 */
export type PublicUserDTO = Pick<
  Tables<"users">,
  "id" | "display_name" | "area_slug" | "role"
>;

/**
 * Safe pseudonymous HealthyBuddy projection (zero PII: no phone, real name, or exact weight).
 */
export interface PublicBuddyDTO {
  user_id: string;
  handle: string;
  avatar_id: BuddyAvatarId;
  goal_type: OjonGoalType;
  weight_zone: string;
  area_slug: string | null;
  bio_short: string | null;
  streak_count: number;
  ojon_score: number | null;
  match_score: number;
  match_reasons: string[];
  connection_status: BuddyConnectionStatus | null;
  connection_id: string | null;
  is_incoming_request: boolean;
}
