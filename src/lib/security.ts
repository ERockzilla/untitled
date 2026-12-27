import { supabase } from './supabase';

export type SecurityEventKind =
    | 'probe_route'
    | 'probe_form'
    | 'probe_link'
    | 'sec_puzzle_solved'
    | 'csp_violation';

/** SHA-256 of the secret passphrase (the passphrase itself is never shipped). */
export const PUZZLE_HASH =
    '41026f80dfa2074719e06bec5cee4105706d82c5effd7307ebc0ff502a3a15d9';

export async function sha256Hex(text: string): Promise<string> {
    const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
    return Array.from(new Uint8Array(buf))
        .map((b) => b.toString(16).padStart(2, '0'))
        .join('');
}

export async function verifyPassphrase(candidate: string): Promise<boolean> {
    return (await sha256Hex(candidate.trim().toLowerCase())) === PUZZLE_HASH;
}

const sent = new Set<string>();

/**
 * Best-effort tripwire logging. Never throws, never blocks the UI, de-duplicates per
 * session, and never sends credentials or form contents (only the kind and path).
 */
export function reportSecurityEvent(
    kind: SecurityEventKind,
    path: string,
    meta: Record<string, string | number | boolean> = {},
): void {
    const key = `${kind}:${path}`;
    if (sent.has(key) || sent.size > 20 || !supabase) return;
    sent.add(key);
    try {
        const client = supabase as unknown as {
            rpc: (fn: string, args: Record<string, unknown>) => PromiseLike<unknown>;
        };
        void Promise.resolve(
            client.rpc('log_security_event', { p_kind: kind, p_path: path.slice(0, 200), p_meta: meta }),
        ).catch(() => undefined);
    } catch {
        /* ignore */
    }
}

/** Paths that automated scanners love. Used by the catch-all route. */
export const SCANNER_PATTERN =
    /(^\/(wp-|xmlrpc|phpmyadmin|pma|admin|administrator|backup|config|internal|private|server-status|actuator|cgi-bin|vendor|console|\.git|\.env|\.aws|\.ssh|\.svn|\.ds_store|id_rsa)|\.(php|asp|aspx|jsp|sql|bak|old|zip|tar|gz|env|pem|key|log|ini|yml|yaml)$)/i;
