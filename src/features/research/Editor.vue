<script setup lang="ts">
import { computed, nextTick, onMounted, onUnmounted, ref, watch } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import { NAlert, NModal, NPopover } from 'naive-ui';
import { ApiError, isRouteUnavailable } from '../../api/api.ts';
import {
    agentOf, canDerive, canSupplement, cloneMaterial, clonePolicy, cloneQuestion, cloneStatementContext,
    fullPermissions, issuesFromFieldErrors, launchBlockReason, materialHasNewer, policyExplanation, questionEditable,
    readinessIssues, readySummary, runStateLabels, sameVersion, statementContextOf, studyEditable, unfinishedRun, versionLabel,
    type AgentRef, type DivergenceView, type ExtraField, type MaterialVersion, type Policy,
    type ReadinessIssue, type ResearchApi, type ResearchQuestion, type ResearchReport, type ResearchRun,
    type ResearchStudy, type StartRunOptions, type Statement, type StatementContext,
    type StudySnapshot,
} from '../../api/research-model.ts';
import { createResearchDraft } from './editor-draft.ts';
import Icon from '../../shared/Icon.vue';
import QuestionCard from './QuestionCard.vue';
import MaterialPalette from './MaterialPalette.vue';
import RightPulse from './RightPulse.vue';
import RunsTab from './RunsTab.vue';
import AgentChip from '../../shared/AgentChip.vue';
import ConfirmDialog from '../../shared/ConfirmDialog.vue';
import PolicyBadge from './PolicyBadge.vue';
import MaterialLine from './MaterialLine.vue';
import ResearchMapPanel from './ResearchMapPanel.vue';

import { useEditorGeo } from './useEditorGeo.ts';
import { useEditorQuestions } from './useEditorQuestions.ts';
import { useEditorRuns } from './useEditorRuns.ts';

const router = useRouter();
const route = useRoute();
const props = defineProps<{
    api: ResearchApi;
    demo: boolean;
    id?: string;
    active: boolean;
    uid: number;
    run?: string;
}>();
const emit = defineEmits<{
    expired: [];
    saved: [id: string];
    refresh: [];
    report: [id: string];
    open: [id: string];
    event: [text: string, error: boolean];
}>();

const loading = ref(true);
const loadError = ref('');
const agent = ref<AgentRef>();
const selectedQuestionId = ref<string>();
const collapsed = ref<Record<string, boolean>>({});
type EditorTab = 'questions' | 'materials' | 'launch' | 'map' | 'runs';
const editorTabs: EditorTab[] = ['questions', 'materials', 'launch', 'map', 'runs'];
function tabFromQuery(): EditorTab | undefined {
    const value = route.query.tab;
    return typeof value === 'string' && editorTabs.includes(value as EditorTab) ? value as EditorTab : undefined;
}
const tab = ref<EditorTab>('questions');
function openTab(next: EditorTab) {
    tab.value = next;
}
const notice = ref('');
const noticeError = ref(false);
const actionBusy = ref(false);
const divergence = ref<DivergenceView | null>(null);

const draft = createResearchDraft(props.api, {
    onExpired: () => emit('expired'),
    onSaved: (id, clean) => {
        emit('saved', id);
        if (clean && props.id) {
            void props.api.divergence(String(props.id)).then(value => { divergence.value = value; }).catch(() => {});
        }
    },
    onRefresh: () => emit('refresh'),
});
const {
    study, etag, dirty, saving, saveError, conflict, serverIssues,
    markChanged, save: saveDocument, discard: discardDocument, applySnapshot: applyDraftSnapshot,
} = draft;
const titleInput = ref<HTMLInputElement>();
const addQuestionButton = ref<HTMLButtonElement>();
const questionListRef = ref<HTMLElement>();

const {
    history, reports, runsLoading, runsError, activeRun, starting,
    loadRuns, startRun, retryActiveRun, dispose: disposeRuns,
} = useEditorRuns({
    api: props.api,
    studyId: () => props.id,
    study,
    dirty,
    saveError,
    serverIssues,
    divergence,
    isDisposed: () => disposed,
    getLoadNumber: () => loadNumber,
    onExpired: () => emit('expired'),
    onRefresh: () => emit('refresh'),
    onEvent: (text, error) => emit('event', text, error),
    showNotice,
    messageFor,
});

const {
    hoverHighlight, pinnedMaterialKeys, mapLayers, activeMapIds, geoKey, ensureGeo,
} = useEditorGeo({
    api: props.api,
    study,
    isDisposed: () => disposed,
    onExpired: () => emit('expired'),
    showNotice,
});

