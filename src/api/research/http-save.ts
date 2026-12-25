// ?????????? ???????????? ? ????????? ?????????????? ??????? ? ?????????? (API v2).

import { ApiError } from '../api.ts';
import { isRecord } from '../contract.ts';
import {
    cloneStatementContext, sameAddress, sameVersion,
    type Address, type MaterialVersion, type ResearchQuestion, type ResearchRun, type ResearchReport,
    type ResearchStudy, type StudyInput, type StudySnapshot, type VersionValue,
} from '../research-model.ts';
import {
    mapAddress, mapKeyAddress, mapPolicy, wireAddress, wireStatementContext, type Raw,
} from './http-codec.ts';
import type { createTransport } from './http-transport.ts';

type Transport = ReturnType<typeof createTransport>;

export type SaveStudyDeps = {
    transport: Transport;
    rawStudies: Map<string, Raw>;
    rawQuestions: Map<string, Raw>;
    questions: Map<string, ResearchQuestion>;
    studyVersions: Map<string, VersionValue>;
    getRawQuestion: (ref: Address) => Promise<Raw>;
    rememberRawQuestion: (raw: Raw) => ResearchQuestion;
    getMaterial: (ref: Address) => Promise<MaterialVersion>;
    hydrateStudy: (raw: Raw, origin?: ResearchStudy['origin']) => Promise<StudySnapshot>;
};

function idKey(ref: Address) {
    return ref.id + ':' + ref.version;
}

function newKey() {
    if (typeof globalThis.crypto?.randomUUID === 'function') return crypto.randomUUID();
    return 'k-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2);
}

