<script setup lang="ts">
import { computed, defineAsyncComponent, nextTick, onMounted, onUnmounted, ref, shallowReactive, shallowRef, watch } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import { NModal } from 'naive-ui';
import { ApiError, isRouteUnavailable, type GeoContextApi } from '../../api/api.ts';
import { dateLabel, type Capabilities, type Material, type VersionRef } from '../../api/contract.ts';
import {
    canDerive, cloneStudy, parseVersionValue, runStateLabels,
    type ResearchApi, type ResearchRun, type ResearchStudy, type StudyInput, type VersionValue,
} from '../../api/research-model.ts';
import ResearchCatalog from '../../features/research/ResearchCatalog.vue';
import Editor from '../../features/research/Editor.vue';
import ResearchStart from '../../features/research/ResearchStart.vue';
import ResearchStatement from '../../features/research/ResearchStatement.vue';
import ResearchMapPage from '../../features/research/ResearchMapPage.vue';
import MaterialPage from '../../features/research/MaterialPage.vue';
import Library from '../../features/library/Library.vue';
import Grip from '../../shared/Grip.vue';
import Icon from '../../shared/Icon.vue';
import { diagnosticsTabs, settings, type DiagnosticsTab } from '../../shared/settings.ts';
import Explorer from './Explorer.vue';
import Inspector from './Inspector.vue';
import Panel from './Panel.vue';
import Reader from './Reader.vue';
import CommandBar from './CommandBar.vue';
import SettingsPage from './SettingsPage.vue';
import { useLayout } from './layout.ts';
const Account = defineAsyncComponent(() => import('../../features/account/Account.vue'));
import {
    activatePane as activatePaneState, activateTab, allTabs, closePane as closePaneState, closeTab as closeTabState,
    createInitialState, currentTab, cycleTab, mergePanes, moveActiveToOtherPane, moveTab as moveTabState,
    paneById, pinTab, reorderTab, resolveRoute, setTabSaved, splitPane, tabById,
    type PaneState, type Tab,
} from './panes.ts';
import { invoke, shortcutLabel, type Command } from './commands.ts';
import { resolveResearchActions, type ResearchActionId } from '../../features/research/actions.ts';

const props = defineProps<{
    api: GeoContextApi; researchApi: ResearchApi; agent: string; capabilities: Capabilities; demo: boolean; busy: boolean; error: string;
}>();
const emit = defineEmits<{ expired: []; logout: [] }>();
const router = useRouter();
const route = useRoute();
const { layout, narrow, drawer, maximized, resize, toggle, reset } = useLayout();
const editors = shallowReactive(new Map<number, InstanceType<typeof Editor>>());
type LeaveGuard = { canLeave: () => boolean | Promise<boolean> };
const accounts = shallowReactive(new Map<number, LeaveGuard>());

const state = ref<PaneState>(createInitialState());
const panes = computed(() => state.value.panes);
const tabs = computed(() => allTabs(state.value));
const tabViews = computed(() => [...tabs.value].sort((a, b) => a.uid - b.uid));
const activePane = computed(() => state.value.activePane);
const current = computed(() => currentTab(state.value));
const currentUid = computed(() => current.value?.uid);
const editor = computed(() => current.value ? editors.get(current.value.uid) : undefined);

const bar = ref<InstanceType<typeof CommandBar>>();
const home = shallowRef<InstanceType<typeof ResearchCatalog>>();
const library = shallowRef<InstanceType<typeof Library>>();
const studies = shallowRef<ResearchStudy[]>([]);
const materials = shallowRef<Material[]>([]);
const selected = ref('');
const selectedDoc = shallowRef<VersionRef>();
const features = shallowReactive(new Map<number, Record<string, unknown> | undefined>());
const materialTitles = shallowReactive(new Map<string, string>());
const help = ref(false);
const renameTarget = ref<ResearchStudy>();
const renameText = ref('');
const deleteTarget = ref<ResearchStudy>();
const log = ref<{ date: string; text: string; failed: boolean; uid: number }[]>([]);
const diagnostic = computed<DiagnosticsTab>({
    get: () => settings.diagnosticsTab,
    set: value => { settings.diagnosticsTab = value; },
});
const history = shallowRef<ResearchRun[]>([]);
const failed = ref(false);