const {
    deleteTarget, dropIndex, dropOnQuestion, dropReason,
    toggleAllCollapsed, toggleQuestion, updateQuestionText, updateQuestionPolicy, focusQuestion,
    addQuestion, confirmDelete, removeMaterial, removeStatementContext, updateMaterial, addMaterialToQuestion,
    showOnMap, onQuestionHover, onCardDragOver, onCardDrop, onCardDragLeave, onQuestionDragStart,
    onListDragOver, onListDrop, onListDragLeave, onQuestionMenu,
    onPaletteAddMaterial, onPaletteAddQuestion, onPaletteAddStatement, onPaletteHighlight,
} = useEditorQuestions({
    api: props.api,
    study,
    etag,
    dirty,
    saveError,
    actionBusy,
    agent,
    selectedQuestionId,
    collapsed,
    openTab,
    hoverHighlight,
    pinnedMaterialKeys,
    questionListRef,
    addQuestionButton,
    ensureGeo,
    geoKey,
    markChanged,
    showNotice,
    messageFor,
    applySnapshot,
    onExpired: () => emit('expired'),
    onRefresh: () => emit('refresh'),
});

let loadNumber = 0;
let noticeTimer: ReturnType<typeof setTimeout>;
let disposed = false;

const status = computed(() => {
    if (loading.value) return 'Загрузка...';
    if (saving.value) return 'Сохранение...';
    if (saveError.value) return conflict.value ? 'Конфликт версий' : 'Ошибка сохранения';
    if (dirty.value) return 'Есть несохранённые изменения';
    if (!study.value) return '';
    if (study.value.status === 'draft') return 'Черновик';
    return 'Сохранено, версия ' + versionLabel(study.value.version);
});
const titleEditable = computed(() => !!study.value && studyEditable(study.value));
const selectedQuestion = computed(() => study.value?.questions.find(question => question.id === selectedQuestionId.value));
const selectedQuestionNumber = computed(() => {
    const index = study.value?.questions.findIndex(question => question.id === selectedQuestionId.value) ?? -1;
    return index >= 0 ? index + 1 : undefined;
});
function removePaletteMaterial(material: MaterialVersion) {
    if (selectedQuestion.value) removeMaterial(selectedQuestion.value, material);
}
function removePaletteStatement(statement: Statement) {
    if (selectedQuestion.value) removeStatementContext(selectedQuestion.value, statementContextOf(statement));
}
const materialsCount = computed(() => study.value?.questions.reduce((sum, question) => sum + question.materials.length, 0) ?? 0);
const allCollapsed = computed(() => !!study.value && study.value.questions.length > 0
    && study.value.questions.every(question => collapsed.value[question.id]));
const lastSuccessfulRun = computed(() => history.value.find(run => run.state === 'succeeded'));
const lastReport = computed(() => {
    const run = lastSuccessfulRun.value;
    if (!run) return undefined;
    return reports.value.find(report => report.runId === run.id)
        ?? reports.value.slice().sort((a, b) => b.createdAt.localeCompare(a.createdAt))[0];
});
const allReadinessIssues = computed(() => {
    if (!study.value) return [];
    const merged = [...readinessIssues(study.value), ...serverIssues.value];
    const seen = new Set<string>();
    return merged.filter(issue => !seen.has(issue.id) && seen.add(issue.id));
});
const canRun = computed(() => !!study.value && !launchBlockReason(study.value)
    && allReadinessIssues.value.length === 0 && !saving.value && !starting.value
    && !unfinishedRun(activeRun.value));
const editorEditable = computed(() => !!study.value && !loading.value && !loadError.value && !saving.value && !conflict.value);
const locked = computed(() => loading.value || saving.value || !!loadError.value || conflict.value);

function showNotice(text: string, error = false) {
    notice.value = text;
    noticeError.value = error;
    clearTimeout(noticeTimer);
    if (!error) {
        noticeTimer = setTimeout(() => {
            if (notice.value === text) notice.value = '';
        }, 4500);
    }
}
function messageFor(error: unknown, fallback: string) {
    if (error instanceof ApiError && error.status === 401) {
        emit('expired');
        return fallback;
    }
    if (isRouteUnavailable(error)) return 'Сервис новой модели исследования ещё не подключён.';
    if (error instanceof ApiError && error.status === 403) return 'Политика запрещает это действие.';
    if (error instanceof ApiError && error.status === 412) return 'Исследование изменилось в другой вкладке.';
    if (error instanceof ApiError && error.status === 409) return 'Состояние изменилось. Обновите данные и повторите.';
    if (error instanceof ApiError && error.status === 422) return 'Проверьте данные: часть изменений не прошла проверку.';
    return fallback;
}

