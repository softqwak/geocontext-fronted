<script setup lang="ts">
import { onMounted, onBeforeUnmount, ref, watch } from 'vue';
import Map from 'ol/Map.js';
import View from 'ol/View.js';
import Feature from 'ol/Feature.js';
import Point from 'ol/geom/Point.js';
import LineString from 'ol/geom/LineString.js';
import Polygon from 'ol/geom/Polygon.js';
import VectorLayer from 'ol/layer/Vector.js';
import VectorSource from 'ol/source/Vector.js';
import { createEmpty, extend, isEmpty } from 'ol/extent.js';
import { fromLonLat } from 'ol/proj.js';
import { asArray } from 'ol/color.js';
import 'ol/ol.css';
import type { Shape } from './geo.ts';
import type { MapLayer } from './GeoMapView.vue';

const props = defineProps<{ layers: MapLayer[]; hidden: string[]; active: string[] }>();
const emit = defineEmits<{ select: [id: string, shape: Shape] }>();
const target = ref<HTMLElement>();
let map: Map | undefined;
const view = new View({ center: [0, 0], zoom: 2, multiWorld: false });
function fit() {
    if (!map) return;
    const extent = createEmpty();
    for (const layer of map.getLayers().getArray()) {
        if (layer instanceof VectorLayer) extend(extent, layer.getSource().getExtent());
    }
    if (!isEmpty(extent)) view.fit(extent, { padding: [24, 24, 24, 24], maxZoom: 16 });
}
function visibility() {
    for (const layer of map?.getLayers().getArray() ?? []) {
        const id = layer.get('id');
        layer.setVisible(!props.hidden.includes(id));
        layer.setOpacity(props.active.length && !props.active.includes(id) ? 0.16 : 1);
    }
}
function rebuild() {
    if (!map) return;
    map.getLayers().clear();
    for (const layer of [...props.layers].reverse()) {
        const color = layer.color ?? '#117258';
        const features = layer.shapes.map(shape => {
            const paths = shape.paths.map(path => path.map(p => fromLonLat(p)));
            const geometry = shape.kind === 'point' ? new Point(paths[0][0])
                : shape.kind === 'line' ? new LineString(paths[0]) : new Polygon(paths);
            return new Feature({ geometry, shape });
        });
        const vector = new VectorLayer({
            properties: { id: layer.id },
            source: new VectorSource({ features, wrapX: false }),
            style: { 'stroke-color': color, 'stroke-width': 3, 'fill-color': [...asArray(color).slice(0, 3), 0.2],
                'circle-radius': 7, 'circle-fill-color': color, 'circle-stroke-color': 'white', 'circle-stroke-width': 2 },
        });
        map.addLayer(vector);
    }
    visibility();
    fit();
}
onMounted(() => {
    map = new Map({ target: target.value, view, controls: [] });
    map.on('singleclick', event => map?.forEachFeatureAtPixel(event.pixel, (feature, layer) => {
        emit('select', layer.get('id'), feature.get('shape'));
        return true;
    }, { hitTolerance: 4 }));
    rebuild();
});
watch(() => props.layers, rebuild);
watch(() => [props.hidden, props.active], visibility, { deep: true });
onBeforeUnmount(() => map?.dispose());
function zoom(by: number) { view.adjustZoom(Math.log2(by)); }
defineExpose({ fit, zoom });
</script>

<template>
    <div ref="target" class="geo" tabindex="0" aria-label="Карта объектов" style="width: 100%; height: 360px" />
</template>
