// ????-???????: ???????, ?????? ? ???????????.

import { ApiError } from '../api.ts';
import { parseGeo } from '../../features/map/geo.ts';
import {
    buildStatementProposal, cloneAuthor, clonePolicy, cloneSignature, cloneStatement, cloneStatementContext,
    cloneStatementSource, computeStatementFreshness, fullPermissions, parseVersionValue, sameVersion,
    statementResultKeyId, statementSourceFromReport,
    type Address, type AnswerStatus, type AgentRef, type MaterialVersion, type Policy, type PolicyDraft,
    type ProposeStatementInput, type ReportAnswer, type ReportEvidence, type ResearchReport, type ResearchRun,
    type ResearchStudy, type RunQuestionSnapshot, type Statement, type StatementFreshness, type StatementProposal,
    type StatementResultCandidate, type StatementResultKey, type StatementResultSource, type StatementSnapshot,
    type VersionValue,
} from '../research-model.ts';
import {
    findStudy, hash64, latestByChain, makeAuthor, makePolicy, makeSignature, newVersion, nextPolicyId,
    ownRights, projectAuthor, rightsFor, sameVersionText, storedMaterial,
    type Database,
} from './research-demo-shared.ts';

export function findRun(db: Database, ref: Address): ResearchRun {
    const run = db.runs.find(item => item.id === ref.id && sameVersionText(item.version, ref.version))
        ?? db.runs.find(item => item.id === ref.id);
    if (!run) throw new ApiError(404, 'not_found');
    return run;
    }

export function summarizeAnswers(answers: ReportAnswer[]) {
    const statusCounts: Record<string, number> = {};
    for (const answer of answers) statusCounts[answer.status] = (statusCounts[answer.status] ?? 0) + 1;
    const answeredCount = answers.filter(answer => answer.status === 'answered').length;
    const averageConfidence = answers.length
        ? answers.reduce((sum, answer) => sum + answer.confidence, 0) / answers.length : 0;
    return {
        questionCount: answers.length, answeredCount,
        averageConfidence: Math.round(averageConfidence * 1000) / 1000,
        evidenceCount: answers.reduce((sum, answer) => sum + answer.evidence.length, 0),
        statusCounts,
    };
    }

export function buildReport(db: Database, run: ResearchRun, at: string): ResearchReport {
    const answers: ReportAnswer[] = run.snapshot.questions.map(question => {
        const evidence: ReportEvidence[] = question.materials.flatMap(materialRef => {
            const stored = db.materials.find(item => item.id === materialRef.id && sameVersionText(item.version, materialRef.version));
            if (!stored) return [];
            const fragment = stored.kind === 'geojson'
                ? 'Геометрия слоя ' + stored.name + ', редакция ' + stored.version + ' (demo).'
                : (stored.text || '').replace(/\s+/g, ' ').trim().slice(0, 220);
            const signature = stored.signatures[stored.signatures.length - 1]
                ?? makeSignature(stored.homeDid, 'author', stored.createdAt, stored.version, stored.name);
            return [{
                fragment, material: { id: stored.id, version: stored.version },
                materialTitle: stored.name, materialKind: stored.kind,
                materialAuthorDid: stored.author.did,
                materialAuthors: stored.authors.map(cloneAuthor),
                materialSignature: { ...signature },
            }];
        });
        const hasGeo = evidence.some(item => item.materialKind === 'geojson');
        const confidence = evidence.length
            ? Math.min(0.94, Math.max(0.25, 0.4 + evidence.length * 0.17 + (hasGeo ? 0.08 : 0))) : 0.15;
        const status: AnswerStatus = evidence.length === 0 ? 'insufficient_data'
            : confidence >= 0.45 ? 'answered' : 'partial';
        return {
            question: { id: question.id, version: question.version },
            position: question.position,
            questionText: question.text,
            authors: question.authors.map(cloneAuthor),
            status, confidence: Math.round(confidence * 100) / 100,
            confidenceExplanation: evidence.length > 1
                ? 'Вывод подтверждён несколькими материалами, часть данных требует проверки.'
                : evidence.length === 1
                    ? 'Использован один материал, уверенность ограничена полнотой источника.'
                    : 'В зафиксированных материалах вопроса недостаточно сведений.',
            answer: evidence.length
                ? 'По материалам вопроса: ' + question.text.replace(/\?$/, '') + '. Сводка построена по зафиксированным версиям источников.'
                : '',
            evidence,
        };
    });
    const id = 'report-' + run.id;
    const reportVersion = newVersion();
    const signature = makeSignature(run.executorDid, 'author', at, reportVersion, id + '|' + run.researchVersion);
    const report: ResearchReport = {
        id, version: reportVersion, homeDid: run.executorDid,
        runId: run.id, run: { id: run.id, version: run.version },
        researchId: run.researchId, research: { id: run.researchId, version: run.researchVersion },
        researchTitle: run.snapshot.title, researchVersion: run.researchVersion,
        runNumber: run.number, createdAt: at,
        executor: { ...run.executor }, executorDid: run.executorDid,
        signature, researchAuthors: (run.snapshot.researchAuthors ?? run.snapshot.questions[0]?.authors ?? []).map(cloneAuthor),
        summary: summarizeAnswers(answers), answers,
        etag: '"' + hash64(id + ':' + reportVersion) + '"',
    };
    db.reports.unshift(report);
    return report;
    }

