# Probe Log Edge Function

Logs automated scanner requests (`/.env`, `/wp-login.php`, `/phpmyadmin/`, `/.git/`, etc.) from non-JS clients into `public.security_events` with `source = 'edge'`, and returns realistic decoy responses.

## Privacy & Safety Guarantees

- **No raw IPs**: Client IPs are hashed with SHA-256 using a daily rotating salt (`YYYY-MM-DD` + `PROBE_LOG_SALT`). Hashes cannot be linked across days.
- **No request bodies or credentials**: Only `meta.method` and `meta.bodyBytes` (from `Content-Length`) are recorded.
- **Flood guard**: Skips database inserts if more than 300 rows were written to `public.security_events` in the last 60 seconds.
- **Non-indexable**: Every response sets `X-Robots-Tag: noindex, nofollow` and `Cache-Control: no-store`.

## Prerequisites

Apply both migrations in the Supabase SQL Editor first:

1. `supabase/migrations/20261226_security_hardening.sql`
2. `supabase/migrations/20261227_security_events_source.sql`

## Deploy

1. Link your Supabase project (if not already linked):
   ```bash
   supabase link --project-ref YOUR_PROJECT_REF
   ```

2. Set a random `PROBE_LOG_SALT` secret (`SUPABASE_URL` and `SUPABASE_SERVICE_ROLE_KEY` are injected automatically by Supabase):
   ```bash
   supabase secrets set PROBE_LOG_SALT="$(openssl rand -hex 32)"
   ```
   On PowerShell:
   ```powershell
   $salt = -join ((1..32) | ForEach-Object { '{0:x2}' -f (Get-Random -Maximum 256) })
   supabase secrets set "PROBE_LOG_SALT=$salt"
   ```

3. Deploy with `--no-verify-jwt` so unauthenticated scanners can hit the endpoint:
   ```bash
   supabase functions deploy probe-log --no-verify-jwt
   ```

4. Configure Amplify "Rewrites and redirects" using `docs/amplify-rewrites.json` (replace `YOUR_PROJECT_REF` with your Supabase project ref).

## Optional: Upgrade the `.env` Decoy with a Canarytoken

In `index.ts`, locate `CANARY_TOKEN_URL_HERE` inside `FAKE_ENV`:

1. Visit https://canarytokens.org/generate and create an **AWS Keys** token.
2. Replace `AWS_ACCESS_KEY_ID` and `AWS_SECRET_ACCESS_KEY` in `FAKE_ENV` with the generated token keys.
3. Optionally create a **DNS** canarytoken and use its hostname as `DB_HOST`.
4. Re-deploy: `supabase functions deploy probe-log --no-verify-jwt`.

## Smoke Test

```bash
# Fake .env
curl -i "https://YOUR_PROJECT_REF.supabase.co/functions/v1/probe-log?p=/.env"

# Fake wp-login.php
curl -i -X POST -d "log=admin&pwd=test" "https://YOUR_PROJECT_REF.supabase.co/functions/v1/probe-log?p=/wp-login.php"

# Generic 403
curl -i "https://YOUR_PROJECT_REF.supabase.co/functions/v1/probe-log?p=/actuator/env"
```

Verify rows in the Supabase SQL Editor:
```sql
select created_at, source, kind, path, ua, left(ip_hash, 12) as ip_hash_prefix, meta
from public.security_events
order by created_at desc
limit 20;
```
