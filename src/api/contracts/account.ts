// ???? ? ?????????? ??????? ????????: ??????????, RAG, ????? ? ????.

import {
    hasSecretField, isCapabilities, isCurrency, isDateTime, isKey, isNonNegativeInt, isNonNegativeNumber,
    isRecord, isVersion, nullableString, optionalDemo, validId,
    type VersionRef,
} from './base.ts';

export type CostEstimate = {
    amount: number;
    currency: string;
    tariffPeriod: string;
    estimated: true;
};

export function isCostEstimate(value: unknown): value is CostEstimate {
    return isRecord(value) && isNonNegativeNumber(value.amount) && isCurrency(value.currency)
        && typeof value.tariffPeriod === 'string' && value.tariffPeriod.length > 0
        && value.estimated === true && !hasSecretField(value);
}

export type StatsPeriodKind = '7d' | '30d' | 'all';

export type StatsPeriod = {
    kind: StatsPeriodKind;
    from: string | null;
    to: string;
    timezone: string;
};

export type ActivityDay = {
    date: string;
    studies: number;
    recordBytes: number;
    files: number;
    fileBytes: number;
    runsSucceeded: number;
    runsFailed: number;
    reports: number;
    llmRequests: number;
    inputTokens: number;
    outputTokens: number;
};

export type StatsError = {
    id: string;
    kind: 'run' | 'indexing';
    title: string;
    occurredAt: string;
    code: string;
    researchId: string | null;
    runId: string | null;
    material: VersionRef | null;
};

export type PersonalStats = {
    demo?: boolean;
    period: StatsPeriod;
    generatedAt: string;
    studies: { created: number; recordBytes: number };
    files: { uploaded: number; bytes: number };
    runs: { total: number; succeeded: number; failed: number };
    reports: { completed: number };
    llm: { requests: number; inputTokens: number; outputTokens: number; estimatedCost: CostEstimate | null };
    activity: ActivityDay[];
    errors: StatsError[];
};

function isActivityDay(value: unknown): value is ActivityDay {
    return isRecord(value) && typeof value.date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value.date)
        && isNonNegativeInt(value.studies) && isNonNegativeInt(value.recordBytes)
        && isNonNegativeInt(value.files) && isNonNegativeInt(value.fileBytes)
        && isNonNegativeInt(value.runsSucceeded) && isNonNegativeInt(value.runsFailed)
        && isNonNegativeInt(value.reports) && isNonNegativeInt(value.llmRequests)
        && isNonNegativeInt(value.inputTokens) && isNonNegativeInt(value.outputTokens)
        && !hasSecretField(value);
}

function isStatsError(value: unknown): value is StatsError {
    return isRecord(value) && validId(value.id)
        && (value.kind === 'run' || value.kind === 'indexing')
        && typeof value.title === 'string' && isDateTime(value.occurredAt)
        && typeof value.code === 'string' && value.code.length > 0
        && (value.researchId === null || validId(value.researchId))
        && (value.runId === null || validId(value.runId))
        && (value.material === null || isKey(value.material))
        && !hasSecretField(value);
}

export function isPersonalStats(value: unknown): value is PersonalStats {
    if (!isRecord(value) || !optionalDemo(value) || !isRecord(value.period) || !isRecord(value.studies)
        || !isRecord(value.files) || !isRecord(value.runs) || !isRecord(value.reports) || !isRecord(value.llm)
        || !isDateTime(value.generatedAt) || !isDateTime(value.period.to)
        || !(value.period.kind === '7d' || value.period.kind === '30d' || value.period.kind === 'all')
        || (value.period.kind === 'all' ? value.period.from !== null : !isDateTime(value.period.from))
        || typeof value.period.timezone !== 'string' || value.period.timezone.length === 0
        || !isNonNegativeInt(value.studies.created) || !isNonNegativeInt(value.studies.recordBytes)
        || !isNonNegativeInt(value.files.uploaded) || !isNonNegativeInt(value.files.bytes)
        || !isNonNegativeInt(value.runs.total) || !isNonNegativeInt(value.runs.succeeded)
        || !isNonNegativeInt(value.runs.failed) || value.runs.total !== value.runs.succeeded + value.runs.failed
        || !isNonNegativeInt(value.reports.completed)
        || !isNonNegativeInt(value.llm.requests) || !isNonNegativeInt(value.llm.inputTokens)
        || !isNonNegativeInt(value.llm.outputTokens)
        || !(value.llm.estimatedCost === null || isCostEstimate(value.llm.estimatedCost))
        || !Array.isArray(value.activity) || !value.activity.every(isActivityDay)
        || !Array.isArray(value.errors) || !value.errors.every(isStatsError)
        || hasSecretField(value)) {
        return false;
    }
    return true;
}

