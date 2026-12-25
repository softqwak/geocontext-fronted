// Модель исследования, выровненная по HTTP-контракту API v2
// (docs/service-foundations.md и docs/service-foundations.openapi.json сервера GeoContext).

import { shortDid } from '../shared/identity.ts';
export { shortDid };

export type VersionValue = string | number;

// В API v2 новые версии адресуются UUID (versionId), прежние - номером (version).
// Внутри клиента обе формы хранятся в поле version и преобразуются при обмене с сервером.
export type Address = { id: string; version: VersionValue };
export type VersionRef = Address;

export function isUuidVersion(value: unknown): value is string {
    return typeof value === 'string'
        && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value);
}

export function sameVersion(first: VersionValue, second: VersionValue): boolean {
    return first === second || String(first) === String(second);
}

export function parseVersionValue(value: unknown, fallback: VersionValue = 1): VersionValue {
    if (typeof value === 'number' && Number.isSafeInteger(value) && value >= 0) return value;
    if (typeof value === 'string' && value.trim()) {
        if (/^\d+$/.test(value)) {
            const number = Number(value);
            if (Number.isSafeInteger(number) && number >= 0) return number;
        }
        return value;
    }
    return fallback;
}

export function versionLabel(value: VersionValue | null | undefined): string {
    if (value === null || value === undefined) return '';
    return isUuidVersion(value) ? value.slice(0, 8) : String(value);
}

export type AgentRef = { did: string; name: string };

export type SignatureRole = 'author' | 'coauthor' | 'editor';
export type SignatureScheme = 'did:cybercore' | 'session-attested';

export type Signature = {
    signerDid: string;
    role: SignatureRole;
    signedAt: string;
    algorithm: string;
    keyId: string;
    scheme: SignatureScheme;
    payloadHash: string;
    signature: string;
    verified: boolean;
};

export type Author = {
    did: string;
    role: 'author' | 'coauthor';
    since: string;
    firstVersion: VersionValue;
    origin: 'signature' | 'inherited';
    from?: Address | null;
    name?: string;
};

export type PolicyOriginKind = 'author_default' | 'author_explicit' | 'inherited' | 'derived';

export type PolicyOrigin = {
    kind: PolicyOriginKind;
    from?: Address | null;
};

export type Permissions = Record<string, boolean>;

export type Policy = {
    id: string;
    version: number;
    permissions: Permissions;
    authorDid: string;
    origin: PolicyOrigin;
    fixed: boolean;
    fixedAt?: string | null;
};

export type Rights = {
    permissions: Permissions;
    basis: 'author' | 'policy';
};

export type ObjectStatus = 'signed' | 'draft';

export type MaterialKind = 'document' | 'geojson';
export type MaterialIndexStatus = 'pending' | 'queued' | 'ingesting' | 'indexed' | 'error' | 'excluded';

export type MaterialContent = {
    kind: MaterialKind;
    title: string;
    mediaType: string;
    text?: string | null;
    geoJson?: unknown;
    sha256?: string | null;
};

export type MaterialVersion = Address & {
    latestVersion: VersionValue;
    homeDid: string;
    name: string;
    kind: MaterialKind;
    mediaType: string;
    text?: string | null;
    geoJson?: unknown;
    sha256?: string | null;
    indexStatus?: MaterialIndexStatus;
    createdAt: string;
    author: AgentRef;
    authors: Author[];
    editorDid?: string | null;
    signatures: Signature[];
    policy: Policy;
    rights: Rights;
    status: ObjectStatus;
    etag?: string;
    previous?: Address | null;
    derivedFrom?: Address | null;
    hasGeometry: boolean;
    excerpt?: string;
};

export type QuestionOrigin = {
    agent: AgentRef;
    sourceQuestionId: string;
    sourceVersion: VersionValue;
};

export type StatementContext = {
    id: string;
    version: VersionValue;
    title: string;
    text: string;
    researchLinks: { research: Address; title: string }[];
};

export type ResearchQuestion = Address & {
    homeDid: string;
    text: string;
    materials: MaterialVersion[];
    statements?: StatementContext[];
    authors: Author[];
    editorDid?: string | null;
    signatures: Signature[];
    policy: Policy;
    rights: Rights;
    status: ObjectStatus;
    previous?: Address | null;
    derivedFrom?: Address | null;
    etag?: string;
    origin?: QuestionOrigin;
};

export type ExtraField = {
    id: string;
    label: string;
    kind: 'text' | 'textarea' | 'select' | 'number' | 'boolean';
    help?: string;
    options?: { value: string; label: string }[];
};

export type StudyOrigin = {
    kind: 'empty' | 'template' | 'copy';
    source?: { type: 'template' | 'research'; id: string; version: VersionValue; title: string };
};

