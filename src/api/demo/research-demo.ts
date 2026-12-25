// ????-??????? ???????????? (API v2). ????????? ?????? ResearchApi.
// ????, ???????? ? ??????? ???????? ? ???????? ??????.

import { ApiError } from '../api.ts';
import type { Session } from '../contract.ts';
import { parseGeo } from '../../features/map/geo.ts';
import {
    buildStatementProposal, cloneAuthor, clonePolicy, cloneQuestion, cloneStatementContext,
    fullPermissions, runsNewestFirst, sameVersion,
    type Address, type AgentRef, type CreateStudyInput, type DivergenceView, type MaterialContent,
    type Counterparty, type Policy, type ResearchApi, type ResearchRun, type ResearchStudy, type ResearchTemplate,
    type RunQuestionSnapshot,
    type Statement,
} from '../research-model.ts';
import {
    DAY, DB_KEY, ME, ORION, VEGA, copy, day, findStudy, hash64, latestByChain, latestMaterials,
    makeAuthor, makePolicy, makeSignature, newVersion, nextPolicyId, normalize, ownRights, projectMaterial,
    projectQuestion, projectStudy, projectTemplate, publicSnapshot, rightsFor, sameRefs, sameVersionText,
    signQuestion, storedMaterial, exampleMaterial,
    type Database,
} from './research-demo-shared.ts';
import { examples } from './research-demo-seed.ts';
import { createEmpty, deriveComposition, makeDerivedStudy, saveStudy } from './research-demo-study.ts';
import {
    acceptStatementFor, advanceRun, exportGeoJson, exportStatementGeoJson, findRun, proposeStatementFor,
    projectStatement, reportByRun, sourceFromReportFor, statementAccessible, statementByRef,
    statementCandidatesList, statementSnapshot,
} from './research-demo-runs.ts';

