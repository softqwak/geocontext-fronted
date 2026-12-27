import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createDemoApi } from '../src/api/demo/demo-api.ts';
import { createDemoResearchApi, createUnavailableResearchApi } from '../src/api/demo/research-demo.ts';
import { createHttpResearchApi } from '../src/api/research-http.ts';
import {
    cloneStudy, fullPermissions, launchBlockReason, policyLabel, questionStatus, readinessIssues,
    statementContextOf,
} from '../src/api/research-model.ts';

function memory() {
    const map = new Map();
    return {
        getItem: key => map.get(key) ?? null,
        setItem: (key, value) => map.set(key, value),
        removeItem: key => map.delete(key),
    };
}

async function fixture() {
    const sessionStorage = memory();
    const workspace = memory();
    const time = Date.UTC(2026, 11, 21, 9);
    const api = createDemoApi(sessionStorage, () => assert.fail('Unexpected network request'), () => time, workspace);
    await api.signIn();
    const research = createDemoResearchApi(api, workspace, () => time);
    return { api, research, workspace };
}

function inputOf(study) {
    const copy = cloneStudy(study);
    return {
        id: copy.id, version: copy.version, title: copy.title, questions: copy.questions,
        policy: copy.policy, extraFields: copy.extraFields,
        favorite: copy.favorite, archived: copy.archived,
    };
}

async function finishRun(research, run) {
    let current = run;
    for (let step = 0; step < 12; step++) {
        if (current.state === 'succeeded' || current.state === 'failed') return current;
        current = await research.runStatus({ id: current.id, version: current.version });
    }
    throw new Error('run did not finish: ' + current.state);
}

test('Research demo exposes synthetic agents, filtered counterparties and library search', async () => {
    const { research } = await fixture();
    const me = await research.currentAgent();
    assert.match(me.did, /^did:/);
    const studies = await research.list();
    assert.ok(studies.some(study => study.id === 'park' && study.owned));
    assert.ok(studies.some(study => study.id === 'vega-contour' && !study.owned));
    assert.ok(studies.every(study => study.status === 'signed' && study.etag));

    const library = await research.library();
    const zoning = library.find(material => material.id === 'doc-zoning');
    assert.equal(zoning?.version, 2);
    assert.equal(zoning?.policy.fixed, true);
    assert.equal(zoning?.status, 'signed');
    assert.equal((await research.searchLibrary('сквер', 'semantic')).length > 0, true);
    assert.equal((await research.searchLibrary('сквер', 'fulltext')).length, 0);

    const counterparties = await research.counterparties();
    assert.equal(counterparties.length, 2);
    const orion = counterparties.find(item => item.agent.did === 'did:cybercore:demo-orion');
    assert.ok(orion);
    assert.ok(!orion.materials.some(material => material.id === 'doc-hidden' || material.id === 'geo-hidden'));
    assert.ok(!orion.questions.some(question => question.id === 'q-orion-hidden'));
    assert.ok(orion.materials.some(material => material.id === 'doc-river'));
    const useOnly = orion.questions.find(question => question.id === 'q-orion-1');
    assert.ok(useOnly);
    assert.equal(useOnly.policy.permissions.supplement, false);
    assert.equal(useOnly.rights.permissions.supplement, false);
    assert.equal(useOnly.status, 'signed');
});

test('Empty, template and copy starts work; copy from a use-only study is forbidden', async () => {
    const { research } = await fixture();
    const templates = await research.templates();
    const template = templates.find(item => item.id === 'tpl-standard');
    assert.ok(template);
    assert.equal(template.questionCount, 1);
    assert.equal(template.policy.fixed, true);

    const empty = await research.create({ kind: 'empty' });
    assert.equal(empty.data.status, 'signed');
    assert.match(String(empty.data.version), /^[0-9a-f-]{36}$/i);
    assert.match(String(empty.data.questions[0].version), /^[0-9a-f-]{36}$/i);
    assert.equal(empty.data.questions.length, 1);
    assert.equal(empty.data.questions[0].status, 'signed');
    assert.equal(empty.data.questions[0].authors[0].did, 'did:cybercore:demo-alice');
    assert.equal(empty.data.questions[0].policy.fixed, true);
    assert.ok(empty.data.authors[0].did);
    assert.ok((await research.list()).some(study => study.id === empty.data.id));

    const fromTemplate = await research.create({ kind: 'template', id: template.id, version: template.version });
    assert.equal(fromTemplate.data.origin.kind, 'template');
    assert.equal(fromTemplate.data.questions.length, 1);
    assert.equal(fromTemplate.data.questions[0].materials.length, 2);
    assert.deepEqual(fromTemplate.data.questions[0].derivedFrom, { id: 'q-tpl-1', version: 1 });
    assert.equal(fromTemplate.data.questions[0].policy.origin.kind, 'derived');
    assert.equal(fromTemplate.data.questions[0].policy.fixed, true);
    assert.deepEqual((await research.runs(fromTemplate.data.id)), []);

    const copy = await research.create({ kind: 'copy', id: 'vega-contour', version: 3 });
    assert.equal(copy.data.title, 'Кадастровый контур участка (копия)');
    assert.equal(copy.data.origin.kind, 'copy');
    assert.equal(copy.data.derivedFrom?.id, 'vega-contour');
    assert.deepEqual(copy.data.derivedFrom, { id: 'vega-contour', version: 3 });
    assert.match(String(copy.data.version), /^[0-9a-f-]{36}$/i);
    assert.ok(copy.data.authors.some(author => author.did === 'did:cybercore:demo-alice'));
    assert.equal(copy.data.questions[0].policy.fixed, true);
    await assert.rejects(research.create({ kind: 'copy', id: 'orion-review', version: 2 }), { status: 403 });

    const savedTemplate = await research.saveAsTemplate(empty.data.id, empty.data.version);
    assert.equal(savedTemplate.questionCount, 1);
    assert.ok((await research.templates()).some(item => item.id === savedTemplate.id));
});

test('Research supports several questions, reordering, templates, copies and runs over all questions', async () => {
    const { research } = await fixture();
    const empty = await research.create({ kind: 'empty' });
    const library = await research.library();
    const zoning = library.find(item => item.id === 'doc-zoning');
    const plan = library.find(item => item.id === 'doc-plan');
    assert.ok(zoning && plan);

    const input = inputOf(empty.data);
    input.title = 'Несколько вопросов';
    input.questions[0].text = 'Первый вопрос?';
    input.questions[0].materials = [zoning];
    const second = cloneStudy(empty.data).questions[0];
    second.id = 'q-local-second';
    second.text = 'Второй вопрос?';
    second.materials = [plan];
    input.questions.push(second);

    const saved = await research.save(empty.data.id, input, empty.etag);
    assert.equal(saved.data.questions.length, 2);
    assert.deepEqual(saved.data.questions.map(item => item.text), ['Первый вопрос?', 'Второй вопрос?']);
    assert.equal(readinessIssues(saved.data).length, 0);

    const reorderedInput = inputOf(saved.data);
    reorderedInput.questions.reverse();
    const reordered = await research.save(saved.data.id, reorderedInput, saved.etag);
    assert.deepEqual(reordered.data.questions.map(item => item.text), ['Второй вопрос?', 'Первый вопрос?']);

    const started = await research.startRun(reordered.data.id, reordered.data.version);
    const done = await finishRun(research, started);
    assert.equal(done.state, 'succeeded');
    const report = await research.report(done.id + ':' + done.version);
    assert.equal(report.answers.length, 2);
    assert.deepEqual(report.answers.map(answer => answer.questionText), ['Второй вопрос?', 'Первый вопрос?']);
    assert.equal(report.summary.questionCount, 2);
    assert.ok(report.answers.every(answer => answer.evidence.length > 0));

    const template = await research.saveAsTemplate(reordered.data.id, reordered.data.version);
    assert.equal(template.questionCount, 2);
    const fromTemplate = await research.create({ kind: 'template', id: template.id, version: template.version });
    assert.equal(fromTemplate.data.questions.length, 2);
    const copy = await research.create({ kind: 'copy', id: reordered.data.id, version: reordered.data.version });
    assert.equal(copy.data.questions.length, 2);

    const emptyInput = inputOf(reordered.data);
    emptyInput.questions = [];
    await assert.rejects(research.save(reordered.data.id, emptyInput, reordered.etag),
        error => error.status === 422 && error.fieldErrors?.questions === 'questions_required');
});

