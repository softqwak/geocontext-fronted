import { computed, onMounted, onUnmounted, ref, shallowRef, watch } from 'vue';
import { ApiError, isRouteUnavailable, type GeoContextApi } from '../../api/api.ts';
import type { NodeStatus } from '../../api/contract.ts';
import { isNodeStale, pollDelayMs } from './node.ts';

function documentVisible(): boolean {
    return typeof document === 'undefined' || document.visibilityState !== 'hidden';
}

export function useNodeStatus(
    api: () => GeoContextApi,
    enabled: () => boolean,
    onUnauthorized?: () => void,
) {
    const status = shallowRef<NodeStatus | null>(null);
    const loading = ref(true);
    const refreshing = ref(false);
    const error = ref('');
    const unavailableReason = ref<string | null>(null);
    const forbidden = ref(false);
    const refreshFailed = ref(false);
    const now = ref(Date.now());

    const stale = computed(() => {
        if (!status.value) return false;
        return refreshFailed.value || isNodeStale(status.value, now.value);
    });

    let mounted = false;
    let disposed = false;
    let visible = documentVisible();
    let timer: ReturnType<typeof setTimeout> | undefined;
    let tick: ReturnType<typeof setInterval> | undefined;
    let inFlight = false;
    let requestId = 0;

    function clearPollTimer() {
        if (timer !== undefined) {
            clearTimeout(timer);
            timer = undefined;
        }
    }

    function schedule() {
        clearPollTimer();
        if (!mounted || disposed || !enabled() || !visible) return;
        const seconds = status.value?.staleAfterSeconds ?? 30;
        timer = setTimeout(() => {
            timer = undefined;
            void refresh();
        }, pollDelayMs(seconds));
    }

    async function refresh() {
        if (!mounted || disposed || !enabled() || !visible || inFlight) return;
        inFlight = true;
        if (!status.value) loading.value = true;
        refreshing.value = true;
        const seq = ++requestId;
        try {
            const result = await api().node();
            if (disposed || seq !== requestId) return;
            status.value = result;
            error.value = '';
            unavailableReason.value = null;
            forbidden.value = false;
            refreshFailed.value = false;
            now.value = Date.now();
        } catch (caught) {
            if (disposed || seq !== requestId) return;
            if (caught instanceof ApiError && caught.status === 401) {
                if (status.value) refreshFailed.value = true;
                else error.value = 'Сеанс истёк. Войдите снова.';
                onUnauthorized?.();
            } else if (status.value) {
                refreshFailed.value = true;
                if (caught instanceof ApiError && caught.status === 403) {
                    error.value = 'Недостаточно прав для обновления состояния узла.';
                } else if (isRouteUnavailable(caught)) {
                    error.value = 'Маршрут состояния узла больше не подключён.';
                } else {
                    error.value = 'Не удалось обновить состояние узла. Показаны последние полученные данные.';
                }
            } else if (caught instanceof ApiError && caught.status === 403) {
                forbidden.value = true;
            } else if (isRouteUnavailable(caught)) {
                unavailableReason.value = caught instanceof ApiError ? caught.code : 'unavailable';
            } else {
                error.value = 'Не удалось получить состояние узла. Повторите попытку.';
            }
        } finally {
            if (!disposed && seq === requestId) {
                inFlight = false;
                loading.value = false;
                refreshing.value = false;
                if (mounted && (status.value || (!forbidden.value && !unavailableReason.value))) schedule();
            }
        }
    }

    function onVisibility() {
        if (disposed) return;
        const next = documentVisible();
        if (next === visible) return;
        visible = next;
        if (visible) {
            now.value = Date.now();
            if (enabled()) void refresh();
        } else {
            clearPollTimer();
        }
    }

    watch(enabled, value => {
        if (!mounted) return;
        if (value) {
            if (!status.value) loading.value = true;
            void refresh();
        } else {
            clearPollTimer();
            loading.value = false;
        }
    });

    onMounted(() => {
        mounted = true;
        visible = documentVisible();
        now.value = Date.now();
        if (typeof document !== 'undefined') document.addEventListener('visibilitychange', onVisibility);
        tick = setInterval(() => {
            if (documentVisible()) now.value = Date.now();
        }, 1000);
        if (enabled()) void refresh();
        else loading.value = false;
    });

    onUnmounted(() => {
        disposed = true;
        mounted = false;
        clearPollTimer();
        if (tick !== undefined) {
            clearInterval(tick);
            tick = undefined;
        }
        if (typeof document !== 'undefined') document.removeEventListener('visibilitychange', onVisibility);
    });

    return {
        status, loading, refreshing, error, unavailableReason, forbidden, refreshFailed, stale, now, refresh,
    };
}