function applySnapshot(snapshot: StudySnapshot) {
    applyDraftSnapshot(snapshot);
    if (study.value?.questions.length && !study.value.questions.some(question => question.id === selectedQuestionId.value)) {
        selectedQuestionId.value = study.value.questions[0].id;
    }
}

async function achievedView(id: string) {
    try {
        const statements = await props.api.statements();
        const statement = statements
            .filter(item => item.results.some(source => source.research.id === id))
            .sort((a, b) => b.createdAt.localeCompare(a.createdAt))[0];
        if (statement) {
            return { name: 'statement', params: { id: statement.id, version: statement.version } };
        }
    } catch { /* без доступа к утверждениям остаётся следующий уровень */ }
    const run = history.value.find(item => item.state === 'succeeded' && item.id === study.value?.latestSuccessfulRunId)
        ?? history.value.find(item => item.state === 'succeeded');
    if (run) return { name: 'result', params: { id, run: run.id + ':' + run.version } };
    return undefined;
}

async function load(showRefresh = true) {
    const seq = ++loadNumber;
    disposeRuns();
    loading.value = true;
    loadError.value = '';
    draft.beginLoad();
    activeRun.value = undefined;
    hoverHighlight.value = null;
    pinnedMaterialKeys.value = [];
    const requestedTab = tabFromQuery();
    try {
        if (!props.id) throw new ApiError(404, 'not_found');
        const [saved, me] = await Promise.all([props.api.get(String(props.id)), props.api.currentAgent()]);
        if (seq !== loadNumber || disposed) return;
        applyDraftSnapshot(saved);
        agent.value = me;
        collapsed.value = {};
        selectedQuestionId.value = study.value?.questions[0]?.id;
        if (requestedTab) tab.value = requestedTab;
        else if (props.run) tab.value = 'runs';
        await loadRuns(seq);
        if (seq !== loadNumber || disposed) return;
        if (!requestedTab && !props.run) {
            const target = await achievedView(saved.data.id);
            if (seq !== loadNumber || disposed) return;
            if (target) {
                await router.replace(target);
                return;
            }
        }
        if (showRefresh) emit('refresh');
    } catch (error) {
        if (seq !== loadNumber || disposed) return;
        if (error instanceof ApiError && error.status === 401) emit('expired');
        else if (error instanceof ApiError && error.status === 404) {
            loadError.value = 'Исследование не найдено или доступ к нему потерян.';
        } else loadError.value = messageFor(error, 'Не удалось открыть исследование.');
    } finally {
        if (seq === loadNumber) loading.value = false;
    }
}
function saveNow(): Promise<boolean> {
    return saveDocument();
}
const flush = saveNow;

function discardChanges() {
    if (!discardDocument()) return;
    if (study.value?.questions.length && !study.value.questions.some(question => question.id === selectedQuestionId.value)) {
        selectedQuestionId.value = study.value.questions[0].id;
    }
    showNotice('Несохранённые изменения отменены.');
}

function changed() {
    markChanged();
}

async function retrySave() {
    await saveNow();
}

const leaveOpen = ref(false);
let leaveResolve: ((value: boolean) => void) | undefined;

function resolveLeave(value: boolean) {
    leaveOpen.value = false;
    const resolve = leaveResolve;
    leaveResolve = undefined;
    resolve?.(value);
}

function askLeave(): Promise<boolean> {
    if (leaveResolve) {
        return new Promise(resolve => {
            const previous = leaveResolve!;
            leaveResolve = value => {
                previous(value);
                resolve(value);
            };
        });
    }
    leaveOpen.value = true;
    return new Promise(resolve => { leaveResolve = resolve; });
}

function leaveCancel() {
    resolveLeave(false);
}

function leaveDiscard() {
    discardChanges();
    resolveLeave(true);
}

async function leaveSave() {
    const ok = await saveNow();
    resolveLeave(ok);
}

function onTitleInput(event: Event) {
    if (!study.value) return;
    study.value.title = (event.target as HTMLInputElement).value;
    changed();
}
function onTitleBlocked() {
    if (!study.value) return;
    showNotice(policyExplanation(study.value, 'edit'), true);
}
function updateStudyPolicy(policy: Policy) {
    if (!study.value || study.value.status !== 'draft' || study.value.policy.fixed) return;
    study.value.policy = clonePolicy(policy);
    changed();
}
function updateExtra(id: string, value: string | number | boolean | null) {
    if (!study.value) return;
    if (!studyEditable(study.value)) {
        showNotice(policyExplanation(study.value, 'edit'), true);
        return;
    }
    study.value.extraFields = { ...(study.value.extraFields ?? {}), [id]: value };
    changed();
}
function extraValue(field: ExtraField) {
    return study.value?.extraFields?.[field.id] ?? (field.kind === 'boolean' ? false : '');
}

