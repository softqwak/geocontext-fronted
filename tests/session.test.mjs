import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
    agentDisplayName, agentHost, clearPendingAgentUrl, composeAgentUrl, forgetAgent,
    legacyRememberedAgentStorageKey, normalizeAgentUrl, readPendingAgentUrl, readRememberedAgents,
    rememberAgent, rememberPendingAgentUrl, rememberedAgentsStorageKey, stateFromAssertion,
} from '../src/features/session/agent-url.ts';

function memoryStorage(initial = {}) {
    const values = new Map(Object.entries(initial));
    return {
        values,
        getItem(key) { return values.get(key) ?? null; },
        setItem(key, value) { values.set(key, value); },
        removeItem(key) { values.delete(key); },
    };
}

test('Visited agents are kept only in this browser storage, newest first', () => {
    const storage = memoryStorage();
    rememberAgent(' https://kuzichev.qwak.space/ ', storage);
    rememberAgent('https://acoorok.qwak.space', storage);
    assert.deepEqual(readRememberedAgents(storage).map(agent => agent.url),
        ['https://acoorok.qwak.space', 'https://kuzichev.qwak.space']);
    assert.match(storage.values.get(rememberedAgentsStorageKey), /acoorok\.qwak\.space/);

    rememberAgent({ url: 'https://kuzichev.qwak.space', name: 'Валентин Кузичев' }, storage);
    const agents = readRememberedAgents(storage);
    assert.equal(agents[0].url, 'https://kuzichev.qwak.space');
    assert.equal(agents[0].name, 'Валентин Кузичев');
    assert.equal(agents.length, 2);

    forgetAgent('https://kuzichev.qwak.space', storage);
    assert.deepEqual(readRememberedAgents(storage).map(agent => agent.url), ['https://acoorok.qwak.space']);
    forgetAgent('https://acoorok.qwak.space', storage);
    assert.deepEqual(readRememberedAgents(storage), []);
});

test('Legacy single remembered agent is migrated into the local list', () => {
    const storage = memoryStorage({ [legacyRememberedAgentStorageKey]: 'https://agent1.localhost/' });
    assert.deepEqual(readRememberedAgents(storage), [{ url: 'https://agent1.localhost' }]);
    rememberAgent('https://agent1.localhost', storage);
    forgetAgent('https://agent1.localhost', storage);
    assert.deepEqual(readRememberedAgents(storage), []);
});

test('Invalid or unavailable remembered agents storage is ignored', () => {
    const storage = memoryStorage({ [rememberedAgentsStorageKey]: 'not-json' });
    assert.deepEqual(readRememberedAgents(storage), []);
    for (const value of ['', 'not-a-url', 'http://agent1.localhost', 'https://agent1.localhost/path']) {
        const invalid = memoryStorage({ [legacyRememberedAgentStorageKey]: value });
        assert.deepEqual(readRememberedAgents(invalid), [], value);
    }
    const broken = { getItem() { throw new Error('denied'); }, setItem() { throw new Error('denied'); } };
    assert.deepEqual(readRememberedAgents(broken), []);
    assert.doesNotThrow(() => rememberAgent('https://agent1.localhost', broken));
    assert.deepEqual(readRememberedAgents(undefined), []);
    assert.doesNotThrow(() => rememberAgent('https://agent1.localhost', undefined));
    assert.deepEqual(readRememberedAgents(memoryStorage({
        [rememberedAgentsStorageKey]: JSON.stringify([{ url: 'http://insecure' }, { url: 'https://ok.test' }]),
    })), [{ url: 'https://ok.test' }]);
});

