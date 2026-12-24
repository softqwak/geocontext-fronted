import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { test } from 'node:test';
import { ApiError } from '../src/api/api.ts';
import { ownerCapabilities, viewerCapabilities } from '../src/api/contract.ts';
import { createAgentsController } from '../src/features/account/agents.ts';

function directory() {
    return {
        items: [{
            name: 'Кабинетный агент',
            url: 'https://cabinet-agent.example',
            did: 'did:cybercore:cabinet-agent',
            source: 'cabinet',
            addedAt: '2026-12-22T10:00:00.000Z',
        }],
        requests: [{
            url: 'https://pending-agent.example',
            attempts: 2,
            lastSeenAt: '2026-12-23T11:00:00.000Z',
        }],
        autoTrust: false,
    };
}

function fakeApi(options = {}) {
    const calls = [];
    const current = directory();
    const api = {
        async agents() {
            calls.push({ method: 'agents' });
            return structuredClone(current);
        },
        async trustAgent(body) {
            calls.push({ method: 'trustAgent', body });
            if (options.trustAgent) return options.trustAgent(body, current);
            return structuredClone(current);
        },
        async setAgentAutoTrust(enabled) {
            calls.push({ method: 'setAgentAutoTrust', enabled });
            if (options.setAgentAutoTrust) return options.setAgentAutoTrust(enabled, current);
            current.autoTrust = enabled;
            return structuredClone(current);
        },
        async removeAgent(url) {
            calls.push({ method: 'removeAgent', url });
            return structuredClone(current);
        },
        async dismissAgentRequest(url) {
            calls.push({ method: 'dismissAgentRequest', url });
            return structuredClone(current);
        },
    };
    return { api, calls };
}

test('View-only role sees agents and requests but cannot invoke mutating actions', async () => {
    const { api, calls } = fakeApi();
    const controller = createAgentsController(api, () => viewerCapabilities);
    await controller.load();
    assert.equal(controller.directory.value.items.length, 1);
    assert.equal(controller.directory.value.requests.length, 1);
    assert.equal(controller.autoTrust.value, false);
    assert.equal(controller.canManage.value, false);

    const request = controller.directory.value.requests[0];
    const agent = controller.directory.value.items[0];
    controller.drafts.value[request.url] = { name: 'Заявка' };
    controller.manual.value = {
        name: 'Новый агент',
        url: 'https://manual-agent.example',
    };

    assert.equal(await controller.approve(request), false);
    assert.equal(await controller.dismiss(request), false);
    assert.equal(await controller.remove(agent), false);
    assert.equal(await controller.setAutoTrust(true), false);
    assert.equal(await controller.addManual(), false);
    assert.deepEqual(calls, [{ method: 'agents' }]);
    assert.equal(controller.manual.value.name, 'Новый агент');
    assert.equal(controller.manual.value.url, 'https://manual-agent.example');
});

test('Owner role trusts agent with one button without DID and manages auto-trust', async () => {
    const { api, calls } = fakeApi();
    let changed = 0;
    const controller = createAgentsController(api, () => ownerCapabilities, {
        onChanged: () => { changed++; },
    });
    await controller.load();
    assert.equal(controller.canManage.value, true);
    const request = controller.directory.value.requests[0];
    const agent = controller.directory.value.items[0];
    controller.drafts.value[request.url] = { name: 'Доверенный' };

    assert.equal(await controller.approve(request), true);
    assert.equal(await controller.setAutoTrust(true), true);
    assert.equal(controller.autoTrust.value, true);
    assert.equal(await controller.dismiss(request), true);
    assert.equal(await controller.remove(agent), true);
    controller.manual.value = {
        name: 'Ручной агент',
        url: 'https://manual-agent.example',
    };
    assert.equal(await controller.addManual(), true);
    assert.deepEqual(controller.manual.value, { name: '', url: '' });
    assert.equal(changed, 5);
    assert.deepEqual(calls.slice(1), [
        {
            method: 'trustAgent',
            body: { name: 'Доверенный', url: request.url },
        },
        { method: 'setAgentAutoTrust', enabled: true },
        { method: 'dismissAgentRequest', url: request.url },
        { method: 'removeAgent', url: agent.url },
        {
            method: 'trustAgent',
            body: { name: 'Ручной агент', url: 'https://manual-agent.example' },
        },
    ]);
});

test('Failed DID discovery keeps the form and explains the error, then clears on success', async () => {
    let mode = 'unresolved';
    const { api, calls } = fakeApi({
        trustAgent(body) {
            if (mode === 'unresolved') {
                throw new ApiError(422, 'did_unresolved');
            }
            if (mode === 'network') throw new Error('network down');
            return { items: [], requests: [], autoTrust: false };
        },
    });
    const controller = createAgentsController(api, () => ownerCapabilities);
    await controller.load();
    controller.manual.value = {
        name: 'Рабочий агент',
        url: 'https://worker.example',
    };

    assert.equal(await controller.addManual(), false);
    assert.equal(controller.error.value,
        'Не удалось автоматически получить DID агента. Проверьте адрес и доступность агента.');
    assert.deepEqual(controller.manual.value, {
        name: 'Рабочий агент',
        url: 'https://worker.example',
    });

    mode = 'network';
    assert.equal(await controller.addManual(), false);
    assert.match(controller.error.value, /Проверьте подключение/);
    assert.deepEqual(controller.manual.value, {
        name: 'Рабочий агент',
        url: 'https://worker.example',
    });

    mode = 'ok';
    assert.equal(await controller.addManual(), true);
    assert.deepEqual(controller.manual.value, { name: '', url: '' });
    assert.deepEqual(calls.at(-1), {
        method: 'trustAgent',
        body: { name: 'Рабочий агент', url: 'https://worker.example' },
    });
});

test('Agents section hides mutating controls and has no manual DID input', async () => {
    const source = await readFile(new URL('../src/features/account/sections/AgentsSection.vue', import.meta.url), 'utf8');
    assert.match(source, /v-if="canManage && drafts\[request\.url\]"/);
    assert.match(source, /v-if="canManage" class="agents-actions"/);
    assert.match(source, /v-if="canManage && agent\.source === 'cabinet'"/);
    assert.match(source, /v-if="canManage" class="agents-section"/);
    assert.match(source, /:disabled="!canManage \|\| busy"/);
    assert.doesNotMatch(source, /v-model="[^"]*\.did"/);
    assert.doesNotMatch(source, /props\.api\.trustAgent|props\.api\.removeAgent|props\.api\.dismissAgentRequest/);
});
