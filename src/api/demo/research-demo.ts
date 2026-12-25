// Демо-адаптер исследования (API v2). Синтетические агенты, DID, подписи,
// политики, контрагенты, GeoJSON, шаблоны, запуски, расхождение и отчёты.
// Хранилище изолировано от старой demo-библиотеки API v1.

import { ApiError } from '../api.ts';
import type { Session } from '../contract.ts';
import { parseGeo } from '../../features/map/geo.ts';
import {
    agentFromDid, buildStatementProposal, cloneAuthor, cloneMaterial, clonePolicy, cloneQuestion,
    cloneSignature, cloneStatement, cloneStatementContext, cloneStatementSource, cloneStudy, computeStatementFreshness,
    confidencePercent, currentSignature, fullPermissions, issuesFromFieldErrors,
    parseVersionValue, readinessIssues, runsNewestFirst, sameVersion, statementResultKeyId, statementSourceFromReport,
    type Address, type AgentRef, type AnswerStatus, type Author, type Counterparty, type VersionValue,
    type CreateStudyInput, type DivergenceView, type MaterialContent, type MaterialKind,
    type MaterialVersion, type Permissions, type Policy, type PolicyDraft, type PolicyOrigin,
    type ProposeStatementInput, type ReportAnswer, type ReportEvidence, type ResearchApi, type ResearchQuestion,
    type ResearchReport, type ResearchRun, type ResearchStudy, type ResearchTemplate,
    type Rights, type RunQuestionSnapshot, type Signature, type SignatureRole,
    type Statement, type StatementContext, type StatementFreshness, type StatementProposal,
    type StatementResultCandidate, type StatementResultKey, type StatementResultSource, type StatementSnapshot,
    type StudyInput, type StudySnapshot, type PolicyDraft as DraftPolicy,
} from '../research-model.ts';

type StoredMaterial = MaterialVersion & { content: MaterialContent };
type Database = {
    materials: StoredMaterial[];
    counterpartyQuestions: ResearchQuestion[];
    studies: ResearchStudy[];
    templates: ResearchTemplate[];
    runs: ResearchRun[];
    reports: ResearchReport[];
    statements: Statement[];
};

const DB_KEY = 'geocontext.demo.research.v2';
const DAY = 24 * 60 * 60 * 1000;
const day = (n: number) => new Date(Date.UTC(2026, 11, n, 9)).toISOString();

const ME: AgentRef = { did: 'did:cybercore:demo-alice', name: 'Учебный агент' };
const ORION: AgentRef = { did: 'did:cybercore:demo-orion', name: 'Агент Орион' };
const VEGA: AgentRef = { did: 'did:cybercore:demo-vega', name: 'Агент Вега' };

const names = new Map<string, string>([
    [ME.did, ME.name], [ORION.did, ORION.name], [VEGA.did, VEGA.name],
]);

function copy<T>(value: T): T {
    return JSON.parse(JSON.stringify(value)) as T;
}

function fingerprint(text: string) {
    let hash = 2166136261;
    for (let index = 0; index < text.length; index++) {
        hash ^= text.charCodeAt(index);
        hash = Math.imul(hash, 16777619);
    }
    return (hash >>> 0).toString(16).padStart(8, '0');
}

function hash64(text: string) {
    let result = '';
    for (let index = 0; index < 8; index++) result += fingerprint(text + '|' + index);
    return result.slice(0, 64);
}

function sameVersionText(first: VersionValue, second: VersionValue) {
    return sameVersion(first, second);
}

function newVersion(): string {
    return crypto.randomUUID();
}

function latestByChain<T extends { version: VersionValue; previous?: Address | null; createdAt?: string; updatedAt?: string }>(items: T[]): T | undefined {
    if (!items.length) return undefined;
    const referenced = new Set(items.filter(item => item.previous).map(item => String(item.previous!.version)));
    const roots = items.filter(item => !referenced.has(String(item.version)));
    const pool = roots.length ? roots : items;
    return [...pool].sort((a, b) => String(b.updatedAt ?? b.createdAt ?? '').localeCompare(String(a.updatedAt ?? a.createdAt ?? '')))[0];
}

