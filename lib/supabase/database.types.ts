export type Json = string | number | boolean | null | { [key: string]: Json | undefined } | Json[];

export type VaultCollection =
  | "documents"
  | "vehicles"
  | "bankAccounts"
  | "debitCards"
  | "creditCards"
  | "credentials"
  | "contacts"
  | "notes"
  | "holdings"
  | "reminders"
  | "transactions"
  | "debts"
  | "shares"
  | "profile"
  | "preferences";

export type ShareAccessAction =
  | "viewed"
  | "downloaded"
  | "denied_password"
  | "denied_expired"
  | "denied_revoked";

export type SecurityEventKind =
  | "signed_in"
  | "signed_out"
  | "account_password_changed"
  | "password_reset"
  | "session_revoked"
  | "other_sessions_revoked"
  | "all_sessions_revoked"
  | "master_password_changed"
  | "recovery_used"
  | "recovery_key_regenerated"
  | "offline_enabled"
  | "offline_disabled"
  | "backup_exported"
  | "backup_restored"
  | "device_removed"
  | "remote_recovery_set"
  | "remote_recovery_removed"
  | "remote_recovery_opened"
  | "remote_recovery_used"
  | "remote_recovery_locked"
  | "sign_in_failed"
  | "sign_in_locked";

export type ClientSecurityEventKind = Extract<
  SecurityEventKind,
  | "master_password_changed"
  | "recovery_used"
  | "recovery_key_regenerated"
  | "offline_enabled"
  | "offline_disabled"
  | "backup_exported"
  | "backup_restored"
  | "device_removed"
>;

export type MySession = {
  id: string;
  created_at: string | null;
  last_active_at: string | null;
  user_agent: string | null;
  ip: string | null;
  not_after: string | null;
  is_current: boolean;
};

export type StoredEnvelope = { v: 1; iv: string; ct: string };

export type StoredKdfParams = {
  alg: "argon2id";
  v: 19;
  memoryKiB: number;
  iterations: number;
  parallelism: number;
  salt: string;
};

export type VaultUpsertResult = {
  status: "ok" | "conflict";
  revision: number;
  seq: number | null;
  server_envelope: StoredEnvelope | null;
  server_deleted: boolean | null;
  server_client_updated_at: string | null;
};

