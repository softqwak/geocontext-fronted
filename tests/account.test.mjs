import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { test } from 'node:test';
import { ApiError, createHttpApi, isRouteUnavailable } from '../src/api/api.ts';
import { createDemoApi } from '../src/api/demo/demo-api.ts';
import {
    can, hasSecretField, isLlmKeyStatus, isLoginAgent, isLoginAgentList, isNodeModels, isNodeStatus, isOperation,
    isOperationCatalog, isOperationPage, isPersonalStats, isRagConfig, isRagUpdateResult, isSession,
    ownerCapabilities, sessionCapabilities, viewerCapabilities,
} from '../src/api/contract.ts';

function memoryStorage() {
    const map = new Map();
    return {
        getItem: key => map.get(key) ?? null,
        setItem: (key, value) => map.set(key, value),
        removeItem: key => map.delete(key),
        entries: () => [...map.entries()],
        map,
    };
}

async function demoOwner(now = Date.UTC(2026, 11, 21, 12), options = {}) {
    const storage = memoryStorage();
    const api = createDemoApi(storage, () => assert.fail('Unexpected network request'), () => now, storage, options);
    await api.signIn();
    return { api, storage, now };
}

test('OpenAPI documents account routes, codes, idempotency and write-only key', async () => {
    const spec = JSON.parse(await readFile(new URL('../contract/openapi.json', import.meta.url), 'utf8'));
    const expected = [
        ['/me/stats', 'get', 'getPersonalStats'],
        ['/node', 'get', 'getNode'],
        ['/node/models', 'get', 'getNodeModels'],
        ['/node/rag', 'get', 'getRagConfig'],
        ['/node/rag', 'put', 'updateRagConfig'],
        ['/node/llm/key', 'put', 'setLlmKey'],
        ['/node/llm/key', 'delete', 'removeLlmKey'],
        ['/node/operations', 'get', 'listNodeOperations'],
        ['/operations', 'get', 'listOperations'],
        ['/operations', 'post', 'startOperation'],
        ['/operations/{id}', 'get', 'getOperation'],
    ];
    for (const [path, method, operationId] of expected) {
        assert.equal(spec.paths[path]?.[method]?.operationId, operationId, path + ' ' + method);
    }
    for (const path of ['/me/stats', '/node', '/node/models', '/node/rag', '/node/llm/key', '/node/operations', '/operations', '/operations/{id}']) {
        assert.equal(spec.paths[path].servers?.[0]?.url, '/api/v2', path + ' uses v2');
    }
    const updateRag = spec.paths['/node/rag'].put.responses;
    for (const code of ['200', '401', '403', '409', '422']) assert.ok(updateRag[code], 'RAG ' + code);
    const setKey = spec.paths['/node/llm/key'].put;
    assert.ok(setKey.parameters.some(parameter => parameter.name === 'Idempotency-Key' && parameter.required));
    assert.equal(spec.components.schemas.LlmKeyInput.properties.apiKey.writeOnly, true);
    const start = spec.paths['/operations'].post;
    for (const code of ['202', '401', '403', '404', '409', '422']) assert.ok(start.responses[code], 'operation ' + code);
    assert.ok(start.parameters.some(parameter => parameter.name === 'Idempotency-Key' && parameter.required));
    assert.ok(spec.components.schemas.Session.properties.capabilities);
    assert.ok(spec.components.schemas.Session.properties.capabilities.$ref);
    assert.deepEqual(spec.components.schemas.Capabilities.required.sort(),
        ['manageKeys', 'manageNode', 'manageRag', 'viewNode'].sort());
    const stats = spec.paths['/me/stats'].get;
    assert.ok(stats.parameters.some(parameter => parameter.name === 'period' && parameter.required));
    assert.ok(stats.parameters.some(parameter => parameter.name === 'timezone' && parameter.required));
});

