<script setup lang="ts">
import { computed, defineAsyncComponent, onMounted, onUnmounted, ref, shallowRef } from 'vue';
import { useRouter } from 'vue-router';
import type { Material, ReportDefinition, VersionRef } from '../../api/contract.ts';
import { dateLabel, indexLabels } from '../../api/contract.ts';
import { ApiError, type GeoContextApi } from '../../api/api.ts';
import SchemaReport from '../../features/research/schema/SchemaReport.vue';
import GeoMap from '../../features/map/GeoMap.vue';
import DocumentContent from '../../shared/DocumentContent.vue';
import CopyableId from '../../shared/CopyableId.vue';
import Icon from '../../shared/Icon.vue';
import { useRememberedScroll } from '../../shared/page-state.ts';
import ExportButtons from '../../features/research/ExportButtons.vue';

const PdfViewer = defineAsyncComponent(() => import('../../features/research/PdfViewer.vue'));
const props = defineProps<{ api: GeoContextApi; run?: string; source?: VersionRef; geo?: boolean }>();
const emit = defineEmits<{ expired: []; event: [text: string, failed: boolean] }>();
const router = useRouter();

const report = shallowRef<ReportDefinition>();
const documentEl = ref<HTMLElement>();
useRememberedScroll('document:' + (props.source
    ? props.source.id + ':' + props.source.version
    : 'report:' + (props.run ?? '')), documentEl);
const material = shallowRef<Material>();
const versions = shallowRef<Material[]>([]);
const text = ref<string>();
const pdfUrl = ref('');
const loading = ref(true);
const failed = ref(false);
const copied = ref(false);
let copyTimer: ReturnType<typeof setTimeout> | undefined;
let sequence = 0;

const latestVersion = computed(() => Math.max(
    material.value?.key.version ?? 0,
    ...versions.value.map(item => item.key.version),
));
const isGeo = computed(() => material.value?.kind === 'geojson' || props.geo === true);
const kindLabel = computed(() => {
    if (isGeo.value) return 'GeoJSON';
    if (material.value?.mediaType === 'application/pdf') return 'PDF';
    return 'Документ';
});
const orderedVersions = computed(() => [...versions.value].sort((a, b) => b.key.version - a.key.version));

async function load() {
    const current = ++sequence;
    failed.value = false;
    loading.value = true;
    pdfUrl.value = '';
    try {
        if (props.source) {
            const ref = props.source;
            const loaded = await props.api.material(ref);
            const list = await props.api.versions(ref.id).catch(() => [] as Material[]);
            if (current !== sequence) return;
            material.value = loaded;
            versions.value = list;
            if (loaded.mediaType === 'application/pdf') {
                pdfUrl.value = '/api/v1/materials/' + encodeURIComponent(ref.id) + '/' +
                    encodeURIComponent(String(ref.version)) + '/content';
                text.value = undefined;
            } else {
                const original = await props.api.original(ref);
                if (current !== sequence) return;
                text.value = original;
            }
        } else if (props.run) {
            const loadedReport = await props.api.report(props.run);
            if (current !== sequence) return;
            report.value = loadedReport;
        }
    } catch (e) {
        if (current !== sequence) return;
        if (e instanceof ApiError && e.status === 401) emit('expired');
        failed.value = true;
        emit('event', 'Не удалось прочитать документ или результат запуска', true);
    } finally {
        if (current === sequence) loading.value = false;
    }
}

function openVersion(event: Event) {
    if (!material.value || !props.source) return;
    const version = Number((event.target as HTMLSelectElement).value);
    if (!Number.isFinite(version) || version === material.value.key.version) return;
    void router.push({ name: 'document', params: { id: props.source.id, version } });
}

async function copyText() {
    const value = text.value ?? '';
    if (!value) return;
    try {
        if (navigator.clipboard?.writeText) {
            await navigator.clipboard.writeText(value);
        } else {
            const area = document.createElement('textarea');
            area.value = value;
            area.style.position = 'fixed';
            area.style.opacity = '0';
            document.body.appendChild(area);
            area.select();
            document.execCommand('copy');
            area.remove();
        }
        copied.value = true;
        clearTimeout(copyTimer);
        copyTimer = setTimeout(() => { copied.value = false; }, 1600);
    } catch { /* Копирование недоступно в этом браузере. */ }
}

async function download() {
    if (!props.source || !material.value) return;
    try {
        const blob = await props.api.originalBlob(props.source);
        const link = document.createElement('a');
        link.href = URL.createObjectURL(blob);
        link.download = material.value.name;
        link.click();
        setTimeout(() => URL.revokeObjectURL(link.href), 1000);
    } catch {
        emit('event', 'Не удалось скачать оригинал документа', true);
    }
}

onMounted(load);
onUnmounted(() => clearTimeout(copyTimer));
</script>

