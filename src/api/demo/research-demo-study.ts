// ???????? ????-???????? ??? ??????????????: ????????, ?????, ??????? ? ??????????.

import { ApiError } from '../api.ts';
import {
    cloneAuthor, cloneMaterial, clonePolicy, cloneQuestion, cloneStatementContext, cloneStudy,
    type Address, type AgentRef, type MaterialContent, type Policy, type ResearchQuestion, type ResearchStudy,
    type ResearchTemplate, type SignatureRole, type StudyInput, type VersionValue,
} from '../research-model.ts';
import {
    samePermissions, sameRefs, nextPolicyId, signQuestion, makePolicy, makeAuthor, makeSignature,
    exampleQuestion, ownRights, projectMaterial, projectQuestion, projectStudy, storedMaterial, rightsFor,
    makeRights, newVersion, sameVersionText, hash64,
    type Database, type StoredMaterial,
} from './research-demo-shared.ts';

export function createEmpty(db: Database, me: AgentRef, epoch: () => string, title?: string): ResearchStudy {
    const at = epoch();
    const researchId = crypto.randomUUID();
    const questionId = crypto.randomUUID();
    const researchVersion = newVersion();
    const questionVersion = newVersion();
    const policy = makePolicy(nextPolicyId('pol'), { view: true, use: true, derive: false, supplement: false },
        me.did, at, { kind: 'author_default' });
    const questionPolicy = makePolicy(nextPolicyId('pol-q'), policy.permissions, me.did, at,
        { kind: 'inherited', from: { id: researchId, version: researchVersion } });
    const question = exampleQuestion({
        id: questionId, version: questionVersion, homeDid: me.did, text: '',
        authors: [makeAuthor(me.did, 'author', at, questionVersion)],
        signatures: [makeSignature(me.did, 'author', at, questionVersion, 'empty-question')],
        policy: questionPolicy, materials: [], createdAt: at,
    });
    const study: ResearchStudy = {
        id: researchId, version: researchVersion, title: title ?? '',
        questions: [question],
        policy, rights: ownRights(),
        authors: [makeAuthor(me.did, 'author', at, researchVersion)],
        editorDid: null,
        signatures: [makeSignature(me.did, 'author', at, researchVersion, 'empty-research')],
        status: 'signed', createdAt: at, updatedAt: at,
        previous: null, derivedFrom: null, links: [{ id: questionId, version: questionVersion }],
        etag: '"' + hash64(researchId + ':' + researchVersion) + '"',
        homeDid: me.did, owner: { ...me }, owned: true, favorite: false, archived: false,
        latestSuccessfulRunId: null, origin: { kind: 'empty' },
    };
    db.studies.unshift(study);
    return study;
    }

export function deriveComposition(
    db: Database, me: AgentRef, questions: ResearchQuestion[], source: Address, sourceTitle: string, at: string,
    ): ResearchQuestion[] {
    return questions.map(question => {
        const copied = cloneQuestion(question);
        const oldAddress: Address = { id: question.id, version: question.version };
        const version = newVersion();
        copied.id = crypto.randomUUID();
        copied.homeDid = me.did;
        copied.version = version;
        copied.previous = null;
        copied.derivedFrom = oldAddress;
        copied.etag = '"' + hash64(copied.id + ':' + version) + '"';
        copied.authors = copied.authors.map(author => makeAuthor(author.did, author.role, at, version, 'inherited', oldAddress));
        if (!copied.authors.some(author => author.did === me.did)) {
            copied.authors.push(makeAuthor(me.did, 'coauthor', at, version));
        } else {
            const existing = copied.authors.find(author => author.did === me.did);
            if (existing) existing.role = 'author';
        }
        copied.policy = {
            ...clonePolicy(copied.policy),
            origin: { kind: 'derived', from: oldAddress },
            fixed: true,
            fixedAt: at,
        };
        copied.signatures = [...copied.signatures.map(signature => ({ ...signature })),
            makeSignature(me.did, copied.authors.length === 1 ? 'author' : 'coauthor', at, version, copied.id)];
        copied.materials = copied.materials.map(material => {
            const next = cloneMaterial(material);
            const materialVersion = newVersion();
            const oldMaterial: Address = { id: material.id, version: material.version };
            next.id = crypto.randomUUID();
            next.homeDid = me.did;
            next.version = materialVersion;
            next.latestVersion = materialVersion;
            next.previous = null;
            next.derivedFrom = oldMaterial;
            next.authors = next.authors.map(author => makeAuthor(author.did, author.role, at, materialVersion, 'inherited', oldMaterial));
            if (!next.authors.some(author => author.did === me.did)) next.authors.push(makeAuthor(me.did, 'coauthor', at, materialVersion));
            next.policy = { ...clonePolicy(next.policy), origin: { kind: 'derived', from: oldMaterial }, fixed: true, fixedAt: at };
            next.signatures = [makeSignature(me.did, 'author', at, materialVersion, next.id + ':' + next.name)];
            next.etag = '"' + hash64(next.id + ':' + materialVersion) + '"';
            next.rights = ownRights();
            const content: MaterialContent = {
                kind: next.kind, title: next.name, mediaType: next.mediaType,
                text: next.text, geoJson: next.geoJson, sha256: next.sha256,
            };
            db.materials.push({ ...next, content });
            return next;
        });
        copied.rights = ownRights();
        return copied;
    }).map((question, index) => ({ ...question, position: index } as ResearchQuestion));
    }

