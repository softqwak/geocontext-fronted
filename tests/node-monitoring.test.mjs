import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { test } from 'node:test';
import { createDemoApi } from '../src/api/demo/demo-api.ts';
import { isNodeStatus } from '../src/api/contract.ts';
import {
    ageLabel, availabilityLabel, buildServiceGraph, demoExampleAllowed, formatBytes, formatCost, formatNumber,
    isNodeStale, keyStatusLabel, llmCostLabel, modelReadyLabel, modelSourceLabel, nodeModelBadgeLabel,
    nodeModelsBadgeState, nodeModelsModeLabel, nodeModelsStatusLabel, nodeStatusLabel, operationDetail,
    operationStateLabel, pollDelayMs, sectionReasonLabel, serviceFields, serviceMetrics, serviceStatusLabel,
    staleAgeSeconds, storageRows,
} from '../src/features/account/node.ts';

function memoryStorage() {
    const map = new Map();
    return {
        getItem: key => map.get(key) ?? null,
        setItem: (key, value) => map.set(key, value),
        removeItem: key => map.delete(key),
    };
}

function service(overrides = {}) {
    return {
        id: 'svc', role: 'custom-role', name: 'Сервис', version: '1.0', status: 'ok', available: true,
        latencyMs: 12, ...overrides,
    };
}

test('Node labels, service metrics and optional fields are data driven', () => {
    assert.equal(nodeStatusLabel('ok'), 'В норме');
    assert.equal(nodeStatusLabel('degraded'), 'Ограниченная работа');
    assert.equal(nodeStatusLabel('down'), 'Недоступен');
    assert.equal(serviceStatusLabel('down'), 'Недоступен');
    assert.equal(availabilityLabel(true), 'Доступен');
    assert.equal(availabilityLabel(false), 'Недоступен');
    assert.equal(keyStatusLabel({ configured: true }), 'Ключ задан');
    assert.equal(keyStatusLabel({ configured: false }), 'Ключ не задан');
    assert.match(sectionReasonLabel('not_connected'), /подключена/);
    assert.match(sectionReasonLabel('forbidden'), /Недостаточно прав/);
    assert.match(sectionReasonLabel('custom_reason'), /custom_reason/);
    assert.ok(sectionReasonLabel(null).length > 0);
    assert.equal(nodeModelsStatusLabel('ok'), 'Готовы');
    assert.equal(nodeModelsStatusLabel('disabled'), 'RAG выключен');
    assert.equal(nodeModelsBadgeState('disabled'), 'down');
    assert.equal(nodeModelsBadgeState('degraded'), 'degraded');
    assert.equal(modelReadyLabel(true), 'Готова');
    assert.equal(modelReadyLabel(false), 'Недоступна');
    assert.equal(nodeModelBadgeLabel({ ready: true, active: true }), 'Готова');
    assert.equal(nodeModelBadgeLabel({ ready: false, active: true }), 'Недоступна');
    assert.equal(nodeModelBadgeLabel({ ready: false, active: false }), 'Отключена');
    assert.match(nodeModelsModeLabel('minimal'), /Минимальный RAG/);
    assert.match(nodeModelsModeLabel('full'), /Полный RAG/);
    assert.ok(nodeModelsModeLabel(undefined).length > 0);
    assert.equal(modelSourceLabel('bundled'), 'Входит в поставку');
    assert.equal(modelSourceLabel('local'), 'Локальный хост');

    const full = service({ latencyMs: 12.5, queue: 3 });
    const metrics = serviceMetrics(full);
    assert.deepEqual(metrics.map(metric => metric.id), ['latency', 'queue']);
    assert.equal(metrics[0].value, '12,5 мс');
    assert.equal(metrics[1].value, '3');

    const fields = serviceFields(full);
    assert.deepEqual(fields.map(field => field.id), ['role', 'version', 'state', 'availability', 'latency', 'queue']);
    assert.equal(fields[0].value, 'custom-role');

    const sparse = service({ role: 'future-role', version: null, status: 'degraded', available: false, latencyMs: null, queue: undefined });
    const sparseFields = serviceFields(sparse);
    assert.equal(sparseFields.find(field => field.id === 'role').value, 'future-role');
    assert.equal(sparseFields.find(field => field.id === 'version').value, 'Не указана');
    assert.equal(sparseFields.find(field => field.id === 'state').value, 'Ограниченная работа');
    assert.equal(sparseFields.find(field => field.id === 'availability').value, 'Недоступен');
    assert.equal(sparseFields.some(field => field.id === 'latency'), false);
    assert.equal(sparseFields.some(field => field.id === 'queue'), false);
});

