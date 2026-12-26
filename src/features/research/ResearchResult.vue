<script setup lang="ts">
import { computed, onMounted, ref, shallowRef, watch } from 'vue';
import { NModal } from 'naive-ui';
import { ApiError } from '../../api/api.ts';
import { dateLabel } from '../../api/contract.ts';
import {
    confidencePercent, statementSourceFromReport,
    type ResearchApi, type ResearchReport, type StatementMaterialRef, type StatementResultSource,
} from '../../api/research-model.ts';
import AgentChip from '../../shared/AgentChip.vue';
import Icon from '../../shared/Icon.vue';
import GeoMapView, { type MapLayer } from '../map/GeoMapView.vue';
import { parseGeo } from '../map/geo.ts';
import StatementSourceCard from './StatementSourceCard.vue';
import { evidenceGeoKey, type EvidenceGeoState } from './statement-view.ts';

const props = defineProps<{
    api: ResearchApi;
    researchId: string;
    runId: string;
    active?: boolean;
}>();
const emit = defineEmits<{ expired: [] }>();

const loading = ref(true);
const error = ref('');
const report = shallowRef<ResearchReport>();
const sources = shallowRef<StatementResultSource[]>([]);
const resolvedRun = ref(props.runId);
const exportBusy = ref(false);
const exportError = ref('');
const mapOpen = ref(false);
const mapSourceKey = ref('');
const geoState = ref<Record<string, EvidenceGeoState>>({});
let request = 0;

const researchLink = computed(() => ({
    name: 'editor',
    params: { id: props.researchId },
    query: { tab: 'runs' },
}));
const statementLink = computed(() => ({
    name: 'resultStatement',
    params: { id: props.researchId, run: resolvedRun.value },
}));

async function runToken(): Promise<string> {
    if (props.runId.includes(':')) return props.runId;
    try {
        const list = await props.api.runs(props.researchId);
        const run = list.find(item => item.id === props.runId);
        if (run) return run.id + ':' + run.version;
    } catch { /* попробуем загрузить результат по исходной ссылке */ }
    return props.runId;
}

async function ensureEvidenceGeo(item: StatementMaterialRef) {
    if (item.kind !== 'geojson') return;
    const key = evidenceGeoKey(item);
    if (key in geoState.value) return;
    geoState.value = { ...geoState.value, [key]: { status: 'loading', shapes: [] } };
    try {
        const content = await props.api.materialContent({ id: item.material.id, version: item.material.version });
        const raw = content.geoJson !== null && content.geoJson !== undefined
            ? (typeof content.geoJson === 'string' ? content.geoJson : JSON.stringify(content.geoJson))
            : content.text;
        const shapes = raw ? parseGeo(raw).shapes : [];
        geoState.value = {
            ...geoState.value,
            [key]: { status: shapes.length ? 'loaded' : 'empty', shapes },
        };
    } catch (e) {
        geoState.value = { ...geoState.value, [key]: { status: 'error', shapes: [] } };
        if (e instanceof ApiError && e.status === 401) emit('expired');
    }
}
watch(sources, list => {
    for (const source of list) {
        for (const item of source.evidence) void ensureEvidenceGeo(item);
    }
}, { immediate: true });

function sourceKey(source: StatementResultSource) {
    return source.run.id + ':' + source.run.version + ':' + source.question.id + ':' + source.question.version;
}
function openSourceMap(source: StatementResultSource) {
    mapSourceKey.value = sourceKey(source);
    mapOpen.value = true;
}
function mapModalLayers(): MapLayer[] {
    const layers: MapLayer[] = [];
    for (const source of sources.value) {
        if (mapSourceKey.value && sourceKey(source) !== mapSourceKey.value) continue;
        for (const item of source.evidence) {
            if (item.kind !== 'geojson') continue;
            const state = geoState.value[evidenceGeoKey(item)];
            if (state?.status !== 'loaded') continue;
            layers.push({
                id: 'result-map:' + source.run.id + ':' + evidenceGeoKey(item),
                title: item.title + ', ред. ' + item.material.version,
                shapes: state.shapes,
                questionId: source.question.id,
            });
        }
    }
    return layers;
}

async function load() {
    const seq = ++request;
    loading.value = true;
    error.value = '';
    report.value = undefined;
    sources.value = [];
    resolvedRun.value = props.runId;
    geoState.value = {};
    mapOpen.value = false;
    exportError.value = '';
    try {
        const token = await runToken();
        if (seq !== request) return;
        resolvedRun.value = token;
        const loaded = await props.api.report(token);
        if (seq !== request) return;
        report.value = loaded;
        let list: StatementResultSource[] | undefined;
        try {
            const proposal = await props.api.statementProposalForResult(token);
            if (seq !== request) return;
            list = proposal.results;
        } catch { /* покажем ответы по данным отчёта */ }
        sources.value = list ?? loaded.answers.map(answer => statementSourceFromReport(loaded, answer));
    } catch (e) {
        if (seq !== request) return;
        if (e instanceof ApiError && e.status === 401) emit('expired');
        else if (e instanceof ApiError && e.status === 404) error.value = 'Результат запуска не найден или доступ к нему потерян.';
        else if (e instanceof ApiError && e.status === 409) error.value = 'Результат ещё не готов или запуск завершился ошибкой.';
        else error.value = 'Не удалось загрузить результат запуска. Проверьте подключение и повторите попытку.';
    } finally {
        if (seq === request) loading.value = false;
    }
}