export function completeRun(db: Database, run: ResearchRun, me: AgentRef, epoch: () => string): ResearchRun {
    const at = epoch();
    run.state = 'succeeded';
    run.completedAt = at;
    run.updatedAt = at;
    const report = buildReport(db, run, at);
    const study = findStudy(db, run.researchId);
    run.report = { id: report.id, version: report.version };
    run.reportId = report.id;
    run.signature = { ...report.signature };
    run.progress = { step: 'Готово', completed: 4, total: 4 };
    study.latestSuccessfulRunId = run.id;
    study.updatedAt = at;
    return run;
    }

export function advanceRun(db: Database, run: ResearchRun, me: AgentRef, epoch: () => string): ResearchRun {
    if (run.state === 'succeeded' || run.state === 'failed') return run;
    const at = epoch();
    if (run.state === 'queued') {
        run.state = 'running';
        run.progress = { step: 'Подготовка ответа', completed: 2, total: 4 };
        run.updatedAt = at;
        return run;
    }
    if (run.failure) {
        run.state = 'failed';
        run.completedAt = at;
        run.updatedAt = at;
        run.progress = { step: 'Ошибка', completed: 2, total: 4 };
        return run;
    }
    return completeRun(db, run, me, epoch);
    }

export function reportByRun(db: Database, runRef: string): ResearchReport {
    const [id] = runRef.split(':');
    const run = db.runs.find(item => item.id === id);
    if (!run || run.state !== 'succeeded' || !run.report) throw new ApiError(409, 'conflict');
    const report = db.reports.find(item => item.runId === run.id && item.id === run.report!.id)
        ?? db.reports.find(item => item.runId === run.id);
    if (!report) throw new ApiError(404, 'not_found');
    return report;
    }

export function exportGeoJson(db: Database, report: ResearchReport) {
    const features: unknown[] = [];
    const seen = new Set<string>();
    for (const answer of report.answers) {
        for (const evidence of answer.evidence) {
            const key = evidence.material.id + ':' + evidence.material.version;
            if (seen.has(key)) continue;
            seen.add(key);
            const stored = db.materials.find(item => item.id === evidence.material.id && sameVersionText(item.version, evidence.material.version));
            if (!stored || stored.kind !== 'geojson' || !stored.content.geoJson) continue;
            try {
                features.push(...parseGeo(JSON.stringify(stored.content.geoJson)).features);
            } catch { /* пропускаем повреждённый слой */ }
        }
    }
    return { type: 'FeatureCollection', features };
    }

export function statementByRef(db: Database, ref: Address | string): Statement {
    let id = '';
    let version: VersionValue | undefined;
    if (typeof ref === 'string') {
        const separator = ref.indexOf(':');
        if (separator >= 0) {
            id = ref.slice(0, separator);
            version = parseVersionValue(ref.slice(separator + 1));
        } else {
            id = ref;
        }
    } else {
        id = ref.id;
        version = ref.version;
    }
    const versions = db.statements.filter(item => item.id === id);
    const found = version !== undefined
        ? versions.find(item => sameVersionText(item.version, version!))
        : latestByChain(versions);
    if (!found) throw new ApiError(404, 'not_found');
    return found;
    }

