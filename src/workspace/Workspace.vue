<script setup lang="ts">
import { computed, nextTick, onMounted, onUnmounted, ref, shallowRef, shallowReactive, watch } from 'vue';
import { useRouter } from 'vue-router';
import { NModal } from 'naive-ui';
import { ApiError, type GeoContextApi } from '../api/api.ts';
import { states, dateLabel, type Research, type Material, type VersionRef, type RunSummary } from '../api/contract.ts';
import Home from '../modules/research/Home.vue';
import Editor from '../modules/research/Editor.vue';
import Library from '../modules/library/Library.vue';
import GeoMap from '../modules/map/GeoMap.vue';
import Grip from '../shared/Grip.vue';
import Icon from '../shared/Icon.vue';
import { diagnosticsTabs, settings, type DiagnosticsTab } from '../shared/settings.ts';
import Explorer from './Explorer.vue';
import Inspector from './Inspector.vue';
import Panel from './Panel.vue';
import Reader from './Reader.vue';
import CommandBar from './CommandBar.vue';
import SettingsDialog from './SettingsDialog.vue';
import { useLayout } from './layout.ts';
import { useTabs, type Tab } from './tabs.ts';
import { invoke, shortcutLabel, type Command } from './commands.ts';
import { resolveResearchActions, type ResearchActionId } from '../modules/research/actions.ts';

const props = defineProps<{ api: GeoContextApi; agent: string; demo: boolean; busy: boolean; error: string }>();
const emit = defineEmits<{ expired: []; logout: [] }>();
const router = useRouter();
const { layout, narrow, drawer, maximized, resize, toggle, reset } = useLayout();
const editors = shallowReactive(new Map<number, InstanceType<typeof Editor>>());
const { tabs, active, current, beside, close, cycle, split, saved, move } = useTabs(async tab =>
    await editors.get(tab.uid)?.canLeave() ?? true);
const bar = ref<InstanceType<typeof CommandBar>>();
const home = shallowRef<InstanceType<typeof Home>>();
const library = shallowRef<InstanceType<typeof Library>>();
const studies = shallowRef<Research[]>([]);
const materials = shallowRef<Material[]>([]);
const selected = ref('');
const selectedDoc = shallowRef<VersionRef>();
const features = shallowReactive(new Map<number, Record<string, unknown> | undefined>());
const help = ref(false);
const settingsOpen = ref(false);
const log = ref<{ date: string; text: string; failed: boolean; uid: number }[]>([]);
const diagnostic = computed<DiagnosticsTab>({
    get: () => settings.diagnosticsTab,
    set: value => { settings.diagnosticsTab = value; },
});
const history = shallowRef<RunSummary[]>([]);
const failed = ref(false);
const editor = computed(() => editors.get(active.value));
const study = (id: string) => studies.value.find(s => s.key.id === id);
const item = computed(() => current.value.kind === 'home' ? study(selected.value) : ['editor','map','result'].includes(current.value.kind) ? study(current.value.id) : undefined);
const source = computed(() => selectedDoc.value ?? (current.value.kind === 'document'
    ? { id: current.value.id, version: current.value.version } : undefined));