export type MoneyLimit = { amount: number; currency: string };

export type RagConfig = {
    demo?: boolean;
    version: number;
    enabled: boolean;
    searchMode: 'fulltext' | 'semantic';
    topK: number;
    threshold: number;
    chunkSize: number;
    chunkOverlap: number;
    embeddingModel: string;
    generationModel: string;
    provider: string;
    monthlyLimit: MoneyLimit | null;
    onLimit: 'block' | 'degrade';
    updatedAt: string;
};

export type RagUpdate = Omit<RagConfig, 'updatedAt' | 'demo'>;

export type RagUpdateResult = {
    demo?: boolean;
    config: RagConfig;
    effectiveForNewRuns: string[];
    reindexRequired: boolean;
    reindexReason: string | null;
};

export const ragFields = [
    'enabled', 'searchMode', 'topK', 'threshold', 'chunkSize', 'chunkOverlap',
    'embeddingModel', 'generationModel', 'provider', 'monthlyLimit', 'onLimit',
] as const;

const ragModelFields = new Set<string>(ragFields);

function validRagFields(value: Record<string, unknown>) {
    return typeof value.enabled === 'boolean'
        && (value.searchMode === 'fulltext' || value.searchMode === 'semantic')
        && typeof value.topK === 'number' && Number.isSafeInteger(value.topK) && value.topK >= 1 && value.topK <= 50
        && typeof value.threshold === 'number' && Number.isFinite(value.threshold) && value.threshold >= 0 && value.threshold <= 1
        && typeof value.chunkSize === 'number' && Number.isSafeInteger(value.chunkSize) && value.chunkSize >= 64 && value.chunkSize <= 8192
        && typeof value.chunkOverlap === 'number' && Number.isSafeInteger(value.chunkOverlap)
        && value.chunkOverlap >= 0 && value.chunkOverlap < value.chunkSize
        && typeof value.embeddingModel === 'string' && value.embeddingModel.length > 0 && value.embeddingModel.length <= 128
        && typeof value.generationModel === 'string' && value.generationModel.length > 0 && value.generationModel.length <= 128
        && typeof value.provider === 'string' && value.provider.length > 0 && value.provider.length <= 128
        && (value.monthlyLimit === null || (isRecord(value.monthlyLimit)
            && isNonNegativeNumber(value.monthlyLimit.amount) && isCurrency(value.monthlyLimit.currency)))
        && (value.onLimit === 'block' || value.onLimit === 'degrade');
}

export function isRagConfig(value: unknown): value is RagConfig {
    return isRecord(value) && optionalDemo(value) && validRagFields(value)
        && isVersion(value.version) && isDateTime(value.updatedAt) && !hasSecretField(value);
}

export function isRagUpdate(value: unknown): value is RagUpdate {
    return isRecord(value) && validRagFields(value) && isVersion(value.version) && !hasSecretField(value);
}

export function isRagUpdateResult(value: unknown): value is RagUpdateResult {
    return isRecord(value) && optionalDemo(value) && isRagConfig(value.config)
        && Array.isArray(value.effectiveForNewRuns)
        && value.effectiveForNewRuns.every((field, index, list) =>
            typeof field === 'string' && ragModelFields.has(field) && list.indexOf(field) === index)
        && typeof value.reindexRequired === 'boolean'
        && nullableString(value.reindexReason)
        && (!value.reindexRequired || (typeof value.reindexReason === 'string' && value.reindexReason.length > 0))
        && !hasSecretField(value);
}

export type LlmKeyStatus = {
    demo?: boolean;
    configured: boolean;
    provider: string | null;
    model: string | null;
    updatedAt: string | null;
};

