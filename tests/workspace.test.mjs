import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createDemoApi } from '../src/api/demo/demo-api.ts';
import { createHttpApi } from '../src/api/api.ts';
import { draftWriter } from '../src/features/research/draft.ts';
import { parseGeo } from '../src/features/map/geo.ts';
import { content } from '../src/api/contract.ts';

async function fixture() {
    const map = new Map();
    const storage = {
        getItem: key => map.get(key) ?? null,
        setItem: (key, value) => map.set(key, value),
        removeItem: key => map.delete(key),
    };
    const open = () => createDemoApi(storage, () => assert.fail('Unexpected network request'), Date.now, storage);
    const api = open();
    await api.signIn();
    const body = content((await api.get('park')).data);
    return { api, open, body };
}

test('Empty workspace, lost POST response, edits during retry and reload', async () => {
    const { api, open, body } = await fixture();
    const count = (await api.researches(false)).length;
    let attempts = 0;
    const write = draftWriter({ ...api, async create(...args) {
        const saved = await api.create(...args);
        if (!attempts++) throw new Error('lost');
        return saved;
    } });
    assert.equal(await write({ ...body, materials: [], values: { name: '  ' } }), undefined);
    assert.equal((await api.researches(false)).length, count);
    await assert.rejects(write(body), /lost/);
    const result = await write({ ...body, values: { question: 'abc' } });
    assert.equal((await open().researches(false)).length, count + 1);
    assert.equal((await open().get(result.data.key.id)).data.values.question, 'abc');
    assert.equal(result.data.key.version, 2);
    await assert.rejects(api.create({ ...body, title: 'other' }, 'same').then(() => api.create(body, 'same')), { status: 409 });
});

test('Repeated draft write without changes or after lost PUT adds no duplicate version', async () => {
    const { api, body } = await fixture();
    let loseUpdate = true;
    const write = draftWriter({
        ...api,
        async update(...args) {
            const result = await api.update(...args);
            if (loseUpdate) {
                loseUpdate = false;
                throw new Error('response lost');
            }
            return result;
        },
    });
    const created = await write(body);
    assert.equal(created.data.key.version, 1);
    const unchanged = await write(body);
    assert.equal(unchanged.data.key.version, 1);
    const edited = { ...body, title: 'Новое название' };
    await assert.rejects(write(edited), /response lost/);
    const recovered = await write(edited);
    assert.equal(recovered.data.key.version, 2);
    assert.equal(recovered.data.title, 'Новое название');
    assert.equal((await api.get(created.data.key.id)).data.key.version, 2);
});

test('Two references stay independent, updates require a fresh ETag, report source remains available', async () => {
    const { api, body } = await fixture();
    const old = await api.get('park');
    const file = new File(['новый текст'], 'учебный.txt');
    const previous = { id: 'demo-material', version: 2 };
    const item = await api.upload(file, 'upload', previous);
    assert.deepEqual(await api.upload(file, 'upload', previous), item);
    await assert.rejects(api.upload(file, 'again', previous), { status: 409 });
    await api.update('park', { ...body, materials: [item.key] }, old.etag);
    assert.equal((await api.get('park')).data.materials[0].version, 3);
    assert.equal((await api.get('trail')).data.materials[0].version, 1);
    assert.equal((await api.get('boundary')).data.materials[0].version, 2);
    assert.equal((await api.versions(item.key.id)).length, 3);
    await assert.rejects(api.update('park', body, old.etag), { status: 412 });
    await assert.rejects(api.remove('park', old.etag), { status: 412 });
});

test('Search, library, archive, duplicate, delete and session isolation', async () => {
    const { api, body } = await fixture();
    assert.equal((await api.search('сквер', 'semantic')).length, 1);
    assert.equal((await api.search('сквер', 'fulltext')).length, 0);
    const m = await api.upload(new File(['озеро'], 'demo.md'), 'new');
    assert.deepEqual((await api.search('озеро', 'fulltext'))[0].material, m);
    const created = await api.create({ ...body, materials: [m.key] }, 'create');
    const copy = await api.duplicate(created.data.key, 'copy');
    assert.deepEqual(await api.duplicate(created.data.key, 'copy'), copy);
    await api.remove(created.data.key.id, created.etag);
    assert.deepEqual((await api.get(copy.data.key.id)).data.materials, [m.key]);
    await api.update(copy.data.key.id, { ...body, archived: true }, copy.etag);
    assert.ok((await api.researches(true)).some(s => s.key.id === copy.data.key.id));
    assert.ok(!(await api.researches(false)).some(s => s.key.id === copy.data.key.id));
    await api.signOut();
    await assert.rejects(api.materials(), { status: 401 });
});

test('HTTP pagination, opaque ETag and multipart version', async () => {
    const { api, body } = await fixture();
    const { data } = await api.get('park');
    const calls = [];
    const http = createHttpApi(async (url, init) => {
        calls.push({ url, ...init });
        if (url.includes('?')) return Response.json({ items: [data], nextCursor: calls.length === 1 ? 'x&+' : null });
        if (url.endsWith('materials')) return Response.json((await api.materials())[0]);
        return Response.json(data, { headers: { ETag: '"opaque"' } });
    });
    assert.equal((await http.researches(false)).length, 2);
    assert.match(calls[1].url, /cursor=x%26%2B/);
    const result = await http.create(body, 'first');
    assert.equal(calls[2].headers['Idempotency-Key'], 'first');
    await http.update('park', body, result.etag);
    assert.equal(calls[3].headers['If-Match'], '"opaque"');
    await http.upload(new File(['x'], 'x.txt'), 'upload', data.materials[0]);
    assert.equal(calls[4].body.get('previousVersion'), '1');
});