export type ResearchStudy = Address & {
    title: string;
    questions: ResearchQuestion[];
    policy: Policy;
    rights: Rights;
    authors: Author[];
    editorDid?: string | null;
    signatures: Signature[];
    status: ObjectStatus;
    createdAt: string;
    updatedAt: string;
    previous?: Address | null;
    derivedFrom?: Address | null;
    links?: Address[];
    etag?: string;
    homeDid: string;
    owner: AgentRef;
    owned: boolean;
    favorite: boolean;
    archived: boolean;
    latestSuccessfulRunId: string | null;
    additionalFields?: Record<string, unknown>;
    extraFields?: Record<string, string | number | boolean | null>;
    extraSchema?: ExtraField[];
    origin: StudyOrigin;
};

export type StudySnapshot = { data: ResearchStudy; etag: string };

export type StudyInput = {
    id: string;
    version: VersionValue;
    title: string;
    questions: ResearchQuestion[];
    policy: Policy;
    extraFields?: Record<string, string | number | boolean | null>;
    favorite?: boolean;
    archived?: boolean;
};

export type ResearchTemplate = Address & {
    homeDid: string;
    title: string;
    description?: string;
    questions: ResearchQuestion[];
    policy: Policy;
    rights?: Rights;
    authors: Author[];
    signatures: Signature[];
    createdAt: string;
    updatedAt: string;
    questionCount: number;
    materialCount: number;
    derivedFrom?: Address | null;
};

export type Counterparty = {
    agent: AgentRef;
    relation: string;
    materials: MaterialVersion[];
    questions: ResearchQuestion[];
};

export type PolicyDraft = {
    name?: string;
    permissions: Permissions;
};

export type CreateStudyInput =
    | { kind: 'empty'; title?: string }
    | { kind: 'template'; id: string; version: VersionValue }
    | { kind: 'copy'; id: string; version: VersionValue };

export type RunState = 'queued' | 'running' | 'succeeded' | 'failed';

export type RunProgress = { step: string; completed: number; total: number };

export type RunQuestionSnapshot = Address & {
    position: number;
    text: string;
    authors: Author[];
    policy: Policy;
    statements?: StatementContext[];
    materials: {
        id: string;
        version: VersionValue;
        title: string;
        kind: MaterialKind;
        authors: Author[];
        policy: Policy;
        payloadHash: string;
    }[];
};

export type ResearchRun = Address & {
    number: number;
    researchId: string;
    researchVersion: VersionValue;
    state: RunState;
    startedAt: string;
    completedAt?: string | null;
    createdAt: string;
    updatedAt: string;
    executor: AgentRef;
    executorDid: string;
    signature?: Signature;
    progress: RunProgress | null;
    failure?: string | null;
    report?: Address | null;
    reportId: string | null;
    previousSuccessfulRunId?: string | null;
    snapshot: {
        title: string;
        researchAuthors?: Author[];
        researchPolicy?: Policy;
        questions: RunQuestionSnapshot[];
        materialCount: number;
    };
    etag?: string;
};

export type StartRunOptions = {
    simulateFailure?: boolean;
};

export type AnswerStatus = 'answered' | 'partial' | 'insufficient_data' | 'no_answer' | 'failed';

export type ModelMessage = {
    role: string;
    content: string;
};

export type ModelUsage = {
    promptTokens: number;
    completionTokens: number;
    totalTokens: number;
};

export type ModelExchange = {
    provider: string;
    model: string;
    promptVersion: string;
    messages: ModelMessage[];
    response: string;
    usage: ModelUsage;
    latencyMs?: Record<string, number>;
};

export type ReportEvidence = {
    fragment: string;
    material: Address;
    materialTitle: string;
    materialKind: MaterialKind;
    materialAuthorDid: string;
    materialAuthors: Author[];
    materialSignature: Signature;
};

export type ReportAnswer = {
    question: Address;
    position: number;
    questionText: string;
    authors: Author[];
    status: AnswerStatus;
    confidence: number;
    confidenceExplanation: string;
    answer: string;
    evidence: ReportEvidence[];
    model?: ModelExchange | null;
};

export type ReportSummary = {
    questionCount: number;
    answeredCount: number;
    averageConfidence: number;
    evidenceCount: number;
    statusCounts?: Record<string, number>;
};

export type ResearchReport = Address & {
    homeDid: string;
    runId: string;
    run: Address;
    researchId: string;
    research: Address;
    researchTitle: string;
    researchVersion: VersionValue;
    runNumber: number;
    createdAt: string;
    executor: AgentRef;
    executorDid: string;
    signature: Signature;
    researchAuthors: Author[];
    summary: ReportSummary;
    answers: ReportAnswer[];
    etag?: string;
};

export type StatementMaterialRef = {
    fragment: string;
    material: Address;
    title: string;
    kind: MaterialKind;
    authors: Author[];
    authorDid: string;
    signature: Signature;
    policy: Policy;
};

