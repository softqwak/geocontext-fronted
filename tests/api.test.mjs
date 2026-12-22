import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { test } from 'node:test';
import { ApiError, createHttpApi } from '../src/api/api.ts';
import { createDemoApi } from '../src/api/demo/demo-api.ts';
import { normalizeAgentUrl } from '../src/features/session/agent-url.ts';

test('Demo uses only fixture URLs, never sends credentials, and clears its session', async () => {
    const storage = new Map();
    const urls = [];
    let time = Date.now();
    const demo = createDemoApi({
        getItem: key => storage.get(key) ?? null,
        setItem: (key, value) => storage.set(key, value),
        removeItem: key => storage.delete(key),
    }, async (url, options) => {
        urls.push(url);
        assert.equal(options.credentials, 'omit');
        assert.equal(options.redirect, 'error');
        const file = url === '/__demo/form.json' ? 'form.json' : 'report.json';
        return new Response(await readFile(new URL('../demo/' + file, import.meta.url)));
    }, () => time, { getItem: () => null, setItem() {} });

    await assert.rejects(() => demo.form(), { status: 401 });
    assert.equal((await demo.signIn()).agent.id, 'demo-agent');
    await demo.form();
    await demo.report('demo-run');
    assert.deepEqual(urls, ['/__demo/form.json', '/__demo/report.json']);
    time += 60 * 60 * 1000;
    assert.equal(await demo.session(), null);
    await demo.signIn();
    await demo.signOut();
    assert.equal(await demo.session(), null);
    assert.equal(storage.size, 0);
});

test('Login loads configured real agents from the backend', async () => {
    const calls = [];
    const real = createHttpApi(async (url, options) => {
        calls.push(url);
        assert.equal(options.method, 'GET');
        assert.equal(options.credentials, 'same-origin');
        return Response.json({ items: [{ name: 'Север', url: 'https://agent1.localhost' }] });
    });
    assert.deepEqual(await real.loginAgents(), [{ name: 'Север', url: 'https://agent1.localhost' }]);
    assert.deepEqual(calls, ['/api/v1/session/agents']);
    const invalid = createHttpApi(async () => Response.json({ items: [{ name: 'Тест', url: 'http://insecure' }] }));
    await assert.rejects(() => invalid.loginAgents(), { status: 502, code: 'unsupported_response' });
});

test('Agent link accepts only an HTTPS origin and normalizes it', () => {
    assert.equal(normalizeAgentUrl('https://valentinkuzichev.hub.cybercore-hub.ru/'),
        'https://valentinkuzichev.hub.cybercore-hub.ru');
    assert.equal(normalizeAgentUrl(' https://agent1.localhost '), 'https://agent1.localhost');
    for (const value of ['', 'http://agent1.localhost', 'https://user@agent1.localhost',
        'https://agent1.localhost/path', 'https://agent1.localhost/?x=1', 'https://agent1.localhost/#a',
        'not-a-url']) {
        assert.equal(normalizeAgentUrl(value), undefined, value);
    }
});

test('Real API failure cannot trigger demo', async () => {
    const calls = [];
    const real = createHttpApi(async (url, options) => {
        calls.push(url);
        assert.equal(options.credentials, 'same-origin');
        assert.equal(options.redirect, 'error');
        return Response.json({ code: 'unavailable', correlationId: 'test-42' }, { status: 503 });
    });
    await assert.rejects(() => real.session(), error =>
        error instanceof ApiError && error.status === 503 && error.correlationId === 'test-42');
    await assert.rejects(() => real.signOut(), { status: 503 });
    assert.deepEqual(calls, ['/api/v1/session', '/api/v1/session']);
});
