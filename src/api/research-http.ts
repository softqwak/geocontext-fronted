// HTTP-адаптер исследования API v2 (GeoContext).
// Маршруты, заголовки If-Match/Idempotency-Key и application/problem+json
// соответствуют docs/service-foundations.openapi.json сервера.
// OPEN CONTRACT: клиентская подпись запросов агентом по канонической форме
// GEOCONTEXT-OBJECT-SIGNATURE/1 ещё не согласована; сервер использует
// session-attested для DID сеанса и проверяет подписи объектов сам.

import { ApiError } from './api.ts';
import { isRecord, type Session } from './contract.ts';
import {
    agentFromDid, buildStatementProposal, clonePolicy, cloneStatement, cloneStatementContext,
    cloneStatementSource, computeStatementFreshness, sameAddress, sameVersion, shortDid, statementResultKeyId,
    statementSourceFromReport,
    type Address, type AgentRef, type AnswerStatus, type Author, type Counterparty, type VersionValue,
    type CreateStudyInput, type DivergenceView, type MaterialContent, type MaterialKind,
    type MaterialVersion, type Policy, type PolicyDraft,
    type ProposeStatementInput, type ReportAnswer, type ReportEvidence, type ResearchApi, type ResearchQuestion,
    type ResearchReport, type ResearchRun, type ResearchStudy, type ResearchTemplate,
    type RunQuestionSnapshot, type RunState, type Signature, type Statement, type StatementFreshness, type StatementProposal,
    type StatementResultCandidate, type StatementResultKey, type StatementResultSource, type StatementSnapshot,
    type StudyInput, type StudySnapshot,
} from './research-model.ts';
import {
    mapAddress, mapAuthor, mapContent, mapKeyAddress, mapPermissions, mapPolicy, mapRights, mapSignature,
    mapModelExchange, mapStatementContext, mapStatementSource, mapSummary, mapVersion, wireAddress,
    wireStatementContext, wireStatementSource,
    type Raw,
} from './research/http-codec.ts';
import { createTransport } from './research/http-transport.ts';
import { createRecordMappers } from './research/http-record-mappers.ts';
import { createSaveStudy } from './research/http-save.ts';
import { createHttpCache } from './research/http-cache.ts';

function idKey(ref: Address) {
    return ref.id + ':' + ref.version;
}

function newKey() {
    if (typeof globalThis.crypto?.randomUUID === 'function') return crypto.randomUUID();
    return 'k-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2);
}


