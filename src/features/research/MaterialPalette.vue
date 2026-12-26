<script setup lang="ts">
import { computed, onMounted, ref, watch } from 'vue';
import { useRouter } from 'vue-router';
import { NModal, NPopover } from 'naive-ui';
import type {
    AgentRef, Counterparty, MaterialVersion, Permissions, PolicyDraft, ResearchApi, ResearchQuestion,
    Statement, StatementContext,
} from '../../api/research-model.ts';
import {
    agentOf, fullPermissions, rightLabels, sameVersion, statementContextOf,
} from '../../api/research-model.ts';
import AgentChip from '../../shared/AgentChip.vue';
import PolicyBadge from './PolicyBadge.vue';
import MaterialLine from './MaterialLine.vue';
import CopyableId from '../../shared/CopyableId.vue';
import Icon from '../../shared/Icon.vue';

const router = useRouter();
const props = defineProps<{
    api: ResearchApi;
    demo: boolean;
    selectedQuestionId?: string;
    selectedQuestionNumber?: number;
    selectedMaterials?: MaterialVersion[];
    selectedStatements?: StatementContext[];
}>();
const emit = defineEmits<{
    close: [];
    addMaterial: [material: MaterialVersion];
    removeMaterial: [material: MaterialVersion];
    addQuestion: [question: ResearchQuestion];
    addStatement: [statement: Statement];
    removeStatement: [statement: Statement];
    highlight: [value: { materials: MaterialVersion[]; question?: ResearchQuestion } | null];
    uploaded: [material: MaterialVersion];
}>();

const source = ref<'library' | 'counterparty' | 'statements'>('library');
const query = ref('');
const kind = ref<'' | 'document' | 'geojson' | 'question' | 'statement'>('');
const mode = ref<'fulltext' | 'semantic'>('fulltext');
const filterOpen = ref(false);
const kindOptions: { value: '' | 'document' | 'geojson' | 'question' | 'statement'; label: string }[] = [
    { value: '', label: 'Все типы' },
    { value: 'document', label: 'Документы' },
    { value: 'geojson', label: 'GeoJSON' },
    { value: 'question', label: 'Вопросы' },
    { value: 'statement', label: 'Утверждения' },
];
const filterTitle = computed(() => 'Фильтр: '
    + (kindOptions.find(option => option.value === kind.value)?.label ?? 'Все типы')
    + (source.value === 'library' ? ', ' + (mode.value === 'semantic' ? 'смысловой поиск' : 'полнотекстовый поиск') : ''));
const filterActive = computed(() => !!kind.value || (source.value === 'library' && mode.value === 'semantic'));
function chooseKind(value: typeof kind.value) {
    kind.value = value;
    filterOpen.value = false;
}
function chooseMode(value: typeof mode.value) {
    mode.value = value;
    filterOpen.value = false;
}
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
const selectedCounterpartyDid = ref('');
const visibleCounterparties = computed(() => counterparties.value.map(item => {
    const nameMatch = matchesQuery(item.agent.name);
    const materials = kind.value === 'question' || kind.value === 'statement'
        ? []
        : item.materials.filter(m => (nameMatch || materialMatches(m)) && (!kind.value || m.kind === kind.value));
    const questions = kind.value === 'document' || kind.value === 'geojson' || kind.value === 'statement'
        ? []
        : item.questions.filter(q => nameMatch || questionMatches(q));
    return {
        ...item,
        title: item.agent.name,
        nameMatch,
        materials,
        questions,
        hasMatches: nameMatch || materials.length > 0 || questions.length > 0,
    };
}).filter(item => item.hasMatches));
const selectedCounterparty = computed(() => visibleCounterparties.value.find(item =>
    item.agent.did === selectedCounterpartyDid.value) ?? visibleCounterparties.value[0]);
watch(visibleCounterparties, list => {
    if (!list.length) {
        selectedCounterpartyDid.value = '';
        return;
    }
    if (!list.some(item => item.agent.did === selectedCounterpartyDid.value)) {
        selectedCounterpartyDid.value = list[0].agent.did;
    }
}, { immediate: true });