export function createDemoResearchApi(
    sessionProvider: Pick<{ session(): Promise<Session | null> }, 'session'>,
    storage: Storage = globalThis.localStorage ?? sessionStorage,
    now = Date.now,
): ResearchApi {
    async function currentAgent(): Promise<AgentRef> {
        const session = await sessionProvider.session();
        if (!session) throw new ApiError(401, 'unauthenticated');
        const known = session.agent.id === ME.did.replace('did:cybercore:demo-', '') || session.agent.id === 'demo-agent'
            ? ME : undefined;
        return known ? { ...known, name: session.agent.name || known.name }
            : { did: 'did:cybercore:' + session.agent.id, name: session.agent.name };
    }

    async function transaction<T>(change: (db: Database) => T, write = false): Promise<T> {
        const raw = storage.getItem(DB_KEY);
        const db: Database = raw ? JSON.parse(raw) as Database : examples();
        normalize(db);
        const result = change(db);
        if (write) storage.setItem(DB_KEY, JSON.stringify(db));
        return result;
    }

    const epoch = () => new Date(now()).toISOString();
    const api: ResearchApi = {
        async currentAgent() {
            return currentAgent();
        },
        async list() {
            const me = await currentAgent();
            return transaction(db => db.studies
                .filter(study => study.status === 'signed' && rightsFor(study.homeDid, me, study.policy).permissions.view)
                .map(study => projectStudy(db, study, me)));
        },
        async get(id) {
            const me = await currentAgent();
            return transaction(db => {
                const study = findStudy(db, id);
                if (!rightsFor(study.homeDid, me, study.policy).permissions.view) throw new ApiError(404, 'not_found');
                return publicSnapshot(db, study, me);
            });
        },
        async create(input: CreateStudyInput) {
            const me = await currentAgent();
            return transaction(db => {
                let study: ResearchStudy;
                if (input.kind === 'empty') {
                    study = createEmpty(db, me, epoch, input.title);
                } else if (input.kind === 'template') {
                    const template = db.templates.find(item => item.id === input.id && sameVersionText(item.version, input.version));
                    if (!template) throw new ApiError(404, 'not_found');
                    if (template.questions.length !== 1) throw new ApiError(422, 'validation_failed', undefined, { questions: 'single_question_required' });
                    if (!rightsFor(template.homeDid, me, template.policy).permissions.derive) throw new ApiError(403, 'forbidden');
                    study = makeDerivedStudy(db, me, template, 'template', epoch(), { id: template.id, version: template.version });
                } else {
                    const source = findStudy(db, input.id);
                    if (!sameVersionText(source.version, input.version)) throw new ApiError(404, 'not_found');
                    if (source.questions.length !== 1) throw new ApiError(422, 'validation_failed', undefined, { questions: 'single_question_required' });
                    if (!rightsFor(source.homeDid, me, source.policy).permissions.view) throw new ApiError(404, 'not_found');
                    if (!rightsFor(source.homeDid, me, source.policy).permissions.derive) throw new ApiError(403, 'forbidden');
                    study = makeDerivedStudy(db, me, source, 'copy', epoch(), { id: source.id, version: source.version });
                }
                return publicSnapshot(db, study, me);
            }, true);
        },
        async save(id, input, etag) {
            const me = await currentAgent();
            return transaction(db => {
                const study = findStudy(db, id);
                const currentEtag = study.etag || ('"' + hash64(study.id + ':' + study.version) + '"');
                if (currentEtag !== etag) throw new ApiError(412, 'version_conflict');
                if (!rightsFor(study.homeDid, me, study.policy).permissions.view) throw new ApiError(404, 'not_found');
                const updated = saveStudy(db, study, input, me, epoch);
                const index = db.studies.findIndex(item => item.id === id);
                db.studies[index] = updated;
                return publicSnapshot(db, updated, me);
            }, true);
        },
        async remove(id, etag) {
            const me = await currentAgent();
            return transaction(db => {
                const study = findStudy(db, id);
                if (study.etag !== etag) throw new ApiError(412, 'version_conflict');
                if (study.homeDid !== me.did) throw new ApiError(403, 'forbidden');
                throw new ApiError(403, 'signed_immutable');
            });
        },
        async setArchived(id, archived, etag) {
            const me = await currentAgent();
            return transaction(db => {
                const study = findStudy(db, id);
                if (study.etag !== etag) throw new ApiError(412, 'version_conflict');
                if (study.homeDid !== me.did) throw new ApiError(403, 'forbidden');
                const at = epoch();
                const version = newVersion();
                study.archived = archived;
                study.updatedAt = at;
                study.previous = { id: study.id, version: study.version };
                study.version = version;
                study.etag = '"' + hash64(study.id + ':' + version + ':' + at) + '"';
                return publicSnapshot(db, study, me);
            }, true);
        },
        async setFavorite(id, favorite, etag) {
            const me = await currentAgent();
            return transaction(db => {
                const study = findStudy(db, id);
                if (study.etag !== etag) throw new ApiError(412, 'version_conflict');
                if (study.homeDid !== me.did) throw new ApiError(403, 'forbidden');
                study.favorite = favorite;
                return publicSnapshot(db, study, me);
            }, true);
        },
        async addCoauthor(id, questionId, etag) {
            const me = await currentAgent();
            return transaction(db => {
                const study = findStudy(db, id);
                if (study.etag !== etag) throw new ApiError(412, 'version_conflict');
                const question = study.questions.find(item => item.id === questionId);
                if (!question) throw new ApiError(404, 'not_found');
                if (!rightsFor(question.homeDid, me, question.policy).permissions.supplement) throw new ApiError(403, 'forbidden');
                if (question.authors.some(author => author.did === me.did)) return publicSnapshot(db, study, me);
                const at = epoch();
                const version = newVersion();
                const updatedQuestion = signQuestion(question, question.text, question.materials, question.policy, me.did, 'coauthor', at, version);
                updatedQuestion.authors = [...question.authors.map(cloneAuthor), makeAuthor(me.did, 'coauthor', at, version)];
                updatedQuestion.editorDid = null;
                const index = study.questions.findIndex(item => item.id === questionId);
                const researchVersion = newVersion();
                study.previous = { id: study.id, version: study.version };
                study.questions = [updatedQuestion];
                study.version = researchVersion;
                study.updatedAt = at;
                study.etag = '"' + hash64(study.id + ':' + researchVersion) + '"';
                study.links = [{ id: updatedQuestion.id, version: updatedQuestion.version }];
                study.signatures.push(makeSignature(me.did, 'editor', at, researchVersion, study.id + ':coauthor:' + questionId));
                study.editorDid = me.did;
                return publicSnapshot(db, study, me);
            }, true);
        },
        async templates() {
            const me = await currentAgent();
            return transaction(db => db.templates.map(template => projectTemplate(db, template, me)));
        },
        async saveAsTemplate(id, version) {
            const me = await currentAgent();
            return transaction(db => {
                const study = findStudy(db, id);
                if (version !== undefined && !sameVersionText(study.version, version)) throw new ApiError(409, 'conflict');
                if (!rightsFor(study.homeDid, me, study.policy).permissions.derive) throw new ApiError(403, 'forbidden');
                if (study.questions.length !== 1) throw new ApiError(422, 'validation_failed', undefined, { questions: 'single_question_required' });
                const at = epoch();
                const source: Address = { id: study.id, version: study.version };
                const templateVersion = newVersion();
                const questions = deriveComposition(db, me, study.questions, source, study.title, at);
                const authors = study.authors.map(author => makeAuthor(author.did, author.role, at, templateVersion, 'inherited', source));
                if (!authors.some(author => author.did === me.did)) authors.push(makeAuthor(me.did, 'coauthor', at, templateVersion));
                const template: ResearchTemplate = {
                    id: crypto.randomUUID(), version: templateVersion, homeDid: me.did,
                    title: study.title || 'Новый шаблон',
                    description: 'Сохранено из исследования ' + study.id,
                    questions, policy: {
                        ...clonePolicy(study.policy), id: nextPolicyId('pol-tpl'),
                        origin: { kind: 'derived', from: source }, fixed: true, fixedAt: at,
                    },
                    rights: ownRights(), authors,
                    signatures: [makeSignature(me.did, 'author', at, templateVersion, 'template')],
                    createdAt: at, updatedAt: at,
                    questionCount: questions.length,
                    materialCount: questions.reduce((sum, item) => sum + item.materials.length, 0),
                    derivedFrom: source,
                };
                db.templates.unshift(template);
                return projectTemplate(db, template, me);
            }, true);
        },
        async counterparties() {
            const me = await currentAgent();
            return transaction(db => [ORION, VEGA].filter(item => item.did !== me.did).map(item => {
                const materials = latestMaterials(db, material => material.homeDid === item.did
                    && material.policy.permissions.view && material.policy.permissions.use)
                    .map(material => projectMaterial(db, material, me));
                const questions = db.counterpartyQuestions
                    .filter(question => question.homeDid === item.did && question.policy.permissions.view && question.policy.permissions.use)
                    .map(question => projectQuestion(db, question, me));
                return {
                    agent: { ...item },
                    relation: item.did === ORION.did ? 'Связанный агент окружения' : 'Контрагент по кадастру',
                    materials, questions,
                } satisfies Counterparty;
            }));
        },
        async library() {
            const me = await currentAgent();
            return transaction(db => latestMaterials(db, material => material.homeDid === me.did
                && material.policy.permissions.view)
                .map(material => projectMaterial(db, material, me)));
        },
        async searchLibrary(query, mode) {
            const me = await currentAgent();
            return transaction(db => {
                const list = latestMaterials(db, material => material.homeDid === me.did && material.policy.permissions.view);
                const normalized = query.trim().toLowerCase();
                if (!normalized) return list.map(material => projectMaterial(db, material, me));
                const terms = [normalized];
                if (mode === 'semantic') {
                    for (const group of [['зел', 'парк', 'сквер', 'лес'], ['вод', 'берег', 'рек', 'набереж'], ['земл', 'участ', 'кадастр']]) {
                        if (group.some(term => normalized.includes(term))) terms.push(...group);
                    }
                }
                return list.filter(material => {
                    if (mode === 'semantic' && material.indexStatus && material.indexStatus !== 'indexed') return false;
                    const line = (material.name + ' ' + (material.text ?? '') + ' ' + JSON.stringify(material.geoJson ?? '')).toLowerCase();
                    return terms.some(term => line.includes(term));
                }).map(material => projectMaterial(db, material, me));
            });
        },
        async material(ref) {
            const me = await currentAgent();
            return transaction(db => projectMaterial(db, storedMaterial(db, ref), me));
        },
        async materialContent(ref) {
            await currentAgent();
            return transaction(db => copy(storedMaterial(db, ref).content));
        },
        async uploadMaterial(file, policyDraft) {
            const me = await currentAgent();
            if (file.size > 200000) throw new ApiError(413, 'too_large');
            const text = await file.text();
            const geo = /\.geojson$/i.test(file.name);
            if (geo) {
                try { parseGeo(text); } catch { throw new ApiError(422, 'validation_failed'); }
            } else if (!/\.(txt|md)$/i.test(file.name)) throw new ApiError(422, 'validation_failed');
            return transaction(db => {
                const at = epoch();
                const id = crypto.randomUUID();
                const permissions = { ...policyDraft.permissions };
                const policy = makePolicy(nextPolicyId('pol-mat'), permissions, me.did, at, { kind: 'author_explicit' });
                const content: MaterialContent = geo
                    ? { kind: 'geojson', title: file.name, mediaType: 'application/geo+json', geoJson: JSON.parse(text) }
                    : { kind: 'document', title: file.name, mediaType: file.type || 'text/plain', text };
                const stored = exampleMaterial({
                    id, version: newVersion(), title: file.name, kind: geo ? 'geojson' : 'document',
                    author: me, policy, content, createdAt: at, indexStatus: geo ? 'excluded' : 'indexed',
                });
                db.materials.unshift(stored);
                return projectMaterial(db, stored, me);
            }, true);
        },
        async startRun(id, version, options = {}) {
            const me = await currentAgent();
            return transaction(db => {
                const study = findStudy(db, id);
                if (!sameVersionText(study.version, version)) throw new ApiError(409, 'conflict');
                if (!rightsFor(study.homeDid, me, study.policy).permissions.view) throw new ApiError(404, 'not_found');
                if (!rightsFor(study.homeDid, me, study.policy).permissions.use) throw new ApiError(403, 'forbidden');
                for (const question of study.questions) {
                    const questionRights = rightsFor(question.homeDid, me, question.policy);
                    if (!questionRights.permissions.view) throw new ApiError(404, 'not_found');
                    if (!questionRights.permissions.use) throw new ApiError(403, 'forbidden');
                    for (const material of question.materials) {
                        const stored = storedMaterial(db, { id: material.id, version: material.version });
                        if (!rightsFor(stored.homeDid, me, stored.policy).permissions.view) throw new ApiError(404, 'not_found');
                        if (!rightsFor(stored.homeDid, me, stored.policy).permissions.use) throw new ApiError(403, 'forbidden');
                    }
                }
                const fieldErrors: Record<string, string> = {};
                if (!study.title.trim()) fieldErrors.title = 'title_required';
                if (study.questions.length !== 1) fieldErrors.questions = 'single_question_required';
                study.questions.forEach((question, index) => {
                    if (!question.text.trim()) fieldErrors['questions[' + index + '].text'] = 'question_text_required';
                    if (!question.materials.length) fieldErrors['questions[' + index + '].materials'] = 'material_required';
                });
                if (Object.keys(fieldErrors).length) throw new ApiError(422, 'validation_failed', undefined, fieldErrors);
                if (db.runs.some(run => run.researchId === id && (run.state === 'queued' || run.state === 'running'))) {
                    throw new ApiError(409, 'conflict');
                }
                const at = epoch();
                const number = db.runs.filter(run => run.researchId === id).reduce((max, run) => Math.max(max, run.number), 0) + 1;
                const questions: RunQuestionSnapshot[] = study.questions.map((question, position) => ({
                    id: question.id, version: question.version, position, text: question.text,
                    authors: question.authors.map(cloneAuthor), policy: clonePolicy(question.policy),
                    statements: (question.statements ?? []).map(cloneStatementContext),
                    materials: question.materials.map(material => {
                        const stored = storedMaterial(db, { id: material.id, version: material.version });
                        return {
                            id: stored.id, version: stored.version, title: stored.name, kind: stored.kind,
                            authors: stored.authors.map(cloneAuthor), policy: clonePolicy(stored.policy),
                            payloadHash: hash64(stored.id + ':' + stored.version),
                        };
                    }),
                }));
                const runId = crypto.randomUUID();
                const runVersion = newVersion();
                const run: ResearchRun = {
                    id: runId, version: runVersion, number, researchId: id, researchVersion: study.version,
                    state: 'queued', startedAt: at, completedAt: null, createdAt: at, updatedAt: at,
                    executor: { ...me }, executorDid: me.did,
                    progress: { step: 'В очереди', completed: 0, total: 4 },
                    failure: options.simulateFailure ? 'Учебный сбой' : null,
                    report: null, reportId: null,
                    previousSuccessfulRunId: db.runs.filter(item => item.researchId === id && item.state === 'succeeded')
                        .sort((a, b) => b.number - a.number)[0]?.id ?? null,
                    snapshot: {
                        title: study.title,
                        researchAuthors: study.authors.map(cloneAuthor),
                        researchPolicy: clonePolicy(study.policy),
                        questions,
                        materialCount: questions.reduce((sum, item) => sum + item.materials.length, 0),
                    },
                    etag: '"' + hash64(runId + ':' + runVersion) + '"',
                };
                db.runs.unshift(run);
                return copy(run);
            }, true);
        },
        async runStatus(ref) {
            const me = await currentAgent();
            return transaction(db => copy(advanceRun(db, findRun(db, ref), me, epoch)), true);
        },
        async runs(id) {
            await currentAgent();
            return transaction(db => {
                const list = runsNewestFirst(db.runs.filter(run => run.researchId === id)).map(run => copy(run));
                const total = list.length;
                return list.map((run, index) => ({ ...run, number: total - index }));
            });
        },
        async run(ref) {
            await currentAgent();
            return transaction(db => copy(findRun(db, ref)));
        },
        async divergence(id) {
            const me = await currentAgent();
            return transaction(db => {
                const study = findStudy(db, id);
                if (!rightsFor(study.homeDid, me, study.policy).permissions.view) throw new ApiError(404, 'not_found');
                const list = runsNewestFirst(db.runs.filter(run => run.researchId === id));
                const current: Address = { id: study.id, version: study.version };
                if (!list.length) {
                    return { hasRuns: false, currentResearch: current, lastRun: null, diverged: false, changes: [] } satisfies DivergenceView;
                }
                const last = list[0];
                const changes: DivergenceView['changes'] = [];
                if (!sameVersionText(study.version, last.researchVersion)) {
                    if (study.title !== last.snapshot.title) {
                        changes.push({ code: 'title_changed', message: 'Название исследования изменилось после запуска.' });
                    }
                    const runQuestions = new Map(last.snapshot.questions.map(question => [question.id, question]));
                    if (study.questions.length !== last.snapshot.questions.length) {
                        changes.push({ code: 'questions_changed', message: 'Состав или порядок вопросов изменился после запуска.' });
                    }
                    for (const question of study.questions) {
                        const snapshot = runQuestions.get(question.id);
                        if (!snapshot) {
                            changes.push({ code: 'question_added', message: 'Добавлен новый вопрос.', question: { id: question.id, version: question.version } });
                            continue;
                        }
                        if (!sameVersionText(question.version, snapshot.version) || question.text !== snapshot.text) {
                            changes.push({ code: 'question_changed', message: 'Текст вопроса изменился после запуска.', question: { id: question.id, version: question.version } });
                        }
                        if (!sameRefs(question.materials.map(m => ({ id: m.id, version: m.version })), snapshot.materials.map(m => ({ id: m.id, version: m.version })))) {
                            changes.push({ code: 'question_materials_changed', message: 'Набор материалов вопроса изменился после запуска.', question: { id: question.id, version: question.version } });
                        }
                    }
                    for (const snapshot of last.snapshot.questions) {
                        if (!study.questions.some(question => question.id === snapshot.id)) {
                            changes.push({ code: 'question_removed', message: 'Вопрос удалён после запуска.', question: { id: snapshot.id, version: snapshot.version } });
                        }
                    }
                    if (!changes.length) {
                        changes.push({ code: 'research_version_changed', message: 'Версия исследования изменилась после запуска.' });
                    }
                }
                return {
                    hasRuns: true, currentResearch: current,
                    lastRun: {
                        run: { id: last.id, version: last.version }, state: last.state,
                        startedAt: last.startedAt, completedAt: last.completedAt ?? null,
                        research: { id: last.researchId, version: last.researchVersion },
                        executorDid: last.executorDid, report: last.report ?? null, failure: last.failure ?? null,
                    },
                    diverged: changes.length > 0, changes,
                } satisfies DivergenceView;
            });
        },
        async report(runId) {
            await currentAgent();
            return transaction(db => copy(reportByRun(db, runId)));
        },
        async reportsFor(researchId) {
            await currentAgent();
            return transaction(db => db.reports
                .filter(report => report.researchId === researchId)
                .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
                .map(report => copy(report)));
        },
        async exportReport(runId, format) {
            await currentAgent();
            return transaction(db => {
                const report = reportByRun(db, runId);
                return format === 'json' ? copy(report) : exportGeoJson(db, report);
            });
        },
        async statements() {
            const me = await currentAgent();
            return transaction(db => {
                const ids = [...new Set(db.statements.map(statement => statement.id))];
                const latest = new Map<string, Statement>();
                for (const id of ids) {
                    const statement = latestByChain(db.statements.filter(item => item.id === id));
                    if (statement) latest.set(id, statement);
                }
                return [...latest.values()]
                    .filter(statement => statementAccessible(statement, me))
                    .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
                    .map(statement => projectStatement(statement, me));
            });
        },
        async statement(ref) {
            const me = await currentAgent();
            return transaction(db => {
                const found = statementByRef(db, ref);
                if (!statementAccessible(found, me)) throw new ApiError(404, 'not_found');
                return statementSnapshot(db, found, me);
            });
        },
        async statementCandidates() {
            const me = await currentAgent();
            return transaction(db => statementCandidatesList(db, me));
        },
        async statementProposalForResult(runRef) {
            const me = await currentAgent();
            return transaction(db => {
                const report = reportByRun(db, runRef);
                const study = db.studies.find(item => item.id === report.researchId);
                if (!study || !rightsFor(study.homeDid, me, study.policy).permissions.view) throw new ApiError(404, 'not_found');
                const sources = report.answers.map(answer => sourceFromReportFor(db, report, answer));
                return buildStatementProposal(sources, null, epoch());
            });
        },
        async proposeStatement(input) {
            const me = await currentAgent();
            return transaction(db => proposeStatementFor(db, me, input, epoch));
        },
        async acceptStatementProposal(proposal, policyDraft) {
            const me = await currentAgent();
            return transaction(db => {
                const statement = acceptStatementFor(db, me, proposal, policyDraft, epoch);
                return statementSnapshot(db, statement, me);
            }, true);
        },
        async exportStatement(ref, format) {
            const me = await currentAgent();
            return transaction(db => {
                const statement = statementByRef(db, ref);
                if (!statementAccessible(statement, me)) throw new ApiError(404, 'not_found');
                return format === 'json' ? copy(statement) : exportStatementGeoJson(db, statement);
            });
        },
    };

    return api;
}

export function createUnavailableResearchApi(): ResearchApi {
    const fail = async (): Promise<never> => {
        throw new ApiError(503, 'not_connected');
    };
    return {
        currentAgent: fail, list: fail, get: fail, create: fail, save: fail, remove: fail,
        setArchived: fail, setFavorite: fail, addCoauthor: fail, templates: fail, saveAsTemplate: fail,
        counterparties: fail, library: fail, searchLibrary: fail, material: fail, materialContent: fail,
        uploadMaterial: fail, startRun: fail, runStatus: fail, runs: fail, run: fail, divergence: fail,
        report: fail, reportsFor: fail, exportReport: fail,
        statements: fail, statement: fail, statementCandidates: fail, statementProposalForResult: fail,
        proposeStatement: fail, acceptStatementProposal: fail, exportStatement: fail,
    };
}

export const demoResearchFixture = {
    agents: { me: ME, orion: ORION, vega: VEGA },
    dbKey: DB_KEY,
    day,
    dayMs: DAY,
};