function navigateToCurrent() {
    const tab = current.value;
    if (tab && route.path !== tab.path) void router.push(tab.path);
}
function apply(next: PaneState, navigate = true) {
    state.value = next;
    if (navigate) navigateToCurrent();
}
// Секции вкладок остаются в общем контейнере и не пересоздаются при переносе.
// Позицию прокрутки сохраняем явно: ширина окна при переносе меняется.
function withScroll(uids: number[], action: () => void) {
    const saved = new Map<number, { top: number; left: number }>();
    for (const uid of uids) {
        const element = document.querySelector<HTMLElement>(`[data-tab-uid="${uid}"]`);
        if (element) saved.set(uid, { top: element.scrollTop, left: element.scrollLeft });
    }
    action();
    void nextTick(() => {
        for (const [uid, position] of saved) {
            const element = document.querySelector<HTMLElement>(`[data-tab-uid="${uid}"]`);
            if (!element) continue;
            element.scrollTop = position.top;
            element.scrollLeft = position.left;
        }
    });
}
function selectTab(paneId: number, uid: number) {
    if (!tabById(state.value, uid)) return;
    apply(activateTab(state.value, paneId, uid));
}
function focusPane(paneId: number) {
    if (state.value.activePane === paneId) return;
    const pane = paneById(state.value, paneId);
    if (!pane || pane.active == null) return;
    apply(activatePaneState(state.value, paneId));
}
function cycle(by: number) {
    apply(cycleTab(state.value, by));
}
function pin(uid: number) {
    state.value = pinTab(state.value, uid);
}
function reorderTabInPane(paneId: number, uid: number, index: number) {
    state.value = reorderTab(state.value, paneId, uid, index);
}
async function leave(tab: Tab) {
    const editor = editors.get(tab.uid);
    if (editor) return await editor.canLeave();
    return await accounts.get(tab.uid)?.canLeave() ?? true;
}
async function closeTab(uid: number, force = false) {
    const located = tabById(state.value, uid);
    if (!located) return;
    if (!force && (located.tab.pinned || !await leave(located.tab))) return;
    const live = tabById(state.value, uid);
    if (!live || (!force && live.tab.pinned)) return;
    apply(closeTabState(state.value, uid, force));
}
function splitWorkspace() {
    if (narrow.value || panes.value.length >= 2) return;
    maximized.value = false;
    withScroll(tabs.value.map(tab => tab.uid), () => apply(splitPane(state.value)));
}
function closeWindow(paneId: number) {
    if (panes.value.length < 2) return;
    withScroll(tabs.value.map(tab => tab.uid), () => apply(closePaneState(state.value, paneId)));
}
function mergeWorkspace() {
    if (panes.value.length > 1) withScroll(tabs.value.map(tab => tab.uid), () => apply(mergePanes(state.value)));
}
function resetWorkspace() {
    reset();
    mergeWorkspace();
}
function moveToOtherPane() {
    if (panes.value.length < 2 || !current.value) return;
    const uid = current.value.uid;
    withScroll([uid], () => apply(moveActiveToOtherPane(state.value)));
}
function maximizePane(paneId: number) {
    if (state.value.activePane !== paneId) {
        const pane = paneById(state.value, paneId);
        if (!pane || pane.active == null) return;
        apply(activatePaneState(state.value, paneId));
    }
    maximized.value = !maximized.value;
}
function saved(tab: Tab, id: string) {
    const path = router.resolve({ name: 'editor', params: { id } }).path;
    const next = setTabSaved(state.value, tab.uid, id, path);
    state.value = next;
    selected.value = id;
    if (current.value?.uid === tab.uid) void router.replace(path);
    void reload();
}
function newInPane(paneId: number) {
    if (state.value.activePane !== paneId) state.value = activatePaneState(state.value, paneId);
    void router.push('/research/new');
}
function moveTabToPane(paneId: number, uid: number) {
    if (!tabById(state.value, uid)) return;
    withScroll([uid], () => apply(moveTabState(state.value, uid, paneId)));
}
function chooseTabForPane(paneId: number, event: Event) {
    const select = event.target as HTMLSelectElement;
    const value = select.value;
    select.value = '';
    if (value === '') return;
    moveTabToPane(paneId, Number(value));
}
function openLogTab(uid: number) {
    const located = tabById(state.value, uid);
    if (located) selectTab(located.pane.id, uid);
}
function tabFor(uid: number) {
    return tabById(state.value, uid)?.tab;
}
function isTabVisible(tab: Tab) {
    const pane = paneById(state.value, tab.pane);
    if (!pane || pane.active !== tab.uid) return false;
    if (maximized.value && state.value.activePane !== pane.id) return false;
    return true;
}

let dragging: number | null = null;
function beginDrag(uid: number, event: DragEvent) {
    dragging = uid;
    if (event.dataTransfer) {
        event.dataTransfer.effectAllowed = 'move';
        event.dataTransfer.setData('text/plain', String(uid));
    }
}
function endDrag() {
    dragging = null;
}
function dropToPane(paneId: number, index?: number) {
    if (dragging == null) return;
    const uid = dragging;
    dragging = null;
    const located = tabById(state.value, uid);
    if (!located) return;
    if (located.pane.id === paneId) {
        if (index !== undefined) reorderTabInPane(paneId, uid, index);
        return;
    }
    withScroll([uid], () => apply(moveTabState(state.value, uid, paneId, index)));
}

const gridStyle = computed(() => {
    if (panes.value.length < 2 || maximized.value) return { gridTemplateColumns: 'minmax(0, 1fr)' };
    const split = layout.value.split;
    return { gridTemplateColumns: `minmax(0, ${split}fr) 4px minmax(0, ${100 - split}fr)` };
});
function paneNavColumn(index: number) {
    if (maximized.value) return 1;
    return panes.value.length > 1 && index === 1 ? 3 : 1;
}
function navStyle(index: number) {
    return { gridRow: '1', gridColumn: String(paneNavColumn(index)) };
}
function paneColumn(paneId: number) {
    if (panes.value.length < 2 || maximized.value) return 1;
    return panes.value[0]?.id === paneId ? 1 : 3;
}
function panePlacement(paneId: number) {
    return { gridRow: '2', gridColumn: String(paneColumn(paneId)) };
}