test('Policies enforce read-only questions, immutable policy, coauthor signatures and version conflicts', async () => {
    const { research } = await fixture();
    const snapshot = await research.get('park');
    const study = snapshot.data;
    assert.equal(policyLabel(study.policy, study.status), 'Можно дополнять');
    assert.equal(study.policy.permissions.supplement, true);
    const readonly = study.questions.find(question => question.id === 'q-park-4');
    assert.ok(readonly);
    assert.equal(questionStatus(readonly).label, 'Только использование');
    assert.equal(readonly.rights.basis, 'policy');
    assert.deepEqual(readinessIssues(study).map(issue => issue.label), [
        'Вопрос 3: нужен материал',
    ]);

    const readonlyDraft = cloneStudy(study);
    readonlyDraft.questions = readonlyDraft.questions.filter(question => question.id === 'q-park-4');
    readonlyDraft.questions[0].text = 'Недоступная правка';
    await assert.rejects(research.save(study.id, inputOf(readonlyDraft), snapshot.etag), { status: 403 });

    const park3Index = study.questions.findIndex(question => question.id === 'q-park-3');
    const plan = (await research.library()).find(material => material.id === 'doc-plan');
    assert.ok(plan);
    study.questions[park3Index].materials.push(plan);
    const selected = cloneStudy(study);
    selected.questions = selected.questions.filter(question => question.id === 'q-park-3');
    const saved = await research.save(study.id, inputOf(selected), snapshot.etag);
    assert.notEqual(saved.data.version, study.version);
    assert.match(String(saved.data.version), /^[0-9a-f-]{36}$/i);
    assert.equal(saved.data.questions.length, 1);
    assert.notEqual(saved.data.questions[0].version, study.questions[park3Index].version);
    assert.match(String(saved.data.questions[0].version), /^[0-9a-f-]{36}$/i);
    assert.equal(saved.data.questions[0].editorDid, null);
    assert.equal(readinessIssues(saved.data).length, 0);

    await assert.rejects(research.save(study.id, inputOf(selected), snapshot.etag), { status: 412 });

    const wrongPolicy = cloneStudy(saved.data);
    wrongPolicy.policy.permissions.supplement = false;
    await assert.rejects(research.save(wrongPolicy.id, inputOf(wrongPolicy), saved.etag), { status: 422 });

    const vega = await research.get('vega-contour');
    const beforeQuestion = vega.data.questions[0];
    const coauthored = await research.addCoauthor('vega-contour', beforeQuestion.id, vega.etag);
    const afterQuestion = coauthored.data.questions[0];
    assert.notEqual(afterQuestion.version, beforeQuestion.version);
    assert.match(String(afterQuestion.version), /^[0-9a-f-]{36}$/i);
    assert.equal(afterQuestion.previous?.version, beforeQuestion.version);
    assert.ok(afterQuestion.authors.some(author => author.did === 'did:cybercore:demo-alice' && author.role === 'coauthor'));
    assert.ok(afterQuestion.signatures.some(signature => signature.role === 'coauthor' && signature.signerDid === 'did:cybercore:demo-alice'));
    assert.equal(afterQuestion.policy.authorDid, 'did:cybercore:demo-vega');
    assert.equal(afterQuestion.policy.fixed, true);
});

test('Readiness gates launch with fieldErrors, failures keep previous report and report uses API v2 shapes', async () => {
    const { research } = await fixture();
    const park = await research.get('park');
    const blocked = await research.startRun('park', park.data.version).catch(error => error);
    assert.equal(blocked.status, 422);
    assert.equal(blocked.fieldErrors?.questions, undefined);
    assert.equal(blocked.fieldErrors?.['questions[2].materials'], 'material_required');
    const fixed = cloneStudy(park.data);
    fixed.questions = fixed.questions.filter(question => question.id === 'q-park-1');
    const saved = await research.save('park', inputOf(fixed), park.etag);
    assert.equal(launchBlockReason(saved.data), '');
    assert.equal(readinessIssues(saved.data).length, 0);

    const failedRun = await research.startRun('park', saved.data.version, { simulateFailure: true });
    const failed = await finishRun(research, failedRun);
    assert.equal(failed.state, 'failed');
    assert.equal(failed.failure, 'Учебный сбой');
    assert.equal(failed.report, null);

    const started = await research.startRun('park', saved.data.version);
    const done = await finishRun(research, started);
    assert.equal(done.state, 'succeeded');
    assert.ok(done.report?.id);
    const report = await research.report(done.id + ':' + done.version);
    assert.equal(report.runId, done.id);
    assert.equal(report.answers.length, 1);
    assert.ok(report.signature.signerDid);
    assert.ok(report.signature.payloadHash.length === 64);
    assert.ok(report.answers.every(answer => answer.evidence.length > 0));
    assert.ok(report.answers.every(answer => ['answered', 'partial', 'insufficient_data', 'no_answer', 'failed'].includes(answer.status)));
    assert.ok(report.answers.every(answer => answer.confidence >= 0 && answer.confidence <= 1));
    assert.ok(report.answers.every(answer => answer.confidenceExplanation.length > 0));
    assert.equal(report.summary.evidenceCount, report.answers.reduce((sum, answer) => sum + answer.evidence.length, 0));
    const geo = await research.exportReport(done.id + ':' + done.version, 'geojson');
    assert.equal(geo.type, 'FeatureCollection');
    assert.ok(geo.features.length > 0);
    assert.equal((await research.exportReport(done.id + ':' + done.version, 'json')).runId, done.id);
    assert.equal((await research.get('park')).data.latestSuccessfulRunId, done.id);

    const boundaryRuns = await research.runs('boundary');
    assert.deepEqual(boundaryRuns.map(run => run.state), ['failed', 'succeeded']);
    const previous = await research.report('demo-run');
    assert.equal(previous.runId, 'demo-run');
    assert.equal(previous.answers[2].status, 'insufficient_data');
    assert.equal(previous.answers[0].confidence, 0.86);
    assert.equal(previous.answers[0].evidence[0].materialTitle, 'Границы зелёной зоны.geojson');
    assert.equal(await research.report('demo-failure').catch(error => error.status), 409);
    const divergence = await research.divergence('boundary');
    assert.equal(divergence.hasRuns, true);
    assert.equal(divergence.diverged, true);
    assert.ok(divergence.changes.length > 0);
});

test('Statement references several results with different policies and warns when research changes', async () => {
    const { research } = await fixture();
    const list = await research.statements();
    const seed = list.find(item => item.id === 'statement-boundary-orion');
    assert.ok(seed);
    assert.equal(seed.status, 'signed');
    assert.equal(seed.policy.fixed, true);
    assert.equal(seed.results.length, 2);
    assert.equal(new Set(seed.results.map(source => source.research.id)).size, 2);
    const boundarySource = seed.results.find(source => source.research.id === 'boundary');
    const orionSource = seed.results.find(source => source.research.id === 'orion-review');
    assert.ok(boundarySource && orionSource);
    assert.equal(boundarySource.research.policy.permissions.supplement, true);
    assert.equal(orionSource.research.policy.permissions.supplement, false);
    assert.ok(boundarySource.question.id && boundarySource.run.id && boundarySource.result.id);
    assert.ok(boundarySource.evidence.length > 0);
    assert.ok(boundarySource.evidence[0].material.id && boundarySource.evidence[0].signature.signerDid);

    const snapshot = await research.statement('statement-boundary-orion');
    assert.equal(snapshot.freshness.outdated, true);
    assert.ok(snapshot.freshness.reasons.some(reason =>
        reason.code === 'research_changed' && reason.research.id === 'boundary' && reason.currentVersion === 5));
    assert.match(snapshot.freshness.reasons[0].message, /Требуется обновить утверждение/i);

    const context = statementContextOf(snapshot.data);
    assert.equal(context.id, snapshot.data.id);
    assert.equal(context.version, snapshot.data.version);
    assert.equal(context.text, snapshot.data.text);
    assert.equal(context.researchLinks.length, 2);
    assert.deepEqual(Object.keys(context).sort(), ['id', 'researchLinks', 'text', 'title', 'version']);
});

