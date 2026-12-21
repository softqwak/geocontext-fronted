<script setup lang="ts">
import { computed, ref, shallowRef, watch } from 'vue';
import { NButton } from 'naive-ui';
import type { GeoContextApi } from '../../api/api.ts';
import type { VersionRef } from '../../api/contract.ts';
import { parseGeo, type Shape, type Point } from './geo.ts';
import Icon from '../../shared/Icon.vue';

const props = defineProps<{ api: GeoContextApi; refs: VersionRef[]; titles?: string[] }>();
type Layer = { name: string; shapes: Shape[] };
const layers = shallowRef<Layer[]>([]);
const backdrop = shallowRef<Layer>();
const hidden = ref<number[]>([]);
const selected = shallowRef<Shape>();
const emit = defineEmits<{ select: [attributes?: Record<string, unknown>] }>();
watch(selected, value => emit('select', value?.attributes));
const loading = ref(false);
const errors = ref<string[]>([]);
const backgroundError = ref(false);
const colors = ['#117258', '#3463ac', '#b95b16', '#804ba6'];
const scale = ref(1);
const offset = ref([0, 0]);
const all = computed(() => [...layers.value, ...(backdrop.value ? [backdrop.value] : [])]);
function reset() {
    scale.value = 1;
    offset.value = [0, 0];
}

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
            return { name, shapes: parseGeo(await props.api.original(key)).shapes };
        } catch { failed.push(key.id); }
    }));
    if (!active) return;
    layers.value = result.filter(l => l !== undefined);
    errors.value = failed;
    hidden.value = [];
    selected.value = undefined;
    loading.value = false;
    reset();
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
        backdrop.value = { name: 'Подложка: ' + file.name, shapes };
        hidden.value = hidden.value.filter(i => i < layers.value.length);
        reset();
    } catch { backgroundError.value = true; }
}

// Линейная проекция для локальных данных. Скрытие слоя не меняет охват.
const drawing = computed(() => {
    let west = Infinity, east = -Infinity, south = Infinity, north = -Infinity;
    for (const layer of all.value) for (const shape of layer.shapes)
        for (const path of shape.paths) for (const [x, y] of path) {
            west = Math.min(west, x);
            east = Math.max(east, x);
            south = Math.min(south, y);
            north = Math.max(north, y);
        }
    const ratio = Math.cos((north + south) * Math.PI / 360);
    const unit = Math.min(720 / Math.max(0.000001, (east - west) * ratio), 360 / Math.max(0.000001, north - south));
    const project = ([x, y]: Point) => [(x - (west + east) / 2) * ratio * unit, ((north + south) / 2 - y) * unit];
    return all.value.map((layer, i) => ({
        i, color: layer === backdrop.value ? '#869394' : colors[i % colors.length],
        items: layer.shapes.map(shape => ({
            shape, center: project(shape.paths[0][0]),
            d: shape.paths.map(path => 'M' + path.map(project).join('L') + (shape.kind === 'area' ? 'Z' : '')).join(''),
        })),
    })).reverse();
});
function zoom(by: number) {
    scale.value = Math.max(0.25, Math.min(256, scale.value * by));
}
let drag: { x: number; y: number; start: number[]; pointer: number } | undefined;
function begin(e: PointerEvent) {
    if (!e.isPrimary) return;
    (e.target as Element).setPointerCapture(e.pointerId);
    drag = { x: e.clientX, y: e.clientY, start: offset.value, pointer: e.pointerId };
}
function move(e: PointerEvent) {
    if (drag?.pointer !== e.pointerId) return;
    const k = 800 / (e.currentTarget as SVGElement).getBoundingClientRect().width / scale.value;
    offset.value = [drag.start[0] + (e.clientX - drag.x) * k, drag.start[1] + (e.clientY - drag.y) * k];
}
</script>

<template>
    <div class="stack">
        <small v-if="loading">Загрузка слоёв</small>
        <small v-else-if="errors.length" role="alert">Не удалось открыть слои: {{ errors.join(', ') }}</small>
        <p v-else-if="!layers.some(l => l.shapes.length)">Пространственных данных нет.</p>
        <div v-if="all.some(l => l.shapes.length)" class="stack">
            <div class="actions">
                <n-button aria-label="Увеличить" title="Увеличить" @click="zoom(2)">
                    <template #icon><Icon name="zoom-in" /></template>
                </n-button>
                <n-button aria-label="Уменьшить" title="Уменьшить" @click="zoom(.5)">
                    <template #icon><Icon name="zoom-out" /></template>
                </n-button>
                <n-button @click="reset">
                    <template #icon><Icon name="scan" /></template>
                    Все объекты
                </n-button>
                <small>Масштаб: {{ scale }}</small>
            </div>
            <svg class="geo" viewBox="-400 -220 800 440" aria-label="Карта объектов" @pointerdown="begin"
                @pointermove="move" @pointerup="drag = undefined" @pointercancel="drag = undefined">
                <g :transform="'scale(' + scale + ') translate(' + offset.join(' ') + ')'">
                    <g v-for="layer in drawing" v-show="!hidden.includes(layer.i)" :key="layer.i" :stroke="layer.color" :fill="layer.color">
                        <g v-for="(item, j) in layer.items" :key="j" tabindex="0" role="button"
                            :aria-label="all[layer.i].name + ', объект ' + (j + 1)" @click="selected = item.shape"
                            @keydown.enter="selected = item.shape">
                            <circle v-if="item.shape.kind === 'point'" :cx="item.center[0]" :cy="item.center[1]"
                                :r="10 / scale" stroke="white" :stroke-width="3 / scale" />
                            <path v-else :d="item.d" :fill="item.shape.kind === 'line' ? 'none' : layer.color"
                                fill-rule="evenodd" fill-opacity=".2" vector-effect="non-scaling-stroke" stroke-width="3" />
                        </g>
                    </g>
                </g>
            </svg>
            <div class="actions">
                <label v-for="(layer, i) in all" :key="i" :style="{color: drawing[all.length - i - 1].color}">
                    <input type="checkbox" :checked="!hidden.includes(i)"
                        @change="hidden = hidden.includes(i) ? hidden.filter(n => n !== i) : [...hidden, i]; selected = undefined" />
                    {{ layer.name }}
                </label>
            </div>
            <div v-if="selected" class="selected">
                <strong>Атрибуты объекта</strong>
                <div v-for="(value, key) in selected.attributes" :key="key"><span class="attr-key">{{ key }}:</span> {{ value }}</div>
                <span v-if="!Object.keys(selected.attributes).length">Нет свойств</span>
            </div>
            <small v-else>Перетаскивайте карту для перемещения. Нажмите на объект для просмотра атрибутов.</small>
        </div>
        <div class="actions">
            <label class="action upload">
                <Icon name="upload" :size="14" />Локальная подложка GeoJSON
                <input type="file" accept=".geojson" @change="background" />
            </label>
            <n-button v-if="backdrop" @click="backdrop = undefined; selected = undefined; reset()">Убрать подложку</n-button>
            <small>До 2 МБ, только для просмотра</small>
        </div>
        <small v-if="backgroundError" role="alert">Проверьте размер и геометрию подложки.</small>
    </div>
</template>