export function createSaveStudy(deps: SaveStudyDeps) {
    const { transport, rawStudies, rawQuestions, questions, studyVersions, getRawQuestion, rememberRawQuestion, getMaterial, hydrateStudy } = deps;
    const { json } = transport;

        async function save(id: string, input: StudyInput, etag: string): Promise<StudySnapshot> {
            const researchId = id;
            let researchVersion = input.version;
            let researchRaw = rawStudies.get(idKey({ id, version: researchVersion }));
            let researchEtag = etag;
            if (!researchRaw) {
                const response = await json<Raw>('/research/' + encodeURIComponent(id) + '/' + researchVersion);
                researchRaw = response.data;
                researchEtag = response.etag || researchRaw.etag || etag;
            }
            if (researchEtag !== etag) throw new ApiError(412, 'version_conflict');
            if (input.questions.length !== 1) {
                throw new ApiError(422, 'validation_failed', undefined, { questions: 'single_question_required' });
            }
            const currentContent = (isRecord(researchRaw.content) ? researchRaw.content : {}) as Raw;
            const currentQuestionRefs: Address[] = Array.isArray(currentContent.questions)
                ? currentContent.questions.map(mapAddress) : [];
            const currentResearchPolicy = mapPolicy(researchRaw.policy ?? {});
            const currentTitle = String(currentContent.title ?? '');

            const hadQuestion = new Set(currentQuestionRefs.map(ref => ref.id));

            async function updateResearchRaw(response: Raw, responseEtag?: string) {
                researchRaw = response;
                const key = mapKeyAddress(response.key);
                researchVersion = key.version;
                researchEtag = responseEtag || response.etag || ('"' + researchVersion + '"');
                rawStudies.set(idKey({ id: researchId, version: researchVersion }), response);
                studyVersions.set(researchId, researchVersion);
            }

            async function applyQuestionEdits(source: ResearchQuestion): Promise<Address | null> {
                if (!hadQuestion.has(source.id)) return null;
                const oldRaw = await getRawQuestion({ id: source.id, version: source.version }).catch(async () => {
                    return undefined;
                });
                if (oldRaw) {
                    const rawRefs = isRecord(oldRaw.content) && Array.isArray(oldRaw.content.materials)
                        ? oldRaw.content.materials.map(mapAddress) : [];
                    await Promise.all(rawRefs.map(ref => getMaterial(ref).catch(() => undefined)));
                }
                const oldKey = idKey({ id: source.id, version: source.version });
                const old = oldRaw ? rememberRawQuestion(oldRaw) : questions.get(oldKey);
                if (!old) throw new ApiError(404, 'not_found');
                const oldRefs = old.materials.map(material => ({ id: material.id, version: material.version }));
                const newRefs = source.materials.map(material => ({ id: material.id, version: material.version }));
                let currentAddr: Address = { id: source.id, version: source.version };
                let currentRaw = rawQuestions.get(idKey(currentAddr)) ?? oldRaw;
                let currentEtag = source.etag || old.etag || (currentRaw?.etag as string | undefined);
                if (!currentEtag) {
                    const fetched = await json<Raw>('/questions/' + encodeURIComponent(source.id) + '/' + source.version);
                    currentRaw = fetched.data;
                    currentEtag = fetched.etag || currentRaw.etag;
                }
                async function saveQuestionResponse(response: Raw, headerEtag?: string) {
                    const address = mapKeyAddress(response.key);
                    rawQuestions.set(idKey(address), response);
                    await Promise.all((isRecord(response.content) && Array.isArray(response.content.materials)
                        ? response.content.materials.map(mapAddress) : []).map(ref => getMaterial(ref).catch(() => undefined)));
                    rememberRawQuestion(response);
                    currentAddr = address;
                    currentRaw = response;
                    currentEtag = headerEtag || response.etag || currentEtag;
                }
                const oldStatements = (old.statements ?? []).map(cloneStatementContext);
                const newStatements = (source.statements ?? []).map(cloneStatementContext);
                const textChanged = old.text !== source.text;
                const statementsChanged = JSON.stringify(oldStatements) !== JSON.stringify(newStatements);
                if (textChanged || statementsChanged) {
                    const payload: Raw = {};
                    if (textChanged) payload.text = source.text;
                    if (statementsChanged) payload.statements = newStatements.map(wireStatementContext);
                    const response = await json<Raw>('/questions/' + encodeURIComponent(currentAddr.id) + '/' + currentAddr.version,
                        'PUT', payload, { 'If-Match': currentEtag! });
                    await saveQuestionResponse(response.data, response.etag);
                }
                const sameIds = oldRefs.length === newRefs.length
                    && oldRefs.every((ref, index) => ref.id === newRefs[index].id && sameVersion(ref.version, newRefs[index].version));
                if (!sameIds) {
                    const oldById = new Map(oldRefs.map(ref => [ref.id, ref]));
                    const newById = new Map(newRefs.map(ref => [ref.id, ref]));
                    for (const ref of oldRefs) {
                        if (!newById.has(ref.id)) {
                            const response = await json<Raw>('/questions/' + encodeURIComponent(currentAddr.id) + '/' + currentAddr.version
                                + '/materials/' + encodeURIComponent(ref.id), 'DELETE', undefined, { 'If-Match': currentEtag! });
                            await saveQuestionResponse(response.data, response.etag);
                        }
                    }
                    for (const ref of newRefs) {
                        const previous = oldById.get(ref.id);
                        if (!previous) {
                            const response = await json<Raw>('/questions/' + encodeURIComponent(currentAddr.id) + '/' + currentAddr.version
                                + '/materials', 'POST', { material: wireAddress(ref) }, { 'If-Match': currentEtag! });
                            await saveQuestionResponse(response.data, response.etag);
                        } else if (!sameVersion(previous.version, ref.version)) {
                            const response = await json<Raw>('/questions/' + encodeURIComponent(currentAddr.id) + '/' + currentAddr.version
                                + '/materials/' + encodeURIComponent(ref.id), 'PUT', { material: wireAddress(ref) }, { 'If-Match': currentEtag! });
                            await saveQuestionResponse(response.data, response.etag);
                        }
                    }
                }
                return currentAddr;
            }

            const question = input.questions[0];
            let finalAddress: Address;
            if (hadQuestion.has(question.id)) {
                finalAddress = await applyQuestionEdits(question) ?? { id: question.id, version: question.version };
            } else if (question.origin?.sourceQuestionId && question.origin.sourceVersion) {
                const linkedRef = { id: question.origin.sourceQuestionId, version: question.origin.sourceVersion };
                const response = await json<Raw>('/research/' + encodeURIComponent(researchId) + '/' + researchVersion + '/questions/link',
                    'POST', { question: wireAddress(linkedRef) }, { 'If-Match': researchEtag });
                await updateResearchRaw(response.data, response.etag);
                const rawQuestion = await getRawQuestion(linkedRef).catch(() => undefined);
                if (rawQuestion) rememberRawQuestion(rawQuestion);
                finalAddress = linkedRef;
            } else {
                const payload: Raw = {
                    text: question.text,
                    materials: question.materials.map(material => wireAddress(material)),
                };
                if (question.statements?.length) payload.statements = question.statements.map(wireStatementContext);
                const explicitPolicy = question.policy.origin.kind === 'author_explicit'
                    || JSON.stringify(question.policy.permissions) !== JSON.stringify(currentResearchPolicy.permissions);
                if (explicitPolicy) payload.policy = { permissions: question.policy.permissions };
                const response = await json<Raw>('/research/' + encodeURIComponent(researchId) + '/' + researchVersion + '/questions',
                    'POST', payload, { 'If-Match': researchEtag, 'Idempotency-Key': newKey() });
                const result = isRecord(response.data) ? response.data as Raw : {};
                if (!isRecord(result.question)) throw new ApiError(502, 'unsupported_response');
                const questionRaw = result.question as Raw;
                const questionAddress = mapKeyAddress(questionRaw.key);
                rawQuestions.set(idKey(questionAddress), questionRaw);
                const refs = isRecord(questionRaw.content) && Array.isArray(questionRaw.content.materials)
                    ? questionRaw.content.materials.map(mapAddress) : [];
                await Promise.all(refs.map(ref => getMaterial(ref).catch(() => undefined)));
                rememberRawQuestion(questionRaw);
                finalAddress = questionAddress;
                if (isRecord(result.research)) await updateResearchRaw(result.research, response.etag);
            }

            const researchContentNow = (isRecord(researchRaw.content) ? researchRaw.content : {}) as Raw;
            const currentAfterQuestion: Address[] = Array.isArray(researchContentNow.questions)
                ? researchContentNow.questions.map(mapAddress) : [];
            const oldTitle = String(researchContentNow.title ?? currentTitle);
            const oldAdditional = researchContentNow.additionalFields;
            const newAdditional = input.extraFields ?? {};
            const titleChanged = oldTitle !== input.title;
            const compositionChanged = currentAfterQuestion.length !== 1
                || !sameAddress(currentAfterQuestion[0], finalAddress);
            const extraChanged = JSON.stringify(oldAdditional ?? {}) !== JSON.stringify(newAdditional);
            if (titleChanged || compositionChanged || extraChanged) {
                const payload: Raw = {};
                if (titleChanged) payload.title = input.title;
                if (compositionChanged) payload.questions = [wireAddress(finalAddress)];
                if (extraChanged) {
                    if (Object.keys(newAdditional).length) payload.additionalFields = newAdditional;
                    else payload.clearAdditionalFields = true;
                }
                const response = await json<Raw>('/research/' + encodeURIComponent(researchId) + '/' + researchVersion,
                    'PUT', payload, { 'If-Match': researchEtag });
                await updateResearchRaw(response.data, response.etag);
            }
            return hydrateStudy(researchRaw);
        }

    return save;
}