async function download(format: 'json' | 'geojson') {
    if (!report.value || exportBusy.value) return;
    exportBusy.value = true;
    exportError.value = '';
    try {
        const data = await props.api.exportReport(resolvedRun.value, format);
        const type = format === 'json' ? 'application/json' : 'application/geo+json';
        const link = document.createElement('a');
        link.href = URL.createObjectURL(new Blob([JSON.stringify(data, null, 2)], { type }));
        link.download = 'result-' + (report.value.runId || 'run') + '.' + format;
        link.click();
        setTimeout(() => URL.revokeObjectURL(link.href), 30000);
    } catch (e) {
        if (e instanceof ApiError && e.status === 401) emit('expired');
        else exportError.value = 'Не удалось скачать результат. Повторите попытку.';
    } finally {
        exportBusy.value = false;
    }
}

watch(() => [props.researchId, props.runId] as const, () => { void load(); });
onMounted(load);
</script>

<template>
    <div class="research-statement research-result">
        <div class="research-statement__inner">
            <p v-if="loading" class="editor-state" role="status">Загрузка результата запуска</p>
            <div v-else-if="error" class="editor-state editor-state--error" role="alert">
                <Icon name="circle-alert" :size="20" />
                <strong>Результат недоступен</strong>
                <p>{{ error }}</p>
                <div class="actions">
                    <button type="button" class="small-btn" @click="load">Повторить</button>
                    <router-link :to="researchLink" class="small-btn">
                        <Icon name="research" :size="14" />К исследованию
                    </router-link>
                </div>
            </div>
            <template v-else-if="report">
                <div class="result-page__nav">
                    <router-link :to="researchLink" class="back-link">
                        <Icon name="chevron-left" :size="14" />К исследованию
                    </router-link>
                </div>
                <header class="result-hero">
                    <div class="result-hero__top">
                        <div class="result-hero__title">
                            <h1>Результат запуска</h1>
                            <p>
                                {{ report.researchTitle || 'Исследование' }}
                                <template v-if="report.runNumber">, запуск № {{ report.runNumber }}</template>
                            </p>
                        </div>
                        <div class="result-hero__actions">
                            <router-link :to="statementLink" class="small-btn small-btn--primary">
                                <Icon name="statement" :size="13" />Открыть утверждение
                            </router-link>
                            <button type="button" class="small-btn" :disabled="exportBusy" title="Скачать JSON"
                                @click="download('json')">
                                <Icon name="download" :size="13" />JSON
                            </button>
                            <button type="button" class="small-btn" :disabled="exportBusy" title="Скачать GeoJSON"
                                @click="download('geojson')">
                                <Icon name="map" :size="13" />GeoJSON
                            </button>
                        </div>
                    </div>
                    <div class="result-hero__meta">
                        <span class="status-pill success"><Icon name="circle-check" :size="12" />Готово</span>
                        <span>{{ dateLabel(report.createdAt) }}</span>
                        <span>Версия исследования {{ report.researchVersion }}</span>
                        <span>Отвечено {{ report.summary.answeredCount }} из {{ report.summary.questionCount }}</span>
                        <span>Уверенность {{ confidencePercent(report.summary.averageConfidence) }}%</span>
                        <span>Доказательств {{ report.summary.evidenceCount }}</span>
                        <AgentChip :agent="report.executor" :signature="report.signature" compact />
                    </div>
                    <small v-if="exportError" class="report-export-error" role="alert">{{ exportError }}</small>
                </header>

                <main class="statement-body">
                    <section class="statement-sources" aria-label="Ответы и основания результата">
                        <div class="statement-sources__head">
                            <div>
                                <h2>Ответы и основания <span class="count">{{ sources.length }}</span></h2>
                                <small>Проверьте ответ, выдержки и точные редакции источников, затем откройте утверждение.</small>
                            </div>
                        </div>
                        <p v-if="!sources.length" class="pulse-empty">В результате нет ответов.</p>
                        <StatementSourceCard v-for="(source, sourceIndex) in sources" :key="sourceKey(source)"
                            :source="source" :index="sourceIndex" :geo-state="geoState"
                            @open-source-map="openSourceMap" />
                    </section>
                </main>
            </template>
        </div>

        <n-modal v-model:show="mapOpen" preset="card" title="Геометрия из результата запуска" style="width:min(920px,96vw)">
            <div class="statement-map-modal">
                <p class="policy-note">
                    Слои загружены из точных редакций материалов-оснований. Пространственное пересечение или
                    вхождение в этом результате не рассчитывалось; пустая карта означает отсутствие геометрии в загруженных редакциях.
                </p>
                <GeoMapView v-if="mapModalLayers().length" :layers="mapModalLayers()" mode="full"
                    empty-text="В выбранных редакциях нет геометрии." />
                <p v-else class="pulse-empty">Нет загруженной геометрии для отображения.</p>
            </div>
        </n-modal>
    </div>
</template>
