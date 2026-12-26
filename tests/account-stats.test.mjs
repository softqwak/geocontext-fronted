import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
    activityChartData, activityHasData, activityIsEmpty, attentionTarget, calendarDate, costCaption, costLabel,
    errorKindLabel, formatBytes, formatDateTime, formatMoney, periodLabel, periodRangeLabel, shouldAutoRefresh,
    shortDay, statsHasActivity, statsIsEmpty, statsPeriods, statsViewState, tariffPeriodLabel, tokenChartData,
} from '../src/features/account/stats.ts';

function day(date, patch = {}) {
    return {
        date, studies: 0, recordBytes: 0, files: 0, fileBytes: 0, runsSucceeded: 0, runsFailed: 0,
        reports: 0, llmRequests: 0, inputTokens: 0, outputTokens: 0, ...patch,
    };
}

function emptyStats(patch = {}) {
    return {
        period: { kind: '7d', from: '2026-12-14T12:00:00.000Z', to: '2026-12-21T12:00:00.000Z', timezone: 'UTC' },
        generatedAt: '2026-12-21T12:00:00.000Z',
        studies: { created: 0, recordBytes: 0 },
        files: { uploaded: 0, bytes: 0 },
        runs: { total: 0, succeeded: 0, failed: 0 },
        reports: { completed: 0 },
        llm: { requests: 0, inputTokens: 0, outputTokens: 0, estimatedCost: null },
        activity: [],
        errors: [],
        ...patch,
    };
}

const normalize = value => value.replace(/\u00a0/g, ' ');

test('Periods, dates and durations have stable Russian labels', () => {
    assert.deepEqual(statsPeriods.map(item => item.value), ['7d', '30d', 'all']);
    assert.equal(periodLabel('7d'), '7 дней');
    assert.equal(periodLabel('30d'), '30 дней');
    assert.equal(periodLabel('all'), 'Всё время');

    const seven = periodRangeLabel({
        kind: '7d', from: '2026-12-14T12:00:00.000Z', to: '2026-12-21T12:00:00.000Z', timezone: 'UTC',
    });
    assert.match(seven, / - /);
    assert.match(seven, /2026/);
    const all = periodRangeLabel({
        kind: 'all', from: null, to: '2026-12-21T12:00:00.000Z', timezone: 'UTC',
    });
    assert.match(all, /^За всё время, по /);
    assert.match(all, /2026/);

    assert.equal(shortDay('2026-12-21'), '21.12');
    assert.equal(calendarDate('2026-12-21'), '21.12.2026');
    assert.equal(shortDay('bad'), 'bad');
    const dateTime = formatDateTime('2026-12-21T12:00:00.000Z', 'UTC');
    assert.match(dateTime, /21/);
    assert.match(dateTime, /12:00/);
    assert.ok(dateTime.length > 0);
});

test('Bytes, money and cost estimates are formatted separately with currency and tariff', () => {
    assert.equal(formatBytes(0), '0 Б');
    assert.equal(normalize(formatBytes(1023)), '1 023 Б');
    assert.equal(formatBytes(1536), '1,5 КБ');
    assert.equal(formatBytes(7340032), '7 МБ');

    const cost = { amount: 0.015, currency: 'USD', tariffPeriod: 'month', estimated: true };
    assert.equal(formatMoney(cost), '0,015 USD');
    assert.equal(tariffPeriodLabel('month'), 'месяц');
    assert.equal(tariffPeriodLabel('day'), 'день');
    assert.equal(tariffPeriodLabel('unknown'), 'unknown');
    assert.match(costCaption(cost), /оценка/);
    assert.match(costCaption(cost), /тарифный период: месяц/);
    const label = costLabel(cost);
    assert.match(label, /0,015 USD/);
    assert.match(label, /оценка/);
    assert.match(label, /тарифный период: месяц/);
    assert.equal(costLabel(null), 'Оценка недоступна');
    assert.match(costCaption(null), /не вернул/);
});

