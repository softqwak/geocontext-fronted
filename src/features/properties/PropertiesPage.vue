<script setup lang="ts">
import { computed, shallowRef, watch } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import type { GeoContextApi } from '../../api/api.ts';
import { dateLabel, type Material, type VersionRef } from '../../api/contract.ts';
import type { ResearchApi, ResearchStudy, Statement } from '../../api/research-model.ts';
import Icon from '../../shared/Icon.vue';
import PageShell from '../../shared/PageShell.vue';
import SearchPicker from '../../shared/SearchPicker.vue';
import type { SearchPickerOption } from '../../shared/search-picker.ts';
import PropertiesDetails from './PropertiesDetails.vue';

const props = defineProps<{
    api: GeoContextApi;
    researchApi: ResearchApi;
    studies: ResearchStudy[];
    materials: Material[];
}>();
const emit = defineEmits<{ event: [text: string, error: boolean] }>();
const route = useRoute();
const router = useRouter();

const studyId = computed(() => typeof route.query.study === 'string' ? route.query.study : '');
const materialId = computed(() => typeof route.query.material === 'string' ? route.query.material : '');
const objectId = computed(() => typeof route.query.object === 'string' ? route.query.object : '');
const item = computed(() => props.studies.find(study => study.id === (studyId.value || objectId.value)));
const material = computed(() => props.materials.find(entry => entry.key.id === (materialId.value || objectId.value)));
const selected = computed(() => {
    if (item.value) return 'study:' + item.value.id;
    if (material.value) return 'material:' + material.value.key.id;
    return '';
});
const source = computed<VersionRef | undefined>(() => {
    if (!material.value) return undefined;
    const rawVersion = route.query.version;
    const parsed = typeof rawVersion === 'string' && rawVersion !== '' ? Number(rawVersion) : NaN;
    const version = Number.isFinite(parsed) && parsed > 0 ? parsed : material.value.key.version;
    return { id: material.value.key.id, version };
});
const run = computed(() => typeof route.query.run === 'string' ? route.query.run : undefined);
const title = computed(() => item.value?.title || material.value?.name || 'Свойства');
const statement = shallowRef<Statement>();

watch(() => item.value?.id, async id => {
    if (!id) { statement.value = undefined; return; }
    try {
        const list = await props.researchApi.statements();
        if (item.value?.id !== id) return;
        statement.value = list
            .filter(entry => entry.results.some(source => source.research.id === id))
            .sort((a, b) => b.createdAt.localeCompare(a.createdAt))[0];
    } catch {
        if (item.value?.id === id) statement.value = undefined;
    }
}, { immediate: true });
const pickerOptions = computed<SearchPickerOption[]>(() => [
    ...props.studies.map(study => ({
        value: 'study:' + study.id,
        label: study.title || 'Без названия',
        group: 'Исследования',
        meta: dateLabel(study.updatedAt),
        date: study.updatedAt,
        icon: 'layers' as const,
    })),
    ...props.materials.map(entry => ({
        value: 'material:' + entry.key.id,
        label: entry.name,
        group: 'Материалы',
        meta: (entry.kind === 'geojson' ? 'GeoJSON' : 'Документ') + ', ' + dateLabel(entry.createdAt),
        date: entry.createdAt,
        icon: entry.kind === 'geojson' ? 'map' as const : 'file-text' as const,
    })),
]);

function choose(value: string) {
    if (!value) { void router.push({ name: 'properties' }); return; }
    const separator = value.indexOf(':');
    const kind = value.slice(0, separator);
    const id = value.slice(separator + 1);
    if (kind === 'study') void router.push({ name: 'properties', query: { study: id } });
    else {
        const entry = props.materials.find(m => m.key.id === id);
        void router.push({ name: 'properties', query: { material: id, version: String(entry?.key.version ?? 1) } });
    }
}
function changeVersion(key: VersionRef) {
    void router.replace({ name: 'properties', query: { material: key.id, version: String(key.version) } });
}
</script>

<template>
    <PageShell eyebrow="Сведения об объекте" title="Свойства"
        description="Отдельная страница со свойствами исследования или материала: технические сведения, политика, версии и связи.">
        <template #actions>
            <router-link v-if="item" class="small-btn"
                :to="{ name: 'editor', params: { id: item.id }, query: { tab: 'questions' } }">
                <Icon name="research" :size="14" />Открыть исследование
            </router-link>
            <router-link v-else-if="source" class="small-btn"
                :to="{ name: 'material', params: { id: source.id, version: source.version } }">
                <Icon :name="material?.kind === 'geojson' ? 'map' : 'file-text'" :size="14" />Открыть материал
            </router-link>
        </template>

        <div class="page-card properties-card">
            <div class="properties-picker">
                <label for="properties-target">Объект</label>
                <SearchPicker input-id="properties-target" :model-value="selected" :options="pickerOptions"
                    placeholder="Найдите исследование или материал"
                    label="Поиск исследования или материала" empty-text="Объекты не найдены"
                    @update:model-value="choose" />
                <span v-if="item || material" class="properties-picker__current">Выбрано: {{ title }}</span>
            </div>
            <PropertiesDetails :api="api" :item="item" :source="source" :studies="studies" :statement="statement"
                :run="run" @source="changeVersion" @event="(text, error) => emit('event', text, error)" />
        </div>
    </PageShell>
</template>