let paneDrag: { startX: number; start: number; width: number } | undefined;
function beginPaneResize(event: PointerEvent) {
    const target = event.currentTarget as HTMLElement;
    target.setPointerCapture(event.pointerId);
    const width = target.parentElement?.getBoundingClientRect().width ?? innerWidth;
    paneDrag = { startX: event.clientX, start: settings.split, width: Math.max(1, width) };
}
function movePaneResize(event: PointerEvent) {
    const target = event.currentTarget as HTMLElement;
    if (!paneDrag || !target.hasPointerCapture(event.pointerId)) return;
    const delta = (event.clientX - paneDrag.startX) / paneDrag.width * 100;
    resizeSplit(paneDrag.start + delta);
}
function endPaneResize(event: PointerEvent) {
    const target = event.currentTarget as HTMLElement;
    if (target.hasPointerCapture(event.pointerId)) target.releasePointerCapture(event.pointerId);
    paneDrag = undefined;
}
function resizeSplit(value: number) {
    settings.split = Math.round(Math.max(25, Math.min(75, value)));
}
function resetSplit() {
    settings.split = 50;
}

// Маршрут следует за активной вкладкой активного окна. Уже открытый путь
// активирует своё окно и вкладку, новый открывается в активном окне.
watch(() => route.fullPath, () => {
    const kind = String(route.name);
    if (kind === 'login') return;
    state.value = resolveRoute(state.value, {
        kind,
        id: String(route.params.id ?? ''),
        version: parseVersionValue(route.params.version, 0),
        run: String(route.params.run ?? route.query.run ?? ''),
        path: route.path,
    });
}, { immediate: true });

function study(id: string) {
    return studies.value.find(s => s.id === id);
}
const item = computed(() => {
    const t = current.value;
    if (!t) return undefined;
    return t.kind === 'home' ? study(selected.value)
        : ['editor', 'map', 'result'].includes(t.kind) ? study(t.id) : undefined;
});
const source = computed(() => selectedDoc.value ?? (current.value?.kind === 'document'
    ? { id: current.value.id, version: Number(current.value.version) || 0 } : undefined));
