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
        && value.sources.every(source => isRecord(source) && typeof source.id === 'string' && isVersion(source.version))
        && Array.isArray(value.blocks) && hasUniqueIds(value.blocks, block => typeof block.title === 'string');
}

export function isSession(value: unknown): value is Session {
    return isRecord(value) && isRecord(value.agent)
        && typeof value.agent.id === 'string' && typeof value.agent.name === 'string'
        && typeof value.expiresAt === 'string' && Number.isFinite(Date.parse(value.expiresAt));
}
