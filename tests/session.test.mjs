import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
    normalizeAgentUrl, readRememberedAgentUrl, rememberAgentUrl, rememberedAgentStorageKey, stateFromAssertion,
} from '../src/features/session/agent-url.ts';

function memoryStorage(initial = {}) {
    const values = new Map(Object.entries(initial));
    return {
        values,
        getItem(key) { return values.get(key) ?? null; },
        setItem(key, value) { values.set(key, value); },
    };
}

test('Agent address is remembered in normalized form and restored on the next login', () => {
    const storage = memoryStorage();
    rememberAgentUrl(' https://valentinkuzichev.hub.cybercore-hub.ru/ ', storage);
    assert.equal(storage.values.get(rememberedAgentStorageKey), 'https://valentinkuzichev.hub.cybercore-hub.ru');
    assert.equal(readRememberedAgentUrl(storage), 'https://valentinkuzichev.hub.cybercore-hub.ru');

    rememberAgentUrl('https://another.hub.cybercore-hub.ru', storage);
    assert.equal(readRememberedAgentUrl(storage), 'https://another.hub.cybercore-hub.ru');
});

test('Invalid or unavailable remembered agent storage is ignored', () => {
    for (const value of ['', 'not-a-url', 'http://agent1.localhost', 'https://agent1.localhost/path']) {
        const storage = memoryStorage({ [rememberedAgentStorageKey]: value });
        assert.equal(readRememberedAgentUrl(storage), undefined, value);
    }
    const storage = memoryStorage({ [rememberedAgentStorageKey]: 'https://valentinkuzichev.hub.cybercore-hub.ru/' });
    rememberAgentUrl('http://insecure', storage);
    assert.equal(readRememberedAgentUrl(storage), 'https://valentinkuzichev.hub.cybercore-hub.ru');

    const broken = { getItem() { throw new Error('denied'); }, setItem() { throw new Error('denied'); } };
    assert.equal(readRememberedAgentUrl(broken), undefined);
    assert.doesNotThrow(() => rememberAgentUrl('https://agent1.localhost', broken));
    assert.equal(readRememberedAgentUrl(undefined), undefined);
    assert.doesNotThrow(() => rememberAgentUrl('https://agent1.localhost', undefined));
});

test('Remembered agent uses the shared HTTPS origin rules', () => {
    const storage = memoryStorage();
    rememberAgentUrl('https://agent1.localhost', storage);
    assert.equal(readRememberedAgentUrl(storage), normalizeAgentUrl('https://agent1.localhost'));
});

test('State is extracted from the signed payload of VIEWER-ASSERTION/2', () => {
    const payload = 'VklFV0VSLUFTU0VSVElPTi8yCnB1cnBvc2U9dmlld2VyLWFzc2VydGlvbi8yCmF1ZD1kaWQ6Y3liZXJjb3JlOnNlcnZpY2UKc2VydmljZURpZD1kaWQ6Y3liZXJjb3JlOnNlcnZpY2UKc3ViamVjdD1kaWQ6Y3liZXJjb3JlOmFnZW50CmFnZW50RGlkPWRpZDpjeWJlcmNvcmU6YWdlbnQKY2FsbGJhY2s9aHR0cHM6Ly9hcHAuZ2VvY29udGV4dC5ydS9hdXRoL2NhbGxiYWNrCnN0YXRlPUFBRUNBd1FGQmdjSUNRb0xEQTBPRHhBUkVoTVVGUllYR0JrYUd4d2RIaDgKY2hhbGxlbmdlPUlDRWlJeVFsSmljb0tTb3JMQzB1THpBeE1qTTBOVFkzT0RrNk96dzlQajgKZXhjaGFuZ2VQYXRoPS9hcGkvZ2VvY29udGV4dC92aWV3ZXIvc2Vzc2lvbgpyZXF1ZXN0SGFzaD04OGEyZjdmMzVlNzU1MDRmYzQxMWQ5YTk4NGZhYTU3YmVlYzZmNDU2NWE1ZjYyNDg3ZDcwNjg4ODEwY2FmYTUxCnJlcXVlc3RFeHBpcmVzPTE3NjY0MDAzMDAKcHJpbmNpcGFsUHJlc2VudD10cnVlCnByaW5jaXBhbFR5cGU9cGVyc29uCmV4cGlyZXM9MTc2NjQwMDA2MQ==';
    assert.equal(stateFromAssertion({ payload }), 'AAECAwQFBgcICQoLDA0ODxAREhMUFRYXGBkaGxwdHh8');
    assert.equal(stateFromAssertion({ payload: 'not-base64' }), undefined);
    assert.equal(stateFromAssertion({}), undefined);
});
