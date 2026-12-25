import { ref, shallowRef } from 'vue';
import { ApiError, isRouteUnavailable, type GeoContextApi } from '../../api/api.ts';
import type { Material } from '../../api/contract.ts';
import type { ResearchApi, ResearchStudy } from '../../api/research-model.ts';

export function useWorkspaceData(options: {
    api: GeoContextApi;
    researchApi: ResearchApi;
    onExpired: () => void;
    record: (text: string, error?: boolean) => void;
}) {
    const studies = shallowRef<ResearchStudy[]>([]);
    const materials = shallowRef<Material[]>([]);
    const selected = ref('');
    const failed = ref(false);
    let generation = 0;

    function study(id: string) {
        return studies.value.find(entry => entry.id === id);
    }

    async function reload() {
        const seq = ++generation;
        const [researchResult, filesResult] = await Promise.allSettled([
            options.researchApi.list(),
            options.api.materials(),
        ]);
        if (seq !== generation) return;
        let broken = false;
        if (researchResult.status === 'fulfilled') {
            studies.value = researchResult.value;
            if (!study(selected.value)) selected.value = researchResult.value.find(entry => !entry.archived)?.id ?? '';
        } else {
            const error = researchResult.reason;
            if (error instanceof ApiError && error.status === 401) { options.onExpired(); return; }
            broken = true;
            options.record(isRouteUnavailable(error)
                ? 'Интерфейс исследования новой модели не подключён к сервису.'
                : 'Каталог исследований недоступен.', true);
        }
        if (filesResult.status === 'fulfilled') {
            materials.value = filesResult.value;
        } else {
            const error = filesResult.reason;
            if (error instanceof ApiError && error.status === 401) { options.onExpired(); return; }
            broken = true;
            options.record('Библиотека недоступна. Обновите список.', true);
        }
        failed.value = broken;
    }

    return { studies, materials, selected, failed, reload, study };
}
