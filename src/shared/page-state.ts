import { onMounted, onUnmounted, ref, watch, type Ref } from 'vue';

const prefix = 'geocontext.page-state.';

function read<T>(key: string, fallback: T): T {
    try {
        const raw = sessionStorage.getItem(prefix + key);
        if (raw === null) return fallback;
        const value = JSON.parse(raw) as T;
        return value === null || value === undefined ? fallback : value;
    } catch {
        return fallback;
    }
}

function write(key: string, value: unknown) {
    try {
        sessionStorage.setItem(prefix + key, JSON.stringify(value));
    } catch { /* Хранилище может быть недоступно. */ }
}

export function useRememberedRef<T>(key: string, initial: T): Ref<T> {
    const state = ref(read(key, initial)) as Ref<T>;
    watch(state, value => write(key, value), { deep: true, flush: 'sync' });
    return state;
}

export function useRememberedScroll(key: string, container: Ref<HTMLElement | null | undefined>) {
    const storageKey = prefix + 'scroll.' + key;
    let frame = 0;
    let active = true;
    let restoring = false;
    let bound: HTMLElement | null | undefined;
    let target = -1;

    const save = () => {
        if (restoring || !container.value) return;
        try {
            sessionStorage.setItem(storageKey, String(Math.round(container.value.scrollTop)));
        } catch { /* Хранилище может быть недоступно. */ }
    };

    function restore(attempt = 0) {
        if (!active) return;
        const el = container.value;
        if (!el) {
            if (attempt < 30) frame = requestAnimationFrame(() => restore(attempt + 1));
            return;
        }
        if (target < 0) {
            try {
                target = Number(sessionStorage.getItem(storageKey)) || 0;
            } catch {
                target = 0;
            }
        }
        if (!target) return;
        const max = Math.max(0, el.scrollHeight - el.clientHeight);
        if (max < target - 1 && attempt < 90) {
            frame = requestAnimationFrame(() => restore(attempt + 1));
            return;
        }
        restoring = true;
        el.scrollTop = Math.min(target, max);
        frame = requestAnimationFrame(() => {
            frame = requestAnimationFrame(() => { restoring = false; });
        });
    }

    function bind(el: HTMLElement | null | undefined) {
        if (bound === el) return;
        bound?.removeEventListener('scroll', save);
        bound = el;
        bound?.addEventListener('scroll', save, { passive: true });
        if (el) restore();
    }

    onMounted(() => bind(container.value));
    watch(container, el => bind(el), { flush: 'post' });
    onUnmounted(() => {
        active = false;
        cancelAnimationFrame(frame);
        save();
        bound?.removeEventListener('scroll', save);
    });
}
