import {
    isStatus, isResearch, isRun, isMaterial, isHit, isForm, isRecord, isReport, isSession,
    isPersonalStats, isNodeStatus, isRagConfig, isRagUpdateResult, isLlmKeyStatus, isOperationCatalog,
    isOperation, isAgentAvatarResponse, isAgentDirectory,
} from './contract.ts';
import type {
    Content, Snapshot, Research, Hit, Mode, Material, RunSummary, Run, VersionRef, FormDefinition, ReportDefinition,
    Session, StatsPeriodKind, PersonalStats, NodeStatus, RagConfig, RagUpdate,
    RagUpdateResult, LlmKeyInput, LlmKeyStatus, OperationDefinition, Operation, AgentDirectory,
} from './contract.ts';

export interface GeoContextApi {
    session(): Promise<Session | null>;
    agentAvatar(): Promise<string | null>;
    signIn(agentUrl?: string): Promise<Session | void>;
    signOut(): Promise<void>;
    form(key?: VersionRef): Promise<FormDefinition>;
    researches(archived: boolean): Promise<Research[]>;
    get(id: string): Promise<Snapshot>;
    create(body: Content, key: string): Promise<Snapshot>;
    update(id: string, body: Content, etag: string): Promise<Snapshot>;
    duplicate(source: VersionRef, key: string): Promise<Snapshot>;
    remove(id: string, etag: string): Promise<void>;
    history(id: string): Promise<RunSummary[]>;
    materials(): Promise<Material[]>;
    versions(id: string): Promise<Material[]>;
    search(query: string, mode: Mode): Promise<Hit[]>;
    upload(file: File, key: string, previous?: VersionRef): Promise<Material>;
    material(ref: VersionRef): Promise<Material>;
    originalBlob(ref: VersionRef): Promise<Blob>;
    original(ref: VersionRef): Promise<string>;
    start(ref: VersionRef, key: string, simulateFailure?: boolean): Promise<Run>;
    status(id: string): Promise<Run>;
    decide(id: string, accepted: VersionRef[]): Promise<Run>;
    exportRun(id: string, format: 'json' | 'geojson'): Promise<object>;
    report(runId: string): Promise<ReportDefinition>;
    stats(period: StatsPeriodKind, timezone: string): Promise<PersonalStats>;
    node(): Promise<NodeStatus>;
    rag(): Promise<RagConfig>;
    updateRag(body: RagUpdate): Promise<RagUpdateResult>;
    setLlmKey(body: LlmKeyInput, key: string): Promise<LlmKeyStatus>;
    removeLlmKey(): Promise<void>;
    operations(): Promise<OperationDefinition[]>;
    startOperation(operationId: string, key: string): Promise<Operation>;
    operation(id: string): Promise<Operation>;
    operationLog(): Promise<Operation[]>;
    agents(): Promise<AgentDirectory>;
    trustAgent(body: { name: string; url: string }): Promise<AgentDirectory>;
    setAgentAutoTrust(enabled: boolean): Promise<AgentDirectory>;
    removeAgent(url: string): Promise<AgentDirectory>;
    dismissAgentRequest(url: string): Promise<AgentDirectory>;
}

export class ApiError extends Error {
    readonly status: number;
    readonly code: string;
    readonly correlationId?: string;
    readonly detail?: string;
    readonly fieldErrors?: Record<string, string[] | string>;

    constructor(status: number, code: string, correlationId?: string, fieldErrors?: Record<string, string[] | string>, detail?: string) {
        super(code);
        this.status = status;
        this.code = code;
        this.correlationId = correlationId;
        this.fieldErrors = fieldErrors;
        this.detail = detail;
    }
}

function problemFieldErrors(value: unknown): Record<string, string[]> | undefined {
    if (!isRecord(value) || !isRecord(value.fieldErrors)) return undefined;
    const result: Record<string, string[]> = {};
    for (const [name, messages] of Object.entries(value.fieldErrors)) {
        if (Array.isArray(messages) && messages.every(item => typeof item === 'string')) {
            result[name] = messages;
        }
    }
    return Object.keys(result).length ? result : undefined;
}

export function isRouteUnavailable(error: unknown): boolean {
    return error instanceof ApiError && (
        error.status === 404 || error.status === 405 || error.status === 501
        || (error.status === 503 && (error.code === 'unavailable' || error.code === 'not_connected'))
    );
}

