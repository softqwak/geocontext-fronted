// HTTP-адаптер исследования API v2 (GeoContext).
// Маршруты, заголовки If-Match/Idempotency-Key и application/problem+json
// соответствуют docs/service-foundations.openapi.json сервера.
// OPEN CONTRACT: клиентская подпись запросов агентом по канонической форме
// GEOCONTEXT-OBJECT-SIGNATURE/1 ещё не согласована; сервер использует
// session-attested для DID сеанса и проверяет подписи объектов сам.

import { ApiError } from './api.ts';
import { isRecord, type Session } from './contract.ts';
import {
    agentFromDid, buildStatementProposal, clonePolicy, cloneSignature, cloneStatement, cloneStatementContext,
    cloneStatementSource, cloneStudy, computeStatementFreshness, shortDid, statementResultKeyId,
    statementSourceFromReport,
    type Address, type AgentRef, type AnswerStatus, type Author, type Counterparty,
    type CreateStudyInput, type DivergenceView, type MaterialContent, type MaterialKind,
    type MaterialVersion, type ModelExchange, type Permissions, type Policy, type PolicyDraft,
    type ProposeStatementInput, type ReportAnswer, type ReportEvidence, type ResearchApi, type ResearchQuestion,
    type ResearchReport, type ResearchRun, type ResearchStudy, type ResearchTemplate,
    type Rights, type RunQuestionSnapshot, type RunState, type Signature, type Statement,
    type StatementContext, type StatementFreshness, type StatementMaterialRef, type StatementProposal,
    type StatementResultCandidate, type StatementResultKey, type StatementResultSource, type StatementSnapshot,
    type StudyInput, type StudySnapshot, type VersionRef,
} from './research-model.ts';

type Raw = Record<string, any>;

const BASE = '/api/v2';

function idKey(ref: Address) {
    return ref.id + ':' + ref.version;
}

function newKey() {
    if (typeof globalThis.crypto?.randomUUID === 'function') return crypto.randomUUID();
    return 'k-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2);
}

function mapPermissions(raw: unknown): Permissions {
    const source = isRecord(raw) ? raw : {};
    const result: Permissions = { view: false, use: false, derive: false, supplement: false };
    for (const [key, value] of Object.entries(source)) {
        if (typeof value === 'boolean') result[key] = value;
    }
    return result;
}

function mapPolicy(raw: Raw): Policy {
    const origin = isRecord(raw.origin) ? raw.origin : {};
    const from = isRecord(origin.from) ? mapAddress(origin.from) : undefined;
    return {
        id: String(raw.id ?? ''),
        version: Number(raw.version ?? 1),
        permissions: mapPermissions(raw.permissions),
        authorDid: String(raw.authorDid ?? ''),
        origin: {
            kind: (origin.kind as Policy['origin']['kind']) ?? 'author_default',
            from,
        },
        fixed: !!raw.fixed,
        fixedAt: typeof raw.fixedAt === 'string' ? raw.fixedAt : null,
    };
}

function mapRights(raw: Raw): Rights {
    return {
        permissions: mapPermissions(raw.permissions),
        basis: raw.basis === 'author' ? 'author' : 'policy',
    };
}

function mapAddress(raw: Raw): Address {
    return { id: String(raw.id), version: Number(raw.version) };
}

function mapSignature(raw: Raw): Signature {
    return {
        signerDid: String(raw.signerDid ?? ''),
        role: (raw.role as Signature['role']) ?? 'author',
        signedAt: String(raw.signedAt ?? ''),
        algorithm: String(raw.algorithm ?? 'ES256'),
        keyId: String(raw.keyId ?? ''),
        scheme: raw.scheme === 'session-attested' ? 'session-attested' : 'did:cybercore',
        payloadHash: String(raw.payloadHash ?? ''),
        signature: String(raw.signature ?? ''),
        verified: !!raw.verified,
    };
}

function mapAuthor(raw: Raw): Author {
    const from = isRecord(raw.from) ? mapAddress(raw.from) : null;
    return {
        did: String(raw.did ?? ''),
        role: raw.role === 'coauthor' ? 'coauthor' : 'author',
        since: String(raw.since ?? ''),
        firstVersion: Number(raw.firstVersion ?? 1),
        origin: raw.origin === 'inherited' ? 'inherited' : 'signature',
        from,
    };
}

function mapStatementContext(raw: Raw): StatementContext {
    const links = Array.isArray(raw.researchLinks) ? raw.researchLinks : [];
    return {
        id: String(raw.id ?? raw.statement?.id ?? ''),
        version: Number(raw.version ?? raw.statement?.version ?? 1),
        title: String(raw.title ?? ''),
        text: String(raw.text ?? ''),
        researchLinks: links.map((item: Raw) => ({
            research: isRecord(item.research) ? mapAddress(item.research) : mapAddress(item),
            title: String(item.title ?? ''),
        })),
    };
}

function mapStatementMaterialRef(raw: Raw): StatementMaterialRef {
    const material = isRecord(raw.material) ? mapAddress(raw.material) : { id: '', version: 1 };
    return {
        fragment: String(raw.fragment ?? ''),
        material,
        title: String(raw.title ?? raw.materialTitle ?? ''),
        kind: raw.kind === 'geojson' || raw.materialKind === 'geojson' ? 'geojson' : 'document',
        authors: Array.isArray(raw.authors) ? raw.authors.map(mapAuthor) : Array.isArray(raw.materialAuthors) ? raw.materialAuthors.map(mapAuthor) : [],
        authorDid: String(raw.authorDid ?? raw.materialAuthorDid ?? ''),
        signature: mapSignature(isRecord(raw.signature) ? raw.signature : isRecord(raw.materialSignature) ? raw.materialSignature : {}),
        policy: mapPolicy(isRecord(raw.policy) ? raw.policy : isRecord(raw.materialPolicy) ? raw.materialPolicy : {}),
    };
}

function mapModelExchange(raw: unknown): ModelExchange | undefined {
    if (!isRecord(raw)) return undefined;
    const messages = Array.isArray(raw.messages) ? raw.messages.filter(isRecord).map((message: Raw) => ({
        role: String(message.role ?? ''),
        content: String(message.content ?? ''),
    })) : [];
    const usage = isRecord(raw.usage) ? raw.usage : {};
    const promptTokens = Number(usage.promptTokens ?? 0) || 0;
    const completionTokens = Number(usage.completionTokens ?? 0) || 0;
    const totalTokens = Number(usage.totalTokens ?? 0) || promptTokens + completionTokens;
    const latencyRaw = isRecord(raw.latencyMs) ? raw.latencyMs : null;
    const latencyMs: Record<string, number> | undefined = latencyRaw
        ? Object.fromEntries(Object.entries(latencyRaw)
            .filter(([, value]) => typeof value === 'number')
            .map(([key, value]) => [key, Number(value)]))
        : undefined;
    return {
        provider: String(raw.provider ?? ''),
        model: String(raw.model ?? ''),
        promptVersion: String(raw.promptVersion ?? ''),
        messages,
        response: String(raw.response ?? ''),
        usage: { promptTokens, completionTokens, totalTokens },
        latencyMs: latencyMs && Object.keys(latencyMs).length ? latencyMs : undefined,
    };
}

function mapStatementSource(raw: Raw): StatementResultSource {
    const research = isRecord(raw.research) ? raw.research : {};
    const question = isRecord(raw.question) ? raw.question : {};
    const run = isRecord(raw.run) ? raw.run : {};
    const result = isRecord(raw.result) ? raw.result : {};
    const researchPolicy = mapPolicy(isRecord(research.policy) ? research.policy : {});
    const executorDid = String(run.executorDid ?? result.executorDid ?? '');
    const runExecutor = isRecord(run.executor) ? run.executor : undefined;
    const resultExecutor = isRecord(result.executor) ? result.executor : undefined;
    const executorName = String(runExecutor?.name ?? resultExecutor?.name ?? '');
    const resultExecutorDid = String(result.executorDid ?? executorDid);
    const resultExecutorName = String(resultExecutor?.name ?? (executorName || shortDid(resultExecutorDid)));
    return {
        research: {
            id: String(research.id ?? ''),
            version: Number(research.version ?? 1),
            title: String(research.title ?? ''),
            policy: researchPolicy,
        },
        question: {
            id: String(question.id ?? ''),
            version: Number(question.version ?? 1),
            text: String(question.text ?? ''),
            authors: Array.isArray(question.authors) ? question.authors.map(mapAuthor) : [],
        },
        run: {
            id: String(run.id ?? ''),
            version: Number(run.version ?? 1),
            number: Number(run.number ?? 0),
            startedAt: String(run.startedAt ?? ''),
            completedAt: typeof run.completedAt === 'string' ? run.completedAt : null,
            executorDid,
            executor: { did: executorDid, name: executorName || shortDid(executorDid) },
        },
        result: {
            id: String(result.id ?? ''),
            version: Number(result.version ?? 1),
            createdAt: String(result.createdAt ?? ''),
            executorDid: resultExecutorDid,
            executor: {
                did: resultExecutorDid,
                name: resultExecutorName,
            },
            signature: isRecord(result.signature) ? mapSignature(result.signature) : undefined,
        },
        status: (raw.status as AnswerStatus) ?? 'insufficient_data',
        confidence: Number(raw.confidence ?? 0),
        confidenceExplanation: String(raw.confidenceExplanation ?? ''),
        answer: String(raw.answer ?? ''),
        evidence: Array.isArray(raw.evidence) ? raw.evidence.map(mapStatementMaterialRef) : [],
        model: mapModelExchange(raw.model),
    };
}

