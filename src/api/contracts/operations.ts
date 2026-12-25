// ???? ? ?????????? ??????? ???????? ? Problem-???????.

import {
    hasSecretField, isDateTime, isNonNegativeInt, isRecord, nullableString, optionalDemo, validId,
} from './base.ts';

export type OperationState = 'queued' | 'running' | 'succeeded' | 'failed';

export type OperationDefinition = {
    demo?: boolean;
    id: string;
    title: string;
    description?: string;
    available: boolean;
    blockedReason: string | null;
    confirmationRequired: boolean;
    destructive: boolean;
};

export type OperationCatalog = {
    demo?: boolean;
    items: OperationDefinition[];
};

export type OperationProgress = {
    step: string;
    completed: number | null;
    total: number | null;
};

export type OperationResult = {
    summary: string;
    at: string;
};

export type Operation = {
    demo?: boolean;
    id: string;
    operationId: string;
    title: string;
    state: OperationState;
    createdAt: string;
    updatedAt: string;
    initiator: { id: string; name: string };
    progress: OperationProgress | null;
    result: OperationResult | null;
    failure: Problem | null;
};

export type OperationPage = {
    items: Operation[];
    nextCursor: string | null;
};

export type Problem = {
    title: string;
    status: number;
    code: string;
    type?: string;
    correlationId?: string;
    fieldErrors?: Record<string, string[]>;
};

export function isProblem(value: unknown): value is Problem {
    return isRecord(value) && typeof value.title === 'string'
        && typeof value.status === 'number' && Number.isSafeInteger(value.status)
        && value.status >= 400 && value.status <= 599
        && typeof value.code === 'string' && /^[A-Za-z0-9][A-Za-z0-9._~-]{0,127}$/.test(value.code)
        && (value.type === undefined || typeof value.type === 'string')
        && (value.correlationId === undefined || validId(value.correlationId))
        && (value.fieldErrors === undefined || (isRecord(value.fieldErrors)
            && Object.values(value.fieldErrors).every(item => Array.isArray(item) && item.every(code => typeof code === 'string'))))
        && !hasSecretField(value);
}

export function isOperationDefinition(value: unknown): value is OperationDefinition {
    return isRecord(value) && optionalDemo(value) && validId(value.id)
        && typeof value.title === 'string' && value.title.length > 0
        && (value.description === undefined || typeof value.description === 'string')
        && typeof value.available === 'boolean'
        && nullableString(value.blockedReason)
        && typeof value.confirmationRequired === 'boolean'
        && typeof value.destructive === 'boolean'
        && (value.available ? value.blockedReason === null
            : typeof value.blockedReason === 'string' && value.blockedReason.length > 0)
        && !hasSecretField(value);
}

export function isOperationCatalog(value: unknown): value is OperationCatalog {
    return isRecord(value) && optionalDemo(value) && Array.isArray(value.items)
        && value.items.every(isOperationDefinition) && !hasSecretField(value);
}

function isOperationProgress(value: unknown): value is OperationProgress {
    return isRecord(value) && typeof value.step === 'string' && value.step.length > 0
        && (value.completed === null || isNonNegativeInt(value.completed))
        && (value.total === null || isNonNegativeInt(value.total))
        && !hasSecretField(value);
}

function isOperationResult(value: unknown): value is OperationResult {
    return isRecord(value) && typeof value.summary === 'string' && isDateTime(value.at)
        && !hasSecretField(value);
}

export function isOperation(value: unknown): value is Operation {
    return isRecord(value) && optionalDemo(value) && validId(value.id) && validId(value.operationId)
        && typeof value.title === 'string' && value.title.length > 0
        && (value.state === 'queued' || value.state === 'running' || value.state === 'succeeded' || value.state === 'failed')
        && isDateTime(value.createdAt) && isDateTime(value.updatedAt)
        && isRecord(value.initiator) && validId(value.initiator.id) && typeof value.initiator.name === 'string'
        && (value.progress === null || isOperationProgress(value.progress))
        && (value.result === null || isOperationResult(value.result))
        && (value.failure === null || isProblem(value.failure))
        && !hasSecretField(value);
}

export function isOperationPage(value: unknown): value is OperationPage {
    return isRecord(value) && Array.isArray(value.items) && value.items.every(isOperation)
        && (value.nextCursor === null || typeof value.nextCursor === 'string')
        && !hasSecretField(value);
}
