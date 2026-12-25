import { computed, ref, watch, type Ref } from 'vue';
import { ApiError } from '../../api/api.ts';
import type { MaterialVersion, ResearchApi, ResearchStudy } from '../../api/research-model.ts';
import { parseGeo, type Shape } from '../map/geo.ts';
import type { MapLayer } from '../map/GeoMapView.vue';

export function useEditorGeo(options: {
    api: ResearchApi;
    study: Ref<ResearchStudy | undefined>;
    isDisposed: () => boolean;
    onExpired: () => void;
    showNotice: (text: string, error?: boolean) => void;
}) {
    const { api, study, isDisposed, onExpired, showNotice } = options;

    const geoCache = ref<Record<string, Shape[]>>({});
    const geoPending = new Set<string>();
    const hoverHighlight = ref<{ materials: MaterialVersion[]; questionId?: string } | null>(null);
    const pinnedMaterialKeys = ref<string[]>([]);

    const geoMaterials = computed(() => {
        const map = new Map<string, MaterialVersion>();
        for (const question of study.value?.questions ?? []) {
            for (const material of question.materials) {
                if (material.kind === 'geojson') map.set(material.id + ':' + material.version, material);
            }
        }
        return [...map.values()];
    });
    const geoSignature = computed(() => geoMaterials.value.map(material => material.id + ':' + material.version).join('|'));
    const mapLayers = computed<MapLayer[]>(() => {
        const layers: MapLayer[] = [];
        const included = new Set<string>();
        const questions = study.value?.questions ?? [];
        for (let index = 0; index < questions.length; index++) {
            const question = questions[index];
            for (const material of question.materials) {
                if (material.kind !== 'geojson') continue;
                const key = material.id + ':' + material.version;
                included.add(key);
                layers.push({
                    id: 'q:' + question.id + ':m:' + key,
                    title: material.name,
                    shapes: geoCache.value[key] ?? [],
                    questionId: question.id,
                    questionNumber: index + 1,
                    materialKey: key,
                });
            }
        }
        for (const material of hoverHighlight.value?.materials ?? []) {
            if (material.kind !== 'geojson') continue;
            const key = material.id + ':' + material.version;
            if (included.has(key)) continue;
            included.add(key);
            layers.push({
                id: 'hover:m:' + key,
                title: material.name,
                shapes: geoCache.value[key] ?? [],
                materialKey: key,
            });
        }
        return layers;
    });
    const activeMapIds = computed(() => {
        const keys = hoverHighlight.value
            ? hoverHighlight.value.materials.filter(material => material.kind === 'geojson').map(material => material.id + ':' + material.version)
            : pinnedMaterialKeys.value;
        if (!keys.length) return [];
        const set = new Set(keys);
        return mapLayers.value.filter(layer => layer.materialKey && set.has(layer.materialKey)).map(layer => layer.id);
    });

    watch(geoSignature, () => {
        for (const material of geoMaterials.value) void ensureGeo(material);
    }, { immediate: true });

    function geoKey(material: MaterialVersion) {
        return material.id + ':' + material.version;
    }
    async function ensureGeo(material: MaterialVersion) {
        if (material.kind !== 'geojson') return;
        const key = geoKey(material);
        if (key in geoCache.value || geoPending.has(key)) return;
        geoPending.add(key);
        try {
            const content = await api.materialContent({ id: material.id, version: material.version });
            const raw = content.geoJson !== null && content.geoJson !== undefined
                ? (typeof content.geoJson === 'string' ? content.geoJson : JSON.stringify(content.geoJson))
                : content.text;
            const parsed = raw ? parseGeo(raw) : { shapes: [] };
            geoCache.value = { ...geoCache.value, [key]: parsed.shapes };
        } catch (e) {
            geoCache.value = { ...geoCache.value, [key]: [] };
            if (e instanceof ApiError && e.status === 401) onExpired();
            else if (!isDisposed()) showNotice('Не удалось прочитать геослой ' + material.name, false);
        } finally {
            geoPending.delete(key);
        }
    }

    return {
        geoCache,
        hoverHighlight,
        pinnedMaterialKeys,
        geoMaterials,
        mapLayers,
        activeMapIds,
        geoKey,
        ensureGeo,
    };
}
