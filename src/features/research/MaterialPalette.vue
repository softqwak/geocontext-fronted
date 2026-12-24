<script setup lang="ts">
import { computed, onMounted, ref, watch } from 'vue';
import { NModal } from 'naive-ui';
import type {
    AgentRef, Counterparty, MaterialVersion, Permissions, PolicyDraft, ResearchApi, ResearchQuestion,
    Statement,
} from '../../api/research-model.ts';
import {
    agentOf, fullPermissions, indexStatusLabels, materialKindLabels, rightLabels, statementContextOf,
} from '../../api/research-model.ts';
import { dateLabel } from '../../api/contract.ts';
import AuthorChip from './AuthorChip.vue';
import PolicyBadge from './PolicyBadge.vue';
import MaterialPreviewModal from './MaterialPreviewModal.vue';
import MaterialLine from './MaterialLine.vue';
import CopyableId from '../../shared/CopyableId.vue';
import Icon from '../../shared/Icon.vue';

const props = defineProps<{
    api: ResearchApi;
    demo: boolean;
    selectedQuestionId?: string;
    selectedQuestionNumber?: number;
}>();
const emit = defineEmits<{
    close: [];
    addMaterial: [material: MaterialVersion];
    addQuestion: [question: ResearchQuestion];
    addStatement: [statement: Statement];
    highlight: [value: { materials: MaterialVersion[]; question?: ResearchQuestion } | null];
    uploaded: [material: MaterialVersion];
}>();

const source = ref<'library' | 'counterparty' | 'statements'>('library');
const query = ref('');
const kind = ref<'' | 'document' | 'geojson' | 'question' | 'statement'>('');
const mode = ref<'fulltext' | 'semantic'>('fulltext');
const library = ref<MaterialVersion[]>([]);
const counterparties = ref<Counterparty[]>([]);
const statements = ref<Statement[]>([]);
const libraryLoading = ref(false);
const libraryError = ref('');
const counterpartiesLoading = ref(false);
const counterpartiesError = ref('');
const statementsLoading = ref(false);
const statementsError = ref('');
const agent = ref<AgentRef>();
const notice = ref('');
let searchRequest = 0;
let libraryRequest = 0;

const previewShow = ref(false);
const previewMaterial = ref<MaterialVersion>();

const questionShow = ref(false);
const previewQuestion = ref<ResearchQuestion>();

const statementShow = ref(false);
const previewStatement = ref<Statement>();
const previewStatementContext = computed(() => previewStatement.value ? statementContextOf(previewStatement.value) : undefined);

const uploadShow = ref(false);
const pendingFile = ref<File>();
const uploadPermissions = ref<Permissions>();
const uploading = ref(false);
const uploadError = ref('');

async function loadLibrary() {
    const seq = ++libraryRequest;
    libraryLoading.value = true;
    libraryError.value = '';
    try {
        const list = query.value.trim()
            ? await props.api.searchLibrary(query.value.trim(), mode.value)
            : await props.api.library();
        if (seq !== libraryRequest) return;
        library.value = list;
    } catch {
        if (seq === libraryRequest) libraryError.value = 'Не удалось загрузить мою библиотеку.';
    } finally {
        if (seq === libraryRequest) libraryLoading.value = false;
    }
}

async function loadCounterparties() {
    counterpartiesLoading.value = true;
    counterpartiesError.value = '';
    try {
        counterparties.value = await props.api.counterparties();
    } catch {
        counterpartiesError.value = 'Не удалось получить окружение контрагентов.';
    } finally {
        counterpartiesLoading.value = false;
    }
}

async function loadStatements() {
    statementsLoading.value = true;
    statementsError.value = '';
    try {
        statements.value = await props.api.statements();
    } catch {
        statementsError.value = 'Не удалось загрузить доступные утверждения.';
    } finally {
        statementsLoading.value = false;
    }
}

