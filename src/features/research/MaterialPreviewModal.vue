<script setup lang="ts">
import { computed, ref, shallowRef, watch } from 'vue';
import { NModal } from 'naive-ui';
import type { MaterialContent, MaterialVersion, ResearchApi } from '../../api/research-model.ts';
import { materialKindLabels } from '../../api/research-model.ts';
import { parseGeo, type Shape } from '../map/geo.ts';
import GeoMapView, { type MapLayer } from '../map/GeoMapView.vue';
import { defineAsyncComponent } from 'vue';
import AgentChip from '../../shared/AgentChip.vue';
import PolicyBadge from './PolicyBadge.vue';
import CopyableId from '../../shared/CopyableId.vue';
import { truncateDocumentText } from '../../shared/document-text.ts';

const PREVIEW_LIMIT = 6000;

const PdfViewer = defineAsyncComponent(() => import('./PdfViewer.vue'));
const props = defineProps<{ show: boolean; api: ResearchApi; material?: MaterialVersion | null }>();
const emit = defineEmits<{ 'update:show': [value: boolean]; expired: [] }>();

const loading = ref(false);
const error = ref('');
const content = shallowRef<MaterialContent>();
const shapes = shallowRef<Shape[]>([]);
let request = 0;
const previewText = computed(() => {
    const value = content.value?.text || '';
    return value ? truncateDocumentText(value, PREVIEW_LIMIT) : 'Текст материала пуст.';
});
const previewTruncated = computed(() => (content.value?.text || '').length > PREVIEW_LIMIT);

async function load() {
    const material = props.material;
    if (!material) return;
    const seq = ++request;
    loading.value = true;
    error.value = '';
    content.value = undefined;
    shapes.value = [];
    try {
        const loaded = await props.api.materialContent({ id: material.id, version: material.version });
        if (seq !== request) return;
        content.value = loaded;
        if (material.kind === 'geojson') {
            if (loaded.geoJson !== null && loaded.geoJson !== undefined) {
                shapes.value = parseGeo(typeof loaded.geoJson === 'string' ? loaded.geoJson : JSON.stringify(loaded.geoJson)).shapes;
            } else if (loaded.text) {
                shapes.value = parseGeo(loaded.text).shapes;
            }
        }
    } catch {
        if (seq === request) error.value = 'Не удалось загрузить содержимое материала.';
    } finally {
        if (seq === request) loading.value = false;
    }
}
watch(() => [props.show, props.material?.id, props.material?.version] as const, ([show]) => {
    if (show && props.material) void load();
}, { immediate: true });

function onShow(value: boolean) {
    emit('update:show', value);
}
function layerFor(material: MaterialVersion): MapLayer[] {
    return [{
        id: material.id + ':' + material.version,
        title: material.name,
        shapes: shapes.value,
    }];
}
</script>

<template>
    <n-modal :show="show" preset="card" :title="material ? 'Предпросмотр: ' + material.name : 'Предпросмотр материала'"
        style="width:min(880px,95vw)" @update:show="onShow">
        <div v-if="material" class="stack">
            <div class="material-preview-meta">
                <span>{{ materialKindLabels[material.kind] }}</span>
                <span>редакция {{ material.version }} из {{ material.latestVersion }}</span>
                <AgentChip :agent="material.author" :signature="material.signatures.at(-1)" compact />
                <PolicyBadge :policy="material.policy" :rights="material.rights" :status="material.status" compact />
            </div>
            <div class="material-preview-meta">
                <small v-if="material.etag">ETag <CopyableId :value="material.etag" label="ETag материала" compact /></small>
                <small v-if="material.previous">Предыдущая редакция
                    <CopyableId :value="material.previous.id + ':' + material.previous.version"
                        label="Предыдущая редакция материала" compact /></small>
                <small v-if="material.derivedFrom">Производный от
                    <CopyableId :value="material.derivedFrom.id + ':' + material.derivedFrom.version"
                        label="Исходный материал" compact /></small>
            </div>
            <p v-if="loading" role="status">Загрузка содержимого</p>
            <p v-else-if="error" role="alert">{{ error }} <button type="button" @click="load">Повторить</button></p>
            <template v-else-if="content">
                <GeoMapView v-if="material.kind === 'geojson'" :layers="layerFor(material)" mode="full"
                    :empty-text="'В слое нет геометрии.'" />
                <PdfViewer v-else-if="content.mediaType === 'application/pdf'" :key="material.id + ':' + material.version"
                        :url="'/api/v2/materials/' + encodeURIComponent(material.id) + '/' + encodeURIComponent(material.version) + '/pdf'" />
                    <template v-else>
                        <pre class="original material-preview-text">{{ previewText }}</pre>
                        <small v-if="previewTruncated" class="meta">
                            Показан фрагмент документа. Полный текст откроется на странице материала.
                        </small>
                    </template>
                <small v-if="material.sha256">SHA-256 <CopyableId :value="material.sha256" label="SHA-256 материала" compact /></small>
            </template>
        </div>
    </n-modal>
</template>
