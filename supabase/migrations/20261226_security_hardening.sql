-- ============================================================================
-- Security hardening migration  (review, then run in the Supabase SQL editor)
-- Safe to re-run. NOT yet executed against your database.
-- Constraints are added NOT VALID so existing rows cannot make this fail;
-- run the VALIDATE statements at the bottom after checking your data.
-- ============================================================================

-- 1. Profiles: sane input limits ---------------------------------------------
alter table public.profiles drop constraint if exists profiles_username_format;
alter table public.profiles add constraint profiles_username_format
  check (username is null or username ~ '^[A-Za-z0-9_]{3,24}$') not valid;

alter table public.profiles drop constraint if exists profiles_display_name_len;
alter table public.profiles add constraint profiles_display_name_len
  check (display_name is null or char_length(display_name) <= 40) not valid;

alter table public.profiles drop constraint if exists profiles_avatar_url_https;
alter table public.profiles add constraint profiles_avatar_url_https
  check (avatar_url is null or (avatar_url ~ '^https://' and char_length(avatar_url) <= 500)) not valid;

-- Update policy now also has WITH CHECK (users cannot hand a row to someone else)
drop policy if exists "Users can update own profile" on public.profiles;
create policy "Users can update own profile"
  on public.profiles for update
  using (auth.uid() = id)
  with check (auth.uid() = id);

-- 2. Signup trigger: pin search_path, fully qualify, trim input ---------------
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.profiles (id, display_name)
  values (new.id, left(new.raw_user_meta_data ->> 'display_name', 40));
  return new;
end;
$$;
revoke all on function public.handle_new_user() from public, anon, authenticated;

-- 3. Game results: validate what clients can write ---------------------------
alter table public.game_results drop constraint if exists game_results_game_type_known;
alter table public.game_results add constraint game_results_game_type_known
  check (game_type in ('wordle','tetris','voxel-tetris','sudoku','wordsearch','word-search','puzzle','maze')) not valid;

alter table public.game_results drop constraint if exists game_results_ranges;
alter table public.game_results add constraint game_results_ranges
  check (
    (score is null or score between 0 and 100000000) and
    (attempts is null or attempts between 0 and 100) and
    (time_seconds is null or time_seconds between 0 and 86400)
  ) not valid;

-- Per-user rate limit: max 30 inserts per minute (blocks leaderboard flooding)
create or replace function public.game_results_rate_limit()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if (select count(*) from public.game_results
        where user_id = new.user_id and played_at > now() - interval '1 minute') >= 30 then
    raise exception 'rate limit exceeded' using errcode = 'P0001';
  end if;
  return new;
end;
$$;
drop trigger if exists game_results_rate_limit_trg on public.game_results;
create trigger game_results_rate_limit_trg
  before insert on public.game_results
  for each row execute function public.game_results_rate_limit();

-- 4. Views: run with the CALLER's rights so RLS is honoured (Postgres 15+) ----
alter view public.user_game_stats    set (security_invoker = true);
alter view public.daily_leaderboard  set (security_invoker = true);
alter view public.alltime_leaderboard set (security_invoker = true);

-- 5. Security event log (decoy routes + client-side tripwires) -------------------
create table if not exists public.security_events (
  id          bigint generated always as identity primary key,
  created_at  timestamptz not null default now(),
  kind        text not null,
  path        text,
  ua          text,
  ip_hash     text,           -- sha256(ip || current_date): unlinkable across days
  meta        jsonb not null default '{}'::jsonb
);
alter table public.security_events enable row level security;
-- No policies on purpose: nobody can read or write this table through the API.
revoke all on public.security_events from anon, authenticated;
create index if not exists security_events_created_idx on public.security_events (created_at desc);

create or replace function public.log_security_event(
  p_kind text,
  p_path text default null,
  p_meta jsonb default '{}'::jsonb
) returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_headers jsonb;
  v_ip text;
begin
  -- Only accept known event kinds and bounded input
  if p_kind is null or p_kind not in ('probe_route','probe_form','probe_link','sec_puzzle_solved','csp_violation') then
    return;
  end if;
  -- Global flood guard: at most 120 events / minute
  if (select count(*) from public.security_events where created_at > now() - interval '1 minute') >= 120 then
    return;
  end if;
  if pg_column_size(coalesce(p_meta, '{}'::jsonb)) > 2048 then
    p_meta := '{}'::jsonb;
  end if;

  begin
    v_headers := coalesce(nullif(current_setting('request.headers', true), ''), '{}')::jsonb;
  exception when others then
    v_headers := '{}'::jsonb;
  end;
  v_ip := split_part(coalesce(v_headers ->> 'x-forwarded-for', ''), ',', 1);

  insert into public.security_events (kind, path, ua, ip_hash, meta)
  values (
    p_kind,
    left(p_path, 200),
    left(v_headers ->> 'user-agent', 300),
    case when v_ip <> '' then encode(sha256(convert_to(v_ip || current_date::text, 'UTF8')), 'hex') end,
    coalesce(p_meta, '{}'::jsonb)
  );
end;
$$;
revoke all on function public.log_security_event(text, text, jsonb) from public;
grant execute on function public.log_security_event(text, text, jsonb) to anon, authenticated;

-- 6. get_user_streak: pin search_path (only if the function exists) -----------
do $$
begin
  if to_regprocedure('public.get_user_streak(uuid,text)') is not null then
    alter function public.get_user_streak(uuid, text) set search_path = public;
  end if;
end $$;

-- ============================================================================
-- After checking existing rows, validate the constraints:
--   alter table public.profiles     validate constraint profiles_username_format;
--   alter table public.profiles     validate constraint profiles_display_name_len;
--   alter table public.profiles     validate constraint profiles_avatar_url_https;
--   alter table public.game_results validate constraint game_results_game_type_known;
--   alter table public.game_results validate constraint game_results_ranges;
-- Read logged probe hits in the dashboard:
--   select * from public.security_events order by created_at desc limit 100;
-- Also in the Supabase dashboard: enable email confirmation, set min password
-- length >= 10, enable leaked-password protection, and CAPTCHA on sign-up.
-- ============================================================================
