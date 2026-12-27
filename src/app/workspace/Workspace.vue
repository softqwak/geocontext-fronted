<script setup lang="ts">
import { computed, nextTick, onMounted, onUnmounted, ref, watch } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import { NModal } from 'naive-ui';
import type { GeoContextApi } from '../../api/api.ts';
import type { Capabilities } from '../../api/contract.ts';
import type { ResearchApi, ResearchStudy } from '../../api/research-model.ts';
import AppHeader from '../shell/AppHeader.vue';
import MobileTabBar from '../shell/MobileTabBar.vue';
import { sectionTitle } from '../shell/navigation.ts';
import AppFooter from '../../shared/AppFooter.vue';
import WorkspacePage from './WorkspacePage.vue';
import { shortcutLabel } from './commands.ts';
import { useWorkspaceData } from './useWorkspaceData.ts';
import { useStudyActions } from './useStudyActions.ts';
import { useWorkspaceCommands } from './useWorkspaceCommands.ts';
import type { LogEntry } from '../../features/diagnostics/diagnostics.ts';
import { settings } from '../../shared/settings.ts';

const props = defineProps<{
    api: GeoContextApi; researchApi: ResearchApi; agent: string; agentAvatar?: string | null;
    capabilities: Capabilities; demo: boolean; busy: boolean; error: string;
}>();
const emit = defineEmits<{ expired: []; logout: [] }>();
const router = useRouter();
const route = useRoute();
const header = ref<InstanceType<typeof AppHeader>>();
const page = ref<InstanceType<typeof WorkspacePage>>();
const log = ref<LogEntry[]>([]);
const help = ref(false);

const routeTitles: Record<string, string> = {
    home: 'Главная', researches: 'Исследования', library: 'Библиотека', report: 'Результат запуска', form: 'Новое исследование',
    account: 'Личный кабинет', settings: 'Настройки', explorer: 'Проводник', properties: 'Свойства',
    diagnostics: 'Диагностика', document: 'Документ', material: 'Материал', map: 'Карта',
    result: 'Результат запуска', resultStatement: 'Утверждение', statement: 'Утверждение',
    missing: 'Страница не найдена',
};

const {
    studies, materials, selected, failed, reload, study,
} = useWorkspaceData({
    api: props.api,
    researchApi: props.researchApi,
    onExpired: () => emit('expired'),
    record: (text, error) => record(text, error),
});

const item = computed<ResearchStudy | undefined>(() => {
    if (route.name === 'researches') return study(selected.value);
    if (route.name === 'editor' || route.name === 'map' || route.name === 'result') {
        return study(String(route.params.id ?? ''));
    }
    if (route.name === 'properties') return study(String(route.query.study ?? ''));
    return undefined;
});

const pageTitle = computed(() => {
    const name = String(route.name ?? '');
    if (name === 'home') return 'Главная';
    if (name === 'form') return 'Новое исследование';
    if (['editor', 'map', 'result'].includes(name)) {
        const target = study(String(route.params.id ?? ''));
        const label = target ? (target.title || 'Новое исследование') : String(route.params.id || 'Не найдено');
        return name === 'result' ? 'Результат: ' + label : name === 'map' ? 'Карта: ' + label : label;
    }
    if (name === 'statement' || name === 'resultStatement') return 'Утверждение';
    if (name === 'material' || name === 'document') {
        return materials.value.find(entry => entry.key.id === String(route.params.id ?? ''))?.name
            ?? (name === 'material' ? 'Материал' : 'Документ');
    }
    if (name === 'properties') {
        const target = item.value;
        if (target) return 'Свойства: ' + (target.title || 'Без названия');
        const material = materials.value.find(entry => entry.key.id === String(route.query.material ?? ''));
        return material ? 'Свойства: ' + material.name : 'Свойства';
    }
    return routeTitles[name] ?? 'Геоконтекст';
});
const headerTitle = computed(() => sectionTitle(route.path));
watch(pageTitle, value => {
    document.title = value === 'Геоконтекст' ? value : value + ' | Геоконтекст';
}, { immediate: true });

