<script setup lang="ts">
import { computed, ref, watch } from 'vue';
import LayerCanvas from './LayerCanvas.vue';
import type { Shape } from './geo.ts';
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
const canvas = ref<InstanceType<typeof LayerCanvas>>();
function reset() { canvas.value?.fit(); }
function zoom(by: number) { canvas.value?.zoom(by); }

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

function pickOption(event: Event) {
    const value = (event.target as HTMLSelectElement).value;
    if (!value) return;
    const [id, index] = JSON.parse(value);
    const layer = colored.value.find(l => l.id === id);
    if (layer?.shapes[index]) pick(id, layer.shapes[index]);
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
            </div>
            <LayerCanvas ref="canvas" :layers="colored" :hidden="hidden" :active="activeIds" @select="pick" />
            <label>Выбрать объект
                <select aria-label="Выбрать объект на карте" :value="''" @change="pickOption">
                    <option value="">Объекты видимых слоёв</option>
                    <optgroup v-for="layer in colored.filter(l => !hidden.includes(l.id))" :key="layer.id" :label="layer.title">
                        <option v-for="(_, i) in layer.shapes" :key="i" :value="JSON.stringify([layer.id, i])">{{ i + 1 }}</option>
                    </optgroup>
                </select>
            </label>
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
