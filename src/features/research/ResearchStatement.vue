<script setup lang="ts">
import { computed, onMounted, ref, watch } from 'vue';
import { NModal } from 'naive-ui';
import { ApiError } from '../../api/api.ts';
import { dateLabel } from '../../api/contract.ts';
import {
    agentFromDid, agentOf, answerStatusLabels, confidenceLabel, confidencePercent, confidenceTone,
    fullPermissions, policyLabel, rightLabels, statementResultKeyId,
    type AgentRef, type MaterialVersion, type Permissions, type ResearchApi, type Statement,
    type StatementFreshnessReason, type StatementMaterialRef, type StatementProposal,
    type StatementResultCandidate, type StatementResultKey, type StatementResultSource,
    type StatementSnapshot,
} from '../../api/research-model.ts';
import AuthorChip from './AuthorChip.vue';
import PolicyBadge from './PolicyBadge.vue';
import MaterialPreviewModal from './MaterialPreviewModal.vue';
import Icon from '../../shared/Icon.vue';

const props = defineProps<{
    api: ResearchApi;
    researchId: string;
    runId?: string;
    statementId?: string;
    version?: number;
    active?: boolean;
}>();
const emit = defineEmits<{ expired: []; saved: [id: string, version: number] }>();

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
const openingId = ref('');
const sourceError = ref('');
const previewShow = ref(false);
const previewMaterial = ref<MaterialVersion>();
const policyPermissions = ref<Permissions>(fullPermissions());
let request = 0;

const statement = computed(() => snapshot.value?.data);
const results = computed<StatementResultSource[]>(() => statement.value?.results ?? proposal.value?.results ?? []);
const isProposal = computed(() => !!proposal.value && !snapshot.value);
const isUpdate = computed(() => !!proposal.value?.basedOn);
const outdated = computed(() => !!snapshot.value?.freshness.outdated);
const selectedCount = computed(() => Object.keys(selectedKeys.value).length);
const sourceResearchCount = computed(() => new Set(results.value.map(source => source.research.id)).size);
const sourceMaterialCount = computed(() => results.value.reduce((sum, source) => sum + source.evidence.length, 0));

