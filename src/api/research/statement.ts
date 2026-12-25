import type { Address, VersionValue } from './version.ts';
import type {
    MaterialVersion, Policy, ReportAnswer, ResearchReport, ResearchRun, Statement, StatementContext,
    StatementFreshness, StatementFreshnessReason, StatementProposal, StatementResultKey, StatementResultSource,
} from './types.ts';
import { agentFromDid } from './labels.ts';
import { cloneAuthor, cloneModelExchange, clonePolicy, cloneSignature, cloneStatementSource } from './clone.ts';
import { sameVersion, versionLabel } from './version.ts';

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
