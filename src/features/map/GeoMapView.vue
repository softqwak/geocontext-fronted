<script setup lang="ts">
import { computed, ref, watch } from 'vue';
import type { Point, Shape } from './geo.ts';
import Icon from '../../shared/Icon.vue';

export type MapLayer = {
    id: string;
    title: string;
    shapes: Shape[];
    color?: string;
    group?: string;
    questionId?: string;
    questionNumber?: number;
    materialKey?: string;
};

const props = withDefaults(defineProps<{
    layers: MapLayer[];
    activeIds?: string[];
    mode?: 'compact' | 'full';
    showLegend?: boolean;
    emptyText?: string;
}>(), {
    activeIds: () => [],
    mode: 'compact',
    showLegend: true,
    emptyText: 'Пространственных данных нет.',
});
const emit = defineEmits<{ select: [shape: Shape | undefined]; toggle: [id: string, visible: boolean] }>();

const palette = ['#117258', '#3463ac', '#b95b16', '#804ba6', '#a33a5b', '#3d7a7a'];
const hidden = ref<string[]>([]);
const selected = ref<Shape>();
const selectedLayer = ref<string>();
const scale = ref(1);
const offset = ref<[number, number]>([0, 0]);
const dragging = ref(false);
let drag: { x: number; y: number; start: [number, number]; pointer: number } | undefined;

watch(() => props.layers.map(layer => layer.id).join('|'), () => {
    hidden.value = hidden.value.filter(id => props.layers.some(layer => layer.id === id));
    selected.value = undefined;
    selectedLayer.value = undefined;
    reset();
});

const colored = computed(() => props.layers.map((layer, index) => ({
    ...layer,
    color: layer.color ?? palette[index % palette.length],
})));
const active = computed(() => new Set(props.activeIds));
const hasShapes = computed(() => colored.value.some(layer => layer.shapes.length > 0));

// Линейная проекция для локальных данных. Скрытие слоя не меняет охват.
const drawing = computed(() => {
    let west = Infinity;
    let east = -Infinity;
    let south = Infinity;
    let north = -Infinity;
    for (const layer of colored.value) {
        for (const shape of layer.shapes) {
            for (const path of shape.paths) {
                for (const [x, y] of path) {
                    west = Math.min(west, x);
                    east = Math.max(east, x);
                    south = Math.min(south, y);
                    north = Math.max(north, y);
                }
            }
        }
    }
    if (!Number.isFinite(west)) return [];
    const ratio = Math.cos((north + south) * Math.PI / 360);
    const unit = Math.min(
        720 / Math.max(0.000001, (east - west) * ratio),
        360 / Math.max(0.000001, north - south),
    );
    const project = ([x, y]: Point): [number, number] => [
        (x - (west + east) / 2) * ratio * unit,
        ((north + south) / 2 - y) * unit,
    ];
    return colored.value.map((layer, layerIndex) => ({
        layer,
        layerIndex,
        color: layer.color,
        items: layer.shapes.map((shape, shapeIndex) => ({
            shape,
            shapeIndex,
            center: project(shape.paths[0][0]),
            d: shape.paths.map(path => 'M' + path.map(project).join('L') + (shape.kind === 'area' ? 'Z' : '')).join(''),
        })),
    })).reverse();
});

function reset() {
    scale.value = 1;
    offset.value = [0, 0];
}
function zoom(by: number) {
    scale.value = Math.max(0.25, Math.min(256, scale.value * by));
}
function begin(e: PointerEvent) {
    if (!e.isPrimary) return;
    (e.target as Element).setPointerCapture(e.pointerId);
    drag = { x: e.clientX, y: e.clientY, start: [...offset.value], pointer: e.pointerId };
    dragging.value = true;
}
function move(e: PointerEvent) {
    if (drag?.pointer !== e.pointerId) return;
    const el = e.currentTarget as SVGElement;
    const k = 800 / Math.max(1, el.getBoundingClientRect().width) / scale.value;
    offset.value = [drag.start[0] + (e.clientX - drag.x) * k, drag.start[1] + (e.clientY - drag.y) * k];
}
function end(e: PointerEvent) {
    if (drag?.pointer === e.pointerId && (e.target as Element).hasPointerCapture?.(e.pointerId)) {
        (e.target as Element).releasePointerCapture(e.pointerId);
    }
    drag = undefined;
    dragging.value = false;
}
function pick(layerId: string, shape: Shape) {
    selected.value = shape;
    selectedLayer.value = layerId;
    emit('select', shape);
}
function toggleVisibility(layer: MapLayer, visible: boolean) {
    hidden.value = visible ? hidden.value.filter(id => id !== layer.id) : [...hidden.value, layer.id];
    emit('toggle', layer.id, visible);
    if (!visible && selectedLayer.value === layer.id) {
        selected.value = undefined;
        selectedLayer.value = undefined;
        emit('select', undefined);
    }
}
function isDim(layer: MapLayer) {
    return active.value.size > 0 && !active.value.has(layer.id);
}
</script>