export type StatementResultSource = {
    research: { id: string; version: VersionValue; title: string; policy: Policy };
    question: { id: string; version: VersionValue; text: string; authors: Author[] };
    run: {
        id: string;
        version: VersionValue;
        number: number;
        startedAt: string;
        completedAt?: string | null;
        executorDid: string;
        executor: AgentRef;
    };
    result: {
        id: string;
        version: VersionValue;
        createdAt: string;
        executorDid: string;
        executor: AgentRef;
        signature?: Signature;
    };
    status: AnswerStatus;
    confidence: number;
    confidenceExplanation: string;
    answer: string;
    evidence: StatementMaterialRef[];
    model?: ModelExchange | null;
};

export type Statement = Address & {
    homeDid: string;
    title: string;
    text: string;
    results: StatementResultSource[];
    authors: Author[];
    editorDid?: string | null;
    signatures: Signature[];
    policy: Policy;
    rights: Rights;
    status: ObjectStatus;
    createdAt: string;
    updatedAt?: string;
    previous?: Address | null;
    derivedFrom?: Address | null;
    etag?: string;
};

export type StatementResultKey = {
    run: Address;
    question: Address;
};

export type StatementProposal = {
    id: string;
    title: string;
    text: string;
    results: StatementResultSource[];
    sourceKeys: StatementResultKey[];
    createdAt: string;
    basedOn?: Address | null;
};

export type StatementResultCandidate = {
    key: string;
    resultKey: StatementResultKey;
    source: StatementResultSource;
};

export type StatementFreshnessReason = {
    code: 'research_changed' | 'research_unavailable';
    research: Address;
    title: string;
    currentVersion?: VersionValue;
    message: string;
};

export type StatementFreshness = {
    outdated: boolean;
    reasons: StatementFreshnessReason[];
};

export type StatementSnapshot = {
    data: Statement;
    etag: string;
    freshness: StatementFreshness;
};

export type ProposeStatementInput = {
    results: StatementResultKey[];
    basedOn?: Address | null;
};

export type DivergenceChange = {
    code: string;
    message: string;
    question?: Address;
};

export type DivergenceView = {
    hasRuns: boolean;
    currentResearch: Address;
    lastRun?: {
        run: Address;
        state: RunState;
        startedAt: string;
        completedAt?: string | null;
        research: Address;
        executorDid: string;
        report?: Address | null;
        failure?: string | null;
    } | null;
    diverged: boolean;
    changes: DivergenceChange[];
};

export interface ResearchApi {
    currentAgent(): Promise<AgentRef>;
    list(): Promise<ResearchStudy[]>;
    get(id: string): Promise<StudySnapshot>;
    create(input: CreateStudyInput): Promise<StudySnapshot>;
    save(id: string, input: StudyInput, etag: string): Promise<StudySnapshot>;
    remove(id: string, etag: string): Promise<void>;
    setArchived(id: string, archived: boolean, etag: string): Promise<StudySnapshot>;
    setFavorite(id: string, favorite: boolean, etag: string): Promise<StudySnapshot>;
    addCoauthor(id: string, questionId: string, etag: string): Promise<StudySnapshot>;
    templates(): Promise<ResearchTemplate[]>;
    saveAsTemplate(id: string, version?: VersionValue): Promise<ResearchTemplate>;
    counterparties(): Promise<Counterparty[]>;
    library(): Promise<MaterialVersion[]>;
    searchLibrary(query: string, mode: 'fulltext' | 'semantic'): Promise<MaterialVersion[]>;
    material(ref: Address): Promise<MaterialVersion>;
    materialContent(ref: Address): Promise<MaterialContent>;
    uploadMaterial(file: File, policy: PolicyDraft): Promise<MaterialVersion>;
    startRun(id: string, version: VersionValue, options?: StartRunOptions): Promise<ResearchRun>;
    runStatus(ref: Address): Promise<ResearchRun>;
    runs(id: string): Promise<ResearchRun[]>;
    run(ref: Address): Promise<ResearchRun>;
    divergence(id: string): Promise<DivergenceView>;
    report(runId: string): Promise<ResearchReport>;
    reportsFor(researchId: string): Promise<ResearchReport[]>;
    exportReport(runId: string, format: 'json' | 'geojson'): Promise<object>;
    statements(): Promise<Statement[]>;
    statement(ref: Address | string): Promise<StatementSnapshot>;
    statementCandidates(): Promise<StatementResultCandidate[]>;
    statementProposalForResult(runRef: string): Promise<StatementProposal>;
    proposeStatement(input: ProposeStatementInput): Promise<StatementProposal>;
    acceptStatementProposal(proposal: StatementProposal, policy?: PolicyDraft): Promise<StatementSnapshot>;
    exportStatement(ref: Address, format: 'json' | 'geojson'): Promise<object>;
}

