<script setup lang="ts">
import { computed, ref, shallowRef, watch } from 'vue';
import { ApiError } from '../../api/api.ts';
import { dateLabel } from '../../api/contract.ts';
import {
    indexStatusLabels, materialKindLabels, versionLabel,
    type MaterialContent, type MaterialVersion, type ResearchApi,
} from '../../api/research-model.ts';
import { parseGeo, type Shape } from '../map/geo.ts';
import GeoMapView, { type MapLayer } from '../map/GeoMapView.vue';
import AuthorChip from './AuthorChip.vue';
import PolicyBadge from './PolicyBadge.vue';
import Icon from '../../shared/Icon.vue';

const props = defineProps<{
    api: ResearchApi;
    id: string;
    version: string | number;
    active?: boolean;
}>();
const emit = defineEmits<{ expired: []; loaded: [name: string] }>();

const loading = ref(true);
const error = ref('');
const material = shallowRef<MaterialVersion>();
const content = shallowRef<MaterialContent>();
const shapes = shallowRef<Shape[]>([]);
let request = 0;

const layers = computed<MapLayer[]>(() => {
    if (!material.value) return [];
    return [{
        id: 'material:' + material.value.id + ':' + material.value.version,
        title: material.value.name + ', ред. ' + material.value.version,
        shapes: shapes.value,
    }];
});
const hasGeoText = computed(() => {
    if (!content.value) return '';
    if (content.value.geoJson !== null && content.value.geoJson !== undefined) {
        return typeof content.value.geoJson === 'string' ? content.value.geoJson : JSON.stringify(content.value.geoJson, null, 2);
    }
    return content.value.text ?? '';
});
const signature = computed(() => material.value?.signatures.at(-1));

async function load() {
    const seq = ++request;
    loading.value = true;
    error.value = '';
    material.value = undefined;
    content.value = undefined;
    shapes.value = [];
    try {
        const ref = { id: props.id, version: props.version || 1 };
        if (!ref.version) throw new ApiError(404, 'not_found');
        const [loadedMaterial, loadedContent] = await Promise.all([
            props.api.material(ref),
            props.api.materialContent(ref),
        ]);
        if (seq !== request) return;
        material.value = loadedMaterial;
        content.value = loadedContent;
        emit('loaded', loadedMaterial.name);
        if (loadedMaterial.kind === 'geojson') {
            const raw = loadedContent.geoJson !== null && loadedContent.geoJson !== undefined
                ? (typeof loadedContent.geoJson === 'string' ? loadedContent.geoJson : JSON.stringify(loadedContent.geoJson))
                : loadedContent.text;
            shapes.value = raw ? parseGeo(raw).shapes : [];
        }
    } catch (e) {
        if (seq !== request) return;
        if (e instanceof ApiError && e.status === 401) emit('expired');
        else if (e instanceof ApiError && e.status === 404) error.value = 'Материал или указанная редакция не найдены.';
        else error.value = 'Не удалось загрузить материал. Проверьте подключение и повторите попытку.';
    } finally {
        if (seq === request) loading.value = false;
    }
}

watch(() => [props.id, props.version] as const, () => { void load(); }, { immediate: true });
</script>

<template>
    <div class="material-page">
        <div class="material-page__inner">
            <p v-if="loading" class="editor-state" role="status">Загрузка материала</p>
            <div v-else-if="error" class="editor-state editor-state--error" role="alert">
                <Icon name="circle-alert" :size="20" />
                <strong>Материал недоступен</strong>
                <p>{{ error }}</p>
                <div class="actions">
                    <button type="button" class="small-btn" @click="load">Повторить</button>
                    <router-link to="/library" class="small-btn">Библиотека</router-link>
                </div>
            </div>

            <template v-else-if="material && content">
                <header class="material-page__header">
                    <div class="material-page__top">
                        <router-link to="/library" class="back-link">
                            <Icon name="chevron-left" :size="14" />Библиотека
                        </router-link>
                        <div class="material-page__actions">
                            <button type="button" class="small-btn" @click="load">
                                <Icon name="refresh-cw" :size="13" />Обновить
                            </button>
                        </div>
                    </div>

                    <div class="material-page__kind">
                        <span class="material-page__type">
                            <Icon :name="material.kind === 'geojson' ? 'map' : 'file-text'" :size="14" />
                            {{ materialKindLabels[material.kind] }}
                        </span>
                        <span class="edition-badge">редакция {{ versionLabel(material.version) }} из {{ versionLabel(material.latestVersion) }}</span>
                        <span v-if="material.indexStatus" class="edition-badge" :class="'index-' + material.indexStatus">
                            {{ indexStatusLabels[material.indexStatus] }}
                        </span>
                        <span class="edition-badge">{{ dateLabel(material.createdAt) }}</span>
                    </div>

                    <h1>{{ material.name }}</h1>

                    <div class="material-page__attribution">
                        <AuthorChip :agent="material.author" :signature="signature" compact />
                        <PolicyBadge :policy="material.policy" :rights="material.rights" :status="material.status" compact />
                        <span v-if="signature && !signature.verified" class="status-pill error">Подпись не проверена</span>
                        <small v-if="material.excerpt" class="material-page__excerpt">{{ material.excerpt }}</small>
                    </div>
                </header>

                <section class="material-page__content" aria-label="Содержимое материала">
                    <template v-if="material.kind === 'geojson'">
                        <GeoMapView :layers="layers" mode="full"
                            :empty-text="'В этой редакции нет геометрии.'" />
                        <details v-if="hasGeoText" class="material-page__raw">
                            <summary>Исходные данные GeoJSON</summary>
                            <pre>{{ hasGeoText }}</pre>
                        </details>
                    </template>
                    <pre v-else class="material-page__text">{{ content.text || 'Текст материала пуст.' }}</pre>
                </section>

                <details class="material-page__technical">
                    <summary>Технические сведения и версии</summary>
                    <dl>
                        <dt>ID материала</dt>
                        <dd><code class="identifier">{{ material.id }}</code></dd>
                        <dt>Редакция</dt>
                        <dd>{{ versionLabel(material.version) }} из {{ versionLabel(material.latestVersion) }}</dd>
                        <template v-if="material.etag">
                            <dt>ETag</dt>
                            <dd><code class="identifier">{{ material.etag }}</code></dd>
                        </template>
                        <template v-if="material.previous">
                            <dt>Предыдущая редакция</dt>
                            <dd>{{ material.previous.id }}, редакция {{ versionLabel(material.previous.version) }}</dd>
                        </template>
                        <template v-if="material.derivedFrom">
                            <dt>Производный от</dt>
                            <dd>{{ material.derivedFrom.id }}, редакция {{ versionLabel(material.derivedFrom.version) }}</dd>
                        </template>
                        <template v-if="material.sha256">
                            <dt>SHA-256</dt>
                            <dd><code class="identifier">{{ material.sha256 }}</code></dd>
                        </template>
                    </dl>
                </details>
            </template>
        </div>
    </div>
</template>
