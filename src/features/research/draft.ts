import type { GeoContextApi } from '../../api/api.ts';
import type { Content, Snapshot } from '../../api/contract.ts';

export function meaningful(body: Content) {
    return body.materials.length > 0 || Object.values(body.values).some(value =>
        typeof value === 'string' ? value.trim() !== '' : value !== null);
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
            if (JSON.stringify(first) === JSON.stringify(next)) return saved;
        }
        saved = await api.update(saved.data.key.id, next, saved.etag);
        return saved;
    };
}