test('Storage sizes stay separate and missing values are not zero', () => {
    const rows = storageRows({ databaseBytes: 7340032, libraryBytes: 12582912, indexBytes: 4194304 });
    assert.deepEqual(rows.map(row => row.id), ['database', 'library', 'index']);
    assert.deepEqual(rows.map(row => row.label), ['База данных', 'Оригиналы библиотеки', 'Поисковый индекс']);
    assert.deepEqual(rows.map(row => row.value), ['7 МБ', '12 МБ', '4 МБ']);
    assert.equal(rows.some(row => /всего|итого/i.test(row.label)), false);

    const partial = storageRows({ databaseBytes: null, libraryBytes: 0, indexBytes: null });
    assert.deepEqual(partial.map(row => row.value), ['Нет данных', '0 Б', 'Нет данных']);
    assert.equal(formatBytes(1536), '1,5 КБ');
    assert.equal(formatBytes(null), 'Нет данных');
    assert.equal(formatBytes(-1), 'Нет данных');
    assert.equal(formatBytes(1024), '1 КБ');
});

test('Token counts and LLM cost keep currency, tariff period and estimate mark', () => {
    assert.equal(formatNumber(5040), '5 040');
    assert.equal(formatNumber(0), '0');
    const cost = formatCost({ amount: 0.015, currency: 'USD', tariffPeriod: 'month', estimated: true });
    assert.match(cost, /0,015 USD/);
    assert.match(cost, /month/);
    assert.match(cost, /оценка/);
    assert.equal(formatCost(null), null);
    assert.equal(llmCostLabel({ estimatedCost: null }), 'Оценка стоимости не передана');
    assert.match(llmCostLabel({
        estimatedCost: { amount: 2, currency: 'EUR', tariffPeriod: 'year', estimated: true },
    }), /2 EUR.*year.*оценка/);
});

test('Staleness and polling delays use checkedAt and staleAfterSeconds', () => {
    const checkedAt = '2026-12-21T12:00:00.000Z';
    const status = { checkedAt, staleAfterSeconds: 60 };
    const start = Date.parse(checkedAt);
    assert.equal(isNodeStale(status, start), false);
    assert.equal(isNodeStale(status, start + 59_000), false);
    assert.equal(isNodeStale(status, start + 60_000), true);
    assert.equal(isNodeStale({ checkedAt: 'bad', staleAfterSeconds: 60 }, start), true);
    assert.equal(staleAgeSeconds(status, start + 125_000), 125);
    assert.equal(ageLabel(2), 'только что');
    assert.equal(ageLabel(30), '30 с назад');
    assert.equal(ageLabel(125), '2 мин назад');
    assert.equal(ageLabel(7200), '2 ч назад');

    assert.equal(pollDelayMs(60), 30000);
    assert.equal(pollDelayMs(10), 5000);
    assert.equal(pollDelayMs(2), 1000);
    assert.equal(pollDelayMs(1), 1000);
    assert.equal(pollDelayMs(3600), 30000);
    assert.equal(pollDelayMs(0), 15000);
    assert.equal(demoExampleAllowed(false, { demo: true }), false);
    assert.equal(demoExampleAllowed(true, { demo: true }), true);
    assert.equal(demoExampleAllowed(true, null), true);
    assert.equal(demoExampleAllowed(true, { demo: false }), false);
});

test('Service graph uses only API services and dependencies', () => {
    const emptyEdges = buildServiceGraph({
        services: [
            service({ id: 'gateway', role: 'gateway', name: 'Шлюз' }),
            service({ id: 'worker', role: 'custom-role', name: 'Работник', version: null }),
        ],
        dependencies: [],
    });
    assert.deepEqual(emptyEdges.nodes.map(node => node.id), ['gateway', 'worker']);
    assert.equal(emptyEdges.edges.length, 0);
    assert.equal(emptyEdges.nodes[1].data.role, 'custom-role');
    assert.equal(emptyEdges.nodes[1].data.version, null);
    assert.equal(emptyEdges.nodes[1].type, 'service');
    assert.ok(Number.isFinite(emptyEdges.nodes[0].position.x));
    assert.ok(Number.isFinite(emptyEdges.nodes[0].position.y));

    const graph = buildServiceGraph({
        services: [
            service({ id: 'gateway', role: 'gateway', name: 'Шлюз' }),
            service({ id: 'database', role: 'database', name: 'База данных' }),
            service({ id: 'indexer', role: 'indexer', name: 'Индексатор' }),
            service({ id: 'llm', role: 'llm', name: 'Модель', version: null }),
        ],
        dependencies: [
            { from: 'gateway', to: 'database', kind: 'sql' },
            { from: 'gateway', to: 'indexer', kind: 'http' },
            { from: 'indexer', to: 'llm', kind: 'http' },
            { from: 'missing', to: 'llm' },
        ],
    });
    assert.equal(graph.nodes.length, 4);
    assert.equal(graph.edges.length, 3);
    assert.deepEqual(graph.edges.map(edge => [edge.source, edge.target, edge.label]), [
        ['gateway', 'database', 'sql'],
        ['gateway', 'indexer', 'http'],
        ['indexer', 'llm', 'http'],
    ]);
    const byId = new Map(graph.nodes.map(node => [node.id, node]));
    assert.equal(byId.get('gateway').position.x, 0);
    assert.ok(byId.get('database').position.x > byId.get('gateway').position.x);
    assert.ok(byId.get('indexer').position.x > byId.get('gateway').position.x);
    assert.ok(byId.get('llm').position.x > byId.get('indexer').position.x);
    const positions = new Set(graph.nodes.map(node => `${node.position.x}:${node.position.y}`));
    assert.equal(positions.size, graph.nodes.length);

    const cyclic = buildServiceGraph({
        services: [service({ id: 'a' }), service({ id: 'b' }), service({ id: 'c' })],
        dependencies: [
            { from: 'a', to: 'b' },
            { from: 'b', to: 'a' },
            { from: 'b', to: 'c' },
        ],
    });
    assert.equal(cyclic.nodes.length, 3);
    assert.equal(cyclic.edges.length, 3);
    assert.equal(cyclic.edges.some(edge => edge.label !== undefined), false);
    assert.ok(cyclic.nodes.every(node => Number.isFinite(node.position.x) && Number.isFinite(node.position.y)));

    const empty = buildServiceGraph({ services: [], dependencies: [] });
    assert.deepEqual(empty, { nodes: [], edges: [] });
});