export const rightLabels: { key: 'view' | 'use' | 'derive' | 'supplement'; label: string; hint: string }[] = [
    { key: 'view', label: 'Видеть', hint: 'Обнаруживать объект и читать содержимое, подписи и политику' },
    { key: 'use', label: 'Использовать', hint: 'Включать в исследование, окружение и запуск' },
    { key: 'derive', label: 'Создавать производные', hint: 'Создавать копии, шаблоны и производные вопросы' },
    { key: 'supplement', label: 'Дополнять', hint: 'Создавать новые версии, менять объект и подписывать вклад' },
];

export const signatureRoleLabels: Record<SignatureRole, string> = {
    author: 'Автор',
    coauthor: 'Соавтор',
    editor: 'Редактор',
};

export const signatureSchemeLabels: Record<SignatureScheme, string> = {
    'did:cybercore': 'did:cybercore (P-256)',
    'session-attested': 'session-attested',
};

export const materialKindLabels: Record<MaterialKind, string> = {
    document: 'Документ',
    geojson: 'GeoJSON',
};

export const indexStatusLabels: Record<MaterialIndexStatus, string> = {
    pending: 'Ожидает',
    queued: 'В очереди',
    ingesting: 'Обработка',
    indexed: 'В индексе',
    error: 'Ошибка',
    excluded: 'Вне индекса',
};

export const runStateLabels: Record<RunState, string> = {
    queued: 'В очереди',
    running: 'В работе',
    succeeded: 'Готово',
    failed: 'Ошибка',
};

export const answerStatusLabels: Record<AnswerStatus, string> = {
    answered: 'Ответ получен',
    partial: 'Частичный ответ',
    insufficient_data: 'Недостаточно данных',
    no_answer: 'Нет ответа',
    failed: 'Ошибка выполнения',
};

export const originLabels: Record<PolicyOriginKind, string> = {
    author_default: 'Политика по умолчанию автора',
    author_explicit: 'Явная политика автора',
    inherited: 'Унаследована',
    derived: 'Производная от исходного объекта',
};

export function agentFromDid(did: string, name?: string): AgentRef {
    return { did, name: name || shortDid(did) };
}

export function agentOf(value: { did: string; name?: string } | AgentRef): AgentRef {
    return { did: value.did, name: value.name || shortDid(value.did) };
}

export function emptyPermissions(): Permissions {
    return { view: false, use: false, derive: false, supplement: false };
}

export function fullPermissions(): Permissions {
    return { view: true, use: true, derive: true, supplement: true };
}

export function clonePermissions(permissions: Permissions): Permissions {
    return { ...permissions };
}

export function cloneRights(rights: Rights): Rights {
    return { permissions: { ...rights.permissions }, basis: rights.basis };
}

export function clonePolicy(policy: Policy): Policy {
    return {
        ...policy,
        permissions: { ...policy.permissions },
        origin: { ...policy.origin, from: policy.origin.from ? { ...policy.origin.from } : policy.origin.from },
    };
}

export function cloneSignature(signature: Signature): Signature {
    return { ...signature };
}

export function cloneAuthor(author: Author): Author {
    return {
        ...author,
        from: author.from ? { ...author.from } : author.from,
    };
}

export function cloneMaterial(material: MaterialVersion): MaterialVersion {
    return {
        ...material,
        author: { ...material.author },
        authors: material.authors.map(cloneAuthor),
        signatures: material.signatures.map(cloneSignature),
        policy: clonePolicy(material.policy),
        rights: cloneRights(material.rights),
        previous: material.previous ? { ...material.previous } : material.previous,
        derivedFrom: material.derivedFrom ? { ...material.derivedFrom } : material.derivedFrom,
    };
}

export function cloneStatementContext(context: StatementContext): StatementContext {
    return {
        ...context,
        researchLinks: context.researchLinks.map(link => ({
            research: { ...link.research },
            title: link.title,
        })),
    };
}

export function cloneModelExchange(model?: ModelExchange | null): ModelExchange | null | undefined {
    if (!model) return model;
    return {
        ...model,
        messages: model.messages.map(message => ({ ...message })),
        usage: { ...model.usage },
        latencyMs: model.latencyMs ? { ...model.latencyMs } : undefined,
    };
}

export function cloneStatementSource(source: StatementResultSource): StatementResultSource {
    return {
        ...source,
        research: { ...source.research, policy: clonePolicy(source.research.policy) },
        question: {
            ...source.question,
            authors: source.question.authors.map(cloneAuthor),
        },
        run: { ...source.run, executor: { ...source.run.executor } },
        result: {
            ...source.result,
            executor: { ...source.result.executor },
            signature: source.result.signature ? cloneSignature(source.result.signature) : source.result.signature,
        },
        evidence: source.evidence.map(item => ({
            ...item,
            material: { ...item.material },
            authors: item.authors.map(cloneAuthor),
            signature: cloneSignature(item.signature),
            policy: clonePolicy(item.policy),
        })),
        model: cloneModelExchange(source.model),
    };
}