function mapContent(raw: Raw): MaterialContent {
    const content = isRecord(raw.content) ? raw.content : {};
    const kind: MaterialKind = content.kind === 'geojson' ? 'geojson' : 'document';
    return {
        kind,
        title: String(content.title ?? ''),
        mediaType: String(content.mediaType ?? (kind === 'geojson' ? 'application/geo+json' : 'text/plain')),
        text: typeof content.text === 'string' ? content.text : null,
        geoJson: content.geoJson,
        sha256: typeof content.sha256 === 'string' ? content.sha256 : null,
    };
}

function mapSummary(raw: Raw) {
    return {
        questionCount: Number(raw.questionCount ?? 0),
        answeredCount: Number(raw.answeredCount ?? 0),
        averageConfidence: Number(raw.averageConfidence ?? 0),
        evidenceCount: Number(raw.evidenceCount ?? 0),
        statusCounts: isRecord(raw.statusCounts) ? raw.statusCounts as Record<string, number> : undefined,
    };
}

export function createHttpResearchApi(request: typeof fetch = globalThis.fetch.bind(globalThis)): ResearchApi {
    const rawMaterials = new Map<string, Raw>();
    const rawQuestions = new Map<string, Raw>();
    const rawStudies = new Map<string, Raw>();
    const materials = new Map<string, MaterialVersion>();
    const questions = new Map<string, ResearchQuestion>();
    const studyVersions = new Map<string, number>();
    const latestMaterialVersions = new Map<string, number>();
    const runReportAddresses = new Map<string, Address>();
    const runVersions = new Map<string, Address>();
    const reportCache = new Map<string, ResearchReport>();
    const statementCache = new Map<string, Statement>();
    const statementVersionCache = new Map<string, number>();
    // В API v2 нет избранного и архива подписанных исследований: это локальные
    // предпочтения интерфейса, не отправляемые на сервер.
    const localFlags = new Map<string, { favorite?: boolean; archived?: boolean }>();
    const templateTitles = new Map<string, string>();
    const agentNames = new Map<string, string>();
    let meCache: AgentRef | undefined;
    let namesLoaded: Promise<void> | undefined;

    function agentName(did: string) {
        return agentNames.get(did) || shortDid(did);
    }
    function agent(did: string): AgentRef {
        return { did, name: agentName(did) };
    }
    async function readAgentNames() {
        try {
            const response = await send('/api/v1/session', 'GET', undefined, {}, true);
            if (response.ok) {
                const data = await response.json().catch(() => undefined) as Raw;
                const current = isRecord(data) && isRecord(data.agent) ? data.agent : undefined;
                if (current && typeof current.id === 'string' && typeof current.name === 'string' && current.name.trim()) {
                    agentNames.set(current.id, current.name);
                }
            }
        } catch {
            // Имя текущего агента не обязательно для чтения объектов.
        }
        try {
            const response = await send('/agents');
            if (response.ok) {
                const data = await response.json().catch(() => undefined) as Raw;
                const items = isRecord(data) && Array.isArray(data.items) ? data.items : [];
                for (const item of items) {
                    if (isRecord(item) && typeof item.did === 'string'
                        && typeof item.name === 'string' && item.name.trim()) {
                        agentNames.set(item.did, item.name);
                    }
                }
            }
        } catch {
            // Справочник имён доступен только владельцу; остальным достаточно короткого DID.
        }
    }
    function ensureAgentNames() {
        namesLoaded ??= readAgentNames();
        return namesLoaded;
    }
    function refreshAgentNames() {
        namesLoaded = undefined;
        return ensureAgentNames();
    }
    function mapAuthors(raw: Raw): Author[] {
        const list = Array.isArray(raw.authors) ? raw.authors : [];
        return list.map(item => {
            const author = mapAuthor(item);
            return { ...author, name: agentName(author.did) };
        });
    }
    function mapSignatures(raw: Raw): Signature[] {
        const list = Array.isArray(raw.signatures) ? raw.signatures : [];
        return list.map(mapSignature);
    }

    async function problem(response: Response): Promise<ApiError> {
        let value: unknown;
        try { value = await response.json(); } catch { value = undefined; }
        const body = isRecord(value) ? value as Raw : {};
        let fieldErrors: Record<string, string[] | string> | undefined;
        if (isRecord(body.fieldErrors)) {
            fieldErrors = {};
            for (const [key, item] of Object.entries(body.fieldErrors)) {
                if (typeof item === 'string') fieldErrors[key] = item;
                else if (Array.isArray(item)) fieldErrors[key] = item.map(String);
            }
            if (!Object.keys(fieldErrors).length) fieldErrors = undefined;
        }
        return new ApiError(
            response.status,
            typeof body.code === 'string' ? body.code : 'http_error',
            typeof body.correlationId === 'string' ? body.correlationId : undefined,
            fieldErrors,
            typeof body.detail === 'string' ? body.detail : typeof body.title === 'string' ? body.title : undefined,
        );
    }

    async function send(path: string, method = 'GET', body?: unknown, headers: Record<string, string> = {}, fullUrl = false) {
        const url = fullUrl ? path : BASE + path;
        const response = await request(url, {
            method,
            credentials: 'same-origin',
            mode: 'same-origin',
            redirect: 'error',
            cache: 'no-store',
            body: body === undefined ? undefined : JSON.stringify(body),
            headers: {
                Accept: 'application/json, application/problem+json',
                ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}),
                ...headers,
            },
        });
        return response;
    }

    async function json<T = Raw>(path: string, method = 'GET', body?: unknown, headers: Record<string, string> = {}, fullUrl = false): Promise<{ data: T; etag?: string }> {
        if (!fullUrl && path !== '/agents' && !path.startsWith('/agents/')) await ensureAgentNames();
        const response = await send(path, method, body, headers, fullUrl);
        if (!response.ok) throw await problem(response);
        if (response.status === 204) return { data: undefined as T, etag: response.headers.get('etag') ?? undefined };
        const data = await response.json() as T;
        return { data, etag: response.headers.get('etag') ?? undefined };
    }

    async function paginate<T>(path: string, params: Record<string, string>, map: (item: Raw) => T): Promise<T[]> {
        const items: T[] = [];
        const seen = new Set<string>();
        let cursor: string | null = null;
        do {
            const query: URLSearchParams = new URLSearchParams({ ...params, ...(cursor ? { cursor } : {}) });
            const response: { data: Raw; etag?: string } = await json<Raw>(path + '?' + query.toString());
            const data: Raw = response.data;
            const pageItems: Raw[] = Array.isArray(data.items) ? data.items as Raw[] : [];
            items.push(...pageItems.map((item: Raw) => map(item)));
            cursor = typeof data.nextCursor === 'string' ? data.nextCursor : null;
            if (cursor && seen.has(cursor)) throw new ApiError(502, 'unsupported_response');
            if (cursor) seen.add(cursor);
        } while (cursor);
        return items;
    }

    function rememberRawMaterial(raw: Raw): MaterialVersion {
        const key = idKey(raw.key);
        rawMaterials.set(key, raw);
        const content = mapContent(raw);
        const previous = materials.get(key);
        const authors = mapAuthors(raw);
        const author = authors[0] ? agent(authors[0].did) : agent(String(raw.homeDid ?? ''));
        const version = Number(raw.key.version);
        const latest = Math.max(latestMaterialVersions.get(raw.key.id) ?? 0, version);
        latestMaterialVersions.set(raw.key.id, latest);
        const mapped: MaterialVersion = {
            id: String(raw.key.id),
            version,
            latestVersion: latest,
            homeDid: String(raw.homeDid ?? ''),
            name: content.title,
            kind: content.kind,
            mediaType: content.mediaType,
            text: content.text,
            geoJson: content.geoJson,
            sha256: content.sha256,
            indexStatus: previous?.indexStatus,
            createdAt: String(raw.createdAt ?? ''),
            author,
            authors,
            editorDid: raw.editorDid ?? null,
            signatures: mapSignatures(raw),
            policy: mapPolicy(raw.policy ?? {}),
            rights: mapRights(raw.rights ?? {}),
            status: raw.status === 'draft' ? 'draft' : 'signed',
            etag: raw.etag ?? undefined,
            previous: isRecord(raw.previous) ? mapAddress(raw.previous) : null,
            derivedFrom: isRecord(raw.derivedFrom) ? mapAddress(raw.derivedFrom) : null,
            hasGeometry: content.kind === 'geojson' && content.geoJson !== null && content.geoJson !== undefined,
            excerpt: content.kind === 'document' && content.text ? content.text.slice(0, 180) : undefined,
        };
        materials.set(key, mapped);
        return mapped;
    }

    async function getRawMaterial(ref: Address): Promise<Raw> {
        const key = idKey(ref);
        const cached = rawMaterials.get(key);
        if (cached) return cached;
        const { data } = await json<Raw>('/materials/' + encodeURIComponent(ref.id) + '/' + ref.version);
        rawMaterials.set(key, data);
        rememberRawMaterial(data);
        return data;
    }
    async function getMaterial(ref: Address): Promise<MaterialVersion> {
        const key = idKey(ref);
        if (materials.has(key)) return materials.get(key)!;
        await getRawMaterial(ref);
        return materials.get(key)!;
    }

    function rememberRawQuestion(raw: Raw): ResearchQuestion {
        const key = idKey(raw.key);
        rawQuestions.set(key, raw);
        const content = (isRecord(raw.content) ? raw.content : {}) as Raw;
        const materialRefs: Address[] = Array.isArray(content.materials) ? content.materials.map(mapAddress) : [];
        const materialList = materialRefs.map(ref => materials.get(idKey(ref))).filter((item): item is MaterialVersion => !!item);
        const mapped: ResearchQuestion = {
            id: String(raw.key.id),
            version: Number(raw.key.version),
            homeDid: String(raw.homeDid ?? ''),
            text: String(content.text ?? ''),
            materials: materialList,
            statements: Array.isArray(content.statements) ? content.statements.map(mapStatementContext) : [],
            authors: mapAuthors(raw),
            editorDid: raw.editorDid ?? null,
            signatures: mapSignatures(raw),
            policy: mapPolicy(raw.policy ?? {}),
            rights: mapRights(raw.rights ?? {}),
            status: raw.status === 'draft' ? 'draft' : 'signed',
            previous: isRecord(raw.previous) ? mapAddress(raw.previous) : null,
            derivedFrom: isRecord(raw.derivedFrom) ? mapAddress(raw.derivedFrom) : null,
            etag: raw.etag ?? undefined,
            origin: questions.get(key)?.origin,
        };
        questions.set(key, mapped);
        return mapped;
    }
    async function getRawQuestion(ref: Address): Promise<Raw> {
        const key = idKey(ref);
        const cached = rawQuestions.get(key);
        if (cached) return cached;
        const { data } = await json<Raw>('/questions/' + encodeURIComponent(ref.id) + '/' + ref.version);
        rawQuestions.set(key, data);
        return data;
    }
    async function getQuestion(ref: Address): Promise<ResearchQuestion> {
        const key = idKey(ref);
        const raw = await getRawQuestion(ref);
        const content = (isRecord(raw.content) ? raw.content : {}) as Raw;
        const materialRefs: Address[] = Array.isArray(content.materials) ? content.materials.map(mapAddress) : [];
        await Promise.all(materialRefs.map(refItem => getMaterial(refItem)));
        if (questions.has(key)) {
            const existing = questions.get(key)!;
            existing.materials = materialRefs.map(refItem => materials.get(idKey(refItem))!).filter(Boolean);
            return existing;
        }
        return rememberRawQuestion(raw);
    }

    function mapStudySummary(raw: Raw, origin: ResearchStudy['origin'] = { kind: 'empty' }): ResearchStudy {
        const content = (isRecord(raw.content) ? raw.content : {}) as Raw;
        const questionRefs: Address[] = Array.isArray(content.questions) ? content.questions.map(mapAddress) : [];
        const homeDid = String(raw.homeDid ?? '');
        const flags = localFlags.get(String(raw.key.id));
        const policy = mapPolicy(raw.policy ?? {});
        const rights = mapRights(raw.rights ?? {});
        const authors = mapAuthors(raw);
        const additionalFields = isRecord(content.additionalFields) ? { ...content.additionalFields } : undefined;
        const extraFields: Record<string, string | number | boolean | null> = {};
        const extraSchema: NonNullable<ResearchStudy['extraSchema']> = [];
        if (additionalFields) {
            for (const [key, value] of Object.entries(additionalFields)) {
                if (value === null || ['string', 'number', 'boolean'].includes(typeof value)) {
                    extraFields[key] = value as string | number | boolean | null;
                    extraSchema.push({
                        id: key, label: key,
                        kind: typeof value === 'boolean' ? 'boolean' : typeof value === 'number' ? 'number' : 'text',
                    });
                }
            }
        }
        return {
            id: String(raw.key.id),
            version: Number(raw.key.version),
            title: String(content.title ?? ''),
            questions: questionRefs.map(ref => ({
                ...ref, homeDid, text: '', materials: [], authors: [], editorDid: null,
                signatures: [], policy, rights, status: 'signed' as const, previous: null,
                derivedFrom: null, etag: undefined,
            })),
            policy, rights, authors,
            editorDid: raw.editorDid ?? null,
            signatures: mapSignatures(raw),
            status: raw.status === 'draft' ? 'draft' : 'signed',
            createdAt: String(raw.createdAt ?? ''),
            updatedAt: String(raw.updatedAt ?? ''),
            previous: isRecord(raw.previous) ? mapAddress(raw.previous) : null,
            derivedFrom: isRecord(raw.derivedFrom) ? mapAddress(raw.derivedFrom) : null,
            links: Array.isArray(raw.links) ? raw.links.map(mapAddress) : [],
            etag: raw.etag ?? undefined,
            homeDid,
            owner: agent(homeDid),
            owned: rights.basis === 'author' || (!!meCache && homeDid === meCache.did),
            favorite: flags?.favorite ?? false,
            archived: flags?.archived ?? false,
            latestSuccessfulRunId: null,
            additionalFields,
            extraFields: extraSchema.length ? extraFields : undefined,
            extraSchema: extraSchema.length ? extraSchema : undefined,
            origin,
        };
    }

    async function hydrateStudy(raw: Raw, origin?: ResearchStudy['origin']): Promise<StudySnapshot> {
        const content = (isRecord(raw.content) ? raw.content : {}) as Raw;
        const questionRefs: Address[] = Array.isArray(content.questions) ? content.questions.map(mapAddress) : [];
        const resolvedQuestions = await Promise.all(questionRefs.map(ref => getQuestion(ref)));
        const base = mapStudySummary(raw, origin ?? { kind: isRecord(raw.derivedFrom) ? 'copy' : 'empty' });
        base.questions = resolvedQuestions;
        const key = idKey(raw.key);
        rawStudies.set(key, raw);
        studyVersions.set(base.id, base.version);
        const etag = raw.etag || ('"' + base.version + '"');
        return { data: base, etag };
    }

    function mapRunRaw(raw: Raw, fallbackNumber?: number): ResearchRun {
        const content = (isRecord(raw.content) ? raw.content : {}) as Raw;
        const questionsRaw = Array.isArray(content.questions) ? content.questions : [];
        const snapshotQuestions: RunQuestionSnapshot[] = questionsRaw.map((item: Raw) => {
            const authors = mapAuthors(item);
            return {
                id: String(item.question?.id ?? ''),
                version: Number(item.question?.version ?? 1),
                position: Number(item.position ?? 0),
                text: String(item.text ?? ''),
                authors,
                policy: mapPolicy(item.policy ?? {}),
                statements: Array.isArray(item.statements) ? item.statements.map(mapStatementContext) : undefined,
                materials: (Array.isArray(item.materials) ? item.materials : []).map((material: Raw) => ({
                    id: String(material.material?.id ?? ''),
                    version: Number(material.material?.version ?? 1),
                    title: String(material.title ?? ''),
                    kind: material.kind === 'geojson' ? 'geojson' as const : 'document' as const,
                    authors: mapAuthors(material),
                    policy: mapPolicy(material.policy ?? {}),
                    payloadHash: String(material.payloadHash ?? ''),
                })),
            };
        });
        const state: RunState = ['queued', 'running', 'succeeded', 'failed'].includes(content.state)
            ? content.state : 'failed';
        const startedAt = String(content.startedAt ?? raw.createdAt ?? '');
        const completedAt = typeof content.completedAt === 'string' ? content.completedAt : null;
        const executorDid = String(content.executorDid ?? raw.homeDid ?? '');
        const report = isRecord(content.report) ? mapAddress(content.report) : null;
        const runId = String(raw.key.id);
        const version = Number(raw.key.version);
        const number = fallbackNumber ?? 0;
        const signatures = mapSignatures(raw);
        const signature = [...signatures].reverse().find(item => item.role === 'author' || item.role === 'coauthor') ?? signatures[signatures.length - 1];
        const result: ResearchRun = {
            id: runId, version, number,
            researchId: String(content.research?.id ?? ''),
            researchVersion: Number(content.research?.version ?? 1),
            state, startedAt, completedAt, createdAt: startedAt, updatedAt: completedAt ?? startedAt,
            executor: agent(executorDid), executorDid,
            signature,
            progress: state === 'succeeded' ? { step: 'Готово', completed: 4, total: 4 }
                : state === 'failed' ? { step: 'Ошибка', completed: 2, total: 4 }
                : state === 'running' ? { step: 'Подготовка ответа', completed: 2, total: 4 }
                : { step: 'В очереди', completed: 0, total: 4 },
            failure: typeof content.failure === 'string' ? content.failure : null,
            report, reportId: report?.id ?? null,
            previousSuccessfulRunId: null,
            snapshot: {
                title: String(content.researchTitle ?? ''),
                researchAuthors: mapAuthors({ authors: content.researchAuthors }),
                researchPolicy: content.researchPolicy ? mapPolicy(content.researchPolicy) : undefined,
                questions: snapshotQuestions,
                materialCount: snapshotQuestions.reduce((sum, question) => sum + question.materials.length, 0),
            },
            etag: raw.etag ?? undefined,
        };
        runVersions.set(result.id, { id: runId, version });
        if (report) runReportAddresses.set(result.id, report);
        return result;
    }

    function mapHistoryRun(item: Raw, number: number): ResearchRun {
        const run = mapAddress(item.run);
        const executorDid = String(item.executorDid ?? '');
        const report = isRecord(item.report) ? mapAddress(item.report) : null;
        const state: RunState = ['queued', 'running', 'succeeded', 'failed'].includes(item.state) ? item.state : 'failed';
        const startedAt = String(item.startedAt ?? '');
        const completedAt = typeof item.completedAt === 'string' ? item.completedAt : null;
        const research = mapAddress(item.research);
        const result: ResearchRun = {
            id: run.id, version: run.version, number,
            researchId: research.id, researchVersion: research.version,
            state, startedAt, completedAt, createdAt: startedAt, updatedAt: completedAt ?? startedAt,
            executor: agent(executorDid), executorDid,
            progress: state === 'succeeded' ? { step: 'Готово', completed: 4, total: 4 }
                : state === 'failed' ? { step: 'Ошибка', completed: 2, total: 4 }
                : state === 'running' ? { step: 'В работе', completed: 2, total: 4 }
                : { step: 'В очереди', completed: 0, total: 4 },
            failure: typeof item.failure === 'string' ? item.failure : null,
            report, reportId: report?.id ?? null,
            previousSuccessfulRunId: null,
            snapshot: { title: '', questions: [], materialCount: 0 },
            etag: undefined,
        };
        runVersions.set(result.id, run);
        if (report) runReportAddresses.set(result.id, report);
        return result;
    }

    function mapReportRaw(raw: Raw, summaryRaw?: Raw): ResearchReport {
        const content = (isRecord(raw.content) ? raw.content : {}) as Raw;
        const answersRaw = Array.isArray(content.answers) ? content.answers : [];
        const answers: ReportAnswer[] = answersRaw.map((item: Raw) => ({
            question: mapAddress(item.question ?? {}),
            position: Number(item.position ?? 0),
            questionText: String(item.questionText ?? ''),
            authors: mapAuthors(item),
            status: (item.status as AnswerStatus) ?? 'insufficient_data',
            confidence: Number(item.confidence ?? 0),
            confidenceExplanation: String(item.confidenceExplanation ?? ''),
            answer: String(item.answer ?? ''),
            model: mapModelExchange(item.model),
            evidence: (Array.isArray(item.evidence) ? item.evidence : []).map((evidence: Raw): ReportEvidence => ({
                fragment: String(evidence.fragment ?? ''),
                material: mapAddress(evidence.material ?? {}),
                materialTitle: String(evidence.materialTitle ?? ''),
                materialKind: evidence.materialKind === 'geojson' ? 'geojson' : 'document',
                materialAuthorDid: String(evidence.materialAuthorDid ?? ''),
                materialAuthors: mapAuthors({ authors: evidence.materialAuthors }),
                materialSignature: mapSignature(evidence.materialSignature ?? {}),
            })),
        }));
        const computedSummary = {
            questionCount: answers.length,
            answeredCount: answers.filter(answer => answer.status === 'answered').length,
            averageConfidence: answers.length
                ? answers.reduce((sum, answer) => sum + answer.confidence, 0) / answers.length : 0,
            evidenceCount: answers.reduce((sum, answer) => sum + answer.evidence.length, 0),
        };
        const summary = summaryRaw ? mapSummary(summaryRaw)
            : isRecord(raw.summary) ? mapSummary(raw.summary) : computedSummary;
        const run = mapAddress(content.run ?? {});
        const research = mapAddress(content.research ?? {});
        const executorDid = String(content.executorDid ?? raw.homeDid ?? '');
        const signatures = mapSignatures(raw);
        const signature = [...signatures].reverse().find(item => item.role === 'author' || item.role === 'coauthor') ?? signatures[signatures.length - 1];
        const result: ResearchReport = {
            id: String(raw.key.id), version: Number(raw.key.version), homeDid: String(raw.homeDid ?? ''),
            runId: run.id, run,
            researchId: research.id, research,
            researchTitle: String(content.researchTitle ?? ''),
            researchVersion: research.version,
            runNumber: 0, createdAt: String(raw.createdAt ?? ''),
            executor: agent(executorDid), executorDid,
            signature: signature ?? {
                signerDid: executorDid, role: 'author', signedAt: String(raw.createdAt ?? ''),
                algorithm: 'ES256', keyId: '', scheme: 'session-attested', payloadHash: '',
                signature: '', verified: false,
            },
            researchAuthors: [],
            summary,
            answers,
            etag: raw.etag ?? undefined,
        };
        return result;
    }

    function rememberReport(raw: Raw, summaryRaw?: Raw): ResearchReport {
        const report = mapReportRaw(raw, summaryRaw);
        const runNumber = runCacheNumbers.get(report.runId);
        if (runNumber) report.runNumber = runNumber;
        reportCache.set(report.runId, report);
        reportCache.set(report.id + ':' + report.version, report);
        return report;
    }

    function mapStatementRaw(raw: Raw): Statement {
        const content = isRecord(raw.content) ? raw.content : {};
        const key = isRecord(raw.key) ? raw.key : { id: raw.id, version: raw.version ?? 1 };
        const sourceResults = Array.isArray(content.results) ? content.results : Array.isArray(raw.results) ? raw.results : [];
        const id = String(key.id ?? raw.id ?? '');
        const version = Number(key.version ?? raw.version ?? 1);
        const homeDid = String(raw.homeDid ?? '');
        const authors = mapAuthors(raw);
        const names = new Map(authors.map(author => [author.did, author.name ?? '']));
        const results = sourceResults.map((item: Raw) => {
            const mapped = mapStatementSource(item);
            mapped.question.authors = mapped.question.authors.map(author => ({
                ...author,
                name: author.name || names.get(author.did) || agentName(author.did),
            }));
            mapped.evidence = mapped.evidence.map(evidence => ({
                ...evidence,
                authors: evidence.authors.map(author => ({
                    ...author,
                    name: author.name || names.get(author.did) || agentName(author.did),
                })),
                authorDid: evidence.authorDid || evidence.authors[0]?.did || '',
                signature: evidence.signature.signerDid
                    ? evidence.signature
                    : {
                        signerDid: evidence.authorDid || evidence.authors[0]?.did || '',
                        role: 'author', signedAt: '',
                        algorithm: 'ES256', keyId: '', scheme: 'did:cybercore',
                        payloadHash: '', signature: '', verified: false,
                    },
            }));
            mapped.run.executor = { did: mapped.run.executorDid, name: mapped.run.executor.name || agentName(mapped.run.executorDid) };
            mapped.result.executor = { did: mapped.result.executorDid, name: mapped.result.executor.name || agentName(mapped.result.executorDid) };
            mapped.research.title = mapped.research.title || String(item.researchTitle ?? '');
            return mapped;
        });
        return {
            id,
            version,
            homeDid,
            title: String(content.title ?? raw.title ?? ''),
            text: String(content.text ?? raw.text ?? ''),
            results,
            authors,
            editorDid: raw.editorDid ?? null,
            signatures: mapSignatures(raw),
            policy: mapPolicy(raw.policy ?? {}),
            rights: mapRights(raw.rights ?? {}),
            status: raw.status === 'draft' ? 'draft' : 'signed',
            createdAt: String(raw.createdAt ?? ''),
            updatedAt: typeof raw.updatedAt === 'string' ? raw.updatedAt : undefined,
            previous: isRecord(raw.previous) ? mapAddress(raw.previous) : null,
            derivedFrom: isRecord(raw.derivedFrom) ? mapAddress(raw.derivedFrom) : null,
            etag: raw.etag ?? undefined,
        };
    }

    function rememberStatement(raw: Raw, headerEtag?: string): Statement {
        const mapped = mapStatementRaw(raw);
        if (headerEtag && !mapped.etag) mapped.etag = headerEtag;
        statementCache.set(idKey(mapped), mapped);
        statementVersionCache.set(mapped.id, Math.max(statementVersionCache.get(mapped.id) ?? 0, mapped.version));
        return mapped;
    }

    async function getRawStatement(ref: Address): Promise<Raw> {
        const { data } = await json<Raw>('/statements/' + encodeURIComponent(ref.id) + '/' + ref.version);
        return data;
    }

    async function resolveStatementAddress(ref: Address | string): Promise<Address> {
        if (typeof ref !== 'string') return { id: ref.id, version: ref.version };
        const [rawId, rawVersion] = ref.split(':');
        if (rawVersion) return { id: rawId, version: Number(rawVersion) };
        const known = statementVersionCache.get(rawId);
        if (known) return { id: rawId, version: known };
        const listItems = await listStatements();
        const found = listItems.find(item => item.id === rawId);
        if (!found) throw new ApiError(404, 'not_found');
        return { id: found.id, version: found.version };
    }

    async function listStatements(): Promise<Statement[]> {
        return paginate('/statements', { scope: 'accessible', limit: '100' }, item => {
            const mapped = mapStatementRaw(item);
            statementCache.set(idKey(mapped), mapped);
            statementVersionCache.set(mapped.id, Math.max(statementVersionCache.get(mapped.id) ?? 0, mapped.version));
            return mapped;
        });
    }

    async function statementFreshnessFor(statement: Statement): Promise<StatementFreshness> {
        let studies: ResearchStudy[] = [];
        try { studies = await list(); } catch { studies = []; }
        return computeStatementFreshness(statement, studies.map(study => ({
            id: study.id,
            version: study.version,
            title: study.title,
            view: study.rights?.permissions?.view !== false,
        })));
    }

    async function statementSnapshotFor(statement: Statement): Promise<StatementSnapshot> {
        return {
            data: cloneStatement(statement),
            etag: statement.etag || ('"' + statement.version + '"'),
            freshness: await statementFreshnessFor(statement),
        };
    }

    async function materialPoliciesFor(report: ResearchReport): Promise<Record<string, Policy>> {
        const refs = new Map<string, Address>();
        for (const answer of report.answers) {
            for (const evidence of answer.evidence) {
                refs.set(idKey(evidence.material), evidence.material);
            }
        }
        const policies: Record<string, Policy> = {};
        for (const [key, ref] of refs) {
            try {
                const material = await getMaterial(ref);
                policies[key] = clonePolicy(material.policy);
            } catch { /* материал может быть скрыт политикой */ }
        }
        return policies;
    }

    async function statementSourcesForReport(
        report: ResearchReport,
        answers: ReportAnswer[],
        run?: ResearchRun,
    ): Promise<StatementResultSource[]> {
        let study: ResearchStudy | undefined;
        try { study = (await api.get(report.researchId)).data; } catch { study = undefined; }
        if (study && study.rights?.permissions?.view === false) throw new ApiError(404, 'not_found');
        const materialPolicies = await materialPoliciesFor(report);
        return answers.map(answer => {
            const source = statementSourceFromReport(report, answer, {
                researchPolicy: study?.policy,
                run,
                materialPolicies,
            });
            source.question.authors = source.question.authors.map(author => ({
                ...author,
                name: author.name || agentName(author.did),
            }));
            return source;
        });
    }

    const runCacheNumbers = new Map<string, number>();

    async function getRawRun(ref: Address): Promise<Raw> {
        const { data } = await json<Raw>('/runs/' + encodeURIComponent(ref.id) + '/' + ref.version);
        return data;
    }
    async function getRawReport(ref: Address): Promise<{ report: Raw; summary?: Raw }> {
        const { data } = await json<Raw>('/reports/' + encodeURIComponent(ref.id) + '/' + ref.version);
        const report = isRecord(data.report) ? data.report as Raw : data;
        return { report, summary: isRecord(data.summary) ? data.summary as Raw : undefined };
    }
    async function getReportByAddress(addr: Address): Promise<ResearchReport> {
        const key = idKey(addr);
        const cached = reportCache.get(key);
        if (cached) return cached;
        const { report, summary } = await getRawReport(addr);
        const mapped = rememberReport(report, summary);
        if (!mapped.researchAuthors.length && mapped.research.id) {
            try {
                const researchRaw = await json<Raw>('/research/' + encodeURIComponent(mapped.research.id) + '/' + mapped.research.version);
                mapped.researchAuthors = mapAuthors(researchRaw.data);
            } catch { /* авторы исследования недоступны, отчёт всё равно показываем */ }
        }
        return mapped;
    }

    async function resolveStudyVersion(id: string): Promise<number> {
        const cached = studyVersions.get(id);
        if (cached) return cached;
        const available = await list();
        const found = available.find(study => study.id === id);
        if (!found) throw new ApiError(404, 'not_found');
        return found.version;
    }

    async function list(): Promise<ResearchStudy[]> {
        return paginate('/research', { scope: 'accessible', limit: '100' }, item => {
            const summary = mapStudySummary(item);
            studyVersions.set(summary.id, summary.version);
            rawStudies.set(idKey({ id: summary.id, version: summary.version }), item);
            return summary;
        });
    }

    async function save(id: string, input: StudyInput, etag: string): Promise<StudySnapshot> {
        const researchId = id;
        let researchVersion = input.version;
        let researchRaw = rawStudies.get(idKey({ id, version: researchVersion }));
        let researchEtag = etag;
        if (!researchRaw) {
            const response = await json<Raw>('/research/' + encodeURIComponent(id) + '/' + researchVersion);
            researchRaw = response.data;
            researchEtag = response.etag || researchRaw.etag || etag;
        }
        if (researchEtag !== etag) throw new ApiError(412, 'version_conflict');
        const currentContent = (isRecord(researchRaw.content) ? researchRaw.content : {}) as Raw;
        const currentQuestionRefs: Address[] = Array.isArray(currentContent.questions)
            ? currentContent.questions.map(mapAddress) : [];
        const currentResearchPolicy = mapPolicy(researchRaw.policy ?? {});
        const currentTitle = String(currentContent.title ?? '');

        const hadQuestion = new Set(currentQuestionRefs.map(ref => ref.id));
        let desiredAddresses: Address[] = currentQuestionRefs.map(ref => ({ ...ref }));

        async function updateResearchRaw(response: Raw, responseEtag?: string) {
            researchRaw = response;
            researchVersion = Number(response.key.version);
            researchEtag = responseEtag || response.etag || ('"' + researchVersion + '"');
            rawStudies.set(idKey({ id: researchId, version: researchVersion }), response);
            studyVersions.set(researchId, researchVersion);
            const content = (isRecord(response.content) ? response.content : {}) as Raw;
            desiredAddresses = Array.isArray(content.questions) ? content.questions.map(mapAddress) : desiredAddresses;
        }

        async function applyQuestionEdits(source: ResearchQuestion): Promise<Address | null> {
            if (!hadQuestion.has(source.id)) return null;
            const oldRaw = await getRawQuestion({ id: source.id, version: source.version }).catch(async () => {
                return undefined;
            });
            if (oldRaw) {
                const rawRefs = isRecord(oldRaw.content) && Array.isArray(oldRaw.content.materials)
                    ? oldRaw.content.materials.map(mapAddress) : [];
                await Promise.all(rawRefs.map(ref => getMaterial(ref).catch(() => undefined)));
            }
            const oldKey = idKey({ id: source.id, version: source.version });
            const old = oldRaw ? rememberRawQuestion(oldRaw) : questions.get(oldKey);
            if (!old) throw new ApiError(404, 'not_found');
            const oldRefs = old.materials.map(material => ({ id: material.id, version: material.version }));
            const newRefs = source.materials.map(material => ({ id: material.id, version: material.version }));
            let currentAddr: Address = { id: source.id, version: source.version };
            let currentRaw = rawQuestions.get(idKey(currentAddr)) ?? oldRaw;
            let currentEtag = source.etag || old.etag || (currentRaw?.etag as string | undefined);
            if (!currentEtag) {
                const fetched = await json<Raw>('/questions/' + encodeURIComponent(source.id) + '/' + source.version);
                currentRaw = fetched.data;
                currentEtag = fetched.etag || currentRaw.etag;
            }
            async function saveQuestionResponse(response: Raw, headerEtag?: string) {
                rawQuestions.set(idKey(response.key), response);
                await Promise.all((isRecord(response.content) && Array.isArray(response.content.materials)
                    ? response.content.materials.map(mapAddress) : []).map(ref => getMaterial(ref).catch(() => undefined)));
                rememberRawQuestion(response);
                currentAddr = { id: String(response.key.id), version: Number(response.key.version) };
                currentRaw = response;
                currentEtag = headerEtag || response.etag || currentEtag;
            }
            const oldStatements = (old.statements ?? []).map(cloneStatementContext);
            const newStatements = (source.statements ?? []).map(cloneStatementContext);
            const textChanged = old.text !== source.text;
            const statementsChanged = JSON.stringify(oldStatements) !== JSON.stringify(newStatements);
            if (textChanged || statementsChanged) {
                const payload: Raw = {};
                if (textChanged) payload.text = source.text;
                if (statementsChanged) payload.statements = newStatements;
                const response = await json<Raw>('/questions/' + encodeURIComponent(currentAddr.id) + '/' + currentAddr.version,
                    'PUT', payload, { 'If-Match': currentEtag! });
                await saveQuestionResponse(response.data, response.etag);
            }
            const sameIds = oldRefs.length === newRefs.length
                && oldRefs.every((ref, index) => ref.id === newRefs[index].id && ref.version === newRefs[index].version);
            if (!sameIds) {
                const oldById = new Map(oldRefs.map(ref => [ref.id, ref]));
                const newById = new Map(newRefs.map(ref => [ref.id, ref]));
                for (const ref of oldRefs) {
                    if (!newById.has(ref.id)) {
                        const response = await json<Raw>('/questions/' + encodeURIComponent(currentAddr.id) + '/' + currentAddr.version
                            + '/materials/' + encodeURIComponent(ref.id), 'DELETE', undefined, { 'If-Match': currentEtag! });
                        await saveQuestionResponse(response.data, response.etag);
                    }
                }
                for (const ref of newRefs) {
                    const previous = oldById.get(ref.id);
                    if (!previous) {
                        const response = await json<Raw>('/questions/' + encodeURIComponent(currentAddr.id) + '/' + currentAddr.version
                            + '/materials', 'POST', { material: ref }, { 'If-Match': currentEtag! });
                        await saveQuestionResponse(response.data, response.etag);
                    } else if (previous.version !== ref.version) {
                        const response = await json<Raw>('/questions/' + encodeURIComponent(currentAddr.id) + '/' + currentAddr.version
                            + '/materials/' + encodeURIComponent(ref.id), 'PUT', { material: ref }, { 'If-Match': currentEtag! });
                        await saveQuestionResponse(response.data, response.etag);
                    }
                }
            }
            return currentAddr;
        }

        // Сначала изменяем уже существующие вопросы и материалы.
        const updatedAddresses = new Map<string, Address>();
        for (const question of input.questions) {
            if (hadQuestion.has(question.id)) {
                const addr = await applyQuestionEdits(question);
                if (addr) updatedAddresses.set(question.id, addr);
            }
        }

        // Добавляем новые вопросы: ссылку из окружения или новый подписанный вопрос.
        for (const question of input.questions) {
            if (hadQuestion.has(question.id)) continue;
            if (question.origin?.sourceQuestionId && question.origin.sourceVersion) {
                const response = await json<Raw>('/research/' + encodeURIComponent(researchId) + '/' + researchVersion + '/questions/link',
                    'POST', { question: { id: question.origin.sourceQuestionId, version: question.origin.sourceVersion } },
                    { 'If-Match': researchEtag });
                await updateResearchRaw(response.data, response.etag);
                const linkedRef = { id: question.origin.sourceQuestionId, version: question.origin.sourceVersion };
                const rawQuestion = await getRawQuestion(linkedRef).catch(() => undefined);
                if (rawQuestion) rememberRawQuestion(rawQuestion);
                updatedAddresses.set(question.id, linkedRef);
            } else {
                const payload: Raw = {
                    text: question.text,
                    materials: question.materials.map(material => ({ id: material.id, version: material.version })),
                };
                if (question.statements?.length) payload.statements = question.statements.map(cloneStatementContext);
                const explicitPolicy = question.policy.origin.kind === 'author_explicit'
                    || JSON.stringify(question.policy.permissions) !== JSON.stringify(currentResearchPolicy.permissions);
                if (explicitPolicy) payload.policy = { permissions: question.policy.permissions };
                const response = await json<Raw>('/research/' + encodeURIComponent(researchId) + '/' + researchVersion + '/questions',
                    'POST', payload, { 'If-Match': researchEtag, 'Idempotency-Key': newKey() });
                const result = isRecord(response.data) ? response.data as Raw : {};
                if (isRecord(result.question)) {
                    const questionRaw = result.question as Raw;
                    rawQuestions.set(idKey(questionRaw.key), questionRaw);
                    const refs = isRecord(questionRaw.content) && Array.isArray(questionRaw.content.materials)
                        ? questionRaw.content.materials.map(mapAddress) : [];
                    await Promise.all(refs.map(ref => getMaterial(ref).catch(() => undefined)));
                    rememberRawQuestion(questionRaw);
                    updatedAddresses.set(question.id, mapAddress(questionRaw.key));
                }
                if (isRecord(result.research)) await updateResearchRaw(result.research, response.etag);
            }
        }

        // Важно: операции вопросов выше не меняют research; собираем итоговый состав и порядок.
        const desired: Address[] = [];
        for (const question of input.questions) {
            const updated = updatedAddresses.get(question.id);
            if (updated) desired.push(updated);
            else if (hadQuestion.has(question.id)) desired.push({ id: question.id, version: question.version });
        }
        // Если исследование уже обновлено добавлением вопросов, сохраняем порядок из input.
        const researchContentNow = (isRecord(researchRaw.content) ? researchRaw.content : {}) as Raw;
        const currentAfterAdd: Address[] = Array.isArray(researchContentNow.questions)
            ? researchContentNow.questions.map(mapAddress) : desiredAddresses;
        const currentAfterAddById = new Map(currentAfterAdd.map(ref => [ref.id, ref]));
        const finalAddresses = input.questions.map(question => {
            const updated = updatedAddresses.get(question.id);
            if (updated) return updated;
            if (question.origin?.sourceQuestionId && question.origin.sourceVersion) {
                return { id: question.origin.sourceQuestionId, version: question.origin.sourceVersion };
            }
            return currentAfterAddById.get(question.id) ?? { id: question.id, version: question.version };
        });

        const oldTitle = String(researchContentNow.title ?? currentTitle);
        const oldAdditional = researchContentNow.additionalFields;
        const newAdditional = input.extraFields ?? {};
        const titleChanged = oldTitle !== input.title;
        const compositionChanged = finalAddresses.length !== currentAfterAdd.length
            || finalAddresses.some((ref, index) => {
                const current = currentAfterAdd[index];
                return !current || current.id !== ref.id || current.version !== ref.version;
            });
        const extraChanged = JSON.stringify(oldAdditional ?? {}) !== JSON.stringify(newAdditional);
        if (titleChanged || compositionChanged || extraChanged) {
            const payload: Raw = {};
            if (titleChanged) payload.title = input.title;
            if (compositionChanged || finalAddresses.length !== currentAfterAdd.length) payload.questions = finalAddresses;
            if (extraChanged) {
                if (Object.keys(newAdditional).length) payload.additionalFields = newAdditional;
                else payload.clearAdditionalFields = true;
            }
            const response = await json<Raw>('/research/' + encodeURIComponent(researchId) + '/' + researchVersion,
                'PUT', payload, { 'If-Match': researchEtag });
            await updateResearchRaw(response.data, response.etag);
        }
        // Если research не менялся, но обновились версии вопросов, ссылки всё равно нужно зафиксировать.
        if (!titleChanged && !compositionChanged && !extraChanged) {
            const refsNeedUpdate = finalAddresses.some((ref, index) => {
                const current = currentAfterAdd[index];
                return current && (current.id !== ref.id || current.version !== ref.version);
            });
            if (refsNeedUpdate) {
                const response = await json<Raw>('/research/' + encodeURIComponent(researchId) + '/' + researchVersion,
                    'PUT', { questions: finalAddresses }, { 'If-Match': researchEtag });
                await updateResearchRaw(response.data, response.etag);
            }
        }
        // Проверяем необходимость обновить ссылки даже когда заголовок менялся.
        const nowContent = (isRecord(researchRaw.content) ? researchRaw.content : {}) as Raw;
        const nowRefs: Address[] = Array.isArray(nowContent.questions) ? nowContent.questions.map(mapAddress) : [];
        const refsStillDifferent = finalAddresses.length !== nowRefs.length
            || finalAddresses.some((ref, index) => ref.id !== nowRefs[index].id || ref.version !== nowRefs[index].version);
        if (refsStillDifferent) {
            const response = await json<Raw>('/research/' + encodeURIComponent(researchId) + '/' + researchVersion,
                'PUT', { questions: finalAddresses }, { 'If-Match': researchEtag });
            await updateResearchRaw(response.data, response.etag);
        }
        return hydrateStudy(researchRaw);
    }

    const api: ResearchApi = {
        async currentAgent() {
            if (meCache) return meCache;
            const { data } = await json<Raw>('/api/auth/me', 'GET', undefined, {}, true);
            const did = String(data.subject ?? '');
            const explicit = typeof data.name === 'string' ? data.name.trim() : '';
            if (explicit) agentNames.set(did, explicit);
            else await refreshAgentNames();
            meCache = { did, name: agentName(did) };
            return meCache;
        },
        list,
        async get(id) {
            const version = await resolveStudyVersion(id);
            const response = await json<Raw>('/research/' + encodeURIComponent(id) + '/' + version);
            return hydrateStudy(response.data);
        },
        async create(input: CreateStudyInput) {
            const payload: Raw = input.kind === 'empty'
                ? { mode: 'empty', ...(input.title ? { title: input.title } : {}) }
                : input.kind === 'template'
                    ? { mode: 'template', template: { id: input.id, version: input.version } }
                    : { mode: 'copy', sourceResearch: { id: input.id, version: input.version } };
            const response = await json<Raw>('/research/start', 'POST', payload, { 'Idempotency-Key': newKey() });
            const result = response.data;
            const researchRaw = result.research as Raw;
            if (isRecord(result.question)) {
                const questionRaw = result.question as Raw;
                rawQuestions.set(idKey(questionRaw.key), questionRaw);
                const refs = isRecord(questionRaw.content) && Array.isArray(questionRaw.content.materials)
                    ? questionRaw.content.materials.map(mapAddress) : [];
                await Promise.all(refs.map(ref => getMaterial(ref).catch(() => undefined)));
                rememberRawQuestion(questionRaw);
            }
            const origin: ResearchStudy['origin'] = input.kind === 'template'
                ? { kind: 'template', source: { type: 'template', id: input.id, version: input.version, title: templateTitles.get(input.id) ?? '' } }
                : input.kind === 'copy'
                    ? { kind: 'copy', source: { type: 'research', id: input.id, version: input.version, title: studiesTitle.get(input.id) ?? '' } }
                    : { kind: 'empty' };
            const snapshot = await hydrateStudy(researchRaw, origin);
            if (isRecord(result.questionDraft)) {
                const draft = result.questionDraft as Raw;
                const mapped: ResearchQuestion = {
                    id: String(draft.id), version: 1, homeDid: String(draft.creatorDid ?? ''),
                    text: String(isRecord(draft.content) ? draft.content.text ?? '' : ''), materials: [],
                    authors: [], editorDid: null, signatures: [],
                    policy: mapPolicy(draft.policy ?? {}), rights: mapRights(draft.rights ?? {}),
                    status: 'draft', previous: null, derivedFrom: null, etag: typeof draft.etag === 'string' ? draft.etag : undefined,
                };
                if (!snapshot.data.questions.length) snapshot.data.questions.push(mapped);
            }
            return snapshot;
        },
        save,
        async remove() {
            throw new ApiError(403, 'forbidden', undefined, undefined, 'Подписанное исследование нельзя удалить в API v2.');
        },
        async setArchived(id, archived, etag) {
            const snapshot = await api.get(id);
            const current = snapshot.etag;
            if (current !== etag) throw new ApiError(412, 'version_conflict');
            const flags = localFlags.get(id) ?? {};
            flags.archived = archived;
            localFlags.set(id, flags);
            snapshot.data.archived = archived;
            return snapshot;
        },
        async setFavorite(id, favorite, etag) {
            const snapshot = await api.get(id);
            const current = snapshot.etag;
            if (current !== etag) throw new ApiError(412, 'version_conflict');
            const flags = localFlags.get(id) ?? {};
            flags.favorite = favorite;
            localFlags.set(id, flags);
            snapshot.data.favorite = favorite;
            return snapshot;
        },
        async addCoauthor(id, questionId, etag) {
            const snapshot = await api.get(id);
            if (snapshot.etag !== etag) throw new ApiError(412, 'version_conflict');
            const question = snapshot.data.questions.find(item => item.id === questionId);
            if (!question) throw new ApiError(404, 'not_found');
            const questionEtag = question.etag;
            if (!questionEtag) throw new ApiError(400, 'invalid_request');
            const response = await json<Raw>('/objects/' + encodeURIComponent(question.id) + '/' + question.version + '/coauthor',
                'POST', undefined, { 'If-Match': questionEtag });
            rawQuestions.set(idKey(response.data.key), response.data);
            await Promise.all((isRecord(response.data.content) && Array.isArray(response.data.content.materials)
                ? response.data.content.materials.map(mapAddress) : []).map(ref => getMaterial(ref).catch(() => undefined)));
            rememberRawQuestion(response.data);
            const newAddress = mapAddress(response.data.key);
            const questionsPayload = snapshot.data.questions.map(item =>
                item.id === questionId ? newAddress : { id: item.id, version: item.version });
            const researchRaw = rawStudies.get(idKey({ id, version: snapshot.data.version }));
            const researchEtag = researchRaw?.etag || snapshot.etag;
            const researchResponse = await json<Raw>('/research/' + encodeURIComponent(id) + '/' + snapshot.data.version,
                'PUT', { questions: questionsPayload }, { 'If-Match': researchEtag });
            return hydrateStudy(researchResponse.data);
        },
        async templates() {
            return paginate('/templates', { scope: 'own', limit: '100' }, (item: Raw) => {
                const content = isRecord(item.content) ? item.content : {};
                const questionRefs: Address[] = Array.isArray(content.questions) ? content.questions.map(mapAddress) : [];
                const homeDid = String(item.homeDid ?? '');
                const policy = mapPolicy(item.policy ?? {});
                const rights = mapRights(item.rights ?? {});
                const title = String(content.title ?? '');
                templateTitles.set(String(item.key.id), title);
                const result: ResearchTemplate = {
                    id: String(item.key.id), version: Number(item.key.version), homeDid: homeDid,
                    title, description: undefined,
                    questions: questionRefs.map(ref => ({
                        ...ref, homeDid, text: '', materials: [], authors: [], editorDid: null,
                        signatures: [], policy, rights, status: 'signed' as const, previous: null,
                        derivedFrom: null, etag: undefined,
                    })),
                    policy, rights, authors: mapAuthors(item), signatures: mapSignatures(item),
                    createdAt: String(item.createdAt ?? ''), updatedAt: String(item.updatedAt ?? ''),
                    questionCount: questionRefs.length, materialCount: 0,
                    derivedFrom: isRecord(item.derivedFrom) ? mapAddress(item.derivedFrom) : null,
                };
                return result;
            });
        },
        async saveAsTemplate(id, version) {
            const resolved = version ?? await resolveStudyVersion(id);
            const response = await json<Raw>('/research/' + encodeURIComponent(id) + '/' + resolved + '/templates',
                'POST', {}, { 'Idempotency-Key': newKey() });
            const item = response.data;
            const content = isRecord(item.content) ? item.content : {};
            const questionRefs: Address[] = Array.isArray(content.questions) ? content.questions.map(mapAddress) : [];
            const homeDid = String(item.homeDid ?? '');
            const policy = mapPolicy(item.policy ?? {});
            const rights = mapRights(item.rights ?? {});
            const title = String(content.title ?? '');
            templateTitles.set(String(item.key.id), title);
            return {
                id: String(item.key.id), version: Number(item.key.version), homeDid,
                title, questions: questionRefs.map(ref => ({
                    ...ref, homeDid, text: '', materials: [], authors: [], editorDid: null,
                    signatures: [], policy, rights, status: 'signed' as const, previous: null,
                    derivedFrom: null, etag: undefined,
                })),
                policy, rights, authors: mapAuthors(item), signatures: mapSignatures(item),
                createdAt: String(item.createdAt ?? ''), updatedAt: String(item.updatedAt ?? ''),
                questionCount: questionRefs.length, materialCount: 0,
                derivedFrom: isRecord(item.derivedFrom) ? mapAddress(item.derivedFrom) : null,
            };
        },
        async counterparties() {
            const counterpartyPage = await paginate('/counterparties', { limit: '100' }, (item: Raw) => ({
                did: String(item.did ?? ''), status: String(item.status ?? 'active'),
            }));
            const environment = await paginate('/environment', { limit: '100' }, (item: Raw) => item);
            const byDid = new Map<string, Counterparty>();
            for (const link of counterpartyPage) {
                if (link.status === 'revoked') continue;
                byDid.set(link.did, {
                    agent: agent(link.did), relation: 'Связанный контрагент', materials: [], questions: [],
                });
            }
            // Сначала кешируем материалы окружения, чтобы вопросы могли собрать ссылки без лишних запросов.
            for (const item of environment) {
                if (!isRecord(item.object)) continue;
                const object = item.object as Raw;
                if (object.type === 'material') {
                    rawMaterials.set(idKey(object.key), object);
                    rememberRawMaterial(object);
                }
            }
            for (const item of environment) {
                if (!isRecord(item.object)) continue;
                const did = String(item.counterpartyDid ?? '');
                const object = item.object as Raw;
                let counterparty = byDid.get(did);
                if (!counterparty) {
                    counterparty = { agent: agent(did), relation: 'Связанный контрагент', materials: [], questions: [] };
                    byDid.set(did, counterparty);
                }
                if (object.type === 'material') {
                    const mapped = materials.get(idKey(object.key));
                    if (mapped) counterparty.materials.push(mapped);
                } else if (object.type === 'question') {
                    const question = await getQuestion(mapAddress(object.key));
                    question.origin = {
                        agent: agent(did),
                        sourceQuestionId: question.id,
                        sourceVersion: question.version,
                    };
                    counterparty.questions.push(question);
                }
            }
            return [...byDid.values()];
        },
        async library() {
            return paginate('/search', { type: 'material', scope: 'own', limit: '100' }, (item: Raw) => {
                rawMaterials.set(idKey(item.key), item);
                return rememberRawMaterial(item);
            });
        },
        async searchLibrary(query, _mode) {
            const params: Record<string, string> = { type: 'material', scope: 'own', limit: '100' };
            if (query.trim()) params.q = query.trim();
            return paginate('/search', params, (item: Raw) => {
                rawMaterials.set(idKey(item.key), item);
                return rememberRawMaterial(item);
            });
        },
        async material(ref) {
            return getMaterial(ref);
        },
        async materialContent(ref) {
            const raw = await getRawMaterial(ref);
            return mapContent(raw);
        },
        async uploadMaterial(file, policyDraft: PolicyDraft) {
            const geo = /\.geojson$/i.test(file.name);
            const text = await file.text();
            let geoJson: unknown;
            if (geo) {
                try { geoJson = JSON.parse(text); } catch { throw new ApiError(422, 'validation_failed'); }
            }
            let sha256: string | undefined;
            try {
                const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
                sha256 = [...new Uint8Array(digest)].map(byte => byte.toString(16).padStart(2, '0')).join('');
            } catch { /* sha256 необязателен в запросе */ }
            const payload: Raw = {
                kind: geo ? 'geojson' : 'document',
                title: file.name,
                mediaType: geo ? 'application/geo+json' : file.type || 'text/plain',
                ...(geo ? { geoJson } : { text }),
                ...(sha256 ? { sha256 } : {}),
                policy: { permissions: policyDraft.permissions },
            };
            const response = await json<Raw>('/materials', 'POST', payload, { 'Idempotency-Key': newKey() });
            rawMaterials.set(idKey(response.data.key), response.data);
            return rememberRawMaterial(response.data);
        },
        async startRun(id, version, options = {}) {
            const response = await json<Raw>('/research/' + encodeURIComponent(id) + '/' + version + '/runs',
                'POST', undefined, { 'Idempotency-Key': newKey() });
            const result = isRecord(response.data) ? response.data : { run: response.data };
            const runRaw = result.run as Raw;
            const cachedNumber = (runCacheNumbers.size ? Math.max(...[...runCacheNumbers.values()]) : 0) + 1;
            const run = mapRunRaw(runRaw, cachedNumber);
            runCacheNumbers.set(run.id, cachedNumber);
            if (isRecord(result.report)) {
                const reportRaw = result.report as Raw;
                run.report = mapAddress(reportRaw.key);
                run.reportId = run.report.id;
                if (run.report) {
                    rememberReport(reportRaw);
                    runReportAddresses.set(run.id, run.report);
                }
            }
            if (options.simulateFailure) run.failure = 'Учебный сбой';
            return run;
        },
        async runStatus(ref) {
            const raw = await getRawRun(ref);
            return mapRunRaw(raw);
        },
        async runs(id) {
            const list = await paginate('/research/' + encodeURIComponent(id) + '/runs', { limit: '100' }, (item: Raw) => item);
            const total = list.length;
            return list.map((item, index) => {
                const number = total - index;
                const run = mapHistoryRun(item, number);
                runCacheNumbers.set(run.id, number);
                return run;
            });
        },
        async run(ref) {
            return mapRunRaw(await getRawRun(ref));
        },
        async divergence(id) {
            const { data } = await json<Raw>('/research/' + encodeURIComponent(id) + '/divergence');
            const last = isRecord(data.lastRun) ? data.lastRun : null;
            const result: DivergenceView = {
                hasRuns: !!data.hasRuns,
                currentResearch: mapAddress(data.currentResearch ?? {}),
                lastRun: last ? {
                    run: mapAddress(last.run ?? {}),
                    state: (last.state as RunState) ?? 'failed',
                    startedAt: String(last.startedAt ?? ''),
                    completedAt: typeof last.completedAt === 'string' ? last.completedAt : null,
                    research: mapAddress(last.research ?? {}),
                    executorDid: String(last.executorDid ?? ''),
                    report: isRecord(last.report) ? mapAddress(last.report) : null,
                    failure: typeof last.failure === 'string' ? last.failure : null,
                } : null,
                diverged: !!data.diverged,
                changes: (Array.isArray(data.changes) ? data.changes : []).map((change: Raw) => ({
                    code: String(change.code ?? ''),
                    message: String(change.message ?? ''),
                    question: isRecord(change.question) ? mapAddress(change.question) : undefined,
                })),
            };
            return result;
        },
        async report(runRef) {
            const key = runRef;
            const cached = reportCache.get(key);
            if (cached) return cached;
            let reportAddress = runReportAddresses.get(runRef.split(':')[0]);
            if (runRef.includes(':')) {
                const [runId, runVersion] = runRef.split(':');
                if (!reportAddress) {
                    const runRaw = await getRawRun({ id: runId, version: Number(runVersion) });
                    const content = isRecord(runRaw.content) ? runRaw.content : {};
                    if (isRecord(content.report)) reportAddress = mapAddress(content.report);
                    if (!reportAddress) throw new ApiError(409, 'conflict');
                    runReportAddresses.set(runId, reportAddress);
                }
            } else if (cached) {
                return cached;
            }
            if (!reportAddress) {
                const cachedReport = reportCache.get(runRef);
                if (cachedReport) return cachedReport;
                throw new ApiError(404, 'not_found');
            }
            return getReportByAddress(reportAddress);
        },
        async reportsFor(researchId) {
            const list = await api.runs(researchId);
            const reports: ResearchReport[] = [];
            for (const run of list) {
                if (run.state !== 'succeeded' || !run.report) continue;
                try {
                    reports.push(await getReportByAddress(run.report));
                } catch { /* отчёт может быть скрыт политикой */ }
            }
            return reports;
        },
        async exportReport(runRef, format) {
            const report = await api.report(runRef);
            if (format === 'json') return report;
            const features: unknown[] = [];
            const seen = new Set<string>();
            for (const answer of report.answers) {
                for (const evidence of answer.evidence) {
                    const key = idKey(evidence.material);
                    if (seen.has(key)) continue;
                    seen.add(key);
                    if (evidence.materialKind !== 'geojson') continue;
                    try {
                        const content = await api.materialContent(evidence.material);
                        if (content.geoJson) {
                            const raw = await getRawMaterial(evidence.material);
                            const mapped = rememberRawMaterial(raw);
                            const geo = mapped.geoJson;
                            if (isRecord(geo) && geo.type === 'FeatureCollection' && Array.isArray(geo.features)) {
                                features.push(...geo.features);
                            }
                        }
                    } catch { /* источник недоступен */ }
                }
            }
            return { type: 'FeatureCollection', features };
        },
        async statements() {
            return listStatements();
        },
        async statement(ref) {
            const address = await resolveStatementAddress(ref);
            const cached = statementCache.get(idKey(address));
            let statement: Statement;
            if (cached) {
                statement = cached;
            } else {
                const raw = await getRawStatement(address);
                statement = rememberStatement(raw);
            }
            return statementSnapshotFor(statement);
        },
        async statementCandidates() {
            const studies = await list();
            const candidates: StatementResultCandidate[] = [];
            for (const summary of studies) {
                if (summary.rights?.permissions?.view === false) continue;
                let study: ResearchStudy;
                try { study = (await api.get(summary.id)).data; } catch { continue; }
                let runList: ResearchRun[] = [];
                try { runList = await api.runs(summary.id); } catch { runList = []; }
                for (const run of runList) {
                    if (run.state !== 'succeeded' || !run.report) continue;
                    let report: ResearchReport;
                    try { report = await getReportByAddress(run.report); } catch { continue; }
                    const materialPolicies = await materialPoliciesFor(report);
                    for (const answer of report.answers) {
                        const source = statementSourceFromReport(report, answer, {
                            researchPolicy: study.policy,
                            run,
                            materialPolicies,
                        });
                        const resultKey: StatementResultKey = {
                            run: { id: source.run.id, version: source.run.version },
                            question: { id: source.question.id, version: source.question.version },
                        };
                        candidates.push({
                            key: statementResultKeyId(resultKey),
                            resultKey,
                            source: cloneStatementSource(source),
                        });
                    }
                }
            }
            return candidates;
        },
        async statementProposalForResult(runRef) {
            const report = await api.report(runRef);
            const run = await api.run({ id: report.runId, version: report.run?.version ?? 1 }).catch(() => undefined);
            const sources = await statementSourcesForReport(report, report.answers, run);
            return buildStatementProposal(sources, null, new Date().toISOString());
        },
        async proposeStatement(input: ProposeStatementInput) {
            if (!input.results.length) throw new ApiError(422, 'validation_failed');
            if (input.basedOn) await api.statement(input.basedOn);
            const sources: StatementResultSource[] = [];
            const seen = new Set<string>();
            for (const key of input.results) {
                const keyId = statementResultKeyId(key);
                if (seen.has(keyId)) continue;
                seen.add(keyId);
                const run = await api.run(key.run).catch(() => undefined);
                const report = await api.report(key.run.id + ':' + key.run.version);
                const answer = report.answers.find(item => item.question.id === key.question.id
                    && item.question.version === key.question.version)
                    ?? report.answers.find(item => item.question.id === key.question.id);
                if (!answer) throw new ApiError(404, 'not_found');
                const built = await statementSourcesForReport(report, [answer], run);
                sources.push(...built);
            }
            return buildStatementProposal(sources, input.basedOn ?? null, new Date().toISOString());
        },
        async acceptStatementProposal(proposal: StatementProposal, policyDraft?: PolicyDraft) {
            const payload: Raw = {
                title: proposal.title,
                text: proposal.text,
                results: proposal.results.map(cloneStatementSource),
                ...(proposal.basedOn ? { basedOn: { id: proposal.basedOn.id, version: proposal.basedOn.version } } : {}),
            };
            if (policyDraft) payload.policy = { permissions: { ...policyDraft.permissions } };
            const response = await json<Raw>('/statements', 'POST', payload, { 'Idempotency-Key': newKey() });
            const body = response.data;
            const rawStatement = isRecord(body.statement) ? body.statement as Raw : body;
            const statement = rememberStatement(rawStatement, response.etag);
            return statementSnapshotFor(statement);
        },
        async exportStatement(ref, format) {
            const snapshot = await api.statement(ref);
            if (format === 'json') return snapshot.data;
            const features: unknown[] = [];
            const seen = new Set<string>();
            for (const source of snapshot.data.results) {
                for (const evidence of source.evidence) {
                    const key = idKey(evidence.material);
                    if (seen.has(key)) continue;
                    seen.add(key);
                    if (evidence.kind !== 'geojson') continue;
                    try {
                        const content = await api.materialContent(evidence.material);
                        const geo = content.geoJson;
                        if (isRecord(geo) && geo.type === 'FeatureCollection' && Array.isArray(geo.features)) {
                            features.push(...geo.features);
                        }
                    } catch { /* источник недоступен */ }
                }
            }
            return { type: 'FeatureCollection', features };
        },
    };

    const studiesTitle = new Map<string, string>();
    // Дополняем заголовки из уже загруженных исследований для сообщений о копиях.
    const originalList = api.list.bind(api);
    api.list = async () => {
        const list = await originalList();
        for (const study of list) studiesTitle.set(study.id, study.title);
        return list;
    };

    return api;
}
