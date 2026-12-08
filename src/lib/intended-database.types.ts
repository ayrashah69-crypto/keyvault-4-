// Intended KeyVault schema snapshot from the uploaded project.
// Compile-time types only: these do not imply migrations have been applied.
export type Json = string | number | boolean | null | { [key: string]: Json | undefined } | Json[];

export type Database = {
  // Allows to automatically instantiate createClient with right options
  // instead of createClient<Database, { PostgrestVersion: 'XX' }>(URL, KEY)
  __InternalSupabase: {
    PostgrestVersion: "14.18";
  };
  public: {
    Tables: {
      audit_logs: {
        Row: {
          action: string;
          actor_id: string | null;
          created_at: string;
          id: number;
          meta: Json;
          resource_id: string | null;
          resource_type: string | null;
        };
        Insert: {
          action: string;
          actor_id?: string | null;
          created_at?: string;
          id?: never;
          meta?: Json;
          resource_id?: string | null;
          resource_type?: string | null;
        };
        Update: {
          action?: string;
          actor_id?: string | null;
          created_at?: string;
          id?: never;
          meta?: Json;
          resource_id?: string | null;
          resource_type?: string | null;
        };
        Relationships: [];
      };
      deposit_requests: {
        Row: {
          admin_note: string | null;
          amount_paise: number;
          created_at: string;
          id: string;
          proof_path: string | null;
          reference: string;
          reviewed_at: string | null;
          reviewed_by: string | null;
          status: string;
          user_id: string;
        };
        Insert: {
          admin_note?: string | null;
          amount_paise: number;
          created_at?: string;
          id?: string;
          proof_path?: string | null;
          reference: string;
          reviewed_at?: string | null;
          reviewed_by?: string | null;
          status?: string;
          user_id: string;
        };
        Update: {
          admin_note?: string | null;
          amount_paise?: number;
          created_at?: string;
          id?: string;
          proof_path?: string | null;
          reference?: string;
          reviewed_at?: string | null;
          reviewed_by?: string | null;
          status?: string;
          user_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "deposit_requests_user_id_fkey";
            columns: ["user_id"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
        ];
      };
      digital_keys: {
        Row: {
          created_at: string;
          id: string;
          key_ciphertext: string;
          key_hash: string;
          key_hint: string;
          product_id: string;
          sold_at: string | null;
          sold_to: string | null;
          status: string;
        };
        Insert: {
          created_at?: string;
          id?: string;
          key_ciphertext: string;
          key_hash: string;
          key_hint: string;
          product_id: string;
          sold_at?: string | null;
          sold_to?: string | null;
          status?: string;
        };
        Update: {
          created_at?: string;
          id?: string;
          key_ciphertext?: string;
          key_hash?: string;
          key_hint?: string;
          product_id?: string;
          sold_at?: string | null;
          sold_to?: string | null;
          status?: string;
        };
        Relationships: [
          {
            foreignKeyName: "digital_keys_product_id_fkey";
            columns: ["product_id"];
            isOneToOne: false;
            referencedRelation: "products";
            referencedColumns: ["id"];
          },
        ];
      };
      membership_plans: {
        Row: {
          active: boolean;
          benefits: string[];
          created_at: string;
          discount_bps: number;
          duration_days: number;
          id: string;
          max_bulk_qty: number;
          name: string;
          price_paise: number;
          sort_order: number;
        };
        Insert: {
          active?: boolean;
          benefits?: string[];
          created_at?: string;
          discount_bps?: number;
          duration_days?: number;
          id?: string;
          max_bulk_qty?: number;
          name: string;
          price_paise: number;
          sort_order?: number;
        };
        Update: {
          active?: boolean;
          benefits?: string[];
          created_at?: string;
          discount_bps?: number;
          duration_days?: number;
          id?: string;
          max_bulk_qty?: number;
          name?: string;
          price_paise?: number;
          sort_order?: number;
        };
        Relationships: [];
      };
      order_items: {
        Row: {
          created_at: string;
          id: string;
          key_id: string | null;
          order_id: string;
          product_id: string;
          unit_paise: number;
        };
        Insert: {
          created_at?: string;
          id?: string;
          key_id?: string | null;
          order_id: string;
          product_id: string;
          unit_paise: number;
        };
        Update: {
          created_at?: string;
          id?: string;
          key_id?: string | null;
          order_id?: string;
          product_id?: string;
          unit_paise?: number;
        };
        Relationships: [
          {
            foreignKeyName: "order_items_key_id_fkey";
            columns: ["key_id"];
            isOneToOne: true;
            referencedRelation: "digital_keys";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "order_items_order_id_fkey";
            columns: ["order_id"];
            isOneToOne: false;
            referencedRelation: "orders";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "order_items_product_id_fkey";
            columns: ["product_id"];
            isOneToOne: false;
            referencedRelation: "products";
            referencedColumns: ["id"];
          },
        ];
      };
      orders: {
        Row: {
          channel: string;
          created_at: string;
          id: string;
          idempotency_key: string;
          payment_method: string;
          status: string;
          total_paise: number;
          user_id: string;
        };
        Insert: {
          channel: string;
          created_at?: string;
          id?: string;
          idempotency_key: string;
          payment_method?: string;
          status?: string;
          total_paise: number;
          user_id: string;
        };
        Update: {
          channel?: string;
          created_at?: string;
          id?: string;
          idempotency_key?: string;
          payment_method?: string;
          status?: string;
          total_paise?: number;
          user_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "orders_user_id_fkey";
            columns: ["user_id"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
        ];
      };
      payments: {
        Row: {
          amount_paise: number;
          created_at: string;
          id: string;
          provider: string;
          provider_ref: string;
          purpose: string;
          purpose_id: string | null;
          status: string;
          updated_at: string;
          user_id: string | null;
          provider_payment_id: string | null;
          failure_reason: string | null;
          wallet_tx_id: number | null;
        };
        Insert: {
          amount_paise: number;
          created_at?: string;
          id?: string;
          provider: string;
          provider_ref: string;
          purpose: string;
          purpose_id?: string | null;
          status?: string;
          updated_at?: string;
          user_id?: string | null;
          provider_payment_id?: string | null;
          failure_reason?: string | null;
          wallet_tx_id?: number | null;
        };
        Update: {
          amount_paise?: number;
          created_at?: string;
          id?: string;
          provider?: string;
          provider_ref?: string;
          purpose?: string;
          purpose_id?: string | null;
          status?: string;
          updated_at?: string;
          user_id?: string | null;
          provider_payment_id?: string | null;
          failure_reason?: string | null;
          wallet_tx_id?: number | null;
        };
        Relationships: [
          {
            foreignKeyName: "payments_user_id_fkey";
            columns: ["user_id"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "payments_wallet_tx_id_fkey";
            columns: ["wallet_tx_id"];
            isOneToOne: false;
            referencedRelation: "wallet_transactions";
            referencedColumns: ["id"];
          },
        ];
      };
      products: {
        Row: {
          active: boolean;
          category: string;
          created_at: string;
          description: string;
          id: string;
          image_url: string | null;
          max_resale_paise: number | null;
          min_resale_paise: number | null;
          name: string;
          retail_paise: number;
          slug: string;
          wholesale_paise: number;
        };
        Insert: {
          active?: boolean;
          category?: string;
          created_at?: string;
          description?: string;
          id?: string;
          image_url?: string | null;
          max_resale_paise?: number | null;
          min_resale_paise?: number | null;
          name: string;
          retail_paise: number;
          slug: string;
          wholesale_paise: number;
        };
        Update: {
          active?: boolean;
          category?: string;
          created_at?: string;
          description?: string;
          id?: string;
          image_url?: string | null;
          max_resale_paise?: number | null;
          min_resale_paise?: number | null;
          name?: string;
          retail_paise?: number;
          slug?: string;
          wholesale_paise?: number;
        };
        Relationships: [];
      };
      profiles: {
        Row: {
          created_at: string;
          id: string;
          status: string;
          username: string;
        };
        Insert: {
          created_at?: string;
          id: string;
          status?: string;
          username: string;
        };
        Update: {
          created_at?: string;
          id?: string;
          status?: string;
          username?: string;
        };
        Relationships: [];
      };
      payment_events: {
        Row: { id: string; provider: string; event_type: string; received_at: string };
        Insert: { id: string; provider: string; event_type: string; received_at?: string };
        Update: { id?: string; provider?: string; event_type?: string; received_at?: string };
        Relationships: [];
      };
      rate_limits: {
        Row: {
          bucket: string;
          hits: number;
          window_start: string;
        };
        Insert: {
          bucket: string;
          hits?: number;
          window_start?: string;
        };
        Update: {
          bucket?: string;
          hits?: number;
          window_start?: string;
        };
        Relationships: [];
      };
      reseller_memberships: {
        Row: {
          created_at: string;
          expires_at: string | null;
          id: string;
          payment_reference: string | null;
          plan_id: string;
          price_paise: number;
          review_note: string | null;
          reviewed_by: string | null;
          starts_at: string | null;
          status: string;
          user_id: string;
        };
        Insert: {
          created_at?: string;
          expires_at?: string | null;
          id?: string;
          payment_reference?: string | null;
          plan_id: string;
          price_paise: number;
          review_note?: string | null;
          reviewed_by?: string | null;
          starts_at?: string | null;
          status?: string;
          user_id: string;
        };
        Update: {
          created_at?: string;
          expires_at?: string | null;
          id?: string;
          payment_reference?: string | null;
          plan_id?: string;
          price_paise?: number;
          review_note?: string | null;
          reviewed_by?: string | null;
          starts_at?: string | null;
          status?: string;
          user_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "reseller_memberships_plan_id_fkey";
            columns: ["plan_id"];
            isOneToOne: false;
            referencedRelation: "membership_plans";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "reseller_memberships_user_id_fkey";
            columns: ["user_id"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
        ];
      };
      reseller_pricing: {
        Row: {
          product_id: string;
          selling_paise: number;
          updated_at: string;
          user_id: string;
        };
        Insert: {
          product_id: string;
          selling_paise: number;
          updated_at?: string;
          user_id: string;
        };
        Update: {
          product_id?: string;
          selling_paise?: number;
          updated_at?: string;
          user_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "reseller_pricing_product_id_fkey";
            columns: ["product_id"];
            isOneToOne: false;
            referencedRelation: "products";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "reseller_pricing_user_id_fkey";
            columns: ["user_id"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
        ];
      };
      support_messages: {
        Row: {
          author_id: string;
          body: string;
          created_at: string;
          id: string;
          is_staff: boolean;
          ticket_id: string;
        };
        Insert: {
          author_id: string;
          body: string;
          created_at?: string;
          id?: string;
          is_staff?: boolean;
          ticket_id: string;
        };
        Update: {
          author_id?: string;
          body?: string;
          created_at?: string;
          id?: string;
          is_staff?: boolean;
          ticket_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "support_messages_ticket_id_fkey";
            columns: ["ticket_id"];
            isOneToOne: false;
            referencedRelation: "support_tickets";
            referencedColumns: ["id"];
          },
        ];
      };
      support_tickets: {
        Row: {
          created_at: string;
          id: string;
          status: string;
          subject: string;
          updated_at: string;
          user_id: string;
        };
        Insert: {
          created_at?: string;
          id?: string;
          status?: string;
          subject: string;
          updated_at?: string;
          user_id: string;
        };
        Update: {
          created_at?: string;
          id?: string;
          status?: string;
          subject?: string;
          updated_at?: string;
          user_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "support_tickets_user_id_fkey";
            columns: ["user_id"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
        ];
      };
      user_roles: {
        Row: {
          created_at: string;
          id: string;
          role: Database["public"]["Enums"]["app_role"];
          user_id: string;
        };
        Insert: {
          created_at?: string;
          id?: string;
          role: Database["public"]["Enums"]["app_role"];
          user_id: string;
        };
        Update: {
          created_at?: string;
          id?: string;
          role?: Database["public"]["Enums"]["app_role"];
          user_id?: string;
        };
        Relationships: [];
      };
      wallet_accounts: {
        Row: {
          balance_paise: number;
          updated_at: string;
          user_id: string;
        };
        Insert: {
          balance_paise?: number;
          updated_at?: string;
          user_id: string;
        };
        Update: {
          balance_paise?: number;
          updated_at?: string;
          user_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "wallet_accounts_user_id_fkey";
            columns: ["user_id"];
            isOneToOne: true;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
        ];
      };
      wallet_transactions: {
        Row: {
          amount_paise: number;
          balance_after_paise: number;
          created_at: string;
          id: number;
          reference_id: string | null;
          type: string;
          user_id: string;
        };
        Insert: {
          amount_paise: number;
          balance_after_paise: number;
          created_at?: string;
          id?: never;
          reference_id?: string | null;
          type: string;
          user_id: string;
        };
        Update: {
          amount_paise?: number;
          balance_after_paise?: number;
          created_at?: string;
          id?: never;
          reference_id?: string | null;
          type?: string;
          user_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "wallet_transactions_user_id_fkey";
            columns: ["user_id"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
        ];
      };
      notifications: {
        Row: {
          id: string;
          user_id: string;
          event_key: string;
          title: string;
          body: string;
          destination: string;
          read_at: string | null;
          created_at: string;
        };
        Insert: {
          id?: string;
          user_id: string;
          event_key: string;
          title: string;
          body: string;
          destination?: string;
          read_at?: string | null;
          created_at?: string;
        };
        Update: {
          id?: string;
          user_id?: string;
          event_key?: string;
          title?: string;
          body?: string;
          destination?: string;
          read_at?: string | null;
          created_at?: string;
        };
        Relationships: [];
      };
    };
    Views: {
      [_ in never]: never;
    };
    Functions: {
      update_username: {
        Args: { _user: string; _new_username: string };
        Returns: undefined;
      };
      active_membership: {
        Args: { _user: string };
        Returns: {
          created_at: string;
          expires_at: string | null;
          id: string;
          payment_reference: string | null;
          plan_id: string;
          price_paise: number;
          review_note: string | null;
          reviewed_by: string | null;
          starts_at: string | null;
          status: string;
          user_id: string;
        };
        SetofOptions: {
          from: "*";
          to: "reseller_memberships";
          isOneToOne: true;
          isSetofReturn: false;
        };
      };
      admin_refund_order: {
        Args: { _admin: string; _note: string; _order: string };
        Returns: undefined;
      };
      admin_review_deposit: {
        Args: { _admin: string; _approve: boolean; _id: string; _note: string };
        Returns: undefined;
      };
      admin_review_membership: {
        Args: { _action: string; _admin: string; _id: string; _note: string };
        Returns: undefined;
      };
      claim_first_admin: { Args: { _user: string }; Returns: boolean };
      has_role: {
        Args: {
          _role: Database["public"]["Enums"]["app_role"];
          _user_id: string;
        };
        Returns: boolean;
      };
      hit_rate_limit: {
        Args: { _bucket: string; _max: number; _window_seconds: number };
        Returns: boolean;
      };
      product_stock: {
        Args: never;
        Returns: {
          available: number;
          product_id: string;
        }[];
      };
      purchase_keys: {
        Args: { _idem: string; _product: string; _qty: number; _user: string };
        Returns: string;
      };
      settle_razorpay_payment: {
        Args: { _order_ref: string; _payment_id: string; _amount: number };
        Returns: string;
      };
      fail_razorpay_payment: {
        Args: { _order_ref: string; _payment_id: string | null; _reason: string };
        Returns: undefined;
      };
      expire_user_memberships: { Args: { _user: string }; Returns: undefined };
      buy_membership_with_wallet: {
        Args: { _user: string; _plan: string; _idem: string };
        Returns: string;
      };
      write_audit: {
        Args: {
          _action: string;
          _actor: string | null;
          _id: string;
          _meta?: Json;
          _type: string;
        };
        Returns: undefined;
      };
    };
    Enums: {
      app_role: "customer" | "reseller" | "admin";
    };
    CompositeTypes: {
      [_ in never]: never;
    };
  };
};

type DatabaseWithoutInternals = Omit<Database, "__InternalSupabase">;

type DefaultSchema = DatabaseWithoutInternals[Extract<keyof Database, "public">];

export type Tables<
  DefaultSchemaTableNameOrOptions extends
    | keyof (DefaultSchema["Tables"] & DefaultSchema["Views"])
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals;
  }
    ? keyof (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
        DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals;
}
  ? (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
      DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])[TableName] extends {
      Row: infer R;
    }
    ? R
    : never
  : DefaultSchemaTableNameOrOptions extends keyof (DefaultSchema["Tables"] & DefaultSchema["Views"])
    ? (DefaultSchema["Tables"] & DefaultSchema["Views"])[DefaultSchemaTableNameOrOptions] extends {
        Row: infer R;
      }
      ? R
      : never
    : never;

export type TablesInsert<
  DefaultSchemaTableNameOrOptions extends
    keyof DefaultSchema["Tables"] | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals;
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals;
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Insert: infer I;
    }
    ? I
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Insert: infer I;
      }
      ? I
      : never
    : never;

export type TablesUpdate<
  DefaultSchemaTableNameOrOptions extends
    keyof DefaultSchema["Tables"] | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals;
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals;
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Update: infer U;
    }
    ? U
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Update: infer U;
      }
      ? U
      : never
    : never;