test('Statements are created only by accepting a proposal, stay immutable and update as a new version', async () => {
    const { research } = await fixture();
    const before = (await research.statements()).length;
    const proposal = await research.statementProposalForResult('demo-run');
    assert.equal(proposal.results.length, 3);
    assert.ok(proposal.sourceKeys.length === 3);
    assert.ok(proposal.text.includes('Зелёная зона'));
    assert.equal((await research.statements()).length, before, 'statement is not generated automatically');

    const accepted = await research.acceptStatementProposal(proposal, {
        permissions: { view: true, use: true, derive: false, supplement: false },
    });
    assert.match(String(accepted.data.version), /^[0-9a-f-]{36}$/i);
    assert.equal(accepted.data.status, 'signed');
    assert.equal(accepted.data.policy.fixed, true);
    assert.equal(accepted.data.policy.permissions.supplement, false);
    assert.equal(accepted.data.signatures[0].role, 'author');
    assert.equal(accepted.data.results.length, 3);
    assert.equal(accepted.data.previous, null);

    const updateProposal = await research.proposeStatement({
        results: accepted.data.results.map(source => ({
            run: { id: source.run.id, version: source.run.version },
            question: { id: source.question.id, version: source.question.version },
        })),
        basedOn: { id: accepted.data.id, version: accepted.data.version },
    });
    assert.equal(updateProposal.results.length, 3);
    const updated = await research.acceptStatementProposal(updateProposal);
    assert.equal(updated.data.id, accepted.data.id);
    assert.notEqual(updated.data.version, accepted.data.version);
    assert.match(String(updated.data.version), /^[0-9a-f-]{36}$/i);
    assert.equal(updated.data.previous.version, accepted.data.version);
    assert.equal(updated.data.policy.fixed, true);
    assert.equal(updated.data.policy.permissions.supplement, false);
    assert.ok(updated.data.signatures.length > accepted.data.signatures.length);

    const oldVersion = await research.statement({ id: accepted.data.id, version: accepted.data.version });
    assert.equal(oldVersion.data.version, accepted.data.version);
    assert.equal(oldVersion.data.title, accepted.data.title);
    assert.equal((await research.statements()).length, before + 1);
});

test('Statement proposal can combine results from different studies and be attached as lightweight context', async () => {
    const { research } = await fixture();
    const candidates = await research.statementCandidates();
    const boundaryCandidate = candidates.find(item => item.source.research.id === 'boundary');
    const orionCandidate = candidates.find(item => item.source.research.id === 'orion-review');
    assert.ok(boundaryCandidate && orionCandidate);
    const proposal = await research.proposeStatement({
        results: [boundaryCandidate.resultKey, orionCandidate.resultKey],
    });
    assert.equal(proposal.results.length, 2);
    assert.equal(new Set(proposal.results.map(source => source.research.id)).size, 2);
    const accepted = await research.acceptStatementProposal(proposal);
    const context = statementContextOf(accepted.data);

    const park = await research.get('park');
    const selected = cloneStudy(park.data);
    const question = selected.questions.find(item => item.id === 'q-park-3');
    assert.ok(question);
    assert.ok(readinessIssues(selected).length > 0);
    question.statements = [context];
    assert.equal(readinessIssues(selected).length, 0, 'statement context counts as a source for readiness');
    const saved = await research.save('park', inputOf(selected), park.etag);
    assert.equal(saved.data.questions.length, 4);
    const savedQuestion = saved.data.questions.find(item => item.id === 'q-park-3');
    assert.equal(savedQuestion.statements.length, 1);
    assert.deepEqual(Object.keys(savedQuestion.statements[0]).sort(), ['id', 'researchLinks', 'text', 'title', 'version']);
    assert.equal(savedQuestion.statements[0].text, accepted.data.text);
    assert.equal(savedQuestion.statements[0].researchLinks.length, 2);
    assert.equal(JSON.stringify(savedQuestion.statements[0]).includes('evidence'), false);

    const json = await research.exportStatement({ id: accepted.data.id, version: accepted.data.version }, 'json');
    assert.equal(json.id, accepted.data.id);
    const geo = await research.exportStatement({ id: accepted.data.id, version: accepted.data.version }, 'geojson');
    assert.equal(geo.type, 'FeatureCollection');
    assert.ok(geo.features.length > 0);
});

test('Upload signs a material with a frozen policy and validates files', async () => {
    const { research } = await fixture();
    const file = new File(['Текст нового материала про сквер'], 'new-note.txt', { type: 'text/plain' });
    const permissions = { ...fullPermissions(), derive: false };
    const material = await research.uploadMaterial(file, { permissions });
    assert.match(String(material.version), /^[0-9a-f-]{36}$/i);
    assert.equal(material.latestVersion, material.version);
    assert.equal(material.author.did, 'did:cybercore:demo-alice');
    assert.equal(material.policy.fixed, true);
    assert.equal(material.policy.permissions.derive, false);
    assert.equal(material.policy.permissions.supplement, true);
    assert.equal(material.signatures[0].role, 'author');
    assert.equal(material.signatures[0].scheme, 'did:cybercore');
    assert.ok((await research.library()).some(item => item.id === material.id));
    const content = await research.materialContent({ id: material.id, version: material.version });
    assert.equal(content.kind, 'document');
    assert.equal(content.text, 'Текст нового материала про сквер');
    await assert.rejects(research.uploadMaterial(new File(['{}'], 'bad.geojson'), { permissions: fullPermissions() }), { status: 422 });
    await assert.rejects(research.uploadMaterial(new File([], 'bad.exe'), { permissions: fullPermissions() }), { status: 422 });
});

function rawObject(overrides = {}) {
    const { content, ...rest } = overrides;
    return {
        key: { id: '11111111-1111-4111-8111-111111111111', version: 1 },
        type: 'research',
        status: 'signed',
        homeDid: 'did:cybercore:alice',
        content: content ?? { title: 'Тест', questions: [] },
        policy: {
            id: 'pol-1', version: 1,
            permissions: { view: true, use: true, derive: true, supplement: true },
            authorDid: 'did:cybercore:alice',
            origin: { kind: 'author_default', from: null },
            fixed: true, fixedAt: '2026-12-21T09:00:00Z',
        },
        rights: { permissions: { view: true, use: true, derive: true, supplement: true }, basis: 'author' },
        authors: [{ did: 'did:cybercore:alice', role: 'author', since: '2026-12-21T09:00:00Z', firstVersion: 1, origin: 'signature' }],
        editorDid: null,
        signatures: [{
            signerDid: 'did:cybercore:alice', role: 'author', signedAt: '2026-12-21T09:00:00Z',
            algorithm: 'ES256', keyId: 'did:cybercore:alice', scheme: 'did:cybercore',
            payloadHash: 'a'.repeat(64), signature: 'c2lnbmF0dXJl', verified: true,
        }],
        createdAt: '2026-12-21T09:00:00Z', updatedAt: '2026-12-21T09:00:00Z',
        previous: null, derivedFrom: null, links: [], etag: '"etag-1"',
        ...rest,
    };
}

