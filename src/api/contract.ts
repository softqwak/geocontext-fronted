export type VersionRef = { id: string; version: number };
export type SchemaVersion = { schemaId: string; schemaVersion: number; formatVersion: 1 };

export type Capabilities = {
    viewNode: boolean;
    manageNode: boolean;
    manageRag: boolean;
    manageKeys: boolean;
};

export type Session = {
    agent: { id: string; name: string };
    expiresAt: string;
    capabilities?: Capabilities;
    demo?: boolean;
};

export type LoginAgent = { name: string; url: string };

export type TrustedAgent = {
    name: string;
    url: string;
    did: string;
    source: 'config' | 'cabinet';
    addedAt: string | null;
};

export type AgentRequest = {
    url: string;
    attempts: number;
    firstSeenAt: string;
    lastSeenAt: string;
};

export type AgentDirectory = {
    items: TrustedAgent[];
    requests: AgentRequest[];
    autoTrust: boolean;
};

function validAgentUrl(value: unknown) {
    if (typeof value !== 'string') return false;
    try {
        const url = new URL(value);
        return url.protocol === 'https:' && url.username === '' && url.password === ''
            && url.pathname === '/' && url.search === '' && url.hash === '';
    } catch {
        return false;
    }
}

export function isTrustedAgent(value: unknown): value is TrustedAgent {
    return isRecord(value) && typeof value.name === 'string' && value.name.trim().length > 0
        && value.name.length <= 200 && validAgentUrl(value.url)
        && typeof value.did === 'string' && value.did.startsWith('did:cybercore:') && value.did.length <= 200
        && (value.source === 'config' || value.source === 'cabinet')
        && (value.addedAt === null || isDateTime(value.addedAt))
        && !hasSecretField(value);
}

export function isAgentRequest(value: unknown): value is AgentRequest {
    return isRecord(value) && validAgentUrl(value.url)
        && isNonNegativeInt(value.attempts) && value.attempts >= 1
        && isDateTime(value.firstSeenAt) && isDateTime(value.lastSeenAt)
        && !hasSecretField(value);
}

export function isAgentDirectory(value: unknown): value is AgentDirectory {
    return isRecord(value) && Array.isArray(value.items) && value.items.every(isTrustedAgent)
        && Array.isArray(value.requests) && value.requests.every(isAgentRequest)
        && typeof value.autoTrust === 'boolean'
        && !hasSecretField(value);
}

const noRights: Capabilities = { viewNode: false, manageNode: false, manageRag: false, manageKeys: false };
export const ownerCapabilities: Capabilities = { viewNode: true, manageNode: true, manageRag: true, manageKeys: true };
export const viewerCapabilities: Capabilities = { viewNode: true, manageNode: false, manageRag: false, manageKeys: false };

export function sessionCapabilities(session: Session | null | undefined): Capabilities {
    const value = session?.capabilities;
    if (!value) return { ...noRights };
    return { viewNode: value.viewNode, manageNode: value.manageNode, manageRag: value.manageRag, manageKeys: value.manageKeys };
}

export function can(session: Session | null | undefined, action: keyof Capabilities): boolean {
    return sessionCapabilities(session)[action];
}

export type Field = {
    id: string;
    label: string;
    help?: string;
    required?: boolean;
};

export type SupportedField = Field & (
    { kind: 'text' | 'textarea' | 'number' | 'boolean' }
    | { kind: 'select'; options: { value: string; label: string }[] }
);

export type FormDefinition = SchemaVersion & {
    title: string;
    fields: (Field & { kind: string; options?: unknown })[];
};

export type ReportDefinition = SchemaVersion & {
    title: string;
    runId: string;
    sources: VersionRef[];
    blocks: { id: string; kind: string; title: string; [key: string]: unknown }[];
};

export type FieldValue = string | number | boolean | null;

export function supportedField(field: FormDefinition['fields'][number]): SupportedField | undefined {
    switch (field.kind) {
        case 'text':
        case 'textarea':
        case 'number':
        case 'boolean':
            return { ...field, kind: field.kind };
        case 'select':
            if (Array.isArray(field.options) && field.options.length > 0 && field.options.every(
                option => isRecord(option) && typeof option.value === 'string' && typeof option.label === 'string',
            )) {
                return { ...field, kind: field.kind, options: field.options };
            }
    }
}

