// ??????? ???? ? ?????????? ?????????: ??????, ??????, ?????, ??????????.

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

export type LoginAgent = { name: string; url: string; avatar?: string | null };

export type AgentAvatarResponse = { avatar: string | null };
export type LoginAgentAvatar = { url: string; avatar: string | null };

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

export function isVersion(value: unknown): value is number {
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
const agentAvatarPattern = /^data:image\/(?:png|jpeg|jpg|webp|gif|avif);base64,[A-Za-z0-9+/]+={0,2}$/;
const maxAgentAvatarLength = 512 * 1024;

export function isAgentAvatar(value: unknown): value is string {
    return typeof value === 'string' && value.length <= maxAgentAvatarLength && agentAvatarPattern.test(value);
}

export function isAgentAvatarResponse(value: unknown): value is AgentAvatarResponse {
    return isRecord(value) && (value.avatar === null || isAgentAvatar(value.avatar)) && !hasSecretField(value);
}

export function isLoginAgent(value: unknown): value is LoginAgent {
    if (!isRecord(value) || typeof value.name !== 'string' || !value.name.trim()
        || typeof value.url !== 'string' || hasSecretField(value)) return false;
    if (value.avatar !== undefined && value.avatar !== null && !isAgentAvatar(value.avatar)) return false;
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

export function isLoginAgentAvatarList(value: unknown): value is { items: LoginAgentAvatar[] } {
    return isRecord(value) && Array.isArray(value.items) && value.items.every(item =>
        isRecord(item) && typeof item.url === 'string' && validAgentUrl(item.url)
        && (item.avatar === null || isAgentAvatar(item.avatar)) && !hasSecretField(item));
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

export function validId(id: unknown) {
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

export function isNonNegativeInt(value: unknown): value is number {
    return typeof value === 'number' && Number.isSafeInteger(value) && value >= 0;
}

export function isNonNegativeNumber(value: unknown): value is number {
    return typeof value === 'number' && Number.isFinite(value) && value >= 0;
}

export function isDateTime(value: unknown): value is string {
    return typeof value === 'string' && Number.isFinite(Date.parse(value));
}

export function isCurrency(value: unknown): value is string {
    return typeof value === 'string' && /^[A-Z]{3}$/.test(value);
}

export function optionalDemo(value: Record<string, unknown>) {
    return value.demo === undefined || typeof value.demo === 'boolean';
}

export function nullableString(value: unknown): value is string | null {
    return value === null || typeof value === 'string';
}

export function isCapabilities(value: unknown): value is Capabilities {
    return isRecord(value) && typeof value.viewNode === 'boolean' && typeof value.manageNode === 'boolean'
        && typeof value.manageRag === 'boolean' && typeof value.manageKeys === 'boolean'
        && !hasSecretField(value);
}