function makeSignature(signerDid: string, role: SignatureRole, at: string, version: VersionValue, payload: string): Signature {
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

function openPermissions(): Permissions {
    return fullPermissions();
}

function useOnlyPermissions(): Permissions {
    return { view: true, use: true, derive: false, supplement: false };
}

function appendPermissions(): Permissions {
    return { view: true, use: true, derive: true, supplement: true };
}

function hiddenPermissions(): Permissions {
    return { view: false, use: false, derive: false, supplement: false };
}

function makePolicy(
    id: string, permissions: Permissions, authorDid: string, at: string,
    origin: PolicyOrigin = { kind: 'author_default' }, fixed = true,
): Policy {
    return {
        id, version: 1, permissions: { ...permissions }, authorDid,
        origin: { ...origin, from: origin.from ? { ...origin.from } : origin.from },
        fixed, fixedAt: fixed ? at : null,
    };
}

function makeRights(permissions: Permissions, basis: Rights['basis'] = 'policy'): Rights {
    return { permissions: { ...permissions }, basis };
}

function ownRights(): Rights {
    return makeRights(openPermissions(), 'author');
}

function makeAuthor(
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

function refreshNames<T extends { did: string; name?: string }>(item: T): T {
    return { ...item, name: item.name ?? names.get(item.did) };
}

function projectAuthor(author: Author): Author {
    return refreshNames(cloneAuthor(author));
}

function materialHistory(db: Database, id: string) {
    return db.materials.filter(item => item.id === id);
}

function latestMaterialOf(db: Database, id: string) {
    return latestByChain(materialHistory(db, id));
}

function projectMaterial(db: Database, material: MaterialVersion, me: AgentRef): MaterialVersion {
    const copyMaterial = cloneMaterial(material);
    const latest = latestMaterialOf(db, material.id);
    copyMaterial.latestVersion = latest?.version ?? material.version;
    copyMaterial.author = { ...copyMaterial.author, name: copyMaterial.author.name || names.get(copyMaterial.author.did) || copyMaterial.author.did };
    copyMaterial.authors = copyMaterial.authors.map(projectAuthor);
    copyMaterial.rights = rightsFor(copyMaterial.homeDid, me, copyMaterial.policy);
    return copyMaterial;
}

function projectQuestion(db: Database, question: ResearchQuestion, me: AgentRef): ResearchQuestion {
    const result = cloneQuestion(question);
    result.authors = result.authors.map(projectAuthor);
    result.materials = result.materials.map(material => {
        const stored = db.materials.find(item => item.id === material.id && sameVersionText(item.version, material.version));
        return stored ? projectMaterial(db, stored, me) : projectMaterial(db, material, me);
    });
    result.rights = rightsFor(question.homeDid, me, question.policy);
    return result;
}

function projectStudy(db: Database, study: ResearchStudy, me: AgentRef): ResearchStudy {
    const result = cloneStudy(study);
    result.owner = agentFromDid(study.homeDid, names.get(study.homeDid));
    result.owned = study.homeDid === me.did;
    result.authors = result.authors.map(projectAuthor);
    result.questions = result.questions.map(question => projectQuestion(db, question, me));
    result.rights = rightsFor(study.homeDid, me, study.policy);
    return result;
}

function rightsFor(homeDid: string, me: AgentRef, policy: Policy): Rights {
    if (homeDid === me.did) return ownRights();
    return makeRights(policy.permissions, 'policy');
}

function projectTemplate(db: Database, template: ResearchTemplate, me: AgentRef): ResearchTemplate {
    const result = copy(template);
    result.authors = result.authors.map(projectAuthor);
    result.questions = result.questions.map(question => projectQuestion(db, question, me));
    result.questionCount = result.questions.length;
    result.materialCount = result.questions.reduce((sum, item) => sum + item.materials.length, 0);
    return result;
}

function storedMaterial(db: Database, ref: Address): StoredMaterial {
    const found = db.materials.find(item => item.id === ref.id && sameVersionText(item.version, ref.version));
    if (!found) throw new ApiError(404, 'not_found');
    return found;
}

function latestMaterials(db: Database, filter: (material: StoredMaterial) => boolean): StoredMaterial[] {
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

function exampleMaterial(input: {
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

function exampleQuestion(input: {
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

function examples(): Database {
    const ownPolicy = makePolicy('pol-own', openPermissions(), ME.did, day(1));
    const researchPolicy = makePolicy('pol-research-open', openPermissions(), ME.did, day(2), { kind: 'author_default' });
    const orionUse = makePolicy('pol-orion-use', useOnlyPermissions(), ORION.did, day(3), { kind: 'author_default' });
    const orionAppend = makePolicy('pol-orion-append', appendPermissions(), ORION.did, day(4), { kind: 'author_default' });
    const vegaOpen = makePolicy('pol-vega-open', appendPermissions(), VEGA.did, day(4), { kind: 'author_default' });
    const hidden = makePolicy('pol-hidden', hiddenPermissions(), ORION.did, day(5), { kind: 'author_default' });

    const materials: StoredMaterial[] = [
        exampleMaterial({
            id: 'doc-zoning', version: 1, title: 'Регламент зонирования.txt', kind: 'document', author: ME,
            policy: ownPolicy, createdAt: day(2),
            content: { kind: 'document', title: 'Регламент зонирования.txt', mediaType: 'text/plain',
                text: 'На участке у парка действуют ограничения по высоте и озеленению. Требуется согласование с комиссией.' },
            indexStatus: 'indexed',
        }),
        exampleMaterial({
            id: 'doc-zoning', version: 2, title: 'Регламент зонирования.txt', kind: 'document', author: ME,
            policy: ownPolicy, createdAt: day(17),
            content: { kind: 'document', title: 'Регламент зонирования.txt', mediaType: 'text/plain',
                text: 'На участке у парка действуют ограничения по высоте до 18 метров, озеленение не менее 35 процентов. Требуется кадастровая проверка.' },
            indexStatus: 'indexed',
        }),
        exampleMaterial({
            id: 'geo-park', version: 1, title: 'Зелёная зона.geojson', kind: 'geojson', author: ME,
            policy: ownPolicy, createdAt: day(4),
            content: { kind: 'geojson', title: 'Зелёная зона.geojson', mediaType: 'application/geo+json', geoJson: {
                type: 'FeatureCollection',
                features: [
                    { type: 'Feature', properties: { name: 'Парк', category: 'зелёная зона' },
                        geometry: { type: 'Polygon', coordinates: [[[37.58, 55.72], [37.63, 55.72], [37.63, 55.76], [37.58, 55.76], [37.58, 55.72]]] } },
                    { type: 'Feature', properties: { name: 'Вход', category: 'точка доступа' },
                        geometry: { type: 'Point', coordinates: [37.605, 55.74] } },
                ],
            } },
            indexStatus: 'excluded',
        }),
        exampleMaterial({
            id: 'geo-boundary', version: 1, title: 'Границы зелёной зоны.geojson', kind: 'geojson', author: ME,
            policy: ownPolicy, createdAt: day(8),
            content: { kind: 'geojson', title: 'Границы зелёной зоны.geojson', mediaType: 'application/geo+json', geoJson: {
                type: 'FeatureCollection',
                features: [{ type: 'Feature', properties: { name: 'Граница зелёной зоны', area: '42 га' },
                    geometry: { type: 'Polygon', coordinates: [[[37.55, 55.7], [37.66, 55.7], [37.66, 55.78], [37.55, 55.78], [37.55, 55.7]]] } }],
            } },
            indexStatus: 'excluded',
        }),
        exampleMaterial({
            id: 'doc-plan', version: 1, title: 'Проект благоустройства.txt', kind: 'document', author: ME,
            policy: ownPolicy, createdAt: day(9),
            content: { kind: 'document', title: 'Проект благоустройства.txt', mediaType: 'text/plain',
                text: 'Проект предусматривает новые пешеходные дорожки, освещение и сохранение существующих деревьев.' },
            indexStatus: 'indexed',
        }),
        exampleMaterial({
            id: 'doc-river', version: 1, title: 'Водоохранная полоса.md', kind: 'document', author: ORION,
            policy: orionUse, createdAt: day(5),
            content: { kind: 'document', title: 'Водоохранная полоса.md', mediaType: 'text/markdown',
                text: 'Береговая полоса реки предназначена для общего пользования. В водоохранной зоне запрещены сбросы и стоянка транспорта.' },
            indexStatus: 'indexed',
        }),
        exampleMaterial({
            id: 'geo-river', version: 1, title: 'Береговая линия.geojson', kind: 'geojson', author: ORION,
            policy: orionUse, createdAt: day(5),
            content: { kind: 'geojson', title: 'Береговая линия.geojson', mediaType: 'application/geo+json', geoJson: {
                type: 'FeatureCollection',
                features: [{ type: 'Feature', properties: { name: 'Береговая линия', width: '20 м' },
                    geometry: { type: 'LineString', coordinates: [[37.67, 55.71], [37.7, 55.75], [37.74, 55.77]] } }],
            } },
            indexStatus: 'excluded',
        }),
        exampleMaterial({
            id: 'doc-cadastre', version: 1, title: 'Кадастровая выписка.txt', kind: 'document', author: VEGA,
            policy: orionUse, createdAt: day(6),
            content: { kind: 'document', title: 'Кадастровая выписка.txt', mediaType: 'text/plain',
                text: 'Границы кадастрового участка уточнены, обременение поймы реки зарегистрировано.' },
            indexStatus: 'indexed',
        }),
        exampleMaterial({
            id: 'doc-hidden', version: 1, title: 'Закрытый документ.txt', kind: 'document', author: ORION,
            policy: hidden, createdAt: day(7),
            content: { kind: 'document', title: 'Закрытый документ.txt', mediaType: 'text/plain',
                text: 'Секретные сведения контрагента не должны попадать в выборки.' },
            indexStatus: 'indexed',
        }),
        exampleMaterial({
            id: 'geo-hidden', version: 1, title: 'Закрытый слой.geojson', kind: 'geojson', author: ORION,
            policy: hidden, createdAt: day(7),
            content: { kind: 'geojson', title: 'Закрытый слой.geojson', mediaType: 'application/geo+json', geoJson: {
                type: 'FeatureCollection', features: [],
            } },
            indexStatus: 'excluded',
        }),
    ];

    const mat = (id: string, version = 1): MaterialVersion => {
        const found = materials.find(item => item.id === id && item.version === version);
        if (!found) throw new Error('Seed material not found: ' + id);
        const view = { ...found };
        delete (view as Partial<StoredMaterial>).content;
        return view;
    };

    const qMoon = exampleQuestion({
        id: 'q-orion-1', version: 2, homeDid: ORION.did,
        text: 'Какие ограничения действуют в водоохранной зоне?',
        authors: [makeAuthor(ORION.did, 'author', day(6))],
        signatures: [makeSignature(ORION.did, 'author', day(6), 2, 'q-orion-1')],
        policy: makePolicy('pol-q-orion-use', useOnlyPermissions(), ORION.did, day(6), { kind: 'author_default' }),
        materials: [mat('doc-river'), mat('geo-river')],
        createdAt: day(6),
    });
    const qOrionAppend = exampleQuestion({
        id: 'q-orion-2', version: 1, homeDid: ORION.did,
        text: 'Как согласовать работы в границах парка?',
        authors: [makeAuthor(ORION.did, 'author', day(6))],
        signatures: [makeSignature(ORION.did, 'author', day(6), 1, 'q-orion-2')],
        policy: makePolicy('pol-q-orion-append', appendPermissions(), ORION.did, day(6), { kind: 'author_default' }),
        materials: [mat('doc-river')],
        createdAt: day(6),
    });
    const qHidden = exampleQuestion({
        id: 'q-orion-hidden', version: 1, homeDid: ORION.did,
        text: 'Закрытый вопрос окружения контрагента',
        authors: [makeAuthor(ORION.did, 'author', day(7))],
        signatures: [makeSignature(ORION.did, 'author', day(7), 1, 'q-orion-hidden')],
        policy: makePolicy('pol-q-hidden', hiddenPermissions(), ORION.did, day(7), { kind: 'author_default' }),
        materials: [mat('doc-hidden')],
        createdAt: day(7),
    });
    const qVega = exampleQuestion({
        id: 'q-vega-1', version: 1, homeDid: VEGA.did,
        text: 'Где проходят границы кадастровых участков?',
        authors: [makeAuthor(VEGA.did, 'author', day(7))],
        signatures: [makeSignature(VEGA.did, 'author', day(7), 1, 'q-vega-1')],
        policy: makePolicy('pol-q-vega-use', useOnlyPermissions(), VEGA.did, day(7), { kind: 'author_default' }),
        materials: [mat('doc-cadastre')],
        createdAt: day(7),
    });

    const parkResearchPolicy = makePolicy('pol-research-park', openPermissions(), ME.did, day(10), { kind: 'author_default' });
    const inherited = (id: string, title: string, permissions: Permissions, authorDid: string, at: string, from: Address): Policy =>
        makePolicy(id, permissions, authorDid, at, { kind: 'inherited', from }, true);
    const park1 = exampleQuestion({
        id: 'q-park-1', version: 1, homeDid: ME.did,
        text: 'Какие ограничения действуют на участке у парка?',
        authors: [makeAuthor(ME.did, 'author', day(10))],
        signatures: [makeSignature(ME.did, 'author', day(10), 1, 'q-park-1')],
        policy: inherited('pol-q-park-1', 'park', openPermissions(), ME.did, day(10), { id: 'park', version: 5 }),
        materials: [mat('doc-zoning', 1), mat('geo-park')],
        createdAt: day(10),
    });
    const park2 = exampleQuestion({
        id: 'q-park-2', version: 2, homeDid: ME.did,
        text: 'Как оформить доступ к территории?',
        authors: [makeAuthor(ME.did, 'author', day(10)), makeAuthor(ORION.did, 'coauthor', day(11), 2)],
        signatures: [
            makeSignature(ME.did, 'author', day(10), 1, 'q-park-2'),
            makeSignature(ORION.did, 'coauthor', day(11), 2, 'q-park-2-v2'),
        ],
        policy: inherited('pol-q-park-2', 'park', openPermissions(), ME.did, day(10), { id: 'park', version: 5 }),
        materials: [mat('doc-river')],
        createdAt: day(10),
    });
    const park3 = exampleQuestion({
        id: 'q-park-3', version: 1, homeDid: ME.did,
        text: 'Нужно ли согласование с экологами?',
        authors: [makeAuthor(ME.did, 'author', day(10))],
        signatures: [makeSignature(ME.did, 'author', day(10), 1, 'q-park-3')],
        policy: inherited('pol-q-park-3', 'park', openPermissions(), ME.did, day(10), { id: 'park', version: 5 }),
        materials: [],
        createdAt: day(10),
    });
    const park4 = exampleQuestion({
        id: 'q-park-4', version: 2, homeDid: ORION.did,
        text: 'Какие ограничения действуют в водоохранной зоне?',
        authors: [makeAuthor(ORION.did, 'author', day(6))],
        signatures: [makeSignature(ORION.did, 'author', day(6), 2, 'q-orion-1')],
        policy: makePolicy('pol-q-park-4', useOnlyPermissions(), ORION.did, day(6),
            { kind: 'inherited', from: { id: 'q-orion-1', version: 2 } }),
        materials: [mat('doc-river'), mat('geo-river')],
        origin: { agent: { ...ORION }, sourceQuestionId: 'q-orion-1', sourceVersion: 2 },
        createdAt: day(6),
    });

    const boundary1 = exampleQuestion({
        id: 'q-boundary-1', version: 1, homeDid: ME.did,
        text: 'Где проходят границы зелёной зоны?',
        authors: [makeAuthor(ME.did, 'author', day(8))],
        signatures: [makeSignature(ME.did, 'author', day(8), 1, 'q-boundary-1')],
        policy: inherited('pol-q-boundary-1', 'boundary', openPermissions(), ME.did, day(8), { id: 'boundary', version: 5 }),
        materials: [mat('geo-boundary'), mat('doc-cadastre')],
        createdAt: day(8),
    });
    const boundary2 = exampleQuestion({
        id: 'q-boundary-2', version: 1, homeDid: ME.did,
        text: 'Какие ограничения действуют в водоохранной полосе?',
        authors: [makeAuthor(ME.did, 'author', day(8))],
        signatures: [makeSignature(ME.did, 'author', day(8), 1, 'q-boundary-2')],
        policy: inherited('pol-q-boundary-2', 'boundary', openPermissions(), ME.did, day(8), { id: 'boundary', version: 5 }),
        materials: [mat('doc-river')],
        createdAt: day(8),
    });
    const boundary3 = exampleQuestion({
        id: 'q-boundary-3', version: 1, homeDid: ME.did,
        text: 'Как изменятся границы после благоустройства?',
        authors: [makeAuthor(ME.did, 'author', day(8))],
        signatures: [makeSignature(ME.did, 'author', day(8), 1, 'q-boundary-3')],
        policy: inherited('pol-q-boundary-3', 'boundary', openPermissions(), ME.did, day(8), { id: 'boundary', version: 5 }),
        materials: [mat('doc-plan')],
        createdAt: day(8),
    });

    const park: ResearchStudy = {
        id: 'park', version: 5, title: 'Участок у городского парка',
        questions: [park1, park2, park3, park4],
        policy: clonePolicy(parkResearchPolicy), rights: ownRights(),
        authors: [makeAuthor(ME.did, 'author', day(18))],
        editorDid: null,
        signatures: [makeSignature(ME.did, 'author', day(18), 5, 'park')],
        status: 'signed', createdAt: day(10), updatedAt: day(18),
        previous: null, derivedFrom: null, links: [park1, park2, park3, park4].map(q => ({ id: q.id, version: q.version })),
        etag: '"' + hash64('park:5') + '"',
        homeDid: ME.did, owner: { ...ME }, owned: true, favorite: true, archived: false,
        latestSuccessfulRunId: null,
        additionalFields: { priority: 'high', comment: 'Проверить границы с кадастром' },
        extraFields: { priority: 'high', comment: 'Проверить границы с кадастром' },
        extraSchema: [
            { id: 'priority', label: 'Приоритет', kind: 'select',
                options: [{ value: 'high', label: 'Высокий' }, { value: 'normal', label: 'Обычный' }] },
            { id: 'comment', label: 'Комментарий', kind: 'textarea', help: 'Не влияет на готовность к запуску' },
        ],
        origin: { kind: 'empty' },
    };

    const boundaryPolicy = makePolicy('pol-boundary', openPermissions(), ME.did, day(8), { kind: 'author_default' });
    const boundary: ResearchStudy = {
        id: 'boundary', version: 5, title: 'Границы зелёной зоны',
        questions: [boundary1, boundary2, boundary3],
        policy: clonePolicy(boundaryPolicy), rights: ownRights(),
        authors: [makeAuthor(ME.did, 'author', day(12))],
        editorDid: ORION.did,
        signatures: [
            makeSignature(ME.did, 'author', day(12), 3, 'boundary-v3'),
            makeSignature(ORION.did, 'editor', day(16), 4, 'boundary-v4'),
            makeSignature(ORION.did, 'editor', day(17), 5, 'boundary-v5'),
        ],
        status: 'signed', createdAt: day(3), updatedAt: day(17),
        previous: { id: 'boundary', version: 4 }, derivedFrom: null,
        links: [boundary1, boundary2, boundary3].map(q => ({ id: q.id, version: q.version })),
        etag: '"' + hash64('boundary:5') + '"',
        homeDid: ME.did, owner: { ...ME }, owned: true, favorite: false, archived: false,
        latestSuccessfulRunId: 'demo-run', origin: { kind: 'empty' },
    };

    const archive: ResearchStudy = {
        id: 'archive', version: 2, title: 'План озеленения квартала',
        questions: [exampleQuestion({
            id: 'q-archive-1', version: 1, homeDid: ME.did,
            text: 'Какие породы деревьев предусмотрены проектом?',
            authors: [makeAuthor(ME.did, 'author', day(4))],
            signatures: [makeSignature(ME.did, 'author', day(4), 1, 'q-archive-1')],
            policy: makePolicy('pol-q-archive', openPermissions(), ME.did, day(4),
                { kind: 'inherited', from: { id: 'archive', version: 2 } }),
            materials: [mat('doc-plan')], createdAt: day(4),
        })],
        policy: makePolicy('pol-archive', openPermissions(), ME.did, day(4), { kind: 'author_default' }),
        rights: ownRights(),
        authors: [makeAuthor(ME.did, 'author', day(4))],
        editorDid: null, signatures: [makeSignature(ME.did, 'author', day(4), 2, 'archive')],
        status: 'signed', createdAt: day(4), updatedAt: day(4),
        previous: null, derivedFrom: null, links: [{ id: 'q-archive-1', version: 1 }],
        etag: '"' + hash64('archive:2') + '"',
        homeDid: ME.did, owner: { ...ME }, owned: true, favorite: false, archived: true,
        latestSuccessfulRunId: null, origin: { kind: 'empty' },
    };

    const orionStudy: ResearchStudy = {
        id: 'orion-review', version: 2, title: 'Обзор водоохранных ограничений',
        questions: [cloneQuestion(qMoon)],
        policy: makePolicy('pol-orion-study', useOnlyPermissions(), ORION.did, day(5), { kind: 'author_default' }),
        rights: makeRights(useOnlyPermissions(), 'policy'),
        authors: [makeAuthor(ORION.did, 'author', day(5))],
        editorDid: null, signatures: [makeSignature(ORION.did, 'author', day(6), 2, 'orion-review')],
        status: 'signed', createdAt: day(5), updatedAt: day(6),
        previous: { id: 'orion-review', version: 1 }, derivedFrom: null,
        links: [{ id: qMoon.id, version: qMoon.version }],
        etag: '"' + hash64('orion-review:2') + '"',
        homeDid: ORION.did, owner: { ...ORION }, owned: false, favorite: false, archived: false,
        latestSuccessfulRunId: null, origin: { kind: 'empty' },
    };

    const vegaQuestion = exampleQuestion({
        id: 'q-vega-study-1', version: 1, homeDid: VEGA.did,
        text: 'Какие обременения есть у участка?',
        authors: [makeAuthor(VEGA.did, 'author', day(7))],
        signatures: [makeSignature(VEGA.did, 'author', day(7), 1, 'q-vega-study-1')],
        policy: makePolicy('pol-q-vega-study', appendPermissions(), VEGA.did, day(7),
            { kind: 'inherited', from: { id: 'vega-contour', version: 3 } }),
        materials: [mat('doc-cadastre')], createdAt: day(7),
    });
    const vegaStudy: ResearchStudy = {
        id: 'vega-contour', version: 3, title: 'Кадастровый контур участка',
        questions: [vegaQuestion],
        policy: makePolicy('pol-vega-study', appendPermissions(), VEGA.did, day(7), { kind: 'author_default' }),
        rights: makeRights(appendPermissions(), 'policy'),
        authors: [makeAuthor(VEGA.did, 'author', day(7))],
        editorDid: null, signatures: [makeSignature(VEGA.did, 'author', day(7), 3, 'vega-contour')],
        status: 'signed', createdAt: day(6), updatedAt: day(7),
        previous: { id: 'vega-contour', version: 2 }, derivedFrom: null,
        links: [{ id: vegaQuestion.id, version: vegaQuestion.version }],
        etag: '"' + hash64('vega-contour:3') + '"',
        homeDid: VEGA.did, owner: { ...VEGA }, owned: false, favorite: false, archived: false,
        latestSuccessfulRunId: null, origin: { kind: 'empty' },
    };

    const templatePolicy = makePolicy('pol-tpl', openPermissions(), ME.did, day(7), { kind: 'author_default' });
    const tplQ1 = exampleQuestion({
        id: 'q-tpl-1', version: 1, homeDid: ME.did,
        text: 'Какие ограничения действуют на участке?',
        authors: [makeAuthor(ME.did, 'author', day(7))],
        signatures: [makeSignature(ME.did, 'author', day(7), 1, 'q-tpl-1')],
        policy: makePolicy('pol-q-tpl-1', openPermissions(), ME.did, day(7),
            { kind: 'derived', from: { id: 'tpl-standard', version: 2 } }),
        materials: [mat('doc-zoning', 2), mat('geo-park')], createdAt: day(7),
    });
    const template: ResearchTemplate = {
        id: 'tpl-standard', version: 2, homeDid: ME.did,
        title: 'Городской регламент',
        description: 'Каркас для проверки ограничений участка и состава согласований.',
        questions: [tplQ1],
        policy: clonePolicy(templatePolicy), rights: ownRights(),
        authors: [makeAuthor(ME.did, 'author', day(7))],
        signatures: [makeSignature(ME.did, 'author', day(7), 2, 'tpl-standard')],
        createdAt: day(7), updatedAt: day(7), questionCount: 1, materialCount: 2,
        derivedFrom: null,
    };

    const demoRunSnapshot: ResearchRun['snapshot'] = {
        title: 'Границы зелёной зоны',
        researchAuthors: [makeAuthor(ME.did, 'author', day(12))],
        researchPolicy: clonePolicy(boundaryPolicy),
        materialCount: 4,
        questions: [boundary1, boundary2, boundary3].map((question, position) => ({
            id: question.id, version: question.version, position, text: question.text,
            authors: question.authors.map(cloneAuthor),
            policy: clonePolicy(question.policy),
            materials: question.materials.map(material => ({
                id: material.id, version: material.version, title: material.name, kind: material.kind,
                authors: material.authors.map(cloneAuthor), policy: clonePolicy(material.policy),
                payloadHash: hash64(material.id + ':' + material.version),
            })),
        })),
    };

    const demoReportAnswers: ReportAnswer[] = [
        {
            question: { id: boundary1.id, version: boundary1.version }, position: 0, questionText: boundary1.text,
            authors: boundary1.authors.map(cloneAuthor), status: 'answered', confidence: 0.86,
            confidenceExplanation: 'Граница подтверждена геослоем и кадастровой выпиской.',
            answer: 'Зелёная зона ограничена контуром GeoJSON и совпадает с кадастровыми границами участка.',
            evidence: [
                {
                    fragment: 'Контур зелёной зоны площадью 42 га (GeoJSON).',
                    material: { id: 'geo-boundary', version: 1 },
                    materialTitle: 'Границы зелёной зоны.geojson', materialKind: 'geojson',
                    materialAuthorDid: ME.did, materialAuthors: [makeAuthor(ME.did, 'author', day(8))],
                    materialSignature: makeSignature(ME.did, 'author', day(8), 1, 'geo-boundary'),
                },
                {
                    fragment: 'Границы кадастрового участка уточнены, обременение поймы реки зарегистрировано.',
                    material: { id: 'doc-cadastre', version: 1 },
                    materialTitle: 'Кадастровая выписка.txt', materialKind: 'document',
                    materialAuthorDid: VEGA.did, materialAuthors: [makeAuthor(VEGA.did, 'author', day(6))],
                    materialSignature: makeSignature(VEGA.did, 'author', day(6), 1, 'doc-cadastre'),
                },
            ],
        },
        {
            question: { id: boundary2.id, version: boundary2.version }, position: 1, questionText: boundary2.text,
            authors: boundary2.authors.map(cloneAuthor), status: 'partial', confidence: 0.52,
            confidenceExplanation: 'Использован один источник, часть ограничений может быть не учтена.',
            answer: 'В водоохранной полосе запрещены сбросы и стоянка транспорта; требуется дополнительная проверка.',
            evidence: [{
                fragment: 'Береговая полоса реки предназначена для общего пользования. В водоохранной зоне запрещены сбросы и стоянка транспорта.',
                material: { id: 'doc-river', version: 1 },
                materialTitle: 'Водоохранная полоса.md', materialKind: 'document',
                materialAuthorDid: ORION.did, materialAuthors: [makeAuthor(ORION.did, 'author', day(5))],
                materialSignature: makeSignature(ORION.did, 'author', day(5), 1, 'doc-river'),
            }],
        },
        {
            question: { id: boundary3.id, version: boundary3.version }, position: 2, questionText: boundary3.text,
            authors: boundary3.authors.map(cloneAuthor), status: 'insufficient_data', confidence: 0.18,
            confidenceExplanation: 'В проекте благоустройства нет сведений об изменении границ.',
            answer: '',
            evidence: [{
                fragment: 'Проект предусматривает новые пешеходные дорожки, освещение и сохранение существующих деревьев.',
                material: { id: 'doc-plan', version: 1 },
                materialTitle: 'Проект благоустройства.txt', materialKind: 'document',
                materialAuthorDid: ME.did, materialAuthors: [makeAuthor(ME.did, 'author', day(9))],
                materialSignature: makeSignature(ME.did, 'author', day(9), 1, 'doc-plan'),
            }],
        },
    ];
    const demoReportSignature = makeSignature(ME.did, 'author', day(12), 1, 'report-demo-run');
    const orionReportAnswers: ReportAnswer[] = [{
        question: { id: qMoon.id, version: qMoon.version }, position: 0, questionText: qMoon.text,
        authors: qMoon.authors.map(cloneAuthor), status: 'answered', confidence: 0.78,
        confidenceExplanation: 'Ограничения подтверждены водным и геодезическим материалами.',
        answer: 'В водоохранной зоне запрещены сбросы и стоянка транспорта; береговая полоса открыта для общего пользования.',
        evidence: [
            {
                fragment: 'Береговая полоса реки предназначена для общего пользования. В водоохранной зоне запрещены сбросы и стоянка транспорта.',
                material: { id: 'doc-river', version: 1 },
                materialTitle: 'Водоохранная полоса.md', materialKind: 'document',
                materialAuthorDid: ORION.did, materialAuthors: [makeAuthor(ORION.did, 'author', day(5))],
                materialSignature: makeSignature(ORION.did, 'author', day(5), 1, 'doc-river'),
            },
            {
                fragment: 'Береговая линия, ширина полосы 20 м (GeoJSON).',
                material: { id: 'geo-river', version: 1 },
                materialTitle: 'Береговая линия.geojson', materialKind: 'geojson',
                materialAuthorDid: ORION.did, materialAuthors: [makeAuthor(ORION.did, 'author', day(5))],
                materialSignature: makeSignature(ORION.did, 'author', day(5), 1, 'geo-river'),
            },
        ],
    }];
    const orionReportSignature = makeSignature(ORION.did, 'author', day(13), 1, 'report-orion-run');
    const reports: ResearchReport[] = [{
        id: 'report-orion-run', version: 1, homeDid: ORION.did,
        runId: 'orion-run', run: { id: 'orion-run', version: 1 },
        researchId: 'orion-review', research: { id: 'orion-review', version: 2 },
        researchTitle: 'Обзор водоохранных ограничений', researchVersion: 2, runNumber: 1,
        createdAt: day(13), executor: { ...ORION }, executorDid: ORION.did,
        signature: orionReportSignature,
        researchAuthors: [makeAuthor(ORION.did, 'author', day(5))],
        summary: {
            questionCount: 1, answeredCount: 1, averageConfidence: 0.78, evidenceCount: 2,
            statusCounts: { answered: 1 },
        },
        answers: orionReportAnswers,
        etag: '"' + hash64('report-orion-run:1') + '"',
    }, {
        id: 'report-demo-run', version: 1, homeDid: ME.did,
        runId: 'demo-run', run: { id: 'demo-run', version: 1 },
        researchId: 'boundary', research: { id: 'boundary', version: 3 },
        researchTitle: 'Границы зелёной зоны', researchVersion: 3, runNumber: 1,
        createdAt: day(12), executor: { ...ME }, executorDid: ME.did,
        signature: demoReportSignature,
        researchAuthors: [makeAuthor(ME.did, 'author', day(12))],
        summary: {
            questionCount: 3, answeredCount: 1, averageConfidence: 0.52, evidenceCount: 4,
            statusCounts: { answered: 1, partial: 1, insufficient_data: 1 },
        },
        answers: demoReportAnswers,
        etag: '"' + hash64('report-demo-run:1') + '"',
    }];

    const boundaryQuestions = [boundary1, boundary2, boundary3].map(question => ({
        id: question.id, version: question.version, position: 0, text: question.text,
        authors: question.authors.map(cloneAuthor), policy: clonePolicy(question.policy),
        materials: question.materials.map(material => ({
            id: material.id, version: material.version, title: material.name, kind: material.kind,
            authors: material.authors.map(cloneAuthor), policy: clonePolicy(material.policy),
            payloadHash: hash64(material.id + ':' + material.version),
        })),
    }));
    boundaryQuestions.forEach((question, index) => { question.position = index; });

    const orionQuestions = [{
        id: qMoon.id, version: qMoon.version, position: 0, text: qMoon.text,
        authors: qMoon.authors.map(cloneAuthor), policy: clonePolicy(qMoon.policy),
        materials: qMoon.materials.map(material => ({
            id: material.id, version: material.version, title: material.name, kind: material.kind,
            authors: material.authors.map(cloneAuthor), policy: clonePolicy(material.policy),
            payloadHash: hash64(material.id + ':' + material.version),
        })),
    }];

    const runs: ResearchRun[] = [
        {
            id: 'orion-run', version: 1, number: 1, researchId: 'orion-review', researchVersion: 2,
            state: 'succeeded', startedAt: day(13), completedAt: day(13), createdAt: day(13), updatedAt: day(13),
            executor: { ...ORION }, executorDid: ORION.did,
            signature: orionReportSignature,
            progress: { step: 'Готово', completed: 4, total: 4 },
            failure: null, report: { id: 'report-orion-run', version: 1 }, reportId: 'report-orion-run',
            previousSuccessfulRunId: null,
            snapshot: {
                title: 'Обзор водоохранных ограничений',
                researchAuthors: [makeAuthor(ORION.did, 'author', day(5))],
                researchPolicy: clonePolicy(orionStudy.policy),
                questions: orionQuestions, materialCount: 2,
            },
            etag: '"' + hash64('run:orion-run') + '"',
        },
        {
            id: 'demo-failure', version: 1, number: 2, researchId: 'boundary', researchVersion: 4,
            state: 'failed', startedAt: day(14), completedAt: day(14), createdAt: day(14), updatedAt: day(14),
            executor: { ...ME }, executorDid: ME.did,
            progress: { step: 'Ошибка', completed: 2, total: 4 },
            failure: 'Учебный сбой', report: null, reportId: null,
            previousSuccessfulRunId: 'demo-run',
            snapshot: {
                title: 'Границы зелёной зоны',
                researchAuthors: demoRunSnapshot.researchAuthors,
                researchPolicy: demoRunSnapshot.researchPolicy,
                questions: boundaryQuestions, materialCount: 4,
            },
            etag: '"' + hash64('run:demo-failure') + '"',
        },
        {
            id: 'demo-run', version: 1, number: 1, researchId: 'boundary', researchVersion: 3,
            state: 'succeeded', startedAt: day(12), completedAt: day(12), createdAt: day(12), updatedAt: day(12),
            executor: { ...ME }, executorDid: ME.did,
            signature: demoReportSignature,
            progress: { step: 'Готово', completed: 4, total: 4 },
            failure: null, report: { id: 'report-demo-run', version: 1 }, reportId: 'report-demo-run',
            previousSuccessfulRunId: null,
            snapshot: {
                title: 'Границы зелёной зоны',
                researchAuthors: demoRunSnapshot.researchAuthors,
                researchPolicy: demoRunSnapshot.researchPolicy,
                questions: boundaryQuestions, materialCount: 4,
            },
            etag: '"' + hash64('run:demo-run') + '"',
        },
    ];

    const database: Database = {
        materials,
        counterpartyQuestions: [qMoon, qOrionAppend, qHidden, qVega],
        studies: [park, boundary, archive, orionStudy, vegaStudy],
        templates: [template],
        runs,
        reports,
        statements: [],
    };
    const materialPolicies: Record<string, Policy> = {};
    for (const material of materials) materialPolicies[material.id + ':' + material.version] = clonePolicy(material.policy);
    const seedSource = (report: ResearchReport, answerIndex: number): StatementResultSource => {
        const study = database.studies.find(item => item.id === report.researchId);
        const run = database.runs.find(item => item.id === report.runId);
        return statementSourceFromReport(report, report.answers[answerIndex], {
            researchPolicy: study?.policy,
            run,
            materialPolicies,
        });
    };
    const seedResults = [
        seedSource(reports[1], 0),
        seedSource(reports[0], 0),
    ];
    const seedAt = day(14);
    const seedPolicy = makePolicy('pol-statement-boundary', openPermissions(), ME.did, seedAt, { kind: 'author_explicit' });
    const seedStatement: Statement = {
        id: 'statement-boundary-orion',
        version: 1,
        homeDid: ME.did,
        title: 'Границы зелёной зоны и водоохранные ограничения',
        text: 'Зелёная зона ограничена контуром GeoJSON и совпадает с кадастровыми границами участка. '
            + 'В водоохранной зоне запрещены сбросы и стоянка транспорта; береговая полоса открыта для общего пользования.',
        results: seedResults.map(cloneStatementSource),
        authors: [makeAuthor(ME.did, 'author', seedAt)],
        editorDid: null,
        signatures: [makeSignature(ME.did, 'author', seedAt, 1, 'statement-boundary-orion')],
        policy: seedPolicy,
        rights: ownRights(),
        status: 'signed',
        createdAt: seedAt,
        updatedAt: seedAt,
        previous: null,
        derivedFrom: null,
        etag: '"' + hash64('statement-boundary-orion:1') + '"',
    };
    database.statements.push(seedStatement);
    return database;
}

function normalize(db: Database) {
    db.materials ??= [];
    db.counterpartyQuestions ??= [];
    db.studies ??= [];
    db.templates ??= [];
    db.runs ??= [];
    db.reports ??= [];
    db.statements ??= [];
}

function findStudy(db: Database, id: string): ResearchStudy {
    const study = db.studies.find(item => item.id === id);
    if (!study) throw new ApiError(404, 'not_found');
    return study;
}

function publicSnapshot(db: Database, study: ResearchStudy, me: AgentRef): StudySnapshot {
    return { data: projectStudy(db, study, me), etag: study.etag || ('"' + hash64(study.id + ':' + study.version) + '"') };
}

function samePermissions(a: Permissions, b: Permissions) {
    return JSON.stringify(a) === JSON.stringify(b);
}

function sameRefs(a: Address[], b: Address[]) {
    return a.length === b.length && a.every((item, index) => item.id === b[index].id && sameVersionText(item.version, b[index].version));
}

function nextPolicyId(prefix: string) {
    return prefix + '-' + crypto.randomUUID();
}

function bindPolicy(policy: Policy, authorDid: string, fixedAt: string | null): Policy {
    return {
        ...clonePolicy(policy),
        fixed: fixedAt !== null,
        fixedAt,
    };
}

function signQuestion(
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

    function createEmpty(db: Database, me: AgentRef, title?: string): ResearchStudy {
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

    function deriveComposition(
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

    function makeDerivedStudy(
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

    function saveStudy(db: Database, study: ResearchStudy, input: StudyInput, me: AgentRef): ResearchStudy {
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

    function findRun(db: Database, ref: Address): ResearchRun {
        const run = db.runs.find(item => item.id === ref.id && sameVersionText(item.version, ref.version))
            ?? db.runs.find(item => item.id === ref.id);
        if (!run) throw new ApiError(404, 'not_found');
        return run;
    }

    function summarizeAnswers(answers: ReportAnswer[]) {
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

    function buildReport(db: Database, run: ResearchRun, at: string): ResearchReport {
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
            signature, researchAuthors: run.snapshot.questions[0]?.authors.map(cloneAuthor) ?? [],
            summary: summarizeAnswers(answers), answers,
            etag: '"' + hash64(id + ':' + reportVersion) + '"',
        };
        db.reports.unshift(report);
        return report;
    }

    function completeRun(db: Database, run: ResearchRun, me: AgentRef): ResearchRun {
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

    function advanceRun(db: Database, run: ResearchRun, me: AgentRef): ResearchRun {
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
        return completeRun(db, run, me);
    }

    function reportByRun(db: Database, runRef: string): ResearchReport {
        const [id] = runRef.split(':');
        const run = db.runs.find(item => item.id === id);
        if (!run || run.state !== 'succeeded' || !run.report) throw new ApiError(409, 'conflict');
        const report = db.reports.find(item => item.runId === run.id && item.id === run.report!.id)
            ?? db.reports.find(item => item.runId === run.id);
        if (!report) throw new ApiError(404, 'not_found');
        return report;
    }

    function exportGeoJson(db: Database, report: ResearchReport) {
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

    function statementByRef(db: Database, ref: Address | string): Statement {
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

    function projectStatement(statement: Statement, me: AgentRef): Statement {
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

    function statementAccessible(statement: Statement, me: AgentRef): boolean {
        return !!rightsFor(statement.homeDid, me, statement.policy).permissions.view;
    }

    function statementFreshness(db: Database, statement: Statement, me: AgentRef): StatementFreshness {
        const current = db.studies.map(study => ({
            id: study.id,
            version: study.version,
            title: study.title,
            view: !!rightsFor(study.homeDid, me, study.policy).permissions.view,
        }));
        return computeStatementFreshness(statement, current);
    }

    function statementSnapshot(db: Database, statement: Statement, me: AgentRef): StatementSnapshot {
        const projected = projectStatement(statement, me);
        return {
            data: projected,
            etag: projected.etag || ('"' + hash64(projected.id + ':' + projected.version) + '"'),
            freshness: statementFreshness(db, projected, me),
        };
    }

    function statementMaterialPolicies(db: Database): Record<string, Policy> {
        const map: Record<string, Policy> = {};
        for (const material of db.materials) {
            map[material.id + ':' + material.version] = clonePolicy(material.policy);
        }
        return map;
    }

    function sourceFromReportFor(db: Database, report: ResearchReport, answer: ReportAnswer): StatementResultSource {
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

    function statementCandidatesList(db: Database, me: AgentRef): StatementResultCandidate[] {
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

    function resolveStatementSources(db: Database, me: AgentRef, keys: StatementResultKey[]): StatementResultSource[] {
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

    function proposeStatementFor(db: Database, me: AgentRef, input: ProposeStatementInput): StatementProposal {
        if (input.basedOn) {
            const base = statementByRef(db, input.basedOn);
            if (!statementAccessible(base, me)) throw new ApiError(404, 'not_found');
        }
        const sources = resolveStatementSources(db, me, input.results);
        return buildStatementProposal(sources, input.basedOn ?? null, epoch());
    }

    function acceptStatementFor(
        db: Database, me: AgentRef, proposal: StatementProposal, policyDraft?: PolicyDraft,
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

    function exportStatementGeoJson(db: Database, statement: Statement) {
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

    function currentPermissions(db: Database, objectId: string, version: VersionValue): Policy | undefined {
        const study = db.studies.find(item => item.id === objectId && sameVersionText(item.version, version));
        if (study) return study.policy;
        const question = db.counterpartyQuestions.find(item => item.id === objectId && sameVersionText(item.version, version));
        if (question) return question.policy;
        return db.materials.find(item => item.id === objectId && sameVersionText(item.version, version))?.policy;
    }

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
                    study = createEmpty(db, me, input.title);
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
                const updated = saveStudy(db, study, input, me);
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
            return transaction(db => copy(advanceRun(db, findRun(db, ref), me)), true);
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
            return transaction(db => proposeStatementFor(db, me, input));
        },
        async acceptStatementProposal(proposal, policyDraft) {
            const me = await currentAgent();
            return transaction(db => {
                const statement = acceptStatementFor(db, me, proposal, policyDraft);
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
