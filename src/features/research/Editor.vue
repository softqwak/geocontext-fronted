<script setup lang="ts">
import { computed, nextTick, onMounted, onUnmounted, ref, shallowRef, watch } from 'vue';
import { NAlert, NModal, NPopover } from 'naive-ui';
import { ApiError, isRouteUnavailable } from '../../api/api.ts';
import {
    agentOf, canDerive, canSupplement, cloneMaterial, clonePolicy, cloneQuestion, cloneStatementContext,
    cloneStudy, fullPermissions, issuesFromFieldErrors, launchBlockReason, policyExplanation, questionEditable,
    readinessIssues, readySummary, runStateLabels, statementContextOf, studyEditable, unfinishedRun,
    type AgentRef, type DivergenceView, type ExtraField, type MaterialVersion, type Policy,
    type ReadinessIssue, type ResearchApi, type ResearchQuestion, type ResearchReport, type ResearchRun,
    type ResearchStudy, type StartRunOptions, type Statement, type StatementContext,
    type StudyInput, type StudySnapshot,
} from '../../api/research-model.ts';
import { parseGeo, type Shape } from '../map/geo.ts';
import GeoMapView, { type MapLayer } from '../map/GeoMapView.vue';
import { settings } from '../../shared/settings.ts';
import Icon from '../../shared/Icon.vue';
import QuestionCard from './QuestionCard.vue';
import MaterialPalette from './MaterialPalette.vue';
import RightPulse from './RightPulse.vue';
import RunsTab from './RunsTab.vue';
import AuthorChip from './AuthorChip.vue';
import PolicyBadge from './PolicyBadge.vue';
import MaterialPreviewModal from './MaterialPreviewModal.vue';
import MaterialLine from './MaterialLine.vue';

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
const saving = ref(false);
const saveError = ref('');
const conflict = ref(false);
const dirty = ref(false);
const statusOverride = ref('');
const etag = ref('');
const study = ref<ResearchStudy>();
const baseSnapshot = shallowRef<ResearchStudy>();
const agent = ref<AgentRef>();
const selectedQuestionId = ref<string>();
const collapsed = ref<Record<string, boolean>>({});
const tab = ref<'setup' | 'runs'>('setup');
const paletteOpen = ref(false);
const pulseOpen = ref(false);
const mapModalOpen = ref(false);
const notice = ref('');
const noticeError = ref(false);
const actionBusy = ref(false);
const starting = ref(false);

const history = ref<ResearchRun[]>([]);
const reports = ref<ResearchReport[]>([]);
const divergence = ref<DivergenceView | null>(null);
const serverIssues = ref<ReadinessIssue[]>([]);
const runsLoading = ref(false);
const runsError = ref('');
const activeRun = ref<ResearchRun>();

const deleteTarget = ref<{ id: string; text: string; signed: boolean; materialCount: number }>();

const previewShow = ref(false);
const previewMaterial = ref<MaterialVersion>();

const titleInput = ref<HTMLInputElement>();
const addQuestionButton = ref<HTMLButtonElement>();
const questionListRef = ref<HTMLElement>();

const dropIndex = ref<number | null>(null);
const dropOnQuestion = ref<{ id: string; state: 'allowed' | 'forbidden' } | null>(null);
const dropReason = ref('');

const geoCache = ref<Record<string, Shape[]>>({});
const geoPending = new Set<string>();
const hoverHighlight = ref<{ materials: MaterialVersion[]; questionId?: string } | null>(null);
const pinnedMaterialKeys = ref<string[]>([]);

let loadNumber = 0;
let revision = 0;
let timer: ReturnType<typeof setTimeout>;
let noticeTimer: ReturnType<typeof setTimeout>;
let savingPromise: Promise<boolean> | undefined;
let disposed = false;
let pollTimer: ReturnType<typeof setTimeout>;
let pollToken = 0;

const status = computed(() => {
    if (loading.value) return 'Загрузка...';
    if (saving.value) return 'Сохранение...';
    if (saveError.value) return conflict.value ? 'Конфликт версий' : 'Ошибка сохранения';
    if (dirty.value) return 'Есть изменения';
    if (!study.value) return '';
    if (study.value.status === 'draft') return 'Черновик';
    return 'Сохранено, версия ' + study.value.version;
});
const titleEditable = computed(() => !!study.value && studyEditable(study.value));
const selectedQuestionNumber = computed(() => {
    const index = study.value?.questions.findIndex(question => question.id === selectedQuestionId.value) ?? -1;
    return index >= 0 ? index + 1 : undefined;
});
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
const narrowReadiness = computed(() => {
    if (!study.value) return '';
    const blocked = launchBlockReason(study.value);
    if (blocked) return blocked;
    const issues = allReadinessIssues.value;
    return issues.length ? 'Не готово: ' + issues.length : 'Готово к запуску';
});

const geoMaterials = computed(() => {
    const map = new Map<string, MaterialVersion>();
    for (const question of study.value?.questions ?? []) {
        for (const material of question.materials) {
            if (material.kind === 'geojson') map.set(material.id + ':' + material.version, material);
        }
    }
    return [...map.values()];
});
const geoSignature = computed(() => geoMaterials.value.map(material => material.id + ':' + material.version).join('|'));
const mapLayers = computed<MapLayer[]>(() => {
    const layers: MapLayer[] = [];
    const included = new Set<string>();
    const questions = study.value?.questions ?? [];
    for (let index = 0; index < questions.length; index++) {
        const question = questions[index];
        for (const material of question.materials) {
            if (material.kind !== 'geojson') continue;
            const key = material.id + ':' + material.version;
            included.add(key);
            layers.push({
                id: 'q:' + question.id + ':m:' + key,
                title: material.name,
                shapes: geoCache.value[key] ?? [],
                questionId: question.id,
                questionNumber: index + 1,
                materialKey: key,
            });
        }
    }
    for (const material of hoverHighlight.value?.materials ?? []) {
        if (material.kind !== 'geojson') continue;
        const key = material.id + ':' + material.version;
        if (included.has(key)) continue;
        included.add(key);
        layers.push({
            id: 'hover:m:' + key,
            title: material.name,
            shapes: geoCache.value[key] ?? [],
            materialKey: key,
        });
    }
    return layers;
});
const activeMapIds = computed(() => {
    const keys = hoverHighlight.value
        ? hoverHighlight.value.materials.filter(material => material.kind === 'geojson').map(material => material.id + ':' + material.version)
        : pinnedMaterialKeys.value;
    if (!keys.length) return [];
    const set = new Set(keys);
    return mapLayers.value.filter(layer => layer.materialKey && set.has(layer.materialKey)).map(layer => layer.id);
});