export function makeDerivedStudy(
    db: Database, me: AgentRef, source: ResearchStudy | ResearchTemplate, kind: 'copy' | 'template',
    at: string, sourceAddress: Address,
    ): ResearchStudy {
    const id = crypto.randomUUID();
    const version = newVersion();
    const questions = deriveComposition(db, me, source.questions, sourceAddress, source.title, at);
    const authors = source.authors.map(author => makeAuthor(author.did, author.role, at, version, 'inherited', sourceAddress));
    if (!authors.some(author => author.did === me.did)) authors.push(makeAuthor(me.did, 'coauthor', at, version));
    else {
        const existing = authors.find(author => author.did === me.did);
        if (existing) existing.role = 'author';
    }
    const policy: Policy = {
        ...clonePolicy(source.policy),
        id: nextPolicyId('pol'),
        authorDid: source.policy.authorDid,
        origin: { kind: 'derived', from: sourceAddress },
        fixed: true,
        fixedAt: at,
    };
    const baseTitle = kind === 'template' && 'description' in source ? source.title : source.title + ' (копия)';
    const study: ResearchStudy = {
        id, version, title: baseTitle,
        questions,
        policy, rights: ownRights(),
        authors, editorDid: null,
        signatures: [makeSignature(me.did, authors.length === 1 ? 'author' : 'coauthor', at, version, id)],
        status: 'signed', createdAt: at, updatedAt: at,
        previous: null, derivedFrom: sourceAddress,
        links: questions.map(question => ({ id: question.id, version: question.version })),
        etag: '"' + hash64(id + ':' + version) + '"',
        homeDid: me.did, owner: { ...me }, owned: true, favorite: false, archived: false,
        latestSuccessfulRunId: null,
        origin: kind === 'template'
            ? { kind: 'template', source: { type: 'template', id: source.id, version: source.version, title: source.title } }
            : { kind: 'copy', source: { type: 'research', id: source.id, version: source.version, title: source.title } },
    };
    db.studies.unshift(study);
    return study;
    }