function openPreview(material: MaterialVersion) {
    void router.push({ name: 'material', params: { id: material.id, version: material.version } });
}
const headerMenu = computed(() => {
    const current = study.value;
    if (!current) return [];
    const singleReason = current.questions.length !== 1 ? 'Сначала оставьте в исследовании ровно один вопрос' : '';
    const templateReason = !current.owned ? 'Шаблон сохраняется только из собственного исследования'
        : current.status === 'draft' ? 'Сначала сохраните и подпишите исследование' : singleReason;
    const deriveReason = current.status === 'draft' ? 'Сначала сохраните исследование'
        : !canDerive(current) ? policyExplanation(current, 'derive') : singleReason;
    const archiveReason = !current.owned ? 'Архивировать может только владелец исследования' : '';
    return [
        { id: 'template', label: 'Сохранить как шаблон', disabled: !!templateReason, reason: templateReason },
        { id: 'duplicate', label: 'Дублировать', disabled: !!deriveReason, reason: deriveReason },
        { id: 'archive', label: current.archived ? 'Восстановить из архива' : 'Архивировать', disabled: !!archiveReason, reason: archiveReason },
    ];
});
const headerConfirm = ref<{ action: string; title: string; message: string; confirmLabel: string; danger: boolean } | null>(null);

function headerAction(action: string) {
    if (!study.value || actionBusy.value) return;
    const item = headerMenu.value.find(entry => entry.id === action);
    if (item?.disabled) {
        showNotice(item.reason || 'Действие недоступно.', true);
        return;
    }
    if (dirty.value) {
        showNotice('Сохраните исследование перед действием.', true);
        return;
    }
    if (saveError.value) {
        showNotice('Сначала устраните ошибку сохранения.', true);
        return;
    }
    const title = study.value.title || 'Без названия';
    if (action === 'template') {
        headerConfirm.value = {
            action,
            title: 'Сохранить как шаблон?',
            message: 'Исследование «' + title + '» будет сохранено как шаблон для новых работ.',
            confirmLabel: 'Да, сохранить шаблон',
            danger: false,
        };
    } else if (action === 'duplicate') {
        headerConfirm.value = {
            action,
            title: 'Дублировать исследование?',
            message: 'Будет создана копия исследования «' + title + '» с текущим вопросом и материалами.',
            confirmLabel: 'Да, дублировать',
            danger: false,
        };
    } else if (action === 'archive') {
        const restore = !!study.value.archived;
        headerConfirm.value = {
            action,
            title: restore ? 'Восстановить из архива?' : 'Архивировать исследование?',
            message: 'Исследование «' + title + '» ' + (restore ? 'вернётся в список активных.' : 'будет перенесено в архив.'),
            confirmLabel: restore ? 'Да, восстановить' : 'Да, архивировать',
            danger: !restore,
        };
    }
}

async function confirmHeaderAction() {
    const pending = headerConfirm.value;
    if (!pending) return;
    headerConfirm.value = null;
    await executeHeaderAction(pending.action);
}

async function executeHeaderAction(action: string) {
    if (!study.value || actionBusy.value) return;
    actionBusy.value = true;
    try {
        if (!study.value) return;
        if (action === 'template') {
            const template = await props.api.saveAsTemplate(study.value.id, study.value.version);
            showNotice('Шаблон «' + template.title + '» сохранён.');
        } else if (action === 'duplicate') {
            const snapshot = await props.api.create({ kind: 'copy', id: study.value.id, version: study.value.version });
            emit('open', snapshot.data.id);
            emit('refresh');
        } else if (action === 'archive') {
            const snapshot = await props.api.setArchived(study.value.id, !study.value.archived, etag.value);
            applySnapshot(snapshot);
            showNotice(snapshot.data.archived ? 'Исследование архивировано.' : 'Исследование восстановлено из архива.');
            emit('refresh');
        }
    } catch (error) {
        if (!(error instanceof ApiError && error.status === 401)) {
            showNotice(messageFor(error, 'Не удалось выполнить действие.'), true);
        }
    } finally {
        actionBusy.value = false;
    }
}
async function jumpToIssue(issue: ReadinessIssue) {
    if (!study.value) return;
    if (issue.target.kind === 'title') {
        await nextTick();
        titleInput.value?.focus();
        titleInput.value?.scrollIntoView({ block: 'nearest' });
        return;
    }
    if (issue.target.kind === 'questions') {
        openTab('questions');
        if (!study.value.questions.length) {
            await addQuestion();
            return;
        }
        await nextTick();
        addQuestionButton.value?.focus();
        addQuestionButton.value?.scrollIntoView({ block: 'nearest' });
        return;
    }
    if (issue.target.kind !== 'question') return;
    const questionId = issue.target.questionId;
    const question = study.value.questions.find(item => item.id === questionId);
    if (!question) return;
    openTab('questions');
    collapsed.value = { ...collapsed.value, [question.id]: false };
    selectedQuestionId.value = question.id;
    await focusQuestion(question.id, questionEditable(question));
}

