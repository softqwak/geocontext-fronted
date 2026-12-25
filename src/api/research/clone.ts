import type { Address } from './version.ts';
import type {
    Author, MaterialVersion, ModelExchange, Permissions, Policy, Rights, Signature, Statement,
    StatementContext, StatementProposal, StatementResultSource, ResearchQuestion, ResearchStudy,
} from './types.ts';

export function emptyPermissions(): Permissions {
    return { view: false, use: false, derive: false, supplement: false };
}

export function fullPermissions(): Permissions {
    return { view: true, use: true, derive: true, supplement: true };
}

export function clonePermissions(permissions: Permissions): Permissions {
    return { ...permissions };
}

export function cloneRights(rights: Rights): Rights {
    return { permissions: { ...rights.permissions }, basis: rights.basis };
}

export function clonePolicy(policy: Policy): Policy {
    return {
        ...policy,
        permissions: { ...policy.permissions },
        origin: { ...policy.origin, from: policy.origin.from ? { ...policy.origin.from } : policy.origin.from },
    };
}

export function cloneSignature(signature: Signature): Signature {
    return { ...signature };
}

export function cloneAuthor(author: Author): Author {
    return {
        ...author,
        from: author.from ? { ...author.from } : author.from,
    };
}

export function cloneMaterial(material: MaterialVersion): MaterialVersion {
    return {
        ...material,
        author: { ...material.author },
        authors: material.authors.map(cloneAuthor),
        signatures: material.signatures.map(cloneSignature),
        policy: clonePolicy(material.policy),
        rights: cloneRights(material.rights),
        previous: material.previous ? { ...material.previous } : material.previous,
        derivedFrom: material.derivedFrom ? { ...material.derivedFrom } : material.derivedFrom,
    };
}

export function cloneStatementContext(context: StatementContext): StatementContext {
    return {
        ...context,
        researchLinks: context.researchLinks.map(link => ({
            research: { ...link.research },
            title: link.title,
        })),
    };
}

export function cloneModelExchange(model?: ModelExchange | null): ModelExchange | null | undefined {
    if (!model) return model;
    return {
        ...model,
        messages: model.messages.map(message => ({ ...message })),
        usage: { ...model.usage },
        latencyMs: model.latencyMs ? { ...model.latencyMs } : undefined,
    };
}

export function cloneStatementSource(source: StatementResultSource): StatementResultSource {
    return {
        ...source,
        research: { ...source.research, policy: clonePolicy(source.research.policy) },
        question: {
            ...source.question,
            authors: source.question.authors.map(cloneAuthor),
        },
        run: { ...source.run, executor: { ...source.run.executor } },
        result: {
            ...source.result,
            executor: { ...source.result.executor },
            signature: source.result.signature ? cloneSignature(source.result.signature) : source.result.signature,
        },
        evidence: source.evidence.map(item => ({
            ...item,
            material: { ...item.material },
            authors: item.authors.map(cloneAuthor),
            signature: cloneSignature(item.signature),
            policy: clonePolicy(item.policy),
        })),
        model: cloneModelExchange(source.model),
    };
}

export function cloneStatement(statement: Statement): Statement {
    return {
        ...statement,
        results: statement.results.map(cloneStatementSource),
        authors: statement.authors.map(cloneAuthor),
        signatures: statement.signatures.map(cloneSignature),
        policy: clonePolicy(statement.policy),
        rights: cloneRights(statement.rights),
        previous: statement.previous ? { ...statement.previous } : statement.previous,
        derivedFrom: statement.derivedFrom ? { ...statement.derivedFrom } : statement.derivedFrom,
    };
}

export function cloneProposal(proposal: StatementProposal): StatementProposal {
    return {
        ...proposal,
        results: proposal.results.map(cloneStatementSource),
        sourceKeys: proposal.sourceKeys.map(key => ({
            run: { ...key.run },
            question: { ...key.question },
        })),
        basedOn: proposal.basedOn ? { ...proposal.basedOn } : proposal.basedOn,
    };
}

export function cloneQuestion(question: ResearchQuestion): ResearchQuestion {
    return {
        ...question,
        authors: question.authors.map(cloneAuthor),
        signatures: question.signatures.map(cloneSignature),
        policy: clonePolicy(question.policy),
        rights: cloneRights(question.rights),
        materials: question.materials.map(cloneMaterial),
        statements: question.statements?.map(cloneStatementContext),
        previous: question.previous ? { ...question.previous } : question.previous,
        derivedFrom: question.derivedFrom ? { ...question.derivedFrom } : question.derivedFrom,
        origin: question.origin ? { ...question.origin, agent: { ...question.origin.agent } } : undefined,
    };
}

export function cloneStudy(study: ResearchStudy): ResearchStudy {
    return {
        ...study,
        policy: clonePolicy(study.policy),
        rights: cloneRights(study.rights),
        authors: study.authors.map(cloneAuthor),
        signatures: study.signatures.map(cloneSignature),
        previous: study.previous ? { ...study.previous } : study.previous,
        derivedFrom: study.derivedFrom ? { ...study.derivedFrom } : study.derivedFrom,
        links: study.links?.map(link => ({ ...link })),
        questions: study.questions.map(cloneQuestion),
        owner: { ...study.owner },
        additionalFields: study.additionalFields ? { ...study.additionalFields } : undefined,
        extraFields: study.extraFields ? { ...study.extraFields } : undefined,
        extraSchema: study.extraSchema ? study.extraSchema.map(field => ({ ...field, options: field.options?.map(option => ({ ...option })) })) : undefined,
        origin: study.origin.source ? { ...study.origin, source: { ...study.origin.source } } : { ...study.origin },
    };
}
