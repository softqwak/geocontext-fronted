import { ApiError } from '../api.ts';
import { parseGeo } from '../../features/map/geo.ts';
import { same, finished, isRagUpdate, ragFields, type ReportDefinition, type Run, content } from '../contract.ts';
import type {
    Content, FormDefinition, LlmKeyInput, LlmKeyStatus, Material, NodeStatus, Operation, OperationDefinition,
    PersonalStats, RagConfig, RagUpdate, RagUpdateResult, Research, RunSummary, StatsPeriodKind, VersionRef,
} from '../contract.ts';

type Entry = { material: Material; text: string };
type Job = { run: Run; key: string; fail: boolean; report?: ReportDefinition };
type KeyReceipt = { key: string; body: string; result: LlmKeyStatus };
type OperationReceipt = { key: string; operationId: string; resultId: string };
type Database = {
    jobs: Job[];
    studies: Research[];
    deleted: string[];
    entries: Entry[];
    forms: FormDefinition[];
    receipts: { operation: string; key: string; body: string; result: Research | Material }[];
    rag: RagConfig;
    llmKey: LlmKeyStatus;
    operations: Operation[];
    keyReceipts: KeyReceipt[];
    operationReceipts: OperationReceipt[];
};
const shared = { id: 'demo-material', version: 1 };
const reportSource = { ...shared, version: 2 };
const day = (n: number) => new Date(Date.UTC(2026, 11, n, 9)).toISOString();
const dayMs = 24 * 60 * 60 * 1000;

function defaultRag(): RagConfig {
    return {
        version: 3, enabled: true, searchMode: 'semantic', topK: 5, threshold: 0.35,
        chunkSize: 800, chunkOverlap: 120, embeddingModel: 'demo-embed', generationModel: 'demo-local',
        provider: 'local', monthlyLimit: { amount: 10, currency: 'USD' }, onLimit: 'block',
        updatedAt: day(8), demo: true,
    };
}

function defaultKey(): LlmKeyStatus {
    return { configured: true, provider: 'local', model: 'demo-local', updatedAt: day(8), demo: true };
}

function seedOperations(): Operation[] {
    return [
        {
            demo: true, id: 'demo-op-failed', operationId: 'reindex-library', title: 'Переиндексация библиотеки',
            state: 'failed', createdAt: day(11), updatedAt: day(11),
            initiator: { id: 'demo-agent', name: 'Учебный агент' },
            progress: { step: 'Ошибка', completed: 1, total: 2 }, result: null,
            failure: { status: 503, title: 'Учебный сбой', code: 'unavailable' },
        },
        {
            demo: true, id: 'demo-op-reindex', operationId: 'reindex-library', title: 'Переиндексация библиотеки',
            state: 'succeeded', createdAt: day(9), updatedAt: day(9),
            initiator: { id: 'demo-agent', name: 'Учебный агент' },
            progress: { step: 'Готово', completed: 2, total: 2 },
            result: { summary: 'Учебный индекс пересобран', at: day(9) }, failure: null,
        },
    ];
}

export function demoOperationDefinitions(): OperationDefinition[] {
    return [
        {
            demo: true, id: 'reindex-library', title: 'Переиндексация библиотеки',
            description: 'Пересобрать поисковый индекс по материалам узла.',
            available: true, blockedReason: null, confirmationRequired: true, destructive: false,
        },
        {
            demo: true, id: 'create-backup', title: 'Создать копию',
            description: 'Резервная копия узла появится после подключения хранилища копий.',
            available: false, blockedReason: 'not_connected', confirmationRequired: true, destructive: false,
        },
        {
            demo: true, id: 'vacuum-storage', title: 'Очистить хранилище',
            description: 'Операция обслуживания хранилища ещё не подключена.',
            available: false, blockedReason: 'not_connected', confirmationRequired: true, destructive: true,
        },
    ];
}

