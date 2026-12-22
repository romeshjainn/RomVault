-- Failed and locked-out sign-ins appear in the owner's security activity. The server writes them with the
-- service role, at most one of each kind every six hours. Until this is applied those inserts are refused
-- and sign-in works as before. Safe to run again, but only while this is the newest migration that lists the kinds.

alter table public.security_events
  drop constraint if exists security_events_kind_check,
  add constraint security_events_kind_check check (kind in (
    'signed_in', 'signed_out', 'account_password_changed', 'password_reset',
    'session_revoked', 'other_sessions_revoked', 'all_sessions_revoked',
    'master_password_changed', 'recovery_used', 'recovery_key_regenerated',
    'offline_enabled', 'offline_disabled', 'backup_exported', 'backup_restored', 'device_removed',
    'remote_recovery_set', 'remote_recovery_removed', 'remote_recovery_opened',
    'remote_recovery_used', 'remote_recovery_locked',
    'sign_in_failed', 'sign_in_locked'
  ));
