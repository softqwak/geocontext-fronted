import { parseGeo } from '../../features/map/geo.ts';
import { demoStore } from './demo-store.ts';
import { ApiError, readJson } from '../api.ts';
import type { GeoContextApi } from '../api.ts';
import { isForm, isReport, ownerCapabilities, viewerCapabilities, type Capabilities } from '../contract.ts';

const sessionKey = 'geocontext.demo.session.v1';

export type DemoOptions = { owner?: boolean };

export function createDemoApi(
    storage: Storage = globalThis.sessionStorage,
    request: typeof fetch = globalThis.fetch.bind(globalThis),
    now = Date.now,
    workspace: Storage = globalThis.localStorage ?? storage,
    options: DemoOptions = {},
): GeoContextApi {
    const capabilities: Capabilities = options.owner === false
        ? { ...viewerCapabilities }
        : { ...ownerCapabilities };

    async function session() {
        const expires = Number(storage.getItem(sessionKey));
        if (!Number.isFinite(expires) || expires <= now()) {
            storage.removeItem(sessionKey);
            return null;
        }
        return {
            agent: { id: 'demo-agent', name: 'Учебный агент' },
            expiresAt: new Date(expires).toISOString(),
            capabilities: { ...capabilities },
            demo: true,
        };
    }

    async function requireSession() {
        if (!await session()) {
            throw new ApiError(401, 'unauthenticated');
        }
    }

    async function requireOwner() {
        if (!await session()) throw new ApiError(401, 'unauthenticated');
        if (options.owner === false) throw new ApiError(403, 'forbidden');
    }

    const store = demoStore(workspace, requireSession, now, requireOwner);
    async function report(runId: string) {
        if (runId !== 'demo-run') return store.report(runId);
        await store.get('boundary');
        return readJson(await request('/__demo/report.json', { cache: 'no-store', credentials: 'omit', redirect: 'error' }), isReport);
    }
    return {
        ...store,
        originalBlob: async ref => new Blob([await store.original(ref)]),
        session,
        async agentAvatar() {
            return null;
        },
        async agents() {
            return { items: [], requests: [], autoTrust: false };
        },
        async trustAgent() {
            await requireOwner();
            throw new ApiError(503, 'not_connected');
        },
        async setAgentAutoTrust() {
            await requireOwner();
            throw new ApiError(503, 'not_connected');
        },
        async removeAgent() {
            await requireOwner();
            throw new ApiError(503, 'not_connected');
        },
        async dismissAgentRequest() {
            await requireOwner();
            return { items: [], requests: [], autoTrust: false };
        },
        async signIn() {
            storage.setItem(sessionKey, String(now() + 60 * 60 * 1000));
            return (await session())!;
        },
        async signOut() {
            storage.removeItem(sessionKey);
        },
        async form(key) {
            if (key) {
                const cached = await store.schema(key);
                if (cached) return cached;
            }
            await requireSession();
            const form = await readJson(await request('/__demo/form.json', { cache: 'no-store', credentials: 'omit', redirect: 'error' }), isForm);
            if (key && (key.id !== form.schemaId || key.version !== form.schemaVersion)) throw new ApiError(404, 'not_found');
            return store.remember(form);
        },
        report,
        async exportRun(id, format) {
            const result = await report(id);
            if (format === 'json') return result;
            const features = [];
            for (const ref of result.sources) {
                if ((await store.material(ref)).kind === 'geojson')
                    features.push(...parseGeo(await store.original(ref)).features);
            }
            return { type: 'FeatureCollection', features };
        },
    };
}