export function projectStatement(statement: Statement, me: AgentRef): Statement {
    const result = cloneStatement(statement);
    result.authors = result.authors.map(projectAuthor);
    result.results = result.results.map(source => ({
        ...source,
        question: {
            ...source.question,
            authors: source.question.authors.map(projectAuthor),
        },
        evidence: source.evidence.map(item => ({
            ...item,
            authors: item.authors.map(projectAuthor),
        })),
    }));
    result.rights = rightsFor(statement.homeDid, me, statement.policy);
    return result;
    }

export function statementAccessible(statement: Statement, me: AgentRef): boolean {
    return !!rightsFor(statement.homeDid, me, statement.policy).permissions.view;
    }

export function statementFreshness(db: Database, statement: Statement, me: AgentRef): StatementFreshness {
    const current = db.studies.map(study => ({
        id: study.id,
        version: study.version,
        title: study.title,
        view: !!rightsFor(study.homeDid, me, study.policy).permissions.view,
    }));
    return computeStatementFreshness(statement, current);
    }

export function statementSnapshot(db: Database, statement: Statement, me: AgentRef): StatementSnapshot {
    const projected = projectStatement(statement, me);
    return {
        data: projected,
        etag: projected.etag || ('"' + hash64(projected.id + ':' + projected.version) + '"'),
        freshness: statementFreshness(db, projected, me),
    };
    }

export function statementMaterialPolicies(db: Database): Record<string, Policy> {
    const map: Record<string, Policy> = {};
    for (const material of db.materials) {
        map[material.id + ':' + material.version] = clonePolicy(material.policy);
    }
    return map;
    }

export function sourceFromReportFor(db: Database, report: ResearchReport, answer: ReportAnswer): StatementResultSource {
    const study = db.studies.find(item => item.id === report.researchId);
    const run = db.runs.find(item => item.id === report.runId
        && (report.run?.version === undefined || sameVersionText(item.version, report.run.version)))
        ?? db.runs.find(item => item.id === report.runId);
    return statementSourceFromReport(report, answer, {
        researchPolicy: study?.policy,
        run,
        materialPolicies: statementMaterialPolicies(db),
    });
    }