export function isLlmKeyStatus(value: unknown): value is LlmKeyStatus {
    if (!isRecord(value) || !optionalDemo(value) || typeof value.configured !== 'boolean'
        || !nullableString(value.provider) || !nullableString(value.model) || !(value.updatedAt === null || isDateTime(value.updatedAt))
        || hasSecretField(value)) {
        return false;
    }
    if (value.configured) {
        return typeof value.provider === 'string' && value.provider.length > 0 && isDateTime(value.updatedAt);
    }
    return value.provider === null && value.model === null && value.updatedAt === null;
}

export type LlmKeyInput = {
    provider: string;
    model?: string | null;
    apiKey: string;
};

export type LlmProvider = {
    id: string;
    name: string;
    kind: 'local' | 'external';
    models: string[];
};

export type LlmUsage = {
    requests: number;
    inputTokens: number;
    outputTokens: number;
    estimatedCost: CostEstimate | null;
};

export type NodeService = {
    id: string;
    role: string;
    name: string;
    version: string | null;
    status: 'ok' | 'degraded' | 'down';
    available: boolean;
    latencyMs?: number | null;
    queue?: number | null;
};

export type NodeDependency = { from: string; to: string; kind?: string };

export type NodeStorage = {
    databaseBytes: number | null;
    libraryBytes: number | null;
    indexBytes: number | null;
    measuredAt: string;
};

export type SectionAvailability = {
    available: boolean;
    reason: string | null;
    writable: boolean;
};

export type NodeLlm = {
    provider: string | null;
    model: string | null;
    keyStatus: LlmKeyStatus;
    providers: LlmProvider[];
    usage: LlmUsage;
};

export type NodeModelStatus = {
    role: 'embedding' | 'reranker';
    model: string;
    ready: boolean;
    active: boolean;
    dimensions?: number | null;
    source: string;
};

export type NodeGenerationStatus = {
    provider: string | null;
    model: string | null;
    external: boolean;
    keyConfigured: boolean;
    ready?: boolean | null;
};

export type NodeModels = {
    checkedAt: string;
    status: 'ok' | 'degraded' | 'down' | 'disabled';
    mode?: 'full' | 'minimal';
    embedding: NodeModelStatus;
    reranker: NodeModelStatus;
    generation: NodeGenerationStatus;
};

export type NodeStatus = {
    demo?: boolean;
    checkedAt: string;
    staleAfterSeconds: number;
    status: 'ok' | 'degraded' | 'down';
    node: { id: string; name: string };
    services: NodeService[];
    dependencies: NodeDependency[];
    storage: NodeStorage;
    llm: NodeLlm;
    models?: NodeModels;
    sections: {
        monitoring: SectionAvailability;
        rag: SectionAvailability;
        keys: SectionAvailability;
        operations: SectionAvailability;
        links: SectionAvailability;
        copies: SectionAvailability;
    };
};

function isLlmProvider(value: unknown): value is LlmProvider {
    return isRecord(value) && validId(value.id) && typeof value.name === 'string' && value.name.length > 0
        && (value.kind === 'local' || value.kind === 'external')
        && Array.isArray(value.models) && value.models.every(model => typeof model === 'string' && model.length > 0)
        && new Set(value.models).size === value.models.length && !hasSecretField(value);
}

function isLlmUsage(value: unknown): value is LlmUsage {
    return isRecord(value) && isNonNegativeInt(value.requests) && isNonNegativeInt(value.inputTokens)
        && isNonNegativeInt(value.outputTokens)
        && (value.estimatedCost === null || isCostEstimate(value.estimatedCost))
        && !hasSecretField(value);
}

function isNodeService(value: unknown): value is NodeService {
    return isRecord(value) && validId(value.id)
        && typeof value.role === 'string' && value.role.length > 0
        && typeof value.name === 'string' && value.name.length > 0
        && nullableString(value.version)
        && (value.status === 'ok' || value.status === 'degraded' || value.status === 'down')
        && typeof value.available === 'boolean'
        && (value.latencyMs === undefined || value.latencyMs === null || isNonNegativeNumber(value.latencyMs))
        && (value.queue === undefined || value.queue === null || isNonNegativeInt(value.queue))
        && !hasSecretField(value);
}