async function reload() {
    await Promise.all([loadLibrary(), loadCounterparties(), loadStatements()]);
}

watch([query, mode], () => {
    const seq = ++searchRequest;
    void (async () => {
        if (seq !== searchRequest) return;
        await loadLibrary();
    })();
});

onMounted(() => {
    void props.api.currentAgent().then(value => { agent.value = value; }).catch(() => {});
    void loadLibrary();
    void loadCounterparties();
    void loadStatements();
});

const visibleLibrary = computed(() => library.value.filter(material => {
    if (kind.value === 'question' || kind.value === 'statement') return false;
    if (kind.value && material.kind !== kind.value) return false;
    return true;
}));

const visibleStatements = computed(() => {
    if (kind.value && kind.value !== 'statement') return [];
    const needle = query.value.trim().toLowerCase();
    return statements.value.filter(statement => {
        if (!needle) return true;
        return (statement.title + ' ' + statement.text).toLowerCase().includes(needle);
    });
});

function matchesQuery(text: string) {
    const needle = query.value.trim().toLowerCase();
    return !needle || text.toLowerCase().includes(needle);
}
function materialMatches(material: MaterialVersion) {
    return matchesQuery(material.name + ' ' + (material.excerpt ?? ''));
}
function questionMatches(question: ResearchQuestion) {
    return matchesQuery(question.text);
}
const visibleCounterparties = computed(() => counterparties.value.map(item => ({
    ...item,
    title: item.agent.name,
    materials: kind.value === 'question' || kind.value === 'statement'
        ? []
        : item.materials.filter(m => materialMatches(m) && (!kind.value || m.kind === kind.value)),
    questions: kind.value === 'document' || kind.value === 'geojson' || kind.value === 'statement'
        ? []
        : item.questions.filter(q => questionMatches(q)),
})));
const hasCounterpartyMatches = computed(() => visibleCounterparties.value.some(item => item.materials.length || item.questions.length));

function dragMaterial(event: DragEvent, material: MaterialVersion) {
    if (!event.dataTransfer) return;
    event.dataTransfer.effectAllowed = 'copy';
    event.dataTransfer.setData('application/x-geocontext-material', JSON.stringify(material));
    event.dataTransfer.setData('text/plain', material.name);
}
function dragQuestion(event: DragEvent, question: ResearchQuestion) {
    if (!event.dataTransfer) return;
    event.dataTransfer.effectAllowed = 'copy';
    event.dataTransfer.setData('application/x-geocontext-question', JSON.stringify(question));
    event.dataTransfer.setData('text/plain', question.text);
}
function dragStatement(event: DragEvent, statement: Statement) {
    if (!event.dataTransfer) return;
    event.dataTransfer.effectAllowed = 'copy';
    event.dataTransfer.setData('application/x-geocontext-statement', JSON.stringify(statementContextOf(statement)));
    event.dataTransfer.setData('text/plain', statement.title);
}
function highlightMaterial(material: MaterialVersion) {
    if (material.kind === 'geojson') emit('highlight', { materials: [material] });
}
function highlightQuestion(question: ResearchQuestion) {
    emit('highlight', { materials: question.materials, question });
}
function clearHighlight() {
    emit('highlight', null);
}
function showPreview(material: MaterialVersion) {
    previewMaterial.value = material;
    previewShow.value = true;
}
function showQuestion(question: ResearchQuestion) {
    previewQuestion.value = question;
    questionShow.value = true;
}
function previewFromQuestion(material: MaterialVersion) {
    questionShow.value = false;
    showPreview(material);
}
function addQuestion(question: ResearchQuestion) {
    emit('addQuestion', question);
    questionShow.value = false;
    notice.value = 'Вопрос добавлен в исследование. Проверьте его позицию и политику.';
}
function showStatement(statement: Statement) {
    previewStatement.value = statement;
    statementShow.value = true;
}
function addStatement(statement: Statement) {
    emit('addStatement', statement);
    statementShow.value = false;
    notice.value = 'Утверждение добавлено как контекст: перенесены только содержание и ссылки на исследования.';
}

