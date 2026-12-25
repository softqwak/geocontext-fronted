<script setup lang="ts">
import { computed, onMounted, ref, watch } from 'vue';
import { useRouter } from 'vue-router';
import { NModal } from 'naive-ui';
import { ApiError } from '../../api/api.ts';
import { dateLabel } from '../../api/contract.ts';
import {
    agentFromDid, agentOf, answerStatusLabels, confidenceLabel, confidencePercent, confidenceTone,
    fullPermissions, policyLabel, rightLabels, statementResultKeyId,
    type AgentRef, type Permissions, type ResearchApi, type Statement,
    type StatementFreshnessReason, type StatementMaterialRef, type StatementProposal,
    type StatementResultCandidate, type StatementResultKey, type StatementResultSource,
    type StatementSnapshot,
} from '../../api/research-model.ts';
import AuthorChip from './AuthorChip.vue';
import PolicyBadge from './PolicyBadge.vue';
import GeoMapView, { type MapLayer } from '../map/GeoMapView.vue';
import { parseGeo, type Shape } from '../map/geo.ts';
import Icon from '../../shared/Icon.vue';

const props = defineProps<{
    api: ResearchApi;
    researchId: string;
    runId?: string;
    statementId?: string;
    version?: string | number;
    active?: boolean;
}>();
const emit = defineEmits<{ expired: []; saved: [id: string, version: string | number] }>();
const router = useRouter();

const loading = ref(true);
const error = ref('');
const proposal = ref<StatementProposal>();
const snapshot = ref<StatementSnapshot>();
const candidates = ref<StatementResultCandidate[]>([]);
const candidatesOpen = ref(false);
const candidatesLoading = ref(false);
const candidatesError = ref('');
const selectedKeys = ref<Record<string, StatementResultKey>>({});
const composeBusy = ref(false);
const composeError = ref('');
const accepting = ref(false);
const acceptError = ref('');
const exportBusy = ref(false);
const exportError = ref('');
const policyPermissions = ref<Permissions>(fullPermissions());
const exportOpen = ref(false);
const exportFormat = ref<'json' | 'geojson'>('json');
const mapOpen = ref(false);
const mapSourceKey = ref('');
type GeoState = { status: 'loading' | 'loaded' | 'empty' | 'error'; shapes: Shape[] };
const geoState = ref<Record<string, GeoState>>({});
let request = 0;

const statement = computed(() => snapshot.value?.data);
const results = computed<StatementResultSource[]>(() => statement.value?.results ?? proposal.value?.results ?? []);
const isProposal = computed(() => !!proposal.value && !snapshot.value);
const outdated = computed(() => !!snapshot.value?.freshness.outdated);
const selectedCount = computed(() => Object.keys(selectedKeys.value).length);
const sourceResearchCount = computed(() => new Set(results.value.map(source => source.research.id)).size);
const sourceMaterialCount = computed(() => results.value.reduce((sum, source) => sum + source.evidence.length, 0));
const distinctEditionCount = computed(() => {
    const keys = new Set<string>();
    for (const source of results.value) {
        for (const item of source.evidence) keys.add(item.material.id + ':' + item.material.version);
    }
    return keys.size;
});
const signedStatement = computed(() => !!snapshot.value);
const decisionTitle = computed(() => {
    if (snapshot.value) return 'Подписанное утверждение';
    if (proposal.value?.basedOn) return 'Предложение обновления утверждения';
    return 'Предложение утверждения';
});
const decisionNote = computed(() => {
    if (snapshot.value) {
        return 'Утверждение подписано и зафиксировано. Новая редакция возможна только через отдельное предложение.';
    }
    return 'Это предложение, а не утверждение. Проверьте ответ, выдержки и точные редакции источников, затем примите решение о подписании.';
});
const exportItems = computed(() => [
    { label: 'Содержание утверждения', detail: 'Текст вывода и заголовок' },
    { label: 'Основание', detail: results.value.length + ' результатов, вопросы, запуски и подписи' },
    { label: 'Цитаты и ссылки', detail: 'Выдержки из ' + sourceMaterialCount.value + ' фрагментов и ссылки на исследования' },
    { label: 'Геометрия', detail: 'Пространственные объекты из материалов-оснований, если они есть' },
]);
const policyConsequences = computed(() => {
    const permissions = policyPermissions.value;
    const items: string[] = [
        'Текущий агент подпишет утверждение и зафиксирует выбранную политику. В основании сохранятся ' + results.value.length + ' результатов из ' + sourceResearchCount.value + ' исследований.',
        'Исходные исследования и материалы не копируются и сохраняют собственные политики и подписи.',
        'После подписания содержание и политику нельзя изменить - только предложить новую версию.',
    ];
    if (permissions.view) items.push('Получатели смогут открыть содержание утверждения и проверить его основание.');
    else items.push('Получатели не смогут открыть содержание утверждения.');
    if (permissions.use) items.push('Утверждение можно будет использовать как контекст других исследований.');
    if (permissions.derive) items.push('Разрешено создавать производные утверждения.');
    if (permissions.supplement) items.push('Разрешено дополнять утверждение и выпускать новые версии.');
    return items;
});