export function cloneStatement(statement: Statement): Statement {
    return {
        ...statement,
        results: statement.results.map(cloneStatementSource),
        authors: statement.authors.map(cloneAuthor),
        signatures: statement.signatures.map(cloneSignature),
        policy: clonePolicy(statement.policy),
        rights: cloneRights(statement.rights),
        previous: statement.previous ? { ...statement.previous } : statement.previous,
        derivedFrom: statement.derivedFrom ? { ...statement.derivedFrom } : statement.derivedFrom,
    };
}

export function cloneProposal(proposal: StatementProposal): StatementProposal {
    return {
        ...proposal,
        results: proposal.results.map(cloneStatementSource),
        sourceKeys: proposal.sourceKeys.map(key => ({
            run: { ...key.run },
            question: { ...key.question },
        })),
        basedOn: proposal.basedOn ? { ...proposal.basedOn } : proposal.basedOn,
    };
}

export function cloneQuestion(question: ResearchQuestion): ResearchQuestion {
    return {
        ...question,
        authors: question.authors.map(cloneAuthor),
        signatures: question.signatures.map(cloneSignature),
        policy: clonePolicy(question.policy),
        rights: cloneRights(question.rights),
        materials: question.materials.map(cloneMaterial),
        statements: question.statements?.map(cloneStatementContext),
        previous: question.previous ? { ...question.previous } : question.previous,
        derivedFrom: question.derivedFrom ? { ...question.derivedFrom } : question.derivedFrom,
        origin: question.origin ? { ...question.origin, agent: { ...question.origin.agent } } : undefined,
    };
}

export function cloneStudy(study: ResearchStudy): ResearchStudy {
    return {
        ...study,
        policy: clonePolicy(study.policy),
        rights: cloneRights(study.rights),
        authors: study.authors.map(cloneAuthor),
        signatures: study.signatures.map(cloneSignature),
        previous: study.previous ? { ...study.previous } : study.previous,
        derivedFrom: study.derivedFrom ? { ...study.derivedFrom } : study.derivedFrom,
        links: study.links?.map(link => ({ ...link })),
        questions: study.questions.map(cloneQuestion),
        owner: { ...study.owner },
        additionalFields: study.additionalFields ? { ...study.additionalFields } : undefined,
        extraFields: study.extraFields ? { ...study.extraFields } : undefined,
        extraSchema: study.extraSchema ? study.extraSchema.map(field => ({ ...field, options: field.options?.map(option => ({ ...option })) })) : undefined,
        origin: study.origin.source ? { ...study.origin, source: { ...study.origin.source } } : { ...study.origin },
    };
}

export function policyLabel(policy: Policy, status?: ObjectStatus): string {
    if (!policy.fixed || status === 'draft') return 'Черновик политики';
    if (policy.permissions.supplement) return 'Можно дополнять';
    if (policy.permissions.view && policy.permissions.use) {
        if (policy.origin.kind === 'inherited' || policy.origin.kind === 'derived') return 'Унаследована';
        return 'Только использование';
    }
    if (policy.origin.kind === 'inherited' || policy.origin.kind === 'derived') return 'Унаследована';
    return 'Зафиксирована';
}

export function policyMatrixSummary(policy: Policy, status?: ObjectStatus): string {
    return policyLabel(policy, status);
}

export function policyPermissions(policy: Policy): Permissions {
    return policy.permissions;
}

export function effectivePermissions(object: { rights?: Rights; policy: Policy }): Permissions {
    return object.rights?.permissions ?? object.policy.permissions;
}

export function canView(object: { rights?: Rights; policy: Policy }): boolean {
    return !!effectivePermissions(object).view;
}

export function canUse(object: { rights?: Rights; policy: Policy }): boolean {
    return !!effectivePermissions(object).use;
}

export function canDerive(object: { rights?: Rights; policy: Policy }): boolean {
    return !!effectivePermissions(object).derive;
}

export function canSupplement(object: { rights?: Rights; policy: Policy }): boolean {
    return !!effectivePermissions(object).supplement;
}

export function policyExplanation(object: { rights?: Rights; policy: Policy }, action: 'edit' | 'attach' | 'delete' | 'derive' | 'use' | 'view'): string {
    const permissions = effectivePermissions(object);
    if (action === 'view' && !permissions.view) return 'Политика запрещает видеть объект';
    if (action === 'edit' || action === 'attach' || action === 'delete') {
        if (!permissions.supplement) return 'Политика запрещает дополнять объект';
    }
    if (action === 'derive' && !permissions.derive) return 'Политика запрещает создавать производные';
    if (action === 'use' && !permissions.use) return 'Политика запрещает использовать объект в запуске';
    return 'Действие доступно';
}

