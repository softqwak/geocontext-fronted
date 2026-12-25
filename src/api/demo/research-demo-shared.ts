// ????? ????, ????????? ? ????????? ????-???????? ????????????.

import { ApiError } from '../api.ts';
import {
    agentFromDid, cloneAuthor, cloneMaterial, clonePolicy, cloneQuestion, cloneStatementContext, cloneStudy,
    fullPermissions, sameVersion,
    type Address, type AgentRef, type Author, type MaterialContent, type MaterialKind, type MaterialVersion, type Permissions,
    type Policy, type PolicyOrigin, type ReportAnswer, type ResearchQuestion, type ResearchReport, type ResearchRun,
    type ResearchStudy, type ResearchTemplate, type Rights, type Signature, type SignatureRole, type Statement, type StatementContext, type StudySnapshot, type VersionValue,
} from '../research-model.ts';

export type StoredMaterial = MaterialVersion & { content: MaterialContent };
export type Database = {
    materials: StoredMaterial[];
    counterpartyQuestions: ResearchQuestion[];
    studies: ResearchStudy[];
    templates: ResearchTemplate[];
    runs: ResearchRun[];
    reports: ResearchReport[];
    statements: Statement[];
};

export const DB_KEY = 'geocontext.demo.research.v2';
export const DAY = 24 * 60 * 60 * 1000;
export const day = (n: number) => new Date(Date.UTC(2026, 11, n, 9)).toISOString();

export const ME: AgentRef = { did: 'did:cybercore:demo-alice', name: 'Учебный агент' };
export const ORION: AgentRef = { did: 'did:cybercore:demo-orion', name: 'Агент Орион' };
export const VEGA: AgentRef = { did: 'did:cybercore:demo-vega', name: 'Агент Вега' };

export const names = new Map<string, string>([
    [ME.did, ME.name], [ORION.did, ORION.name], [VEGA.did, VEGA.name],
]);

export function copy<T>(value: T): T {
    return JSON.parse(JSON.stringify(value)) as T;
}

export function fingerprint(text: string) {
    let hash = 2166136261;
    for (let index = 0; index < text.length; index++) {
        hash ^= text.charCodeAt(index);
        hash = Math.imul(hash, 16777619);
    }
    return (hash >>> 0).toString(16).padStart(8, '0');
}

export function hash64(text: string) {
    let result = '';
    for (let index = 0; index < 8; index++) result += fingerprint(text + '|' + index);
    return result.slice(0, 64);
}

export function sameVersionText(first: VersionValue, second: VersionValue) {
    return sameVersion(first, second);
}

export function newVersion(): string {
    return crypto.randomUUID();
}

export function latestByChain<T extends { version: VersionValue; previous?: Address | null; createdAt?: string; updatedAt?: string }>(items: T[]): T | undefined {
    if (!items.length) return undefined;
    const referenced = new Set(items.filter(item => item.previous).map(item => String(item.previous!.version)));
    const roots = items.filter(item => !referenced.has(String(item.version)));
    const pool = roots.length ? roots : items;
    return [...pool].sort((a, b) => String(b.updatedAt ?? b.createdAt ?? '').localeCompare(String(a.updatedAt ?? a.createdAt ?? '')))[0];
}

export function makeSignature(signerDid: string, role: SignatureRole, at: string, version: VersionValue, payload: string): Signature {
    const payloadHash = hash64([signerDid, role, version, payload, at].join('|'));
    const scheme = signerDid.startsWith('did:cybercore:') ? 'did:cybercore' as const : 'session-attested' as const;
    return {
        signerDid, role, signedAt: at, algorithm: 'ES256',
        keyId: scheme === 'session-attested' ? 'did:cybercore:node' : signerDid,
        scheme, payloadHash,
        signature: hash64(payloadHash + signerDid + role).slice(0, 86),
        verified: true,
    };
}

export function openPermissions(): Permissions {
    return fullPermissions();
}

export function useOnlyPermissions(): Permissions {
    return { view: true, use: true, derive: false, supplement: false };
}

export function appendPermissions(): Permissions {
    return { view: true, use: true, derive: true, supplement: true };
}

export function hiddenPermissions(): Permissions {
    return { view: false, use: false, derive: false, supplement: false };
}

export function makePolicy(
    id: string, permissions: Permissions, authorDid: string, at: string,
    origin: PolicyOrigin = { kind: 'author_default' }, fixed = true,
): Policy {
    return {
        id, version: 1, permissions: { ...permissions }, authorDid,
        origin: { ...origin, from: origin.from ? { ...origin.from } : origin.from },
        fixed, fixedAt: fixed ? at : null,
    };
}