test('HTTP v2 adapter maps objects, signatures, environment, headers and problem+json', async () => {
    const calls = [];
    const researchId = '11111111-1111-4111-8111-111111111111';
    const questionId = '22222222-2222-4222-8222-222222222222';
    const materialRaw = rawObject({
        key: { id: '33333333-3333-4333-8333-333333333333', version: 1 }, type: 'material',
        content: { kind: 'geojson', title: 'Слой.geojson', mediaType: 'application/geo+json', geoJson: { type: 'FeatureCollection', features: [] }, sha256: 'b'.repeat(64) },
    });
    const questionRaw = rawObject({
        key: { id: questionId, version: 1 }, type: 'question',
        content: { text: 'Вопрос?', materials: [{ id: materialRaw.key.id, version: 1 }], position: 0 },
        links: [{ id: materialRaw.key.id, version: 1 }],
        etag: '"question-etag"',
    });
    const researchRaw = rawObject({
        content: { title: 'Тест', questions: [{ id: questionId, version: 1 }], additionalFields: { priority: 'high' } },
        links: [{ id: questionId, version: 1 }],
        previous: { id: researchId, version: 0 },
        derivedFrom: { id: '44444444-4444-4444-8444-444444444444', version: 2 },
        editorDid: 'did:cybercore:editor',
        etag: '"research-etag"',
    });
    const runRaw = rawObject({
        key: { id: '55555555-5555-4555-8555-555555555555', version: 1 }, type: 'run',
        homeDid: 'did:cybercore:alice',
        content: {
            research: { id: researchId, version: 1 }, researchTitle: 'Тест', researchAuthors: researchRaw.authors,
            researchPolicy: researchRaw.policy,
            questions: [{ question: { id: questionId, version: 1 }, position: 0, text: 'Вопрос?', authors: questionRaw.authors, policy: questionRaw.policy, materials: [] }],
            executorDid: 'did:cybercore:alice', state: 'succeeded',
            startedAt: '2026-12-21T09:10:00Z', completedAt: '2026-12-21T09:11:00Z', failure: null,
            report: { id: '66666666-6666-4666-8666-666666666666', version: 1 },
        },
        etag: '"run-etag"',
    });
    const reportRaw = rawObject({
        key: { id: '66666666-6666-4666-8666-666666666666', version: 1 }, type: 'report',
        content: {
            run: { id: runRaw.key.id, version: 1 }, research: { id: researchId, version: 1 },
            researchTitle: 'Тест', executorDid: 'did:cybercore:alice',
            answers: [{
                question: { id: questionId, version: 1 }, position: 0, questionText: 'Вопрос?',
                authors: questionRaw.authors, status: 'answered', confidence: 0.8,
                confidenceExplanation: 'Подтверждено.', answer: 'Ответ.',
                model: {
                    provider: 'openai', model: 'deepseek-chat', promptVersion: 'v1',
                    messages: [{ role: 'system', content: 'Правила' }, { role: 'user', content: 'Вопрос?' }],
                    response: 'Ответ.', usage: { promptTokens: 10, completionTokens: 2, totalTokens: 12 },
                    latencyMs: { total: 1500 },
                },
                evidence: [{
                    fragment: 'Фрагмент', material: { id: materialRaw.key.id, version: 1 },
                    materialTitle: 'Слой.geojson', materialKind: 'geojson',
                    materialAuthorDid: materialRaw.homeDid, materialAuthors: materialRaw.authors,
                    materialSignature: materialRaw.signatures[0],
                }],
            }],
        },
    });
    const request = async (url, init) => {
        calls.push({ url, init });
        const method = init.method;
        if (url === '/api/v1/session') return Response.json({ agent: { id: 'did:cybercore:alice', name: 'Алиса' } });
        if (url === '/api/v2/agents') return Response.json({ items: [{ did: 'did:cybercore:bob', name: 'Борис' }] });
        if (url === '/api/v2/research?scope=accessible&limit=100') return Response.json({ items: [researchRaw], nextCursor: null });
        if (url === `/api/v2/research/${researchId}/1` && method === 'GET') return Response.json(researchRaw, { headers: { ETag: '"research-etag"' } });
        if (url === `/api/v2/questions/${questionId}/1` && method === 'GET') return Response.json(questionRaw, { headers: { ETag: '"question-etag"' } });
        if (url === `/api/v2/materials/${materialRaw.key.id}/1` && method === 'GET') return Response.json(materialRaw);
        if (url === '/api/v2/search?type=material&scope=own&limit=100') return Response.json({ items: [materialRaw], nextCursor: null });
        if (url === '/api/v2/environment?limit=100') return Response.json({ items: [{ counterpartyDid: 'did:cybercore:bob', object: materialRaw }, { counterpartyDid: 'did:cybercore:bob', object: questionRaw }], nextCursor: null });
        if (url === '/api/v2/counterparties?limit=100') return Response.json({ items: [{ did: 'did:cybercore:bob', status: 'active', createdAt: researchRaw.createdAt, updatedAt: researchRaw.updatedAt }], nextCursor: null });
        if (url === '/api/v2/research/start' && method === 'POST') {
            return Response.json({ research: rawObject({ content: { title: '', questions: [{ id: questionId, version: 1 }] } }), question: questionRaw }, { status: 201, headers: { ETag: '"research-etag"' } });
        }
        if (url === '/api/v2/materials' && method === 'POST') return Response.json(materialRaw, { status: 201 });
        if (url === `/api/v2/research/${researchId}/1/runs` && method === 'POST') return Response.json({ run: runRaw, report: reportRaw }, { status: 201 });
        if (url === `/api/v2/research/${researchId}/2/runs` && method === 'POST') {
            return Response.json({ code: 'validation_failed', status: 422, title: 'validation_failed', detail: 'Не готово', correlationId: 'c1', fieldErrors: { title: 'title_required', 'questions[0].materials': 'material_required' } }, { status: 422 });
        }
        if (url === `/api/v2/runs/${runRaw.key.id}/1`) return Response.json(runRaw);
        if (url === `/api/v2/reports/${reportRaw.key.id}/1`) return Response.json({ report: reportRaw, summary: { questionCount: 1, answeredCount: 1, averageConfidence: 0.8, evidenceCount: 1, statusCounts: { answered: 1 } } });
        if (url === `/api/v2/research/${researchId}/runs?limit=100`) return Response.json({ items: [{ run: runRaw.key, state: 'succeeded', startedAt: '2026-12-21T09:10:00Z', completedAt: '2026-12-21T09:11:00Z', research: { id: researchId, version: 1 }, executorDid: 'did:cybercore:alice', report: reportRaw.key, failure: null }], nextCursor: null });
        if (url === `/api/v2/research/${researchId}/divergence`) return Response.json({ hasRuns: true, currentResearch: { id: researchId, version: 1 }, lastRun: { run: runRaw.key, state: 'succeeded', startedAt: '2026-12-21T09:10:00Z', research: { id: researchId, version: 1 }, executorDid: 'did:cybercore:alice', report: reportRaw.key }, diverged: false, changes: [] });
        if (url === `/api/v2/questions/${questionId}/1` && method === 'PUT') {
            return Response.json(rawObject({ ...questionRaw, key: { id: questionId, version: 2 }, content: { ...questionRaw.content, text: 'Новый вопрос?' }, etag: '"question-etag-2"', previous: { id: questionId, version: 1 } }), { headers: { ETag: '"question-etag-2"' } });
        }
        if (url === `/api/v2/research/${researchId}/1` && method === 'PUT') {
            return Response.json(rawObject({ ...researchRaw, key: { id: researchId, version: 2 }, content: { ...researchRaw.content, title: 'Новое название', questions: [{ id: questionId, version: 2 }] }, etag: '"research-etag-2"', previous: { id: researchId, version: 1 } }), { headers: { ETag: '"research-etag-2"' } });
        }
        if (url === '/api/auth/me') return Response.json({ subject: 'did:cybercore:alice', serviceDid: 'did:cybercore:node', expires: 9999999999 });
        return Promise.reject(new Error('Unexpected request ' + method + ' ' + url));
    };
    const api = createHttpResearchApi(request);

    const list = await api.list();
    assert.equal(list[0].id, researchId);
    assert.equal(list[0].owned, true);
    assert.equal(list[0].policy.fixed, true);
    assert.equal(list[0].policy.permissions.supplement, true);
    assert.equal(list[0].policy.origin.kind, 'author_default');
    assert.equal(list[0].authors[0].did, 'did:cybercore:alice');
    assert.equal(list[0].authors[0].name, 'Алиса');

    const snapshot = await api.get(researchId);
    assert.equal(snapshot.etag, '"research-etag"');
    assert.equal(snapshot.data.etag, '"research-etag"');
    assert.equal(snapshot.data.editorDid, 'did:cybercore:editor');
    assert.equal(snapshot.data.previous?.version, 0);
    assert.equal(snapshot.data.derivedFrom?.id, '44444444-4444-4444-8444-444444444444');
    assert.equal(snapshot.data.status, 'signed');
    assert.equal(snapshot.data.questions[0].text, 'Вопрос?');
    const material = snapshot.data.questions[0].materials[0];
    assert.equal(material.kind, 'geojson');
    assert.equal(material.signatures[0].scheme, 'did:cybercore');
    assert.equal(material.signatures[0].verified, true);
    assert.equal(material.signatures[0].payloadHash, 'a'.repeat(64));
    assert.equal(snapshot.data.extraFields.priority, 'high');
    const content = await api.materialContent({ id: material.id, version: 1 });
    assert.equal(content.geoJson.type, 'FeatureCollection');

    const library = await api.library();
    assert.equal(library[0].name, 'Слой.geojson');
    const counterparties = await api.counterparties();
    assert.equal(counterparties.length, 1);
    assert.equal(counterparties[0].agent.did, 'did:cybercore:bob');
    assert.equal(counterparties[0].agent.name, 'Борис');
    assert.equal(counterparties[0].materials.length, 1);
    assert.equal(counterparties[0].questions.length, 1);

    const created = await api.create({ kind: 'empty' });
    assert.equal(created.data.status, 'signed');
    const startCall = calls.find(call => call.url === '/api/v2/research/start');
    assert.equal(JSON.parse(startCall.init.body).mode, 'empty');
    assert.ok(startCall.init.headers['Idempotency-Key']);

    const uploaded = await api.uploadMaterial(new File(['{"type":"FeatureCollection","features":[]}'], 'layer.geojson'), {
        permissions: { view: true, use: true, derive: false, supplement: false },
    });
    assert.equal(uploaded.kind, 'geojson');
    const uploadCall = calls.find(call => call.url === '/api/v2/materials');
    const uploadBody = JSON.parse(uploadCall.init.body);
    assert.equal(uploadBody.kind, 'geojson');
    assert.ok(uploadBody.geoJson);
    assert.deepEqual(uploadBody.policy.permissions, { view: true, use: true, derive: false, supplement: false });
    assert.ok(uploadCall.init.headers['Idempotency-Key']);

    const run = await api.startRun(researchId, 1);
    assert.equal(run.state, 'succeeded');
    assert.equal(run.reportId, '66666666-6666-4666-8666-666666666666');
    const runCall = calls.find(call => call.url === `/api/v2/research/${researchId}/1/runs` && call.init.method === 'POST');
    assert.ok(runCall.init.headers['Idempotency-Key']);

    const report = await api.report(`${run.id}:1`);
    assert.equal(report.answers[0].status, 'answered');
    assert.equal(report.answers[0].confidence, 0.8);
    assert.equal(report.answers[0].evidence[0].materialTitle, 'Слой.geojson');
    assert.equal(report.answers[0].evidence[0].materialSignature.payloadHash, 'a'.repeat(64));
    assert.equal(report.answers[0].model.provider, 'openai');
    assert.equal(report.answers[0].model.model, 'deepseek-chat');
    assert.equal(report.answers[0].model.messages[0].role, 'system');
    assert.equal(report.answers[0].model.messages[1].content, 'Вопрос?');
    assert.equal(report.answers[0].model.response, 'Ответ.');
    assert.equal(report.answers[0].model.usage.totalTokens, 12);
    assert.equal(report.answers[0].model.latencyMs.total, 1500);
    assert.equal(report.signature.verified, true);

    const runs = await api.runs(researchId);
    assert.equal(runs[0].number, 1);
    assert.equal(runs[0].report?.id, reportRaw.key.id);
    const divergence = await api.divergence(researchId);
    assert.equal(divergence.hasRuns, true);
    assert.equal(divergence.diverged, false);

    const changedInput = inputOf(snapshot.data);
    changedInput.title = 'Новое название';
    changedInput.questions[0].text = 'Новый вопрос?';
    const updated = await api.save(researchId, changedInput, snapshot.etag);
    const putQuestion = calls.find(call => call.url === `/api/v2/questions/${questionId}/1` && call.init.method === 'PUT');
    assert.equal(putQuestion.init.headers['If-Match'], '"question-etag"');
    const putResearch = calls.find(call => call.url === `/api/v2/research/${researchId}/1` && call.init.method === 'PUT');
    assert.equal(putResearch.init.headers['If-Match'], '"research-etag"');
    assert.deepEqual(JSON.parse(putResearch.init.body).questions, [{ id: questionId, version: 2 }]);
    assert.equal(updated.data.version, 2);
    assert.equal(updated.data.questions[0].text, 'Новый вопрос?');

    const fieldError = await api.startRun(researchId, 2).catch(error => error);
    assert.equal(fieldError.status, 422);
    assert.equal(fieldError.code, 'validation_failed');
    assert.equal(fieldError.fieldErrors.title, 'title_required');
    assert.equal(fieldError.fieldErrors['questions[0].materials'], 'material_required');
    assert.equal(fieldError.detail, 'Не готово');
    assert.equal(fieldError.correlationId, 'c1');

    const agent = await api.currentAgent();
    assert.equal(agent.did, 'did:cybercore:alice');
    assert.equal(agent.name, 'Алиса');
});