export async function readJson<T>(response: Response, accepts: (value: unknown) => value is T): Promise<T> {
    if (!response.ok) {
        const problem: unknown = await response.json().catch(() => undefined);
        throw new ApiError(
            response.status,
            isRecord(problem) && typeof problem.code === 'string' ? problem.code : 'http_error',
            isRecord(problem) && typeof problem.correlationId === 'string' ? problem.correlationId : undefined,
            problemFieldErrors(problem),
            isRecord(problem) && typeof problem.detail === 'string' && problem.detail.trim()
                ? problem.detail.trim() : undefined,
        );
    }

    const value: unknown = await response.json().catch(() => undefined);
    if (!accepts(value)) {
        throw new ApiError(502, 'unsupported_response');
    }
    return value;
}

export function createHttpApi(request: typeof fetch = globalThis.fetch.bind(globalThis)): GeoContextApi {
    const send = (path: string, method = 'GET', body?: object, headers = {}, accept = 'application/json') => request('/api/v1' + path, {
        method, credentials: 'same-origin', mode: 'same-origin', redirect: 'error',
        cache: 'no-store', body: body instanceof FormData ? body : JSON.stringify(body),
        headers: { ...headers, ...(body && !(body instanceof FormData) ? { 'Content-Type': 'application/json' } : {}), Accept: accept + ', application/problem+json' },
    });

    // Личный кабинет использует новый контракт API v2; остальные методы кабинета пока остаются на совместимом v1.
    const sendV2 = (path: string, method = 'GET', body?: object, headers = {}, accept = 'application/json') => request('/api/v2' + path, {
        method, credentials: 'same-origin', mode: 'same-origin', redirect: 'error',
        cache: 'no-store', body: body instanceof FormData ? body : JSON.stringify(body),
        headers: { ...headers, ...(body && !(body instanceof FormData) ? { 'Content-Type': 'application/json' } : {}), Accept: accept + ', application/problem+json' },
    });

    async function snapshot(response: Response) {
        const data = await readJson(response, isResearch);
        const etag = response.headers.get('etag');
        if (!etag) throw new ApiError(502, 'unsupported_response');
        return { data, etag };
    }

    async function list<T>(load: (cursor?: string) => Promise<Response>, valid: (x: unknown) => x is T) {
        const items: T[] = [];
        const seen = new Set<string>();
        let cursor: string | undefined;
        do {
            const page = await readJson(await load(cursor), (x): x is { items: T[]; nextCursor: string | null } =>
                isRecord(x) && Array.isArray(x.items) && x.items.every(valid)
                && (x.nextCursor === null || typeof x.nextCursor === 'string'));
            items.push(...page.items);
            cursor = page.nextCursor ?? undefined;
            if (cursor === undefined) break;
            if (seen.has(cursor)) throw new ApiError(502, 'unsupported_response');
            seen.add(cursor);
        } while (true);
        return items;
    }
    const pages = (path: string, params = {}, sender = send) => (cursor?: string) =>
        sender(path + '?' + new URLSearchParams(cursor === undefined ? params : { ...params, cursor }));
    const research = (id: string) => '/researches/' + encodeURIComponent(id);
    const run = (id: string) => '/runs/' + encodeURIComponent(id);
    const material = ({ id, version }: VersionRef) => '/materials/' + encodeURIComponent(id) + '/' + version;
    async function originalResponse(ref: VersionRef) {
        const response = await send(material(ref) + '/content', 'GET', undefined, {}, 'application/octet-stream');
        if (!response.ok) await readJson(response, (_): _ is never => false);
        return response;
    }
    const keyed = (key: string) => ({ 'Idempotency-Key': key });

    return {
        researches: archived => list(pages('/researches', { archived: String(archived) }), isResearch),
        get: async id => snapshot(await send(research(id))),
        create: async (body, key) => snapshot(await send('/researches', 'POST', body, keyed(key))),
        update: async (id, body, etag) => snapshot(await send(research(id), 'PUT', body, { 'If-Match': etag })),
        duplicate: async ({ id, version }, key) =>
            snapshot(await send(research(id) + '/duplicate', 'POST', { version }, keyed(key))),
        async remove(id, etag) {
            const response = await send(research(id), 'DELETE', undefined, { 'If-Match': etag });
            if (response.status !== 204) await readJson(response, (_): _ is never => false);
        },
        material: async ref => readJson(await send(material(ref)), isMaterial),
        originalBlob: async ref => (await originalResponse(ref)).blob(),
        original: async ref => (await originalResponse(ref)).text(),
        start: async ({ id, version }, key) =>
            readJson(await send(research(id) + '/runs', 'POST', { version }, keyed(key)), isStatus),
        status: async id => readJson(await send(run(id)), isStatus),
        decide: async (id, accepted) =>
            readJson(await send(run(id) + '/source-decision', 'PUT', { accepted }), isStatus),
        exportRun: async (id, format) => readJson(await send(run(id) + '/export?format=' + format,
            'GET', undefined, {}, format === 'json' ? 'application/json' : 'application/geo+json'),
            (x): x is object => isRecord(x) && (format === 'json' || (x.type === 'FeatureCollection' && Array.isArray(x.features)))),
        history: id => list(pages(research(id) + '/runs'), isRun),
        materials: () => list(pages('/materials'), isMaterial),
        versions: id => list(pages('/materials/' + encodeURIComponent(id) + '/versions'), isMaterial),
        search: (query, mode) => list(cursor => send('/materials/search', 'POST', { query, mode, cursor }), isHit),
        async upload(file, key, previous) {
            const body = new FormData();
            body.append('file', file);
            if (previous) {
                body.append('previousId', previous.id);
                body.append('previousVersion', String(previous.version));
            }
            return readJson(await send('/materials', 'POST', body, keyed(key)), isMaterial);
        },
        async session() {
            const response = await send('/session');
            return response.status === 401 ? null : readJson(response, isSession);
        },
        async agentAvatar() {
            return (await readJson(await send('/session/avatar'), isAgentAvatarResponse)).avatar;
        },
        async signIn(agentUrl?: string) {
            if (!agentUrl) throw new ApiError(422, 'invalid_agent');
            const response = await request('/auth/start', {
                method: 'POST', credentials: 'same-origin', mode: 'same-origin', redirect: 'error',
                cache: 'no-store', body: JSON.stringify({ agent: agentUrl }),
                headers: { 'Content-Type': 'application/json', Accept: 'application/json, application/problem+json' },
            });
            const value = await readJson(response, (x): x is { url: string } =>
                isRecord(x) && typeof x.url === 'string' && x.url.startsWith('https://')
                && !x.url.includes('\r') && !x.url.includes('\n'));
            if (!URL.canParse(value.url)) throw new ApiError(502, 'unsupported_response');
            globalThis.location.assign(value.url);
        },
        async signOut() {
            const response = await send('/session', 'DELETE');
            if (response.status !== 204 && response.status !== 401) {
                await readJson(response, (_): _ is never => false);
            }
        },
        async form(key) {
            return readJson(await send(key ? '/forms/' + encodeURIComponent(key.id) + '/' + key.version : '/forms/research'), isForm);
        },
        async report(runId) {
            return readJson(await send('/runs/' + encodeURIComponent(runId) + '/report'), isReport);
        },
        async stats(period, timezone) {
            const query = new URLSearchParams({ period, timezone });
            return readJson(await sendV2('/me/stats?' + query), isPersonalStats);
        },
        async node() {
            return readJson(await sendV2('/node'), isNodeStatus);
        },
        async rag() {
            return readJson(await sendV2('/node/rag'), isRagConfig);
        },
        async updateRag(body) {
            return readJson(await sendV2('/node/rag', 'PUT', body), isRagUpdateResult);
        },
        async setLlmKey(body, key) {
            return readJson(await sendV2('/node/llm/key', 'PUT', body, keyed(key)), isLlmKeyStatus);
        },
        async removeLlmKey() {
            const response = await sendV2('/node/llm/key', 'DELETE');
            if (response.status !== 204) await readJson(response, (_): _ is never => false);
        },
        async operations() {
            const catalog = await readJson(await sendV2('/node/operations'), isOperationCatalog);
            return catalog.items;
        },
        async startOperation(operationId, key) {
            return readJson(await sendV2('/operations', 'POST', { operationId }, keyed(key)), isOperation);
        },
        async operation(id) {
            return readJson(await sendV2('/operations/' + encodeURIComponent(id)), isOperation);
        },
        operationLog: () => list(pages('/operations', {}, sendV2), isOperation),
        async agents() {
            return readJson(await sendV2('/agents'), isAgentDirectory);
        },
        async trustAgent(body) {
            return readJson(await sendV2('/agents', 'POST', body), isAgentDirectory);
        },
        async setAgentAutoTrust(enabled) {
            return readJson(await sendV2('/agents/settings', 'POST', { autoTrust: enabled }), isAgentDirectory);
        },
        async removeAgent(url) {
            return readJson(await sendV2('/agents/remove', 'POST', { url }), isAgentDirectory);
        },
        async dismissAgentRequest(url) {
            return readJson(await sendV2('/agents/requests/dismiss', 'POST', { url }), isAgentDirectory);
        },
    };
}