export type Database = {
  __InternalSupabase: {
    PostgrestVersion: "13";
  };
  public: {
    Tables: {
      vault_keyring: {
        Row: {
          user_id: string;
          kdf: StoredKdfParams;
          wrapped_key: StoredEnvelope;
          wrapped_key_recovery: StoredEnvelope | null;
          key_version: number;
          unlock_epoch: number;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          user_id: string;
          kdf: StoredKdfParams;
          wrapped_key: StoredEnvelope;
          wrapped_key_recovery?: StoredEnvelope | null;
          key_version?: number;
        };
        Update: {
          user_id?: string;
          kdf?: StoredKdfParams;
          wrapped_key?: StoredEnvelope;
          wrapped_key_recovery?: StoredEnvelope | null;
          key_version?: number;
        };
        Relationships: [];
      };
      vault_items: {
        Row: {
          user_id: string;
          id: string;
          collection: VaultCollection;
          envelope: StoredEnvelope | null;
          revision: number;
          deleted: boolean;
          key_version: number;
          client_updated_at: string | null;
          updated_at: string;
          seq: number;
        };
        Insert: {
          user_id: string;
          id: string;
          collection: VaultCollection;
          envelope?: StoredEnvelope | null;
          deleted?: boolean;
          key_version?: number;
          client_updated_at?: string | null;
        };
        Update: {
          envelope?: StoredEnvelope | null;
          deleted?: boolean;
          key_version?: number;
          client_updated_at?: string | null;
        };
        Relationships: [];
      };
      vault_item_revisions: {
        Row: {
          user_id: string;
          item_id: string;
          revision: number;
          envelope: StoredEnvelope | null;
          deleted: boolean;
          created_at: string;
        };
        Insert: never;
        Update: never;
        Relationships: [
          {
            foreignKeyName: "vault_item_revisions_user_id_item_id_fkey";
            columns: ["user_id", "item_id"];
            isOneToOne: false;
            referencedRelation: "vault_items";
            referencedColumns: ["user_id", "id"];
          },
        ];
      };
      attachments: {
        Row: {
          id: string;
          user_id: string;
          item_id: string | null;
          size_bytes: number;
          sha256: string;
          wrapped_key: StoredEnvelope;
          deleted: boolean;
          created_at: string;
          updated_at: string;
          seq: number;
        };
        Insert: {
          id: string;
          user_id: string;
          item_id?: string | null;
          size_bytes: number;
          sha256: string;
          wrapped_key: StoredEnvelope;
          deleted?: boolean;
        };
        Update: {
          item_id?: string | null;
          wrapped_key?: StoredEnvelope;
          deleted?: boolean;
        };
        Relationships: [];
      };
      shares: {
        Row: {
          id: string;
          user_id: string;
          token_hash: string;
          password_hash: string | null;
          expires_at: string;
          revoked_at: string | null;
          allow_download: boolean;
          max_views: number | null;
          view_count: number;
          created_at: string;
        };
        Insert: {
          id?: string;
          user_id: string;
          token_hash: string;
          password_hash?: string | null;
          expires_at: string;
          allow_download?: boolean;
          max_views?: number | null;
        };
        Update: {
          revoked_at?: string | null;
          view_count?: number;
        };
        Relationships: [];
      };
      share_access_log: {
        Row: {
          id: number;
          share_id: string;
          user_id: string;
          action: ShareAccessAction;
          device: string | null;
          at: string;
        };
        Insert: {
          share_id: string;
          user_id?: string;
          action: ShareAccessAction;
          device?: string | null;
        };
        Update: never;
        Relationships: [
          {
            foreignKeyName: "share_access_log_share_id_fkey";
            columns: ["share_id"];
            isOneToOne: false;
            referencedRelation: "shares";
            referencedColumns: ["id"];
          },
        ];
      };
      devices: {
        Row: {
          id: string;
          user_id: string;
          label: string;
          created_at: string;
          last_seen_at: string;
          offline_enabled: boolean;
          trusted: boolean;
          session_id: string | null;
          revoked_at: string | null;
        };
        Insert: {
          id?: string;
          user_id: string;
          label: string;
          last_seen_at?: string;
          offline_enabled?: boolean;
          trusted?: boolean;
        };
        Update: {
          id?: string;
          user_id?: string;
          label?: string;
          last_seen_at?: string;
          offline_enabled?: boolean;
          trusted?: boolean;
          session_id?: string | null;
          revoked_at?: string | null;
        };
        Relationships: [];
      };
      security_events: {
        Row: {
          id: number;
          user_id: string;
          kind: SecurityEventKind;
          at: string;
          device: string | null;
          approx_location: string | null;
          session_id: string | null;
        };
        Insert: {
          user_id: string;
          kind: SecurityEventKind;
          device?: string | null;
          approx_location?: string | null;
          session_id?: string | null;
        };
        Update: never;
        Relationships: [];
      };
      vault_recovery: {
        Row: {
          user_id: string;
          sealed: string;
          answers_kdf: Json;
          answers_mac: string;
          answers_wrapped: Json;
          proof_mac: string;
          failures: number;
          lockouts: number;
          locked_until: string | null;
          updated_at: string;
        };
        Insert: {
          user_id: string;
          sealed: string;
          answers_kdf: Json;
          answers_mac: string;
          answers_wrapped: Json;
          proof_mac: string;
          failures?: number;
          lockouts?: number;
          locked_until?: string | null;
          updated_at?: string;
        };
        Update: {
          sealed?: string;
          answers_kdf?: Json;
          answers_mac?: string;
          answers_wrapped?: Json;
          proof_mac?: string;
          failures?: number;
          lockouts?: number;
          locked_until?: string | null;
          updated_at?: string;
        };
        Relationships: [];
      };
      vault_owner: {
        Row: {
          singleton: boolean;
          login_email: string;
          user_id: string | null;
          password_set_at: string | null;
          created_at: string;
        };
        Insert: {
          singleton: true;
        };
        Update: never;
        Relationships: [];
      };
      rate_limits: {
        Row: {
          key: string;
          window_start: string;
          count: number;
        };
        Insert: {
          key: string;
          window_start?: string;
          count?: number;
        };
        Update: {
          key?: string;
          window_start?: string;
          count?: number;
        };
        Relationships: [];
      };
    };
    Views: {
      [_ in never]: never;
    };
    Functions: {
      vault_upsert_item: {
        Args: {
          p_id: string;
          p_collection: VaultCollection;
          p_envelope: StoredEnvelope | null;
          p_base_revision: number;
          p_deleted?: boolean;
          p_client_updated_at?: string | null;
        };
        Returns: VaultUpsertResult;
      };
      check_rate_limit: {
        Args: { p_key: string; p_max: number; p_window_seconds: number };
        Returns: boolean;
      };
      share_register_view: {
        Args: { p_share_id: string };
        Returns: boolean;
      };
      purge_expired_shares: {
        Args: { p_grace?: string; p_limit?: number };
        Returns: { share_id: string; user_id: string }[];
      };
      purge_old_revisions: {
        Args: { p_max_age?: string };
        Returns: number;
      };
      purge_rate_limits: {
        Args: { p_older_than?: string };
        Returns: number;
      };
      purge_security_events: {
        Args: { p_max_age?: string };
        Returns: number;
      };
      list_orphan_storage_objects: {
        Args: { p_grace?: string; p_limit?: number };
        Returns: { bucket_id: string; name: string }[];
      };
      vault_storage_has_room: {
        Args: { p_bucket: string };
        Returns: boolean;
      };
      vault_session_active: {
        Args: Record<PropertyKey, never>;
        Returns: boolean;
      };
      vault_request_session_id: {
        Args: Record<PropertyKey, never>;
        Returns: string | null;
      };
      list_my_sessions: {
        Args: Record<PropertyKey, never>;
        Returns: MySession[];
      };
      vault_migration_status: {
        Args: Record<PropertyKey, never>;
        Returns: { version: string; name: string | null }[];
      };
      revoke_my_session: {
        Args: { p_session_id: string };
        Returns: boolean;
      };
      revoke_my_other_sessions: {
        Args: Record<PropertyKey, never>;
        Returns: number;
      };
      revoke_all_my_sessions: {
        Args: Record<PropertyKey, never>;
        Returns: number;
      };
      record_security_event: {
        Args: { p_kind: ClientSecurityEventKind; p_device?: string | null };
        Returns: boolean;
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

export type Tables<T extends keyof PublicSchema["Tables"]> = PublicSchema["Tables"][T]["Row"];
export type TablesInsert<T extends keyof PublicSchema["Tables"]> = PublicSchema["Tables"][T]["Insert"];
export type TablesUpdate<T extends keyof PublicSchema["Tables"]> = PublicSchema["Tables"][T]["Update"];
export type DbFunctions = PublicSchema["Functions"];