test('HTTP v2 adapter uploads PDF as multipart and keeps extracted text', async () => {
    const calls = [];
    const pdfId = '33333333-3333-4333-8333-333333333333';
    const pdfVersion = '77777777-7777-4777-8777-777777777777';
    const materialRaw = rawObject({
        key: { id: pdfId, versionId: pdfVersion }, type: 'material',
        content: {
            kind: 'document', title: 'Справка.pdf', mediaType: 'application/pdf',
            text: 'Первая страница\n\nВторая страница', sha256: 'c'.repeat(64),
        },
    });
    const request = async (url, init) => {
        calls.push({ url, init });
        if (url === '/api/v1/session') return Response.json({ agent: { id: 'did:cybercore:alice', name: 'Алиса' } });
        if (url === '/api/v2/agents') return Response.json({ items: [] });
        if (url === '/api/v2/materials/pdf' && init.method === 'POST') {
            return Response.json(materialRaw, { status: 201 });
        }
        return Promise.reject(new Error('Unexpected request ' + init.method + ' ' + url));
    };
    const api = createHttpResearchApi(request);
    const permissions = { view: true, use: true, derive: false, supplement: true };
    const file = new File([new Uint8Array([0x25, 0x50, 0x44, 0x46])], 'Справка.pdf');
    const uploaded = await api.uploadMaterial(file, { permissions });
    assert.equal(uploaded.id, pdfId);
    assert.equal(uploaded.version, pdfVersion);
    assert.equal(uploaded.kind, 'document');
    assert.equal(uploaded.mediaType, 'application/pdf');
    assert.match(String(uploaded.sha256), /^c{64}$/);
    const call = calls.find(item => item.url === '/api/v2/materials/pdf');
    assert.ok(call.init.body instanceof FormData);
    assert.equal(call.init.headers['Content-Type'], undefined);
    assert.equal(call.init.body.get('file').name, 'Справка.pdf');
    assert.deepEqual(JSON.parse(call.init.body.get('policy')), { permissions });
    assert.ok(call.init.headers['Idempotency-Key']);
    const content = await api.materialContent({ id: pdfId, version: pdfVersion });
    assert.equal(content.mediaType, 'application/pdf');
    assert.match(content.text, /Вторая страница/);
});