test('Agent address is composed from the agent name and server', () => {
    assert.equal(composeAgentUrl('kuzichev', 'qwak.space'), 'https://kuzichev.qwak.space');
    assert.equal(composeAgentUrl(' Test ', '.Qwak.Space.'), 'https://test.qwak.space');
    assert.equal(composeAgentUrl('agent-1', 'hub.cybercore-hub.ru'), 'https://agent-1.hub.cybercore-hub.ru');
    assert.equal(normalizeAgentUrl('https://agent1.localhost'), 'https://agent1.localhost');
    for (const [name, server] of [
        ['', 'qwak.space'], ['kuzichev', ''], ['kuzi.chev', 'qwak.space'], ['https://kuzichev', 'qwak.space'],
        ['kuzichev', 'https://qwak.space'], ['kuzichev', 'qwak'], ['kuzichev', 'qwak.space/path'],
        ['-bad', 'qwak.space'], ['bad-', 'qwak.space'], ['bad_name', 'qwak.space'], ['bad name', 'qwak.space'],
    ]) {
        assert.equal(composeAgentUrl(name, server), undefined, `${name} @ ${server}`);
    }
    for (const value of ['', 'http://agent1.localhost', 'https://user@agent1.localhost',
        'https://agent1.localhost/path', 'https://agent1.localhost/?x=1', 'https://agent1.localhost/#a',
        'not-a-url']) {
        assert.equal(normalizeAgentUrl(value), undefined, value);
    }
});

test('Agent display helpers derive a readable name and host', () => {
    assert.equal(agentHost('https://kuzichev.qwak.space'), 'kuzichev.qwak.space');
    assert.equal(agentDisplayName({ url: 'https://kuzichev.qwak.space' }), 'kuzichev');
    assert.equal(agentDisplayName({ url: 'https://kuzichev.qwak.space', name: 'Валентин Кузичев' }), 'Валентин Кузичев');
});

test('Pending sign-in agent is stored locally and cleared after use', () => {
    const storage = memoryStorage();
    rememberPendingAgentUrl('https://kuzichev.qwak.space/', storage);
    assert.equal(readPendingAgentUrl(storage), 'https://kuzichev.qwak.space');
    clearPendingAgentUrl(storage);
    assert.equal(readPendingAgentUrl(storage), undefined);
    assert.equal(storage.values.has('geocontext.login.pending.v1'), false);
    assert.equal(readPendingAgentUrl(undefined), undefined);
});

test('State is extracted from the signed payload of VIEWER-ASSERTION/2', () => {
    const payload = 'VklFV0VSLUFTU0VSVElPTi8yCnB1cnBvc2U9dmlld2VyLWFzc2VydGlvbi8yCmF1ZD1kaWQ6Y3liZXJjb3JlOnNlcnZpY2UKc2VydmljZURpZD1kaWQ6Y3liZXJjb3JlOnNlcnZpY2UKc3ViamVjdD1kaWQ6Y3liZXJjb3JlOmFnZW50CmFnZW50RGlkPWRpZDpjeWJlcmNvcmU6YWdlbnQKY2FsbGJhY2s9aHR0cHM6Ly9hcHAuZ2VvY29udGV4dC5ydS9hdXRoL2NhbGxiYWNrCnN0YXRlPUFBRUNBd1FGQmdjSUNRb0xEQTBPRHhBUkVoTVVGUllYR0JrYUd4d2RIaDgKY2hhbGxlbmdlPUlDRWlJeVFsSmljb0tTb3JMQzB1THpBeE1qTTBOVFkzT0RrNk96dzlQajgKZXhjaGFuZ2VQYXRoPS9hcGkvZ2VvY29udGV4dC92aWV3ZXIvc2Vzc2lvbgpyZXF1ZXN0SGFzaD04OGEyZjdmMzVlNzU1MDRmYzQxMWQ5YTk4NGZhYTU3YmVlYzZmNDU2NWE1ZjYyNDg3ZDcwNjg4ODEwY2FmYTUxCnJlcXVlc3RFeHBpcmVzPTE3NjY0MDAzMDAKcHJpbmNpcGFsUHJlc2VudD10cnVlCnByaW5jaXBhbFR5cGU9cGVyc29uCmV4cGlyZXM9MTc2NjQwMDA2MQ==';
    assert.equal(stateFromAssertion({ payload }), 'AAECAwQFBgcICQoLDA0ODxAREhMUFRYXGBkaGxwdHh8');
    assert.equal(stateFromAssertion({ payload: 'not-base64' }), undefined);
    assert.equal(stateFromAssertion({}), undefined);
});
