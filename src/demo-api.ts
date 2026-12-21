import { ApiError, readJson } from './api.ts';
import type { GeoContextApi } from './api.ts';
import { isForm, isReport } from './contract.ts';

const sessionKey = 'geocontext.demo.session.v1';

export function createDemoApi(
    storage: Storage = globalThis.sessionStorage,
    request: typeof fetch = globalThis.fetch.bind(globalThis),
    now = Date.now,
): GeoContextApi {
    async function session() {
        const expires = Number(storage.getItem(sessionKey));
        if (!Number.isFinite(expires) || expires <= now()) {
            storage.removeItem(sessionKey);
            return null;
        }
        return { agent: { id: 'demo-agent', name: 'Учебный агент' }, expiresAt: new Date(expires).toISOString() };
    }

    async function requireSession() {
        if (!await session()) {
            throw new ApiError(401, 'unauthenticated');
        }
    }

    return {
        session,
        async signIn() {
            storage.setItem(sessionKey, String(now() + 60 * 60 * 1000));
            return (await session())!;
        },
        async signOut() {
            storage.removeItem(sessionKey);
        },
        async form() {
            await requireSession();
            return readJson(await request('/__demo/form.json', { cache: 'no-store', credentials: 'omit', redirect: 'error' }), isForm);
        },
        async report(runId) {
            await requireSession();
            if (runId !== 'demo-run') throw new ApiError(404, 'not_found');
            return readJson(await request('/__demo/report.json', { cache: 'no-store', credentials: 'omit', redirect: 'error' }), isReport);
        },
    };
}