export function createHttpResearchApi(request: typeof fetch = globalThis.fetch.bind(globalThis)): ResearchApi {
    const rawMaterials = new Map<string, Raw>();
    const rawQuestions = new Map<string, Raw>();
    const rawStudies = new Map<string, Raw>();
    const materials = new Map<string, MaterialVersion>();
    const questions = new Map<string, ResearchQuestion>();
    const studyVersions = new Map<string, VersionValue>();
    const latestMaterialVersions = new Map<string, VersionValue>();
    const runReportAddresses = new Map<string, Address>();
    const runVersions = new Map<string, Address>();
    const reportCache = new Map<string, ResearchReport>();
    const statementCache = new Map<string, Statement>();
    const statementVersionCache = new Map<string, VersionValue>();
    // В API v2 нет избранного и архива подписанных исследований: это локальные
    // предпочтения интерфейса, не отправляемые на сервер.
    const localFlags = new Map<string, { favorite?: boolean; archived?: boolean }>();
    const templateTitles = new Map<string, string>();
    const agentNames = new Map<string, string>();
    let meCache: AgentRef | undefined;
    let namesLoaded: Promise<void> | undefined;

    const { send, json, paginate } = createTransport(request, ensureAgentNames);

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



    async function getRawStatement(ref: Address): Promise<Raw> {
        const { data } = await json<Raw>('/statements/' + encodeURIComponent(ref.id) + '/' + ref.version);
        return data;
    }

    async function resolveStatementAddress(ref: Address | string): Promise<Address> {
        if (typeof ref !== 'string') return { id: ref.id, version: ref.version };
        const separator = ref.indexOf(':');
        if (separator >= 0) {
            return { id: ref.slice(0, separator), version: mapVersion(ref.slice(separator + 1)) };
        }
        const rawId = ref;
        const known = statementVersionCache.get(rawId);
        if (known !== undefined) return { id: rawId, version: known };
        const listItems = await listStatements();
        const found = listItems.find(item => item.id === rawId);
        if (!found) throw new ApiError(404, 'not_found');
        return { id: found.id, version: found.version };
    }

    async function listStatements(): Promise<Statement[]> {
        return paginate('/statements', { scope: 'accessible', limit: '100' }, item => {
            const mapped = mapStatementRaw(item);
            statementCache.set(idKey(mapped), mapped);
            statementVersionCache.set(mapped.id, mapped.version);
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
    const {
        mapStudySummary, mapRunRaw, mapHistoryRun, mapReportRaw, rememberReport,
        mapStatementRaw, rememberStatement,
    } = createRecordMappers({
        agentName, agent, mapAuthors, mapSignatures, localFlags, currentMe: () => meCache,
        runVersions, runReportAddresses, runCacheNumbers, reportCache, statementCache, statementVersionCache,
    });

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

    async function resolveStudyVersion(id: string): Promise<VersionValue> {
        const cached = studyVersions.get(id);
        if (cached !== undefined) return cached;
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


    const {
        rememberRawMaterial, getRawMaterial, getMaterial, rememberRawQuestion, getRawQuestion, getQuestion,
        hydrateStudy,
    } = createHttpCache({
        json, agent, mapAuthors, mapSignatures, mapStudySummary, rawMaterials, rawQuestions, rawStudies,
        materials, questions, studyVersions, latestMaterialVersions,
    });

    const save = createSaveStudy({
        transport: { send, json, paginate }, rawStudies, rawQuestions, questions, studyVersions,
        getRawQuestion, rememberRawQuestion, getMaterial, hydrateStudy,
    });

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
                    ? { mode: 'template', template: wireAddress({ id: input.id, version: input.version }) }
                    : { mode: 'copy', sourceResearch: wireAddress({ id: input.id, version: input.version }) };
            const response = await json<Raw>('/research/start', 'POST', payload, { 'Idempotency-Key': newKey() });
            const result = response.data;
            const researchRaw = result.research as Raw;
            if (isRecord(result.question)) {
                const questionRaw = result.question as Raw;
                rawQuestions.set(idKey(mapKeyAddress(questionRaw.key)), questionRaw);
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
            const newAddress = mapKeyAddress(response.data.key);
            rawQuestions.set(idKey(newAddress), response.data);
            await Promise.all((isRecord(response.data.content) && Array.isArray(response.data.content.materials)
                ? response.data.content.materials.map(mapAddress) : []).map(ref => getMaterial(ref).catch(() => undefined)));
            rememberRawQuestion(response.data);
            const questionsPayload = snapshot.data.questions.map(item => item.id === questionId
                ? wireAddress(newAddress)
                : wireAddress({ id: item.id, version: item.version }));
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
                const address = mapKeyAddress(item.key);
                templateTitles.set(address.id, title);
                const result: ResearchTemplate = {
                    id: address.id, version: address.version, homeDid: homeDid,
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
            const address = mapKeyAddress(item.key);
            templateTitles.set(address.id, title);
            return {
                id: address.id, version: address.version, homeDid,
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
                    rawMaterials.set(idKey(mapAddress(object.key)), object);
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
                    const mapped = materials.get(idKey(mapAddress(object.key)));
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
                rawMaterials.set(idKey(mapAddress(item.key)), item);
                return rememberRawMaterial(item, true);
            });
        },
        async searchLibrary(query, _mode) {
            const params: Record<string, string> = { type: 'material', scope: 'own', limit: '100' };
            if (query.trim()) params.q = query.trim();
            return paginate('/search', params, (item: Raw) => {
                rawMaterials.set(idKey(mapAddress(item.key)), item);
                return rememberRawMaterial(item, true);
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
            if (file.type === 'application/pdf' || /[.]pdf$/i.test(file.name)) {
                const form = new FormData();
                form.append('file', file);
                form.append('policy', JSON.stringify({ permissions: policyDraft.permissions }));
                const response = await json<Raw>('/materials/pdf', 'POST', form, { 'Idempotency-Key': newKey() });
                rawMaterials.set(idKey(mapKeyAddress(response.data.key)), response.data);
                return rememberRawMaterial(response.data, true);
            }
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
            rawMaterials.set(idKey(mapKeyAddress(response.data.key)), response.data);
            return rememberRawMaterial(response.data, true);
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
            const separator = runRef.indexOf(':');
            const runId = separator >= 0 ? runRef.slice(0, separator) : runRef;
            let reportAddress = runReportAddresses.get(runId);
            if (separator >= 0) {
                const runVersion = mapVersion(runRef.slice(separator + 1));
                if (!reportAddress) {
                    const runRaw = await getRawRun({ id: runId, version: runVersion });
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
                statement = rememberStatement(raw, undefined, false);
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
                    && sameVersion(item.question.version, key.question.version))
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
                results: proposal.results.map(wireStatementSource),
                ...(proposal.basedOn ? { basedOn: wireAddress(proposal.basedOn) } : {}),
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
