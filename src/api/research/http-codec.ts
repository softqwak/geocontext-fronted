// ?????????????? ???????? API v2 ????? wire-???????? ? ??????? ???????.

import { isRecord } from '../contract.ts';
import {
    parseVersionValue, shortDid,
    type Address, type AgentRef, type AnswerStatus, type Author, type MaterialContent, type MaterialKind,
    type MaterialVersion, type ModelExchange, type Permissions, type Policy, type Rights, type Signature,
    type StatementContext, type StatementMaterialRef, type StatementResultSource, type VersionValue,
} from '../research-model.ts';

export type Raw = Record<string, any>;

export function mapPermissions(raw: unknown): Permissions {
    const source = isRecord(raw) ? raw : {};
    const result: Permissions = { view: false, use: false, derive: false, supplement: false };
    for (const [key, value] of Object.entries(source)) {
        if (typeof value === 'boolean') result[key] = value;
    }
    return result;
}

export function mapPolicy(raw: Raw): Policy {
    const origin = isRecord(raw.origin) ? raw.origin : {};
    const from = isRecord(origin.from) ? mapAddress(origin.from) : undefined;
    return {
        id: String(raw.id ?? ''),
        version: Number(raw.version ?? 1),
        permissions: mapPermissions(raw.permissions),
        authorDid: String(raw.authorDid ?? ''),
        origin: {
            kind: (origin.kind as Policy['origin']['kind']) ?? 'author_default',
            from,
        },
        fixed: !!raw.fixed,
        fixedAt: typeof raw.fixedAt === 'string' ? raw.fixedAt : null,
    };
}

export function mapRights(raw: Raw): Rights {
    return {
        permissions: mapPermissions(raw.permissions),
        basis: raw.basis === 'author' ? 'author' : 'policy',
    };
}

export function mapVersion(raw: unknown): VersionValue {
    return parseVersionValue(raw, 1);
}

export function mapAddress(raw: Raw): Address {
    return { id: String(raw.id ?? ''), version: mapVersion(raw.versionId ?? raw.version) };
}

// Обратная запись адреса: новые версии передаются как versionId, прежние - как version.
export function wireAddress(ref: { id: string; version: VersionValue }): Raw {
    return typeof ref.version === 'string' && !/^\d+$/.test(ref.version)
        ? { id: ref.id, versionId: ref.version }
        : { id: ref.id, version: Number(ref.version) };
}

export function wireStatementContext(context: StatementContext): Raw {
    return {
        id: context.id,
        ...(typeof context.version === 'string' && !/^\d+$/.test(context.version)
            ? { versionId: context.version }
            : { version: Number(context.version) }),
        title: context.title,
        text: context.text,
        researchLinks: context.researchLinks.map(link => ({
            research: wireAddress(link.research),
            title: link.title,
        })),
    };
}

export function mapKeyAddress(rawKey: Raw): Address {
    return { id: String(rawKey.id ?? ''), version: mapVersion(rawKey.versionId ?? rawKey.version) };
}

export function wireVersionedObject<T extends { id: string; version: VersionValue }>(value: T): Raw {
    const { version, ...rest } = value as T & Raw;
    return { ...rest, ...wireAddress({ id: value.id, version }) };
}

export function wireStatementSource(source: StatementResultSource): Raw {
    return {
        ...source,
        research: wireVersionedObject(source.research),
        question: wireVersionedObject(source.question),
        run: wireVersionedObject(source.run),
        result: wireVersionedObject(source.result),
        evidence: source.evidence.map(item => ({
            ...item,
            material: wireVersionedObject(item.material),
        })),
    };
}

export function mapSignature(raw: Raw): Signature {
    return {
        signerDid: String(raw.signerDid ?? ''),
        role: (raw.role as Signature['role']) ?? 'author',
        signedAt: String(raw.signedAt ?? ''),
        algorithm: String(raw.algorithm ?? 'ES256'),
        keyId: String(raw.keyId ?? ''),
        scheme: raw.scheme === 'session-attested' ? 'session-attested' : 'did:cybercore',
        payloadHash: String(raw.payloadHash ?? ''),
        signature: String(raw.signature ?? ''),
        verified: !!raw.verified,
    };
}

export function mapAuthor(raw: Raw): Author {
    const from = isRecord(raw.from) ? mapAddress(raw.from) : null;
    return {
        did: String(raw.did ?? ''),
        role: raw.role === 'coauthor' ? 'coauthor' : 'author',
        since: String(raw.since ?? ''),
        firstVersion: mapVersion(raw.firstVersion),
        origin: raw.origin === 'inherited' ? 'inherited' : 'signature',
        from,
    };
}

export function mapStatementContext(raw: Raw): StatementContext {
    const links = Array.isArray(raw.researchLinks) ? raw.researchLinks : [];
    return {
        id: String(raw.id ?? raw.statement?.id ?? ''),
        version: mapVersion(raw.versionId ?? raw.version ?? raw.statement?.versionId ?? raw.statement?.version),
        title: String(raw.title ?? ''),
        text: String(raw.text ?? ''),
        researchLinks: links.map((item: Raw) => ({
            research: isRecord(item.research) ? mapAddress(item.research) : mapAddress(item),
            title: String(item.title ?? ''),
        })),
    };
}