export function isRecord(value: unknown): value is Record<string, unknown> {
    return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function isVersion(value: unknown): value is number {
    return typeof value === 'number' && Number.isSafeInteger(value) && value >= 1;
}

function isSchema(value: unknown): value is SchemaVersion & Record<string, unknown> {
    return isRecord(value) && value.formatVersion === 1 && typeof value.schemaId === 'string'
        && isVersion(value.schemaVersion) && typeof value.title === 'string';
}

function hasUniqueIds(items: unknown[], validate: (item: Record<string, unknown>) => boolean) {
    const ids = new Set<string>();
    for (const item of items) {
        if (!isRecord(item) || typeof item.id !== 'string' || typeof item.kind !== 'string'
            || ids.has(item.id) || !validate(item)) {
            return false;
        }
        ids.add(item.id);
    }
    return true;
}

export function isForm(value: unknown): value is FormDefinition {
    return isSchema(value) && Array.isArray(value.fields) && hasUniqueIds(value.fields, field =>
        typeof field.label === 'string'
        && (field.help === undefined || typeof field.help === 'string')
        && (field.required === undefined || typeof field.required === 'boolean'));
}

export function isReport(value: unknown): value is ReportDefinition {
    return isSchema(value) && typeof value.runId === 'string' && Array.isArray(value.sources)
        && value.sources.every(isKey)
        && Array.isArray(value.blocks) && hasUniqueIds(value.blocks, block => typeof block.title === 'string');
}

export function isSession(value: unknown): value is Session {
    return isRecord(value) && isRecord(value.agent)
        && typeof value.agent.id === 'string' && typeof value.agent.name === 'string'
        && typeof value.expiresAt === 'string' && Number.isFinite(Date.parse(value.expiresAt))
        && (value.capabilities === undefined || isCapabilities(value.capabilities))
        && (value.demo === undefined || typeof value.demo === 'boolean')
        && !hasSecretField(value);
}
export function isLoginAgent(value: unknown): value is LoginAgent {
    if (!isRecord(value) || typeof value.name !== 'string' || !value.name.trim()
        || typeof value.url !== 'string' || hasSecretField(value)) return false;
    try {
        const url = new URL(value.url);
        return url.protocol === 'https:' && url.username === '' && url.password === ''
            && url.pathname === '/' && url.search === '' && url.hash === '';
    } catch {
        return false;
    }
}

export function isLoginAgentList(value: unknown): value is { items: LoginAgent[] } {
    return isRecord(value) && Array.isArray(value.items) && value.items.every(isLoginAgent);
}
export type Content = {
    title: string;
    form: VersionRef;
    values: Record<string, FieldValue>;
    materials: VersionRef[];
    favorite: boolean;
    archived: boolean;
};
export type Research = Content & { key: VersionRef; updatedAt: string; latestSuccessfulRunId: string | null };
export type Snapshot = { data: Research; etag: string };
export type Material = {
    key: VersionRef; name: string; createdAt: string; kind: 'document' | 'geojson';
    mediaType: string; indexStatus: keyof typeof indexLabels;
};
export const indexLabels = {
    pending: 'Ожидает', queued: 'В очереди', ingesting: 'Обработка',
    indexed: 'В индексе', error: 'Ошибка', excluded: 'Вне индекса',
};
export type Hit = { material: Material; excerpt: string };
export type Mode = 'fulltext' | 'semantic';
export const states = {
    queued: 'В очереди', searching: 'Поиск', awaiting_confirmation: 'Выбор источников',
    running: 'В работе', succeeded: 'Готово', failed: 'Ошибка',
};
export type RunSummary = { id: string; state: keyof typeof states; createdAt: string };

export function content({ title, form, values, materials, favorite, archived }: Content): Content {
    return { title, form, values, materials, favorite, archived };
}

function validId(id: unknown) {
    return typeof id === 'string' && /^[A-Za-z0-9][A-Za-z0-9._~-]{0,127}$/.test(id);
}

export function isKey(x: unknown): x is VersionRef {
    return isRecord(x) && validId(x.id) && isVersion(x.version);
}

export function isResearch(x: unknown): x is Research {
    return isRecord(x) && isKey(x.key) && typeof x.title === 'string' && isKey(x.form)
        && typeof x.updatedAt === 'string' && typeof x.favorite === 'boolean' && typeof x.archived === 'boolean'
        && (x.latestSuccessfulRunId === null || validId(x.latestSuccessfulRunId))
        && Array.isArray(x.materials) && x.materials.every(isKey) && isRecord(x.values)
        && Object.entries(x.values).every(([k,v]) => validId(k) && (v === null || ['string','number','boolean'].includes(typeof v)));
}

export function isMaterial(x: unknown): x is Material {
    return isRecord(x) && isKey(x.key) && typeof x.name === 'string' && typeof x.createdAt === 'string'
        && typeof x.mediaType === 'string' && (x.kind === 'document' || x.kind === 'geojson')
        && typeof x.indexStatus === 'string' && Object.hasOwn(indexLabels, x.indexStatus);
}

export function isHit(x: unknown): x is Hit {
    return isRecord(x) && isMaterial(x.material) && typeof x.excerpt === 'string';
}

export function isRun(x: unknown): x is RunSummary {
    return isRecord(x) && validId(x.id) && typeof x.createdAt === 'string'
        && typeof x.state === 'string' && Object.hasOwn(states, x.state);
}

export function dateLabel(iso: string) {
    return new Date(iso).toLocaleString('ru', { dateStyle: 'medium', timeStyle: 'short' });
}

export type Run = RunSummary & {
    research: VersionRef;
    updatedAt: string;
    selectedSources: VersionRef[];
    suggestedSources: VersionRef[];
    confirmedSources: VersionRef[];
    failure?: { code: string; status: number; title: string };
};

export function same(a: VersionRef, b: VersionRef) {
    return a.id === b.id && a.version === b.version;
}

export function isStatus(x: unknown): x is Run {
    return isRecord(x) && isKey(x.research) && typeof x.updatedAt === 'string'
        && [x.selectedSources, x.suggestedSources, x.confirmedSources].every(a => Array.isArray(a) && a.every(isKey)) && isRun(x);
}

export function finished(state: Run['state']) {
    return state === 'failed' || state === 'succeeded';
}

const forbiddenSecretKeys = new Set([
    'apikey', 'apikeys', 'llmkey', 'llmkeys', 'providerkey', 'secret', 'secrets', 'secretkey',
    'clientsecret', 'password', 'passwd', 'token', 'accesstoken', 'refreshtoken', 'idtoken',
    'authtoken', 'bearertoken', 'authorization', 'cookie', 'cookies', 'privatekey', 'credentials',
    'credential', 'env', 'environment', 'environmentvariables', 'command', 'commands', 'cmd',
    'shell', 'script',
]);

function normalizedKey(name: string) {
    return name.toLowerCase().replace(/[^a-z0-9]/g, '');
}

function versionRefLike(value: unknown) {
    return isRecord(value) && validId(value.id) && isVersion(value.version);
}

export function hasSecretField(value: unknown): boolean {
    if (Array.isArray(value)) return value.some(hasSecretField);
    if (!isRecord(value)) return false;
    return Object.entries(value).some(([name, item]) => {
        const normalized = normalizedKey(name);
        if (normalized === 'key') {
            if (!versionRefLike(item)) return true;
        } else if (forbiddenSecretKeys.has(normalized) || normalized.includes('apikey') || normalized.includes('secret')) {
            return true;
        }
        return hasSecretField(item);
    });
}

function isNonNegativeInt(value: unknown): value is number {
    return typeof value === 'number' && Number.isSafeInteger(value) && value >= 0;
}

function isNonNegativeNumber(value: unknown): value is number {
    return typeof value === 'number' && Number.isFinite(value) && value >= 0;
}

function isDateTime(value: unknown): value is string {
    return typeof value === 'string' && Number.isFinite(Date.parse(value));
}

function isCurrency(value: unknown): value is string {
    return typeof value === 'string' && /^[A-Z]{3}$/.test(value);
}

function optionalDemo(value: Record<string, unknown>) {
    return value.demo === undefined || typeof value.demo === 'boolean';
}

function nullableString(value: unknown): value is string | null {
    return value === null || typeof value === 'string';
}

export function isCapabilities(value: unknown): value is Capabilities {
    return isRecord(value) && typeof value.viewNode === 'boolean' && typeof value.manageNode === 'boolean'
        && typeof value.manageRag === 'boolean' && typeof value.manageKeys === 'boolean'
        && !hasSecretField(value);
}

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
};

