import { ApiError, type GeoContextApi } from '../../api/api.ts';
import { content, type Content, type Snapshot } from '../../api/contract.ts';

export function meaningful(body: Content) {
    return body.materials.length > 0 || Object.values(body.values).some(value =>
        typeof value === 'string' ? value.trim() !== '' : value !== null);
}

function sameBody(first: Content, second: Content) {
    return JSON.stringify(content(first)) === JSON.stringify(content(second));
}

// При потере ответа повторяем исходный POST. Новые правки уйдут отдельным PUT.
export function draftWriter(api: GeoContextApi, initial?: Snapshot) {
    let saved = initial;
    let first: Content | undefined;
    const key = crypto.randomUUID();
    return async (next: Content) => {
        if (!saved) {
            if (!first && !meaningful(next)) return;
            first ??= next;
            saved = await api.create(first, key);
            if (sameBody(first, next)) return saved;
        }
        const current = saved;
        if (sameBody(content(current.data), next)) return current;
        try {
            saved = await api.update(current.data.key.id, next, current.etag);
            return saved;
        } catch (error) {
            if (!(error instanceof ApiError) || error.status !== 412) throw error;
            let latest: Snapshot;
            try {
                latest = await api.get(current.data.key.id);
            } catch (caught) {
                if (caught instanceof ApiError && caught.status === 401) throw caught;
                throw error;
            }
            if (sameBody(content(latest.data), next)) {
                saved = latest;
                return saved;
            }
            throw error;
        }
    };
}
