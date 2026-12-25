// ??? ? ???????????? ??????????, ???????? ? ???????????? API v2.

import { isRecord } from '../contract.ts';
import {
    type Address, type AgentRef, type Author, type MaterialVersion, type ResearchQuestion, type ResearchStudy,
    type Signature, type StudySnapshot, type VersionValue,
} from '../research-model.ts';
import {
    mapAddress, mapContent, mapKeyAddress, mapPolicy, mapRights, mapStatementContext, type Raw,
} from './http-codec.ts';
import type { createTransport } from './http-transport.ts';

type Transport = ReturnType<typeof createTransport>;

export type HttpCacheDeps = {
    json: Transport['json'];
    agent: (did: string) => AgentRef;
    mapAuthors: (raw: Raw) => Author[];
    mapSignatures: (raw: Raw) => Signature[];
    mapStudySummary: (raw: Raw, origin?: ResearchStudy['origin']) => ResearchStudy;
    rawMaterials: Map<string, Raw>;
    rawQuestions: Map<string, Raw>;
    rawStudies: Map<string, Raw>;
    materials: Map<string, MaterialVersion>;
    questions: Map<string, ResearchQuestion>;
    studyVersions: Map<string, VersionValue>;
    latestMaterialVersions: Map<string, VersionValue>;
};

function idKey(ref: Address) {
    return ref.id + ':' + ref.version;
}

export function createHttpCache(deps: HttpCacheDeps) {
    const {
        json, agent, mapAuthors, mapSignatures, mapStudySummary, rawMaterials, rawQuestions, rawStudies,
        materials, questions, studyVersions, latestMaterialVersions,
    } = deps;

        function rememberRawMaterial(raw: Raw, asLatest = false): MaterialVersion {
            const address = mapKeyAddress(raw.key);
            const key = idKey(address);
            rawMaterials.set(key, raw);
            const content = mapContent(raw);
            const previous = materials.get(key);
            const authors = mapAuthors(raw);
            const author = authors[0] ? agent(authors[0].did) : agent(String(raw.homeDid ?? ''));
            const version = address.version;
            let latest = latestMaterialVersions.get(address.id);
            if (asLatest || latest === undefined) latest = version;
            else if (typeof latest === 'number' && typeof version === 'number' && version > latest) latest = version;
            latestMaterialVersions.set(address.id, latest);
            const mapped: MaterialVersion = {
                id: address.id,
                version,
                latestVersion: latest,
                homeDid: String(raw.homeDid ?? ''),
                name: content.title,
                kind: content.kind,
                mediaType: content.mediaType,
                text: content.text,
                geoJson: content.geoJson,
                sha256: content.sha256,
                indexStatus: previous?.indexStatus,
                createdAt: String(raw.createdAt ?? ''),
                author,
                authors,
                editorDid: raw.editorDid ?? null,
                signatures: mapSignatures(raw),
                policy: mapPolicy(raw.policy ?? {}),
                rights: mapRights(raw.rights ?? {}),
                status: raw.status === 'draft' ? 'draft' : 'signed',
                etag: raw.etag ?? undefined,
                previous: isRecord(raw.previous) ? mapAddress(raw.previous) : null,
                derivedFrom: isRecord(raw.derivedFrom) ? mapAddress(raw.derivedFrom) : null,
                hasGeometry: content.kind === 'geojson' && content.geoJson !== null && content.geoJson !== undefined,
                excerpt: content.kind === 'document' && content.text ? content.text.slice(0, 180) : undefined,
            };
            materials.set(key, mapped);
            return mapped;
        }

        async function getRawMaterial(ref: Address): Promise<Raw> {
            const key = idKey(ref);
            const cached = rawMaterials.get(key);
            if (cached) return cached;
            const { data } = await json<Raw>('/materials/' + encodeURIComponent(ref.id) + '/' + ref.version);
            rawMaterials.set(key, data);
            rememberRawMaterial(data);
            return data;
        }
        async function getMaterial(ref: Address): Promise<MaterialVersion> {
            const key = idKey(ref);
            if (materials.has(key)) return materials.get(key)!;
            await getRawMaterial(ref);
            return materials.get(key)!;
        }

        function rememberRawQuestion(raw: Raw): ResearchQuestion {
            const address = mapKeyAddress(raw.key);
            const key = idKey(address);
            rawQuestions.set(key, raw);
            const content = (isRecord(raw.content) ? raw.content : {}) as Raw;
            const materialRefs: Address[] = Array.isArray(content.materials) ? content.materials.map(mapAddress) : [];
            const materialList = materialRefs.map(ref => materials.get(idKey(ref))).filter((item): item is MaterialVersion => !!item);
            const mapped: ResearchQuestion = {
                id: address.id,
                version: address.version,
                homeDid: String(raw.homeDid ?? ''),
                text: String(content.text ?? ''),
                materials: materialList,
                statements: Array.isArray(content.statements) ? content.statements.map(mapStatementContext) : [],
                authors: mapAuthors(raw),
                editorDid: raw.editorDid ?? null,
                signatures: mapSignatures(raw),
                policy: mapPolicy(raw.policy ?? {}),
                rights: mapRights(raw.rights ?? {}),
                status: raw.status === 'draft' ? 'draft' : 'signed',
                previous: isRecord(raw.previous) ? mapAddress(raw.previous) : null,
                derivedFrom: isRecord(raw.derivedFrom) ? mapAddress(raw.derivedFrom) : null,
                etag: raw.etag ?? undefined,
                origin: questions.get(key)?.origin,
            };
            questions.set(key, mapped);
            return mapped;
        }
        async function getRawQuestion(ref: Address): Promise<Raw> {
            const key = idKey(ref);
            const cached = rawQuestions.get(key);
            if (cached) return cached;
            const { data } = await json<Raw>('/questions/' + encodeURIComponent(ref.id) + '/' + ref.version);
            rawQuestions.set(key, data);
            return data;
        }
        async function getQuestion(ref: Address): Promise<ResearchQuestion> {
            const key = idKey(ref);
            const raw = await getRawQuestion(ref);
            const content = (isRecord(raw.content) ? raw.content : {}) as Raw;
            const materialRefs: Address[] = Array.isArray(content.materials) ? content.materials.map(mapAddress) : [];
            await Promise.all(materialRefs.map(refItem => getMaterial(refItem)));
            if (questions.has(key)) {
                const existing = questions.get(key)!;
                existing.materials = materialRefs.map(refItem => materials.get(idKey(refItem))!).filter(Boolean);
                return existing;
            }
            return rememberRawQuestion(raw);
        }

        async function hydrateStudy(raw: Raw, origin?: ResearchStudy['origin']): Promise<StudySnapshot> {
            const content = (isRecord(raw.content) ? raw.content : {}) as Raw;
            const questionRefs: Address[] = Array.isArray(content.questions) ? content.questions.map(mapAddress) : [];
            const resolvedQuestions = await Promise.all(questionRefs.map(ref => getQuestion(ref)));
            const base = mapStudySummary(raw, origin ?? { kind: isRecord(raw.derivedFrom) ? 'copy' : 'empty' });
            base.questions = resolvedQuestions;
            const key = idKey({ id: base.id, version: base.version });
            rawStudies.set(key, raw);
            studyVersions.set(base.id, base.version);
            const etag = raw.etag || ('"' + base.version + '"');
            return { data: base, etag };
        }



    return {
        rememberRawMaterial, getRawMaterial, getMaterial, rememberRawQuestion, getRawQuestion, getQuestion,
        hydrateStudy,
    };
}
