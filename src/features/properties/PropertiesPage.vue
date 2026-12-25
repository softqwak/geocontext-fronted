<script setup lang="ts">
import { computed } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import type { GeoContextApi } from '../../api/api.ts';
import type { Material, VersionRef } from '../../api/contract.ts';
import type { ResearchStudy } from '../../api/research-model.ts';
import PageShell from '../../shared/PageShell.vue';
import PropertiesDetails from './PropertiesDetails.vue';

const props = defineProps<{
    api: GeoContextApi;
    studies: ResearchStudy[];
    materials: Material[];
}>();
const emit = defineEmits<{ event: [text: string, error: boolean] }>();
const route = useRoute();
const router = useRouter();

const studyId = computed(() => typeof route.query.study === 'string' ? route.query.study : '');
const materialId = computed(() => typeof route.query.material === 'string' ? route.query.material : '');
const item = computed(() => props.studies.find(study => study.id === studyId.value));
const material = computed(() => props.materials.find(entry => entry.key.id === materialId.value));
const selected = computed(() => {
    if (studyId.value) return 'study:' + studyId.value;
    if (materialId.value) return 'material:' + materialId.value;
    return '';
});
const source = computed<VersionRef | undefined>(() => {
    if (!material.value) return undefined;
    const rawVersion = route.query.version;
    const version = typeof rawVersion === 'string' && rawVersion !== '' ? Number(rawVersion) : material.value.key.version;
    return { id: material.value.key.id, version: Number.isFinite(version) && version > 0 ? version : material.value.key.version };
});
const run = computed(() => typeof route.query.run === 'string' ? route.query.run : undefined);
const title = computed(() => item.value?.title || material.value?.name || 'Свойства');

function choose(event: Event) {
    const value = (event.target as HTMLSelectElement).value;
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
            <router-link v-if="item" class="small-btn" :to="{ name: 'editor', params: { id: item.id } }">Исследование</router-link>
            <router-link v-else-if="source" class="small-btn"
                :to="{ name: 'material', params: { id: source.id, version: source.version } }">Материал</router-link>
        </template>

        <div class="page-card properties-card">
            <div class="properties-picker">
                <label for="properties-target">Объект</label>
                <select id="properties-target" :value="selected" @change="choose">
                    <option value="">Выберите исследование или материал</option>
                    <optgroup label="Исследования">
                        <option v-for="study in studies" :key="study.id" :value="'study:' + study.id">
                            {{ study.title || 'Без названия' }}
                        </option>
                    </optgroup>
                    <optgroup label="Материалы">
                        <option v-for="entry in materials" :key="entry.key.id" :value="'material:' + entry.key.id">
                            {{ entry.name }}
                        </option>
                    </optgroup>
                </select>
                <span v-if="item || material" class="properties-picker__current">Выбрано: {{ title }}</span>
            </div>
            <PropertiesDetails :api="api" :item="item" :source="source" :studies="studies" :run="run"
                @source="changeVersion" @event="(text, error) => emit('event', text, error)" />
        </div>
    </PageShell>
</template>