const runs = computed(() => editor.value?.runs?.history ?? history.value);
const names: Record<string, string> = { home: 'Обзор', library: 'Библиотека', report: 'Пример отчёта', form: 'Новое исследование' };
function title(t: Tab) {
    if (t.kind === 'document') return (materials.value.find(m => m.key.id === t.id)?.name ?? t.id) + ', ред. ' + t.version;
    const prefix = t.kind === 'result' ? 'Отчёт: ' : t.kind === 'map' ? 'Карта: ' : '';
    return names[t.kind] ?? (prefix + (study(t.id)?.title ?? (t.id || 'Не найдено')));
}
function record(text: string, error = false, uid = active.value) {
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
    try {
        const [live, archive, files] = await Promise.all([props.api.researches(false), props.api.researches(true), props.api.materials()]);
        if (seq !== generation) return;
        studies.value = [...live, ...archive];
        materials.value = files;
        if (!study(selected.value)) selected.value = live[0]?.key.id ?? '';
        failed.value = false;
    } catch (e) {
        if (e instanceof ApiError && e.status === 401) emit('expired');
        else { failed.value = true; record('Каталог недоступен. Обновите список.', true); }
    }
}
function activity(t: Tab, text: string, error: boolean) {
    record(text, error, t.uid);
    if (text === states.succeeded) void reload();
    if (text === states.awaiting_confirmation && t.uid !== active.value) {
        diagnostic.value = 'Журнал';
        if (settings.autoOpenDiagnostics) layout.value.bottom = true;
    }
}
function editable(id: string) {
    const t = tabs.value.find(t => t.kind === 'editor' && t.id === id);
    const e = t && editors.get(t.uid);
    return !t || !!e && !e.locked && !e.dirty && !!e.schema;
}
async function changedCatalog() {
    const previous = studies.value;
    await reload();
    for (const t of tabs.value) {
        if (t.kind === 'editor' && editable(t.id) &&
            previous.find(s => s.key.id === t.id)?.key.version !== study(t.id)?.key.version) {
            await editors.get(t.uid)?.load();
        }
    }
}
async function removed(id: string) {
    for (const t of [...tabs.value]) if (t.id === id && ['editor','map','result'].includes(t.kind)) await close(t, true);
}
watch(item, async (value, _, cleanup) => {
    history.value = [];
    let live = true;
    cleanup(() => { live = false; });
    if (!value || editor.value) return;
    try {
        const list = await props.api.history(value.key.id);
        if (live) history.value = list;
    } catch (e) {
        if (e instanceof ApiError && e.status === 401) emit('expired');
        else if (live) record('Не удалось получить историю', true);
    }
});
watch(() => title(current.value), value => { document.title = value + ' | Геоконтекст'; }, { immediate: true });
watch(active, () => {
    drawer.value = '';
    selectedDoc.value = undefined;
    void nextTick(() => document.querySelector('.tabs .active')?.scrollIntoView({ block: 'nearest', inline: 'nearest' }));
});
watch(() => props.error, value => { if (value) record(value, true); });
watch(narrow, value => { if (value) beside.value = undefined; });
function openSource(k: VersionRef) {
    drawer.value = '';
    void router.push({ name: 'document', params: { id: k.id, version: k.version } });
}
async function findMaterial(key: VersionRef) {
    await router.push('/library');
    await nextTick();
    if (library.value) library.value.focusMaterial(key);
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
    if (home.value) home.value.filter = label === 'Исследования' ? 'Все' : label;
}
async function action(s: Research, cmd: string) {
    selected.value = s.key.id;
    drawer.value = '';
    const id = s.key.id;
    if (cmd === 'Карта') return router.push('/map/' + id);
    if (cmd === 'Отчёт') return s.latestSuccessfulRunId && router.push('/result/' + id + '/' + s.latestSuccessfulRunId);
    if (cmd === 'Открыть' || cmd === 'Материалы' || cmd === 'Материалы исследования') {
        await router.push('/research/' + id);
        await nextTick();
        if (cmd === 'Материалы' || cmd === 'Материалы исследования') editor.value?.section('materials');
    } else if (cmd === 'Свойства') {
        await router.push('/');
        inspect();
    } else home.value?.choose(s, cmd);
}
function openResult(id: string, run: string) {
    void router.push({ name: 'result', params: { id, run } });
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
        editable: s ? editable(s.key.id) : undefined,
    }).map(a => ({
        group: a.group,
        label: a.label,
        disabled: a.disabled,
        reason: a.reason,
        danger: a.danger,
        execute: () => s && action(s, a.command),
    }));
    return [
        { group: 'Файл', label: 'Новое исследование', icon: 'plus', tool: 'Новое исследование', shortcut: 'Ctrl+Alt+N', execute: () => router.push('/research/new') },
        { group: 'Файл', label: 'Все исследования', icon: 'list', shortcut: 'Alt+Digit1', execute: () => filter('Все') },
        { group: 'Файл', label: 'Сохранить', icon: 'save', shortcut: 'Ctrl+S', disabled: !e?.dirty,
            reason: !e?.dirty ? 'Нет несохранённых изменений' : undefined, execute: () => e?.flush() },
        { group: 'Файл', label: 'Выйти', disabled: props.busy, reason: props.busy ? 'Дождитесь завершения действия' : undefined, execute: () => emit('logout') },
        ...research,
        { group: 'Вид', label: 'Проводник', shortcut: 'Ctrl+B', execute: () => toggle('left') },
        { group: 'Вид', label: 'Свойства', shortcut: 'Alt+Enter', execute: () => toggle('right') },
        { group: 'Вид', label: 'Диагностика', shortcut: 'Ctrl+J', execute: () => toggle('bottom') },
        { group: 'Вид', label: 'Настройки', shortcut: 'Ctrl+Comma', execute: () => settingsOpen.value = true },
        ...['Компактно','Комфортно','Увеличено'].map((label,i) => ({ group: 'Вид', label, submenu: 'Плотность', execute: () => layout.value.density = i as 0 | 1 | 2 })),
        { group: 'Исследование', label: 'Запустить исследование', icon: 'play', tool: 'Запуск', shortcut: 'Ctrl+Enter',
            disabled: !e?.runs || e.runs.unavailable,
            reason: !e?.schema ? 'Откройте исследование' : e?.runs?.unavailable ? 'Запуск сейчас недоступен' : undefined,
            execute: () => { e?.section('launch'); e?.runs?.start(); } },
        { group: 'Данные', label: 'Библиотека', icon: 'library', tool: 'Библиотека', shortcut: 'Ctrl+Alt+L', execute: () => router.push('/library') },
        { group: 'Инструменты', label: 'Обновить список', icon: 'refresh-cw', execute: () => { void changedCatalog(); void library.value?.refresh(); } },
        { group: 'Инструменты', label: 'Поиск команды', icon: 'search', tool: 'Команды', shortcut: 'Ctrl+K', execute: () => bar.value?.open() },
        { group: 'Окно', label: 'Следующая вкладка', shortcut: 'Alt+BracketRight', execute: () => cycle(1) },
        { group: 'Окно', label: 'Предыдущая вкладка', shortcut: 'Alt+BracketLeft', execute: () => cycle(-1) },
        { group: 'Окно', label: 'Закрепить / открепить', disabled: !t.uid, execute: () => t.pinned = !t.pinned },
        { group: 'Окно', label: 'Закрыть вкладку', shortcut: 'Alt+W', disabled: t.pinned,
            reason: t.pinned ? 'Вкладка закреплена' : undefined, execute: () => close(t) },
        { group: 'Окно', label: 'Разделить редактор', icon: 'columns-2', disabled: narrow.value || tabs.value.length < 2,
            reason: narrow.value ? 'Недоступно на узком экране' : tabs.value.length < 2 ? 'Нужны две вкладки' : undefined, execute: split },
        { group: 'Окно', label: 'Развернуть редактор', icon: maximized.value ? 'minimize-2' : 'maximize-2', shortcut: 'Ctrl+Shift+F', execute: () => maximized.value = !maximized.value },
        { group: 'Окно', label: 'Восстановить расположение', execute: () => { reset(); beside.value = undefined; } },
        ...props.demo ? [{ group: 'Справка', label: 'Пример отчёта', execute: () => router.push('/reports/demo-run') }] : [],
        { group: 'Справка', label: 'Горячие клавиши', shortcut: 'F1', execute: () => help.value = true },
    ];
});
function execute(label: string) {
    invoke(commands.value.find(c => c.label === label));
}
async function canLeave() {
    for (const e of editors.values()) if (!await e.canLeave()) return false;
    return true;
}
defineExpose({ canLeave });
let drag = -1;
onMounted(() => { void reload(); window.addEventListener('resize', resize); });
onUnmounted(() => window.removeEventListener('resize', resize));
</script>