const runs = computed<ResearchRun[]>(() => {
    const value = editor.value?.history;
    return Array.isArray(value) ? value : history.value;
});
const names: Record<string, string> = {
    home: 'Обзор', library: 'Библиотека', report: 'Пример отчёта', form: 'Новое исследование',
    account: 'Личный кабинет', settings: 'Настройки',
};
function title(t: Tab) {
    if (t.kind === 'material') {
        const name = materialTitles.get(t.id + ':' + t.version)
            ?? materials.value.find(m => m.key.id === t.id)?.name ?? t.id;
        return name + ', ред. ' + t.version;
    }
    if (t.kind === 'document') return (materials.value.find(m => m.key.id === t.id)?.name ?? t.id) + ', ред. ' + t.version;
    if (t.kind === 'statement') return 'Утверждение ' + t.id.slice(0, 8) + (t.version ? ', версия ' + t.version : '');
    const prefix = t.kind === 'result' ? 'Результат: ' : t.kind === 'map' ? 'Карта: ' : '';
    const target = study(t.id);
    const label = target ? (target.title || 'Новое исследование') : (t.id || 'Не найдено');
    return names[t.kind] ?? (prefix + label);
}
function mobileTitle(t: Tab) {
    if (t.kind === 'result') return 'Результат';
    if (t.kind === 'statement') return 'Утверждение';
    if (t.kind === 'map') return 'Карта';
    if (t.kind === 'material' || t.kind === 'document') return 'Материал';
    if (t.kind === 'form') return 'Новое исследование';
    if (t.kind === 'editor') return study(t.id)?.title || 'Исследование';
    return names[t.kind] ?? title(t);
}
function goBack() {
    const currentUidValue = current.value?.uid;
    for (const uid of state.value.recent) {
        if (uid === currentUidValue) continue;
        const located = tabById(state.value, uid);
        if (located?.tab.path && located.tab.path !== route.path) {
            void router.push(located.tab.path);
            return;
        }
    }
    void router.push('/');
}
function record(text: string, error = false, uid = current.value?.uid ?? 0) {
    log.value.unshift({ date: new Date().toLocaleTimeString('ru'), text, failed: error, uid });
    log.value.length = Math.min(150, log.value.length);
    if (error && settings.autoOpenDiagnostics) {
        diagnostic.value = 'Ошибки';
        layout.value.bottom = true;
        maximized.value = false;
    }
}
let generation = 0;
async function reload() {
    const seq = ++generation;
    const [researchResult, filesResult] = await Promise.allSettled([
        props.researchApi.list(),
        props.api.materials(),
    ]);
    if (seq !== generation) return;
    let broken = false;
    if (researchResult.status === 'fulfilled') {
        studies.value = researchResult.value;
        if (!study(selected.value)) selected.value = researchResult.value.find(entry => !entry.archived)?.id ?? '';
    } else {
        const error = researchResult.reason;
        if (error instanceof ApiError && error.status === 401) { emit('expired'); return; }
        broken = true;
        record(isRouteUnavailable(error) ? 'Интерфейс исследования новой модели не подключён к сервису.' : 'Каталог исследований недоступен.', true);
    }
    if (filesResult.status === 'fulfilled') {
        materials.value = filesResult.value;
    } else {
        const error = filesResult.reason;
        if (error instanceof ApiError && error.status === 401) { emit('expired'); return; }
        broken = true;
        record('Библиотека недоступна. Обновите список.', true);
    }
    failed.value = broken;
}
function activity(t: Tab, text: string, error: boolean) {
    record(text, error, t.uid);
    if (text === runStateLabels.succeeded) void reload();
}
function editable(id: string) {
    const t = tabs.value.find(tab => tab.kind === 'editor' && tab.id === id);
    const e = t && editors.get(t.uid);
    return !t || !!e && !e.locked && !e.dirty && !!e.editable;
}
async function changedCatalog() {
    const previous = studies.value;
    await reload();
    for (const t of tabs.value) {
        if (t.kind === 'editor' && editable(t.id) &&
            previous.find(s => s.id === t.id)?.version !== study(t.id)?.version) {
            await editors.get(t.uid)?.load(false);
        }
    }
}
async function removed(id: string) {
    for (const t of [...tabs.value]) if (t.id === id && ['editor', 'map', 'result'].includes(t.kind)) await closeTab(t.uid, true);
}
watch(item, async (value, _, cleanup) => {
    history.value = [];
    let live = true;
    cleanup(() => { live = false; });
    if (!value || editor.value) return;
    try {
        const list = await props.researchApi.runs(value.id);
        if (live) history.value = list;
    } catch (error) {
        if (error instanceof ApiError && error.status === 401) emit('expired');
        else if (live) record('Не удалось получить историю', true);
    }
});
const pageTitle = computed(() => current.value ? title(current.value) : 'Геоконтекст');
watch(pageTitle, value => { document.title = current.value ? value + ' | Геоконтекст' : value; }, { immediate: true });
watch(currentUid, () => {
    drawer.value = '';
    selectedDoc.value = undefined;
});
watch([currentUid, activePane], () => {
    void nextTick(() => document.querySelector('.pane-tabs.current .active')?.scrollIntoView({ block: 'nearest', inline: 'nearest' }));
});
watch(() => props.error, value => { if (value) record(value, true); });
watch(narrow, value => {
    if (value) mergeWorkspace();
});
function openSource(k: VersionRef) {
    drawer.value = '';
    void router.push({ name: 'document', params: { id: k.id, version: k.version } });
}
async function findMaterial(key: VersionRef) {
    await router.push('/library');
    await nextTick();
    if (library.value) library.value.focusMaterial(key);
}
async function openAccountResearch(id: string, runId: string | null) {
    await router.push('/research/' + id);
    await nextTick();
    if (runId) editor.value?.section('history');
}
function inspect(k?: VersionRef) {
    selectedDoc.value = k;
    maximized.value = false;
    drawer.value = narrow.value ? 'right' : '';
    if (!narrow.value) layout.value.right = true;
}
async function filter(label: string) {
    drawer.value = '';
    await router.push('/');
    if (home.value) home.value.filter = label === 'Исследования' ? 'all' : label === 'Избранное' ? 'favorite' : 'archive';
}
async function perform(s: ResearchStudy, cmd: string) {
    const id = s.id;
    selected.value = id;
    drawer.value = '';
    try {
        if (cmd === 'Карта') { await router.push('/map/' + id); return; }
        if (cmd === 'Утверждение' || cmd === 'Отчёт' || cmd === 'Экспорт') {
            if (s.latestSuccessfulRunId) await router.push('/result/' + id + '/' + s.latestSuccessfulRunId);
            return;
        }
        if (cmd === 'Открыть' || cmd === 'Материалы' || cmd === 'Материалы исследования') {
            await router.push('/research/' + id);
            await nextTick();
            if (cmd === 'Материалы' || cmd === 'Материалы исследования') editor.value?.section('materials');
            return;
        }
        if (cmd === 'История запусков') {
            await router.push('/research/' + id);
            await nextTick();
            editor.value?.section('history');
            return;
        }
        if (cmd === 'Свойства') {
            await router.push('/');
            inspect();
            return;
        }
        if (cmd === 'Дублировать') {
            if (s.status === 'draft' || !canDerive(s)) return;
            const copy = await props.researchApi.create({ kind: 'copy', id, version: s.version });
            await reload();
            await router.push('/research/' + copy.data.id);
            return;
        }
        if (cmd === 'Переименовать') {
            renameTarget.value = s;
            renameText.value = s.title;
            return;
        }
        if (cmd === 'В избранное' || cmd === 'Из избранного') {
            const latest = await props.researchApi.get(id);
            await props.researchApi.setFavorite(id, !s.favorite, latest.etag);
            await reload();
            return;
        }
        if (cmd === 'В архив' || cmd === 'Восстановить') {
            const latest = await props.researchApi.get(id);
            await props.researchApi.setArchived(id, !s.archived, latest.etag);
            await reload();
            return;
        }
        if (cmd === 'Удалить') {
            deleteTarget.value = s;
        }
    } catch (error) {
        if (error instanceof ApiError && error.status === 401) emit('expired');
        else record('Не удалось выполнить действие с исследованием.', true);
    }
}
function action(s: ResearchStudy, cmd: string) {
    void perform(s, cmd);
}
async function confirmRename() {
    const target = renameTarget.value;
    renameTarget.value = undefined;
    if (!target) return;
    const title = renameText.value.trim();
    if (!title || title === target.title) return;
    try {
        const latest = await props.researchApi.get(target.id);
        const data = cloneStudy(latest.data);
        data.title = title;
        const input: StudyInput = {
            id: data.id, version: data.version, title: data.title, questions: data.questions,
            policy: data.policy, extraFields: data.extraFields,
            favorite: data.favorite, archived: data.archived,
        };
        await props.researchApi.save(target.id, input, latest.etag);
        await reload();
    } catch (error) {
        if (error instanceof ApiError && error.status === 401) emit('expired');
        else record('Не удалось переименовать исследование.', true);
    }
}
async function confirmDeleteStudy() {
    const target = deleteTarget.value;
    deleteTarget.value = undefined;
    if (!target) return;
    try {
        const latest = await props.researchApi.get(target.id);
        await props.researchApi.remove(target.id, latest.etag);
        await removed(target.id);
        await reload();
    } catch (error) {
        if (error instanceof ApiError && error.status === 401) emit('expired');
        else record('Не удалось удалить исследование.', true);
    }
}
function openResult(id: string, run: string) {
    void router.push({ name: 'result', params: { id, run } });
}
function openStatement(id: string, version: VersionValue) {
    void router.push({ name: 'statement', params: { id, version } });
}
const researchMenuIds: ResearchActionId[] = ['open', 'map', 'runs', 'report', 'rename', 'duplicate',
    'favorite', 'archive', 'export', 'delete'];