function isMaterialAdded(material: MaterialVersion) {
    return (props.selectedMaterials ?? []).some(item =>
        item.id === material.id && sameVersion(item.version, material.version));
}
function isStatementAdded(statement: Statement) {
    return (props.selectedStatements ?? []).some(item =>
        item.id === statement.id && sameVersion(item.version, statement.version));
}
function toggleMaterial(material: MaterialVersion) {
    if (!props.selectedQuestionId) return;
    if (isMaterialAdded(material)) {
        emit('removeMaterial', material);
        notice.value = 'Материал «' + material.name + '» убран из вопроса.';
    } else {
        emit('addMaterial', material);
    }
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
    void router.push({ name: 'material', params: { id: material.id, version: material.version } });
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
function toggleStatement(statement: Statement) {
    if (!props.selectedQuestionId) return;
    if (isStatementAdded(statement)) {
        emit('removeStatement', statement);
        statementShow.value = false;
        notice.value = 'Утверждение убрано из вопроса.';
    } else {
        emit('addStatement', statement);
        statementShow.value = false;
        notice.value = 'Утверждение добавлено к вопросу: перенесены только содержание и ссылки на исследования.';
    }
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
        <header class="research-palette__head palette-top">
            <div class="palette-top__lead">
                <h2>Материалы</h2>
                <div class="palette-sources" role="tablist" aria-label="Источник материалов">
                    <button type="button" role="tab" :aria-selected="source === 'library'"
                        @click="source = 'library'">
                        <Icon name="library" :size="13" />Моя библиотека
                    </button>
                    <button type="button" role="tab" :aria-selected="source === 'counterparty'"
                        @click="source = 'counterparty'">
                        <Icon name="user" :size="13" />Контрагенты
                    </button>
                    <button type="button" role="tab" :aria-selected="source === 'statements'"
                        @click="source = 'statements'">
                        <Icon name="statement" :size="13" />Утверждения
                    </button>
                </div>
            </div>
            <div class="palette-top__tools">
                <input v-model="query" type="search" class="palette-search"
                    aria-label="Поиск по названию и содержимому" placeholder="Поиск..." />
                <n-popover v-model:show="filterOpen" trigger="click" placement="bottom-end" :show-arrow="false" raw>
                    <template #trigger>
                        <button type="button" class="icon-btn palette-filter-btn" :class="{ active: filterActive }"
                            :aria-label="filterTitle" :title="filterTitle">
                            <Icon name="filter" :size="15" />
                        </button>
                    </template>
                    <div class="palette-filter-menu" role="menu" aria-label="Фильтр палитры">
                        <strong>Тип объекта</strong>
                        <button v-for="option in kindOptions" :key="option.value" type="button"
                            role="menuitemradio" :aria-checked="kind === option.value"
                            :class="{ chosen: kind === option.value }" @click="chooseKind(option.value)">
                            <span>{{ option.label }}</span>
                            <Icon v-if="kind === option.value" name="check" :size="14" />
                        </button>
                        <template v-if="source === 'library'">
                            <strong>Способ поиска</strong>
                            <button type="button" role="menuitemradio" :aria-checked="mode === 'fulltext'"
                                :class="{ chosen: mode === 'fulltext' }" @click="chooseMode('fulltext')">
                                <span>Полнотекстовый</span>
                                <Icon v-if="mode === 'fulltext'" name="check" :size="14" />
                            </button>
                            <button type="button" role="menuitemradio" :aria-checked="mode === 'semantic'"
                                :class="{ chosen: mode === 'semantic' }" @click="chooseMode('semantic')">
                                <span>Смысловой</span>
                                <Icon v-if="mode === 'semantic'" name="check" :size="14" />
                            </button>
                        </template>
                    </div>
                </n-popover>
                <button type="button" class="icon-btn" aria-label="Закрыть палитру" title="Закрыть палитру"
                    @click="emit('close')"><Icon name="x" :size="15" /></button>
            </div>
        </header>
        <div class="palette-hint">
            <small v-if="selectedQuestionNumber">Добавление в выбранный вопрос {{ selectedQuestionNumber }}</small>
            <small v-else-if="source === 'library'">Выберите карточку вопроса, чтобы добавлять материалы кнопкой +</small>
            <small v-else-if="source === 'counterparty'">Материалы и вопросы доступных контрагентов</small>
            <small v-else>Утверждения можно добавить к выбранному вопросу</small>
        </div>

        <div v-if="source === 'library'" class="palette-body">
            <div class="palette-upload-row">
                <label class="action action--primary upload">
                    <Icon name="upload" :size="14" />Загрузить файл
                    <input type="file" :accept="demo ? '.txt,.md,.geojson' : '.txt,.md,.geojson,.pdf'" :disabled="uploading"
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
                <div class="palette-item__body">
                    <div class="palette-item__title">
                        <button type="button" class="link-btn" @click="showPreview(material)">
                            <Icon :name="material.kind === 'geojson' ? 'map' : 'file-text'" :size="14"
                                class="palette-index-icon"
                                :class="material.indexStatus === 'indexed' ? 'palette-index-icon--indexed' : 'palette-index-icon--muted'" />
                            {{ material.name }}
                        </button>
                        <span class="palette-item__version">ред. {{ material.version }}</span>
                    </div>
                    <div v-if="material.kind === 'geojson' && material.hasGeometry" class="palette-item__meta">
                        <span>есть геометрия</span>
                    </div>
                    <div class="palette-item__attribution">
                        <AgentChip :agent="material.author" :signature="material.signatures.at(-1)" compact />
                        <PolicyBadge :policy="material.policy" :rights="material.rights" :status="material.status" compact />
                    </div>
                    <div class="palette-item__actions">
                        <button type="button" class="small-btn palette-icon-btn" aria-label="Предпросмотр материала"
                            :title="'Предпросмотр: ' + material.name" @click="showPreview(material)">
                            <Icon name="eye" :size="15" />
                        </button>
                        <button v-if="isMaterialAdded(material)" type="button"
                            class="small-btn palette-remove-btn" :disabled="!selectedQuestionId"
                            :title="selectedQuestionId ? 'Убрать материал из выбранного вопроса' : 'Сначала выберите вопрос'"
                            @click="toggleMaterial(material)">
                            <Icon name="minus" :size="13" />Убрать
                        </button>
                        <button v-else type="button" class="small-btn small-btn--primary"
                            :disabled="!selectedQuestionId"
                            :title="selectedQuestionId ? 'Добавить материал в выбранный вопрос' : 'Сначала выберите вопрос'"
                            @click="toggleMaterial(material)">
                            <Icon name="plus" :size="13" />Добавить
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
            <p v-else-if="!visibleCounterparties.length" class="palette-empty">Доступных объектов не найдено.</p>
            <template v-else>
                <div class="counterparty-picker" role="tablist" aria-label="Выбор контрагента">
                    <span class="counterparty-picker__label">Контрагент</span>
                    <div class="counterparty-picker__list">
                        <button v-for="item in visibleCounterparties" :key="item.agent.did" type="button"
                            role="tab" class="counterparty-choice"
                            :aria-selected="selectedCounterparty?.agent.did === item.agent.did"
                            @click="selectedCounterpartyDid = item.agent.did">
                            <span class="counterparty-choice__icon"><Icon name="user" :size="14" /></span>
                            <span class="counterparty-choice__text">
                                <strong>{{ item.agent.name }}</strong>
                                <small>{{ item.relation }}</small>
                            </span>
                        </button>
                    </div>
                </div>
                <section v-if="selectedCounterparty" class="counterparty-card">
                    <header class="counterparty-card__head">
                        <strong>{{ selectedCounterparty.agent.name }}</strong>
                        <small>{{ selectedCounterparty.relation }}</small>
                        <CopyableId :value="selectedCounterparty.agent.did" label="DID контрагента" compact />
                    </header>
                    <template v-if="selectedCounterparty.materials.length">
                        <h3>Материалы</h3>
                        <article v-for="material in selectedCounterparty.materials" :key="material.id" class="palette-item"
                            @mouseenter="highlightMaterial(material)" @mouseleave="clearHighlight">
                            <div class="palette-item__body">
                                <div class="palette-item__title">
                                    <button type="button" class="link-btn" @click="showPreview(material)">
                                        <Icon :name="material.kind === 'geojson' ? 'map' : 'file-text'" :size="14"
                                            class="palette-index-icon"
                                            :class="material.indexStatus === 'indexed' ? 'palette-index-icon--indexed' : 'palette-index-icon--muted'" />
                                        {{ material.name }}
                                    </button>
                                    <span class="palette-item__version">ред. {{ material.version }}</span>
                                </div>
                                <div v-if="material.kind === 'geojson' && material.hasGeometry" class="palette-item__meta">
                                    <span>есть геометрия</span>
                                </div>
                                <div class="palette-item__attribution">
                                    <AgentChip :agent="material.author" :signature="material.signatures.at(-1)" compact />
                                    <PolicyBadge :policy="material.policy" :rights="material.rights" :status="material.status" compact />
                                </div>
                                <div class="palette-item__actions">
                                    <button type="button" class="small-btn palette-icon-btn" aria-label="Предпросмотр материала"
                                        :title="'Предпросмотр: ' + material.name" @click="showPreview(material)">
                                        <Icon name="eye" :size="15" />
                                    </button>
                                    <button v-if="isMaterialAdded(material)" type="button"
                                        class="small-btn palette-remove-btn" :disabled="!selectedQuestionId"
                                        :title="selectedQuestionId ? 'Убрать материал из выбранного вопроса' : 'Сначала выберите вопрос'"
                                        @click="toggleMaterial(material)">
                                        <Icon name="minus" :size="13" />Убрать
                                    </button>
                                    <button v-else type="button" class="small-btn small-btn--primary"
                                        :disabled="!selectedQuestionId"
                                        :title="selectedQuestionId ? 'Добавить материал в выбранный вопрос' : 'Сначала выберите вопрос'"
                                        @click="toggleMaterial(material)">
                                        <Icon name="plus" :size="13" />Добавить
                                    </button>
                                </div>
                            </div>
                        </article>
                    </template>
                    <template v-if="selectedCounterparty.questions.length">
                        <h3>Вопросы</h3>
                        <article v-for="question in selectedCounterparty.questions" :key="question.id"
                            class="palette-item palette-item--question"
                            @mouseenter="highlightQuestion(question)" @mouseleave="clearHighlight">
                            <div class="palette-item__body">
                                <button type="button" class="link-btn palette-question-text" @click="showQuestion(question)">
                                    {{ question.text }}
                                </button>
                                <div class="palette-item__meta">
                                    <span>версия {{ question.version }}</span>
                                    <span>{{ question.materials.length }} матер.</span>
                                </div>
                                <div class="palette-item__attribution">
                                    <AgentChip v-for="itemAuthor in question.authors" :key="itemAuthor.did"
                                        :agent="agentOf(itemAuthor)" :role="itemAuthor.role"
                                        :signature="question.signatures.find(s => s.signerDid === itemAuthor.did)" compact />
                                    <PolicyBadge :policy="question.policy" :rights="question.rights" :status="question.status" compact />
                                </div>
                                <div class="palette-item__actions">
                                    <button type="button" class="small-btn palette-icon-btn" aria-label="Подробнее о вопросе"
                                        title="Подробнее о вопросе" @click="showQuestion(question)">
                                        <Icon name="eye" :size="15" />
                                    </button>
                                    <button type="button" class="small-btn small-btn--primary" @click="addQuestion(question)">
                                        <Icon name="plus" :size="13" />Добавить вопрос
                                    </button>
                                </div>
                            </div>
                        </article>
                    </template>
                    <p v-if="!selectedCounterparty.materials.length && !selectedCounterparty.questions.length" class="palette-empty">
                        У контрагента нет доступных объектов по текущему фильтру.
                    </p>
                </section>
            </template>
        </div>

        <div v-else class="palette-body">
            <p v-if="notice" class="palette-notice" role="status">{{ notice }}</p>
            <div class="palette-upload-row">
                <small>В другое исследование переносятся только содержание утверждения и ссылки на исследования.</small>
                <button type="button" class="small-btn" :disabled="statementsLoading" @click="loadStatements">
                    <Icon name="refresh-cw" :size="13" />Обновить
                </button>
            </div>
            <p v-if="statementsLoading" role="status">Загрузка утверждений</p>
            <div v-else-if="statementsError" class="palette-error" role="alert">
                {{ statementsError }} <button type="button" @click="loadStatements">Повторить</button>
            </div>
            <p v-else-if="!visibleStatements.length" class="palette-empty">Доступных утверждений не найдено.</p>
            <article v-for="statement in visibleStatements" :key="statement.id + ':' + statement.version"
                class="palette-item palette-item--statement">
                <div class="palette-item__body palette-statement">
                    <div class="palette-statement__main">
                        <div class="palette-statement__head">
                            <button type="button" class="link-btn palette-statement__title" @click="showStatement(statement)">
                                <Icon name="circle-check" :size="15" />
                                <span>{{ statement.title }}</span>
                            </button>
                            <span class="palette-item__version">ред. {{ statement.version }}</span>
                        </div>
                        <div class="palette-item__attribution">
                            <AgentChip v-for="author in statement.authors" :key="author.did"
                                :agent="agentOf(author)" :role="author.role"
                                :signature="statement.signatures.find(s => s.signerDid === author.did)" compact />
                            <PolicyBadge :policy="statement.policy" :rights="statement.rights" :status="statement.status" compact />
                        </div>
                    </div>
                    <div class="palette-item__actions palette-statement__actions">
                        <button type="button" class="small-btn palette-icon-btn" aria-label="Предпросмотр утверждения"
                            :title="'Предпросмотр: ' + statement.title" @click="showStatement(statement)">
                            <Icon name="eye" :size="15" />
                        </button>
                        <router-link class="small-btn palette-icon-btn" :to="'/statement/' + statement.id + '/' + statement.version"
                            aria-label="Открыть утверждение" title="Открыть утверждение">
                            <Icon name="external-link" :size="15" />
                        </router-link>
                        <button v-if="isStatementAdded(statement)" type="button"
                            class="small-btn palette-remove-btn" :disabled="!selectedQuestionId"
                            :title="selectedQuestionId ? 'Убрать утверждение из выбранного вопроса' : 'Сначала выберите вопрос'"
                            @click="toggleStatement(statement)">
                            <Icon name="minus" :size="13" />Убрать
                        </button>
                        <button v-else type="button" class="small-btn small-btn--primary"
                            :disabled="!selectedQuestionId"
                            :title="selectedQuestionId ? 'Добавить утверждение в выбранный вопрос' : 'Сначала выберите вопрос'"
                            @click="toggleStatement(statement)">
                            <Icon name="plus" :size="13" />Добавить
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
                        <span class="status-pill draft">Черновик политики</span>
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
                    <p class="policy-note">Перед подписью права можно изменить. После подтверждения текущий агент подписывает материал, и права фиксируются.</p>
                    <p v-if="agent" class="policy-note">Подпись: <AgentChip :agent="agent" compact /></p>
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

        <n-modal v-model:show="questionShow" preset="card"
            :title="previewQuestion ? 'Вопрос контрагента' : 'Вопрос'" style="width:min(680px,95vw)">
            <div v-if="previewQuestion" class="stack">
                <p class="palette-question-full">{{ previewQuestion.text }}</p>
                <small>Версия {{ previewQuestion.version }}</small>
                <div class="palette-item__attribution">
                    <AgentChip v-for="itemAuthor in previewQuestion.authors" :key="itemAuthor.did"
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

        <n-modal v-model:show="statementShow" preset="card" title="Утверждение" style="width:min(680px,95vw)">
            <div v-if="previewStatement && previewStatementContext" class="statement-preview">
                <header class="statement-preview__head">
                    <span class="statement-preview__icon"><Icon name="circle-check" :size="20" /></span>
                    <div class="statement-preview__title">
                        <strong>{{ previewStatement.title }}</strong>
                        <span class="edition-badge">редакция {{ previewStatement.version }}</span>
                    </div>
                </header>
                <div class="statement-preview__attribution">
                    <AgentChip v-for="author in previewStatement.authors" :key="author.did"
                        :agent="agentOf(author)" :role="author.role"
                        :signature="previewStatement.signatures.find(s => s.signerDid === author.did)" compact />
                    <PolicyBadge :policy="previewStatement.policy" :rights="previewStatement.rights" :status="previewStatement.status" compact />
                </div>
                <blockquote class="statement-preview__text">{{ previewStatementContext.text }}</blockquote>
                <section class="statement-preview__links" aria-label="Ссылки на исследования">
                    <strong>Ссылки на исследования</strong>
                    <span v-if="!previewStatementContext.researchLinks.length" class="statement-preview__empty">Ссылок нет.</span>
                    <router-link v-for="link in previewStatementContext.researchLinks"
                        :key="link.research.id + ':' + link.research.version"
                        class="statement-preview__link"
                        :to="'/research/' + link.research.id">
                        <Icon name="research" :size="14" />
                        <span>{{ link.title || 'Исследование без названия' }}, версия {{ link.research.version }}</span>
                        <Icon name="chevron-right" :size="14" />
                    </router-link>
                </section>
                <p class="policy-note">В другое исследование переносятся только содержание утверждения и ссылки на исследования.</p>
                <div class="actions statement-preview__actions">
                    <button v-if="isStatementAdded(previewStatement)" type="button"
                        class="small-btn palette-remove-btn" :disabled="!selectedQuestionId"
                        :title="selectedQuestionId ? 'Убрать утверждение из выбранного вопроса' : 'Сначала выберите вопрос'"
                        @click="toggleStatement(previewStatement)">
                        <Icon name="minus" :size="13" />Убрать
                    </button>
                    <button v-else type="button" class="small-btn small-btn--primary"
                        :disabled="!selectedQuestionId"
                        :title="selectedQuestionId ? 'Добавить утверждение в выбранный вопрос' : 'Сначала выберите вопрос'"
                        @click="toggleStatement(previewStatement)">
                        <Icon name="plus" :size="13" />Добавить
                    </button>
                    <router-link class="small-btn palette-icon-btn"
                        :to="'/statement/' + previewStatement.id + '/' + previewStatement.version"
                        aria-label="Открыть утверждение" title="Открыть утверждение">
                        <Icon name="external-link" :size="15" />
                    </router-link>
                    <button type="button" class="small-btn" @click="statementShow = false">Закрыть</button>
                </div>
            </div>
        </n-modal>
    </aside>
</template>