function selectQuestion(id: string) {
    selectedQuestionId.value = id;
    if (collapsed.value[id]) collapsed.value = { ...collapsed.value, [id]: false };
}

function section(name: string) {
    if (name === 'history' || name === 'runs') {
        openTab('runs');
        void loadRuns();
        return;
    }
    if (name === 'materials') {
        openTab('materials');
        return;
    }
    if (name === 'launch') {
        openTab('launch');
        void nextTick(() => document.querySelector('.pulse-launch')?.scrollIntoView({ block: 'nearest' }));
        return;
    }
    if (name === 'map') {
        openTab('map');
        return;
    }
    openTab('questions');
}

function unload(event: BeforeUnloadEvent) {
    if (dirty.value) event.preventDefault();
}
async function canLeave() {
    if (saving.value) return false;
    if (!dirty.value) return true;
    return askLeave();
}

watch(() => props.id, (value, previous) => {
    if (value && value !== previous) void load(false);
});

defineExpose({
    canLeave, flush, dirty, locked, status, section, load, startRun, canRun,
    editable: editorEditable, history,
});

onMounted(() => {
    window.addEventListener('beforeunload', unload);
    void load(false);
});
onUnmounted(() => {
    disposed = true;
    draft.dispose();
    if (leaveResolve) resolveLeave(false);
    clearTimeout(noticeTimer);
    disposeRuns();
    window.removeEventListener('beforeunload', unload);
});
</script>

