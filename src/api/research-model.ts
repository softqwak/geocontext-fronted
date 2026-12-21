// Модель исследования, выровненная по HTTP-контракту API v2
// (docs/service-foundations.md и docs/service-foundations.openapi.json сервера GeoContext).

export type Address = { id: string; version: number };
export type VersionRef = Address;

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
    firstVersion: number;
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
    latestVersion: number;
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
    sourceVersion: number;
};

export type ResearchQuestion = Address & {
    homeDid: string;
    text: string;
    materials: MaterialVersion[];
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
    source?: { type: 'template' | 'research'; id: string; version: number; title: string };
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
    version: number;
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
    | { kind: 'template'; id: string; version: number }
    | { kind: 'copy'; id: string; version: number };

export type RunState = 'queued' | 'running' | 'succeeded' | 'failed';

export type RunProgress = { step: string; completed: number; total: number };

export type RunQuestionSnapshot = Address & {
    position: number;
    text: string;
    authors: Author[];
    policy: Policy;
    materials: {
        id: string;
        version: number;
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
    researchVersion: number;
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
    researchVersion: number;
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
    saveAsTemplate(id: string, version?: number): Promise<ResearchTemplate>;
    counterparties(): Promise<Counterparty[]>;
    library(): Promise<MaterialVersion[]>;
    searchLibrary(query: string, mode: 'fulltext' | 'semantic'): Promise<MaterialVersion[]>;
    material(ref: Address): Promise<MaterialVersion>;
    materialContent(ref: Address): Promise<MaterialContent>;
    uploadMaterial(file: File, policy: PolicyDraft): Promise<MaterialVersion>;
    startRun(id: string, version: number, options?: StartRunOptions): Promise<ResearchRun>;
    runStatus(ref: Address): Promise<ResearchRun>;
    runs(id: string): Promise<ResearchRun[]>;
    run(ref: Address): Promise<ResearchRun>;
    divergence(id: string): Promise<DivergenceView>;
    report(runId: string): Promise<ResearchReport>;
    reportsFor(researchId: string): Promise<ResearchReport[]>;
    exportReport(runId: string, format: 'json' | 'geojson'): Promise<object>;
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

export function shortDid(did: string) {
    if (did.length <= 30) return did;
    return did.slice(0, 17) + '...' + did.slice(-8);
}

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

export function cloneQuestion(question: ResearchQuestion): ResearchQuestion {
    return {
        ...question,
        authors: question.authors.map(cloneAuthor),
        signatures: question.signatures.map(cloneSignature),
        policy: clonePolicy(question.policy),
        rights: cloneRights(question.rights),
        materials: question.materials.map(cloneMaterial),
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

export function questionStatus(question: ResearchQuestion): QuestionStatus {
    if (question.status === 'draft' || !question.authors.length) return { key: 'draft', label: 'Черновик' };
    if (!canSupplement(question)) return { key: 'readonly', label: 'Только использование' };
    if (!question.text.trim()) return { key: 'draft', label: 'Черновик' };
    if (!question.materials.length) return { key: 'needs_material', label: 'Нужен материал' };
    return { key: 'ready', label: 'Готов' };
}

export function questionReady(question: ResearchQuestion): boolean {
    if (question.status === 'draft') return false;
    if (!question.text.trim() || !question.materials.length) return false;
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
        issues.push({ id: 'no-questions', label: 'Добавьте хотя бы один вопрос', field: 'questions', target: { kind: 'questions' } });
        return issues;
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
        if (!question.materials.length) {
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
            issues.push({ id: 'server-questions', label: 'Сервер: добавьте вопрос (' + code + ')', field, target: { kind: 'questions' } });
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
    return !!a && !!b && a.id === b.id && a.version === b.version;
}
