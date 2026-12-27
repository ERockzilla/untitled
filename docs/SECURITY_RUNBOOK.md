# Security Hardening Runbook

Ordered owner checklist for **Untitled** (`rocksystems.cloud` / `d.rocksystems.cloud`).
Security contact: `eric@medev.ai`.

---

## 1. Supabase Database & Auth

1. **Run the precheck** (read-only) in the Supabase SQL Editor:
   - Execute `supabase/migrations/PRECHECK_20261226.sql`.
   - Confirm `server_version` is **Postgres 15+** (needed for `security_invoker = true` on views).
   - If any query returns violating rows, review and run the suggested cleanup `UPDATE`s.
2. **Apply migrations** in order in the Supabase SQL Editor:
   - `supabase/migrations/20261226_security_hardening.sql`
   - `supabase/migrations/20261227_security_events_source.sql`
3. **Validate constraints** (once precheck returns 0 rows):
   ```sql
   alter table public.profiles     validate constraint profiles_username_format;
   alter table public.profiles     validate constraint profiles_display_name_len;
   alter table public.profiles     validate constraint profiles_avatar_url_https;
   alter table public.game_results validate constraint game_results_game_type_known;
   alter table public.game_results validate constraint game_results_ranges;
   ```
4. **Deploy the probe-log Edge Function** (see `supabase/functions/probe-log/README.md`):
   ```bash
   supabase secrets set PROBE_LOG_SALT="<64-hex-char-random-string>"
   supabase functions deploy probe-log --no-verify-jwt
   ```
5. **Harden Supabase Auth settings** (Dashboard -> Authentication):
   - **Providers -> Email**: Enable **Confirm email**.
   - **Passwords**: Set minimum password length to **>= 10** and enable **Leaked password protection** (HaveIBeenPwned).
   - **Attack Protection**: Enable **CAPTCHA** (Cloudflare Turnstile or hCaptcha) on sign-up / sign-in / password reset.
   - **Sessions / JWT**: Keep JWT expiry reasonable (e.g., `3600` seconds) and enable refresh-token reuse detection.
6. **Run Supabase Security Advisor** (Dashboard -> Advisors -> Security Advisor) and resolve any remaining warnings (e.g., unindexed RLS columns, mutable `search_path`, or exposed tables).

---

## 2. AWS Amplify Hosting & WAF

1. **Configure Rewrites and Redirects** (Amplify Console -> Hosting -> Rewrites and redirects -> Open text editor):
   - Copy `docs/amplify-rewrites.json`, replace every `YOUR_PROJECT_REF` with your Supabase project ref, and save.
   - Confirm the SPA fallback rule is **last** and that `/.well-known/security.txt` and `/.well-known/canary.txt` still return `200 text/plain`.
2. **Enable Access Logs**:
   - In Amplify Hosting -> Monitoring / Access logs, enable access log delivery to an S3 bucket (with lifecycle retention, e.g., 30–90 days).
3. **Attach AWS WAF** (Amplify Hosting -> Firewall / AWS WAF Web ACL):
   - Add AWS Managed Rule Groups:
     - `AWSManagedRulesCommonRuleSet`
     - `AWSManagedRulesKnownBadInputsRuleSet`
     - `AWSManagedRulesAmazonIpReputationList`
   - Add a **Rate-based rule** (e.g., block or challenge IPs exceeding `1500` requests per 5 minutes; optionally add a tighter rule for scanner/decoy paths).

---

## 3. GitHub Repository Controls

1. **Settings -> Code security**:
   - Enable **Secret scanning** and **Push protection**.
   - Enable **Private vulnerability reporting** (aligns with `/.well-known/security.txt` and `SECURITY.md`).
   - Enable **CodeQL** default setup (JavaScript/TypeScript).
   - Enable **Dependabot alerts** and **Dependabot security updates**.
2. **Settings -> Branches -> Branch protection (`main`)**:
   - Require pull requests before merging.
   - Require status checks to pass (`build` / `lint` / CodeQL).
   - Disallow force pushes and branch deletions.

---

## 4. Canarytokens (Optional Active Tripwires)

1. Go to https://canarytokens.org/generate and create an **AWS Keys** token (alert email: `eric@medev.ai`).
2. Drop the generated `AWS_ACCESS_KEY_ID` and `AWS_SECRET_ACCESS_KEY` into `FAKE_ENV` in `supabase/functions/probe-log/index.ts` (replacing the `EXAMPLE` keys and `CANARY_TOKEN_URL_HERE` placeholder).
3. Optionally create a **DNS** canarytoken and set `DB_HOST` in `FAKE_ENV` to the generated hostname.
4. Re-deploy: `supabase functions deploy probe-log --no-verify-jwt`.

---

## 5. DNS Hardening (`rocksystems.cloud`)

1. **CAA records**: Restrict certificate issuance to your CA(s), e.g.:
   ```text
   rocksystems.cloud.  IN  CAA  0 issue "amazon.com"
   rocksystems.cloud.  IN  CAA  0 issuewild "amazon.com"
   rocksystems.cloud.  IN  CAA  0 iodef "mailto:eric@medev.ai"
   ```
2. **DNSSEC**: Enable DNSSEC at your DNS host and publish the DS record at your registrar.
3. **`_security` TXT record** (optional discovery complement to `/.well-known/security.txt`):
   ```text
   _security.rocksystems.cloud.  IN  TXT  "security_contact=mailto:eric@medev.ai; security_policy=https://rocksystems.cloud/.well-known/security.txt"
   ```

---

## 6. Promoting `Content-Security-Policy-Report-Only` to Enforced

1. Deploy the current `customHttp.yml` and exercise every route in a clean browser with DevTools open:
   - Home, all games (including 3D Voxel / LED / Rapier physics), Auth flows, Profile, `/sec`, and 404.
2. Watch the console (and `security_events` where `kind = 'csp_violation'`) for violations from:
   - `style-src 'self'` (any remaining `<style>` injection without `'unsafe-inline'`)
   - `require-trusted-types-for 'script'` (any library calling `innerHTML` / `document.write`)
   - `default-src 'none'` (any missing directive such as `media-src` or `manifest-src`)
3. Fix any legitimate violations (or relax only the specific directive needed).
4. Copy the strict policy into `Content-Security-Policy` in `customHttp.yml` and remove `Content-Security-Policy-Report-Only`.

---

## 7. Querying `public.security_events`

Run in the Supabase SQL Editor (service role only; `anon` and `authenticated` have no access):

```sql
-- Latest 50 events
select created_at, source, kind, path, ua, left(ip_hash, 12) as ip_hash, meta
from public.security_events
order by created_at desc
limit 50;

-- Breakdown by source, kind, and path (last 7 days)
select source, kind, path, count(*) as hits
from public.security_events
where created_at > now() - interval '7 days'
group by 1, 2, 3
order by hits desc
limit 50;

-- Top repeat scanners today (ip_hash rotates daily)
select left(ip_hash, 12) as ip_hash, count(*) as hits, array_agg(distinct path) as paths
from public.security_events
where created_at > date_trunc('day', now())
  and ip_hash is not null
group by ip_hash
order by hits desc
limit 25;

-- Client-reported CSP violations
select created_at, path, meta
from public.security_events
where kind = 'csp_violation'
order by created_at desc
limit 50;
```
