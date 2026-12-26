// ????-?????? ??????? ????????: ?????????? ? ????????? ????.

import { ApiError } from '../api.ts';
import type { NodeStatus, Operation, PersonalStats, StatsPeriodKind } from '../contract.ts';
import { dayMs, dateInZone, type Database } from './demo-store-seed.ts';

export function buildStats(period: StatsPeriodKind, timezone: string, now: () => number): PersonalStats {
        if (period !== '7d' && period !== '30d' && period !== 'all') throw new ApiError(422, 'validation_failed');
        try {
            new Intl.DateTimeFormat('en-US', { timeZone: timezone }).format(new Date(now()));
        } catch {
            throw new ApiError(422, 'validation_failed');
        }
        const end = now();
        const days = period === '7d' ? 7 : period === '30d' ? 30 : 90;
        const activity: PersonalStats['activity'][number][] = [];
        for (let offset = days - 1; offset >= 0; offset--) {
            const date = new Date(end - offset * dayMs);
            const index = offset + 1;
            const studies = offset % 5 === 0 ? 1 : 0;
            const files = offset % 3 === 0 ? 1 : 0;
            const runsSucceeded = offset % 4 === 0 ? 1 : 0;
            const runsFailed = offset % 11 === 0 ? 1 : 0;
            const reports = offset % 6 === 0 ? 1 : 0;
            const llmRequests = runsSucceeded * 3 + (offset % 4);
            activity.push({
                date: dateInZone(timezone, date),
                studies,
                recordBytes: studies * (2048 * (index % 7 + 1)),
                files,
                fileBytes: files * (1536 * (index % 5 + 1)),
                runsSucceeded,
                runsFailed,
                reports,
                llmRequests,
                inputTokens: llmRequests * 120,
                outputTokens: llmRequests * 45,
            });
        }
        const sum = (pick: (day: (typeof activity)[number]) => number) => activity.reduce((total, item) => total + pick(item), 0);
        const studies = sum(item => item.studies);
        const files = sum(item => item.files);
        const succeeded = sum(item => item.runsSucceeded);
        const failed = sum(item => item.runsFailed);
        const llmRequests = sum(item => item.llmRequests);
        const inputTokens = sum(item => item.inputTokens);
        const outputTokens = sum(item => item.outputTokens);
        const amount = Math.round((inputTokens * 0.0000015 + outputTokens * 0.000004) * 1000) / 1000;
        return {
            demo: true,
            period: {
                kind: period,
                from: period === 'all' ? null : new Date(end - days * dayMs).toISOString(),
                to: new Date(end).toISOString(),
                timezone,
            },
            generatedAt: new Date(end).toISOString(),
            studies: { created: studies, recordBytes: sum(item => item.recordBytes) },
            files: { uploaded: files, bytes: sum(item => item.fileBytes) },
            runs: { total: succeeded + failed, succeeded, failed },
            reports: { completed: sum(item => item.reports) },
            llm: {
                requests: llmRequests, inputTokens, outputTokens,
                estimatedCost: { amount, currency: 'USD', tariffPeriod: 'month', estimated: true },
            },
            activity,
            errors: [
                {
                    id: 'demo-error-run', kind: 'run', title: 'Учебный сбой запуска', code: 'unavailable',
                    occurredAt: new Date(end - 2 * dayMs).toISOString(), researchId: 'boundary', runId: 'demo-failure',
                    material: null,
                },
                {
                    id: 'demo-error-index', kind: 'indexing', title: 'Учебный материал с ошибкой индексации',
                    code: 'indexing_failed', occurredAt: new Date(end - 4 * dayMs).toISOString(),
                    researchId: null, runId: null, material: { id: 'demo-broken', version: 1 },
                },
            ],
        };
    }

    export function buildNode(db: Database, now: () => number): NodeStatus {
        const time = new Date(now()).toISOString();
        const keyStatus = { ...db.llmKey };
        return {
            demo: true,
            checkedAt: time,
            staleAfterSeconds: 60,
            status: 'ok',
            node: { id: 'demo-node', name: 'Учебный узел' },
            services: [
                { id: 'gateway', role: 'gateway', name: 'Шлюз', version: '0.3.0', status: 'ok', available: true, latencyMs: 12, queue: 0 },
                { id: 'database', role: 'database', name: 'База данных', version: '0.2', status: 'ok', available: true, latencyMs: 4 },
                { id: 'indexer', role: 'indexer', name: 'Индексатор', version: '0.2', status: 'ok', available: true, queue: 1 },
                { id: 'llm', role: 'llm', name: 'Языковая модель', version: null, status: 'ok', available: true, latencyMs: null },
            ],
            dependencies: [
                { from: 'gateway', to: 'database', kind: 'sql' },
                { from: 'gateway', to: 'indexer', kind: 'http' },
                { from: 'indexer', to: 'llm', kind: 'http' },
            ],
            storage: {
                databaseBytes: 7340032, libraryBytes: 12582912, indexBytes: 4194304, measuredAt: time,
            },
            llm: {
                provider: keyStatus.configured ? keyStatus.provider : null,
                model: keyStatus.configured ? keyStatus.model : null,
                keyStatus,
                providers: [
                    { id: 'local', name: 'Локальная модель', kind: 'local', models: ['demo-local', 'demo-local-small'] },
                    { id: 'demo-cloud', name: 'Учебный провайдер', kind: 'external', models: ['demo-cloud-model'] },
                ],
                usage: {
                    requests: 42, inputTokens: 5040, outputTokens: 1890,
                    estimatedCost: { amount: 0.015, currency: 'USD', tariffPeriod: 'month', estimated: true },
                },
            },
            models: {
                checkedAt: time,
                status: 'ok',
                mode: 'full',
                embedding: {
                    role: 'embedding', model: 'bge-m3', ready: true, active: true, dimensions: 1024, source: 'bundled',
                },
                reranker: {
                    role: 'reranker', model: 'bge-reranker-v2-m3', ready: true, active: true, source: 'bundled',
                },
                generation: {
                    provider: keyStatus.configured ? keyStatus.provider : 'demo-cloud',
                    model: keyStatus.configured ? keyStatus.model : 'demo-cloud-model',
                    external: true,
                    keyConfigured: keyStatus.configured,
                    ready: null,
                },
            },
            sections: {
                monitoring: { available: true, reason: null, writable: true },
                rag: { available: true, reason: null, writable: true },
                keys: { available: true, reason: null, writable: true },
                operations: { available: true, reason: null, writable: true },
                links: { available: false, reason: 'not_connected', writable: false },
                copies: { available: false, reason: 'not_connected', writable: false },
            },
        };
    }

    export function advanceOperation(item: Operation, now: () => number) {
        if (item.state === 'queued') {
            item.state = 'running';
            item.progress = { step: 'Индексация', completed: 1, total: 2 };
            item.updatedAt = new Date(now()).toISOString();
        } else if (item.state === 'running') {
            const time = new Date(now()).toISOString();
            item.state = 'succeeded';
            item.progress = { step: 'Готово', completed: 2, total: 2 };
            item.result = { summary: 'Учебная операция завершена', at: time };
            item.updatedAt = time;
        }
    }

    export function operation(db: Database, id: string, now: () => number) {
        const item = db.operations.find(entry => entry.id === id);
        if (!item) throw new ApiError(404, 'not_found');
        advanceOperation(item, now);
        return item;
    }