export function makeRights(permissions: Permissions, basis: Rights['basis'] = 'policy'): Rights {
    return { permissions: { ...permissions }, basis };
}

export function ownRights(): Rights {
    return makeRights(openPermissions(), 'author');
}

export function makeAuthor(
    did: string, role: 'author' | 'coauthor', at: string,
    firstVersion: VersionValue = 1, origin: 'signature' | 'inherited' = 'signature',
    from?: Address | null,
): Author {
    return {
        did, role, since: at, firstVersion, origin,
        from: from ? { ...from } : from,
        name: names.get(did),
    };
}

export function refreshNames<T extends { did: string; name?: string }>(item: T): T {
    return { ...item, name: item.name ?? names.get(item.did) };
}

export function projectAuthor(author: Author): Author {
    return refreshNames(cloneAuthor(author));
}

export function materialHistory(db: Database, id: string) {
    return db.materials.filter(item => item.id === id);
}

export function latestMaterialOf(db: Database, id: string) {
    return latestByChain(materialHistory(db, id));
}

export function projectMaterial(db: Database, material: MaterialVersion, me: AgentRef): MaterialVersion {
    const copyMaterial = cloneMaterial(material);
    const latest = latestMaterialOf(db, material.id);
    copyMaterial.latestVersion = latest?.version ?? material.version;
    copyMaterial.author = { ...copyMaterial.author, name: copyMaterial.author.name || names.get(copyMaterial.author.did) || copyMaterial.author.did };
    copyMaterial.authors = copyMaterial.authors.map(projectAuthor);
    copyMaterial.rights = rightsFor(copyMaterial.homeDid, me, copyMaterial.policy);
    return copyMaterial;
}

export function projectQuestion(db: Database, question: ResearchQuestion, me: AgentRef): ResearchQuestion {
    const result = cloneQuestion(question);
    result.authors = result.authors.map(projectAuthor);
    result.materials = result.materials.map(material => {
        const stored = db.materials.find(item => item.id === material.id && sameVersionText(item.version, material.version));
        return stored ? projectMaterial(db, stored, me) : projectMaterial(db, material, me);
    });
    result.rights = rightsFor(question.homeDid, me, question.policy);
    return result;
}

export function projectStudy(db: Database, study: ResearchStudy, me: AgentRef): ResearchStudy {
    const result = cloneStudy(study);
    result.owner = agentFromDid(study.homeDid, names.get(study.homeDid));
    result.owned = study.homeDid === me.did;
    result.authors = result.authors.map(projectAuthor);
    result.questions = result.questions.map(question => projectQuestion(db, question, me));
    result.rights = rightsFor(study.homeDid, me, study.policy);
    return result;
}

export function rightsFor(homeDid: string, me: AgentRef, policy: Policy): Rights {
    if (homeDid === me.did) return ownRights();
    return makeRights(policy.permissions, 'policy');
}

export function projectTemplate(db: Database, template: ResearchTemplate, me: AgentRef): ResearchTemplate {
    const result = copy(template);
    result.authors = result.authors.map(projectAuthor);
    result.questions = result.questions.map(question => projectQuestion(db, question, me));
    result.questionCount = result.questions.length;
    result.materialCount = result.questions.reduce((sum, item) => sum + item.materials.length, 0);
    return result;
}

export function storedMaterial(db: Database, ref: Address): StoredMaterial {
    const found = db.materials.find(item => item.id === ref.id && sameVersionText(item.version, ref.version));
    if (!found) throw new ApiError(404, 'not_found');
    return found;
}

export function latestMaterials(db: Database, filter: (material: StoredMaterial) => boolean): StoredMaterial[] {
    const latest = new Map<string, StoredMaterial>();
    for (const material of db.materials) {
        if (!filter(material)) continue;
        const current = latest.get(material.id);
        if (!current) {
            latest.set(material.id, material);
            continue;
        }
        const candidate = latestByChain(materialHistory(db, material.id));
        if (candidate && sameVersionText(candidate.version, material.version)) latest.set(material.id, material);
    }
    return [...latest.values()].sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}