test('Login agent list accepts only HTTPS agent origins without hidden fields', () => {
    assert.ok(isLoginAgent({ name: 'Север', url: 'https://agent1.localhost' }));
    assert.ok(isLoginAgentList({ items: [{ name: 'Север', url: 'https://agent1.localhost' }] }));
    assert.ok(isLoginAgentList({ items: [] }));
    for (const value of [
        null,
        { name: '', url: 'https://agent1.localhost' },
        { name: 'Север', url: 'http://agent1.localhost' },
        { name: 'Север', url: 'https://user@agent1.localhost' },
        { name: 'Север', url: 'https://agent1.localhost/path' },
        { name: 'Север', url: 'https://agent1.localhost', token: 'secret' },
    ]) assert.equal(isLoginAgent(value), false, JSON.stringify(value));
    assert.equal(isLoginAgentList({ items: [{ name: 'Север', url: 'http://agent1.localhost' }] }), false);
});

test('Capabilities default to no owner rights for an old session response', () => {
    const oldSession = { agent: { id: 'old-agent', name: 'Старый агент' }, expiresAt: '2026-12-21T13:00:00.000Z' };
    assert.ok(isSession(oldSession));
    assert.deepEqual(sessionCapabilities(oldSession), {
        viewNode: false, manageNode: false, manageRag: false, manageKeys: false,
    });
    assert.equal(can(oldSession, 'viewNode'), false);
    assert.equal(can(null, 'manageNode'), false);

    const viewer = { ...oldSession, capabilities: viewerCapabilities };
    assert.ok(isSession(viewer));
    assert.equal(can(viewer, 'viewNode'), true);
    assert.equal(can(viewer, 'manageNode'), false);
    assert.equal(can(viewer, 'manageRag'), false);
    assert.equal(can(viewer, 'manageKeys'), false);

    const owner = { ...oldSession, capabilities: ownerCapabilities };
    assert.ok(isSession(owner));
    assert.equal(can(owner, 'viewNode'), true);
    assert.equal(can(owner, 'manageNode'), true);
    assert.equal(can(owner, 'manageRag'), true);
    assert.equal(can(owner, 'manageKeys'), true);

    assert.equal(isSession({ ...owner, capabilities: { viewNode: true } }), false);
    assert.equal(isSession({ ...owner, apiKey: 'sk-test' }), false);
});

test('Strict validators accept demo responses and reject secret fields', async () => {
    const { api } = await demoOwner();
    const stats = await api.stats('30d', 'Europe/Moscow');
    const node = await api.node();
    const rag = await api.rag();
    const catalog = await api.operations();
    const operation = await api.startOperation('reindex-library', 'validation-op');
    const log = await api.operationLog();
    assert.ok(isPersonalStats(stats));
    assert.ok(isNodeStatus(node));
    assert.ok(node.models && isNodeModels(node.models));
    assert.equal(isNodeModels({
        ...node.models, mode: 'minimal',
        embedding: { ...node.models.embedding, ready: false, active: false },
        reranker: { ...node.models.reranker, ready: false, active: false },
        generation: { ...node.models.generation, ready: true },
    }), true);
    assert.equal(isNodeModels({ ...node.models, mode: 'future' }), false);
    assert.equal(isNodeModels({ ...node.models, generation: { ...node.models.generation, ready: 'yes' } }), false);
    assert.equal(isNodeStatus({ ...node, models: undefined }), true);
    assert.equal(isNodeStatus({
        ...node, models: { ...node.models, embedding: { ...node.models.embedding, apiKey: 'sk-secret' } },
    }), false);
    assert.ok(isRagConfig(rag));
    assert.ok(isOperationCatalog({ demo: true, items: catalog }));
    assert.ok(isOperation(operation));
    assert.ok(isOperationPage({ items: log, nextCursor: null }));
    assert.equal(hasSecretField(node), false);
    assert.equal(hasSecretField({ key: { id: 'material', version: 1 } }), false);
    assert.equal(hasSecretField({ key: 'sk-secret' }), true);

    assert.equal(isNodeStatus({ ...node, apiKey: 'sk-secret' }), false);
    assert.equal(isNodeStatus({ ...node, key: 'sk-secret' }), false);
    assert.equal(isNodeStatus({ ...node, llm: { ...node.llm, secret: 'hidden' } }), false);
    assert.equal(isNodeStatus({
        ...node, services: [{ ...node.services[0], environment: { TOKEN: 'x' } }],
    }), false);
    assert.equal(isPersonalStats({ ...stats, token: 'hidden' }), false);
    assert.equal(isPersonalStats({
        ...stats, errors: [{ ...stats.errors[0], command: 'rm -rf' }],
    }), false);
    assert.equal(isRagConfig({ ...rag, credentials: { password: 'x' } }), false);
    assert.equal(isOperation({ ...operation, shell: 'sh' }), false);
    assert.equal(isLlmKeyStatus({ ...node.llm.keyStatus, api_key: 'sk-secret' }), false);
    assert.equal(isSession({
        agent: { id: 'agent', name: 'Агент' }, expiresAt: stats.generatedAt, password: 'hidden',
    }), false);

    assert.equal(isRagConfig({ ...rag, chunkOverlap: rag.chunkSize }), false);
    assert.equal(isRagConfig({ ...rag, topK: 0 }), false);
    assert.equal(isPersonalStats({ ...stats, runs: { ...stats.runs, total: 999 } }), false);
});

