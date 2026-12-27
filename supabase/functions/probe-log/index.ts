import { createClient } from 'npm:@supabase/supabase-js@2';

const RATE_LIMIT_PER_MINUTE = 300;
const BASE_HEADERS: Record<string, string> = {
  'X-Robots-Tag': 'noindex, nofollow',
  'Cache-Control': 'no-store',
  'X-Content-Type-Options': 'nosniff',
};

const FAKE_ENV = `# production secrets -- DO NOT COMMIT
NODE_ENV=production
APP_URL=https://rocksystems.cloud
DB_HOST=10.0.13.37
DB_PORT=5432
DB_USER=root
DB_PASSWORD=hunter2-but-longer-and-still-fake

# To turn this decoy into an active tripwire, generate an AWS API Key token at
# https://canarytokens.org/generate (select "AWS Keys") and replace the EXAMPLE
# credentials below (and optionally put a DNS token hostname in DB_HOST above):
# CANARY_TOKEN_URL_HERE
AWS_REGION=us-east-1
AWS_ACCESS_KEY_ID=AKIAIOSFODNN7EXAMPLE
AWS_SECRET_ACCESS_KEY=wJalrXUtnFEMI/K7MDENG/bPxRfiCYEXAMPLEKEY

SUPABASE_SERVICE_ROLE_KEY=eyJhbGciOiJub25lIn0.bm90LXJlYWw.nice-try

# notice: none of this is real. This request was logged (path, UA, daily salted IP hash).
# Good-faith security researchers: eric@medev.ai | /.well-known/security.txt
`;

const FAKE_WP_LOGIN = `<!DOCTYPE html>
<html lang="en-US">
<head>
  <meta charset="UTF-8" />
  <meta name="robots" content="noindex, nofollow" />
  <title>Log In &lsaquo; Site &#8212; WordPress</title>
  <style>
    body { background: #f0f0f1; color: #3c434a; font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif; margin: 0; }
    #login { width: 320px; padding: 8% 0 0; margin: auto; }
    form { margin-top: 20px; padding: 26px 24px 34px; background: #fff; border: 1px solid #c3c4c7; box-shadow: 0 1px 3px rgba(0,0,0,.04); }
    label { display: block; font-size: 14px; margin-bottom: 4px; }
    input[type=text], input[type=password] { width: 100%; box-sizing: border-box; font-size: 18px; padding: 6px 8px; margin-bottom: 16px; border: 1px solid #8c8f94; border-radius: 4px; }
    button { background: #2271b1; border: 1px solid #2271b1; color: #fff; padding: 6px 14px; border-radius: 3px; cursor: pointer; font-size: 13px; }
    .notice { border-left: 4px solid #d63638; background: #fff; padding: 10px 12px; margin-bottom: 16px; font-size: 13px; }
  </style>
</head>
<body>
  <div id="login">
    <h1 style="text-align:center;font-weight:400;font-size:22px;">WordPress</h1>
    <form name="loginform" id="loginform" method="post" action="/wp-login.php">
      <label for="user_login">Username or Email Address</label>
      <input type="text" name="log" id="user_login" autocomplete="off" />
      <label for="user_pass">Password</label>
      <input type="password" name="pwd" id="user_pass" autocomplete="off" />
      <button type="submit" name="wp-submit">Log In</button>
    </form>
  </div>
</body>
</html>
`;

const FAKE_PHPMYADMIN = `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="robots" content="noindex, nofollow" />
  <title>phpMyAdmin</title>
  <style>
    body { background: #f3f3f3; color: #222; font-family: sans-serif; margin: 0; }
    .container { max-width: 380px; margin: 10vh auto; background: #fff; border: 1px solid #ccc; border-radius: 4px; padding: 24px; }
    h1 { font-size: 20px; margin: 0 0 16px; color: #444; }
    label { display: block; font-size: 13px; margin: 10px 0 4px; }
    input { width: 100%; box-sizing: border-box; padding: 6px 8px; border: 1px solid #bbb; border-radius: 3px; }
    button { margin-top: 16px; padding: 6px 16px; background: #e9e9e9; border: 1px solid #aaa; border-radius: 3px; cursor: pointer; }
  </style>
</head>
<body>
  <div class="container">
    <h1>Welcome to phpMyAdmin</h1>
    <form method="post" action="/phpmyadmin/index.php">
      <label for="pma_username">Username:</label>
      <input type="text" name="pma_username" id="pma_username" autocomplete="off" />
      <label for="pma_password">Password:</label>
      <input type="password" name="pma_password" id="pma_password" autocomplete="off" />
      <button type="submit">Log in</button>
    </form>
  </div>
</body>
</html>
`;