export function exampleMaterial(input: {
    id: string; version: VersionValue; title: string; kind: MaterialKind; author: AgentRef;
    policy: Policy; content: MaterialContent; createdAt: string; indexStatus?: MaterialVersion['indexStatus'];
}): StoredMaterial {
    const signature = makeSignature(input.author.did, 'author', input.createdAt, input.version, input.title);
    return {
        id: input.id, version: input.version, latestVersion: input.version, homeDid: input.author.did,
        name: input.title, kind: input.kind, mediaType: input.content.mediaType,
        text: input.content.text, geoJson: input.content.geoJson, sha256: input.content.sha256,
        indexStatus: input.indexStatus,
        createdAt: input.createdAt,
        author: { ...input.author },
        authors: [makeAuthor(input.author.did, 'author', input.createdAt, input.version)],
        editorDid: null,
        signatures: [signature],
        policy: clonePolicy(input.policy),
        rights: makeRights(input.policy.permissions, input.policy.authorDid === input.author.did ? 'author' : 'policy'),
        status: 'signed',
        etag: '"' + hash64(input.id + ':' + input.version) + '"',
        previous: typeof input.version === 'number' && input.version > 1
            ? { id: input.id, version: input.version - 1 } : null,
        derivedFrom: null,
        hasGeometry: input.kind === 'geojson',
        content: copy(input.content),
    };
}

export function exampleQuestion(input: {
    id: string; version: VersionValue; homeDid: string; text: string; authors: Author[];
    signatures: Signature[]; policy: Policy; materials: MaterialVersion[];
    statements?: StatementContext[];
    editorDid?: string | null; origin?: ResearchQuestion['origin']; derivedFrom?: Address | null;
    createdAt: string;
}): ResearchQuestion {
    return {
        id: input.id, version: input.version, homeDid: input.homeDid, text: input.text,
        materials: input.materials.map(material => cloneMaterial(material)),
        statements: input.statements?.map(cloneStatementContext),
        authors: input.authors.map(cloneAuthor), editorDid: input.editorDid ?? null,
        signatures: input.signatures.map(signature => ({ ...signature })),
        policy: clonePolicy(input.policy),
        rights: makeRights(input.policy.permissions, input.homeDid === input.policy.authorDid ? 'author' : 'policy'),
        status: 'signed',
        previous: typeof input.version === 'number' && input.version > 1
            ? { id: input.id, version: input.version - 1 } : null,
        derivedFrom: input.derivedFrom ?? null,
        etag: '"' + hash64(input.id + ':' + input.version) + '"',
        origin: input.origin,
    };
}

export function normalize(db: Database) {
    db.materials ??= [];
    db.counterpartyQuestions ??= [];
    db.studies ??= [];
    db.templates ??= [];
    db.runs ??= [];
    db.reports ??= [];
    db.statements ??= [];
}

export function findStudy(db: Database, id: string): ResearchStudy {
    const study = db.studies.find(item => item.id === id);
    if (!study) throw new ApiError(404, 'not_found');
    return study;
}

export function publicSnapshot(db: Database, study: ResearchStudy, me: AgentRef): StudySnapshot {
    return { data: projectStudy(db, study, me), etag: study.etag || ('"' + hash64(study.id + ':' + study.version) + '"') };
}

export function samePermissions(a: Permissions, b: Permissions) {
    return JSON.stringify(a) === JSON.stringify(b);
}

export function sameRefs(a: Address[], b: Address[]) {
    return a.length === b.length && a.every((item, index) => item.id === b[index].id && sameVersionText(item.version, b[index].version));
}

export function nextPolicyId(prefix: string) {
    return prefix + '-' + crypto.randomUUID();
}

export function bindPolicy(policy: Policy, authorDid: string, fixedAt: string | null): Policy {
    return {
        ...clonePolicy(policy),
        fixed: fixedAt !== null,
        fixedAt,
    };
}

export function signQuestion(
    question: ResearchQuestion, text: string, materials: MaterialVersion[], policy: Policy,
    signerDid: string, role: SignatureRole, at: string, version: VersionValue,
    statements?: StatementContext[],
): ResearchQuestion {
    const existingAuthors = question.authors.map(cloneAuthor);
    const authors = existingAuthors;
    if ((role === 'author' || role === 'coauthor') && !authors.some(author => author.did === signerDid)) {
        authors.push(makeAuthor(signerDid, role, at, version));
    }
    return {
        ...question,
        version, text, materials: materials.map(cloneMaterial),
        statements: (statements ?? question.statements ?? []).map(cloneStatementContext),
        policy: clonePolicy(policy),
        authors,
        editorDid: role === 'editor' ? signerDid : null,
        signatures: [...question.signatures.map(signature => ({ ...signature })),
            makeSignature(signerDid, role, at, version, text + ':' + question.id)],
        status: 'signed',
        etag: '"' + hash64(question.id + ':' + version + ':' + text) + '"',
        previous: { id: question.id, version: question.version },
        rights: makeRights(policy.permissions, 'policy'),
    };
}