function pickFile(event: Event) {
    const input = event.target as HTMLInputElement;
    const file = input.files?.[0];
    input.value = '';
    if (!file) return;
    pendingFile.value = file;
    uploadError.value = '';
    uploadPermissions.value = fullPermissions();
    uploadShow.value = true;
}
function toggleUploadRight(key: string, value: boolean) {
    if (!uploadPermissions.value) return;
    uploadPermissions.value = { ...uploadPermissions.value, [key]: value };
}
async function confirmUpload() {
    if (!pendingFile.value || !uploadPermissions.value || uploading.value) return;
    uploading.value = true;
    uploadError.value = '';
    try {
        const draft: PolicyDraft = { permissions: { ...uploadPermissions.value } };
        const material = await props.api.uploadMaterial(pendingFile.value, draft);
        uploadShow.value = false;
        pendingFile.value = undefined;
        uploadPermissions.value = undefined;
        notice.value = material.name + ' загружен и подписан, редакция ' + material.version;
        emit('uploaded', material);
        await loadLibrary();
    } catch {
        uploadError.value = 'Не удалось загрузить файл. Проверьте размер, формат и политику.';
    } finally {
        uploading.value = false;
    }
}
function cancelUpload() {
    if (uploading.value) return;
    uploadShow.value = false;
    pendingFile.value = undefined;
    uploadPermissions.value = undefined;
    uploadError.value = '';
}
defineExpose({ refresh: reload, library, counterparties });
</script>