<template>
    <div ref="documentEl" class="material-page document-page">
        <div class="material-page__inner">
            <template v-if="!source && run">
                <header class="result-page__head">
                    <div class="result-page__nav">
                        <router-link to="/research" class="back-link">
                            <Icon name="chevron-left" :size="14" />К исследованиям
                        </router-link>
                    </div>
                    <div class="result-page__title-row">
                        <h1>{{ report?.title || 'Результат запуска' }}</h1>
                        <div v-if="report" class="result-page__actions">
                            <ExportButtons :api="api" :id="report.runId" />
                        </div>
                    </div>
                </header>
                <p v-if="loading" class="editor-state" role="status">Загрузка результата</p>
                <div v-else-if="failed" class="editor-state editor-state--error" role="alert">
                    <Icon name="circle-alert" :size="20" />
                    <strong>Результат недоступен</strong>
                    <p>Не удалось загрузить результат запуска. Проверьте подключение и повторите попытку.</p>
                    <div class="actions">
                        <button type="button" class="small-btn" @click="load">Повторить</button>
                        <router-link to="/research" class="small-btn">К исследованиям</router-link>
                    </div>
                </div>
                <section v-else-if="report" class="material-page__content">
                    <SchemaReport :api="api" :report="report" :export-buttons="false" />
                </section>
            </template>

            <template v-else>
                <p v-if="loading && !material" class="editor-state" role="status">Загрузка документа</p>
                <div v-else-if="failed && !material" class="editor-state editor-state--error" role="alert">
                    <Icon name="circle-alert" :size="20" />
                    <strong>Документ недоступен</strong>
                    <p>Не удалось прочитать документ. Проверьте подключение и повторите попытку.</p>
                    <div class="actions">
                        <button type="button" class="small-btn" @click="load">Повторить</button>
                        <router-link to="/library" class="small-btn">Библиотека</router-link>
                    </div>
                </div>

                <template v-else-if="material">
                    <header class="material-page__header">
                        <div class="material-page__top">
                            <router-link to="/library" class="back-link">
                                <Icon name="chevron-left" :size="14" />Библиотека
                            </router-link>
                            <div class="material-page__actions">
                                <label v-if="orderedVersions.length > 1" class="document-page__version">
                                    <span class="meta">Редакция</span>
                                    <select :value="material.key.version" aria-label="Редакция документа"
                                        @change="openVersion">
                                        <option v-for="item in orderedVersions" :key="item.key.version"
                                            :value="item.key.version">
                                            {{ item.key.version }}{{ item.key.version === latestVersion ? ' (текущая)' : '' }}
                                        </option>
                                    </select>
                                </label>
                                <button v-if="text !== undefined" type="button" class="small-btn" @click="copyText">
                                    <Icon :name="copied ? 'check' : 'copy'" :size="13" />
                                    {{ copied ? 'Скопировано' : 'Копировать' }}
                                </button>
                                <button type="button" class="small-btn" @click="download">
                                    <Icon name="download" :size="13" />Скачать
                                </button>
                                <button type="button" class="small-btn" :disabled="loading" @click="load">
                                    <Icon name="refresh-cw" :size="13" />Обновить
                                </button>
                            </div>
                        </div>

                        <div class="material-page__kind">
                            <span class="material-page__type">
                                <Icon :name="isGeo ? 'map' : 'file-text'" :size="14" />{{ kindLabel }}
                            </span>
                            <span class="edition-badge">
                                редакция {{ material.key.version }} из {{ latestVersion }}
                            </span>
                            <span class="edition-badge" :class="'index-' + material.indexStatus">
                                {{ indexLabels[material.indexStatus] }}
                            </span>
                            <span class="edition-badge">{{ dateLabel(material.createdAt) }}</span>
                        </div>

                        <h1>{{ material.name }}</h1>

                        <div class="material-page__attribution">
                            <span class="meta">Формат: {{ material.mediaType || 'текстовый документ' }}</span>
                            <span v-if="material.indexStatus === 'indexed'" class="meta">Документ доступен для поиска по библиотеке</span>
                        </div>
                    </header>

                    <section class="material-page__content document-page__content" aria-label="Содержимое документа">
                        <template v-if="isGeo">
                            <GeoMap :api="api" :refs="[source!]" />
                            <details v-if="text" class="material-page__raw">
                                <summary>Исходные данные GeoJSON</summary>
                                <pre>{{ text }}</pre>
                            </details>
                        </template>
                        <PdfViewer v-else-if="pdfUrl" :key="pdfUrl" :url="pdfUrl" />
                        <DocumentContent v-else :text="text ?? ''" :media-type="material.mediaType"
                            :name="material.name" />
                    </section>

                    <details class="material-page__technical">
                        <summary>Технические сведения</summary>
                        <dl>
                            <dt>ID документа</dt>
                            <dd><CopyableId :value="material.key.id" label="ID документа" compact /></dd>
                            <dt>Редакция</dt>
                            <dd>{{ material.key.version }} из {{ latestVersion }}</dd>
                            <dt>Формат</dt>
                            <dd>{{ material.mediaType || 'text/plain' }}</dd>
                            <dt>Статус индексации</dt>
                            <dd>{{ indexLabels[material.indexStatus] }}</dd>
                            <dt>Создан</dt>
                            <dd>{{ dateLabel(material.createdAt) }}</dd>
                            <template v-if="text !== undefined">
                                <dt>Объём текста</dt>
                                <dd>{{ text.length }} знаков</dd>
                            </template>
                        </dl>
                    </details>
                </template>
            </template>
        </div>
    </div>
</template>
