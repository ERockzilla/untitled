-- ============================================================================
-- Precheck for 20261226_security_hardening.sql  (READ-ONLY)
-- Run this in the Supabase SQL Editor BEFORE validating the NOT VALID
-- constraints in 20261226_security_hardening.sql.
-- ============================================================================

-- 0. Confirm Postgres 15+ (required for ALTER VIEW ... SET (security_invoker = true))
show server_version;

-- 1. profiles_username_format: must be null or ^[A-Za-z0-9_]{3,24}$
select id, username
from public.profiles
where username is not null
  and username !~ '^[A-Za-z0-9_]{3,24}$';

-- Suggested cleanup (uncomment and review before running):
-- update public.profiles
-- set username = null
-- where username is not null
--   and username !~ '^[A-Za-z0-9_]{3,24}$';

-- 2. profiles_display_name_len: must be null or char_length <= 40
select id, display_name, char_length(display_name) as len
from public.profiles
where display_name is not null
  and char_length(display_name) > 40;

-- Suggested cleanup (uncomment and review before running):
-- update public.profiles
-- set display_name = left(display_name, 40)
-- where display_name is not null
--   and char_length(display_name) > 40;

-- 3. profiles_avatar_url_https: must be null or (^https:// and char_length <= 500)
select id, avatar_url, char_length(avatar_url) as len
from public.profiles
where avatar_url is not null
  and (avatar_url !~ '^https://' or char_length(avatar_url) > 500);

-- Suggested cleanup (uncomment and review before running):
-- update public.profiles
-- set avatar_url = null
-- where avatar_url is not null
--   and (avatar_url !~ '^https://' or char_length(avatar_url) > 500);

-- 4. game_results_game_type_known: unknown or null game_type
select game_type, count(*) as row_count
from public.game_results
where game_type is null
   or game_type not in (
     'wordle', 'tetris', 'voxel-tetris', 'sudoku',
     'wordsearch', 'word-search', 'puzzle', 'maze'
   )
group by game_type;

-- Suggested cleanup (either add legitimate game_types to the constraint, or normalize/delete):
-- update public.game_results
-- set game_type = lower(trim(game_type))
-- where game_type is not null
--   and lower(trim(game_type)) in (
--     'wordle', 'tetris', 'voxel-tetris', 'sudoku',
--     'wordsearch', 'word-search', 'puzzle', 'maze'
--   )
--   and game_type <> lower(trim(game_type));

-- 5. game_results_ranges: score [0..100000000], attempts [0..100], time_seconds [0..86400]
select id, user_id, game_type, score, attempts, time_seconds, played_at
from public.game_results
where (score is not null and score not between 0 and 100000000)
   or (attempts is not null and attempts not between 0 and 100)
   or (time_seconds is not null and time_seconds not between 0 and 86400)
limit 100;

-- Suggested cleanup (clamp or null out bogus values after inspection):
-- update public.game_results
-- set
--   score        = case when score is not null and score not between 0 and 100000000 then null else score end,
--   attempts     = case when attempts is not null and attempts not between 0 and 100 then null else attempts end,
--   time_seconds = case when time_seconds is not null and time_seconds not between 0 and 86400 then null else time_seconds end
-- where (score is not null and score not between 0 and 100000000)
--    or (attempts is not null and attempts not between 0 and 100)
--    or (time_seconds is not null and time_seconds not between 0 and 86400);

-- ============================================================================
-- Once every query above returns 0 rows, validate the constraints:
--   alter table public.profiles     validate constraint profiles_username_format;
--   alter table public.profiles     validate constraint profiles_display_name_len;
--   alter table public.profiles     validate constraint profiles_avatar_url_https;
--   alter table public.game_results validate constraint game_results_game_type_known;
--   alter table public.game_results validate constraint game_results_ranges;
-- ============================================================================
