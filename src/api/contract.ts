export type VersionRef = { id: string; version: number };
export type SchemaVersion = { schemaId: string; schemaVersion: number; formatVersion: 1 };

export type Session = {
    agent: { id: string; name: string };
    expiresAt: string;
};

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
        && typeof value.expiresAt === 'string' && Number.isFinite(Date.parse(value.expiresAt));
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