function isNodeDependency(value: unknown): value is NodeDependency {
    return isRecord(value) && validId(value.from) && validId(value.to)
        && (value.kind === undefined || typeof value.kind === 'string')
        && !hasSecretField(value);
}

function isSectionAvailability(value: unknown): value is SectionAvailability {
    return isRecord(value) && typeof value.available === 'boolean'
        && nullableString(value.reason)
        && typeof value.writable === 'boolean'
        && (value.available || (typeof value.reason === 'string' && value.reason.length > 0))
        && !hasSecretField(value);
}

function isNodeStorage(value: unknown): value is NodeStorage {
    return isRecord(value)
        && (value.databaseBytes === null || isNonNegativeInt(value.databaseBytes))
        && (value.libraryBytes === null || isNonNegativeInt(value.libraryBytes))
        && (value.indexBytes === null || isNonNegativeInt(value.indexBytes))
        && isDateTime(value.measuredAt) && !hasSecretField(value);
}

function isNodeLlm(value: unknown): value is NodeLlm {
    return isRecord(value) && nullableString(value.provider) && nullableString(value.model)
        && isLlmKeyStatus(value.keyStatus)
        && Array.isArray(value.providers) && value.providers.every(isLlmProvider)
        && isLlmUsage(value.usage) && !hasSecretField(value);
}

function isNodeModelStatus(value: unknown, role: NodeModelStatus['role']): value is NodeModelStatus {
    return isRecord(value) && value.role === role
        && typeof value.model === 'string' && value.model.length > 0 && value.model.length <= 128
        && typeof value.ready === 'boolean' && typeof value.active === 'boolean'
        && (value.dimensions === undefined || value.dimensions === null
            || (typeof value.dimensions === 'number' && Number.isSafeInteger(value.dimensions) && value.dimensions > 0))
        && typeof value.source === 'string' && value.source.length > 0 && value.source.length <= 64
        && !hasSecretField(value);
}

function isNodeGenerationStatus(value: unknown): value is NodeGenerationStatus {
    return isRecord(value) && nullableString(value.provider) && nullableString(value.model)
        && typeof value.external === 'boolean' && typeof value.keyConfigured === 'boolean'
        && (value.ready === undefined || value.ready === null || typeof value.ready === 'boolean')
        && !hasSecretField(value);
}

export function isNodeModels(value: unknown): value is NodeModels {
    return isRecord(value) && isDateTime(value.checkedAt)
        && (value.status === 'ok' || value.status === 'degraded' || value.status === 'down'
            || value.status === 'disabled')
        && (value.mode === undefined || value.mode === 'full' || value.mode === 'minimal')
        && isNodeModelStatus(value.embedding, 'embedding')
        && isNodeModelStatus(value.reranker, 'reranker')
        && isNodeGenerationStatus(value.generation)
        && !hasSecretField(value);
}

const nodeSections = ['monitoring', 'rag', 'keys', 'operations', 'links', 'copies'] as const;

export function isNodeStatus(value: unknown): value is NodeStatus {
    if (!isRecord(value) || !optionalDemo(value) || !isDateTime(value.checkedAt)
        || !isNonNegativeInt(value.staleAfterSeconds) || value.staleAfterSeconds < 1
        || !(value.status === 'ok' || value.status === 'degraded' || value.status === 'down')
        || !isRecord(value.node) || !validId(value.node.id) || typeof value.node.name !== 'string'
        || !Array.isArray(value.services) || !value.services.every(isNodeService)
        || !Array.isArray(value.dependencies) || !value.dependencies.every(isNodeDependency)
        || !isNodeStorage(value.storage) || !isNodeLlm(value.llm)
        || (value.models !== undefined && !isNodeModels(value.models))
        || !isRecord(value.sections) || hasSecretField(value)) {
        return false;
    }
    const ids = new Set<string>();
    for (const service of value.services) {
        if (ids.has(service.id)) return false;
        ids.add(service.id);
    }
    if (!value.dependencies.every(link => ids.has(link.from) && ids.has(link.to))) return false;
    const sections = value.sections;
    return nodeSections.every(section => isSectionAvailability(sections[section]));
}
