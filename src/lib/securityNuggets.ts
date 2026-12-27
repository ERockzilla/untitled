/**
 * Console nuggets for people who open devtools. Intentionally harmless:
 * nothing here exposes anything that is not already public.
 */
import { verifyPassphrase, reportSecurityEvent } from './security';

const sec = {
    contact: 'eric@medev.ai',
    policy: '/.well-known/security.txt',
    canary: '/.well-known/canary.txt',
    page: '/sec',
    help() {
        console.log(
            [
                'sec.hint()          - clue 1 of 5',
                'sec.headers()       - show this page\'s response headers (clue hunt!)',
                'sec.csp()           - show the enforced + report-only CSP',
                'sec.verify("a-b-c") - check the five-word passphrase',
                'sec.contact         - where to send findings',
            ].join('\n'),
        );
        return 'Five clues hide across robots.txt, humans.txt, security.txt, HTTP headers and here.';
    },
    hint() {
        console.log('%cclue-1: trust', 'color:#06b6d4;font-weight:bold');
        return 'Words, in order, joined by hyphens. Good luck.';
    },
    async headers() {
        const res = await fetch(location.href, { method: 'HEAD', cache: 'no-store' });
        const out: Record<string, string> = {};
        res.headers.forEach((v, k) => (out[k] = v));
        console.table(out);
        return out;
    },
    async csp() {
        const res = await fetch(location.href, { method: 'HEAD', cache: 'no-store' });
        const enforced = res.headers.get('content-security-policy');
        const report = res.headers.get('content-security-policy-report-only');
        console.log('%cENFORCED', 'font-weight:bold', enforced);
        console.log('%cREPORT-ONLY (strict candidate)', 'font-weight:bold', report);
        return { enforced, report };
    },
    async verify(candidate: string) {
        const ok = await verifyPassphrase(String(candidate ?? ''));
        if (ok) {
            reportSecurityEvent('sec_puzzle_solved', '/console');
            console.log('%c\u2713 Solved. Email eric@medev.ai with "' + candidate + '" for hall-of-fame credit.', 'color:#22c55e;font-weight:bold');
        }
        return ok;
    },
};

declare global {
    interface Window {
        sec: typeof sec;
    }
}

export function installSecurityNuggets(): void {
    window.sec = Object.freeze(sec) as typeof sec;
    console.log(
        '%c\u{1F6E1}  Security nerd? Welcome. Type sec.help()  \u2022  eric@medev.ai  \u2022  /.well-known/security.txt',
        'color:#8b5cf6;font-size:12px;font-weight:bold',
    );
}