<template>
    <div class="research-editor">
        <div class="research-editor__inner">
            <header class="research-header">
                <div class="research-header__card">
                    <div class="research-header__top">
                        <router-link to="/research" class="back-link">
                            <Icon name="chevron-left" :size="14" />Все исследования
                        </router-link>
                        <span class="save-state" role="status" :class="{
                            'save-state--error': !!saveError,
                            'save-state--ok': !saving && !saveError && !dirty && !!study && study.status !== 'draft',
                        }">
                            <Icon v-if="saving" name="refresh-cw" :size="13" />
                            <Icon v-else-if="saveError" name="circle-alert" :size="13" />
                            <Icon v-else-if="!dirty && study && study.status !== 'draft'" name="circle-check" :size="13" />
                            {{ status || 'Загрузка' }}
                        </span>
                        <div v-if="study" class="research-header__chips">
                            <template v-if="study.status === 'draft' || !study.authors.length">
                                <span class="draft-author">Будет подписан: {{ agent?.name ?? study.owner.name }}</span>
                            </template>
                            <template v-else>
                                <AgentChip v-for="item in study.authors" :key="item.did" :agent="agentOf(item)"
                                    :role="item.role"
                                    :signature="[...study.signatures].reverse().find(s => s.signerDid === item.did)"
                                    compact />
                            </template>
                            <AgentChip v-if="study.editorDid && !study.authors.some(a => a.did === study!.editorDid)"
                                :agent="agentOf({ did: study.editorDid || '' })" role="editor" prefix="Редактор версии" compact
                                :signature="[...study.signatures].reverse().find(s => s.signerDid === study!.editorDid)" />
                            <PolicyBadge :policy="study.policy" :rights="study.rights" :status="study.status"
                                :editable="study.status === 'draft'"
                                :label="study.status === 'draft' ? 'Черновик политики' : undefined"
                                @update:policy="updateStudyPolicy" />
                        </div>
                    </div>
                    <template v-if="study">
                        <div class="research-header__main">
                            <input ref="titleInput" class="research-title-input" :value="study.title"
                                placeholder="Новое исследование" aria-label="Название исследования"
                                :readonly="!titleEditable"
                                @input="onTitleInput" @click="!titleEditable && onTitleBlocked()" />
                            <div class="research-header__actions">
                                <button type="button" class="small-btn small-btn--primary"
                                    :disabled="!dirty || saving" @click="saveNow">
                                    <Icon name="save" :size="14" />{{ saving ? 'Сохранение...' : 'Сохранить' }}
                                </button>
                                <button v-if="dirty" type="button" class="small-btn"
                                    :disabled="saving" aria-label="Отменить изменения" title="Отменить изменения"
                                    @click="discardChanges">
                                    Отменить
                                </button>
                                <router-link v-if="props.id" class="small-btn research-icon-btn"
                                    :to="{ name: 'properties', query: { study: String(props.id) } }"
                                    aria-label="Свойства исследования" title="Свойства исследования">
                                    <Icon name="info" :size="15" />
                                </router-link>
                                <n-popover trigger="click" placement="bottom-end" :show-arrow="false" raw>
                                    <template #trigger>
                                        <button type="button" class="small-btn research-icon-btn" :disabled="actionBusy"
                                            aria-label="Действия исследования" title="Действия исследования">
                                            <Icon name="ellipsis" :size="16" />
                                        </button>
                                    </template>
                                    <div class="question-menu" role="menu" aria-label="Действия исследования">
                                        <button v-for="item in headerMenu" :key="item.id" type="button" role="menuitem"
                                            :disabled="item.disabled || actionBusy" :title="item.reason || item.label"
                                            @click="headerAction(item.id)">
                                            <span>{{ item.label }}</span>
                                            <small v-if="item.disabled && item.reason">{{ item.reason }}</small>
                                        </button>
                                    </div>
                                </n-popover>
                            </div>
                        </div>
                        <n-alert v-if="saveError" type="error" class="save-alert">
                            {{ saveError }}
                            <div class="actions">
                                <button type="button" class="small-btn" @click="retrySave">Повторить</button>
                                <button type="button" class="small-btn" @click="load()">Загрузить заново</button>
                            </div>
                        </n-alert>
                    </template>
                </div>
                <nav v-if="study" class="research-tabs tabs-nav" role="tablist" aria-label="Разделы исследования">
                    <button type="button" role="tab" :aria-selected="tab === 'questions'"
                        @click="openTab('questions')">
                        <Icon name="research" :size="14" />Вопросы <span class="count">{{ study.questions.length }}</span>
                    </button>
                    <button type="button" role="tab" :aria-selected="tab === 'map'"
                        @click="openTab('map')">
                        <Icon name="map" :size="14" />Карта <span class="count">{{ mapLayers.length }}</span>
                    </button>
                    <button type="button" role="tab" :aria-selected="tab === 'materials'"
                        @click="openTab('materials')">
                        <Icon name="paperclip" :size="14" />Материалы <span class="count">{{ materialsCount }}</span>
                    </button>
                    <button type="button" role="tab" :aria-selected="tab === 'launch'"
                        @click="openTab('launch')">
                        <Icon name="play" :size="14" />Запуск
                    </button>
                    <button type="button" role="tab" :aria-selected="tab === 'runs'"
                        @click="openTab('runs'); loadRuns()">
                        <Icon name="history" :size="14" />История <span class="count">{{ history.length }}</span>
                    </button>
                </nav>
            </header>

            <div v-if="loading && !study" class="editor-state" role="status">
                <Icon name="refresh-cw" :size="18" />Загрузка исследования
            </div>
            <div v-else-if="loadError && !study" class="editor-state editor-state--error" role="alert">
                <Icon name="circle-alert" :size="20" />
                <strong>Исследование недоступно</strong>
                <p>{{ loadError }}</p>
                <div class="actions">
                    <button type="button" class="small-btn" @click="load()">Повторить</button>
                    <router-link to="/research" class="small-btn">Все исследования</router-link>
                </div>
            </div>
            <template v-else-if="study">
                <div v-if="notice" class="editor-notice" :class="{ 'editor-notice--error': noticeError }"
                    :role="noticeError ? 'alert' : 'status'">
                    <span>{{ notice }}</span>
                    <button type="button" class="icon-btn" aria-label="Скрыть сообщение" @click="notice = ''">
                        <Icon name="x" :size="13" />
                    </button>
                </div>

                <template v-if="tab === 'questions'">
                    <div class="editor-page editor-page--questions">
                        <div class="questions-column">
                            <div class="questions-header">
                                <div class="questions-header__title">
                                    <h2>Вопросы <span class="count">{{ study.questions.length }}</span></h2>
                                    <span class="readiness-summary">{{ readySummary(study) }}</span>
                                </div>
                                <div class="actions">
                                    <button type="button" class="small-btn" @click="toggleAllCollapsed">
                                        <Icon :name="allCollapsed ? 'chevron-down' : 'chevron-up'" :size="14" />
                                        {{ allCollapsed ? 'Развернуть все' : 'Свернуть все' }}
                                    </button>
                                </div>
                            </div>
                            <p v-if="dropReason" class="drop-reason" role="status">{{ dropReason }}</p>

                            <div ref="questionListRef" class="question-list"
                                @dragover="onListDragOver" @drop="onListDrop" @dragleave="onListDragLeave">
                                <div v-if="!study.questions.length" class="questions-empty">
                                    <Icon name="file-plus" :size="22" />
                                    <strong>Вопросов пока нет</strong>
                                    <p>Добавьте первый вопрос, затем подберите к нему материалы.</p>
                                </div>
                                <template v-for="(question, index) in study.questions" :key="question.id">
                                    <div v-if="dropIndex === index" class="drop-line" aria-hidden="true"></div>
                                    <QuestionCard :question="question" :index="index" :number="index + 1"
                                        :total="study.questions.length" :current-agent="agent ?? study.owner"
                                        :collapsed="!!collapsed[question.id]"
                                        :selected="selectedQuestionId === question.id"
                                        :drop-state="dropOnQuestion?.id === question.id ? dropOnQuestion.state : null"
                                        @update:text="updateQuestionText(question, $event)"
                                        @update:policy="updateQuestionPolicy(question, $event)"
                                        @toggle="toggleQuestion(question.id)"
                                        @select="selectQuestion(question.id)"
                                        @menu="onQuestionMenu(question, index, $event)"
                                        @add-material="addMaterialToQuestion(question)"
                                        @remove-material="removeMaterial(question, $event)"
                                        @remove-statement="removeStatementContext(question, $event)"
                                        @update-material="updateMaterial(question, $event)"
                                        @preview-material="openPreview"
                                        @show-map-material="showOnMap"
                                        @hover="onQuestionHover(question, $event)"
                                        @blocked="showNotice($event, true)"
                                        @drag-start="onQuestionDragStart($event, question)"
                                        @card-dragover="onCardDragOver(question, $event)"
                                        @card-drop="onCardDrop(question, $event)"
                                        @card-dragleave="onCardDragLeave(question, $event)" />
                                    <div v-if="study.questions.length < 1" class="add-between">
                                        <button type="button" class="small-btn" @click="addQuestion(index + 1)">
                                            <Icon name="plus" :size="13" />Добавить вопрос
                                        </button>
                                    </div>
                                </template>
                                <div v-if="dropIndex === study.questions.length" class="drop-line" aria-hidden="true"></div>
                                <button v-if="study.questions.length < 1" ref="addQuestionButton" type="button" class="add-question-btn"
                                    @click="addQuestion()">
                                    <Icon name="plus" :size="15" />Добавить вопрос
                                </button>
                            </div>

                            <details v-if="study.extraSchema?.length" class="extra-fields">
                                <summary>Дополнительные поля</summary>
                                <p class="extra-note">Дополнительные поля не заменяют название и вопросы и не участвуют в условиях запуска.</p>
                                <div class="extra-grid">
                                    <label v-for="field in study.extraSchema" :key="field.id" class="extra-field">
                                        <span>{{ field.label }}</span>
                                        <select v-if="field.kind === 'select'" :value="String(extraValue(field) ?? '')"
                                            :disabled="!titleEditable"
                                            :aria-label="field.label"
                                            @change="updateExtra(field.id, ($event.target as HTMLSelectElement).value)">
                                            <option v-for="option in field.options" :key="option.value" :value="option.value">
                                                {{ option.label }}
                                            </option>
                                        </select>
                                        <textarea v-else-if="field.kind === 'textarea'" :value="String(extraValue(field) ?? '')"
                                            :readonly="!titleEditable" :aria-label="field.label" rows="2"
                                            @input="updateExtra(field.id, ($event.target as HTMLTextAreaElement).value)"></textarea>
                                        <input v-else-if="field.kind === 'boolean'" type="checkbox"
                                            :checked="!!extraValue(field)" :disabled="!titleEditable"
                                            :aria-label="field.label"
                                            @change="updateExtra(field.id, ($event.target as HTMLInputElement).checked)" />
                                        <input v-else :value="String(extraValue(field) ?? '')"
                                            :type="field.kind === 'number' ? 'number' : 'text'"
                                            :readonly="!titleEditable" :aria-label="field.label"
                                            @input="updateExtra(field.id, field.kind === 'number'
                                                ? (($event.target as HTMLInputElement).value === '' ? null : Number(($event.target as HTMLInputElement).value))
                                                : ($event.target as HTMLInputElement).value)" />
                                        <small v-if="field.help">{{ field.help }}</small>
                                    </label>
                                </div>
                                <small v-if="!titleEditable">Политика запрещает изменять дополнительные поля.</small>
                            </details>
                        </div>
                    </div>
                </template>

                <template v-else-if="tab === 'materials'">
                    <div class="editor-page editor-page--materials">
                        <MaterialPalette class="palette-page" :api="api" :demo="demo"
                            :selected-question-id="selectedQuestionId"
                            :selected-question-number="selectedQuestionNumber"
                            :selected-materials="selectedQuestion?.materials ?? []"
                            :selected-statements="selectedQuestion?.statements ?? []"
                            @close="openTab('questions')"
                            @add-material="onPaletteAddMaterial"
                            @remove-material="removePaletteMaterial"
                            @add-question="onPaletteAddQuestion"
                            @add-statement="onPaletteAddStatement"
                            @remove-statement="removePaletteStatement"
                            @highlight="onPaletteHighlight" />
                    </div>
                </template>

                <template v-else-if="tab === 'launch'">
                    <div class="editor-page editor-page--launch">
                        <RightPulse class="pulse-page" :study="study" :agent="agent ?? study.owner" :demo="demo"
                            :history="history" :active-run="activeRun" :last-report="lastReport"
                            :last-successful-run="lastSuccessfulRun" :divergence="divergence"
                            :server-issues="serverIssues" :saving="saving" :starting="starting"
                            @start="startRun" @retry="retryActiveRun"
                            @open-report="emit('report', $event)"
                            @jump-issue="jumpToIssue"
                            @blocked="showNotice($event, true)" />
                    </div>
                </template>

                <template v-else-if="tab === 'map'">
                    <div class="editor-page editor-page--map">
                        <ResearchMapPanel :layers="mapLayers" :active-ids="activeMapIds" />
                    </div>
                </template>

                <template v-else>
                    <RunsTab :study="study" :history="history" :reports="reports"
                        :active-run="activeRun" :loading="runsLoading" :error="runsError"
                        @reload="loadRuns()"
                        @open-report="emit('report', $event)" @retry-run="retryActiveRun" />
                </template>
            </template>
        </div>

        <n-modal :show="leaveOpen" preset="card" title="Несохранённые изменения" style="width:min(500px,95vw)"
            @update:show="value => { if (!value) leaveCancel(); }">
            <div v-if="leaveOpen" class="stack">
                <p>В исследовании есть несохранённые изменения. Сохранить их перед уходом?</p>
                <div class="actions">
                    <button type="button" class="small-btn small-btn--primary" :disabled="saving" @click="leaveSave">
                        Сохранить
                    </button>
                    <button type="button" class="small-btn small-btn--danger" :disabled="saving" @click="leaveDiscard">
                        Отбросить
                    </button>
                    <button type="button" class="small-btn" :disabled="saving" @click="leaveCancel">
                        Продолжить редактирование
                    </button>
                </div>
            </div>
        </n-modal>

        <ConfirmDialog :show="!!headerConfirm" :title="headerConfirm?.title ?? 'Подтвердить действие'"
            :message="headerConfirm?.message" :confirm-label="headerConfirm?.confirmLabel"
            :danger="!!headerConfirm?.danger" :busy="actionBusy"
            @update:show="value => { if (!value) headerConfirm = null; }" @confirm="confirmHeaderAction" />

        <n-modal :show="!!deleteTarget" preset="card" title="Удалить вопрос?" style="width:min(480px,95vw)"
            @update:show="value => { if (!value) deleteTarget = undefined; }">
            <div v-if="deleteTarget" class="stack">
                <p><strong>{{ deleteTarget.text }}</strong></p>
                <p v-if="deleteTarget.signed || deleteTarget.materialCount">
                    Вопрос{{ deleteTarget.signed ? ' подписан' : '' }}{{ deleteTarget.signed && deleteTarget.materialCount ? ' и' : '' }}
                    {{ deleteTarget.materialCount ? ' содержит материалов: ' + deleteTarget.materialCount : '' }}.
                    Материалы останутся в библиотеке.
                </p>
                <div class="actions">
                    <button type="button" class="small-btn small-btn--danger" @click="confirmDelete">Удалить</button>
                    <button type="button" class="small-btn" @click="deleteTarget = undefined">Отмена</button>
                </div>
            </div>
        </n-modal>

    </div>
</template>
