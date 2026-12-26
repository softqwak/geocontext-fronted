<script setup lang="ts">
import { computed, ref, shallowRef, watch } from 'vue';
import { NButton } from 'naive-ui';
import type { GeoContextApi } from '../../api/api.ts';
import type { VersionRef } from '../../api/contract.ts';
import GeoMapView from './GeoMapView.vue';
import { parseGeo, type Shape } from './geo.ts';
import Icon from '../../shared/Icon.vue';

const props = defineProps<{ api: GeoContextApi; refs: VersionRef[]; titles?: string[] }>();
type Layer = { id: string; name: string; shapes: Shape[] };
const layers = shallowRef<Layer[]>([]);
const backdrop = shallowRef<Layer>();
const emit = defineEmits<{ select: [attributes?: Record<string, unknown>] }>();

const loading = ref(false);
const errors = ref<string[]>([]);
const backgroundError = ref(false);
const all = computed(() => [...layers.value, ...(backdrop.value ? [backdrop.value] : [])].map(layer => ({
    id: layer.id, title: layer.name, shapes: layer.shapes, color: layer === backdrop.value ? '#869394' : undefined,
})));
watch(() => JSON.stringify(props.refs), async (_, previous, cleanup) => {
    const refs = props.refs;
    let active = true;
    cleanup(() => { active = false; });
    loading.value = true;
    const failed: string[] = [];
    const result = await Promise.all(refs.map(async (key, i) => {
        try {
            const m = await props.api.material(key);
            if (m.kind !== 'geojson') return;
            const name = (props.titles?.[i] ?? m.name) + ', ред. ' + key.version;
            return { id: key.id + ':' + key.version, name, shapes: parseGeo(await props.api.original(key)).shapes };
        } catch { failed.push(key.id); }
    }));
    if (!active) return;
    layers.value = result.filter(l => l !== undefined);
    errors.value = failed;
    emit('select', undefined);
    loading.value = false;
}, { immediate: true });

async function background(event: Event) {
    const input = event.target as HTMLInputElement;
    const file = input.files?.[0];
    if (!file) return;
    input.value = '';
    backgroundError.value = false;
    try {
        if (file.size > 2000000) throw new Error();
        const { shapes } = parseGeo(await file.text());
        if (!shapes.length) throw new Error();
        backdrop.value = { id: 'backdrop', name: 'Подложка: ' + file.name, shapes };
    } catch { backgroundError.value = true; }
}

</script>

<template>
    <div class="stack">
        <small v-if="loading">Загрузка слоёв</small>
        <small v-else-if="errors.length" role="alert">Не удалось открыть слои: {{ errors.join(', ') }}</small>
        <GeoMapView v-if="all.length" :layers="all" @select="shape => emit('select', shape?.attributes)" />
        <p v-else-if="!loading && !errors.length">Пространственных данных нет.</p>
        <div class="actions">
            <label class="action upload">
                <Icon name="upload" :size="14" />Локальная подложка GeoJSON
                <input type="file" accept=".geojson" @change="background" />
            </label>
            <n-button v-if="backdrop" @click="backdrop = undefined; emit('select', undefined)">Убрать подложку</n-button>
            <small>До 2 МБ, только для просмотра</small>
        </div>
        <small v-if="backgroundError" role="alert">Проверьте размер и геометрию подложки.</small>
    </div>
</template>