test('HTTP v2 adapter maps statements, freshness and acceptance requests', async () => {
    const calls = [];
    const researchId = '11111111-1111-4111-8111-111111111111';
    const statementId = '77777777-7777-4777-8777-777777777777';
    const acceptedId = '88888888-8888-4888-8888-888888888888';
    const materialRaw = rawObject({
        key: { id: '33333333-3333-4333-8333-333333333333', version: 1 }, type: 'material',
        content: { kind: 'geojson', title: 'Слой.geojson', mediaType: 'application/geo+json', geoJson: { type: 'FeatureCollection', features: [] } },
    });
    const researchRaw = rawObject({
        key: { id: researchId, version: 2 },
        content: { title: 'Тест', questions: [] },
    });
    const sourceRaw = {
        research: { id: researchId, version: 1, title: 'Тест', policy: researchRaw.policy },
        question: { id: '22222222-2222-4222-8222-222222222222', version: 1, text: 'Вопрос?', authors: researchRaw.authors },
        run: { id: '55555555-5555-4555-8555-555555555555', version: 1, number: 1, startedAt: '2026-12-21T09:10:00Z', executorDid: researchRaw.homeDid },
        result: { id: '66666666-6666-4666-8666-666666666666', version: 1, createdAt: '2026-12-21T09:11:00Z', executorDid: researchRaw.homeDid },
        status: 'answered', confidence: 0.8, confidenceExplanation: 'Подтверждено.', answer: 'Ответ.',
        model: {
            provider: 'openai', model: 'deepseek-chat', promptVersion: 'v1',
            messages: [{ role: 'system', content: 'Правила' }], response: 'Ответ.',
            usage: { promptTokens: 8, completionTokens: 1, totalTokens: 9 },
        },
        evidence: [{
            fragment: 'Фрагмент', material: { id: materialRaw.key.id, version: 1 }, title: 'Слой.geojson', kind: 'geojson',
            authors: materialRaw.authors, authorDid: materialRaw.homeDid, signature: materialRaw.signatures[0], policy: materialRaw.policy,
        }],
    };
    const statementRaw = rawObject({
        key: { id: statementId, version: 1 }, type: 'statement', etag: '"statement-etag"',
        content: { title: 'Утверждение', text: 'Текст утверждения', results: [sourceRaw] },
    });
    const acceptedRaw = rawObject({
        key: { id: acceptedId, version: 1 }, type: 'statement', etag: '"accepted-etag"',
        content: { title: 'Новое утверждение', text: 'Новый текст', results: [sourceRaw] },
    });
    const request = async (url, init) => {
        calls.push({ url, init });
        const method = init.method;
        if (url === '/api/v2/statements?scope=accessible&limit=100') return Response.json({ items: [statementRaw], nextCursor: null });
        if (url === `/api/v2/statements/${statementId}/1`) return Response.json(statementRaw, { headers: { ETag: '"statement-etag"' } });
        if (url === '/api/v2/statements' && method === 'POST') return Response.json(acceptedRaw, { status: 201, headers: { ETag: '"accepted-etag"' } });
        if (url === '/api/v2/research?scope=accessible&limit=100') return Response.json({ items: [researchRaw], nextCursor: null });
        return Promise.reject(new Error('Unexpected request ' + method + ' ' + url));
    };
    const api = createHttpResearchApi(request);
    const list = await api.statements();
    assert.equal(list[0].title, 'Утверждение');
    assert.equal(list[0].results[0].research.id, researchId);
    assert.equal(list[0].results[0].evidence[0].material.id, materialRaw.key.id);
    assert.equal(list[0].results[0].evidence[0].policy.id, materialRaw.policy.id);
    assert.equal(list[0].results[0].model.provider, 'openai');
    assert.equal(list[0].results[0].model.model, 'deepseek-chat');
    assert.equal(list[0].results[0].model.response, 'Ответ.');
    assert.equal(list[0].results[0].model.usage.totalTokens, 9);

    const snapshot = await api.statement(statementId);
    assert.equal(snapshot.data.text, 'Текст утверждения');
    assert.equal(snapshot.etag, '"statement-etag"');
    assert.equal(snapshot.freshness.outdated, true);
    assert.equal(snapshot.freshness.reasons[0].code, 'research_changed');

    const proposal = {
        id: 'proposal-1', title: 'Новое утверждение', text: 'Новый текст',
        results: list[0].results,
        sourceKeys: [{ run: { id: sourceRaw.run.id, version: 1 }, question: { id: sourceRaw.question.id, version: 1 } }],
        createdAt: '2026-12-21T09:30:00Z', basedOn: null,
    };
    const accepted = await api.acceptStatementProposal(proposal, {
        permissions: { view: true, use: true, derive: false, supplement: false },
    });
    assert.equal(accepted.data.id, acceptedId);
    assert.equal(accepted.data.title, 'Новое утверждение');
    const postCall = calls.find(call => call.url === '/api/v2/statements' && call.init.method === 'POST');
    assert.ok(postCall.init.headers['Idempotency-Key']);
    const body = JSON.parse(postCall.init.body);
    assert.equal(body.results.length, 1);
    assert.equal(body.results[0].research.id, researchId);
    assert.equal(body.results[0].model.model, 'deepseek-chat');
    assert.equal(body.results[0].model.messages[0].content, 'Правила');
    assert.deepEqual(body.policy.permissions, { view: true, use: true, derive: false, supplement: false });
});