export function isDraft(value: { status?: ObjectStatus }): boolean {
    return value.status === 'draft';
}

export function currentSignature(object: { signatures: Signature[]; editorDid?: string | null }): Signature | undefined {
    return [...object.signatures].reverse().find(signature => signature.role === 'editor' && signature.signerDid === object.editorDid)
        ?? [...object.signatures].reverse()[0];
}

export function authorSignature(question: { signatures: Signature[] }, did: string): Signature | undefined {
    return [...question.signatures].reverse().find(signature =>
        signature.signerDid === did && (signature.role === 'author' || signature.role === 'coauthor'))
        ?? [...question.signatures].reverse().find(signature => signature.signerDid === did);
}

export function editorSignature(question: { signatures: Signature[]; editorDid?: string | null }): Signature | undefined {
    if (!question.editorDid) return undefined;
    return [...question.signatures].reverse().find(signature => signature.signerDid === question.editorDid);
}

export function isAuthor(authors: Author[], did: string): boolean {
    return authors.some(author => author.did === did);
}

export function editorOutsideAuthors(authors: Author[], editorDid?: string | null): AgentRef | undefined {
    return editorDid && !authors.some(author => author.did === editorDid) ? agentFromDid(editorDid) : undefined;
}

export type QuestionStatusKey = 'ready' | 'needs_material' | 'draft' | 'readonly';

export type QuestionStatus = { key: QuestionStatusKey; label: string };

export function questionHasSources(question: ResearchQuestion): boolean {
    return question.materials.length > 0 || (question.statements?.length ?? 0) > 0;
}

export function questionStatus(question: ResearchQuestion): QuestionStatus {
    if (question.status === 'draft' || !question.authors.length) return { key: 'draft', label: 'Черновик' };
    if (!canSupplement(question)) return { key: 'readonly', label: 'Только использование' };
    if (!question.text.trim()) return { key: 'draft', label: 'Черновик' };
    if (!questionHasSources(question)) return { key: 'needs_material', label: 'Нужен материал' };
    return { key: 'ready', label: 'Готов' };
}

export function questionReady(question: ResearchQuestion): boolean {
    if (question.status === 'draft') return false;
    if (!question.text.trim() || !questionHasSources(question)) return false;
    return questionStatus(question).key === 'ready' || questionStatus(question).key === 'readonly';
}

export function readySummary(study: ResearchStudy): string {
    const total = study.questions.length;
    const ready = study.questions.filter(questionReady).length;
    return ready + ' из ' + total + ' готовы';
}

export type ReadinessIssue = {
    id: string;
    label: string;
    field?: string;
    target: { kind: 'title' } | { kind: 'questions' } | { kind: 'question'; questionId: string };
};

export function launchBlockReason(study: ResearchStudy): string {
    if (!canView(study)) return 'Политика запрещает видеть исследование';
    if (!canUse(study)) return 'Политика запрещает использовать исследование в запуске';
    return '';
}

export function readinessIssues(study: ResearchStudy): ReadinessIssue[] {
    const issues: ReadinessIssue[] = [];
    if (!study.title.trim()) {
        issues.push({ id: 'title', label: 'Укажите название', field: 'title', target: { kind: 'title' } });
    }
    if (!study.questions.length) {
        issues.push({ id: 'no-questions', label: 'Добавьте вопрос', field: 'questions', target: { kind: 'questions' } });
        return issues;
    }
    if (study.questions.length > 1) {
        issues.push({
            id: 'single-question',
            label: 'В исследовании должен быть ровно один вопрос: оставьте один',
            field: 'questions',
            target: { kind: 'questions' },
        });
    }
    study.questions.forEach((question, index) => {
        const number = index + 1;
        if (!question.text.trim()) {
            issues.push({
                id: question.id + '-text',
                label: 'Вопрос ' + number + ': заполните текст',
                field: 'questions[' + index + '].text',
                target: { kind: 'question', questionId: question.id },
            });
        }
        if (!questionHasSources(question)) {
            issues.push({
                id: question.id + '-materials',
                label: 'Вопрос ' + number + ': нужен материал',
                field: 'questions[' + index + '].materials',
                target: { kind: 'question', questionId: question.id },
            });
            if (!canSupplement(question)) {
                issues.push({
                    id: question.id + '-readonly-materials',
                    label: 'Вопрос ' + number + ': только использование, материалы недоступны для дополнения',
                    target: { kind: 'question', questionId: question.id },
                });
            }
        }
    });
    return issues;
}