function examples(): Database {
    function study(id: string, title: string, date: number, ref = shared): Research {
        return {
            key: { id, version: 1 }, title, values: { name: title, topic: 'territory' },
            materials: [ref], form: { id: 'research', version: 2 }, favorite: id === 'park',
            archived: id === 'archive', updatedAt: day(date), latestSuccessfulRunId: id === 'boundary' ? 'demo-run' : null,
        };
    }
    function entry(key: VersionRef, name: string, text: string, indexStatus: Material['indexStatus'] = 'indexed'): Entry {
        const geo = name.endsWith('.geojson');
        return { material: { key, name, createdAt: day(key.version), kind: geo ? 'geojson' : 'document',
            mediaType: geo ? 'application/geo+json' : 'text/plain', indexStatus }, text };
    }
    return {
        jobs: [], receipts: [], forms: [], deleted: [],
        rag: defaultRag(), llmKey: defaultKey(), operations: seedOperations(),
        keyReceipts: [], operationReceipts: [],
        studies: [
            study('park', 'Участок у городского парка', 18),
            study('trail', 'Пешеходный маршрут вдоль реки', 15),
            study('boundary', 'Границы зелёной зоны', 12, reportSource),
            study('archive', 'План озеленения квартала', 4),
        ],
        entries: [
            entry(reportSource, 'Учебная справка.txt', 'Границы парка проходят вдоль реки. Требуется уточнение кадастрового плана.'),
            entry(shared, 'Учебная справка.txt', 'Парк расположен у реки.'),
            entry({ id: 'river', version: 1 }, 'Водоохранная зона.txt', 'Береговая полоса реки предназначена для общего пользования.'),
            entry({ id: 'point', version: 1 }, 'Участок.geojson', '{"type":"Point","coordinates":[37.6,55.7]}', 'excluded'),
            entry({ id: 'plan', version: 1 }, 'Проект.txt', 'Схема размещения остановок.', 'pending'),
        ],
    };
}

export function demoHistory(id: string): RunSummary[] {
    return id === 'boundary' ? [
        { id: 'demo-failure', state: 'failed', createdAt: day(12) },
        { id: 'demo-run', state: 'succeeded', createdAt: day(10) },
    ] : [];
}

function fingerprint(text: string) {
    let hash = 2166136261;
    for (let index = 0; index < text.length; index++) {
        hash ^= text.charCodeAt(index);
        hash = Math.imul(hash, 16777619);
    }
    return (hash >>> 0).toString(16).padStart(8, '0');
}

function dateInZone(timeZone: string, date: Date) {
    const parts = new Intl.DateTimeFormat('en-US', {
        timeZone, year: 'numeric', month: '2-digit', day: '2-digit',
    }).formatToParts(date);
    const value = (type: string) => parts.find(part => part.type === type)?.value ?? '';
    return value('year') + '-' + value('month') + '-' + value('day');
}