const commands = computed<Command[]>(() => {
    const e = editor.value;
    const t = current.value;
    const s = item.value;
    const research = resolveResearchActions(researchMenuIds, {
        hasStudy: !!s,
        favorite: s?.favorite,
        archived: s?.archived,
        successfulRun: s ? !!s.latestSuccessfulRunId : undefined,
        editable: s ? editable(s.id) : undefined,
    }).map(a => ({
        group: a.group,
        label: a.label,
        icon: a.icon,
        disabled: a.disabled,
        reason: a.reason,
        danger: a.danger,
        execute: () => s && action(s, a.command),
    }));
    return [
        { group: 'Файл', label: 'Новое исследование', icon: 'plus', tool: 'Новое исследование', shortcut: 'Ctrl+Alt+N', execute: () => router.push('/research/new') },
        { group: 'Файл', label: 'Все исследования', icon: 'list', shortcut: 'Alt+Digit1', execute: () => filter('Все') },
        { group: 'Файл', label: 'Личный кабинет', icon: 'user', execute: () => router.push('/account') },
        { group: 'Файл', label: 'Сохранить', icon: 'save', shortcut: 'Ctrl+S', disabled: !e?.dirty,
            reason: !e?.dirty ? 'Нет несохранённых изменений' : undefined, execute: () => { void e?.flush(); } },
        { group: 'Файл', label: 'Выйти', icon: 'log-out', disabled: props.busy, reason: props.busy ? 'Дождитесь завершения действия' : undefined, execute: () => emit('logout') },
        ...research,
        { group: 'Вид', label: 'Проводник', icon: 'folder-tree', shortcut: 'Ctrl+B', execute: () => toggle('left') },
        { group: 'Вид', label: 'Свойства', icon: 'info', shortcut: 'Alt+Enter', execute: () => toggle('right') },
        { group: 'Вид', label: 'Диагностика', icon: 'activity', shortcut: 'Ctrl+J', execute: () => toggle('bottom') },
        { group: 'Вид', label: 'Настройки', icon: 'settings', shortcut: 'Ctrl+Comma', execute: () => router.push('/settings') },
        ...['Компактно', 'Комфортно', 'Увеличено'].map((label, i) => ({ group: 'Вид', label, icon: 'sliders-horizontal' as const, submenu: 'Плотность', execute: () => layout.value.density = i as 0 | 1 | 2 })),
        { group: 'Исследование', label: 'Запустить исследование', icon: 'play', tool: 'Запуск', shortcut: 'Ctrl+Enter',
            disabled: !e || !e.canRun,
            reason: !e ? 'Откройте исследование' : !e.canRun ? 'Запуск сейчас недоступен' : undefined,
            execute: () => { e?.section('launch'); void e?.startRun(); } },
        { group: 'Данные', label: 'Библиотека', icon: 'library', tool: 'Библиотека', shortcut: 'Ctrl+Alt+L', execute: () => router.push('/library') },
        { group: 'Инструменты', label: 'Обновить список', icon: 'refresh-cw', execute: () => { void changedCatalog(); void library.value?.refresh(); } },
        { group: 'Инструменты', label: 'Поиск команды', icon: 'search', tool: 'Команды', shortcut: 'Ctrl+K', execute: () => bar.value?.open() },
        { group: 'Окно', label: 'Следующая вкладка', icon: 'chevron-right', shortcut: 'Alt+BracketRight', execute: () => cycle(1) },
        { group: 'Окно', label: 'Предыдущая вкладка', icon: 'chevron-left', shortcut: 'Alt+BracketLeft', execute: () => cycle(-1) },
        { group: 'Окно', label: 'Закрепить / открепить', icon: 'pin', disabled: !t || !t.uid,
            reason: !t ? 'Нет активной вкладки' : !t.uid ? 'Обзор закреплён' : undefined, execute: () => t && pin(t.uid) },
        { group: 'Окно', label: 'Закрыть вкладку', icon: 'x', shortcut: 'Alt+W', disabled: !t || t.pinned,
            reason: !t ? 'Нет активной вкладки' : t.pinned ? 'Вкладка закреплена' : undefined,
            execute: () => t && void closeTab(t.uid) },
        { group: 'Окно', label: 'Переместить в другое окно', icon: 'columns-2', shortcut: 'Alt+M', disabled: !t || panes.value.length < 2,
            reason: !t ? 'Нет активной вкладки' : panes.value.length < 2 ? 'Откройте второе окно' : undefined, execute: moveToOtherPane },
        { group: 'Окно', label: 'Разделить редактор', icon: 'columns-2', disabled: narrow.value || panes.value.length >= 2,
            reason: narrow.value ? 'Недоступно на узком экране' : panes.value.length >= 2 ? 'Окна уже разделены' : undefined, execute: splitWorkspace },
        { group: 'Окно', label: 'Закрыть активное окно', icon: 'panel-left-close', disabled: panes.value.length < 2,
            reason: panes.value.length < 2 ? 'Есть только одно окно' : undefined, execute: () => closeWindow(activePane.value) },
        { group: 'Окно', label: maximized.value ? 'Свернуть активное окно' : 'Развернуть активное окно',
            icon: maximized.value ? 'minimize-2' : 'maximize-2', shortcut: 'Ctrl+Shift+F', execute: () => maximized.value = !maximized.value },
        { group: 'Окно', label: 'Восстановить расположение', icon: 'rotate-ccw', execute: resetWorkspace },
        ...props.demo ? [{ group: 'Справка', label: 'Пример отчёта', icon: 'file-text' as const, execute: () => router.push('/reports/demo-run') }] : [],
        { group: 'Справка', label: 'Горячие клавиши', icon: 'keyboard', shortcut: 'F1', execute: () => help.value = true },
    ];
});
function execute(label: string) {
    invoke(commands.value.find(c => c.label === label));
}
async function canLeave() {
    for (const e of editors.values()) if (!await e.canLeave()) return false;
    for (const account of accounts.values()) if (!await account.canLeave()) return false;
    return true;
}
defineExpose({ canLeave });
onMounted(() => { void reload(); window.addEventListener('resize', resize); });
onUnmounted(() => window.removeEventListener('resize', resize));
</script>