<template>
    <div class="desktop" :class="'density-' + layout.density">
        <CommandBar ref="bar" :commands="commands" :demo="demo" :agent="agent" :narrow="narrow"
            :show-quick="settings.showQuick" :labels="settings.toolbarLabels"
            :left-open="narrow ? drawer === 'left' : layout.left"
            :right-open="narrow ? drawer === 'right' : layout.right" :bottom-open="layout.bottom"
            @toggle="toggle" @settings="settingsOpen = true" />
        <div class="body">
            <div v-if="drawer" class="shade" @click="drawer = ''"></div>
            <Panel v-show="!maximized && (narrow ? drawer === 'left' : layout.left)" title="Проводник" side="left"
                :style="{ width: layout.width + 'px' }" @close="toggle('left')">
                <Explorer :api="api" @inspect="inspect" @search="findMaterial" @error="record('Материал недоступен',true)" :studies="studies" :materials="materials" :selected="item?.key.id" :editable="editable"
                    @action="action" @source="openSource" @filter="filter" />
            </Panel>
            <Grip v-if="!maximized && !narrow && layout.left" label="Проводник" :size="layout.width"
                @resize="layout.width = $event; resize()" />
            <main id="content" tabindex="-1">
                <nav class="tabs">
                    <div v-for="(t,i) in tabs" :key="t.uid" draggable="true" :class="{ active: active === t.uid, paired: beside === t.uid }"
                        @dragstart="drag = i" @dragover.prevent @drop.prevent="move(drag,i)" @dragend="drag = -1"
                        @keydown.alt.left.prevent="move(i,i-1)" @keydown.alt.right.prevent="move(i,i+1)">
                        <button :title="title(t)" @click="router.push(t.path)">{{ title(t) }}</button>
                        <button v-if="t.uid" class="icon-btn" :aria-label="t.pinned ? 'Открепить' : 'Закрепить'"
                            :title="t.pinned ? 'Открепить' : 'Закрепить'" @click="t.pinned = !t.pinned">
                            <Icon name="pin" :size="13" :filled="t.pinned" />
                        </button>
                        <button v-if="!t.pinned" class="icon-btn" aria-label="Закрыть вкладку" title="Закрыть вкладку" @click="close(t)">
                            <Icon name="x" :size="14" />
                        </button>
                    </div>
                    <button class="icon-btn" title="Новое исследование" aria-label="Новое исследование" @click="execute('Новое исследование')">
                        <Icon name="plus" :size="15" />
                    </button>
                    <button class="icon-btn end" :title="maximized ? 'Свернуть редактор' : 'Развернуть редактор'"
                        :aria-label="maximized ? 'Свернуть редактор' : 'Развернуть редактор'" @click="maximized = !maximized">
                        <Icon :name="maximized ? 'minimize-2' : 'maximize-2'" :size="15" />
                    </button>
                </nav>
                <div class="panes">
                    <section v-for="t in tabs" v-show="active === t.uid || beside === t.uid" :key="t.uid"
                        class="pane" :class="{ secondary: beside === t.uid }" :aria-label="title(t)">
                        <Home v-if="t.kind === 'home'" :ref="el => home = el as InstanceType<typeof Home>" :api="api"
                            :list="studies" :materials="materials" :selected="selected" :editable="editable" :reload="changedCatalog" @removed="removed"
                            @select="selected = $event.key.id" @expired="emit('expired')" @event="record($event,true,t.uid)" />
                        <Editor v-else-if="['form','editor'].includes(t.kind)"
                            :ref="el => { if (el) editors.set(t.uid, el as InstanceType<typeof Editor>); else editors.delete(t.uid) }"
                            :api="api" :demo="demo" :id="t.id" :uid="t.uid" :active="active === t.uid" :run="t.run"
                            @expired="emit('expired')" @saved="saved(t,$event); reload()" @refresh="reload"
                            @map="router.push('/map/' + t.id)" @report="openResult(t.id,$event)" @document="openSource" @inspect="inspect" @search="findMaterial"
                            @event="(text, error) => activity(t,text,error)" />
                        <Library v-else-if="t.kind === 'library'" :ref="el => library = el as InstanceType<typeof Library>"
                            :api="api" :demo="demo" @expired="emit('expired')" @refresh="reload" @document="openSource" />
                        <GeoMap v-else-if="t.kind === 'map' && study(t.id)" :api="api" :refs="study(t.id)!.materials"
                            @select="features.set(t.uid,$event)" />
                        <Reader v-else-if="['document','result'].includes(t.kind) || (demo && t.kind === 'report')" :api="api"
                            :source="t.kind === 'document' ? { id: t.id, version: t.version } : undefined"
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
                                    <time>{{ dateLabel(r.createdAt) }}</time><span>{{ states[r.state] }}</span>
                                    <button v-if="item && r.state === 'succeeded'" @click="openResult(item.key.id, r.id)">Открыть отчёт</button>
                                </div>
                            </template>
                            <template v-else>
                                <div v-for="(entry,i) in log.filter(l => diagnostic === 'Журнал' || l.failed)" :key="i" class="line">
                                    <time>{{ entry.date }}</time>
                                    <button v-if="tabs.some(t => t.uid === entry.uid)" @click="router.push(tabs.find(t => t.uid === entry.uid)!.path)">
                                        {{ title(tabs.find(t => t.uid === entry.uid)!) }}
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
                <Inspector :api="api" :item="item" :studies="studies" :source="source" :attributes="features.get(active)"
                    :run="current.run" @source="openSource" @event="record" />
            </Panel>
        </div>
        <footer v-if="settings.showStatus">
            <button @click="execute('Обновить список')">
                <span class="status-dot" :class="{ failed }"></span>
                {{ failed ? 'Ошибка связи' : demo ? 'Локально' : 'Сеанс активен' }}
            </button>
            <span>{{ editor?.status || item?.title || title(current) }}</span>
        </footer>
        <n-modal v-model:show="help" preset="card" title="Горячие клавиши" style="width:min(460px,96vw)">
            <div v-for="c in commands.filter(c => c.shortcut)" :key="c.label" class="panel-heading">
                {{ c.label }} <kbd>{{ shortcutLabel(c.shortcut) }}</kbd>
            </div>
            <p>Сочетания Alt + [ и Alt + ] меняют порядок вкладок в фокусе. Для сравнения откройте две вкладки и выберите «Разделить редактор».</p>
        </n-modal>
        <SettingsDialog v-model:show="settingsOpen" @reset-layout="reset()" />
    </div>
</template>