watch(geoSignature, () => {
    for (const material of geoMaterials.value) void ensureGeo(material);
}, { immediate: true });

function geoKey(material: MaterialVersion) {
    return material.id + ':' + material.version;
}
async function ensureGeo(material: MaterialVersion) {
    if (material.kind !== 'geojson') return;
    const key = geoKey(material);
    if (key in geoCache.value || geoPending.has(key)) return;
    geoPending.add(key);
    try {
        const content = await props.api.materialContent({ id: material.id, version: material.version });
        const raw = content.geoJson !== null && content.geoJson !== undefined
            ? (typeof content.geoJson === 'string' ? content.geoJson : JSON.stringify(content.geoJson))
            : content.text;
        const parsed = raw ? parseGeo(raw) : { shapes: [] };
        geoCache.value = { ...geoCache.value, [key]: parsed.shapes };
    } catch (e) {
        geoCache.value = { ...geoCache.value, [key]: [] };
        if (e instanceof ApiError && e.status === 401) emit('expired');
        else if (!disposed) showNotice('Не удалось прочитать геослой ' + material.name, false);
    } finally {
        geoPending.delete(key);
    }
}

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

function meaningful() {
    const current = study.value;
    if (!current) return false;
    return !!current.title.trim() || current.questions.some(question =>
        !!question.text.trim() || question.materials.length > 0 || question.authors.length > 0
        || question.origin !== undefined);
}
function buildInput(): StudyInput {
    const copy = cloneStudy(study.value!);
    return {
        id: copy.id,
        version: copy.version,
        title: copy.title,
        questions: copy.questions,
        policy: copy.policy,
        extraFields: copy.extraFields,
        favorite: copy.favorite,
        archived: copy.archived,
    };
}
function applySnapshot(snapshot: StudySnapshot) {
    etag.value = snapshot.etag;
    baseSnapshot.value = snapshot.data;
    study.value = cloneStudy(snapshot.data);
    dirty.value = false;
    saveError.value = '';
    conflict.value = false;
    revision++;
    if (study.value?.questions.length && !study.value.questions.some(question => question.id === selectedQuestionId.value)) {
        selectedQuestionId.value = study.value.questions[0].id;
    }
}
function applyServerMeta(server: ResearchStudy, payload: StudyInput) {
    const local = study.value;
    if (!local) return;
    local.version = server.version;
    local.status = server.status;
    local.authors = server.authors;
    local.signatures = server.signatures;
    local.editorDid = server.editorDid;
    local.policy = server.policy;
    local.rights = server.rights;
    local.updatedAt = server.updatedAt;
    local.latestSuccessfulRunId = server.latestSuccessfulRunId;
    local.owner = server.owner;
    local.owned = server.owned;
    local.etag = server.etag;
    const byId = new Map(server.questions.map(question => [question.id, question]));
    for (const question of local.questions) {
        const saved = byId.get(question.id);
        if (!saved) continue;
        question.version = saved.version;
        question.status = saved.status;
        question.authors = saved.authors;
        question.signatures = saved.signatures;
        question.editorDid = saved.editorDid;
        question.etag = saved.etag;
        const payloadQuestion = payload.questions.find(item => item.id === question.id);
        if (question.status !== 'draft' && (!payloadQuestion || JSON.stringify(question.policy.permissions) === JSON.stringify(payloadQuestion.policy.permissions))) {
            question.policy = saved.policy;
            question.rights = saved.rights;
        }
    }
}