export function issuesFromFieldErrors(fieldErrors: Record<string, string> | undefined, study: ResearchStudy): ReadinessIssue[] {
    if (!fieldErrors) return [];
    const issues: ReadinessIssue[] = [];
    for (const [field, code] of Object.entries(fieldErrors)) {
        if (field === 'title') {
            issues.push({ id: 'server-title', label: 'Сервер: укажите название (' + code + ')', field, target: { kind: 'title' } });
        } else if (field === 'questions') {
            issues.push({
                id: 'server-questions',
                label: code === 'single_question_required'
                    ? 'Сервер: в исследовании должен быть ровно один вопрос'
                    : 'Сервер: добавьте вопрос (' + code + ')',
                field,
                target: { kind: 'questions' },
            });
        } else {
            const match = /^questions\[(\d+)\](?:\.(.+))?$/.exec(field);
            const index = match ? Number(match[1]) : -1;
            const question = index >= 0 ? study.questions[index] : undefined;
            if (question) {
                issues.push({
                    id: 'server-' + field,
                    label: 'Вопрос ' + (index + 1) + ': ' + (code === 'material_required' ? 'нужен материал'
                        : code === 'question_text_required' ? 'заполните текст' : code),
                    field,
                    target: { kind: 'question', questionId: question.id },
                });
            }
        }
    }
    return issues;
}

export function studyEditable(study: ResearchStudy): boolean {
    return study.status === 'draft' || canSupplement(study);
}

export function questionEditable(question: ResearchQuestion): boolean {
    return question.status === 'draft' || canSupplement(question);
}

export function confidencePercent(confidence: number): number {
    return Math.round(Math.max(0, Math.min(1, confidence)) * 100);
}

export function confidenceLabel(confidence: number): string {
    if (confidence >= 0.75) return 'Высокая';
    if (confidence >= 0.45) return 'Средняя';
    return 'Низкая';
}

export function confidenceTone(confidence: number): 'high' | 'medium' | 'low' {
    if (confidence >= 0.75) return 'high';
    if (confidence >= 0.45) return 'medium';
    return 'low';
}

function fallbackPolicy(authorDid: string): Policy {
    return {
        id: '',
        version: 1,
        permissions: { view: true, use: true, derive: false, supplement: false },
        authorDid,
        origin: { kind: 'author_default' },
        fixed: false,
        fixedAt: null,
    };
}

export function statementResultKey(source: StatementResultSource): StatementResultKey {
    return {
        run: { id: source.run.id, version: source.run.version },
        question: { id: source.question.id, version: source.question.version },
    };
}

export function statementResultKeyId(key: StatementResultKey): string {
    return key.run.id + ':' + key.run.version + ':' + key.question.id + ':' + key.question.version;
}

export function statementSourceFromReport(
    report: ResearchReport,
    answer: ReportAnswer,
    options: {
        researchPolicy?: Policy;
        run?: ResearchRun | null;
        materialPolicies?: Record<string, Policy>;
    } = {},
): StatementResultSource {
    const researchPolicy = options.researchPolicy
        ? clonePolicy(options.researchPolicy)
        : fallbackPolicy(report.executorDid);
    const run = options.run;
    const executor = run?.executor ?? report.executor;
    const runNumber = run?.number ?? report.runNumber;
    return {
        research: {
            id: report.researchId,
            version: report.researchVersion,
            title: report.researchTitle,
            policy: researchPolicy,
        },
        question: {
            id: answer.question.id,
            version: answer.question.version,
            text: answer.questionText,
            authors: answer.authors.map(cloneAuthor),
        },
        run: {
            id: report.runId,
            version: report.run?.version ?? run?.version ?? 1,
            number: runNumber,
            startedAt: run?.startedAt ?? report.createdAt,
            completedAt: run?.completedAt ?? null,
            executorDid: run?.executorDid ?? report.executorDid,
            executor: { ...(executor ?? agentFromDid(report.executorDid)) },
        },
        result: {
            id: report.id,
            version: report.version,
            createdAt: report.createdAt,
            executorDid: report.executorDid,
            executor: { ...report.executor },
            signature: report.signature ? cloneSignature(report.signature) : undefined,
        },
        status: answer.status,
        confidence: answer.confidence,
        confidenceExplanation: answer.confidenceExplanation,
        answer: answer.answer,
        model: cloneModelExchange(answer.model),
        evidence: answer.evidence.map(evidence => {
            const key = evidence.material.id + ':' + evidence.material.version;
            return {
                fragment: evidence.fragment,
                material: { ...evidence.material },
                title: evidence.materialTitle,
                kind: evidence.materialKind,
                authors: evidence.materialAuthors.map(cloneAuthor),
                authorDid: evidence.materialAuthorDid,
                signature: cloneSignature(evidence.materialSignature),
                policy: clonePolicy(options.materialPolicies?.[key] ?? researchPolicy),
            };
        }),
    };
}