test('Demo stats are deterministic, separated and marked', async () => {
    const now = Date.UTC(2026, 11, 21, 12);
    const { api } = await demoOwner(now);
    const first = await api.stats('7d', 'Europe/Moscow');
    const second = await api.stats('7d', 'Europe/Moscow');
    assert.deepEqual(first, second);
    assert.equal(first.demo, true);
    assert.equal(first.period.kind, '7d');
    assert.equal(first.activity.length, 7);
    assert.equal(first.generatedAt, new Date(now).toISOString());
    assert.ok(first.studies.created > 0 && first.studies.recordBytes > 0);
    assert.ok(first.files.uploaded > 0 && first.files.bytes > 0);
    assert.equal(first.runs.total, first.runs.succeeded + first.runs.failed);
    assert.equal(first.llm.estimatedCost.estimated, true);
    assert.match(first.llm.estimatedCost.currency, /^[A-Z]{3}$/);
    assert.ok(first.llm.estimatedCost.tariffPeriod.length > 0);
    assert.notEqual(first.studies.recordBytes, first.files.bytes);
    assert.ok(first.errors.some(error => error.kind === 'run'));
    assert.ok(first.errors.some(error => error.kind === 'indexing' && error.material));

    const month = await api.stats('30d', 'Europe/Moscow');
    const all = await api.stats('all', 'Europe/Moscow');
    assert.equal(month.activity.length, 30);
    assert.equal(all.activity.length, 90);
    assert.equal(all.period.from, null);
    assert.ok(first.studies.created <= month.studies.created && month.studies.created <= all.studies.created);
    assert.ok(first.files.bytes <= month.files.bytes && month.files.bytes <= all.files.bytes);
    await assert.rejects(api.stats('bad', 'Europe/Moscow'), { status: 422 });
    await assert.rejects(api.stats('7d', 'Not/AZone'), { status: 422 });
});

