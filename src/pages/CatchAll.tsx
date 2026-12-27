import { useEffect, useState, type FormEvent } from 'react';
import { useLocation, Link } from 'react-router-dom';
import { SCANNER_PATTERN, reportSecurityEvent } from '../lib/security';

const FAKE_ENV = `# production secrets -- DO NOT COMMIT
NODE_ENV=production
DB_HOST=10.0.13.37
DB_USER=root
DB_PASSWORD=hunter2-but-longer-and-still-fake
AWS_ACCESS_KEY_ID=AKIAIOSFODNN7EXAMPLE
AWS_SECRET_ACCESS_KEY=wJalrXUtnFEMI/K7MDENG/bPxRfiCYEXAMPLEKEY
SUPABASE_SERVICE_ROLE_KEY=eyJhbGciOiJub25lIn0.bm90LXJlYWw.nice-try

# notice: none of this is real. You were logged (path + user agent only).
# If you are a researcher: eric@medev.ai, /.well-known/security.txt
`;

const mono = { fontFamily: 'JetBrains Mono, monospace' } as const;

function FakeLogin({ title }: { title: string }) {
    const [msg, setMsg] = useState('');
    const { pathname } = useLocation();
    const onSubmit = (e: FormEvent) => {
        e.preventDefault();
        // Never read or transmit what was typed; only note that a login attempt happened.
        reportSecurityEvent('probe_form', pathname);
        setMsg('...checking...');
        setTimeout(() => setMsg('Invalid credentials. This attempt has been logged.'), 2500);
    };
    return (
        <form onSubmit={onSubmit} style={{ ...mono, maxWidth: 320, margin: '12vh auto', display: 'grid', gap: 12 }}>
            <h1 style={{ fontSize: 18 }}>{title}</h1>
            <input name="user" placeholder="username" autoComplete="off" style={{ padding: 8 }} />
            <input name="pass" type="password" placeholder="password" autoComplete="off" style={{ padding: 8 }} />
            <button type="submit" style={{ padding: 8 }}>Sign in</button>
            <div role="status" style={{ minHeight: 20, color: '#f87171', fontSize: 13 }}>{msg}</div>
        </form>
    );
}

/** Catch-all route: real 404s for humans, decoys (that log) for scanner-style paths. */
export function CatchAll() {
    const { pathname } = useLocation();
    const suspicious = SCANNER_PATTERN.test(pathname);

    useEffect(() => {
        if (suspicious) reportSecurityEvent('probe_route', pathname);
    }, [suspicious, pathname]);

    if (suspicious) {
        if (/(admin|wp-login|wp-admin|phpmyadmin|pma|console|login)/i.test(pathname)) {
            return <FakeLogin title={/wp-/i.test(pathname) ? 'WordPress' : /phpmyadmin|pma/i.test(pathname) ? 'phpMyAdmin' : 'Admin Console'} />;
        }
        return (
            <pre style={{ ...mono, padding: 24, whiteSpace: 'pre-wrap', fontSize: 13 }}>{FAKE_ENV}</pre>
        );
    }

    return (
        <div style={{ ...mono, textAlign: 'center', margin: '20vh auto' }}>
            <h1 style={{ fontSize: 48 }}>404</h1>
            <p>Lost in visual infinity.</p>
            <Link to="/" style={{ textDecoration: 'underline' }}>Go home</Link>
        </div>
    );
}
