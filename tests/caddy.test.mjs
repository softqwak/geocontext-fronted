import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { test } from 'node:test';

test('Production Caddyfile sets strict CSP, exclusions and caching', async () => {
    const text = await readFile(new URL('../Caddyfile', import.meta.url), 'utf8');
    for (const directive of [
        "default-src 'self'", "script-src 'self'", "style-src 'self' 'unsafe-inline'",
        "connect-src 'self'", "img-src 'self' data: blob:", "frame-ancestors 'none'",
        "base-uri 'none'", "form-action 'self'", "object-src 'none'",
        'Strict-Transport-Security', 'X-Content-Type-Options nosniff', 'Referrer-Policy no-referrer',
        'Permissions-Policy', 'Cache-Control "public, max-age=31536000, immutable"',
        'Cache-Control no-cache', '@api path /api /api/*', '@health path /health',
        '@authStart path /auth/start', 'handle /auth/callback', '@assetFile path_regexp',
    ]) {
        assert.ok(text.includes(directive), directive);
    }
    assert.ok(!text.includes("'unsafe-eval'"));
    assert.ok(!text.includes('browse'));
});