function record(text: string, error = false) {
    log.value.unshift({
        date: new Date().toLocaleTimeString('ru'),
        text,
        failed: error,
        path: route.fullPath,
        label: pageTitle.value,
    });
    log.value.length = Math.min(150, log.value.length);
}

function editable(id: string) {
    if (route.name !== 'editor' || String(route.params.id ?? '') !== id) return true;
    const editor = page.value?.editor;
    return !editor || !editor.locked && !editor.dirty && !!editor.editable;
}

async function openEditor(id: string, section?: string) {
    const tab = section === 'history' || section === 'runs' ? 'runs'
        : section === 'materials' ? 'materials'
            : section === 'launch' ? 'launch' : undefined;
    await router.push(tab
        ? { name: 'editor', params: { id }, query: { tab } }
        : { name: 'editor', params: { id } });
    await nextTick();
    if (section) page.value?.editor?.section(section);
}

async function changedCatalog() {
    const previous = studies.value;
    await reload();
    if (route.name !== 'editor') return;
    const id = String(route.params.id ?? '');
    const editor = page.value?.editor;
    if (editor && !editor.locked && !editor.dirty && editor.editable
        && previous.find(entry => entry.id === id)?.version !== study(id)?.version) {
        await editor.load(false);
    }
}

const {
    renameTarget, renameText, deleteTarget, action, confirmRename, confirmDeleteStudy,
} = useStudyActions({
    researchApi: props.researchApi,
    router,
    reload,
    record,
    onExpired: () => emit('expired'),
    openEditor,
});

const { commands } = useWorkspaceCommands({
    router,
    editor: () => page.value?.editor,
    item: () => item.value,
    editable,
    busy: () => props.busy,
    demo: props.demo,
    help,
    openCommands: () => header.value?.openCommands(),
    onLogout: () => emit('logout'),
    onRefresh: () => { void changedCatalog(); void page.value?.library?.refresh(); },
    onFilter: label => { void page.value?.filter(label); },
    onAction: action,
});

function selectStudy(id: string) {
    selected.value = id;
}
function openMobileSearch() {
    header.value?.openSearch();
}
function openMobileMore() {
    header.value?.openMore();
}

async function canLeave() {
    return page.value ? await page.value.canLeave() : true;
}
defineExpose({ canLeave });

let removeGuard: (() => void) | undefined;
watch(() => props.error, value => { if (value) record(value, true); });
onMounted(() => {
    void reload();
    removeGuard = router.beforeEach(async (to, from) => {
        if (to.path === from.path || to.name === 'login' || to.name === 'authCallback') return true;
        return await canLeave();
    });
});
onUnmounted(() => { removeGuard?.(); });
</script>

<template>
    <div class="desktop" :class="'density-' + settings.density">
        <AppHeader ref="header" :api="api" :studies="studies" :materials="materials" :commands="commands"
            :agent="agent" :agent-avatar="agentAvatar" :page-title="headerTitle"
            @expired="emit('expired')" @logout="emit('logout')" />
        <main id="content" tabindex="-1" class="app-main">
            <div class="app-page">
                <WorkspacePage ref="page" :api="api" :research-api="researchApi" :demo="demo" :agent="agent"
                    :capabilities="capabilities" :studies="studies" :materials="materials" :log="log"
                    :selected="selected" :editable="editable" :reload="changedCatalog"
                    @expired="emit('expired')" @select="selectStudy" @changed="changedCatalog"
                    @record="(text, error) => record(text, error)" @action="action" />
            </div>
        </main>
        <AppFooter />
        <MobileTabBar @search="openMobileSearch" @more="openMobileMore" />

        <n-modal v-model:show="help" preset="card" title="Горячие клавиши" style="width:min(480px,96vw)">
            <div v-for="command in commands.filter(entry => entry.shortcut)" :key="command.label"
                class="panel-heading hotkey-row">
                <span>{{ command.label }}</span>
                <kbd>{{ shortcutLabel(command.shortcut) }}</kbd>
            </div>
            <p class="hotkeys-note">Нажмите /, чтобы открыть общий поиск по исследованиям, материалам и разделам.</p>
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
