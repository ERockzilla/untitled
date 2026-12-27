import { useEffect, useState, type FormEvent } from 'react';
import { reportSecurityEvent, verifyPassphrase } from '../lib/security';

const mono = { fontFamily: 'JetBrains Mono, monospace' } as const;
const SHOW = [
    'content-security-policy',
    'content-security-policy-report-only',
    'strict-transport-security',
    'permissions-policy',
    'cross-origin-opener-policy',
    'cross-origin-embedder-policy',
    'cross-origin-resource-policy',
    'referrer-policy',
    'x-frame-options',
    'x-content-type-options',
    'x-security-contact',
    'x-hacker-notice',
];

/** /sec: live security posture + a five-clue puzzle for the curious. */
export function Sec() {
    const [headers, setHeaders] = useState<Record<string, string> | null>(null);
    const [guess, setGuess] = useState('');
    const [result, setResult] = useState<'idle' | 'ok' | 'no'>('idle');

    useEffect(() => {
        fetch(window.location.origin + '/', { method: 'HEAD', cache: 'no-store' })
            .then((r) => {
                const out: Record<string, string> = {};
                SHOW.forEach((k) => {
                    const v = r.headers.get(k);
                    if (v) out[k] = v;
                });
                setHeaders(out);
            })
            .catch(() => setHeaders({}));
    }, []);

    const submit = async (e: FormEvent) => {
        e.preventDefault();
        const ok = await verifyPassphrase(guess);
        setResult(ok ? 'ok' : 'no');
        if (ok) reportSecurityEvent('sec_puzzle_solved', '/sec');
    };

    return (
        <main style={{ ...mono, maxWidth: 860, margin: '0 auto', padding: '32px 20px', fontSize: 13, lineHeight: 1.6 }}>
            <h1 style={{ fontSize: 22, marginBottom: 4 }}>$ ./security --status</h1>
            <p style={{ opacity: 0.7 }}>Report findings: <a href="mailto:eric@medev.ai">eric@medev.ai</a></p>

            <h2 style={{ marginTop: 24 }}>## policy</h2>
            <ul>
                <li><a href="/.well-known/security.txt">/.well-known/security.txt</a> (RFC 9116)</li>
                <li><a href="/.well-known/canary.txt">/.well-known/canary.txt</a> (warrant canary)</li>
                <li><a href="/humans.txt">/humans.txt</a> &middot; <a href="/robots.txt">/robots.txt</a></li>
            </ul>

            <h2 style={{ marginTop: 24 }}>## live response headers</h2>
            {headers === null && <p>fetching&hellip;</p>}
            {headers && (
                <table style={{ width: '100%', borderCollapse: 'collapse' }}>
                    <tbody>
                        {Object.entries(headers).map(([k, v]) => (
                            <tr key={k} style={{ borderTop: '1px solid rgba(255,255,255,.12)', verticalAlign: 'top' }}>
                                <td style={{ padding: '6px 10px 6px 0', whiteSpace: 'nowrap', color: '#06b6d4' }}>{k}</td>
                                <td style={{ padding: '6px 0', wordBreak: 'break-word' }}>{v}</td>
                            </tr>
                        ))}
                    </tbody>
                </table>
            )}

            <h2 style={{ marginTop: 24 }}>## the five-clue puzzle</h2>
            <p>
                Five words hide around this site: the console (<code>sec.help()</code>), robots.txt, humans.txt,
                security.txt and one HTTP response header. Join them in order with hyphens.
            </p>
            <form onSubmit={submit} style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                <input
                    value={guess}
                    onChange={(e) => { setGuess(e.target.value); setResult('idle'); }}
                    placeholder="word-word-word-word-word"
                    spellCheck={false}
                    autoComplete="off"
                    style={{ flex: '1 1 260px', padding: 8 }}
                />
                <button type="submit" style={{ padding: '8px 16px' }}>verify</button>
            </form>
            {result === 'ok' && (
                <p style={{ color: '#22c55e' }}>
                    &#10003; Correct. Email eric@medev.ai with the passphrase for hall-of-fame credit.
                </p>
            )}
            {result === 'no' && <p style={{ color: '#f87171' }}>Nope. Keep digging.</p>}

            <h2 style={{ marginTop: 24 }}>## hall of fame</h2>
            <p style={{ opacity: 0.7 }}>Empty. Be the first.</p>
        </main>
    );
}