async function load(showRefresh = true) {
    const seq = ++loadNumber;
    clearTimeout(pollTimer);
    pollToken++;
    loading.value = true;
    loadError.value = '';
    saveError.value = '';
    conflict.value = false;
    dirty.value = false;
    activeRun.value = undefined;
    hoverHighlight.value = null;
    pinnedMaterialKeys.value = [];
    try {
        if (!props.id) throw new ApiError(404, 'not_found');
        const [saved, me] = await Promise.all([props.api.get(String(props.id)), props.api.currentAgent()]);
        if (seq !== loadNumber || disposed) return;
        etag.value = saved.etag;
        baseSnapshot.value = saved.data;
        study.value = cloneStudy(saved.data);
        agent.value = me;
        collapsed.value = {};
        selectedQuestionId.value = study.value.questions[0]?.id;
        revision = 0;
        await loadRuns(seq);
        if (seq !== loadNumber || disposed) return;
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

async function loadRuns(seq?: number) {
    if (!props.id) return;
    runsLoading.value = true;
    runsError.value = '';
    try {
        const [list, reportList, divergenceResult] = await Promise.all([
            props.api.runs(String(props.id)),
            props.api.reportsFor(String(props.id)).catch(() => [] as ResearchReport[]),
            props.api.divergence(String(props.id)).catch(() => null),
        ]);
        if ((seq !== undefined && seq !== loadNumber) || disposed) return;
        history.value = list;
        reports.value = reportList;
        divergence.value = divergenceResult;
        const unfinished = list.find(run => unfinishedRun(run));
        if (unfinished) {
            activeRun.value = unfinished;
            schedulePoll(unfinished);
        } else if (activeRun.value && !list.some(run => run.id === activeRun.value?.id)) {
            activeRun.value = undefined;
        }
    } catch (error) {
        if ((seq !== undefined && seq !== loadNumber) || disposed) return;
        if (error instanceof ApiError && error.status === 401) emit('expired');
        else runsError.value = messageFor(error, 'Не удалось получить историю запусков.');
    } finally {
        if (seq === undefined || seq === loadNumber) runsLoading.value = false;
    }
}

async function drain() {
    if (!study.value || disposed) return;
    if (study.value.status === 'draft' && !meaningful()) {
        dirty.value = false;
        return;
    }
    saving.value = true;
    saveError.value = '';
    conflict.value = false;
    try {
        while (dirty.value && !disposed) {
            const currentRevision = revision;
            const payload = buildInput();
            const saved = await props.api.save(payload.id, payload, etag.value);
            if (disposed) return;
            etag.value = saved.etag;
            baseSnapshot.value = saved.data;
            if (revision === currentRevision) {
                study.value = cloneStudy(saved.data);
                if (study.value.questions.length && !study.value.questions.some(question => question.id === selectedQuestionId.value)) {
                    selectedQuestionId.value = study.value.questions[0]?.id;
                }
            } else {
                applyServerMeta(saved.data, payload);
            }
            dirty.value = revision !== currentRevision;
            serverIssues.value = [];
            emit('saved', payload.id);
            emit('refresh');
            if (!dirty.value) {
                void props.api.divergence(String(props.id)).then(value => { divergence.value = value; }).catch(() => {});
                break;
            }
        }
    } catch (error) {
        if (disposed) return;
        if (error instanceof ApiError && error.status === 401) {
            emit('expired');
            return;
        }
        conflict.value = error instanceof ApiError && error.status === 412;
        saveError.value = conflict.value
            ? 'Исследование изменилось в другой вкладке. Введённые данные остались на странице.'
            : messageFor(error, 'Не удалось сохранить исследование. Введённые данные остались на странице.');
    } finally {
        saving.value = false;
    }
}
function flush(): Promise<boolean> {
    clearTimeout(timer);
    if (savingPromise) return savingPromise;
    savingPromise = drain().then(() => !dirty.value && !saveError.value).finally(() => {
        savingPromise = undefined;
    });
    return savingPromise;
}
function changed() {
    revision++;
    dirty.value = true;
    serverIssues.value = [];
    clearTimeout(timer);
    if (!saveError.value && !disposed) {
        timer = setTimeout(() => { void flush(); }, settings.autosaveDelay);
    }
}

async function retrySave() {
    if (conflict.value) {
        try {
            const latest = await props.api.get(String(props.id));
            etag.value = latest.etag;
            baseSnapshot.value = latest.data;
            conflict.value = false;
            saveError.value = '';
            dirty.value = true;
            await flush();
        } catch (error) {
            saveError.value = messageFor(error, 'Не удалось получить актуальную версию.');
        }
        return;
    }
    await flush();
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

function togglePalette() {
    paletteOpen.value = !paletteOpen.value;
    if (paletteOpen.value) pulseOpen.value = false;
}
function togglePulse() {
    pulseOpen.value = !pulseOpen.value;
    if (pulseOpen.value) paletteOpen.value = false;
}
function toggleAllCollapsed() {
    if (!study.value) return;
    const target = !allCollapsed.value;
    collapsed.value = Object.fromEntries(study.value.questions.map(question => [question.id, target]));
}
function toggleQuestion(id: string) {
    collapsed.value = { ...collapsed.value, [id]: !collapsed.value[id] };
}

function updateQuestionText(question: ResearchQuestion, value: string) {
    if (!questionEditable(question)) {
        showNotice(policyExplanation(question, 'edit'), true);
        return;
    }
    const target = study.value?.questions.find(item => item.id === question.id);
    if (!target) return;
    target.text = value;
    changed();
}
function updateQuestionPolicy(question: ResearchQuestion, policy: Policy) {
    if (question.status !== 'draft') return;
    const target = study.value?.questions.find(item => item.id === question.id);
    if (!target) return;
    target.policy = clonePolicy(policy);
    target.policy.origin = { kind: 'author_explicit', from: { id: study.value!.id, version: study.value!.version } };
    target.policy.fixed = false;
    target.policy.fixedAt = null;
    changed();
}

async function focusQuestion(id: string, preferText = true) {
    await nextTick();
    const root = document.querySelector<HTMLElement>('[data-question-id="' + id + '"]');
    if (!root) return;
    root.scrollIntoView({ block: 'nearest' });
    const textarea = preferText ? root.querySelector<HTMLTextAreaElement>('textarea') : undefined;
    const target = textarea ?? root.querySelector<HTMLElement>('.question-readonly-text, button');
    target?.focus();
}

function newDraftQuestionPolicy() {
    const current = study.value!;
    const owner = agent.value ?? current.owner;
    return {
        id: 'pol-' + crypto.randomUUID(),
        version: 1,
        permissions: { ...current.policy.permissions },
        authorDid: owner.did,
        origin: { kind: 'inherited' as const, from: { id: current.id, version: current.version } },
        fixed: false,
        fixedAt: null,
    };
}

async function addQuestion(index?: number) {
    if (!study.value) return;
    if (!studyEditable(study.value)) {
        showNotice(policyExplanation(study.value, 'edit'), true);
        return;
    }
    const id = 'q-' + crypto.randomUUID();
    const owner = agent.value ?? study.value.owner;
    const question: ResearchQuestion = {
        id,
        version: 1,
        homeDid: owner.did,
        text: '',
        authors: [],
        editorDid: null,
        signatures: [],
        policy: newDraftQuestionPolicy(),
        rights: { permissions: fullPermissions(), basis: 'author' },
        materials: [],
        statements: [],
        status: 'draft',
        previous: null,
        derivedFrom: null,
        etag: undefined,
    };
    const at = index === undefined ? study.value.questions.length : Math.max(0, Math.min(study.value.questions.length, index));
    study.value.questions.splice(at, 0, question);
    collapsed.value = { ...collapsed.value, [id]: false };
    selectedQuestionId.value = id;
    changed();
    await focusQuestion(id, true);
}

function duplicateQuestion(question: ResearchQuestion, index: number) {
    if (!study.value) return;
    if (!questionEditable(question) || !studyEditable(study.value)) {
        showNotice(policyExplanation(question, 'edit'), true);
        return;
    }
    const id = 'q-' + crypto.randomUUID();
    const copy = cloneQuestion(question);
    copy.id = id;
    copy.version = 1;
    copy.homeDid = (agent.value ?? study.value.owner).did;
    copy.authors = [];
    copy.editorDid = null;
    copy.signatures = [];
    copy.status = 'draft';
    copy.origin = undefined;
    copy.previous = null;
    copy.derivedFrom = null;
    copy.etag = undefined;
    copy.policy = newDraftQuestionPolicy();
    copy.rights = { permissions: fullPermissions(), basis: 'author' };
    study.value.questions.splice(index + 1, 0, copy);
    collapsed.value = { ...collapsed.value, [id]: false };
    selectedQuestionId.value = id;
    changed();
    void focusQuestion(id, true);
}

function moveQuestion(index: number, delta: number) {
    if (!study.value) return;
    if (!studyEditable(study.value)) {
        showNotice(policyExplanation(study.value, 'edit'), true);
        return;
    }
    const next = index + delta;
    if (next < 0 || next >= study.value.questions.length) return;
    const [item] = study.value.questions.splice(index, 1);
    study.value.questions.splice(next, 0, item);
    selectedQuestionId.value = item.id;
    changed();
}
function moveQuestionTo(id: string, insertAt: number) {
    if (!study.value) return;
    if (!studyEditable(study.value)) {
        showNotice(policyExplanation(study.value, 'edit'), true);
        return;
    }
    const from = study.value.questions.findIndex(question => question.id === id);
    if (from < 0) return;
    let at = insertAt;
    if (from < at) at--;
    at = Math.max(0, Math.min(study.value.questions.length - 1, at));
    if (at === from) return;
    const [item] = study.value.questions.splice(from, 1);
    study.value.questions.splice(at, 0, item);
    selectedQuestionId.value = item.id;
    changed();
}

function requestDeleteQuestion(question: ResearchQuestion, index: number) {
    if (!study.value) return;
    if (!questionEditable(question) || !studyEditable(study.value)) {
        showNotice(policyExplanation(question, 'edit'), true);
        return;
    }
    if (question.status !== 'draft' || question.materials.length > 0) {
        deleteTarget.value = {
            id: question.id,
            text: question.text || 'Без текста',
            signed: question.status !== 'draft',
            materialCount: question.materials.length,
        };
    } else {
        removeQuestion(question.id);
    }
}
async function removeQuestion(id: string) {
    if (!study.value) return;
    const index = study.value.questions.findIndex(question => question.id === id);
    if (index < 0) return;
    study.value.questions.splice(index, 1);
    const nextCollapsed = { ...collapsed.value };
    delete nextCollapsed[id];
    collapsed.value = nextCollapsed;
    const remaining = study.value.questions;
    if (selectedQuestionId.value === id) selectedQuestionId.value = remaining[Math.min(index, remaining.length - 1)]?.id;
    changed();
    if (remaining.length) {
        const neighbor = remaining[Math.min(index, remaining.length - 1)];
        await focusQuestion(neighbor.id, questionEditable(neighbor));
    } else {
        await nextTick();
        addQuestionButton.value?.focus();
    }
}
function confirmDelete() {
    const target = deleteTarget.value;
    deleteTarget.value = undefined;
    if (target) void removeQuestion(target.id);
}
async function signCoauthor(question: ResearchQuestion) {
    if (!study.value || actionBusy.value) return;
    if (!canSupplement(question)) {
        showNotice(policyExplanation(question, 'edit'), true);
        return;
    }
    actionBusy.value = true;
    try {
        if (dirty.value) await flush();
        if (dirty.value || saveError.value) return;
        const snapshot = await props.api.addCoauthor(study.value.id, question.id, etag.value);
        applySnapshot(snapshot);
        showNotice('Текущий агент подписан как соавтор вопроса.');
        emit('refresh');
    } catch (error) {
        if (!(error instanceof ApiError && error.status === 401)) {
            showNotice(messageFor(error, 'Не удалось подписать соавторство.'), true);
        }
    } finally {
        actionBusy.value = false;
    }
}

function attachMaterial(questionId: string, material: MaterialVersion) {
    if (!study.value) return;
    const question = study.value.questions.find(item => item.id === questionId);
    if (!question) return;
    if (!questionEditable(question)) {
        showNotice(policyExplanation(question, 'attach'), true);
        return;
    }
    const copy = cloneMaterial(material);
    const index = question.materials.findIndex(item => item.id === copy.id);
    if (index >= 0) {
        if (question.materials[index].version === copy.version) {
            showNotice('Материал этой редакции уже привязан к вопросу.');
            return;
        }
        question.materials.splice(index, 1, copy);
    } else {
        question.materials.push(copy);
    }
    selectedQuestionId.value = question.id;
    changed();
    showNotice('Материал «' + copy.name + '» привязан к вопросу.');
}
function removeMaterial(question: ResearchQuestion, material: MaterialVersion) {
    if (!questionEditable(question)) {
        showNotice(policyExplanation(question, 'attach'), true);
        return;
    }
    const target = study.value?.questions.find(item => item.id === question.id);
    if (!target) return;
    target.materials = target.materials.filter(item => !(item.id === material.id && item.version === material.version));
    changed();
    showNotice('Материал «' + material.name + '» удалён из вопроса.');
}
function attachStatementContext(questionId: string, context: StatementContext) {
    if (!study.value) return;
    const question = study.value.questions.find(item => item.id === questionId);
    if (!question) return;
    if (!questionEditable(question)) {
        showNotice(policyExplanation(question, 'attach'), true);
        return;
    }
    const copy = cloneStatementContext(context);
    const list = question.statements ?? [];
    const index = list.findIndex(item => item.id === copy.id);
    if (index >= 0) {
        if (list[index].version === copy.version) {
            showNotice('Утверждение этой редакции уже добавлено к вопросу.');
            return;
        }
        list.splice(index, 1, copy);
    } else {
        list.push(copy);
    }
    question.statements = list;
    selectedQuestionId.value = question.id;
    changed();
    showNotice('Утверждение «' + copy.title + '» добавлено как контекст вопроса.');
}
function attachStatement(questionId: string, statement: Statement) {
    attachStatementContext(questionId, statementContextOf(statement));
}
function removeStatementContext(question: ResearchQuestion, context: StatementContext) {
    if (!questionEditable(question)) {
        showNotice(policyExplanation(question, 'attach'), true);
        return;
    }
    const target = study.value?.questions.find(item => item.id === question.id);
    if (!target) return;
    target.statements = (target.statements ?? []).filter(item => !(item.id === context.id && item.version === context.version));
    changed();
    showNotice('Утверждение «' + context.title + '» удалено из контекста вопроса.');
}
async function updateMaterial(question: ResearchQuestion, material: MaterialVersion) {
    if (!questionEditable(question)) {
        showNotice(policyExplanation(question, 'attach'), true);
        return;
    }
    if (material.latestVersion <= material.version) return;
    try {
        const fresh = await props.api.material({ id: material.id, version: material.latestVersion });
        attachMaterial(question.id, fresh);
    } catch (error) {
        if (!(error instanceof ApiError && error.status === 401)) {
            showNotice(messageFor(error, 'Не удалось получить новую редакцию материала.'), true);
        }
    }
}
function addMaterialToQuestion(question: ResearchQuestion) {
    selectedQuestionId.value = question.id;
    if (!questionEditable(question)) {
        showNotice(policyExplanation(question, 'attach'), true);
        return;
    }
    paletteOpen.value = true;
    pulseOpen.value = false;
}
function openPreview(material: MaterialVersion) {
    previewMaterial.value = material;
    previewShow.value = true;
}
function showOnMap(material: MaterialVersion) {
    if (material.kind !== 'geojson') return;
    pinnedMaterialKeys.value = [geoKey(material)];
    hoverHighlight.value = null;
    void ensureGeo(material);
    pulseOpen.value = true;
    void nextTick(() => document.querySelector('.pulse-map')?.scrollIntoView({ block: 'nearest' }));
}
function onQuestionHover(question: ResearchQuestion, hovered: boolean) {
    if (!hovered) {
        if (hoverHighlight.value?.questionId === question.id) hoverHighlight.value = null;
        return;
    }
    const materials = question.materials.filter(material => material.kind === 'geojson');
    hoverHighlight.value = materials.length ? { materials, questionId: question.id } : null;
}

function dragTypes(event: DragEvent) {
    return Array.from(event.dataTransfer?.types ?? []);
}
function isMaterialDrag(event: DragEvent) {
    return dragTypes(event).includes('application/x-geocontext-material');
}
function isStatementDrag(event: DragEvent) {
    return dragTypes(event).includes('application/x-geocontext-statement');
}
function isSourceDrag(event: DragEvent) {
    return isMaterialDrag(event) || isStatementDrag(event);
}
function isQuestionDrag(event: DragEvent) {
    return dragTypes(event).includes('application/x-geocontext-question')
        || dragTypes(event).includes('application/x-geocontext-question-move');
}
function onCardDragOver(question: ResearchQuestion, event: DragEvent) {
    if (!isSourceDrag(event)) return;
    event.preventDefault();
    event.stopPropagation();
    const allowed = questionEditable(question);
    if (event.dataTransfer) event.dataTransfer.dropEffect = allowed ? 'copy' : 'none';
    dropOnQuestion.value = { id: question.id, state: allowed ? 'allowed' : 'forbidden' };
    dropReason.value = allowed ? '' : policyExplanation(question, 'attach');
}
function onCardDrop(question: ResearchQuestion, event: DragEvent) {
    if (!isSourceDrag(event)) return;
    event.preventDefault();
    event.stopPropagation();
    dropOnQuestion.value = null;
    dropReason.value = '';
    if (!questionEditable(question)) {
        showNotice(policyExplanation(question, 'attach'), true);
        return;
    }
    if (isStatementDrag(event)) {
        const rawStatement = event.dataTransfer?.getData('application/x-geocontext-statement');
        if (!rawStatement) return;
        try {
            attachStatementContext(question.id, JSON.parse(rawStatement) as StatementContext);
        } catch {
            showNotice('Не удалось прочитать перетаскиваемое утверждение.', true);
        }
        return;
    }
    const raw = event.dataTransfer?.getData('application/x-geocontext-material');
    if (!raw) return;
    try {
        attachMaterial(question.id, JSON.parse(raw) as MaterialVersion);
    } catch {
        showNotice('Не удалось прочитать перетаскиваемый материал.', true);
    }
}
function onCardDragLeave(question: ResearchQuestion, event: DragEvent) {
    if (!isSourceDrag(event)) return;
    const current = event.currentTarget as HTMLElement;
    const related = event.relatedTarget as Node | null;
    if (related && current.contains(related)) return;
    if (dropOnQuestion.value?.id === question.id) {
        dropOnQuestion.value = null;
        dropReason.value = '';
    }
}
function onQuestionDragStart(event: DragEvent, question: ResearchQuestion) {
    if (!study.value || !studyEditable(study.value)) {
        event.preventDefault();
        showNotice(policyExplanation(study.value ?? question, 'edit'), true);
        return;
    }
    if (!event.dataTransfer) return;
    event.dataTransfer.effectAllowed = 'move';
    event.dataTransfer.setData('application/x-geocontext-question-move', JSON.stringify({ id: question.id }));
    event.dataTransfer.setData('text/plain', question.text || 'Вопрос');
}
function insertionIndexAt(clientY: number) {
    const cards = Array.from(questionListRef.value?.querySelectorAll<HTMLElement>('.question-card') ?? []);
    let index = 0;
    for (const card of cards) {
        const rect = card.getBoundingClientRect();
        if (clientY > rect.top + rect.height / 2) index++;
        else break;
    }
    return index;
}
function onListDragOver(event: DragEvent) {
    if (!isQuestionDrag(event)) return;
    event.preventDefault();
    if (event.dataTransfer) {
        event.dataTransfer.dropEffect = dragTypes(event).includes('application/x-geocontext-question-move') ? 'move' : 'copy';
    }
    dropIndex.value = insertionIndexAt(event.clientY);
}
function onListDrop(event: DragEvent) {
    if (!isQuestionDrag(event)) return;
    event.preventDefault();
    const index = insertionIndexAt(event.clientY);
    const max = study.value?.questions.length ?? 0;
    const insertAt = Math.max(0, Math.min(max, index));
    dropIndex.value = null;
    if (!study.value || !studyEditable(study.value)) {
        showNotice(policyExplanation(study.value ?? study.value!.questions[0], 'edit'), true);
        return;
    }
    if (dragTypes(event).includes('application/x-geocontext-question-move')) {
        const raw = event.dataTransfer?.getData('application/x-geocontext-question-move');
        if (!raw) return;
        try {
            const payload = JSON.parse(raw) as { id: string };
            moveQuestionTo(payload.id, insertAt);
        } catch {
            showNotice('Не удалось переставить вопрос.', true);
        }
        return;
    }
    const raw = event.dataTransfer?.getData('application/x-geocontext-question');
    if (!raw) return;
    try {
        insertCounterpartyQuestion(JSON.parse(raw) as ResearchQuestion, insertAt);
    } catch {
        showNotice('Не удалось прочитать вопрос контрагента.', true);
    }
}
function onListDragLeave(event: DragEvent) {
    const current = event.currentTarget as HTMLElement;
    const related = event.relatedTarget as Node | null;
    if (!related || !current.contains(related)) dropIndex.value = null;
}
function insertCounterpartyQuestion(source: ResearchQuestion, index?: number) {
    if (!study.value) return;
    if (!studyEditable(study.value)) {
        showNotice(policyExplanation(study.value, 'edit'), true);
        return;
    }
    const copied = cloneQuestion(source);
    copied.id = 'q-' + crypto.randomUUID();
    if (!copied.origin) {
        const sourceAgent = source.authors[0] ? agentOf(source.authors[0]) : (agent.value ?? study.value.owner);
        copied.origin = {
            agent: { ...sourceAgent },
            sourceQuestionId: source.id,
            sourceVersion: source.version,
        };
    }
    const at = index === undefined ? study.value.questions.length : Math.max(0, Math.min(study.value.questions.length, index));
    study.value.questions.splice(at, 0, copied);
    collapsed.value = { ...collapsed.value, [copied.id]: false };
    selectedQuestionId.value = copied.id;
    changed();
    showNotice('Вопрос контрагента добавлен в исследование.');
}
function onQuestionMenu(question: ResearchQuestion, index: number, action: string) {
    if (action === 'duplicate') duplicateQuestion(question, index);
    else if (action === 'move-up') moveQuestion(index, -1);
    else if (action === 'move-down') moveQuestion(index, 1);
    else if (action === 'coauthor') void signCoauthor(question);
    else if (action === 'delete') requestDeleteQuestion(question, index);
}

function onPaletteAddMaterial(material: MaterialVersion) {
    if (!selectedQuestionId.value) {
        showNotice('Сначала выберите карточку вопроса.', true);
        return;
    }
    attachMaterial(selectedQuestionId.value, material);
}
function onPaletteAddQuestion(question: ResearchQuestion) {
    insertCounterpartyQuestion(question);
}
function onPaletteAddStatement(statement: Statement) {
    if (!selectedQuestionId.value) {
        showNotice('Сначала выберите карточку вопроса.', true);
        return;
    }
    attachStatement(selectedQuestionId.value, statement);
}
function onPaletteHighlight(value: { materials: MaterialVersion[]; question?: ResearchQuestion } | null) {
    if (!value) {
        hoverHighlight.value = null;
        return;
    }
    hoverHighlight.value = { materials: value.materials, questionId: value.question?.id };
    for (const material of value.materials) if (material.kind === 'geojson') void ensureGeo(material);
}

const headerMenu = computed(() => {
    const current = study.value;
    if (!current) return [];
    const templateReason = !current.owned ? 'Шаблон сохраняется только из собственного исследования'
        : current.status === 'draft' ? 'Сначала сохраните и подпишите исследование' : '';
    const deriveReason = current.status === 'draft' ? 'Сначала сохраните исследование'
        : !canDerive(current) ? policyExplanation(current, 'derive') : '';
    const archiveReason = !current.owned ? 'Архивировать может только владелец исследования' : '';
    return [
        { id: 'template', label: 'Сохранить как шаблон', disabled: !!templateReason, reason: templateReason },
        { id: 'duplicate', label: 'Дублировать', disabled: !!deriveReason, reason: deriveReason },
        { id: 'archive', label: current.archived ? 'Восстановить из архива' : 'Архивировать', disabled: !!archiveReason, reason: archiveReason },
    ];
});
async function headerAction(action: string) {
    if (!study.value || actionBusy.value) return;
    const item = headerMenu.value.find(entry => entry.id === action);
    if (item?.disabled) {
        showNotice(item.reason || 'Действие недоступно.', true);
        return;
    }
    actionBusy.value = true;
    try {
        if (dirty.value) await flush();
        if (dirty.value || saveError.value || !study.value) return;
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

function schedulePoll(run: ResearchRun) {
    clearTimeout(pollTimer);
    const token = ++pollToken;
    const ref = { id: run.id, version: run.version };
    pollTimer = setTimeout(async () => {
        if (disposed || token !== pollToken) return;
        try {
            const next = await props.api.runStatus(ref);
            if (disposed || token !== pollToken) return;
            await trackRun(next);
        } catch (error) {
            if (disposed || token !== pollToken) return;
            if (error instanceof ApiError && error.status === 401) emit('expired');
            else emit('event', 'Не удалось получить состояние запуска.', true);
        }
    }, 650);
}
async function trackRun(run: ResearchRun) {
    activeRun.value = run;
    const index = history.value.findIndex(item => item.id === run.id);
    if (index >= 0) history.value.splice(index, 1, run);
    else history.value.unshift(run);
    if (unfinishedRun(run)) {
        schedulePoll(run);
        return;
    }
    pollToken++;
    clearTimeout(pollTimer);
    if (run.state === 'succeeded') {
        activeRun.value = undefined;
        emit('event', runStateLabels[run.state], false);
        if (study.value) study.value.latestSuccessfulRunId = run.id;
        await loadRuns();
        emit('refresh');
    } else {
        emit('event', runStateLabels[run.state], true);
    }
}
async function startRun(options: StartRunOptions = {}) {
    if (!study.value || starting.value) return;
    starting.value = true;
    serverIssues.value = [];
    try {
        if (dirty.value) await flush();
        if (dirty.value || saveError.value) {
            if (!saveError.value) showNotice('Дождитесь сохранения перед запуском.', true);
            return;
        }
        const run = await props.api.startRun(study.value.id, study.value.version, options);
        emit('event', runStateLabels[run.state], false);
        await trackRun(run);
    } catch (error) {
        if (error instanceof ApiError && error.status === 401) emit('expired');
        else if (error instanceof ApiError && error.status === 422) {
            const fieldErrors: Record<string, string> = {};
            if (error.fieldErrors) {
                for (const [key, value] of Object.entries(error.fieldErrors)) {
                    fieldErrors[key] = Array.isArray(value) ? value.join(', ') : value;
                }
            }
            serverIssues.value = issuesFromFieldErrors(fieldErrors, study.value);
            showNotice(messageFor(error, 'Исправьте условия готовности и повторите запуск.'), true);
        } else showNotice(messageFor(error, 'Не удалось запустить исследование.'), true);
    } finally {
        starting.value = false;
    }
}
function retryActiveRun() {
    void startRun({});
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
    collapsed.value = { ...collapsed.value, [question.id]: false };
    selectedQuestionId.value = question.id;
    if (!questionEditable(question)) {
        paletteOpen.value = true;
        pulseOpen.value = false;
    }
    await focusQuestion(question.id, questionEditable(question));
}

function section(name: string) {
    if (name === 'history') {
        tab.value = 'runs';
        void loadRuns();
        return;
    }
    tab.value = 'setup';
    if (name === 'materials') {
        paletteOpen.value = true;
        pulseOpen.value = false;
    } else if (name === 'launch') {
        pulseOpen.value = true;
        void nextTick(() => document.querySelector('.pulse-launch')?.scrollIntoView({ block: 'nearest' }));
    }
}

function unload(event: BeforeUnloadEvent) {
    if (dirty.value) event.preventDefault();
}
async function canLeave() {
    if (dirty.value && !saveError.value) await flush();
    return !dirty.value || confirm('Покинуть страницу и потерять несохранённые изменения?');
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
    clearTimeout(timer);
    clearTimeout(noticeTimer);
    clearTimeout(pollTimer);
    pollToken++;
    window.removeEventListener('beforeunload', unload);
});
</script>

<template>
    <div class="research-editor">
        <div class="research-editor__inner">
            <header class="research-header">
                <div class="research-header__top">
                    <router-link to="/" class="back-link">
                        <Icon name="chevron-left" :size="14" />Все исследования
                    </router-link>
                    <span class="save-state" role="status" :class="{ 'save-state--error': !!saveError }">
                        <Icon v-if="saving" name="refresh-cw" :size="13" />
                        <Icon v-else-if="saveError" name="circle-alert" :size="13" />
                        <Icon v-else-if="!dirty && study && study.status !== 'draft'" name="circle-check" :size="13" />
                        {{ status || 'Загрузка' }}
                    </span>
                    <small class="header-owner" v-if="study">ID: {{ study.id }}</small>
                </div>
                <template v-if="study">
                    <div class="research-header__main">
                        <input ref="titleInput" class="research-title-input" :value="study.title"
                            placeholder="Новое исследование" aria-label="Название исследования"
                            :readonly="!titleEditable"
                            @input="onTitleInput" @click="!titleEditable && onTitleBlocked()" />
                        <div class="research-header__chips">
                            <template v-if="study.status === 'draft' || !study.authors.length">
                                <span class="draft-author">Будет подписан: {{ agent?.name ?? study.owner.name }}</span>
                            </template>
                            <template v-else>
                                <AuthorChip v-for="item in study.authors" :key="item.did" :agent="agentOf(item)"
                                    :role="item.role"
                                    :signature="[...study.signatures].reverse().find(s => s.signerDid === item.did)"
                                    compact />
                            </template>
                            <AuthorChip v-if="study.editorDid && !study.authors.some(a => a.did === study!.editorDid)"
                                :agent="agentOf({ did: study.editorDid || '' })" role="editor" prefix="Редактор версии" compact
                                :signature="[...study.signatures].reverse().find(s => s.signerDid === study!.editorDid)" />
                            <PolicyBadge :policy="study.policy" :rights="study.rights" :status="study.status"
                                :editable="study.status === 'draft'"
                                :label="study.status === 'draft' ? 'Черновик политики' : undefined"
                                @update:policy="updateStudyPolicy" />
                            <n-popover trigger="click" placement="bottom-end" :show-arrow="false" raw>
                                <template #trigger>
                                    <button type="button" class="small-btn" :disabled="actionBusy"
                                        aria-label="Действия исследования" title="Действия исследования">
                                        <Icon name="ellipsis" :size="14" />Действия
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
                    <div class="research-header__meta">
                        <small v-if="study.etag">ETag: <code class="identifier">{{ study.etag }}</code></small>
                        <small v-if="study.previous">previous: {{ study.previous.id }}:{{ study.previous.version }}</small>
                        <small v-if="study.derivedFrom">derivedFrom: {{ study.derivedFrom.id }}:{{ study.derivedFrom.version }}</small>
                        <small v-if="study.editorDid">editorDid: <code class="identifier">{{ study.editorDid }}</code></small>
                    </div>
                    <n-alert v-if="saveError" type="error" class="save-alert">
                        {{ saveError }}
                        <div class="actions">
                            <button type="button" class="small-btn" @click="retrySave">Повторить</button>
                            <button type="button" class="small-btn" @click="load()">Загрузить заново</button>
                        </div>
                    </n-alert>
                    <nav class="research-tabs" role="tablist" aria-label="Разделы исследования">
                        <button type="button" role="tab" :aria-selected="tab === 'setup'"
                            @click="tab = 'setup'">Настройка</button>
                        <button type="button" role="tab" :aria-selected="tab === 'runs'"
                            @click="tab = 'runs'; loadRuns()">Запуски <span class="count">{{ history.length }}</span></button>
                    </nav>
                </template>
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
                    <router-link to="/" class="small-btn">Все исследования</router-link>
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

                <template v-if="tab === 'setup'">
                    <div class="editor-layout" :class="{
                        'editor-layout--palette-open': paletteOpen,
                        'editor-layout--pulse-open': pulseOpen,
                    }">
                        <MaterialPalette v-if="paletteOpen" class="palette-column" :api="api" :demo="demo"
                            :selected-question-id="selectedQuestionId"
                            :selected-question-number="selectedQuestionNumber"
                            @close="paletteOpen = false"
                            @add-material="onPaletteAddMaterial"
                            @add-question="onPaletteAddQuestion"
                            @add-statement="onPaletteAddStatement"
                            @highlight="onPaletteHighlight" />

                        <div class="questions-column">
                            <div class="questions-header">
                                <div class="questions-header__title">
                                    <h2>Вопросы <span class="count">{{ study.questions.length }}</span></h2>
                                    <span class="readiness-summary">{{ readySummary(study) }}</span>
                                </div>
                                <div class="actions">
                                    <button type="button" class="small-btn" :aria-expanded="paletteOpen"
                                        @click="togglePalette">
                                        <Icon name="paperclip" :size="14" />Материалы
                                    </button>
                                    <button type="button" class="small-btn" @click="toggleAllCollapsed">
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
                                        @select="selectedQuestionId = question.id"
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
                                    <div class="add-between">
                                        <button type="button" class="small-btn" @click="addQuestion(index + 1)">
                                            <Icon name="plus" :size="13" />Добавить вопрос
                                        </button>
                                    </div>
                                </template>
                                <div v-if="dropIndex === study.questions.length" class="drop-line" aria-hidden="true"></div>
                                <button ref="addQuestionButton" type="button" class="add-question-btn"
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

                        <div class="pulse-column" :class="{ 'pulse-column--open': pulseOpen }">
                            <button type="button" class="sheet-close narrow-only" @click="pulseOpen = false">
                                <Icon name="x" :size="14" />Закрыть пульт
                            </button>
                            <RightPulse :study="study" :agent="agent ?? study.owner" :demo="demo"
                                :history="history" :active-run="activeRun" :last-report="lastReport"
                                :last-successful-run="lastSuccessfulRun" :divergence="divergence"
                                :server-issues="serverIssues" :map-layers="mapLayers"
                                :map-active-ids="activeMapIds" :saving="saving" :starting="starting"
                                @start="startRun" @retry="retryActiveRun"
                                @open-report="emit('report', $event)"
                                @jump-issue="jumpToIssue" @expand-map="mapModalOpen = true"
                                @blocked="showNotice($event, true)" />
                        </div>
                    </div>

                    <div class="narrow-action-bar">
                        <span class="narrow-readiness">{{ narrowReadiness }}</span>
                        <button type="button" class="launch-button" @click="togglePulse">
                            <Icon name="play" :size="15" />Запустить
                        </button>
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

        <n-modal v-model:show="mapModalOpen" preset="card" title="Карта исследования"
            style="width:min(1120px,96vw)">
            <div class="stack">
                <GeoMapView :layers="mapLayers" :active-ids="activeMapIds" mode="full"
                    :empty-text="'Добавьте GeoJSON к вопросу, чтобы увидеть слой на карте'" />
                <div class="actions">
                    <button type="button" class="small-btn" @click="mapModalOpen = false">Закрыть</button>
                </div>
            </div>
        </n-modal>

        <MaterialPreviewModal v-model:show="previewShow" :api="api" :material="previewMaterial" />
    </div>
</template>