test('Demo node graph matches the demo registry without invented links', async () => {
    const storage = memoryStorage();
    const api = createDemoApi(storage, () => assert.fail('Unexpected network request'), () => Date.UTC(2026, 11, 21, 12), storage);
    await api.signIn();
    const status = await api.node();
    assert.ok(isNodeStatus(status));
    const graph = buildServiceGraph(status);
    assert.equal(graph.nodes.length, status.services.length);
    assert.deepEqual(graph.nodes.map(node => node.id), status.services.map(item => item.id));
    assert.equal(graph.edges.length, status.dependencies.length);
    assert.deepEqual(
        graph.edges.map(edge => [edge.source, edge.target, edge.label ?? null]),
        status.dependencies.map(dep => [dep.from, dep.to, dep.kind ?? null]),
    );
});

test('Operation journal labels summarize result, failure and progress', () => {
    assert.equal(operationStateLabel('queued'), 'В очереди');
    assert.equal(operationStateLabel('running'), 'Выполняется');
    assert.equal(operationStateLabel('succeeded'), 'Завершена');
    assert.equal(operationStateLabel('failed'), 'Ошибка');
    const base = {
        id: 'op', operationId: 'reindex', title: 'Операция', state: 'running',
        createdAt: '2026-12-21T12:00:00.000Z', updatedAt: '2026-12-21T12:00:00.000Z',
        initiator: { id: 'agent', name: 'Агент' }, progress: null, result: null, failure: null,
    };
    assert.equal(operationDetail({ ...base, progress: { step: 'Индексация', completed: 1, total: 2 } }), 'Шаг: Индексация');
    assert.equal(operationDetail({ ...base, result: { summary: 'Готово', at: base.updatedAt } }), 'Готово');
    assert.equal(operationDetail({
        ...base, failure: { title: 'Сбой', status: 503, code: 'unavailable' },
    }), 'Ошибка: Сбой');
    assert.equal(operationDetail(base), 'Выполняется');
});

test('Node section components share the account props contract and stay read-only', async () => {
    const names = ['NodeOverview.vue', 'NodeServiceMap.vue', 'NodeConnections.vue', 'NodeReplicas.vue'];
    for (const name of names) {
        const text = await readFile(new URL('../src/features/account/' + name, import.meta.url), 'utf8');
        assert.match(text, /defineProps<\{ api: GeoContextApi; capabilities: Capabilities; demo: boolean \}>\(\)/);
        assert.match(text, /useNodeStatus\(/);
        for (const mutation of ['updateRag', 'setLlmKey', 'removeLlmKey', 'startOperation']) {
            assert.equal(text.includes(mutation), false, name + ' must not call ' + mutation);
        }
    }
    const map = await readFile(new URL('../src/features/account/NodeServiceMap.vue', import.meta.url), 'utf8');
    assert.match(map, /from '@xyflow\/vue'/);
    assert.match(map, /@xyflow\/vue\/style\.css/);
    assert.match(map, /buildServiceGraph/);
    for (const stub of ['NodeConnections.vue', 'NodeReplicas.vue']) {
        const text = await readFile(new URL('../src/features/account/' + stub, import.meta.url), 'utf8');
        assert.match(text, /demoExampleAllowed/);
        assert.match(text, /sectionReasonLabel/);
        assert.match(text, /Возможность не подключена/);
    }
});