test('Demo node, RAG versioning and reindex detection', async () => {
    const { api } = await demoOwner();
    const node = await api.node();
    assert.equal(node.demo, true);
    assert.ok(node.staleAfterSeconds > 0);
    assert.equal(node.sections.monitoring.available, true);
    assert.equal(node.sections.links.available, false);
    assert.equal(node.sections.links.reason, 'not_connected');
    assert.equal(node.sections.copies.available, false);
    assert.notEqual(node.storage.databaseBytes, node.storage.libraryBytes);
    assert.notEqual(node.storage.libraryBytes, node.storage.indexBytes);
    assert.ok(node.services.length > 0 && node.dependencies.length > 0);
    assert.equal(node.llm.keyStatus.configured, true);
    assert.equal(node.models.status, 'ok');
    assert.equal(node.models.embedding.model, 'bge-m3');
    assert.equal(node.models.embedding.dimensions, 1024);
    assert.equal(node.models.embedding.source, 'bundled');
    assert.equal(node.models.reranker.model, 'bge-reranker-v2-m3');
    assert.equal(node.models.generation.external, true);
    assert.equal(hasSecretField(node), false);
    assert.doesNotMatch(JSON.stringify(node), /apiKey|secret|password/i);

    const rag = await api.rag();
    assert.equal(rag.demo, true);
    await assert.rejects(api.updateRag({ ...rag, version: rag.version - 1, topK: 7 }), { status: 409 });
    await assert.rejects(api.updateRag({ ...rag, chunkOverlap: rag.chunkSize }), { status: 422 });
    const indexed = await api.updateRag({ ...rag, version: rag.version, chunkSize: rag.chunkSize + 100, topK: rag.topK + 1 });
    assert.equal(indexed.demo, true);
    assert.equal(indexed.config.version, rag.version + 1);
    assert.equal(indexed.reindexRequired, true);
    assert.ok(indexed.reindexReason.length > 0);
    assert.ok(indexed.effectiveForNewRuns.includes('chunkSize'));
    assert.ok(indexed.effectiveForNewRuns.includes('topK'));
    assert.ok(isRagUpdateResult(indexed));

    const generation = await api.updateRag({ ...indexed.config, version: indexed.config.version, topK: 9 });
    assert.deepEqual(generation.effectiveForNewRuns, ['topK']);
    assert.equal(generation.reindexRequired, false);
    assert.equal(generation.reindexReason, null);
});

test('Demo key is write-only metadata and idempotent, with no stored secret', async () => {
    const { api, storage } = await demoOwner();
    const secret = 'sk-demo-super-secret-value';
    const status = await api.setLlmKey({ provider: 'local', model: 'demo-local-2', apiKey: secret }, 'key-1');
    assert.equal(status.demo, true);
    assert.equal(status.configured, true);
    assert.equal(status.provider, 'local');
    assert.equal(status.model, 'demo-local-2');
    assert.equal(hasSecretField(status), false);
    assert.equal(JSON.stringify(status).includes(secret), false);
    assert.equal(JSON.stringify(storage.entries()).includes(secret), false);
    assert.equal(isLlmKeyStatus(status), true);

    assert.deepEqual(await api.setLlmKey({ provider: 'local', model: 'demo-local-2', apiKey: secret }, 'key-1'), status);
    await assert.rejects(
        api.setLlmKey({ provider: 'local', model: 'other', apiKey: secret }, 'key-1'), { status: 409 });
    await assert.rejects(api.setLlmKey({ provider: 'local', model: 'x', apiKey: '' }, 'key-2'), { status: 422 });

    const node = await api.node();
    assert.equal(node.llm.keyStatus.provider, 'local');
    assert.equal(JSON.stringify(node).includes(secret), false);
    assert.equal(isNodeStatus(node), true);

    await api.removeLlmKey();
    await api.removeLlmKey();
    const cleared = (await api.node()).llm.keyStatus;
    assert.equal(cleared.configured, false);
    assert.equal(cleared.provider, null);
    assert.equal(cleared.model, null);
    assert.equal(cleared.updatedAt, null);
    assert.equal(isLlmKeyStatus(cleared), true);
});