export function statementProposalTitle(results: StatementResultSource[]): string {
    if (!results.length) return 'Утверждение';
    if (results.length === 1) {
        const first = results[0];
        const question = first.question.text.trim();
        return question ? first.research.title + ': ' + question : first.research.title;
    }
    const studies = new Set(results.map(item => item.research.id)).size;
    return 'Утверждение по ' + results.length + ' результатам' + (studies > 1 ? ' из ' + studies + ' исследований' : '');
}

export function statementProposalText(results: StatementResultSource[]): string {
    return results.map(source => {
        const answer = source.answer.trim();
        if (answer) return answer;
        if (source.status === 'no_answer') return 'По вопросу «' + source.question.text + '» ответ не получен.';
        if (source.status === 'insufficient_data') return 'По вопросу «' + source.question.text + '» недостаточно данных.';
        if (source.status === 'failed') return 'Результат по вопросу «' + source.question.text + '» не сформирован из-за ошибки.';
        return source.question.text;
    }).join('\n\n');
}

function proposalHash(text: string): string {
    let hash = 2166136261;
    for (let index = 0; index < text.length; index++) {
        hash ^= text.charCodeAt(index);
        hash = Math.imul(hash, 16777619);
    }
    return (hash >>> 0).toString(16).padStart(8, '0');
}

export function buildStatementProposal(
    results: StatementResultSource[],
    basedOn?: Address | null,
    createdAt = new Date().toISOString(),
): StatementProposal {
    const cloned = results.map(cloneStatementSource);
    const sourceKeys = cloned.map(statementResultKey);
    const title = statementProposalTitle(cloned);
    const text = statementProposalText(cloned);
    const basis = basedOn ? basedOn.id + ':' + basedOn.version : 'new';
    const id = 'proposal-' + proposalHash([basis, title, text, ...sourceKeys.map(statementResultKeyId)].join('|'));
    return {
        id,
        title,
        text,
        results: cloned,
        sourceKeys,
        createdAt,
        basedOn: basedOn ? { ...basedOn } : null,
    };
}

export function statementContextOf(statement: Statement): StatementContext {
    const seen = new Set<string>();
    const researchLinks: StatementContext['researchLinks'] = [];
    for (const source of statement.results) {
        if (seen.has(source.research.id)) continue;
        seen.add(source.research.id);
        researchLinks.push({
            research: { id: source.research.id, version: source.research.version },
            title: source.research.title,
        });
    }
    return {
        id: statement.id,
        version: statement.version,
        title: statement.title,
        text: statement.text,
        researchLinks,
    };
}

export function computeStatementFreshness(
    statement: Pick<Statement, 'results'>,
    currentStudies: Array<{ id: string; version: VersionValue; title: string; view?: boolean }>,
): StatementFreshness {
    const reasons: StatementFreshnessReason[] = [];
    const seen = new Set<string>();
    for (const source of statement.results) {
        const id = source.research.id;
        if (seen.has(id)) continue;
        seen.add(id);
        const current = currentStudies.find(item => item.id === id);
        if (!current || current.view === false) {
            reasons.push({
                code: 'research_unavailable',
                research: { id, version: source.research.version },
                title: source.research.title,
                message: 'Исследование «' + source.research.title + '» больше недоступно. Требуется обновить утверждение.',
            });
        } else if (!sameVersion(current.version, source.research.version)) {
            reasons.push({
                code: 'research_changed',
                research: { id, version: source.research.version },
                title: current.title || source.research.title,
                currentVersion: current.version,
                message: 'Исследование «' + (current.title || source.research.title)
                    + '» изменено: в утверждении версия ' + versionLabel(source.research.version)
                    + ', текущая версия ' + versionLabel(current.version) + '. Требуется обновить утверждение.',
            });
        }
    }
    return { outdated: reasons.length > 0, reasons };
}

export function runsNewestFirst(runs: ResearchRun[]): ResearchRun[] {
    return [...runs].sort((a, b) => b.number - a.number);
}

export function unfinishedRun(run: ResearchRun | undefined | null): boolean {
    return !!run && run.state !== 'succeeded' && run.state !== 'failed';
}

export function addressLabel(address: Address | null | undefined): string {
    return address ? address.id + ':' + address.version : '';
}

export function sameAddress(a: Address | null | undefined, b: Address | null | undefined): boolean {
    return !!a && !!b && a.id === b.id && sameVersion(a.version, b.version);
}

export function materialHasNewer(material: Pick<MaterialVersion, 'version' | 'latestVersion'>): boolean {
    if (sameVersion(material.version, material.latestVersion)) return false;
    if (typeof material.version === 'number' && typeof material.latestVersion === 'number') {
        return material.latestVersion > material.version;
    }
    return true;
}