function evidenceGeoKey(item: StatementMaterialRef) {
    return item.material.id + ':' + item.material.version;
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
watch(results, list => {
    for (const source of list) {
        for (const item of source.evidence) void ensureEvidenceGeo(item);
    }
}, { immediate: true });

function evidenceMapLayers(item: StatementMaterialRef): MapLayer[] {
    const state = geoState.value[evidenceGeoKey(item)];
    if (!state || state.status !== 'loaded') return [];
    return [{
        id: 'evidence:' + evidenceGeoKey(item),
        title: item.title + ', ред. ' + item.material.version,
        shapes: state.shapes,
    }];
}
function sourceHasGeo(source: StatementResultSource) {
    return source.evidence.some(item => item.kind === 'geojson');
}
function mapModalLayers(): MapLayer[] {
    const layers: MapLayer[] = [];
    for (const source of results.value) {
        if (mapSourceKey.value && sourceKey(source) !== mapSourceKey.value) continue;
        for (const item of source.evidence) {
            if (item.kind !== 'geojson') continue;
            const state = geoState.value[evidenceGeoKey(item)];
            if (state?.status !== 'loaded') continue;
            layers.push({
                id: 'map:' + source.run.id + ':' + evidenceGeoKey(item),
                title: item.title + ', ред. ' + item.material.version,
                shapes: state.shapes,
                questionId: source.question.id,
            });
        }
    }
    return layers;
}
function openSourceMap(source: StatementResultSource) {
    mapSourceKey.value = sourceKey(source);
    mapOpen.value = true;
}
function uniqueEditions(source: StatementResultSource) {
    return new Set(source.evidence.map(item => item.material.id + ':' + item.material.version)).size;
}
function verificationNotes(source: StatementResultSource) {
    const notes: string[] = [];
    if (!source.answer.trim()) notes.push('Содержательный ответ не получен: проверьте основание или пересоберите запуск.');
    if (!source.evidence.length) notes.push('Нет подтверждающих фрагментов: вывод нельзя проверить по источникам.');
    if (source.status === 'partial') notes.push('Ответ неполный: часть вопроса осталась без подтверждения.');
    if (source.status === 'insufficient_data') notes.push('Недостаточно данных для вывода: просмотрите доступные материалы и пробелы.');
    if (source.status === 'no_answer' || source.status === 'failed') notes.push('Запуск не дал пригодного ответа: основание нужно проверить вручную.');
    if (confidenceTone(source.confidence) === 'low') notes.push('Низкая уверенность: процент не заменяет проверку выдержек и редакций.');
    return notes;
}
function openExport(format: 'json' | 'geojson') {
    exportFormat.value = format;
    exportError.value = '';
    exportOpen.value = true;
}
async function confirmExport() {
    if (exportBusy.value) return;
    exportOpen.value = false;
    await download(exportFormat.value);
}

async function load() {
    const seq = ++request;
    loading.value = true;
    error.value = '';
    proposal.value = undefined;
    snapshot.value = undefined;
    geoState.value = {};
    mapOpen.value = false;
    exportOpen.value = false;
    acceptError.value = '';
    composeError.value = '';
    exportError.value = '';
    try {
        if (props.statementId) {
            const result = await props.api.statement(
                props.version ? { id: props.statementId, version: props.version } : props.statementId,
            );
            if (seq !== request) return;
            snapshot.value = result;
        } else if (props.runId) {
            const runId = props.runId.split(':')[0];
            let existing: Statement | undefined;
            try {
                const list = await props.api.statements();
                existing = list.find(item => item.results.some(source => source.run.id === runId));
            } catch (e) {
                if (e instanceof ApiError && e.status === 401) { emit('expired'); return; }
            }
            if (seq !== request) return;
            if (existing) {
                snapshot.value = await props.api.statement({ id: existing.id, version: existing.version });
            } else {
                const next = await props.api.statementProposalForResult(props.runId);
                if (seq !== request) return;
                proposal.value = next;
                setSelection(next.sourceKeys);
            }
        } else {
            error.value = 'Не указано утверждение или результат запуска.';
        }
    } catch (e) {
        if (seq !== request) return;
        if (e instanceof ApiError && e.status === 401) emit('expired');
        else if (e instanceof ApiError && e.status === 404) error.value = 'Утверждение не найдено или доступ к нему потерян.';
        else if (e instanceof ApiError && e.status === 409) error.value = 'Результат ещё не готов или запуск завершился ошибкой.';
        else error.value = 'Не удалось загрузить утверждение.';
    } finally {
        if (seq === request) loading.value = false;
    }
}

async function loadCandidates() {
    if (candidatesLoading.value) return;
    candidatesLoading.value = true;
    candidatesError.value = '';
    try {
        candidates.value = await props.api.statementCandidates();
    } catch (e) {
        if (e instanceof ApiError && e.status === 401) emit('expired');
        else candidatesError.value = 'Не удалось загрузить доступные результаты.';
    } finally {
        candidatesLoading.value = false;
    }
}

function setSelection(keys: StatementResultKey[]) {
    const next: Record<string, StatementResultKey> = {};
    for (const key of keys) {
        next[statementResultKeyId(key)] = {
            run: { ...key.run },
            question: { ...key.question },
        };
    }
    selectedKeys.value = next;
}

function toggleCandidate(candidate: StatementResultCandidate) {
    const next = { ...selectedKeys.value };
    if (next[candidate.key]) delete next[candidate.key];
    else next[candidate.key] = {
        run: { ...candidate.resultKey.run },
        question: { ...candidate.resultKey.question },
    };
    selectedKeys.value = next;
    composeError.value = '';
}

function keysOfSources(sources: StatementResultSource[]): StatementResultKey[] {
    return sources.map(source => ({
        run: { id: source.run.id, version: source.run.version },
        question: { id: source.question.id, version: source.question.version },
    }));
}

async function openCompose() {
    setSelection(proposal.value?.sourceKeys ?? keysOfSources(results.value));
    candidatesOpen.value = true;
    await loadCandidates();
}

async function openUpdate() {
    await loadCandidates();
    const sorted = [...candidates.value].sort((a, b) =>
        b.source.result.createdAt.localeCompare(a.source.result.createdAt)
        || b.source.run.number - a.source.run.number);
    const latestByResearch = new Map<string, StatementResultCandidate>();
    for (const candidate of sorted) {
        if (!latestByResearch.has(candidate.source.research.id)) {
            latestByResearch.set(candidate.source.research.id, candidate);
        }
    }
    const researchIds = new Set(results.value.map(source => source.research.id));
    const keys: StatementResultKey[] = [];
    for (const researchId of researchIds) {
        const found = latestByResearch.get(researchId);
        if (found) keys.push(found.resultKey);
    }
    if (keys.length) setSelection(keys);
    else setSelection(keysOfSources(results.value));
    composeError.value = '';
    candidatesOpen.value = true;
}

async function applySelection() {
    if (composeBusy.value) return;
    const keys = Object.values(selectedKeys.value);
    if (!keys.length) {
        composeError.value = 'Выберите хотя бы один результат.';
        return;
    }
    composeBusy.value = true;
    composeError.value = '';
    try {
        const basedOn = snapshot.value
            ? { id: snapshot.value.data.id, version: snapshot.value.data.version }
            : proposal.value?.basedOn ?? null;
        const next = await props.api.proposeStatement({ results: keys, basedOn });
        proposal.value = next;
        snapshot.value = undefined;
        candidatesOpen.value = false;
        if (!basedOn) policyPermissions.value = fullPermissions();
    } catch (e) {
        if (e instanceof ApiError && e.status === 401) emit('expired');
        else composeError.value = 'Не удалось сформировать предложение по выбранным результатам.';
    } finally {
        composeBusy.value = false;
    }
}

function togglePolicyRight(key: string, value: boolean) {
    policyPermissions.value = { ...policyPermissions.value, [key]: value };
}

async function accept() {
    if (!proposal.value || accepting.value) return;
    accepting.value = true;
    acceptError.value = '';
    try {
        const draft = proposal.value.basedOn ? undefined : { permissions: { ...policyPermissions.value } };
        const result = await props.api.acceptStatementProposal(proposal.value, draft);
        snapshot.value = result;
        proposal.value = undefined;
        emit('saved', result.data.id, result.data.version);
    } catch (e) {
        if (e instanceof ApiError && e.status === 401) emit('expired');
        else if (e instanceof ApiError && e.status === 403) acceptError.value = 'Политика запрещает принять это утверждение.';
        else acceptError.value = 'Не удалось подписать утверждение. Повторите попытку.';
    } finally {
        accepting.value = false;
    }
}

async function download(format: 'json' | 'geojson') {
    if (!snapshot.value || exportBusy.value) return;
    exportBusy.value = true;
    exportError.value = '';
    try {
        const data = await props.api.exportStatement(
            { id: snapshot.value.data.id, version: snapshot.value.data.version },
            format,
        );
        const type = format === 'json' ? 'application/json' : 'application/geo+json';
        const link = document.createElement('a');
        link.href = URL.createObjectURL(new Blob([JSON.stringify(data, null, 2)], { type }));
        link.download = 'statement-' + snapshot.value.data.id + '.' + format;
        link.click();
        setTimeout(() => URL.revokeObjectURL(link.href), 30000);
    } catch (e) {
        if (e instanceof ApiError && e.status === 401) emit('expired');
        else exportError.value = 'Выгрузка не удалась. Повторите попытку.';
    } finally {
        exportBusy.value = false;
    }
}

function evidenceKey(item: StatementMaterialRef) {
    return item.material.id + ':' + item.material.version;
}

function openEvidence(item: StatementMaterialRef) {
    void router.push({ name: 'material', params: { id: item.material.id, version: item.material.version } });
}

function sourceKey(source: StatementResultSource) {
    return source.run.id + ':' + source.run.version + ':' + source.question.id + ':' + source.question.version;
}
function sourceAgent(source: StatementResultSource): AgentRef {
    return source.run.executor ?? source.result.executor;
}
function messageRoleLabel(role: string) {
    if (role === 'system') return 'Системный промпт';
    if (role === 'user') return 'Запрос пользователя';
    if (role === 'assistant') return 'Ответ модели';
    return role || 'Сообщение';
}
function modelTotalTokens(model: NonNullable<StatementResultSource['model']>) {
    return model.usage.totalTokens || model.usage.promptTokens + model.usage.completionTokens;
}
function modelLatency(model: NonNullable<StatementResultSource['model']>) {
    const value = model.latencyMs?.total;
    if (typeof value !== 'number') return '';
    return value >= 1000 ? (value / 1000).toFixed(1).replace('.', ',') + ' с' : value + ' мс';
}
function outdatedReasonKey(reason: StatementFreshnessReason, index: number) {
    return reason.code + ':' + reason.research.id + ':' + index;
}

watch(() => [props.researchId, props.runId, props.statementId, props.version] as const, () => { void load(); });
watch(() => props.active, active => {
    if (active && !loading.value) void load();
});
onMounted(load);
</script>

<template>
    <div class="research-statement">
        <div class="research-statement__inner">
            <p v-if="loading" class="editor-state" role="status">Загрузка утверждения</p>
            <div v-else-if="error" class="editor-state editor-state--error" role="alert">
                <Icon name="circle-alert" :size="20" />
                <strong>Утверждение недоступно</strong>
                <p>{{ error }}</p>
                <button type="button" class="small-btn" @click="load">Повторить</button>
            </div>
            <template v-else-if="statement || proposal">
                <header class="statement-header">
                    <div class="statement-header__top">
                        <div class="statement-header__meta">
                            <span class="status-pill" :class="isProposal ? 'draft' : 'success'">
                                <Icon :name="isProposal ? 'edit' : 'circle-check'" :size="12" />
                                {{ decisionTitle }}
                            </span>
                            <span v-if="statement">Версия {{ statement.version }}</span>
                            <span v-if="proposal?.basedOn">На основе версии {{ proposal.basedOn.version }}</span>
                        </div>
                        <template v-if="statement">
                            <div class="report-header__actions">
                                <button type="button" class="small-btn" :disabled="exportBusy" @click="openExport('json')">
                                    <Icon name="upload" :size="13" />Скачать JSON
                                </button>
                                <button type="button" class="small-btn" :disabled="exportBusy" @click="openExport('geojson')">
                                    <Icon name="map" :size="13" />Скачать GeoJSON
                                </button>
                            </div>
                        </template>
                    </div>

                    <div class="statement-title-block">
                        <h1>{{ statement?.title || proposal?.title }}</h1>
                        <span class="decision-kind" :class="signedStatement ? 'decision-kind--signed' : 'decision-kind--proposal'">
                            <Icon :name="signedStatement ? 'circle-check' : 'info'" :size="15" />
                            <span>{{ decisionNote }}</span>
                        </span>
                    </div>

                    <p class="statement-metrics">
                        <span>{{ results.length }} результатов</span>
                        <span>{{ sourceResearchCount }} исследований</span>
                        <span>{{ sourceMaterialCount }} фрагментов-оснований</span>
                        <span>{{ distinctEditionCount }} точных редакций</span>
                    </p>

                    <template v-if="statement">
                        <div class="report-header__attribution">
                            <div>
                                <span class="meta-label">Авторы утверждения</span>
                                <AuthorChip v-for="item in statement.authors" :key="item.did" :agent="agentOf(item)"
                                    :role="item.role"
                                    :signature="[...statement.signatures].reverse().find(s => s.signerDid === item.did)"
                                    compact />
                            </div>
                            <div v-if="statement.editorDid && !statement.authors.some(a => a.did === statement!.editorDid)">
                                <span class="meta-label">Редактор версии</span>
                                <AuthorChip :agent="agentFromDid(statement.editorDid)" role="editor" compact
                                    :signature="[...statement.signatures].reverse().find(s => s.signerDid === statement!.editorDid)" />
                            </div>
                            <div>
                                <span class="meta-label">Политика утверждения</span>
                                <PolicyBadge :policy="statement.policy" :rights="statement.rights" :status="statement.status" />
                            </div>
                        </div>
                        <div class="statement-header__details">
                            <span>Создано: {{ dateLabel(statement.createdAt) }}</span>
                            <span v-if="statement.updatedAt">Обновлено: {{ dateLabel(statement.updatedAt) }}</span>
                        </div>
                        <details class="statement-technical">
                            <summary>Идентификаторы и версии</summary>
                            <div class="statement-header__details">
                                <span>ID: <code class="identifier">{{ statement.id }}</code></span>
                                <span v-if="statement.etag">ETag: <code class="identifier">{{ statement.etag }}</code></span>
                                <span v-if="statement.previous">Предыдущая версия: {{ statement.previous.id }}:{{ statement.previous.version }}</span>
                                <span v-if="statement.derivedFrom">Производное от: {{ statement.derivedFrom.id }}:{{ statement.derivedFrom.version }}</span>
                            </div>
                        </details>
                        <small v-if="exportError" class="report-export-error" role="alert">{{ exportError }}</small>
                    </template>

                    <div v-if="statement && outdated && snapshot" class="version-warning statement-outdated" role="alert">
                        <Icon name="circle-alert" :size="16" />
                        <div>
                            <strong>Требуется обновить утверждение</strong>
                            <p v-for="(reason, index) in snapshot.freshness.reasons" :key="outdatedReasonKey(reason, index)">
                                {{ reason.message }}
                            </p>
                            <button type="button" class="small-btn" @click="openUpdate">
                                <Icon name="refresh-cw" :size="13" />Предложить обновление
                            </button>
                        </div>
                    </div>

                    <div v-if="proposal" class="statement-proposal-card">
                        <div v-if="!proposal.basedOn" class="policy-draft-card">
                            <div class="panel-heading">
                                <div>
                                    <strong>Политика нового утверждения</strong>
                                    <small class="policy-draft-hint">Можно изменить до подписания. Обычным языком ниже описано, что это разрешит.</small>
                                </div>
                                <span class="status-pill draft">Черновик политики</span>
                            </div>
                            <div class="policy-plain-grid">
                                <label v-for="right in rightLabels" :key="right.key" class="policy-choice" :class="{ 'policy-choice--off': !policyPermissions[right.key] }">
                                    <input type="checkbox" :checked="!!policyPermissions[right.key]"
                                        :aria-label="right.label"
                                        @change="togglePolicyRight(right.key, ($event.target as HTMLInputElement).checked)" />
                                    <span class="policy-choice__body">
                                        <strong>{{ right.label }}</strong>
                                        <small>{{ right.hint }}</small>
                                    </span>
                                </label>
                            </div>
                        </div>
                        <p v-else class="policy-note">
                            Обновление создаст новую версию утверждения. Предыдущая версия останется неизменной, политика и авторы наследуются.
                        </p>

                        <section class="policy-consequences" aria-label="Последствия подписания">
                            <strong>Что произойдёт после подписания</strong>
                            <ul>
                                <li v-for="item in policyConsequences" :key="item">{{ item }}</li>
                            </ul>
                            <p class="policy-note">Подпись и политика фиксируются в точке действия. Проверьте состав оснований до принятия.</p>
                        </section>

                        <p v-if="acceptError" class="palette-error" role="alert">{{ acceptError }}</p>
                        <p v-if="composeError" class="palette-error" role="alert">{{ composeError }}</p>
                        <div class="actions">
                            <button type="button" class="small-btn small-btn--primary" :disabled="accepting" @click="accept">
                                <Icon name="check" :size="13" />{{ accepting ? 'Подписание...' : (proposal.basedOn ? 'Принять обновление и подписать' : 'Принять и подписать утверждение') }}
                            </button>
                            <button type="button" class="small-btn" :disabled="composeBusy" @click="openCompose">
                                <Icon name="list" :size="13" />Состав результатов ({{ proposal.results.length }})
                            </button>
                        </div>
                    </div>
                </header>

                <main class="statement-body">
                    <section class="statement-content" aria-label="Содержание утверждения">
                        <span class="meta-label">Содержание утверждения</span>
                        <blockquote class="statement-text">{{ statement?.text || proposal?.text }}</blockquote>
                        <small v-if="statement" class="statement-immutable-note">
                            <Icon name="info" :size="13" />Утверждение не подлежит редактированию. Изменения возможны только через новое предложение и новую версию.
                        </small>
                    </section>

                    <section class="statement-sources" aria-label="Результаты и ссылки утверждения">
                        <div class="panel-heading statement-sources__head">
                            <div>
                                <h2>Основание утверждения <span class="count">{{ results.length }}</span></h2>
                                <small>Для каждого результата сопоставлены вопрос, ответ, выдержки и точные редакции источников. Уверенность показывает оценку модели, а не заменяет проверку.</small>
                            </div>
                        </div>
                        <p v-if="!results.length" class="pulse-empty">Результаты пока не выбраны.</p>
                        <article v-for="(source, sourceIndex) in results" :key="sourceKey(source)" class="statement-source-card">
                            <header class="statement-source-card__head">
                                <div class="statement-source-card__identity">
                                    <span class="result-index">{{ sourceIndex + 1 }}</span>
                                    <div class="statement-source-card__research">
                                        <span class="meta-label">Исследование</span>
                                        <router-link :to="'/research/' + source.research.id">
                                            <strong>{{ source.research.title || source.research.id }}</strong>
                                        </router-link>
                                        <small>
                                            версия {{ source.research.version }}, запуск № {{ source.run.number || 'по снимку' }},
                                            {{ dateLabel(source.result.createdAt) }}
                                        </small>
                                    </div>
                                </div>
                                <div class="statement-source-card__badges">
                                    <span class="answer-status" :class="'answer-status--' + source.status">
                                        {{ answerStatusLabels[source.status] }}
                                    </span>
                                    <PolicyBadge :policy="source.research.policy" :status="'signed'"
                                        :label="'Политика исследования: ' + policyLabel(source.research.policy, 'signed')" compact />
                                    <button v-if="sourceHasGeo(source)" type="button" class="small-btn" @click="openSourceMap(source)">
                                        <Icon name="map" :size="13" />Открыть геометрию
                                    </button>
                                </div>
                            </header>

                            <div class="statement-source-grid statement-source-grid--evidence">
                                <section class="result-question-block" aria-label="Проверяемый вопрос">
                                    <span class="meta-label">Вопрос</span>
                                    <p class="statement-source-question">{{ source.question.text || 'Вопрос без текста' }}</p>
                                    <small>Вопрос {{ source.question.id }}, редакция {{ source.question.version }}</small>
                                    <div class="answer-authors">
                                        <AuthorChip v-for="item in source.question.authors" :key="item.did"
                                            :agent="agentOf(item)" :role="item.role" compact />
                                        <small v-if="!source.question.authors.length">Авторы вопроса не указаны</small>
                                    </div>
                                </section>

                                <section class="result-answer-block" aria-label="Ответ и проверка вывода">
                                    <div class="result-answer-block__head">
                                        <span class="meta-label">Ответ результата запуска</span>
                                        <small>Запуск {{ source.run.id }}:{{ source.run.version }}, результат {{ source.result.id }}:{{ source.result.version }}</small>
                                    </div>
                                    <div class="answer-text" :class="{ 'answer-text--empty': !source.answer.trim() }">
                                        <p>{{ source.answer || 'Содержательный ответ не получен.' }}</p>
                                    </div>
                                    <div class="answer-verification" :class="'confidence--' + confidenceTone(source.confidence)">
                                        <div class="answer-verification__row">
                                            <span class="meta-label">Основание вывода</span>
                                            <strong>{{ source.evidence.length }} фрагментов из {{ uniqueEditions(source) }} редакций</strong>
                                        </div>
                                        <div class="answer-verification__confidence">
                                            <span>Оценка модели: {{ confidencePercent(source.confidence) }}%, {{ confidenceLabel(source.confidence) }}</span>
                                            <progress max="100" :value="confidencePercent(source.confidence)"
                                                :aria-label="'Уверенность ' + confidencePercent(source.confidence) + '%'"></progress>
                                        </div>
                                        <p class="answer-verification__explanation">{{ source.confidenceExplanation }}</p>
                                        <ul v-if="verificationNotes(source).length" class="verification-notes" aria-label="Что осталось неизвестным">
                                            <li v-for="note in verificationNotes(source)" :key="note">
                                                <Icon name="circle-alert" :size="13" />{{ note }}
                                            </li>
                                        </ul>
                                    </div>
                                    <div class="answer-authors result-executor">
                                        <span class="meta-label">Исполнитель запуска</span>
                                        <AuthorChip :agent="sourceAgent(source)" :signature="source.result.signature" compact />
                                    </div>
                                </section>
                            </div>

                            <section class="answer-evidence" aria-label="Основание ответа и материалы">
                                <div class="answer-evidence__head">
                                    <h3>Основание: выдержки и точные редакции</h3>
                                    <small>У каждой выдержки указана точная редакция источника. Откройте источник, чтобы сверить текст и подпись.</small>
                                </div>
                                <p v-if="!source.evidence.length" class="answer-empty-note">
                                    <Icon name="circle-alert" :size="14" />Материалы не указаны: вывод нечем подтвердить.
                                </p>
                                <article v-for="(item, itemIndex) in source.evidence" :key="evidenceKey(item)" class="evidence-card">
                                    <div class="evidence-card__head">
                                        <span class="evidence-index">Выдержка {{ itemIndex + 1 }}</span>
                                        <span class="evidence-material">
                                            <Icon :name="item.kind === 'geojson' ? 'map' : 'file-text'" :size="14" />
                                            <strong>{{ item.title }}</strong>
                                        </span>
                                        <span class="edition-badge">редакция {{ item.material.version }}</span>
                                        <span v-if="item.kind === 'geojson'" class="edition-badge">GeoJSON</span>
                                        <button type="button" class="small-btn evidence-open" @click="openEvidence(item)">
                                            Открыть источник
                                        </button>
                                    </div>
                                    <blockquote>{{ item.fragment }}</blockquote>
                                    <div class="evidence-meta">
                                        <span class="evidence-edition-id">{{ item.material.id }}:{{ item.material.version }}</span>
                                        <AuthorChip :agent="agentFromDid(item.authorDid, item.authors[0]?.name)"
                                            :signature="item.signature" compact />
                                        <PolicyBadge :policy="item.policy" status="signed"
                                            :label="'Политика материала: ' + policyLabel(item.policy, 'signed')" compact />
                                        <span v-if="!item.signature.verified" class="status-pill error">Подпись не проверена</span>
                                    </div>
                                    <div v-if="item.kind === 'geojson'" class="evidence-geo">
                                        <p v-if="geoState[evidenceGeoKey(item)]?.status === 'loading'" class="evidence-geo__note" role="status">
                                            Загрузка геометрии из снимка запуска
                                        </p>
                                        <p v-else-if="geoState[evidenceGeoKey(item)]?.status === 'error'" class="evidence-geo__note evidence-geo__note--error" role="alert">
                                            Не удалось загрузить геометрию этой редакции. Это ошибка загрузки, а не отсутствие пересечения.
                                        </p>
                                        <p v-else-if="geoState[evidenceGeoKey(item)]?.status === 'empty'" class="evidence-geo__note">
                                            В этой редакции нет геометрии. Текстовое упоминание территории не подтверждает пространственное отношение.
                                        </p>
                                        <details v-else-if="geoState[evidenceGeoKey(item)]?.status === 'loaded'" class="evidence-geo__details">
                                            <summary>Показать геометрию на карте</summary>
                                            <GeoMapView :layers="evidenceMapLayers(item)" mode="compact" />
                                            <p class="evidence-geo__note">
                                                Показана геометрия из снимка запуска, редакция {{ item.material.version }}.
                                                Пространственное отношение в этом результате не рассчитывалось.
                                            </p>
                                        </details>
                                    </div>
                                </article>
                            </section>

                            <details v-if="source.model" class="model-drawer">
                                <summary>
                                    <span>
                                        <strong>Диагностика модели</strong>
                                        <small>{{ source.model.provider }} / {{ source.model.model }}, токенов: {{ modelTotalTokens(source.model) }}<template v-if="modelLatency(source.model)">, время: {{ modelLatency(source.model) }}</template></small>
                                    </span>
                                    <Icon name="chevron-down" :size="15" />
                                </summary>
                                <section class="model-exchange" aria-label="Обмен с моделью">
                                    <div class="model-exchange__head">
                                        <div>
                                            <span class="meta-label">Модель</span>
                                            <strong>{{ source.model.provider }} / {{ source.model.model }}</strong>
                                        </div>
                                        <small v-if="source.model.promptVersion">Версия промпта: {{ source.model.promptVersion }}</small>
                                    </div>
                                    <div class="model-exchange__grid">
                                        <section class="model-exchange__block" aria-label="Отправлено модели">
                                            <h3>Отправлено модели</h3>
                                            <div v-for="(message, index) in source.model.messages" :key="index" class="model-message">
                                                <span class="meta-label">{{ messageRoleLabel(message.role) }}</span>
                                                <pre>{{ message.content }}</pre>
                                            </div>
                                            <p v-if="!source.model.messages.length" class="answer-empty-note">Сообщения не сохранены.</p>
                                        </section>
                                        <section class="model-exchange__block" aria-label="Получено от модели">
                                            <h3>Получено от модели</h3>
                                            <pre>{{ source.model.response || 'Ответ модели не сохранён.' }}</pre>
                                            <small class="model-usage">
                                                Токены: запрос {{ source.model.usage.promptTokens }}, ответ {{ source.model.usage.completionTokens }}, всего {{ modelTotalTokens(source.model) }}<template v-if="modelLatency(source.model)">, время: {{ modelLatency(source.model) }}</template>
                                            </small>
                                        </section>
                                    </div>
                                </section>
                            </details>
                        </article>
                    </section>
                </main>
            </template>
        </div>

        <n-modal v-model:show="candidatesOpen" preset="card" title="Состав результатов утверждения"
            style="width:min(860px,96vw)">
            <div class="stack">
                <p class="policy-note">
                    Утверждение может ссылаться на несколько результатов из разных исследований с разными политиками.
                    Отметьте результаты, которые войдут в основание.
                </p>
                <p v-if="candidatesLoading" role="status">Загрузка результатов</p>
                <div v-else-if="candidatesError" class="palette-error" role="alert">
                    {{ candidatesError }} <button type="button" class="small-btn" @click="loadCandidates">Повторить</button>
                </div>
                <p v-else-if="!candidates.length" class="palette-empty">Доступных результатов не найдено.</p>
                <div v-else class="statement-candidates">
                    <label v-for="candidate in candidates" :key="candidate.key" class="candidate-row">
                        <input type="checkbox" :checked="!!selectedKeys[candidate.key]"
                            @change="toggleCandidate(candidate)" />
                        <div class="candidate-row__body">
                            <div class="candidate-row__head">
                                <strong>{{ candidate.source.research.title || candidate.source.research.id }}</strong>
                                <small>версия исследования {{ candidate.source.research.version }}</small>
                                <PolicyBadge :policy="candidate.source.research.policy" :status="'signed'"
                                    :label="'Политика исследования: ' + policyLabel(candidate.source.research.policy, 'signed')" compact />
                            </div>
                            <p>{{ candidate.source.question.text || 'Вопрос без текста' }}</p>
                            <div class="candidate-row__meta">
                                <span>Запуск № {{ candidate.source.run.number || 'по снимку' }}</span>
                                <span>{{ dateLabel(candidate.source.result.createdAt) }}</span>
                                <span class="answer-status" :class="'answer-status--' + candidate.source.status">
                                    {{ answerStatusLabels[candidate.source.status] }}
                                </span>
                                <span class="confidence" :class="'confidence--' + confidenceTone(candidate.source.confidence)">
                                    {{ confidencePercent(candidate.source.confidence) }}%
                                </span>
                                <span>материалов: {{ candidate.source.evidence.length }}</span>
                            </div>
                        </div>
                    </label>
                </div>
                <p v-if="composeError" class="palette-error" role="alert">{{ composeError }}</p>
                <div class="actions">
                    <button type="button" class="small-btn small-btn--primary" :disabled="composeBusy || !selectedCount"
                        @click="applySelection">
                        <Icon name="check" :size="13" />{{ composeBusy ? 'Формирование...' : 'Сформировать предложение' }}
                    </button>
                    <span class="policy-note">Выбрано результатов: {{ selectedCount }}</span>
                    <button type="button" class="small-btn" :disabled="composeBusy" @click="candidatesOpen = false">Отмена</button>
                </div>
            </div>
        </n-modal>

        <n-modal v-model:show="exportOpen" preset="card" title="Проверьте состав выгрузки" style="width:min(560px,96vw)">
            <div class="export-preview">
                <p class="policy-note">
                    Выгрузка формируется для текущего агента. Права конкретного получателя и внешней модели
                    не проверяются в браузере: перед передачей файла убедитесь, что получатель вправе видеть
                    все перечисленные данные.
                </p>
                <ul class="export-preview__list">
                    <li v-for="item in exportItems" :key="item.label">
                        <Icon name="check" :size="14" />
                        <span><strong>{{ item.label }}</strong><small>{{ item.detail }}</small></span>
                    </li>
                </ul>
                <p class="policy-note">
                    Формат: {{ exportFormat === 'json' ? 'JSON' : 'GeoJSON' }}. Текст вывода, цитаты, ссылки и геометрия
                    могут раскрывать закрытые сведения даже без исходных файлов.
                </p>
                <div class="actions">
                    <button type="button" class="small-btn small-btn--primary" :disabled="exportBusy" @click="confirmExport">
                        <Icon name="upload" :size="13" />{{ exportBusy ? 'Подготовка...' : 'Скачать ' + (exportFormat === 'json' ? 'JSON' : 'GeoJSON') }}
                    </button>
                    <button type="button" class="small-btn" :disabled="exportBusy" @click="exportOpen = false">Отмена</button>
                </div>
            </div>
        </n-modal>

        <n-modal v-model:show="mapOpen" preset="card" title="Геометрия из снимка запуска" style="width:min(920px,96vw)">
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