export function demoStore(
    storage: Storage,
    requireSession: () => Promise<void>,
    now: () => number,
    requireOwner: () => Promise<void> = async () => {},
) {
    const name = 'geocontext.demo.workspace.v2';
    async function transaction<T>(change: (db: Database) => T, write = false, owner = false) {
        async function execute() {
            await requireSession();
            if (owner) await requireOwner();
            const raw = storage.getItem(name);
            const db: Database = raw ? JSON.parse(raw) : examples();
            db.jobs ??= [];
            db.rag ??= defaultRag();
            db.llmKey ??= defaultKey();
            db.operations ??= seedOperations();
            db.keyReceipts ??= [];
            db.operationReceipts ??= [];
            const result = change(db);
            if (write) storage.setItem(name, JSON.stringify(db));
            return result;
        }
        return globalThis.navigator?.locks ? navigator.locks.request(name, execute) : execute();
    }

    function once<T extends Material | Research>(db: Database, operation: string, key: string, input: unknown, run: () => T): T {
        const body = JSON.stringify(input);
        const old = db.receipts.find(r => r.operation === operation && r.key === key);
        if (old) {
            if (old.body !== body) throw new ApiError(409, 'conflict');
            return old.result as T;
        }
        const result = run();
        db.receipts.push({ operation, key, body, result });
        return result;
    }

    function find(db: Database, id: string, version?: number) {
        const data = db.studies.find(s => s.key.id === id && (!version || s.key.version === version));
        if (!data || db.deleted.includes(id)) throw new ApiError(404, 'not_found');
        return data;
    }
    const snapshot = (data: Research) => ({ data, etag: '"' + data.key.version + '"' });
    function check(db: Database, id: string, etag: string) {
        const data = find(db, id);
        if (snapshot(data).etag !== etag) throw new ApiError(412, 'version_conflict');
        return data;
    }
    function save(db: Database, body: Content, old?: Research) {
        const key = old ? { id: old.key.id, version: old.key.version + 1 } : { id: crypto.randomUUID(), version: 1 };
        const data = { ...content(body), key, updatedAt: new Date(now()).toISOString(),
            latestSuccessfulRunId: old?.latestSuccessfulRunId ?? null };
        db.studies.unshift(data);
        return data;
    }
    function latest(db: Database) {
        return db.entries.filter((e,i) => db.entries.findIndex(m => m.material.key.id === e.material.key.id) === i);
    }
    function entry(db: Database, ref: VersionRef) {
        const item = db.entries.find(e => same(e.material.key, ref));
        if (!item) throw new ApiError(404, 'not_found');
        return item;
    }

    function suggestions(db: Database, run: Run) {
        const study = find(db, run.research.id, run.research.version);
        const terms = new Set((study.title + ' ' + (study.values.question ?? ''))
            .toLowerCase().match(/[а-яёa-z0-9]{3,}/g));
        return latest(db).filter(({ material: m }) => m.indexStatus === 'indexed'
            && !run.selectedSources.some(s => s.id === m.key.id))
            .map(({ material, text }) => {
                const document = (material.name + ' ' + text).toLowerCase();
                return { ref: material.key, score: [...terms].filter(word => document.includes(word)).length };
            })
            .sort((a, b) => b.score - a.score).map(item => item.ref);
    }

    function job(db: Database, id: string) {
        const item = db.jobs.find(j => j.run.id === id);
        if (!item) throw new ApiError(404, 'not_found');
        return item;
    }

    function complete(db: Database, item: Job) {
        const { run } = item;
        if (item.fail) {
            run.state = 'failed';
            run.failure = { status: 503, title: 'Учебный сбой', code: 'unavailable' };
            return;
        }
        const study = find(db, run.research.id, run.research.version);
        const sources = [...run.selectedSources, ...run.confirmedSources];
        const inputs = sources.map(ref => entry(db, ref));
        const layers = inputs.filter(e => e.material.kind === 'geojson')
            .map(({ material }) => ({ title: material.name, material: material.key }));
        item.report = {
            formatVersion: 1, schemaId: 'demo-result', schemaVersion: 1, runId: run.id,
            title: study.title, sources,
            blocks: [
                { kind: 'text', id: 'input', title: 'Интерпретация задачи',
                    text: String(study.values.question || study.title) },
                { kind: 'text', id: 'result', title: 'Учебный вывод',
                    text: sources.length ? 'Материалы собраны для проверки. Геометрический анализ не выполнялся.'
                        : 'Без источников недостаточно данных для вывода.' },
                { kind: 'table', id: 'inputs', title: 'Использованные версии', columns: ['Материал', 'Ред.', 'Выбор'],
                    rows: inputs.map(({ material: m }, i) => [m.name, String(m.key.version),
                        i < run.selectedSources.length ? 'Вручную' : 'Подтверждён']) },
                ...inputs.map(({ material, text }, i) => ({
                    kind: 'evidence', id: 'proof-' + i, title: material.name, sources: [material.key],
                    text: material.kind === 'geojson' ? 'Объекты исходного слоя показаны без изменений.' : text.slice(0, 320),
                })),
                { kind: 'map', id: 'map', title: 'Пространственные данные', layers },
            ],
        };
        run.state = 'succeeded';
        find(db, study.key.id).latestSuccessfulRunId = run.id;
    }

    function buildStats(period: StatsPeriodKind, timezone: string): PersonalStats {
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

    function buildNode(db: Database): NodeStatus {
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

    function advanceOperation(item: Operation) {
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

    function operation(db: Database, id: string) {
        const item = db.operations.find(entry => entry.id === id);
        if (!item) throw new ApiError(404, 'not_found');
        advanceOperation(item);
        return item;
    }

    return {
        material: (ref: VersionRef) => transaction(db => entry(db, ref).material),
        original: (ref: VersionRef) => transaction(db => entry(db, ref).text),
        start: (ref: VersionRef, key: string, fail = false) => transaction(db => {
            const previous = db.jobs.find(j => j.key === key);
            if (previous) {
                if (!same(previous.run.research, ref) || previous.fail !== fail) throw new ApiError(409, 'conflict');
                return previous.run;
            }
            const study = find(db, ref.id);
            if (!same(study.key, ref) || db.jobs.some(j => j.run.research.id === ref.id && !finished(j.run.state)))
                throw new ApiError(409, 'conflict');
            study.materials.forEach(m => entry(db, m));
            const time = new Date(now()).toISOString();
            const run: Run = {
                id: crypto.randomUUID(), research: ref, state: 'queued', createdAt: time, updatedAt: time,
                selectedSources: study.materials, suggestedSources: [], confirmedSources: [],
            };
            db.jobs.unshift({ run, key, fail });
            return run;
        }, true),
        status: (id: string) => transaction<Run>(db => {
            const example = demoHistory('boundary').find(r => r.id === id);
            if (example) {
                find(db, 'boundary');
                return {
                    ...example, updatedAt: example.createdAt, research: { id: 'boundary', version: 1 },
                    selectedSources: [reportSource], suggestedSources: [], confirmedSources: [],
                    failure: example.state === 'failed' ? { code: 'unavailable', status: 503, title: 'Учебный сбой' } : undefined,
                };
            }
            const item = job(db, id);
            const { run } = item;
            if (finished(run.state)) return run;
            if (run.state === 'queued') run.state = 'searching';
            else if (run.state === 'searching') {
                run.suggestedSources = suggestions(db, run);
                run.state = run.suggestedSources.length ? 'awaiting_confirmation' : 'running';
            } else if (run.state === 'running') complete(db, item);
            if (run.state === 'awaiting_confirmation' && !same(find(db, run.research.id).key, run.research)) {
                run.state = 'failed';
                run.failure = { status: 409, title: 'Версия изменилась', code: 'conflict' };
            }
            run.updatedAt = new Date(now()).toISOString();
            return run;
        }, true),
        decide: (id: string, accepted: VersionRef[]) => transaction(db => {
            const { run } = job(db, id);
            if (new Set(accepted.map(a => a.id)).size !== accepted.length ||
                accepted.some(a => !run.suggestedSources.some(s => same(a, s)))) throw new ApiError(422, 'validation_failed');
            if (run.state !== 'awaiting_confirmation') {
                if ((run.state === 'running' || finished(run.state)) && run.failure?.code !== 'conflict'
                    && accepted.length === run.confirmedSources.length
                    && accepted.every(a => run.confirmedSources.some(s => same(a, s)))) return run;
                throw new ApiError(409, 'conflict');
            }
            const study = find(db, run.research.id);
            if (!same(run.research, study.key)) throw new ApiError(409, 'conflict');
            if (accepted.length) save(db, { ...study, materials: [...study.materials, ...accepted] }, study);
            run.confirmedSources = accepted;
            run.state = 'running';
            run.updatedAt = new Date(now()).toISOString();
            return run;
        }, true),
        report: (id: string) => transaction(db => {
            if (id === 'demo-failure') {
                find(db, 'boundary');
                throw new ApiError(409, 'conflict');
            }
            const report = job(db, id).report;
            if (!report) throw new ApiError(409, 'conflict');
            return report;
        }),
        remember: (form: FormDefinition) => transaction(db => {
            if (!db.forms.some(f => f.schemaId === form.schemaId && f.schemaVersion === form.schemaVersion)) db.forms.push(form);
            return form;
        }, true),
        schema: (key: VersionRef) => transaction(db => db.forms.find(f => f.schemaId === key.id && f.schemaVersion === key.version)),
        researches: (archived: boolean) => transaction(db => db.studies.filter((s,i) =>
            !db.deleted.includes(s.key.id) && s.archived === archived && db.studies.findIndex(x => x.key.id === s.key.id) === i)),
        get: (id: string) => transaction(db => snapshot(find(db, id))),
        create: (body: Content, key: string) => transaction(db =>
            snapshot(once(db, 'create', key, body, () => save(db, body))), true),
        update: (id: string, body: Content, etag: string) => transaction(db => snapshot(save(db, body, check(db, id, etag))), true),
        duplicate: (source: VersionRef, key: string) => transaction(db => snapshot(once(db, 'duplicate', key, source, () => {
            const original = find(db, source.id, source.version);
            const title = original.title + ' (копия)';
            return save(db, { ...original, title, values: { ...original.values, name: title }, favorite: false, archived: false });
        })), true),
        remove: (id: string, etag: string) => transaction(db => {
            check(db, id, etag);
            db.deleted.push(id);
            db.jobs = db.jobs.filter(j => j.run.research.id !== id);
            db.studies = db.studies.filter(s => s.key.id !== id);
            db.receipts = db.receipts.filter(r => r.result.key.id !== id);
        }, true),
        history: (id: string) => transaction(db => [
            ...db.jobs.filter(j => j.run.research.id === id).map(({ run: { id, state, createdAt } }) => ({ id, state, createdAt })),
            ...demoHistory(find(db, id).key.id),
        ]),
        materials: () => transaction(db => latest(db).map(e => e.material)),
        versions: (id: string) => transaction(db => db.entries.map(e => e.material).filter(m => m.key.id === id)),
        search: (query: string, mode: string) => transaction(db => {
            const terms = [query.toLowerCase()];
            if (mode === 'semantic') {
                for (const group of [['зел', 'парк', 'сквер', 'лес'], ['вод', 'берег', 'рек', 'набереж'], ['земл', 'участ', 'кадастр']]) {
                    if (group.some(t => terms[0].includes(t))) terms.push(...group);
                }
            }
            return latest(db).flatMap(({ material, text }) => {
                if (mode === 'semantic' && material.indexStatus !== 'indexed') return [];
                const line = material.name + ' ' + text;
                const pos = terms.map(term => line.toLowerCase().indexOf(term)).find(i => i >= 0);
                return pos === undefined ? [] : [{ material, excerpt: line.slice(Math.max(0, pos - 40), pos + 120) }];
            });
        }),
        async upload(file: File, key: string, previous?: VersionRef) {
            if (file.size > 200000) throw new ApiError(413, 'too_large');
            const text = await file.text();
            const geo = /\.geojson$/i.test(file.name);
            if (geo) {
                try { parseGeo(text); } catch { throw new ApiError(422, 'validation_failed'); }
            } else if (!/\.(txt|md)$/i.test(file.name)) throw new ApiError(422, 'validation_failed');
            return transaction(db => once(db, 'upload', key, [file.name, file.type, text, previous], () => {
                const last = db.entries.find(e => e.material.key.id === previous?.id)?.material;
                const kind = geo ? 'geojson' : 'document';
                if (previous && (last?.key.version !== previous.version || last.kind !== kind)) throw new ApiError(409, 'conflict');
                const material: Material = {
                    key: { id: previous?.id ?? crypto.randomUUID(), version: (previous?.version ?? 0) + 1 },
                    name: file.name, kind, createdAt: new Date(now()).toISOString(),
                    indexStatus: geo ? 'excluded' : 'indexed', mediaType: geo ? 'application/geo+json' : file.type || 'text/plain',
                };
                db.entries.unshift({ material, text });
                return material;
            }), true);
        },
        stats: (period: StatsPeriodKind, timezone: string) => transaction(() => buildStats(period, timezone)),
        node: () => transaction(db => buildNode(db)),
        rag: () => transaction(db => db.rag),
        updateRag: (body: RagUpdate) => transaction(db => {
            if (!isRagUpdate(body)) throw new ApiError(422, 'validation_failed');
            if (body.version !== db.rag.version) throw new ApiError(409, 'version_conflict');
            const changed = ragFields.filter(field => JSON.stringify(db.rag[field]) !== JSON.stringify(body[field]));
            const indexFields = new Set(['chunkSize', 'chunkOverlap', 'embeddingModel', 'provider']);
            const reindexRequired = changed.some(field => indexFields.has(field));
            const config: RagConfig = {
                version: db.rag.version + 1,
                enabled: body.enabled,
                searchMode: body.searchMode,
                topK: body.topK,
                threshold: body.threshold,
                chunkSize: body.chunkSize,
                chunkOverlap: body.chunkOverlap,
                embeddingModel: body.embeddingModel,
                generationModel: body.generationModel,
                provider: body.provider,
                monthlyLimit: body.monthlyLimit === null ? null : { ...body.monthlyLimit },
                onLimit: body.onLimit,
                updatedAt: new Date(now()).toISOString(),
                demo: true,
            };
            db.rag = config;
            const result: RagUpdateResult = {
                demo: true, config,
                effectiveForNewRuns: changed,
                reindexRequired,
                reindexReason: reindexRequired ? 'Изменились параметры индексации' : null,
            };
            return result;
        }, true, true),
        setLlmKey: (body: LlmKeyInput, key: string) => transaction(db => {
            if (!body || typeof body.provider !== 'string' || body.provider.length === 0
                || typeof body.apiKey !== 'string' || body.apiKey.length === 0 || body.apiKey.length > 4096
                || (body.model !== undefined && body.model !== null && typeof body.model !== 'string')
                || !/^[A-Za-z0-9][A-Za-z0-9._~-]{0,127}$/.test(key)) {
                throw new ApiError(422, 'validation_failed');
            }
            const signature = JSON.stringify({
                provider: body.provider, model: body.model ?? null, key: fingerprint(body.apiKey),
            });
            const old = db.keyReceipts.find(receipt => receipt.key === key);
            if (old) {
                if (old.body !== signature) throw new ApiError(409, 'conflict');
                return old.result;
            }
            const status: LlmKeyStatus = {
                demo: true, configured: true, provider: body.provider,
                model: body.model ?? db.llmKey.model ?? 'demo-local',
                updatedAt: new Date(now()).toISOString(),
            };
            db.llmKey = status;
            db.keyReceipts.push({ key, body: signature, result: status });
            return status;
        }, true, true),
        removeLlmKey: () => transaction(db => {
            db.llmKey = { demo: true, configured: false, provider: null, model: null, updatedAt: null };
        }, true, true),
        operations: () => transaction(() => demoOperationDefinitions()),
        startOperation: (operationId: string, key: string) => transaction(db => {
            if (!/^[A-Za-z0-9][A-Za-z0-9._~-]{0,127}$/.test(key)) throw new ApiError(422, 'validation_failed');
            const old = db.operationReceipts.find(receipt => receipt.key === key);
            if (old) {
                if (old.operationId !== operationId) throw new ApiError(409, 'conflict');
                const previous = db.operations.find(item => item.id === old.resultId);
                if (!previous) throw new ApiError(404, 'not_found');
                return previous;
            }
            const definition = demoOperationDefinitions().find(item => item.id === operationId);
            if (!definition) throw new ApiError(404, 'not_found');
            if (!definition.available) throw new ApiError(409, 'conflict');
            if (db.operations.some(item => item.operationId === operationId
                && (item.state === 'queued' || item.state === 'running'))) throw new ApiError(409, 'conflict');
            const time = new Date(now()).toISOString();
            const created: Operation = {
                demo: true,
                id: 'demo-op-' + (db.operations.length + 1),
                operationId,
                title: definition.title,
                state: 'queued',
                createdAt: time,
                updatedAt: time,
                initiator: { id: 'demo-agent', name: 'Учебный агент' },
                progress: null,
                result: null,
                failure: null,
            };
            db.operations.unshift(created);
            db.operationReceipts.push({ key, operationId, resultId: created.id });
            return created;
        }, true, true),
        operation: (id: string) => transaction(db => operation(db, id), true),
        operationLog: () => transaction(db => [...db.operations]),
    };
}