<template>
    <div class="desktop" :class="'density-' + layout.density">
        <CommandBar ref="bar" :commands="commands" :demo="demo" :agent="agent" :narrow="narrow"
            :show-quick="settings.showQuick" :labels="settings.toolbarLabels"
            :left-open="narrow ? drawer === 'left' : layout.left"
            :right-open="narrow ? drawer === 'right' : layout.right" :bottom-open="layout.bottom"
            @toggle="toggle" @account="router.push('/account')" @settings="router.push('/settings')"
            @logout="emit('logout')" />
        <div class="body">
            <div v-if="drawer" class="shade" @click="drawer = ''"></div>
            <Panel v-show="!maximized && (narrow ? drawer === 'left' : layout.left)" title="Проводник" side="left"
                :style="{ width: layout.width + 'px' }" @close="toggle('left')">
                <Explorer :api="api" @inspect="inspect" @search="findMaterial" @error="record('Материал недоступен',true)" :studies="studies" :materials="materials" :selected="item?.id" :editable="editable"
                    @action="action" @source="openSource" @filter="filter" />
            </Panel>
            <Grip v-if="!maximized && !narrow && layout.left" label="Проводник" :size="layout.width"
                @resize="layout.width = $event; resize()" />
            <main id="content" tabindex="-1">
                <div class="panes" :class="{ split: panes.length > 1 && !maximized, maximized }" :style="gridStyle">
                    <div v-if="narrow && current && current.kind !== 'home'" class="mobile-pagebar">
                        <button type="button" class="icon-btn mobile-pagebar__back" aria-label="Назад" title="Назад"
                            @click="goBack">
                            <Icon name="arrow-left" :size="19" />
                        </button>
                        <span class="mobile-pagebar__title">{{ mobileTitle(current) }}</span>
                    </div>
                    <nav v-for="(p, i) in panes" :key="'tabs-' + p.id" v-show="!maximized || p.id === activePane"
                        class="tabs pane-tabs" :class="{ current: p.id === activePane }" role="tablist"
                        :aria-label="i === 0 ? 'Вкладки левого окна' : 'Вкладки правого окна'" :style="navStyle(i)"
                        @dragover.prevent @drop.prevent="dropToPane(p.id)">
                        <div v-for="(t, j) in p.tabs" :key="t.uid" draggable="true"
                            :class="{ active: p.active === t.uid }"
                            @dragstart.stop="beginDrag(t.uid, $event)" @dragover.prevent @drop.prevent.stop="dropToPane(p.id, j)"
                            @dragend="endDrag"
                            @keydown.alt.left.prevent="reorderTabInPane(p.id, t.uid, j - 1)"
                            @keydown.alt.right.prevent="reorderTabInPane(p.id, t.uid, j + 1)">
                            <button role="tab" :aria-selected="p.active === t.uid" :title="title(t)"
                                @click="selectTab(p.id, t.uid)"><span class="tab-label">{{ title(t) }}</span></button>
                            <button v-if="t.uid" class="icon-btn" :aria-label="t.pinned ? 'Открепить' : 'Закрепить'"
                                :title="t.pinned ? 'Открепить' : 'Закрепить'" @click.stop="pin(t.uid)">
                                <Icon name="pin" :size="13" :filled="t.pinned" />
                            </button>
                            <button v-if="!t.pinned" class="icon-btn" aria-label="Закрыть вкладку" title="Закрыть вкладку"
                                @click.stop="closeTab(t.uid)">
                                <Icon name="x" :size="14" />
                            </button>
                        </div>
                        <button class="icon-btn" title="Новое исследование" aria-label="Новое исследование"
                            @click="newInPane(p.id)">
                            <Icon name="plus" :size="15" />
                        </button>
                        <button v-if="panes.length > 1" class="icon-btn"
                            :title="i === 0 ? 'Закрыть левое окно' : 'Закрыть правое окно'"
                            :aria-label="i === 0 ? 'Закрыть левое окно' : 'Закрыть правое окно'" @click="closeWindow(p.id)">
                            <Icon :name="i === 0 ? 'panel-left-close' : 'panel-right-close'" :size="15" />
                        </button>
                        <button class="icon-btn end" :disabled="p.active === null"
                            :title="maximized && activePane === p.id ? 'Свернуть активное окно' : 'Развернуть активное окно'"
                            :aria-label="maximized && activePane === p.id ? 'Свернуть активное окно' : 'Развернуть активное окно'"
                            @click="maximizePane(p.id)">
                            <Icon :name="maximized && activePane === p.id ? 'minimize-2' : 'maximize-2'" :size="15" />
                        </button>
                    </nav>
                    <span v-if="panes.length > 1 && !maximized" role="separator" tabindex="0"
                        aria-label="Ширина окон" aria-orientation="vertical"
                        :aria-valuenow="Math.round(settings.split)" aria-valuemin="25" aria-valuemax="75"
                        class="grip pane-grip" style="grid-row: 1 / span 2; grid-column: 2"
                        @pointerdown.prevent.stop="beginPaneResize" @pointermove="movePaneResize"
                        @pointerup="endPaneResize" @pointercancel="endPaneResize"
                        @keydown.left.prevent="resizeSplit(settings.split - 5)"
                        @keydown.right.prevent="resizeSplit(settings.split + 5)"
                        @keydown.home.prevent="resizeSplit(25)" @keydown.end.prevent="resizeSplit(75)"
                        @dblclick="resetSplit" />
                    <section v-for="p in panes.filter(pane => pane.tabs.length === 0)" :key="'empty-' + p.id"
                        v-show="!maximized || p.id === activePane" class="pane empty-pane"
                        :class="{ 'pane-current': p.id === activePane }" :style="panePlacement(p.id)"
                        aria-label="Пустое окно" @dragover.prevent @drop.prevent.stop="dropToPane(p.id)"
                        @pointerdown="focusPane(p.id)">
                        <p>В этом окне нет вкладок</p>
                        <label v-if="tabs.some(t => t.pane !== p.id)">Выберите вкладку
                            <select :value="''" aria-label="Выбрать вкладку для пустого окна"
                                @change="chooseTabForPane(p.id, $event)">
                                <option value="" disabled>Выберите вкладку</option>
                                <option v-for="t in tabs.filter(tab => tab.pane !== p.id)" :key="t.uid"
                                    :value="String(t.uid)">{{ title(t) }}</option>
                            </select>
                        </label>
                        <p v-else>В другом окне пока нет вкладок.</p>
                        <button @click="newInPane(p.id)">Новое исследование</button>
                    </section>
                    <section v-for="t in tabViews" v-show="isTabVisible(t)" :key="t.uid" :data-tab-uid="t.uid"
                        class="pane" :class="{ 'pane-current': t.pane === activePane }" :style="panePlacement(t.pane)"
                        :aria-label="title(t)" @pointerdown="focusPane(t.pane)" @focusin="focusPane(t.pane)">
                        <ResearchCatalog v-if="t.kind === 'home'" :ref="el => home = el as InstanceType<typeof ResearchCatalog>"
                            :api="researchApi" :list="studies" :selected="selected" :editable="editable" :reload="changedCatalog"
                            @select="selected = $event.id" @removed="removed" @open="id => router.push('/research/' + id)"
                            @expired="emit('expired')" @event="record($event, true, t.uid)" />
                        <ResearchStart v-else-if="t.kind === 'form'" :api="researchApi" :demo="demo"
                            @created="saved(t, $event)" @expired="emit('expired')" />
                        <Editor v-else-if="t.kind === 'editor'"
                            :ref="el => { if (el) editors.set(t.uid, el as InstanceType<typeof Editor>); else editors.delete(t.uid) }"
                            :api="researchApi" :demo="demo" :id="t.id" :uid="t.uid" :active="current?.uid === t.uid" :run="t.run"
                            @expired="emit('expired')" @refresh="changedCatalog"
                            @report="openResult(t.id, $event)" @open="id => router.push('/research/' + id)"
                            @event="(text, error) => activity(t, text, error)" />
                        <Library v-else-if="t.kind === 'library'" :ref="el => library = el as InstanceType<typeof Library>"
                            :api="api" :demo="demo" @expired="emit('expired')" @refresh="reload" @document="openSource" />
                        <Account v-else-if="t.kind === 'account'"
                            :ref="el => { if (el) accounts.set(t.uid, el as unknown as LeaveGuard); else accounts.delete(t.uid) }"
                            :api="api" :capabilities="capabilities"
                            :demo="demo" :agent="agent" :active="isTabVisible(t)" @expired="emit('expired')"
                            @material="findMaterial" @research="openAccountResearch" />
                        <ResearchMapPage v-else-if="t.kind === 'map'" :api="researchApi" :id="t.id"
                            @expired="emit('expired')" />
                        <ResearchStatement v-else-if="t.kind === 'result'" :api="researchApi" :research-id="t.id"
                            :run-id="t.run" :active="isTabVisible(t)" @expired="emit('expired')" @saved="openStatement" />
                        <ResearchStatement v-else-if="t.kind === 'statement'" :api="researchApi" :research-id="t.id"
                            :statement-id="t.id" :version="t.version || undefined" :active="isTabVisible(t)"
                            @expired="emit('expired')" @saved="openStatement" />
                        <MaterialPage v-else-if="t.kind === 'material'" :api="researchApi" :id="t.id"
                            :version="t.version" :active="isTabVisible(t)" @expired="emit('expired')"
                            @loaded="materialTitles.set(t.id + ':' + t.version, $event)" />
                        <SettingsPage v-else-if="t.kind === 'settings'" @reset-layout="resetWorkspace" />
                        <Reader v-else-if="['document', 'report'].includes(t.kind)" :api="api"
                            :source="t.kind === 'document' ? { id: t.id, version: Number(t.version) || 0 } : undefined"
                            :geo="materials.some(m => m.key.id === t.id && m.kind === 'geojson')"
                            :run="t.kind === 'report' ? 'demo-run' : t.run" @expired="emit('expired')" @event="record($event,true,t.uid)" />
                        <router-link v-else to="/">Вернуться на главную</router-link>
                    </section>
                </div>
                <template v-if="layout.bottom && !maximized">
                    <Grip vertical reverse label="Диагностика" :size="layout.height" @resize="layout.height = $event; resize()" />
                    <div class="diagnostics" :style="{ height: layout.height + 'px' }">
                        <nav class="actions">
                            <button v-for="d in diagnosticsTabs" :key="d" :aria-pressed="diagnostic === d" @click="diagnostic = d">{{ d }}</button>
                            <button class="end icon-btn" title="Свернуть диагностику" aria-label="Свернуть диагностику" @click="toggle('bottom')">
                                <Icon name="panel-bottom-close" />
                            </button>
                        </nav>
                        <div class="scroll">
                            <template v-if="diagnostic === 'Запуски'">
                                <small v-if="!runs.length">Нет запусков для выбранного объекта</small>
                                <div v-for="r in runs" :key="r.id" class="line">
                                    <time>{{ dateLabel(r.createdAt) }}</time><span>{{ runStateLabels[r.state] }}</span>
                                    <button v-if="item && r.state === 'succeeded'" @click="openResult(item.id, r.id + ':' + r.version)">Открыть утверждение</button>
                                </div>
                            </template>
                            <template v-else>
                                <div v-for="(entry,i) in log.filter(l => diagnostic === 'Журнал' || l.failed)" :key="i" class="line">
                                    <time>{{ entry.date }}</time>
                                    <button v-if="tabFor(entry.uid)" @click="openLogTab(entry.uid)">
                                        {{ title(tabFor(entry.uid)!) }}
                                    </button>{{ entry.text }}
                                </div>
                            </template>
                        </div>
                    </div>
                </template>
            </main>
            <Grip v-if="!maximized && !narrow && layout.right" reverse label="Свойства" :size="layout.inspector"
                @resize="layout.inspector = $event; resize()" />
            <Panel v-show="!maximized && (narrow ? drawer === 'right' : layout.right)" title="Свойства" side="right"
                :style="{ width: layout.inspector + 'px' }" class="right" @close="toggle('right')">
                <Inspector :api="api" :item="item" :studies="studies" :source="source" :attributes="features.get(current?.uid ?? -1)"
                    :run="current?.run" @source="openSource" @event="record" />
            </Panel>
        </div>
        <footer v-if="settings.showStatus">
            <button @click="execute('Обновить список')">
                <span class="status-dot" :class="{ failed }"></span>
                {{ failed ? 'Ошибка связи' : demo ? 'Локально' : 'Сеанс активен' }}
            </button>
            <span class="footer-context">{{ editor?.status || item?.title || (current ? title(current) : 'Нет активной вкладки') }}</span>
        </footer>
        <n-modal v-model:show="help" preset="card" title="Горячие клавиши" style="width:min(460px,96vw)">
            <div v-for="c in commands.filter(c => c.shortcut)" :key="c.label" class="panel-heading">
                {{ c.label }} <kbd>{{ shortcutLabel(c.shortcut) }}</kbd>
            </div>
            <p>Сочетания Alt + [ и Alt + ] меняют порядок вкладок в фокусе. Alt + M переносит активную вкладку в другое окно. Для сравнения откройте две вкладки и выберите «Разделить редактор».</p>
        </n-modal>
        <n-modal :show="!!renameTarget" preset="card" title="Переименовать исследование"
            style="width:min(460px,95vw)" @update:show="value => { if (!value) renameTarget = undefined; }">
            <div v-if="renameTarget" class="stack">
                <input v-model="renameText" aria-label="Новое название исследования" placeholder="Название"
                    @keydown.enter="confirmRename" />
                <div class="actions">
                    <button type="button" class="small-btn small-btn--primary" @click="confirmRename">Сохранить</button>
                    <button type="button" class="small-btn" @click="renameTarget = undefined">Отмена</button>
                </div>
            </div>
        </n-modal>
        <n-modal :show="!!deleteTarget" preset="card" title="Удалить исследование?"
            style="width:min(460px,95vw)" @update:show="value => { if (!value) deleteTarget = undefined; }">
            <div v-if="deleteTarget" class="stack">
                <p><strong>{{ deleteTarget.title || 'Без названия' }}</strong></p>
                <p>Удалить исследование вместе с вопросами, запусками и результатами? Материалы останутся в библиотеке.</p>
                <div class="actions">
                    <button type="button" class="small-btn small-btn--danger" @click="confirmDeleteStudy">Удалить</button>
                    <button type="button" class="small-btn" @click="deleteTarget = undefined">Отмена</button>
                </div>
            </div>
        </n-modal>
    </div>
</template>
