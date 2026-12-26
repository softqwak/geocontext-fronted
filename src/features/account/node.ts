import type { Edge, Node } from '@xyflow/vue';
import type {
    CostEstimate, LlmKeyStatus, LlmUsage, NodeDependency, NodeModelStatus, NodeModels, NodeService, NodeStatus,
    NodeStorage, Operation, OperationState,
} from '../../api/contract.ts';

export const nodeStateLabels: Record<NodeStatus['status'], string> = {
    ok: 'В норме',
    degraded: 'Ограниченная работа',
    down: 'Недоступен',
};

export const serviceStateLabels: Record<NodeService['status'], string> = {
    ok: 'В норме',
    degraded: 'Ограниченная работа',
    down: 'Недоступен',
};

export const operationStateLabels: Record<OperationState, string> = {
    queued: 'В очереди',
    running: 'Выполняется',
    succeeded: 'Завершена',
    failed: 'Ошибка',
};

const forbiddenReasons: Record<string, string> = {
    not_connected: 'Сервер сообщает, что возможность ещё не подключена.',
    forbidden: 'Недостаточно прав для этого раздела.',
    unavailable: 'Раздел временно недоступен.',
};

export function nodeStatusLabel(status: NodeStatus['status']): string {
    return nodeStateLabels[status];
}

export function serviceStatusLabel(status: NodeService['status']): string {
    return serviceStateLabels[status];
}

export function operationStateLabel(state: OperationState): string {
    return operationStateLabels[state];
}

export function availabilityLabel(available: boolean): string {
    return available ? 'Доступен' : 'Недоступен';
}

export function sectionReasonLabel(reason: string | null): string {
    if (!reason) return 'Возможность ещё не подключена.';
    return forbiddenReasons[reason] ?? 'Причина: ' + reason;
}

export function keyStatusLabel(keyStatus: Pick<LlmKeyStatus, 'configured'>): string {
    return keyStatus.configured ? 'Ключ задан' : 'Ключ не задан';
}

export const modelStatusLabels: Record<NodeModels['status'], string> = {
    ok: 'Готовы',
    degraded: 'Частично готовы',
    down: 'Недоступны',
    disabled: 'RAG выключен',
};

export function nodeModelsStatusLabel(status: NodeModels['status']): string {
    return modelStatusLabels[status];
}

export function modelReadyLabel(ready: boolean): string {
    return ready ? 'Готова' : 'Недоступна';
}

export function nodeModelBadgeLabel(model: Pick<NodeModelStatus, 'ready' | 'active'>): string {
    return model.active ? modelReadyLabel(model.ready) : 'Отключена';
}

export function nodeModelsModeLabel(mode: NodeModels['mode']): string {
    if (mode === 'minimal') return 'Минимальный RAG: только генерация по явным источникам';
    if (mode === 'full') return 'Полный RAG: индексация, поиск и генерация';
    return 'Режим RAG не указан';
}

export function modelSourceLabel(source: string): string {
    if (source === 'bundled') return 'Входит в поставку';
    if (source === 'local') return 'Локальный хост';
    return 'Источник: ' + source;
}

export function nodeModelsBadgeState(status: NodeModels['status']): 'ok' | 'degraded' | 'down' {
    return status === 'ok' ? 'ok' : status === 'degraded' ? 'degraded' : 'down';
}

function decimalText(value: number, digits: number): string {
    const factor = 10 ** digits;
    const rounded = Math.round(value * factor) / factor;
    return String(rounded).replace('.', ',');
}

export function formatNumber(value: number): string {
    if (!Number.isFinite(value)) return 'Нет данных';
    const rounded = Math.round(value);
    return String(rounded).replace(/\B(?=(\d{3})+(?!\d))/g, ' ');
}

export function formatBytes(bytes: number | null): string {
    if (bytes === null || !Number.isFinite(bytes) || bytes < 0) return 'Нет данных';
    const units = ['Б', 'КБ', 'МБ', 'ГБ', 'ТБ'];
    let amount = bytes;
    let unit = 0;
    while (amount >= 1024 && unit < units.length - 1) {
        amount /= 1024;
        unit++;
    }
    const text = unit === 0 ? String(Math.round(amount)) : decimalText(amount, 1);
    return text + ' ' + units[unit];
}