export type NodeModels = {
    checkedAt: string;
    status: 'ok' | 'degraded' | 'down' | 'disabled';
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
        && !hasSecretField(value);
}

export function isNodeModels(value: unknown): value is NodeModels {
    return isRecord(value) && isDateTime(value.checkedAt)
        && (value.status === 'ok' || value.status === 'degraded' || value.status === 'down'
            || value.status === 'disabled')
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

export type OperationState = 'queued' | 'running' | 'succeeded' | 'failed';

export type OperationDefinition = {
    demo?: boolean;
    id: string;
    title: string;
    description?: string;
    available: boolean;
    blockedReason: string | null;
    confirmationRequired: boolean;
    destructive: boolean;
};

export type OperationCatalog = {
    demo?: boolean;
    items: OperationDefinition[];
};

export type OperationProgress = {
    step: string;
    completed: number | null;
    total: number | null;
};

export type OperationResult = {
    summary: string;
    at: string;
};

export type Operation = {
    demo?: boolean;
    id: string;
    operationId: string;
    title: string;
    state: OperationState;
    createdAt: string;
    updatedAt: string;
    initiator: { id: string; name: string };
    progress: OperationProgress | null;
    result: OperationResult | null;
    failure: Problem | null;
};

export type OperationPage = {
    items: Operation[];
    nextCursor: string | null;
};

export type Problem = {
    title: string;
    status: number;
    code: string;
    type?: string;
    correlationId?: string;
    fieldErrors?: Record<string, string[]>;
};

export function isProblem(value: unknown): value is Problem {
    return isRecord(value) && typeof value.title === 'string'
        && typeof value.status === 'number' && Number.isSafeInteger(value.status)
        && value.status >= 400 && value.status <= 599
        && typeof value.code === 'string' && /^[A-Za-z0-9][A-Za-z0-9._~-]{0,127}$/.test(value.code)
        && (value.type === undefined || typeof value.type === 'string')
        && (value.correlationId === undefined || validId(value.correlationId))
        && (value.fieldErrors === undefined || (isRecord(value.fieldErrors)
            && Object.values(value.fieldErrors).every(item => Array.isArray(item) && item.every(code => typeof code === 'string'))))
        && !hasSecretField(value);
}

export function isOperationDefinition(value: unknown): value is OperationDefinition {
    return isRecord(value) && optionalDemo(value) && validId(value.id)
        && typeof value.title === 'string' && value.title.length > 0
        && (value.description === undefined || typeof value.description === 'string')
        && typeof value.available === 'boolean'
        && nullableString(value.blockedReason)
        && typeof value.confirmationRequired === 'boolean'
        && typeof value.destructive === 'boolean'
        && (value.available ? value.blockedReason === null
            : typeof value.blockedReason === 'string' && value.blockedReason.length > 0)
        && !hasSecretField(value);
}

export function isOperationCatalog(value: unknown): value is OperationCatalog {
    return isRecord(value) && optionalDemo(value) && Array.isArray(value.items)
        && value.items.every(isOperationDefinition) && !hasSecretField(value);
}

function isOperationProgress(value: unknown): value is OperationProgress {
    return isRecord(value) && typeof value.step === 'string' && value.step.length > 0
        && (value.completed === null || isNonNegativeInt(value.completed))
        && (value.total === null || isNonNegativeInt(value.total))
        && !hasSecretField(value);
}

function isOperationResult(value: unknown): value is OperationResult {
    return isRecord(value) && typeof value.summary === 'string' && isDateTime(value.at)
        && !hasSecretField(value);
}

export function isOperation(value: unknown): value is Operation {
    return isRecord(value) && optionalDemo(value) && validId(value.id) && validId(value.operationId)
        && typeof value.title === 'string' && value.title.length > 0
        && (value.state === 'queued' || value.state === 'running' || value.state === 'succeeded' || value.state === 'failed')
        && isDateTime(value.createdAt) && isDateTime(value.updatedAt)
        && isRecord(value.initiator) && validId(value.initiator.id) && typeof value.initiator.name === 'string'
        && (value.progress === null || isOperationProgress(value.progress))
        && (value.result === null || isOperationResult(value.result))
        && (value.failure === null || isProblem(value.failure))
        && !hasSecretField(value);
}

export function isOperationPage(value: unknown): value is OperationPage {
    return isRecord(value) && Array.isArray(value.items) && value.items.every(isOperation)
        && (value.nextCursor === null || typeof value.nextCursor === 'string')
        && !hasSecretField(value);
}