<template>
    <aside class="research-palette" aria-label="Палитра материалов и контрагентов">
        <header class="research-palette__head">
            <h2>Материалы</h2>
            <button type="button" class="icon-btn" aria-label="Закрыть палитру" title="Закрыть палитру"
                @click="emit('close')"><Icon name="x" :size="15" /></button>
        </header>
        <div class="palette-sources" role="tablist" aria-label="Источник материалов">
            <button type="button" role="tab" :aria-selected="source === 'library'"
                @click="source = 'library'">Моя библиотека</button>
            <button type="button" role="tab" :aria-selected="source === 'counterparty'"
                @click="source = 'counterparty'">Контрагенты</button>
            <button type="button" role="tab" :aria-selected="source === 'statements'"
                @click="source = 'statements'">Утверждения</button>
        </div>
        <div class="palette-filters">
            <input v-model="query" type="search" aria-label="Поиск по названию и содержимому"
                placeholder="Поиск по названию и содержимому" />
            <div class="palette-filter-row">
                <select v-model="kind" aria-label="Фильтр типа">
                    <option value="">Все типы</option>
                    <option value="document">Документы</option>
                    <option value="geojson">GeoJSON</option>
                    <option value="question">Вопросы</option>
                    <option value="statement">Утверждения</option>
                </select>
                <select v-if="source === 'library'" v-model="mode" aria-label="Способ поиска">
                    <option value="fulltext">Полнотекстовый</option>
                    <option value="semantic">Смысловой</option>
                </select>
            </div>
            <small v-if="selectedQuestionNumber">Добавление в выбранный вопрос {{ selectedQuestionNumber }}</small>
            <small v-else-if="source === 'library'">Выберите карточку вопроса, чтобы добавлять материалы кнопкой +</small>
        </div>

        <div v-if="source === 'library'" class="palette-body">
            <div class="palette-upload-row">
                <label class="action action--primary upload">
                    <Icon name="upload" :size="14" />Загрузить файл
                    <input type="file" accept=".txt,.md,.geojson" :disabled="uploading"
                        aria-label="Загрузить новый материал" @change="pickFile" />
                </label>
                <button type="button" class="small-btn" :disabled="libraryLoading" @click="loadLibrary">
                    <Icon name="refresh-cw" :size="13" />Обновить
                </button>
            </div>
            <small v-if="demo">Учебные TXT, MD и GeoJSON до 200 КБ. Новый материал подписывается текущим агентом.</small>
            <p v-if="notice" class="palette-notice" role="status">{{ notice }}</p>
            <p v-if="libraryLoading" role="status">Загрузка библиотеки</p>
            <div v-else-if="libraryError" class="palette-error" role="alert">
                {{ libraryError }} <button type="button" @click="loadLibrary">Повторить</button>
            </div>
            <p v-else-if="!visibleLibrary.length" class="palette-empty">
                {{ kind === 'question' ? 'В моей библиотеке только материалы. Переключитесь на контрагентов.' : 'Материалов не найдено.' }}
            </p>
            <article v-for="material in visibleLibrary" :key="material.id" class="palette-item"
                @mouseenter="highlightMaterial(material)" @mouseleave="clearHighlight">
                <span class="palette-grip" draggable="true" role="button" tabindex="0"
                    :aria-label="'Перетащить материал ' + material.name"
                    title="Перетащить материал к вопросу" @dragstart="dragMaterial($event, material)">
                    <Icon name="sliders-horizontal" :size="14" />
                </span>
                <div class="palette-item__body">
                    <div class="palette-item__title">
                        <button type="button" class="link-btn" @click="showPreview(material)">
                            <Icon :name="material.kind === 'geojson' ? 'map' : 'file-text'" :size="14" />
                            {{ material.name }}
                        </button>
                        <span class="palette-item__version">ред. {{ material.version }}</span>
                    </div>
                    <div class="palette-item__meta">
                        <span>{{ materialKindLabels[material.kind] }}</span>
                        <span v-if="material.indexStatus" :class="'index-' + material.indexStatus">{{ indexStatusLabels[material.indexStatus] }}</span>
                        <span v-if="material.kind === 'geojson' && material.hasGeometry">есть геометрия</span>
                    </div>
                    <div class="palette-item__attribution">
                        <AuthorChip :agent="material.author" :signature="material.signatures.at(-1)" compact />
                        <PolicyBadge :policy="material.policy" :rights="material.rights" :status="material.status" compact />
                    </div>
                    <div class="palette-item__actions">
                        <button type="button" class="small-btn" @click="showPreview(material)">Предпросмотр</button>
                        <button type="button" class="small-btn small-btn--primary"
                            :disabled="!selectedQuestionId"
                            :title="selectedQuestionId ? 'Добавить материал в выбранный вопрос' : 'Сначала выберите вопрос'"
                            @click="emit('addMaterial', material)">
                            <Icon name="plus" :size="13" />Добавить{{ selectedQuestionNumber ? ' в вопрос ' + selectedQuestionNumber : '' }}
                        </button>
                    </div>
                </div>
            </article>
        </div>

        <div v-else-if="source === 'counterparty'" class="palette-body">
            <p v-if="notice" class="palette-notice" role="status">{{ notice }}</p>
            <p v-if="counterpartiesLoading" role="status">Загрузка контрагентов</p>
            <div v-else-if="counterpartiesError" class="palette-error" role="alert">
                {{ counterpartiesError }} <button type="button" @click="loadCounterparties">Повторить</button>
            </div>
            <p v-else-if="!counterparties.length" class="palette-empty">Связанных контрагентов пока нет.</p>
            <p v-else-if="!hasCounterpartyMatches" class="palette-empty">Доступных объектов не найдено.</p>
            <template v-else>
                <section v-for="item in visibleCounterparties" :key="item.agent.did" class="counterparty-card">
                    <header class="counterparty-card__head">
                        <div>
                            <strong>{{ item.agent.name }}</strong>
                            <small>{{ item.relation }}</small>
                        </div>
                        <div class="counterparty-did"><CopyableId :value="item.agent.did" label="DID контрагента" /></div>
                    </header>
                    <template v-if="item.materials.length">
                        <h3>Материалы</h3>
                        <article v-for="material in item.materials" :key="material.id" class="palette-item"
                            @mouseenter="highlightMaterial(material)" @mouseleave="clearHighlight">
                            <span class="palette-grip" draggable="true" role="button" tabindex="0"
                                :aria-label="'Перетащить материал ' + material.name"
                                title="Перетащить материал к вопросу" @dragstart="dragMaterial($event, material)">
                                <Icon name="sliders-horizontal" :size="14" />
                            </span>
                            <div class="palette-item__body">
                                <div class="palette-item__title">
                                    <button type="button" class="link-btn" @click="showPreview(material)">
                                        <Icon :name="material.kind === 'geojson' ? 'map' : 'file-text'" :size="14" />
                                        {{ material.name }}
                                    </button>
                                    <span class="palette-item__version">ред. {{ material.version }}</span>
                                </div>
                                <div class="palette-item__meta">
                                    <span>{{ materialKindLabels[material.kind] }}</span>
                                    <AuthorChip :agent="material.author" :signature="material.signatures.at(-1)" compact />
                                </div>
                                <div class="palette-item__attribution">
                                    <PolicyBadge :policy="material.policy" :rights="material.rights" :status="material.status" compact />
                                </div>
                                <div class="palette-item__actions">
                                    <button type="button" class="small-btn" @click="showPreview(material)">Предпросмотр</button>
                                    <button type="button" class="small-btn small-btn--primary"
                                        :disabled="!selectedQuestionId"
                                        :title="selectedQuestionId ? 'Добавить материал в выбранный вопрос' : 'Сначала выберите вопрос'"
                                        @click="emit('addMaterial', material)">
                                        <Icon name="plus" :size="13" />Добавить{{ selectedQuestionNumber ? ' в вопрос ' + selectedQuestionNumber : '' }}
                                    </button>
                                </div>
                            </div>
                        </article>
                    </template>
                    <template v-if="item.questions.length">
                        <h3>Вопросы</h3>
                        <article v-for="question in item.questions" :key="question.id" class="palette-item palette-item--question"
                            @mouseenter="highlightQuestion(question)" @mouseleave="clearHighlight">
                            <span class="palette-grip" draggable="true" role="button" tabindex="0"
                                :aria-label="'Перетащить вопрос в исследование'"
                                title="Перетащить вопрос в список" @dragstart="dragQuestion($event, question)">
                                <Icon name="sliders-horizontal" :size="14" />
                            </span>
                            <div class="palette-item__body">
                                <button type="button" class="link-btn palette-question-text" @click="showQuestion(question)">
                                    {{ question.text }}
                                </button>
                                <div class="palette-item__meta">
                                    <span>версия {{ question.version }}</span>
                                    <span>{{ question.materials.length }} матер.</span>
                                </div>
                                <div class="palette-item__attribution">
                                    <AuthorChip v-for="itemAuthor in question.authors" :key="itemAuthor.did"
                                        :agent="agentOf(itemAuthor)" :role="itemAuthor.role"
                                        :signature="question.signatures.find(s => s.signerDid === itemAuthor.did)" compact />
                                    <PolicyBadge :policy="question.policy" :rights="question.rights" :status="question.status" compact />
                                </div>
                                <div class="palette-item__actions">
                                    <button type="button" class="small-btn" @click="showQuestion(question)">Подробнее</button>
                                    <button type="button" class="small-btn small-btn--primary" @click="addQuestion(question)">
                                        <Icon name="plus" :size="13" />Добавить вопрос
                                    </button>
                                </div>
                            </div>
                        </article>
                    </template>
                </section>
            </template>
        </div>

        <div v-else class="palette-body">
            <p v-if="notice" class="palette-notice" role="status">{{ notice }}</p>
            <p v-if="selectedQuestionNumber">Добавление в выбранный вопрос {{ selectedQuestionNumber }} как контекста</p>
            <small>В другое исследование переносятся только содержание утверждения и ссылки на исследования.</small>
            <div class="palette-upload-row">
                <button type="button" class="small-btn" :disabled="statementsLoading" @click="loadStatements">
                    <Icon name="refresh-cw" :size="13" />Обновить
                </button>
            </div>
            <p v-if="statementsLoading" role="status">Загрузка утверждений</p>
            <div v-else-if="statementsError" class="palette-error" role="alert">
                {{ statementsError }} <button type="button" @click="loadStatements">Повторить</button>
            </div>
            <p v-else-if="!visibleStatements.length" class="palette-empty">Доступных утверждений не найдено.</p>
            <article v-for="statement in visibleStatements" :key="statement.id + ':' + statement.version" class="palette-item">
                <span class="palette-grip" draggable="true" role="button" tabindex="0"
                    :aria-label="'Перетащить утверждение ' + statement.title"
                    title="Перетащить утверждение к вопросу" @dragstart="dragStatement($event, statement)">
                    <Icon name="sliders-horizontal" :size="14" />
                </span>
                <div class="palette-item__body">
                    <div class="palette-item__title">
                        <button type="button" class="link-btn" @click="showStatement(statement)">
                            <Icon name="circle-check" :size="14" />
                            {{ statement.title }}
                        </button>
                        <span class="palette-item__version">ред. {{ statement.version }}</span>
                    </div>
                    <p class="statement-context-excerpt">{{ statement.text }}</p>
                    <div class="palette-item__meta">
                        <span>исследований: {{ statementContextOf(statement).researchLinks.length }}</span>
                    </div>
                    <div class="palette-item__attribution">
                        <AuthorChip v-for="author in statement.authors" :key="author.did"
                            :agent="agentOf(author)" :role="author.role"
                            :signature="statement.signatures.find(s => s.signerDid === author.did)" compact />
                        <PolicyBadge :policy="statement.policy" :rights="statement.rights" :status="statement.status" compact />
                    </div>
                    <div class="palette-item__actions">
                        <button type="button" class="small-btn" @click="showStatement(statement)">Предпросмотр</button>
                        <router-link class="small-btn" :to="'/statement/' + statement.id + '/' + statement.version">
                            Открыть утверждение
                        </router-link>
                        <button type="button" class="small-btn small-btn--primary"
                            :disabled="!selectedQuestionId"
                            :title="selectedQuestionId ? 'Добавить утверждение как контекст вопроса' : 'Сначала выберите вопрос'"
                            @click="addStatement(statement)">
                            <Icon name="plus" :size="13" />Добавить{{ selectedQuestionNumber ? ' в вопрос ' + selectedQuestionNumber : '' }}
                        </button>
                    </div>
                </div>
            </article>
        </div>

        <n-modal :show="uploadShow" preset="card" title="Новый материал" style="width:min(620px,95vw)"
            @update:show="value => { if (!value) cancelUpload(); }">
            <div class="stack">
                <p v-if="pendingFile"><strong>{{ pendingFile.name }}</strong>, {{ Math.round(pendingFile.size / 1024) }} КБ</p>
                <div class="policy-draft-card">
                    <div class="panel-heading">
                        <strong>Политика нового материала</strong>
                        <span class="status-pill draft">Черновик политики, fixed=false</span>
                    </div>
                    <div v-if="uploadPermissions" class="policy-rights">
                        <label v-for="right in rightLabels" :key="right.key" class="policy-right" :title="right.hint">
                            <input type="checkbox" :checked="!!uploadPermissions[right.key]"
                                :aria-label="right.label"
                                @change="toggleUploadRight(right.key, ($event.target as HTMLInputElement).checked)" />
                            <span>{{ right.label }} <code class="identifier">{{ right.key }}</code></span>
                            <small>{{ right.hint }}</small>
                        </label>
                    </div>
                    <p class="policy-note">Перед подписью матрицу можно изменить. После подтверждения текущий агент подписывает материал, и политика фиксируется (fixed=true).</p>
                    <p v-if="agent" class="policy-note">Подпись: <AuthorChip :agent="agent" compact /></p>
                </div>
                <p v-if="uploadError" class="palette-error" role="alert">{{ uploadError }}</p>
                <div class="actions">
                    <button type="button" class="small-btn small-btn--primary" :disabled="uploading" @click="confirmUpload">
                        {{ uploading ? 'Подписание...' : 'Подтвердить и подписать' }}
                    </button>
                    <button type="button" class="small-btn" :disabled="uploading" @click="cancelUpload">Отмена</button>
                </div>
            </div>
        </n-modal>

        <MaterialPreviewModal v-model:show="previewShow" :api="api" :material="previewMaterial" />

        <n-modal v-model:show="questionShow" preset="card"
            :title="previewQuestion ? 'Вопрос контрагента' : 'Вопрос'" style="width:min(680px,95vw)">
            <div v-if="previewQuestion" class="stack">
                <p class="palette-question-full">{{ previewQuestion.text }}</p>
                <small>Версия {{ previewQuestion.version }}</small>
                <div class="palette-item__attribution">
                    <AuthorChip v-for="itemAuthor in previewQuestion.authors" :key="itemAuthor.did"
                        :agent="agentOf(itemAuthor)" :role="itemAuthor.role"
                        :signature="previewQuestion.signatures.find(s => s.signerDid === itemAuthor.did)" />
                    <PolicyBadge :policy="previewQuestion.policy" :rights="previewQuestion.rights" :status="previewQuestion.status" />
                </div>
                <div v-if="previewQuestion.materials.length" class="stack">
                    <strong>Материалы вопроса</strong>
                    <MaterialLine v-for="material in previewQuestion.materials" :key="material.id + ':' + material.version"
                        :material="material" show-policy @preview="previewFromQuestion" />
                </div>
                <div class="actions">
                    <button type="button" class="small-btn small-btn--primary" @click="addQuestion(previewQuestion)">
                        <Icon name="plus" :size="13" />Добавить вопрос
                    </button>
                    <button type="button" class="small-btn" @click="questionShow = false">Закрыть</button>
                </div>
            </div>
        </n-modal>

        <n-modal v-model:show="statementShow" preset="card" title="Утверждение как контекст" style="width:min(680px,95vw)">
            <div v-if="previewStatement && previewStatementContext" class="stack">
                <div>
                    <strong>{{ previewStatement.title }}</strong>
                    <small>редакция {{ previewStatement.version }}</small>
                </div>
                <p class="statement-context-full">{{ previewStatementContext.text }}</p>
                <div class="statement-context-links">
                    <strong>Ссылки на исследования</strong>
                    <span v-if="!previewStatementContext.researchLinks.length">Ссылок нет.</span>
                    <router-link v-for="link in previewStatementContext.researchLinks"
                        :key="link.research.id + ':' + link.research.version"
                        :to="'/research/' + link.research.id">
                        {{ link.title || link.research.id }}, версия {{ link.research.version }}
                    </router-link>
                </div>
                <p class="policy-note">В контекст другого исследования переносятся только это содержание и ссылки на исследования.</p>
                <div class="actions">
                    <button type="button" class="small-btn small-btn--primary"
                        :disabled="!selectedQuestionId" @click="addStatement(previewStatement)">
                        <Icon name="plus" :size="13" />Добавить контекст
                    </button>
                    <router-link class="small-btn" :to="'/statement/' + previewStatement.id + '/' + previewStatement.version">
                        Открыть утверждение
                    </router-link>
                    <button type="button" class="small-btn" @click="statementShow = false">Закрыть</button>
                </div>
            </div>
        </n-modal>
    </aside>
</template>
