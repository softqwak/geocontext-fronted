import type { AgentRef, Author, ObjectStatus, Permissions, Policy, Rights, Signature } from './types.ts';
import { agentFromDid } from './labels.ts';

export function policyLabel(policy: Policy, status?: ObjectStatus): string {
    if (!policy.fixed || status === 'draft') return 'Черновик политики';
    if (policy.permissions.supplement) return 'Можно дополнять';
    if (policy.permissions.view && policy.permissions.use) {
        if (policy.origin.kind === 'inherited' || policy.origin.kind === 'derived') return 'Унаследована';
        return 'Только использование';
    }
    if (policy.origin.kind === 'inherited' || policy.origin.kind === 'derived') return 'Унаследована';
    return 'Зафиксирована';
}

export function policyMatrixSummary(policy: Policy, status?: ObjectStatus): string {
    return policyLabel(policy, status);
}

export function policyPermissions(policy: Policy): Permissions {
    return policy.permissions;
}

export function effectivePermissions(object: { rights?: Rights; policy: Policy }): Permissions {
    return object.rights?.permissions ?? object.policy.permissions;
}

export function canView(object: { rights?: Rights; policy: Policy }): boolean {
    return !!effectivePermissions(object).view;
}

export function canUse(object: { rights?: Rights; policy: Policy }): boolean {
    return !!effectivePermissions(object).use;
}

export function canDerive(object: { rights?: Rights; policy: Policy }): boolean {
    return !!effectivePermissions(object).derive;
}

export function canSupplement(object: { rights?: Rights; policy: Policy }): boolean {
    return !!effectivePermissions(object).supplement;
}

export function policyExplanation(object: { rights?: Rights; policy: Policy }, action: 'edit' | 'attach' | 'delete' | 'derive' | 'use' | 'view'): string {
    const permissions = effectivePermissions(object);
    if (action === 'view' && !permissions.view) return 'Политика запрещает видеть объект';
    if (action === 'edit' || action === 'attach' || action === 'delete') {
        if (!permissions.supplement) return 'Политика запрещает дополнять объект';
    }
    if (action === 'derive' && !permissions.derive) return 'Политика запрещает создавать производные';
    if (action === 'use' && !permissions.use) return 'Политика запрещает использовать объект в запуске';
    return 'Действие доступно';
}

export function isDraft(value: { status?: ObjectStatus }): boolean {
    return value.status === 'draft';
}

export function currentSignature(object: { signatures: Signature[]; editorDid?: string | null }): Signature | undefined {
    return [...object.signatures].reverse().find(signature => signature.role === 'editor' && signature.signerDid === object.editorDid)
        ?? [...object.signatures].reverse()[0];
}

export function authorSignature(question: { signatures: Signature[] }, did: string): Signature | undefined {
    return [...question.signatures].reverse().find(signature =>
        signature.signerDid === did && (signature.role === 'author' || signature.role === 'coauthor'))
        ?? [...question.signatures].reverse().find(signature => signature.signerDid === did);
}

export function editorSignature(question: { signatures: Signature[]; editorDid?: string | null }): Signature | undefined {
    if (!question.editorDid) return undefined;
    return [...question.signatures].reverse().find(signature => signature.signerDid === question.editorDid);
}

export function isAuthor(authors: Author[], did: string): boolean {
    return authors.some(author => author.did === did);
}

export function editorOutsideAuthors(authors: Author[], editorDid?: string | null): AgentRef | undefined {
    return editorDid && !authors.some(author => author.did === editorDid) ? agentFromDid(editorDid) : undefined;
}