test('HTTP v2 adapter supports UUID versionId addresses and question updates', async () => {
    const calls = [];
    const uuid = n => '10000000-0000-4000-8000-' + String(n).padStart(12, '0');
    const researchId = uuid(1), researchVersion = uuid(2), researchVersion2 = uuid(3);
    const questionId = uuid(4), questionVersion = uuid(5), questionVersion2 = uuid(6), questionVersion3 = uuid(7);
    const materialId = uuid(8), materialVersion = uuid(9);
    const newResearchId = uuid(10), newResearchVersion = uuid(11), newQuestionId = uuid(12), newQuestionVersion = uuid(13);
    const statementId = uuid(14), statementVersion = uuid(15), acceptedId = uuid(16), acceptedVersion = uuid(17);

    const materialRaw = rawObject({
        key: { id: materialId, versionId: materialVersion }, type: 'material',
        content: { kind: 'document', title: 'Документ.txt', mediaType: 'text/plain', text: 'Текст' },
        authors: [{ did: 'did:cybercore:alice', role: 'author', since: '2026-12-21T09:00:00Z', firstVersion: materialVersion, origin: 'signature' }],
        etag: '"material-etag"',
    });
    const questionRaw = rawObject({
        key: { id: questionId, versionId: questionVersion }, type: 'question',
        content: { text: 'Старый?', materials: [], position: 0 },
        links: [], etag: '"question-etag"',
    });
    const researchRaw = rawObject({
        key: { id: researchId, versionId: researchVersion }, type: 'research',
        content: { title: 'Заголовок', questions: [{ id: questionId, versionId: questionVersion }] },
        links: [{ id: questionId, versionId: questionVersion }],
        authors: [{ did: 'did:cybercore:alice', role: 'author', since: '2026-12-21T09:00:00Z', firstVersion: researchVersion, origin: 'signature' }],
        etag: '"research-etag"',
    });
    const startedResearch = rawObject({
        key: { id: newResearchId, versionId: newResearchVersion }, type: 'research',
        content: { title: '', questions: [{ id: newQuestionId, versionId: newQuestionVersion }] },
        links: [{ id: newQuestionId, versionId: newQuestionVersion }],
    });
    const startedQuestion = rawObject({
        key: { id: newQuestionId, versionId: newQuestionVersion }, type: 'question',
        content: { text: '', materials: [], position: 0 }, links: [],
    });
    const statementRaw = rawObject({
        key: { id: statementId, versionId: statementVersion }, type: 'statement', etag: '"statement-etag"',
        content: {
            title: 'Утверждение', text: 'Текст',
            results: [{
                research: { id: researchId, versionId: researchVersion, title: 'Заголовок', policy: researchRaw.policy },
                question: { id: questionId, versionId: questionVersion, text: 'Старый?', authors: researchRaw.authors },
                run: { id: uuid(20), versionId: uuid(21), number: 1, startedAt: '2026-12-21T09:10:00Z', executorDid: researchRaw.homeDid },
                result: { id: uuid(22), versionId: uuid(23), createdAt: '2026-12-21T09:11:00Z', executorDid: researchRaw.homeDid },
                status: 'answered', confidence: 0.8, confidenceExplanation: 'Подтверждено.', answer: 'Ответ.',
                evidence: [{
                    fragment: 'Фрагмент', material: { id: materialId, versionId: materialVersion }, title: 'Документ.txt', kind: 'document',
                    authors: materialRaw.authors, authorDid: materialRaw.homeDid, signature: materialRaw.signatures[0], policy: materialRaw.policy,
                }],
            }],
        },
    });
    const acceptedRaw = rawObject({
        key: { id: acceptedId, versionId: acceptedVersion }, type: 'statement', etag: '"accepted-etag"',
        content: { title: 'Новое', text: 'Новый текст', results: statementRaw.content.results },
    });

    const request = async (url, init) => {
        calls.push({ url, init });
        const method = init.method;
        if (url === '/api/v1/session') return Response.json({ agent: { id: 'did:cybercore:alice', name: 'Алиса' } });
        if (url === '/api/v2/agents') return Response.json({ items: [] });
        if (url === '/api/v2/research?scope=accessible&limit=100') return Response.json({ items: [researchRaw], nextCursor: null });
        if (url === `/api/v2/research/${researchId}/${researchVersion}` && method === 'GET') {
            return Response.json(researchRaw, { headers: { ETag: '"research-etag"' } });
        }
        if (url === `/api/v2/questions/${questionId}/${questionVersion}` && method === 'GET') {
            return Response.json(questionRaw, { headers: { ETag: '"question-etag"' } });
        }
        if (url === `/api/v2/materials/${materialId}/${materialVersion}` && method === 'GET') return Response.json(materialRaw);
        if (url === '/api/v2/search?type=material&scope=own&limit=100') return Response.json({ items: [materialRaw], nextCursor: null });
        if (url === `/api/v2/questions/${questionId}/${questionVersion}` && method === 'PUT') {
            return Response.json(rawObject({
                ...questionRaw, key: { id: questionId, versionId: questionVersion2 },
                content: { ...questionRaw.content, text: JSON.parse(init.body).text }, etag: '"question-etag-2"',
                previous: { id: questionId, versionId: questionVersion },
            }), { headers: { ETag: '"question-etag-2"' } });
        }
        if (url === `/api/v2/questions/${questionId}/${questionVersion2}/materials` && method === 'POST') {
            return Response.json(rawObject({
                ...questionRaw, key: { id: questionId, versionId: questionVersion3 },
                content: { ...questionRaw.content, materials: [{ id: materialId, versionId: materialVersion }] },
                links: [{ id: materialId, versionId: materialVersion }],
                etag: '"question-etag-3"', previous: { id: questionId, versionId: questionVersion2 },
            }), { headers: { ETag: '"question-etag-3"' } });
        }
        if (url === `/api/v2/research/${researchId}/${researchVersion}` && method === 'PUT') {
            const body = JSON.parse(init.body);
            return Response.json(rawObject({
                ...researchRaw, key: { id: researchId, versionId: researchVersion2 },
                content: { title: body.title ?? researchRaw.content.title, questions: body.questions },
                links: body.questions, etag: '"research-etag-2"',
            }), { headers: { ETag: '"research-etag-2"' } });
        }
        if (url === '/api/v2/research/start' && method === 'POST') {
            return Response.json({ research: startedResearch, question: startedQuestion }, { status: 201, headers: { ETag: '"started-etag"' } });
        }
        if (url === '/api/v2/statements?scope=accessible&limit=100') return Response.json({ items: [statementRaw], nextCursor: null });
        if (url === '/api/v2/statements' && method === 'POST') {
            return Response.json(acceptedRaw, { status: 201, headers: { ETag: '"accepted-etag"' } });
        }
        return Promise.reject(new Error('Unexpected request ' + method + ' ' + url));
    };
    const api = createHttpResearchApi(request);

    const list = await api.list();
    assert.equal(list[0].version, researchVersion);
    const snapshot = await api.get(researchId);
    assert.equal(snapshot.data.version, researchVersion);
    assert.equal(snapshot.data.questions[0].version, questionVersion);
    assert.equal(snapshot.data.authors[0].firstVersion, researchVersion);

    const library = await api.library();
    assert.equal(library[0].version, materialVersion);
    const material = snapshot.data.questions[0].materials;
    assert.equal(material.length, 0);
    const fetchedMaterial = await api.material({ id: materialId, version: materialVersion });
    assert.equal(fetchedMaterial.version, materialVersion);

    const input = inputOf(snapshot.data);
    input.title = 'Новое';
    input.questions[0].text = 'Новый?';
    input.questions[0].materials.push(fetchedMaterial);
    const saved = await api.save(researchId, input, snapshot.etag);
    assert.equal(saved.data.version, researchVersion2);
    assert.equal(saved.data.title, 'Новое');
    assert.equal(saved.data.questions[0].version, questionVersion3);
    assert.equal(saved.data.questions[0].materials[0].version, materialVersion);
    const attachCall = calls.find(call => call.url === `/api/v2/questions/${questionId}/${questionVersion2}/materials`);
    assert.deepEqual(JSON.parse(attachCall.init.body).material, { id: materialId, versionId: materialVersion });
    const putResearch = calls.find(call => call.url === `/api/v2/research/${researchId}/${researchVersion}` && call.init.method === 'PUT');
    assert.deepEqual(JSON.parse(putResearch.init.body).questions, [{ id: questionId, versionId: questionVersion3 }]);
    assert.equal(putResearch.init.headers['If-Match'], '"research-etag"');

    const created = await api.create({ kind: 'empty' });
    assert.equal(created.data.id, newResearchId);
    assert.equal(created.data.version, newResearchVersion);
    assert.equal(created.data.questions[0].version, newQuestionVersion);

    const statements = await api.statements();
    assert.equal(statements[0].version, statementVersion);
    assert.equal(statements[0].results[0].research.version, researchVersion);
    assert.equal(statements[0].results[0].question.version, questionVersion);
    assert.equal(statements[0].results[0].evidence[0].material.version, materialVersion);
    const proposal = {
        id: 'proposal-1', title: 'Новое', text: 'Новый текст', results: statements[0].results,
        sourceKeys: [{ run: { id: statements[0].results[0].run.id, version: statements[0].results[0].run.version },
            question: { id: questionId, version: questionVersion } }],
        createdAt: '2026-12-21T09:30:00Z', basedOn: null,
    };
    const accepted = await api.acceptStatementProposal(proposal);
    assert.equal(accepted.data.version, acceptedVersion);
    const postStatement = calls.find(call => call.url === '/api/v2/statements' && call.init.method === 'POST');
    const statementBody = JSON.parse(postStatement.init.body);
    assert.deepEqual(statementBody.results[0].research.versionId, researchVersion);
    assert.equal(statementBody.results[0].research.version, undefined);
    assert.deepEqual(statementBody.results[0].question.versionId, questionVersion);
    assert.deepEqual(statementBody.results[0].evidence[0].material, { id: materialId, versionId: materialVersion });
});

