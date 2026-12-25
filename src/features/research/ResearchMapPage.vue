<script setup lang="ts">
import { computed, onMounted, ref, shallowRef, watch } from 'vue';
import { ApiError } from '../../api/api.ts';
import type { ResearchApi, ResearchStudy } from '../../api/research-model.ts';
import { parseGeo, type Shape } from '../map/geo.ts';
import GeoMapView, { type MapLayer } from '../map/GeoMapView.vue';
import Icon from '../../shared/Icon.vue';

const props = defineProps<{ api: ResearchApi; id: string }>();
const emit = defineEmits<{ expired: [] }>();

const study = shallowRef<ResearchStudy>();
const loading = ref(true);
const error = ref('');
const geoCache = ref<Record<string, Shape[]>>({});

const layers = computed<MapLayer[]>(() => {
    const result: MapLayer[] = [];
    const questions = study.value?.questions ?? [];
    for (let qIndex = 0; qIndex < questions.length; qIndex++) {
        const question = questions[qIndex];
        for (const material of question.materials) {
            if (material.kind !== 'geojson') continue;
            const key = material.id + ':' + material.version;
            result.push({
                id: 'q:' + question.id + ':m:' + key,
                title: material.name,
                shapes: geoCache.value[key] ?? [],
                questionId: question.id,
                questionNumber: qIndex + 1,
                materialKey: key,
            });
        }
    }
    return result;
});

async function load() {
    loading.value = true;
    error.value = '';
    try {
        const snapshot = await props.api.get(props.id);
        study.value = snapshot.data;
        const unique = new Map<string, { id: string; version: string | number }>();
        for (const question of snapshot.data.questions) {
            for (const material of question.materials) {
                if (material.kind === 'geojson') unique.set(material.id + ':' + material.version, { id: material.id, version: material.version });
            }
        }
        const entries = await Promise.all([...unique.entries()].map(async ([key, ref]) => {
            try {
                const content = await props.api.materialContent(ref);
                const raw = content.geoJson !== null && content.geoJson !== undefined
                    ? (typeof content.geoJson === 'string' ? content.geoJson : JSON.stringify(content.geoJson))
                    : content.text;
                return [key, raw ? parseGeo(raw).shapes : []] as const;
            } catch {
                return [key, []] as const;
            }
        }));
        geoCache.value = Object.fromEntries(entries);
    } catch (e) {
        if (e instanceof ApiError && e.status === 401) emit('expired');
        else error.value = e instanceof ApiError && e.status === 404 ? 'Исследование не найдено или доступ к нему потерян.' : 'Не удалось открыть карту исследования.';
    } finally {
        loading.value = false;
    }
}
watch(() => props.id, () => { void load(); });
onMounted(load);
</script>

<template>
    <div class="research-map-page">
        <header class="panel-heading">
            <div>
                <h2>{{ study ? 'Карта: ' + (study.title || 'Без названия') : 'Карта исследования' }}</h2>
                <small v-if="study">Слои вопросов по зафиксированным редакциям материалов</small>
            </div>
            <router-link class="small-btn" :to="{ name: 'editor', params: { id } }">
                <Icon name="chevron-left" :size="13" />К исследованию
            </router-link>
        </header>
        <p v-if="loading" role="status">Загрузка слоёв</p>
        <div v-else-if="error" role="alert" class="editor-state editor-state--error">
            <p>{{ error }}</p>
            <button type="button" class="small-btn" @click="load">Повторить</button>
        </div>
        <GeoMapView v-else :layers="layers" mode="full"
            :empty-text="'В исследовании пока нет GeoJSON материалов.'" />
    </div>
</template>