export function formatCost(cost: CostEstimate | null): string | null {
    if (!cost) return null;
    const amount = Number.isInteger(cost.amount) ? String(cost.amount) : decimalText(cost.amount, 6);
    return amount + ' ' + cost.currency + ', тарифный период: ' + cost.tariffPeriod + ', оценка';
}

export function llmCostLabel(usage: Pick<LlmUsage, 'estimatedCost'>): string {
    return formatCost(usage.estimatedCost) ?? 'Оценка стоимости не передана';
}

export function latencyLabel(latencyMs: number | null | undefined): string | null {
    if (typeof latencyMs !== 'number' || !Number.isFinite(latencyMs) || latencyMs < 0) return null;
    return decimalText(latencyMs, 1) + ' мс';
}

export function queueLabel(queue: number | null | undefined): string | null {
    if (typeof queue !== 'number' || !Number.isFinite(queue) || queue < 0) return null;
    return formatNumber(queue);
}

export type ServiceMetric = { id: 'latency' | 'queue'; label: string; value: string };
export type ServiceField = { id: string; label: string; value: string };

export function serviceMetrics(service: Pick<NodeService, 'latencyMs' | 'queue'>): ServiceMetric[] {
    const metrics: ServiceMetric[] = [];
    const latency = latencyLabel(service.latencyMs);
    if (latency !== null) metrics.push({ id: 'latency', label: 'Задержка', value: latency });
    const queue = queueLabel(service.queue);
    if (queue !== null) metrics.push({ id: 'queue', label: 'Очередь', value: queue });
    return metrics;
}

export function serviceFields(service: NodeService): ServiceField[] {
    const fields: ServiceField[] = [
        { id: 'role', label: 'Роль', value: service.role },
        { id: 'version', label: 'Версия', value: service.version ?? 'Не указана' },
        { id: 'state', label: 'Состояние', value: serviceStatusLabel(service.status) },
        { id: 'availability', label: 'Доступность', value: availabilityLabel(service.available) },
        ...serviceMetrics(service).map(metric => ({
            id: metric.id,
            label: metric.label,
            value: metric.value,
        })),
    ];
    return fields;
}

export type StorageRow = {
    id: 'database' | 'library' | 'index';
    label: string;
    bytes: number | null;
    value: string;
};

export function storageRows(storage: Pick<NodeStorage, 'databaseBytes' | 'libraryBytes' | 'indexBytes'>): StorageRow[] {
    return [
        { id: 'database', label: 'База данных', bytes: storage.databaseBytes, value: formatBytes(storage.databaseBytes) },
        { id: 'library', label: 'Оригиналы библиотеки', bytes: storage.libraryBytes, value: formatBytes(storage.libraryBytes) },
        { id: 'index', label: 'Поисковый индекс', bytes: storage.indexBytes, value: formatBytes(storage.indexBytes) },
    ];
}

export function operationDetail(operation: Operation): string {
    if (operation.result) return operation.result.summary;
    if (operation.failure) return 'Ошибка: ' + operation.failure.title;
    if (operation.progress) return 'Шаг: ' + operation.progress.step;
    return operationStateLabel(operation.state);
}

export function ageLabel(seconds: number): string {
    if (!Number.isFinite(seconds)) return 'давно';
    const value = Math.max(0, Math.floor(seconds));
    if (value < 5) return 'только что';
    if (value < 60) return value + ' с назад';
    if (value < 3600) return Math.floor(value / 60) + ' мин назад';
    if (value < 86400) return Math.floor(value / 3600) + ' ч назад';
    return Math.floor(value / 86400) + ' дн назад';
}

export function staleAgeSeconds(status: Pick<NodeStatus, 'checkedAt'>, now = Date.now()): number {
    const checked = Date.parse(status.checkedAt);
    if (!Number.isFinite(checked)) return 0;
    return Math.max(0, Math.floor((now - checked) / 1000));
}