export type Enums<
  DefaultSchemaEnumNameOrOptions extends
    keyof DefaultSchema["Enums"] | { schema: keyof DatabaseWithoutInternals },
  EnumName extends (DefaultSchemaEnumNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals;
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"]
    : never) = never,
> = DefaultSchemaEnumNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals;
}
  ? DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"][EnumName]
  : DefaultSchemaEnumNameOrOptions extends keyof DefaultSchema["Enums"]
    ? DefaultSchema["Enums"][DefaultSchemaEnumNameOrOptions]
    : never;

export type CompositeTypes<
  PublicCompositeTypeNameOrOptions extends
    keyof DefaultSchema["CompositeTypes"] | { schema: keyof DatabaseWithoutInternals },
  CompositeTypeName extends (PublicCompositeTypeNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals;
  }
    ? keyof DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"]
    : never) = never,
> = PublicCompositeTypeNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals;
}
  ? DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"][CompositeTypeName]
  : PublicCompositeTypeNameOrOptions extends keyof DefaultSchema["CompositeTypes"]
    ? DefaultSchema["CompositeTypes"][PublicCompositeTypeNameOrOptions]
    : never;

export const Constants = {
  public: {
    Enums: {
      app_role: ["customer", "reseller", "admin"],
    },
  },
} as const;