test('Demo operations are marked, owner-only, idempotent and journaled', async () => {
    const { api, now } = await demoOwner();
    const catalog = await api.operations();
    assert.ok(catalog.length >= 2);
    assert.ok(catalog.every(item => item.demo === true));
    assert.ok(catalog.some(item => item.available && item.blockedReason === null));
    const unavailable = catalog.find(item => !item.available);
    assert.ok(unavailable && unavailable.blockedReason);

    const first = await api.startOperation('reindex-library', 'operation-key-1');
    assert.equal(first.demo, true);
    assert.equal(first.state, 'queued');
    assert.deepEqual(await api.startOperation('reindex-library', 'operation-key-1'), first);
    await assert.rejects(api.startOperation(unavailable.id, 'operation-key-2'), { status: 409 });
    await assert.rejects(api.startOperation('unknown-operation', 'operation-key-3'), { status: 404 });
    await assert.rejects(api.startOperation('reindex-library', 'operation-key-4'), { status: 409 });
    await assert.rejects(api.startOperation('reindex-library', ''), { status: 422 });

    const running = await api.operation(first.id);
    assert.equal(running.state, 'running');
    assert.equal(running.progress.completed, 1);
    const done = await api.operation(first.id);
    assert.equal(done.state, 'succeeded');
    assert.ok(done.result?.summary);
    assert.equal(isOperation(done), true);
    await assert.rejects(api.operation('missing-operation'), { status: 404 });

    const next = await api.startOperation('reindex-library', 'operation-key-5');
    assert.notEqual(next.id, first.id);
    assert.equal(next.createdAt, new Date(now).toISOString());
    const log = await api.operationLog();
    assert.ok(log.length >= 4);
    assert.ok(log.every(item => item.demo === true));
    assert.ok(log.some(item => item.id === first.id));
    assert.ok(log.some(item => item.state === 'failed'));
    assert.ok(isOperationPage({ items: log, nextCursor: null }));
});

test('Demo non-owner can read node and stats but cannot change anything', async () => {
    const { api } = await demoOwner(Date.UTC(2026, 11, 21, 12), { owner: false });
    const session = await api.session();
    assert.equal(session.demo, true);
    assert.equal(can(session, 'viewNode'), true);
    assert.equal(can(session, 'manageNode'), false);
    assert.equal(can(session, 'manageRag'), false);
    assert.equal(can(session, 'manageKeys'), false);

    assert.ok(isPersonalStats(await api.stats('7d', 'UTC')));
    assert.ok(isNodeStatus(await api.node()));
    const rag = await api.rag();
    assert.ok(rag.enabled === true || rag.enabled === false);
    assert.ok((await api.operations()).length > 0);
    assert.ok((await api.operationLog()).length > 0);
    assert.ok((await api.researches(false)).length > 0);

    await assert.rejects(api.updateRag({ ...rag, topK: 7 }), { status: 403 });
    await assert.rejects(api.setLlmKey({ provider: 'local', apiKey: 'sk-no' }, 'viewer-key'), { status: 403 });
    await assert.rejects(api.removeLlmKey(), { status: 403 });
    await assert.rejects(api.startOperation('reindex-library', 'viewer-op'), { status: 403 });
    assert.equal((await api.rag()).version, rag.version);
});

