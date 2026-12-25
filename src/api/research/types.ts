import type { Address, VersionValue } from './version.ts';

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