test('HTTP v2 adapter saves several questions, creates, links and reorders them', async () => {
    const calls = [];
    const uuid = n => '20000000-0000-4000-8000-' + String(n).padStart(12, '0');
    const researchId = uuid(1), rv1 = uuid(2), rv2 = uuid(3), rv3 = uuid(4), rv4 = uuid(19);
    const q1 = uuid(5), q1v1 = uuid(6), q1v2 = uuid(7);
    const q2 = uuid(8), q2v1 = uuid(9), q2v2 = uuid(10);
    const q3 = uuid(11), q3v1 = uuid(12);
    const q4 = uuid(17), q4v1 = uuid(18);
    const m1 = uuid(13), m1v1 = uuid(14), m2 = uuid(15), m2v1 = uuid(16);
    const mat1Ref = { id: m1, versionId: m1v1 };
    const mat2Ref = { id: m2, versionId: m2v1 };
    const materialRaw = (id, version, title, text) => rawObject({
        key: { id, versionId: version }, type: 'material',
        content: { kind: 'document', title, mediaType: 'text/plain', text },
        etag: '"' + title + '-etag"',
    });
    const questionRaw = (id, version, text, materials, etag) => rawObject({
        key: { id, versionId: version }, type: 'question',
        content: { text, materials },
        links: materials,
        etag,
    });
    const researchRaw = (version, refs, etag) => rawObject({
        key: { id: researchId, versionId: version }, type: 'research',
        content: { title: 'Состав', questions: refs },
        links: refs, etag,
    });
    const material1Raw = materialRaw(m1, m1v1, 'Первый.txt', 'Первый материал');
    const material2Raw = materialRaw(m2, m2v1, 'Второй.txt', 'Второй материал');
    const question1v1Raw = questionRaw(q1, q1v1, 'Первый?', [mat1Ref], '"q1-etag-1"');
    const question2v1Raw = questionRaw(q2, q2v1, 'Второй?', [mat2Ref], '"q2-etag-1"');
    const question4Raw = questionRaw(q4, q4v1, 'Вопрос окружения?', [mat2Ref], '"q4-etag-1"');
    const r1Raw = researchRaw(rv1, [{ id: q1, versionId: q1v1 }, { id: q2, versionId: q2v1 }], '"r-etag-1"');

    const request = async (url, init) => {
        calls.push({ url, init });
        const method = init.method;
        if (url === '/api/v1/session') return Response.json({ agent: { id: 'did:cybercore:alice', name: 'Алиса' } });
        if (url === '/api/v2/agents') return Response.json({ items: [] });
        if (url === '/api/v2/research?scope=accessible&limit=100') return Response.json({ items: [r1Raw], nextCursor: null });
        if (url === `/api/v2/research/${researchId}/${rv1}` && method === 'GET') {
            return Response.json(r1Raw, { headers: { ETag: '"r-etag-1"' } });
        }
        if (url === `/api/v2/materials/${m1}/${m1v1}`) return Response.json(material1Raw);
        if (url === `/api/v2/materials/${m2}/${m2v1}`) return Response.json(material2Raw);
        if (url === `/api/v2/questions/${q1}/${q1v1}` && method === 'GET') return Response.json(question1v1Raw, { headers: { ETag: '"q1-etag-1"' } });
        if (url === `/api/v2/questions/${q2}/${q2v1}` && method === 'GET') return Response.json(question2v1Raw, { headers: { ETag: '"q2-etag-1"' } });
        if (url === `/api/v2/questions/${q4}/${q4v1}` && method === 'GET') return Response.json(question4Raw, { headers: { ETag: '"q4-etag-1"' } });
        if (url === `/api/v2/questions/${q1}/${q1v1}` && method === 'PUT') {
            const body = JSON.parse(init.body);
            return Response.json(rawObject({
                ...question1v1Raw, key: { id: q1, versionId: q1v2 },
                content: { ...question1v1Raw.content, text: body.text }, etag: '"q1-etag-2"',
            }), { headers: { ETag: '"q1-etag-2"' } });
        }
        if (url === `/api/v2/questions/${q2}/${q2v1}` && method === 'PUT') {
            const body = JSON.parse(init.body);
            return Response.json(rawObject({
                ...question2v1Raw, key: { id: q2, versionId: q2v2 },
                content: { ...question2v1Raw.content, text: body.text }, etag: '"q2-etag-2"',
            }), { headers: { ETag: '"q2-etag-2"' } });
        }
        if (url === `/api/v2/research/${researchId}/${rv1}/questions` && method === 'POST') {
            const body = JSON.parse(init.body);
            const question3Raw = questionRaw(q3, q3v1, body.text, body.materials, '"q3-etag-1"');
            const research2Raw = researchRaw(rv2, [
                { id: q1, versionId: q1v1 }, { id: q2, versionId: q2v1 }, { id: q3, versionId: q3v1 },
            ], '"r-etag-2"');
            return Response.json({ research: research2Raw, question: question3Raw },
                { status: 201, headers: { ETag: '"r-etag-2"' } });
        }
        if (url === `/api/v2/research/${researchId}/${rv2}` && method === 'PUT') {
            const body = JSON.parse(init.body);
            return Response.json(researchRaw(rv3, body.questions, '"r-etag-3"'),
                { headers: { ETag: '"r-etag-3"' } });
        }
        if (url === `/api/v2/research/${researchId}/${rv3}/questions/link` && method === 'POST') {
            return Response.json(researchRaw(rv4, [
                { id: q2, versionId: q2v2 }, { id: q1, versionId: q1v2 },
                { id: q3, versionId: q3v1 }, { id: q4, versionId: q4v1 },
            ], '"r-etag-4"'), { headers: { ETag: '"r-etag-4"' } });
        }
        return Promise.reject(new Error('Unexpected request ' + method + ' ' + url));
    };
    const api = createHttpResearchApi(request);

    await api.list();
    const snapshot = await api.get(researchId);
    const input = inputOf(snapshot.data);
    input.questions[0].text = 'Первый обновлённый?';
    input.questions[1].text = 'Второй обновлённый?';
    const third = cloneStudy(snapshot.data).questions[0];
    third.id = 'q-local-third';
    third.text = 'Третий?';
    third.materials = [snapshot.data.questions[0].materials[0]];
    third.statements = [];
    input.questions = [input.questions[1], input.questions[0], third];

    const saved = await api.save(researchId, input, snapshot.etag);
    assert.equal(saved.data.version, rv3);
    assert.deepEqual(saved.data.questions.map(question => question.text),
        ['Второй обновлённый?', 'Первый обновлённый?', 'Третий?']);
    const putQuestion1 = calls.find(call => call.url === `/api/v2/questions/${q1}/${q1v1}` && call.init.method === 'PUT');
    assert.equal(putQuestion1.init.headers['If-Match'], '"q1-etag-1"');
    assert.equal(JSON.parse(putQuestion1.init.body).text, 'Первый обновлённый?');
    const putQuestion2 = calls.find(call => call.url === `/api/v2/questions/${q2}/${q2v1}` && call.init.method === 'PUT');
    assert.equal(putQuestion2.init.headers['If-Match'], '"q2-etag-1"');
    const postQuestion = calls.find(call => call.url === `/api/v2/research/${researchId}/${rv1}/questions`);
    assert.ok(postQuestion.init.headers['Idempotency-Key']);
    assert.equal(postQuestion.init.headers['If-Match'], '"r-etag-1"');
    assert.deepEqual(JSON.parse(postQuestion.init.body), {
        text: 'Третий?', materials: [{ id: m1, versionId: m1v1 }],
    });
    const putResearch = calls.find(call => call.url === `/api/v2/research/${researchId}/${rv2}` && call.init.method === 'PUT');
    assert.equal(putResearch.init.headers['If-Match'], '"r-etag-2"');
    assert.deepEqual(JSON.parse(putResearch.init.body).questions, [
        { id: q2, versionId: q2v2 }, { id: q1, versionId: q1v2 }, { id: q3, versionId: q3v1 },
    ]);

    const linkInput = inputOf(saved.data);
    const fourth = cloneStudy(saved.data).questions[0];
    fourth.id = 'q-local-fourth';
    fourth.text = 'Вопрос окружения?';
    fourth.materials = [saved.data.questions[0].materials[0]];
    fourth.statements = [];
    fourth.origin = {
        agent: { did: 'did:cybercore:orion', name: 'Орион' },
        sourceQuestionId: q4, sourceVersion: q4v1,
    };
    linkInput.questions.push(fourth);
    const linked = await api.save(researchId, linkInput, saved.etag);
    assert.equal(linked.data.version, rv4);
    assert.equal(linked.data.questions.length, 4);
    assert.equal(linked.data.questions[3].id, q4);
    assert.equal(linked.data.questions[3].text, 'Вопрос окружения?');
    const linkCall = calls.find(call => call.url === `/api/v2/research/${researchId}/${rv3}/questions/link`);
    assert.equal(linkCall.init.headers['If-Match'], '"r-etag-3"');
    assert.deepEqual(JSON.parse(linkCall.init.body).question, { id: q4, versionId: q4v1 });

    const emptyInput = inputOf(linked.data);
    emptyInput.questions = [];
    await assert.rejects(api.save(researchId, emptyInput, linked.etag),
        error => error.status === 422 && error.fieldErrors?.questions === 'questions_required');
});

test('Production research adapter can be explicitly unavailable', async () => {
    const api = createUnavailableResearchApi();
    await assert.rejects(api.list(), error => error.status === 503 && error.code === 'not_connected');
    await assert.rejects(api.templates(), error => error.status === 503 && error.code === 'not_connected');
});