export function saveStudy(db: Database, study: ResearchStudy, input: StudyInput, me: AgentRef, epoch: () => string): ResearchStudy {
    const at = epoch();
    const editable = study.homeDid === me.did || study.policy.permissions.supplement;
    if (!editable) throw new ApiError(403, 'forbidden');
    if (!samePermissions(study.policy.permissions, input.policy.permissions) || study.policy.fixed !== input.policy.fixed) {
        throw new ApiError(422, 'policy_immutable');
    }
    if (input.questions.length !== 1) {
        throw new ApiError(422, 'validation_failed', undefined, { questions: 'single_question_required' });
    }
    const existing = new Map(study.questions.map(question => [question.id, question]));
    const inputIds = input.questions.map(question => question.id);
    const added = input.questions.filter(question => !existing.has(question.id));
    const removed = study.questions.filter(question => !inputIds.includes(question.id));
    const orderChanged = study.questions.filter(question => inputIds.includes(question.id)).map(question => question.id).join('|')
        !== inputIds.filter(id => existing.has(id)).join('|');
    const titleChanged = study.title !== input.title;
    const extraChanged = JSON.stringify(study.additionalFields ?? {}) !== JSON.stringify(input.extraFields ?? {});
    const structural = titleChanged || extraChanged || orderChanged || added.length > 0 || removed.length > 0;
    if (structural && !(study.homeDid === me.did || study.policy.permissions.supplement)) {
        throw new ApiError(403, 'forbidden');
    }

    const questions: ResearchQuestion[] = [];
    for (const incoming of input.questions) {
        const old = existing.get(incoming.id);
        const materials = incoming.materials.map(material => {
            const stored = storedMaterial(db, { id: material.id, version: material.version });
            return projectMaterial(db, stored, me);
        });
        if (!old) {
            if (incoming.origin?.sourceQuestionId && incoming.origin.sourceVersion) {
                const sourceQuestion = [
                    ...db.counterpartyQuestions,
                    ...db.studies.flatMap(item => item.questions),
                ].find(item => item.id === incoming.origin!.sourceQuestionId
                    && sameVersionText(item.version, incoming.origin!.sourceVersion));
                if (sourceQuestion) {
                    questions.push(projectQuestion(db, sourceQuestion, me));
                    continue;
                }
            }
            const version = newVersion();
            const basePolicy = incoming.policy?.permissions ? incoming.policy : study.policy;
            const inherited = samePermissions(basePolicy.permissions, study.policy.permissions);
            const policy = makePolicy(
                nextPolicyId('pol-q'), basePolicy.permissions, inherited ? study.policy.authorDid : me.did, at,
                inherited ? { kind: 'inherited', from: { id: study.id, version: study.version } } : { kind: 'author_explicit', from: { id: study.id, version: study.version } },
            );
            const question = exampleQuestion({
                id: crypto.randomUUID(), version, homeDid: me.did, text: incoming.text,
                authors: [makeAuthor(me.did, 'author', at, version)],
                signatures: [makeSignature(me.did, 'author', at, version, incoming.text)],
                policy, materials, statements: incoming.statements, createdAt: at,
            });
            questions.push(question);
            continue;
        }
        if (!samePermissions(old.policy.permissions, incoming.policy.permissions) || old.policy.fixed !== incoming.policy.fixed) {
            throw new ApiError(422, 'policy_immutable');
        }
        const oldStatements = (old.statements ?? []).map(cloneStatementContext);
        const newStatements = (incoming.statements ?? []).map(cloneStatementContext);
        const statementsChanged = JSON.stringify(oldStatements) !== JSON.stringify(newStatements);
        const contentChanged = old.text !== incoming.text || statementsChanged || !sameRefs(
            old.materials.map(material => ({ id: material.id, version: material.version })),
            materials.map(material => ({ id: material.id, version: material.version })),
        );
        if (contentChanged && !(old.homeDid === me.did || old.policy.permissions.supplement)) {
            throw new ApiError(403, 'forbidden');
        }
        if (!contentChanged) {
            questions.push({ ...cloneQuestion(old), materials, rights: rightsFor(old.homeDid, me, old.policy) });
            continue;
        }
        const version = newVersion();
        const role: SignatureRole = old.authors.some(author => author.did === me.did) ? 'author' : 'editor';
        const policy = clonePolicy(old.policy);
        const updated = signQuestion(old, incoming.text, materials, policy, me.did, role, at, version, newStatements);
        updated.rights = rightsFor(updated.homeDid, me, updated.policy);
        questions.push(updated);
    }
    const anyQuestionChanged = questions.some(question => {
        const old = existing.get(question.id);
        return !old || !sameVersionText(old.version, question.version);
    });
    const changed = structural || anyQuestionChanged;
    if (!changed) {
        study.questions = questions.map(question => {
            const old = existing.get(question.id);
            return old && sameVersionText(old.version, question.version) ? old : question;
        });
        return study;
    }
    const version = newVersion();
    const role: SignatureRole = study.authors.some(author => author.did === me.did) ? 'author' : 'editor';
    const updated: ResearchStudy = {
        ...study,
        version,
        title: input.title,
        questions,
        authors: study.authors.map(cloneAuthor),
        editorDid: role === 'editor' ? me.did : null,
        signatures: [...study.signatures.map(signature => ({ ...signature })),
            makeSignature(me.did, role, at, version, study.id + ':' + version + ':' + input.title)],
        updatedAt: at,
        previous: { id: study.id, version: study.version },
        links: questions.map(question => ({ id: question.id, version: question.version })),
        additionalFields: { ...(input.extraFields ?? {}) },
        extraFields: input.extraFields ? { ...input.extraFields } : undefined,
        favorite: input.favorite ?? study.favorite,
        archived: input.archived ?? study.archived,
        etag: '"' + hash64(study.id + ':' + version + ':' + at) + '"',
    };
    return updated;
    }