test('HTTP client and demo adapter share the interface and send approved requests', async () => {
    const now = Date.UTC(2026, 11, 21, 12);
    const source = await demoOwner(now);
    const sourceApi = source.api;
    const stats = await sourceApi.stats('30d', 'Europe/Moscow');
    const node = await sourceApi.node();
    const rag = await sourceApi.rag();
    const ragResult = await sourceApi.updateRag({ ...rag, topK: 7 });
    const catalog = await sourceApi.operations();
    const keyStatus = await sourceApi.setLlmKey({ provider: 'local', model: 'demo-local-2', apiKey: 'sk-http' }, 'http-key');
    const started = await sourceApi.startOperation('reindex-library', 'http-op');
    const operation = await sourceApi.operation(started.id);
    const log = await sourceApi.operationLog();
    const firstPage = log.slice(0, 1);
    const secondPage = log.slice(1);

    const calls = [];
    const http = createHttpApi(async (url, init) => {
        const method = init.method ?? 'GET';
        calls.push({ url, method, headers: init.headers, body: init.body ? JSON.parse(init.body) : undefined });
        if (url === '/api/v2/me/stats?period=30d&timezone=Europe%2FMoscow') return Response.json(stats);
        if (url === '/api/v2/node' && method === 'GET') return Response.json(node);
        if (url === '/api/v2/node/rag' && method === 'GET') return Response.json(rag);
        if (url === '/api/v2/node/rag' && method === 'PUT') return Response.json(ragResult);
        if (url === '/api/v2/node/llm/key' && method === 'PUT') return Response.json(keyStatus);
        if (url === '/api/v2/node/llm/key' && method === 'DELETE') return new Response(null, { status: 204 });
        if (url === '/api/v2/node/operations') return Response.json({ demo: true, items: catalog });
        if (url === '/api/v2/operations' && method === 'POST') return Response.json(started, { status: 202 });
        if (url === '/api/v2/operations?') return Response.json({ items: firstPage, nextCursor: 'next' });
        if (url === '/api/v2/operations?cursor=next') return Response.json({ items: secondPage, nextCursor: null });
        if (url === '/api/v2/operations/' + encodeURIComponent(started.id)) return Response.json(operation);
        throw new Error('Unexpected request ' + method + ' ' + url);
    });

    for (const name of [
        'stats', 'node', 'rag', 'updateRag', 'setLlmKey', 'removeLlmKey',
        'operations', 'startOperation', 'operation', 'operationLog',
    ]) {
        assert.equal(typeof http[name], 'function', 'http ' + name);
        assert.equal(typeof sourceApi[name], 'function', 'demo ' + name);
    }

    assert.deepEqual(await http.stats('30d', 'Europe/Moscow'), stats);
    assert.deepEqual(await http.node(), node);
    assert.deepEqual(await http.rag(), rag);
    assert.deepEqual(await http.updateRag({ ...rag, topK: 7 }), ragResult);
    assert.deepEqual(await http.setLlmKey({ provider: 'local', model: 'demo-local-2', apiKey: 'sk-http' }, 'http-key'), keyStatus);
    await http.removeLlmKey();
    assert.deepEqual(await http.operations(), catalog);
    assert.deepEqual(await http.startOperation('reindex-library', 'http-op'), started);
    assert.deepEqual(await http.operation(started.id), operation);
    assert.deepEqual(await http.operationLog(), log);

    assert.equal(calls[0].url, '/api/v2/me/stats?period=30d&timezone=Europe%2FMoscow');
    assert.equal(calls[0].method, 'GET');
    assert.equal(calls.find(call => call.url === '/api/v2/node/llm/key' && call.method === 'PUT').headers['Idempotency-Key'], 'http-key');
    assert.deepEqual(calls.find(call => call.url === '/api/v2/operations' && call.method === 'POST').body, { operationId: 'reindex-library' });
    assert.equal(calls.find(call => call.url === '/api/v2/operations' && call.method === 'POST').headers['Idempotency-Key'], 'http-op');
    assert.ok(calls.some(call => call.url === '/api/v2/operations?cursor=next'));
    assert.ok(calls.some(call => call.url === '/api/v2/operations/' + encodeURIComponent(started.id)));
});

test('HTTP client degrades on old session and missing routes, and rejects secret response', async () => {
    const oldSession = { agent: { id: 'old-agent', name: 'Старый агент' }, expiresAt: '2026-12-21T13:00:00.000Z' };
    const problem404 = Response.json({ title: 'Не найдено', status: 404, code: 'not_found' }, { status: 404 });
    const http = createHttpApi(async (url, init) => {
        if (url === '/api/v1/session') return Response.json(oldSession);
        if (url === '/api/v2/node') return problem404.clone();
        if (url === '/api/v1/researches?archived=false') return Response.json({ items: [], nextCursor: null });
        if (url === '/api/v2/node/rag') {
            return Response.json({ version: 1, enabled: true, apiKey: 'sk-leak' });
        }
        throw new Error('Unexpected request ' + (init.method ?? 'GET') + ' ' + url);
    });

    const session = await http.session();
    assert.deepEqual(session, oldSession);
    assert.equal(can(session, 'manageNode'), false);
    await assert.rejects(http.node(), error => error instanceof ApiError && error.status === 404);
    await assert.rejects(http.node(), error => isRouteUnavailable(error));
    assert.deepEqual(await http.researches(false), []);
    await assert.rejects(http.rag(), error => error instanceof ApiError && error.status === 502 && error.code === 'unsupported_response');
    assert.equal(isRouteUnavailable(new ApiError(401, 'unauthenticated')), false);
    assert.equal(isRouteUnavailable(new ApiError(503, 'unavailable')), true);
    assert.equal(isRouteUnavailable(new ApiError(403, 'forbidden')), false);
});
