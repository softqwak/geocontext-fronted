import { computed, ref, watch } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import { ApiError } from '../../api/api.ts';
import {
    runStateLabels, type ResearchApi, type ResearchRun, type ResearchStudy,
} from '../../api/research-model.ts';
import { isDiagnosticsTab, type DiagnosticsTab } from './diagnostics.ts';

export function useDiagnostics(options: {
    researchApi: ResearchApi;
    studies: () => ResearchStudy[];
    onExpired: () => void;
    onError: (text: string, error: boolean) => void;
}) {
    const { researchApi, studies, onExpired, onError } = options;
    const route = useRoute();
    const router = useRouter();
    const selectedId = ref('');
    const runs = ref<ResearchRun[]>([]);
    const loading = ref(false);
    const error = ref('');
    let request = 0;

    const activeTab = computed<DiagnosticsTab>(() =>
        isDiagnosticsTab(route.query.tab) ? route.query.tab : 'Запуски');
    const selectedStudy = computed(() => studies().find(study => study.id === selectedId.value));
    const summary = computed(() => runs.value.length
        ? runs.value.map(run => `${runStateLabels[run.state]}: ${run.number || run.id}`).join(', ')
        : 'Запусков нет');

    function setTab(tab: DiagnosticsTab) {
        const query = { ...route.query, tab: tab === 'Запуски' ? undefined : tab };
        void router.replace({ name: 'diagnostics', query });
    }
    function selectStudy(id: string) {
        const query = { ...route.query, study: id || undefined };
        void router.replace({ name: 'diagnostics', query });
    }
    async function loadRuns() {
        const id = selectedId.value;
        const current = ++request;
        runs.value = [];
        error.value = '';
        if (!id) return;
        loading.value = true;
        try {
            const list = await researchApi.runs(id);
            if (current === request) runs.value = list;
        } catch (caught) {
            if (current !== request) return;
            if (caught instanceof ApiError && caught.status === 401) onExpired();
            else {
                error.value = 'Не удалось получить историю запусков.';
                onError('Не удалось получить историю запусков.', true);
            }
        } finally {
            if (current === request) loading.value = false;
        }
    }

    function syncSelected() {
        const fromQuery = typeof route.query.study === 'string' ? route.query.study : '';
        const list = studies();
        const next = list.some(study => study.id === fromQuery) ? fromQuery : (list[0]?.id ?? '');
        if (next !== selectedId.value) selectedId.value = next;
    }

    watch(() => [route.query.study, studies().map(study => study.id).join('|')], syncSelected, { immediate: true });
    watch(selectedId, () => { void loadRuns(); });
    watch(() => route.query.tab, () => {
        if (route.query.tab !== undefined && !isDiagnosticsTab(route.query.tab)) {
            void router.replace({ name: 'diagnostics', query: { ...route.query, tab: undefined } });
        }
    });

    return { activeTab, selectedId, selectedStudy, runs, loading, error, summary, setTab, selectStudy, loadRuns };
}
