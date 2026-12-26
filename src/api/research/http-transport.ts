// ????????? HTTP-???????? API v2: problem+json, JSON, ?????????.

import { ApiError } from '../api.ts';
import { isRecord } from '../contract.ts';
import type { Raw } from './http-codec.ts';

const BASE = '/api/v2';

export function createTransport(
    request: typeof fetch,
    ensureAgentNames: () => Promise<void>,
) {
    async function problem(response: Response): Promise<ApiError> {
        let value: unknown;
        try { value = await response.json(); } catch { value = undefined; }
        const body = isRecord(value) ? value as Raw : {};
        let fieldErrors: Record<string, string[] | string> | undefined;
        if (isRecord(body.fieldErrors)) {
            fieldErrors = {};
            for (const [key, item] of Object.entries(body.fieldErrors)) {
                if (typeof item === 'string') fieldErrors[key] = item;
                else if (Array.isArray(item)) fieldErrors[key] = item.map(String);
            }
            if (!Object.keys(fieldErrors).length) fieldErrors = undefined;
        }
        return new ApiError(
            response.status,
            typeof body.code === 'string' ? body.code : 'http_error',
            typeof body.correlationId === 'string' ? body.correlationId : undefined,
            fieldErrors,
            typeof body.detail === 'string' ? body.detail : typeof body.title === 'string' ? body.title : undefined,
        );
    }

    async function send(path: string, method = 'GET', body?: unknown, headers: Record<string, string> = {}, fullUrl = false) {
        const url = fullUrl ? path : BASE + path;
        const response = await request(url, {
            method,
            credentials: 'same-origin',
            mode: 'same-origin',
            redirect: 'error',
            cache: 'no-store',
            body: body instanceof FormData ? body : body === undefined ? undefined : JSON.stringify(body),
            headers: {
                Accept: 'application/json, application/problem+json',
                ...(body !== undefined && !(body instanceof FormData) ? { 'Content-Type': 'application/json' } : {}),
                ...headers,
            },
        });
        return response;
    }

    async function json<T = Raw>(path: string, method = 'GET', body?: unknown, headers: Record<string, string> = {}, fullUrl = false): Promise<{ data: T; etag?: string }> {
        if (!fullUrl && path !== '/agents' && !path.startsWith('/agents/')) await ensureAgentNames();
        const response = await send(path, method, body, headers, fullUrl);
        if (!response.ok) throw await problem(response);
        if (response.status === 204) return { data: undefined as T, etag: response.headers.get('etag') ?? undefined };
        const data = await response.json() as T;
        return { data, etag: response.headers.get('etag') ?? undefined };
    }

    async function paginate<T>(path: string, params: Record<string, string>, map: (item: Raw) => T): Promise<T[]> {
        const items: T[] = [];
        const seen = new Set<string>();
        let cursor: string | null = null;
        do {
            const query: URLSearchParams = new URLSearchParams({ ...params, ...(cursor ? { cursor } : {}) });
            const response: { data: Raw; etag?: string } = await json<Raw>(path + '?' + query.toString());
            const data: Raw = response.data;
            const pageItems: Raw[] = Array.isArray(data.items) ? data.items as Raw[] : [];
            items.push(...pageItems.map((item: Raw) => map(item)));
            cursor = typeof data.nextCursor === 'string' ? data.nextCursor : null;
            if (cursor && seen.has(cursor)) throw new ApiError(502, 'unsupported_response');
            if (cursor) seen.add(cursor);
        } while (cursor);
        return items;
    }
    return { send, json, paginate };
}