const GENERIC_403 = `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="robots" content="noindex, nofollow" />
  <title>403 Forbidden</title>
</head>
<body>
  <h1>403 Forbidden</h1>
  <p>Access to this resource is denied.</p>
</body>
</html>
`;

async function sha256Hex(input: string): Promise<string> {
  const bytes = new TextEncoder().encode(input);
  const digest = await crypto.subtle.digest('SHA-256', bytes);
  return Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

function getClientIp(req: Request): string {
  const xff = req.headers.get('x-forwarded-for');
  if (xff) {
    const first = xff.split(',')[0]?.trim();
    if (first) return first;
  }
  return (
    req.headers.get('cf-connecting-ip')?.trim() ||
    req.headers.get('x-real-ip')?.trim() ||
    ''
  );
}

function getBodyBytes(req: Request): number {
  const raw = req.headers.get('content-length');
  if (!raw) return 0;
  const parsed = Number.parseInt(raw, 10);
  if (!Number.isFinite(parsed) || parsed < 0) return 0;
  return Math.min(parsed, 100_000_000);
}

function buildDecoyResponse(path: string, method: string): Response {
  const lower = path.toLowerCase();
  let status = 403;
  let contentType = 'text/html; charset=utf-8';
  let body = GENERIC_403;

  if (
    lower.includes('.env') ||
    lower.includes('/.aws') ||
    lower.includes('/.git') ||
    lower.includes('config.php')
  ) {
    status = 200;
    contentType = 'text/plain; charset=utf-8';
    body = FAKE_ENV;
  } else if (lower.includes('wp-login') || lower.includes('wp-admin')) {
    status = 200;
    contentType = 'text/html; charset=utf-8';
    body = FAKE_WP_LOGIN;
  } else if (lower.includes('phpmyadmin') || lower.includes('/pma')) {
    status = 200;
    contentType = 'text/html; charset=utf-8';
    body = FAKE_PHPMYADMIN;
  }

  return new Response(method === 'HEAD' ? null : body, {
    status,
    headers: {
      ...BASE_HEADERS,
      'Content-Type': contentType,
    },
  });
}

async function logProbeHit(
  req: Request,
  path: string,
  bodyBytes: number,
): Promise<void> {
  const supabaseUrl = Deno.env.get('SUPABASE_URL');
  const serviceRoleKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');
  if (!supabaseUrl || !serviceRoleKey) return;

  const supabase = createClient(supabaseUrl, serviceRoleKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });

  // Cheap global flood guard: skip insert if >300 events in the last minute.
  const oneMinuteAgo = new Date(Date.now() - 60_000).toISOString();
  const { count, error: countError } = await supabase
    .from('security_events')
    .select('id', { count: 'exact', head: true })
    .gt('created_at', oneMinuteAgo);

  if (countError || (count ?? 0) > RATE_LIMIT_PER_MINUTE) {
    return;
  }

  const ip = getClientIp(req);
  const today = new Date().toISOString().slice(0, 10); // YYYY-MM-DD
  const salt = Deno.env.get('PROBE_LOG_SALT') ?? '';
  const ipHash = ip ? await sha256Hex(`${today}:${salt}:${ip}`) : null;
  const ua = req.headers.get('user-agent');

  await supabase.from('security_events').insert({
    kind: 'probe_route',
    source: 'edge',
    path: path.slice(0, 200),
    ua: ua ? ua.slice(0, 300) : null,
    ip_hash: ipHash,
    meta: {
      method: req.method,
      bodyBytes,
    },
  });
}

Deno.serve(async (req: Request) => {
  const url = new URL(req.url);
  const path =
    url.searchParams.get('p') ||
    req.headers.get('x-original-path') ||
    url.pathname ||
    '/';

  // Never read or store request bodies or credentials; only record Content-Length.
  const bodyBytes = getBodyBytes(req);

  try {
    await logProbeHit(req, path, bodyBytes);
  } catch {
    // Best-effort logging: never fail the decoy response.
  }

  return buildDecoyResponse(path, req.method);
});