test('HTTP v1 originalBlob preserves PDF bytes and content type', async () => {
    const bytes = new Uint8Array([0x25, 0x50, 0x44, 0x46, 0x2d]);
    const calls = [];
    const http = createHttpApi(async (url, init) => {
        calls.push({ url, ...init });
        if (url === '/api/v1/materials/11111111-1111-4111-8111-111111111111/2/content') {
            return new Response(bytes, { headers: { 'Content-Type': 'application/pdf' } });
        }
        return Promise.reject(new Error('Unexpected request ' + url));
    });
    const blob = await http.originalBlob({ id: '11111111-1111-4111-8111-111111111111', version: 2 });
    assert.equal(blob.type, 'application/pdf');
    assert.equal(blob.size, bytes.length);
    assert.deepEqual(new Uint8Array(await blob.arrayBuffer()), bytes);
    assert.equal(calls[0].headers.Accept, 'application/octet-stream, application/problem+json');
});

test('Pinned recommendations survive new editions and a failed rerun', async () => {
    const { api, open, body } = await fixture();
    const study = (await api.create({ ...body, materials: [] }, 'new')).data.key;
    const { id } = await api.start(study, 'run');
    assert.equal((await api.start(study, 'run')).id, id);
    await assert.rejects(api.report(id), { status: 409 });
    assert.equal((await api.status(id)).state, 'searching');
    const pending = await open().status(id);
    assert.equal(pending.state, 'awaiting_confirmation');
    const [first, second] = pending.suggestedSources;
    assert.ok(second);
    await assert.rejects(api.decide(id, [{ ...first, version: 999 }]), { status: 422 });
    await api.upload(new File(['new'], 'updated.txt'), 'upload', first);
    await api.decide(id, [first]);
    await api.decide(id, [first]);
    assert.equal((await open().status(id)).state, 'succeeded');
    const saved = (await api.get(study.id)).data;
    assert.deepEqual(saved.materials, [first]);
    assert.equal(saved.key.version, 2);
    assert.deepEqual((await api.report(id)).sources, [first]);
    const next = await api.start(saved.key, 'again', true);
    assert.deepEqual(next.selectedSources, [first]);
    await api.status(next.id);
    await api.status(next.id);
    await api.decide(next.id, []);
    assert.equal((await api.status(next.id)).state, 'failed');
    assert.equal((await open().get(study.id)).data.latestSuccessfulRunId, id);
    assert.deepEqual((await api.history(study.id)).map(r => r.state), ['failed', 'succeeded']);
    assert.deepEqual(await api.exportRun(id, 'geojson'), { type: 'FeatureCollection', features: [] });
    assert.deepEqual((await api.exportRun(id, 'json')).sources, [first]);
    await assert.rejects(api.exportRun(next.id, 'json'), { status: 409 });
});

test('All indexed materials selected, no confirmation needed, GeoJSON is preserved', async () => {
    const { api, body } = await fixture();
    const materials = (await api.materials()).map(m => m.key);
    const study = (await api.create({ ...body, materials }, 'new')).data.key;
    const { id } = await api.start(study, 'run');
    await api.status(id);
    assert.equal((await api.status(id)).state, 'running');
    assert.equal((await api.status(id)).state, 'succeeded');
    const geo = JSON.parse(JSON.stringify(await api.exportRun(id, 'geojson')));
    assert.equal(geo.type, 'FeatureCollection');
    assert.deepEqual(geo.features[0].geometry.coordinates, [37.6, 55.7]);
    await assert.rejects(api.upload(new File(['{}'], 'bad.geojson'), 'bad'), { status: 422 });
});

test('Concurrent edit blocks confirmation and does not strand a study', async () => {
    const { api, body } = await fixture();
    const study = await api.get('park');
    const { id } = await api.start(study.data.key, 'run');
    await api.status(id);
    const pending = await api.status(id);
    const edited = await api.update('park', body, study.etag);
    await assert.rejects(api.decide(id, pending.suggestedSources), { status: 409 });
    assert.equal((await api.status(id)).state, 'failed');
    assert.equal((await api.start(edited.data.key, 'retry')).state, 'queued');
});

test('Geometry collections, polygon holes, attributes and invalid positions', () => {
    const ring = [[0, 0], [1, 0], [0, 1], [0, 0]];
    const { shapes } = parseGeo(JSON.stringify({
        type: 'FeatureCollection', features: [{
            type: 'Feature', properties: { label: 'park' },
            geometry: { type: 'GeometryCollection', geometries: [
                { type: 'MultiPoint', coordinates: [[37, 55], [25, 30]] },
                { type: 'MultiLineString', coordinates: [ring] },
                { type: 'MultiPolygon', coordinates: [[ring, ring.map(([x, y]) => [x * .1 + .1, y * .1 + .1])]] },
            ] },
        }],
    }));
    assert.deepEqual(shapes.map(s => s.kind), ['point', 'point', 'line', 'area']);
    assert.equal(shapes.at(-1).paths.length, 2);
    assert.equal(shapes.at(-1).attributes.label, 'park');
    assert.throws(() => parseGeo('{"type":"Point","coordinates":[10,91]}'));
    assert.throws(() => parseGeo('{"type":"LineString","coordinates":[[1,2]]}'));
});

test('Seed history has queryable statuses and failed exports are rejected', async () => {
    const { api } = await fixture();
    for (const summary of await api.history('boundary')) {
        assert.equal((await api.status(summary.id)).state, summary.state);
    }
    await assert.rejects(api.exportRun('demo-failure', 'json'), { status: 409 });
});