export function mapStatementMaterialRef(raw: Raw): StatementMaterialRef {
    const material = isRecord(raw.material) ? mapAddress(raw.material) : { id: '', version: 1 as VersionValue };
    return {
        fragment: String(raw.fragment ?? ''),
        material,
        title: String(raw.title ?? raw.materialTitle ?? ''),
        kind: raw.kind === 'geojson' || raw.materialKind === 'geojson' ? 'geojson' : 'document',
        authors: Array.isArray(raw.authors) ? raw.authors.map(mapAuthor) : Array.isArray(raw.materialAuthors) ? raw.materialAuthors.map(mapAuthor) : [],
        authorDid: String(raw.authorDid ?? raw.materialAuthorDid ?? ''),
        signature: mapSignature(isRecord(raw.signature) ? raw.signature : isRecord(raw.materialSignature) ? raw.materialSignature : {}),
        policy: mapPolicy(isRecord(raw.policy) ? raw.policy : isRecord(raw.materialPolicy) ? raw.materialPolicy : {}),
    };
}

export function mapModelExchange(raw: unknown): ModelExchange | undefined {
    if (!isRecord(raw)) return undefined;
    const messages = Array.isArray(raw.messages) ? raw.messages.filter(isRecord).map((message: Raw) => ({
        role: String(message.role ?? ''),
        content: String(message.content ?? ''),
    })) : [];
    const usage = isRecord(raw.usage) ? raw.usage : {};
    const promptTokens = Number(usage.promptTokens ?? 0) || 0;
    const completionTokens = Number(usage.completionTokens ?? 0) || 0;
    const totalTokens = Number(usage.totalTokens ?? 0) || promptTokens + completionTokens;
    const latencyRaw = isRecord(raw.latencyMs) ? raw.latencyMs : null;
    const latencyMs: Record<string, number> | undefined = latencyRaw
        ? Object.fromEntries(Object.entries(latencyRaw)
            .filter(([, value]) => typeof value === 'number')
            .map(([key, value]) => [key, Number(value)]))
        : undefined;
    return {
        provider: String(raw.provider ?? ''),
        model: String(raw.model ?? ''),
        promptVersion: String(raw.promptVersion ?? ''),
        messages,
        response: String(raw.response ?? ''),
        usage: { promptTokens, completionTokens, totalTokens },
        latencyMs: latencyMs && Object.keys(latencyMs).length ? latencyMs : undefined,
    };
}

export function mapStatementSource(raw: Raw): StatementResultSource {
    const research = isRecord(raw.research) ? raw.research : {};
    const question = isRecord(raw.question) ? raw.question : {};
    const run = isRecord(raw.run) ? raw.run : {};
    const result = isRecord(raw.result) ? raw.result : {};
    const researchPolicy = mapPolicy(isRecord(research.policy) ? research.policy : {});
    const executorDid = String(run.executorDid ?? result.executorDid ?? '');
    const runExecutor = isRecord(run.executor) ? run.executor : undefined;
    const resultExecutor = isRecord(result.executor) ? result.executor : undefined;
    const executorName = String(runExecutor?.name ?? resultExecutor?.name ?? '');
    const resultExecutorDid = String(result.executorDid ?? executorDid);
    const resultExecutorName = String(resultExecutor?.name ?? (executorName || shortDid(resultExecutorDid)));
    const researchAddress = mapAddress(research);
    const questionAddress = mapAddress(question);
    const runAddress = mapAddress(run);
    const resultAddress = mapAddress(result);
    return {
        research: {
            id: researchAddress.id,
            version: researchAddress.version,
            title: String(research.title ?? ''),
            policy: researchPolicy,
        },
        question: {
            id: questionAddress.id,
            version: questionAddress.version,
            text: String(question.text ?? ''),
            authors: Array.isArray(question.authors) ? question.authors.map(mapAuthor) : [],
        },
        run: {
            id: runAddress.id,
            version: runAddress.version,
            number: Number(run.number ?? 0),
            startedAt: String(run.startedAt ?? ''),
            completedAt: typeof run.completedAt === 'string' ? run.completedAt : null,
            executorDid,
            executor: { did: executorDid, name: executorName || shortDid(executorDid) },
        },
        result: {
            id: resultAddress.id,
            version: resultAddress.version,
            createdAt: String(result.createdAt ?? ''),
            executorDid: resultExecutorDid,
            executor: {
                did: resultExecutorDid,
                name: resultExecutorName,
            },
            signature: isRecord(result.signature) ? mapSignature(result.signature) : undefined,
        },
        status: (raw.status as AnswerStatus) ?? 'insufficient_data',
        confidence: Number(raw.confidence ?? 0),
        confidenceExplanation: String(raw.confidenceExplanation ?? ''),
        answer: String(raw.answer ?? ''),
        evidence: Array.isArray(raw.evidence) ? raw.evidence.map(mapStatementMaterialRef) : [],
        model: mapModelExchange(raw.model),
    };
}

export function mapContent(raw: Raw): MaterialContent {
    const content = isRecord(raw.content) ? raw.content : {};
    const kind: MaterialKind = content.kind === 'geojson' ? 'geojson' : 'document';
    return {
        kind,
        title: String(content.title ?? ''),
        mediaType: String(content.mediaType ?? (kind === 'geojson' ? 'application/geo+json' : 'text/plain')),
        text: typeof content.text === 'string' ? content.text : null,
        geoJson: content.geoJson,
        sha256: typeof content.sha256 === 'string' ? content.sha256 : null,
    };
}

export function mapSummary(raw: Raw) {
    return {
        questionCount: Number(raw.questionCount ?? 0),
        answeredCount: Number(raw.answeredCount ?? 0),
        averageConfidence: Number(raw.averageConfidence ?? 0),
        evidenceCount: Number(raw.evidenceCount ?? 0),
        statusCounts: isRecord(raw.statusCounts) ? raw.statusCounts as Record<string, number> : undefined,
    };
}