export function statementCandidatesList(db: Database, me: AgentRef): StatementResultCandidate[] {
    const candidates: StatementResultCandidate[] = [];
    const reports = [...db.reports].sort((a, b) => b.createdAt.localeCompare(a.createdAt));
    for (const report of reports) {
        const study = db.studies.find(item => item.id === report.researchId);
        if (!study || !rightsFor(study.homeDid, me, study.policy).permissions.view) continue;
        for (const answer of report.answers) {
            const source = sourceFromReportFor(db, report, answer);
            const resultKey = {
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
    return candidates;
    }

export function resolveStatementSources(db: Database, me: AgentRef, keys: StatementResultKey[]): StatementResultSource[] {
    if (!keys.length) throw new ApiError(422, 'validation_failed');
    const result: StatementResultSource[] = [];
    const seen = new Set<string>();
    for (const key of keys) {
        const keyId = statementResultKeyId(key);
        if (seen.has(keyId)) continue;
        seen.add(keyId);
        const report = db.reports.find(item => item.runId === key.run.id
            && (item.run?.version === undefined || sameVersionText(item.run.version, key.run.version)))
            ?? db.reports.find(item => item.runId === key.run.id);
        if (!report) throw new ApiError(404, 'not_found');
        const study = db.studies.find(item => item.id === report.researchId);
        if (!study || !rightsFor(study.homeDid, me, study.policy).permissions.view) throw new ApiError(404, 'not_found');
        const answer = report.answers.find(item => item.question.id === key.question.id
            && sameVersionText(item.question.version, key.question.version))
            ?? report.answers.find(item => item.question.id === key.question.id);
        if (!answer) throw new ApiError(404, 'not_found');
        result.push(sourceFromReportFor(db, report, answer));
    }
    return result;
    }

export function proposeStatementFor(db: Database, me: AgentRef, input: ProposeStatementInput, epoch: () => string): StatementProposal {
    if (input.basedOn) {
        const base = statementByRef(db, input.basedOn);
        if (!statementAccessible(base, me)) throw new ApiError(404, 'not_found');
    }
    const sources = resolveStatementSources(db, me, input.results);
    return buildStatementProposal(sources, input.basedOn ?? null, epoch());
    }

export function acceptStatementFor(
    db: Database, me: AgentRef, proposal: StatementProposal, policyDraft: PolicyDraft | undefined, epoch: () => string,
    ): Statement {
    if (!proposal.results.length) throw new ApiError(422, 'validation_failed');
    const at = epoch();
    const sources = proposal.results.map(cloneStatementSource);
    const base = proposal.basedOn ? statementByRef(db, proposal.basedOn) : undefined;
    if (base && !statementAccessible(base, me)) throw new ApiError(404, 'not_found');
    let statement: Statement;
    if (base) {
        const latest = latestByChain(db.statements.filter(item => item.id === base.id)) ?? base;
        const version = newVersion();
        const authors = latest.authors.map(cloneAuthor);
        const alreadyAuthor = authors.some(author => author.did === me.did);
        if (!alreadyAuthor) authors.push(makeAuthor(me.did, 'coauthor', at, version));
        statement = {
            ...cloneStatement(latest),
            version,
            title: proposal.title,
            text: proposal.text,
            results: sources,
            authors,
            editorDid: alreadyAuthor ? null : me.did,
            signatures: [...latest.signatures.map(cloneSignature),
                makeSignature(me.did, alreadyAuthor ? 'author' : 'editor', at, version, latest.id + ':' + version + ':' + proposal.title)],
            status: 'signed',
            updatedAt: at,
            previous: { id: latest.id, version: latest.version },
            derivedFrom: { id: latest.id, version: latest.version },
            etag: '"' + hash64(latest.id + ':' + version + ':' + at) + '"',
        };
    } else {
        const id = crypto.randomUUID();
        const version = newVersion();
        const permissions = policyDraft?.permissions ? { ...policyDraft.permissions } : fullPermissions();
        const policy = makePolicy(nextPolicyId('pol-statement'), permissions, me.did, at, { kind: 'author_explicit' }, true);
        statement = {
            id,
            version,
            homeDid: me.did,
            title: proposal.title,
            text: proposal.text,
            results: sources,
            authors: [makeAuthor(me.did, 'author', at, version)],
            editorDid: null,
            signatures: [makeSignature(me.did, 'author', at, version, id + ':' + version + ':' + proposal.title)],
            policy,
            rights: ownRights(),
            status: 'signed',
            createdAt: at,
            updatedAt: at,
            previous: null,
            derivedFrom: null,
            etag: '"' + hash64(id + ':' + version + ':' + at) + '"',
        };
    }
    db.statements.push(statement);
    return statement;
    }

export function exportStatementGeoJson(db: Database, statement: Statement) {
    const features: unknown[] = [];
    const seen = new Set<string>();
    for (const source of statement.results) {
        for (const evidence of source.evidence) {
            const key = evidence.material.id + ':' + evidence.material.version;
            if (seen.has(key)) continue;
            seen.add(key);
            const stored = db.materials.find(item => item.id === evidence.material.id && sameVersionText(item.version, evidence.material.version));
            if (!stored || stored.kind !== 'geojson' || !stored.content.geoJson) continue;
            try {
                features.push(...parseGeo(JSON.stringify(stored.content.geoJson)).features);
            } catch { /* пропускаем повреждённый слой */ }
        }
    }
    return { type: 'FeatureCollection', features };
    }

export function currentPermissions(db: Database, objectId: string, version: VersionValue): Policy | undefined {
    const study = db.studies.find(item => item.id === objectId && sameVersionText(item.version, version));
    if (study) return study.policy;
    const question = db.counterpartyQuestions.find(item => item.id === objectId && sameVersionText(item.version, version));
    if (question) return question.policy;
    return db.materials.find(item => item.id === objectId && sameVersionText(item.version, version))?.policy;
    }