test('Empty stats are distinguished from real zero values and errors', () => {
    const empty = emptyStats();
    assert.equal(statsIsEmpty(empty), true);
    assert.equal(statsHasActivity(empty), false);
    assert.equal(activityIsEmpty(empty), true);
    assert.equal(statsViewState({ stats: null }), 'loading');
    assert.equal(statsViewState({ stats: null, error: 'fail' }), 'error');
    assert.equal(statsViewState({ stats: empty }), 'empty');
    assert.equal(statsViewState({ stats: empty, error: 'stale' }), 'empty');

    const withActivity = emptyStats({
        studies: { created: 1, recordBytes: 2048 },
        activity: [day('2026-12-20', { studies: 1, recordBytes: 2048 })],
    });
    assert.equal(statsIsEmpty(withActivity), false);
    assert.equal(statsHasActivity(withActivity), true);
    assert.equal(activityIsEmpty(withActivity), false);
    assert.equal(statsViewState({ stats: withActivity }), 'ready');

    const onlyError = emptyStats({
        errors: [{
            id: 'e1', kind: 'run', title: 'Сбой', occurredAt: '2026-12-20T10:00:00.000Z',
            code: 'unavailable', researchId: 'study', runId: 'run', material: null,
        }],
    });
    assert.equal(statsIsEmpty(onlyError), false);
    assert.equal(statsHasActivity(onlyError), false);
    assert.equal(activityIsEmpty(onlyError), true);
    assert.equal(statsViewState({ stats: onlyError }), 'ready');
    assert.equal(activityHasData([day('2026-12-20'), day('2026-12-21', { llmRequests: 2 })]), true);
});

test('Attention items link to materials or research history', () => {
    assert.equal(errorKindLabel('run'), 'Запуск');
    assert.equal(errorKindLabel('indexing'), 'Индексация');

    const run = attentionTarget({
        id: 'e1', kind: 'run', title: 'Сбой запуска', occurredAt: '2026-12-20T10:00:00.000Z',
        code: 'unavailable', researchId: 'park', runId: 'run-1', material: null,
    });
    assert.deepEqual(run, {
        kind: 'research', id: 'park', runId: 'run-1', label: 'Открыть исследование и историю запусков',
    });
    const runWithoutId = attentionTarget({
        id: 'e2', kind: 'run', title: 'Сбой запуска', occurredAt: '2026-12-20T10:00:00.000Z',
        code: 'unavailable', researchId: 'park', runId: null, material: null,
    });
    assert.equal(runWithoutId?.label, 'Открыть исследование');

    const material = attentionTarget({
        id: 'e3', kind: 'indexing', title: 'Ошибка индексации', occurredAt: '2026-12-20T10:00:00.000Z',
        code: 'indexing_failed', researchId: null, runId: null, material: { id: 'file', version: 2 },
    });
    assert.deepEqual(material, {
        kind: 'material', ref: { id: 'file', version: 2 }, label: 'Открыть материал в библиотеке',
    });
    assert.equal(attentionTarget({
        id: 'e4', kind: 'indexing', title: 'Без ссылки', occurredAt: '2026-12-20T10:00:00.000Z',
        code: 'indexing_failed', researchId: null, runId: null, material: null,
    }), null);
});

test('Auto refresh runs only when the account tab is active and visible', () => {
    assert.equal(shouldAutoRefresh(true, true), true);
    assert.equal(shouldAutoRefresh(false, true), false);
    assert.equal(shouldAutoRefresh(true, false), false);
    assert.equal(shouldAutoRefresh(false, false), false);
});

test('Chart helpers map daily activity and token series', () => {
    const activity = [
        day('2026-12-20', {
            studies: 1, recordBytes: 2048, files: 2, fileBytes: 300, runsSucceeded: 3,
            runsFailed: 1, reports: 1, llmRequests: 4, inputTokens: 100, outputTokens: 50,
        }),
        day('2026-12-21', { llmRequests: 1, inputTokens: 20, outputTokens: 10 }),
    ];
    const active = activityChartData(activity);
    assert.deepEqual(active.categories, ['20.12', '21.12']);
    assert.deepEqual(active.series.map(series => series.name),
        ['Исследования', 'Файлы', 'Результаты', 'Успешные запуски', 'Неуспешные запуски']);
    assert.deepEqual(active.series[0].data, [1, 0]);
    assert.equal(active.series[3].type, 'line');
    assert.deepEqual(active.series[4].data, [1, 0]);

    const tokens = tokenChartData(activity);
    assert.deepEqual(tokens.series.map(series => series.name),
        ['Входные токены', 'Выходные токены', 'Запросы к LLM']);
    assert.deepEqual(tokens.series[0].data, [100, 20]);
    assert.deepEqual(tokens.series[1].data, [50, 10]);
    assert.deepEqual(tokens.series[2].data, [4, 1]);
});
