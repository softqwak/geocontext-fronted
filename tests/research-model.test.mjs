import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createDemoApi } from '../src/mocks/demo-api.ts';
import { createDemoResearchApi, createUnavailableResearchApi } from '../src/mocks/research-demo.ts';
import { createHttpResearchApi } from '../src/api/research-http.ts';
import {
    cloneStudy, fullPermissions, launchBlockReason, policyLabel, questionStatus, readinessIssues,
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
    assert.equal(template.questionCount, 2);
    assert.equal(template.policy.fixed, true);

    const empty = await research.create({ kind: 'empty' });
    assert.equal(empty.data.status, 'signed');
    assert.equal(empty.data.version, 1);
    assert.equal(empty.data.questions.length, 1);
    assert.equal(empty.data.questions[0].status, 'signed');
    assert.equal(empty.data.questions[0].authors[0].did, 'did:cybercore:demo-alice');
    assert.equal(empty.data.questions[0].policy.fixed, true);
    assert.ok(empty.data.authors[0].did);
    assert.ok((await research.list()).some(study => study.id === empty.data.id));

    const fromTemplate = await research.create({ kind: 'template', id: template.id, version: template.version });
    assert.equal(fromTemplate.data.origin.kind, 'template');
    assert.equal(fromTemplate.data.questions.length, 2);
    assert.equal(fromTemplate.data.questions[0].materials.length, 2);
    assert.deepEqual(fromTemplate.data.questions[0].derivedFrom, { id: 'q-tpl-1', version: 1 });
    assert.equal(fromTemplate.data.questions[0].policy.origin.kind, 'derived');
    assert.equal(fromTemplate.data.questions[0].policy.fixed, true);
    assert.deepEqual((await research.runs(fromTemplate.data.id)), []);

    const copy = await research.create({ kind: 'copy', id: 'vega-contour', version: 3 });
    assert.equal(copy.data.title, 'Кадастровый контур участка (копия)');
    assert.equal(copy.data.origin.kind, 'copy');
    assert.equal(copy.data.derivedFrom?.id, 'vega-contour');
    assert.ok(copy.data.authors.some(author => author.did === 'did:cybercore:demo-alice'));
    assert.equal(copy.data.questions[0].policy.fixed, true);
    await assert.rejects(research.create({ kind: 'copy', id: 'orion-review', version: 2 }), { status: 403 });

    const savedTemplate = await research.saveAsTemplate(empty.data.id, empty.data.version);
    assert.equal(savedTemplate.questionCount, 1);
    assert.ok((await research.templates()).some(item => item.id === savedTemplate.id));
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
    assert.deepEqual(readinessIssues(study).map(issue => issue.label), ['Вопрос 3: нужен материал']);
    const park3Index = study.questions.findIndex(question => question.id === 'q-park-3');
    const plan = (await research.library()).find(material => material.id === 'doc-plan');
    assert.ok(plan);
    study.questions[park3Index].materials.push(plan);
    const saved = await research.save(study.id, inputOf(study), snapshot.etag);
    assert.equal(saved.data.version, study.version + 1);
    assert.equal(saved.data.questions[park3Index].version, 2);
    assert.equal(saved.data.questions[park3Index].editorDid, null);
    assert.equal(readinessIssues(saved.data).length, 0);

    await assert.rejects(research.save(study.id, inputOf(study), snapshot.etag), { status: 412 });

    const stale = cloneStudy(saved.data);
    const readonlyIndex = stale.questions.findIndex(question => question.id === 'q-park-4');
    stale.questions[readonlyIndex].text = 'Недоступная правка';
    await assert.rejects(research.save(stale.id, inputOf(stale), saved.etag), { status: 403 });

    const wrongPolicy = cloneStudy(saved.data);
    wrongPolicy.policy.permissions.supplement = false;
    await assert.rejects(research.save(wrongPolicy.id, inputOf(wrongPolicy), saved.etag), { status: 422 });

    const vega = await research.get('vega-contour');
    const beforeQuestion = vega.data.questions[0];
    const coauthored = await research.addCoauthor('vega-contour', beforeQuestion.id, vega.etag);
    const afterQuestion = coauthored.data.questions[0];
    assert.equal(afterQuestion.version, beforeQuestion.version + 1);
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
    assert.equal(blocked.fieldErrors?.['questions[2].materials'], 'material_required');
    const plan = (await research.library()).find(material => material.id === 'doc-plan');
    const fixed = cloneStudy(park.data);
    fixed.questions.find(question => question.id === 'q-park-3').materials.push(plan);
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
    assert.equal(report.answers.length, 4);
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

test('Upload signs a material with a frozen policy and validates files', async () => {
    const { research } = await fixture();
    const file = new File(['Текст нового материала про сквер'], 'new-note.txt', { type: 'text/plain' });
    const permissions = { ...fullPermissions(), derive: false };
    const material = await research.uploadMaterial(file, { permissions });
    assert.equal(material.version, 1);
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
});

test('Production research adapter can be explicitly unavailable', async () => {
    const api = createUnavailableResearchApi();
    await assert.rejects(api.list(), error => error.status === 503 && error.code === 'not_connected');
    await assert.rejects(api.templates(), error => error.status === 503 && error.code === 'not_connected');
});