async function load() {
    const seq = ++request;
    loading.value = true;
    error.value = '';
    proposal.value = undefined;
    snapshot.value = undefined;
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

async function openEvidence(item: StatementMaterialRef) {
    if (openingId.value) return;
    openingId.value = evidenceKey(item);
    sourceError.value = '';
    try {
        const material = await props.api.material({ id: item.material.id, version: item.material.version });
        previewMaterial.value = material;
        previewShow.value = true;
    } catch (e) {
        if (e instanceof ApiError && e.status === 401) emit('expired');
        else sourceError.value = 'Источник недоступен.';
    } finally {
        openingId.value = '';
    }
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
                    <div class="statement-header__meta">
                        <span class="status-pill" :class="isProposal ? 'draft' : 'success'">
                            <Icon :name="isProposal ? 'edit' : 'circle-check'" :size="12" />
                            {{ isProposal ? (isUpdate ? 'Предложение обновления утверждения' : 'Предложение утверждения') : 'Утверждение подписано' }}
                        </span>
                        <span v-if="statement">Версия {{ statement.version }}</span>
                        <span v-if="proposal">Результатов: {{ proposal.results.length }}</span>
                        <span v-if="statement">Результатов: {{ statement.results.length }}</span>
                        <span>Исследований: {{ sourceResearchCount }}</span>
                        <span>Материалов: {{ sourceMaterialCount }}</span>
                    </div>
                    <h1>{{ statement?.title || proposal?.title }}</h1>
                    <p v-if="isProposal" class="statement-proposal-note">
                        Сформировано предложение для принятия. Утверждение не создаётся автоматически и станет информационным объектом только после подписи текущим агентом.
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
                            <span>ID: <code class="identifier">{{ statement.id }}</code></span>
                            <span v-if="statement.etag">ETag: <code class="identifier">{{ statement.etag }}</code></span>
                            <span v-if="statement.previous">Предыдущая версия: {{ statement.previous.id }}:{{ statement.previous.version }}</span>
                            <span v-if="statement.derivedFrom">Производное от: {{ statement.derivedFrom.id }}:{{ statement.derivedFrom.version }}</span>
                        </div>
                        <div class="report-header__actions">
                            <button type="button" class="small-btn" :disabled="exportBusy" @click="download('json')">
                                <Icon name="upload" :size="13" />Скачать JSON
                            </button>
                            <button type="button" class="small-btn" :disabled="exportBusy" @click="download('geojson')">
                                <Icon name="map" :size="13" />Скачать GeoJSON
                            </button>
                        </div>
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
                                <strong>Политика нового утверждения</strong>
                                <span class="status-pill draft">Черновик политики, fixed=false</span>
                            </div>
                            <div class="policy-rights">
                                <label v-for="right in rightLabels" :key="right.key" class="policy-right" :title="right.hint">
                                    <input type="checkbox" :checked="!!policyPermissions[right.key]"
                                        :aria-label="right.label"
                                        @change="togglePolicyRight(right.key, ($event.target as HTMLInputElement).checked)" />
                                    <span>{{ right.label }} <code class="identifier">{{ right.key }}</code></span>
                                    <small>{{ right.hint }}</small>
                                </label>
                            </div>
                            <p class="policy-note">До принятия матрицу можно изменить. После принятия текущий агент подписывает утверждение, и политика фиксируется.</p>
                        </div>
                        <p v-else class="policy-note">
                            Обновление создаст новую версию утверждения. Предыдущая версия останется неизменной, политика и авторы наследуются.
                        </p>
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
                        <div class="panel-heading">
                            <h2>Основание утверждения <span class="count">{{ results.length }}</span></h2>
                        </div>
                        <p v-if="!results.length" class="pulse-empty">Результаты пока не выбраны.</p>
                        <article v-for="source in results" :key="sourceKey(source)" class="statement-source-card">
                            <header class="statement-source-card__head">
                                <div class="statement-source-card__research">
                                    <span class="meta-label">Исследование</span>
                                    <router-link :to="'/research/' + source.research.id">
                                        <strong>{{ source.research.title || source.research.id }}</strong>
                                    </router-link>
                                    <small><code class="identifier">{{ source.research.id }}:{{ source.research.version }}</code></small>
                                </div>
                                <PolicyBadge :policy="source.research.policy" :status="'signed'"
                                    :label="'Политика исследования: ' + policyLabel(source.research.policy, 'signed')" compact />
                            </header>

                            <div class="statement-source-grid">
                                <div>
                                    <span class="meta-label">Вопрос</span>
                                    <p class="statement-source-question">{{ source.question.text || 'Вопрос без текста' }}</p>
                                    <small>Вопрос {{ source.question.id }}:{{ source.question.version }}</small>
                                    <div class="answer-authors">
                                        <AuthorChip v-for="item in source.question.authors" :key="item.did"
                                            :agent="agentOf(item)" :role="item.role" compact />
                                        <small v-if="!source.question.authors.length">Авторы вопроса не указаны</small>
                                    </div>
                                </div>
                                <div>
                                    <span class="meta-label">Запуск и результат</span>
                                    <p>Запуск № {{ source.run.number || 'по снимку' }}, версия запуска {{ source.run.version }}</p>
                                    <small>
                                        Запуск <code class="identifier">{{ source.run.id }}:{{ source.run.version }}</code>,
                                        результат <code class="identifier">{{ source.result.id }}:{{ source.result.version }}</code>,
                                        {{ dateLabel(source.result.createdAt) }}
                                    </small>
                                    <div class="answer-authors">
                                        <span class="meta-label">Исполнитель</span>
                                        <AuthorChip :agent="sourceAgent(source)" :signature="source.result.signature" compact />
                                    </div>
                                </div>
                            </div>

                            <div class="answer-confidence" :class="'confidence--' + confidenceTone(source.confidence)">
                                <div class="answer-confidence__head">
                                    <span class="answer-status" :class="'answer-status--' + source.status">
                                        {{ answerStatusLabels[source.status] }}
                                    </span>
                                    <strong>Уверенность: {{ confidencePercent(source.confidence) }}%, {{ confidenceLabel(source.confidence) }}</strong>
                                </div>
                                <progress max="100" :value="confidencePercent(source.confidence)"
                                    :aria-label="'Уверенность ' + confidencePercent(source.confidence) + '%'"></progress>
                                <p>{{ source.confidenceExplanation }}</p>
                            </div>

                            <div class="answer-text">
                                <p>{{ source.answer || 'Содержательный ответ не получен.' }}</p>
                            </div>

                            <section v-if="source.model" class="model-exchange" aria-label="Обмен с моделью">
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

                            <section class="answer-evidence" aria-label="Материалы результата">
                                <h3>Материалы: {{ source.evidence.length }}</h3>
                                <p v-if="!source.evidence.length" class="answer-empty-note">Материалы не указаны.</p>
                                <article v-for="item in source.evidence" :key="evidenceKey(item)" class="evidence-card">
                                    <blockquote>{{ item.fragment }}</blockquote>
                                    <div class="evidence-meta">
                                        <span class="evidence-material">
                                            <Icon :name="item.kind === 'geojson' ? 'map' : 'file-text'" :size="14" />
                                            {{ item.title }}, редакция {{ item.material.version }}
                                        </span>
                                        <small><code class="identifier">{{ item.material.id }}:{{ item.material.version }}</code></small>
                                        <AuthorChip :agent="agentFromDid(item.authorDid, item.authors[0]?.name)"
                                            :signature="item.signature" compact />
                                        <PolicyBadge :policy="item.policy" status="signed"
                                            :label="'Политика материала: ' + policyLabel(item.policy, 'signed')" compact />
                                        <span v-if="!item.signature.verified" class="status-pill error">Подпись не проверена</span>
                                        <button type="button" class="small-btn" :disabled="openingId === evidenceKey(item)"
                                            @click="openEvidence(item)">
                                            {{ openingId === evidenceKey(item) ? 'Открытие...' : 'Открыть источник' }}
                                        </button>
                                    </div>
                                </article>
                                <small v-if="sourceError" role="alert">{{ sourceError }}</small>
                            </section>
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

        <MaterialPreviewModal v-model:show="previewShow" :api="api" :material="previewMaterial" />
    </div>
</template>