<template>
    <div class="geo-map-view" :class="'geo-map-view--' + mode">
        <p v-if="!hasShapes" class="geo-map-empty">{{ emptyText }}</p>
        <template v-else>
            <div class="geo-toolbar">
                <button type="button" class="icon-btn" aria-label="Увеличить карту" title="Увеличить" @click="zoom(2)">
                    <Icon name="zoom-in" :size="15" />
                </button>
                <button type="button" class="icon-btn" aria-label="Уменьшить карту" title="Уменьшить" @click="zoom(.5)">
                    <Icon name="zoom-out" :size="15" />
                </button>
                <button type="button" class="icon-btn" aria-label="Показать все объекты" title="Все объекты" @click="reset">
                    <Icon name="scan" :size="15" />
                </button>
                <small>Масштаб: {{ scale }}</small>
            </div>
            <svg class="geo" :class="{ dragging }" viewBox="-400 -220 800 440" role="img"
                aria-label="Переиспользуемая карта слоёв" @pointerdown="begin" @pointermove="move"
                @pointerup="end" @pointercancel="end">
                <g :transform="'scale(' + scale + ') translate(' + offset.join(' ') + ')'">
                    <g v-for="item in drawing" v-show="!hidden.includes(item.layer.id)" :key="item.layer.id"
                        :stroke="item.color" :fill="item.color"
                        :opacity="isDim(item.layer) ? .16 : 1"
                        :stroke-width="active.has(item.layer.id) ? 5 : 3">
                        <g v-for="shape in item.items" :key="shape.shapeIndex" tabindex="0" role="button"
                            :aria-label="item.layer.title + ', объект ' + (shape.shapeIndex + 1)"
                            :class="{ 'geo-shape--selected': selected === shape.shape && selectedLayer === item.layer.id }"
                            @click.stop="pick(item.layer.id, shape.shape)"
                            @keydown.enter.prevent="pick(item.layer.id, shape.shape)">
                            <circle v-if="shape.shape.kind === 'point'" :cx="shape.center[0]" :cy="shape.center[1]"
                                :r="10 / scale" stroke="white" :stroke-width="3 / scale" />
                            <path v-else :d="shape.d" :fill="shape.shape.kind === 'line' ? 'none' : item.color"
                                fill-rule="evenodd" fill-opacity=".2" vector-effect="non-scaling-stroke" />
                        </g>
                    </g>
                </g>
            </svg>
            <div v-if="selected" class="geo-selected">
                <strong>Объект на карте</strong>
                <div v-for="(value, key) in selected.attributes" :key="key">
                    <span class="attr-key">{{ key }}:</span> {{ value }}
                </div>
                <span v-if="!Object.keys(selected.attributes).length">Нет свойств</span>
            </div>
            <div v-if="showLegend" class="geo-legend" aria-label="Легенда карты">
                <label v-for="layer in colored" :key="layer.id" class="geo-legend__item"
                    :class="{ 'geo-legend__item--active': active.has(layer.id) }">
                    <input type="checkbox" :checked="!hidden.includes(layer.id)"
                        :aria-label="'Показать слой ' + layer.title"
                        @change="toggleVisibility(layer, ($event.target as HTMLInputElement).checked)" />
                    <span class="geo-swatch" :style="{ background: layer.color }"></span>
                    <span>{{ layer.questionNumber ? 'Вопрос ' + layer.questionNumber + ': ' : '' }}{{ layer.title }}</span>
                </label>
            </div>
            <small class="geo-hint">Перетаскивайте карту для перемещения. Нажмите на объект для просмотра атрибутов.</small>
        </template>
    </div>
</template>
