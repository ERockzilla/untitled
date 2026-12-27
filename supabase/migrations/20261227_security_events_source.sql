-- ============================================================================
-- Distinguish client-side (browser RPC) vs edge-function probe events.
-- Safe to re-run (idempotent). Run after 20261226_security_hardening.sql.
-- ============================================================================

alter table public.security_events
  add column if not exists source text not null default 'client';

comment on column public.security_events.source is
  'Origin of the security event: client (browser RPC) or edge (probe-log edge function).';
