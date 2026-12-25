// ?????????????? ??????? API v2 ? ??????? ?????? ? ???????????.

import { isRecord } from '../contract.ts';
import {
    type Address, type AgentRef, type AnswerStatus, type Author, type Policy, type ReportAnswer, type ReportEvidence,
    type ResearchQuestion, type ResearchReport, type ResearchRun, type ResearchStudy, type RunQuestionSnapshot,
    type RunState, type Signature, type Statement, type VersionValue,
} from '../research-model.ts';
import {
    mapAddress, mapKeyAddress, mapModelExchange, mapPolicy, mapRights, mapSignature, mapStatementContext,
    mapStatementSource, mapSummary,
    type Raw,
} from './http-codec.ts';

export type RecordMapperDeps = {
    agentName: (did: string) => string;
    agent: (did: string) => AgentRef;
    mapAuthors: (raw: Raw) => Author[];
    mapSignatures: (raw: Raw) => Signature[];
    localFlags: Map<string, { favorite?: boolean; archived?: boolean }>;
    currentMe: () => AgentRef | undefined;
    runVersions: Map<string, Address>;
    runReportAddresses: Map<string, Address>;
    runCacheNumbers: Map<string, number>;
    reportCache: Map<string, ResearchReport>;
    statementCache: Map<string, Statement>;
    statementVersionCache: Map<string, VersionValue>;
};

function idKey(ref: Address) {
    return ref.id + ':' + ref.version;
}

export function createRecordMappers(deps: RecordMapperDeps) {
    const {
        agentName, agent, mapAuthors, mapSignatures, localFlags, runVersions, runReportAddresses,
        runCacheNumbers, reportCache, statementCache, statementVersionCache,
    } = deps;

        function mapStudySummary(raw: Raw, origin: ResearchStudy['origin'] = { kind: 'empty' }): ResearchStudy {
            const content = (isRecord(raw.content) ? raw.content : {}) as Raw;
            const questionRefs: Address[] = Array.isArray(content.questions) ? content.questions.map(mapAddress) : [];
            const address = mapKeyAddress(raw.key);
            const homeDid = String(raw.homeDid ?? '');
            const flags = localFlags.get(address.id);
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
                id: address.id,
                version: address.version,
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
                owned: rights.basis === 'author' || (!!deps.currentMe() && homeDid === deps.currentMe()!.did),
                favorite: flags?.favorite ?? false,
                archived: flags?.archived ?? false,
                latestSuccessfulRunId: null,
                additionalFields,
                extraFields: extraSchema.length ? extraFields : undefined,
                extraSchema: extraSchema.length ? extraSchema : undefined,
                origin,
            };
        }


        function mapRunRaw(raw: Raw, fallbackNumber?: number): ResearchRun {
            const content = (isRecord(raw.content) ? raw.content : {}) as Raw;
            const questionsRaw = Array.isArray(content.questions) ? content.questions : [];
            const snapshotQuestions: RunQuestionSnapshot[] = questionsRaw.map((item: Raw) => {
                const authors = mapAuthors(item);
                const questionAddress = mapAddress(isRecord(item.question) ? item.question : {});
                return {
                    id: questionAddress.id,
                    version: questionAddress.version,
                    position: Number(item.position ?? 0),
                    text: String(item.text ?? ''),
                    authors,
                    policy: mapPolicy(item.policy ?? {}),
                    statements: Array.isArray(item.statements) ? item.statements.map(mapStatementContext) : undefined,
                    materials: (Array.isArray(item.materials) ? item.materials : []).map((material: Raw) => {
                        const materialAddress = mapAddress(isRecord(material.material) ? material.material : {});
                        return {
                        id: materialAddress.id,
                        version: materialAddress.version,
                        title: String(material.title ?? ''),
                        kind: material.kind === 'geojson' ? 'geojson' as const : 'document' as const,
                        authors: mapAuthors(material),
                        policy: mapPolicy(material.policy ?? {}),
                        payloadHash: String(material.payloadHash ?? ''),
                        };
                    }),
                };
            });
            const state: RunState = ['queued', 'running', 'succeeded', 'failed'].includes(content.state)
                ? content.state : 'failed';
            const startedAt = String(content.startedAt ?? raw.createdAt ?? '');
            const completedAt = typeof content.completedAt === 'string' ? content.completedAt : null;
            const executorDid = String(content.executorDid ?? raw.homeDid ?? '');
            const report = isRecord(content.report) ? mapAddress(content.report) : null;
            const runAddress = mapKeyAddress(raw.key);
            const runId = runAddress.id;
            const version = runAddress.version;
            const researchAddress = mapAddress(isRecord(content.research) ? content.research : {});
            const number = fallbackNumber ?? 0;
            const signatures = mapSignatures(raw);
            const signature = [...signatures].reverse().find(item => item.role === 'author' || item.role === 'coauthor') ?? signatures[signatures.length - 1];
            const result: ResearchRun = {
                id: runId, version, number,
                researchId: researchAddress.id,
                researchVersion: researchAddress.version,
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
            const reportAddress = mapKeyAddress(raw.key);
            const result: ResearchReport = {
                id: reportAddress.id, version: reportAddress.version, homeDid: String(raw.homeDid ?? ''),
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
            const address = isRecord(raw.key)
                ? mapAddress(raw.key)
                : mapAddress({ id: raw.id, version: raw.version });
            const sourceResults = Array.isArray(content.results) ? content.results : Array.isArray(raw.results) ? raw.results : [];
            const id = address.id;
            const version = address.version;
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

        function rememberStatement(raw: Raw, headerEtag?: string, updateLatest = true): Statement {
            const mapped = mapStatementRaw(raw);
            if (headerEtag && !mapped.etag) mapped.etag = headerEtag;
            statementCache.set(idKey(mapped), mapped);
            if (updateLatest || !statementVersionCache.has(mapped.id)) {
                statementVersionCache.set(mapped.id, mapped.version);
            }
            return mapped;
        }

    return {
        mapStudySummary, mapRunRaw, mapHistoryRun, mapReportRaw, rememberReport,
        mapStatementRaw, rememberStatement,
    };
}
