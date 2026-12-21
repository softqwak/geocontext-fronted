import { isForm, isRecord, isReport, isSession } from './contract.ts';
import type { FormDefinition, ReportDefinition, Session } from './contract.ts';

export interface GeoContextApi {
    session(): Promise<Session | null>;
    signIn(): Promise<Session | void>;
    signOut(): Promise<void>;
    form(): Promise<FormDefinition>;
    report(runId: string): Promise<ReportDefinition>;
}

export class ApiError extends Error {
    readonly status: number;
    readonly code: string;
    readonly correlationId?: string;

    constructor(status: number, code: string, correlationId?: string) {
        super(code);
        this.status = status;
        this.code = code;
        this.correlationId = correlationId;
    }
}

export async function readJson<T>(response: Response, accepts: (value: unknown) => value is T): Promise<T> {
    if (!response.ok) {
        const problem: unknown = await response.json().catch(() => undefined);
        throw new ApiError(
            response.status,
            isRecord(problem) && typeof problem.code === 'string' ? problem.code : 'http_error',
            isRecord(problem) && typeof problem.correlationId === 'string' ? problem.correlationId : undefined,
        );
    }

    const value: unknown = await response.json().catch(() => undefined);
    if (!accepts(value)) {
        throw new ApiError(502, 'unsupported_response');
    }
    return value;
}

export function createHttpApi(request: typeof fetch = globalThis.fetch.bind(globalThis)): GeoContextApi {
    const send = (path: string, method = 'GET') => request('/api/v1' + path, {
        method, credentials: 'same-origin', mode: 'same-origin', redirect: 'error',
        cache: 'no-store', headers: { Accept: 'application/json, application/problem+json' },
    });

    return {
        async session() {
            const response = await send('/session');
            return response.status === 401 ? null : readJson(response, isSession);
        },
        async signIn() {
            globalThis.location.assign('/api/v1/session/login');
        },
        async signOut() {
            const response = await send('/session', 'DELETE');
            if (response.status !== 204 && response.status !== 401) {
                await readJson(response, (_): _ is never => false);
            }
        },
        async form() {
            return readJson(await send('/forms/research'), isForm);
        },
        async report(runId) {
            return readJson(await send('/runs/' + encodeURIComponent(runId) + '/report'), isReport);
        },
    };
}