export function isNodeStale(status: Pick<NodeStatus, 'checkedAt' | 'staleAfterSeconds'>, now = Date.now()): boolean {
    const checked = Date.parse(status.checkedAt);
    if (!Number.isFinite(checked)) return true;
    return now - checked >= status.staleAfterSeconds * 1000;
}

export function pollDelayMs(staleAfterSeconds: number): number {
    if (!Number.isFinite(staleAfterSeconds) || staleAfterSeconds <= 0) return 15000;
    return Math.max(1000, Math.min(30000, Math.round(staleAfterSeconds * 500)));
}

export function demoExampleAllowed(demo: boolean, status: Pick<NodeStatus, 'demo'> | null): boolean {
    if (!demo) return false;
    return status?.demo !== false;
}

export type ServiceNodeData = {
    serviceId: string;
    name: string;
    role: string;
    version: string | null;
    status: NodeService['status'];
    statusLabel: string;
    available: boolean;
    availabilityLabel: string;
    metrics: ServiceMetric[];
};

export type ServiceGraphNodeData = ServiceNodeData & Record<string, unknown>;
export type ServiceGraphNode = Node<ServiceGraphNodeData, 'service'>;

export type ServiceGraphEdgeData = {
    from: string;
    to: string;
    kind: string | null;
} & Record<string, unknown>;
export type ServiceGraphEdge = Edge<ServiceGraphEdgeData, 'smoothstep'>;

export type ServiceGraph = {
    nodes: ServiceGraphNode[];
    edges: ServiceGraphEdge[];
};

export const serviceGraphLayout = {
    nodeWidth: 224,
    nodeHeight: 112,
    columnGap: 72,
    rowGap: 28,
};

export function buildServiceGraph(status: Pick<NodeStatus, 'services' | 'dependencies'>): ServiceGraph {
    const services = status.services;
    const known = new Set(services.map(service => service.id));
    const dependencies = status.dependencies.filter(dependency =>
        known.has(dependency.from) && known.has(dependency.to));

    const incoming = new Map<string, string[]>();
    for (const service of services) incoming.set(service.id, []);
    for (const dependency of dependencies) {
        if (dependency.from === dependency.to) continue;
        incoming.get(dependency.to)?.push(dependency.from);
    }

    const layers = new Map<string, number>();
    const visiting = new Set<string>();
    function layerOf(id: string): number {
        const cached = layers.get(id);
        if (cached !== undefined) return cached;
        if (visiting.has(id)) return 0;
        visiting.add(id);
        let layer = 0;
        for (const source of incoming.get(id) ?? []) {
            layer = Math.max(layer, layerOf(source) + 1);
        }
        visiting.delete(id);
        layers.set(id, layer);
        return layer;
    }
    for (const service of services) layerOf(service.id);

    const rows = new Map<number, number>();
    const nodes = services.map(service => {
        const layer = layers.get(service.id) ?? 0;
        const row = rows.get(layer) ?? 0;
        rows.set(layer, row + 1);
        return {
            id: service.id,
            type: 'service' as const,
            focusable: false,
            position: {
                x: layer * (serviceGraphLayout.nodeWidth + serviceGraphLayout.columnGap),
                y: row * (serviceGraphLayout.nodeHeight + serviceGraphLayout.rowGap),
            },
            data: {
                serviceId: service.id,
                name: service.name,
                role: service.role,
                version: service.version,
                status: service.status,
                statusLabel: serviceStatusLabel(service.status),
                available: service.available,
                availabilityLabel: availabilityLabel(service.available),
                metrics: serviceMetrics(service),
            },
        };
    });

    const edges = dependencies.map((dependency, index) => {
        const kind = typeof dependency.kind === 'string' && dependency.kind.length > 0 ? dependency.kind : null;
        return {
            id: `dep-${index}-${dependency.from}-${dependency.to}`,
            source: dependency.from,
            target: dependency.to,
            type: 'smoothstep' as const,
            label: kind ?? undefined,
            data: { from: dependency.from, to: dependency.to, kind },
        };
    });

    return { nodes, edges };
}

export function dependencyKindLabel(dependency: Pick<NodeDependency, 'kind'>): string {
    return dependency.kind && dependency.kind.length > 0 ? dependency.kind : 'зависимость';
}
