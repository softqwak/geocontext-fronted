// ????????? ?????? ? ???????? ????????? ????-????????? ??????? ???????.

import type {
    FormDefinition, LlmKeyStatus, Material, Operation, OperationDefinition, RagConfig, ReportDefinition, Run, RunSummary, Research, VersionRef,
} from '../contract.ts';

export type Entry = { material: Material; text: string };
export type Job = { run: Run; key: string; fail: boolean; report?: ReportDefinition };
export type KeyReceipt = { key: string; body: string; result: LlmKeyStatus };
export type OperationReceipt = { key: string; operationId: string; resultId: string };
export type Database = {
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
export const reportSource = { ...shared, version: 2 };
export const day = (n: number) => new Date(Date.UTC(2026, 11, n, 9)).toISOString();
export const dayMs = 24 * 60 * 60 * 1000;

export function defaultRag(): RagConfig {
    return {
        version: 3, enabled: true, searchMode: 'semantic', topK: 5, threshold: 0.35,
        chunkSize: 800, chunkOverlap: 120, embeddingModel: 'demo-embed', generationModel: 'demo-local',
        provider: 'local', monthlyLimit: { amount: 10, currency: 'USD' }, onLimit: 'block',
        updatedAt: day(8), demo: true,
    };
}

export function defaultKey(): LlmKeyStatus {
    return { configured: true, provider: 'local', model: 'demo-local', updatedAt: day(8), demo: true };
}

export function seedOperations(): Operation[] {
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

export function examples(): Database {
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

export function fingerprint(text: string) {
    let hash = 2166136261;
    for (let index = 0; index < text.length; index++) {
        hash ^= text.charCodeAt(index);
        hash = Math.imul(hash, 16777619);
    }
    return (hash >>> 0).toString(16).padStart(8, '0');
}

export function dateInZone(timeZone: string, date: Date) {
    const parts = new Intl.DateTimeFormat('en-US', {
        timeZone, year: 'numeric', month: '2-digit', day: '2-digit',
    }).formatToParts(date);
    const value = (type: string) => parts.find(part => part.type === type)?.value ?? '';
    return value('year') + '-' + value('month') + '-' + value('day');
}
