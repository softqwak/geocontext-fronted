<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref } from 'vue';
import { NDrawer, NDrawerContent, NDropdown, NModal, NPopover } from 'naive-ui';
import { menuOptions, invoke, shortcut, shortcutLabel, type Command } from './commands.ts';
import Icon from '../../shared/Icon.vue';

const props = defineProps<{
    commands: Command[];
    demo: boolean;
    agent: string;
    narrow: boolean;
    showQuick: boolean;
    labels: boolean;
    leftOpen: boolean;
    rightOpen: boolean;
    bottomOpen: boolean;
}>();
const emit = defineEmits<{
    toggle: [panel: 'left' | 'right' | 'bottom'];
    account: [];
    settings: [];
    logout: [];
}>();
const agentOptions = [
    { key: 'account', label: 'Личный кабинет' },
    { key: 'settings', label: 'Настройки' },
    { type: 'divider', key: 'agent-divider' },
    { key: 'logout', label: 'Выйти' },
];
const menu = ref(false);
const palette = ref(false);
const panels = ref(false);
const search = ref('');
const groups = computed(() => [...new Set(props.commands.map(c => c.group))]);
const matches = computed(() => props.commands.filter(c => (c.group + ' ' + c.label).toLowerCase().includes(search.value.toLowerCase())));
function options(group: string) {
    return menuOptions(props.commands.filter(c => c.group === group).map(c => ({
        key: c.label,
        label: c.label,
        shortcut: c.shortcut,
        disabled: c.disabled,
        reason: c.reason,
        danger: c.danger,
        submenu: c.submenu,
    })));
}
function choose(label: string) {
    palette.value = menu.value = false;
    invoke(props.commands.find(c => c.label === label));
}
function chooseAgent(key: string) {
    if (key === 'account') emit('account');
    else if (key === 'settings') emit('settings');
    else if (key === 'logout') choose('Выйти');
}
function keys(e: KeyboardEvent) {
    if (!document.querySelector('.n-modal, .n-drawer') && !e.defaultPrevented) shortcut(props.commands, e);
}
function open() {
    search.value = '';
    palette.value = true;
}
function commandTitle(c: Command) {
    return c.label + (c.shortcut ? ' (' + shortcutLabel(c.shortcut) + ')' : '')
        + (c.disabled && c.reason ? ' (' + c.reason + ')' : '');
}
defineExpose({ open });
onMounted(() => window.addEventListener('keydown', keys));
onUnmounted(() => window.removeEventListener('keydown', keys));
</script>

<template>
    <header class="menubar">
        <button v-if="narrow" class="menu-btn" @click="menu = true"><Icon name="menu" /><span>Меню</span></button>
        <router-link class="brand" to="/">
            <Icon name="layers" :size="20" />
            <span>Геоконтекст</span>
        </router-link>
        <template v-if="!narrow">
            <n-dropdown v-for="group in groups" :key="group" trigger="click" :options="options(group)" @select="choose">
                <button>{{ group }}</button>
            </n-dropdown>
        </template>
        <small v-if="demo" class="demo">Демо</small>
        <n-dropdown trigger="click" :options="agentOptions" @select="chooseAgent">
            <button type="button" class="agent-menu" :title="'Агент: ' + agent + '. Меню агента'"
                :aria-label="'Меню агента: ' + agent" aria-haspopup="menu">
                <Icon name="user" :size="15" />
                <span class="agent-name">{{ agent }}</span>
                <Icon name="chevron-down" :size="13" />
            </button>
        </n-dropdown>
    </header>
    <nav class="quick" aria-label="Панель инструментов">
        <n-popover v-model:show="panels" trigger="click" placement="bottom-start">
            <template #trigger>
                <button class="panels-trigger" :aria-expanded="panels" aria-haspopup="true" title="Панели">
                    <Icon name="layout-grid" :size="15" />
                    <span>Панели</span>
                    <Icon name="chevron-down" :size="13" />
                </button>
            </template>
            <div class="panel-toggles" role="group" aria-label="Панели">
                <button type="button" :aria-pressed="leftOpen" title="Проводник (Ctrl+B)"
                    @click="emit('toggle', 'left')">
                    <Icon name="folder-tree" :size="15" />
                    <span>Проводник</span>
                    <small>Ctrl+B</small>
                </button>
                <button type="button" :aria-pressed="rightOpen" title="Свойства (Alt+Enter)"
                    @click="emit('toggle', 'right')">
                    <Icon name="info" :size="15" />
                    <span>Свойства</span>
                    <small>Alt+Enter</small>
                </button>
                <button type="button" :aria-pressed="bottomOpen" title="Диагностика (Ctrl+J)"
                    @click="emit('toggle', 'bottom')">
                    <Icon name="activity" :size="15" />
                    <span>Диагностика</span>
                    <small>Ctrl+J</small>
                </button>
            </div>
        </n-popover>
        <template v-if="showQuick">
            <template v-for="c in commands" :key="c.label">
                <button v-if="c.icon" :title="commandTitle(c)"
                    :aria-label="c.label" :disabled="c.disabled"
                    :class="{ primary: c.label === 'Новое исследование', 'action-danger': c.danger }"
                    @click="invoke(c)">
                    <Icon :name="c.icon" :size="15" />
                    <span v-if="labels && c.tool">{{ c.tool }}</span>
                </button>
            </template>
        </template>
    </nav>
    <n-drawer v-model:show="menu" placement="left" :width="285">
        <n-drawer-content title="Геоконтекст" closable>
            <div v-for="group in groups" :key="group" class="stack menu-list">
                <strong>{{ group }}</strong>
                <button v-for="c in commands.filter(c => c.group === group)" :key="c.label" :disabled="c.disabled"
                    :class="{ 'action-danger': c.danger }" :title="c.disabled && c.reason ? c.reason : undefined"
                    @click="choose(c.label)">
                    {{ c.label }}
                    <small v-if="c.disabled && c.reason">{{ c.reason }}</small>
                </button>
            </div>
        </n-drawer-content>
    </n-drawer>
    <n-modal v-model:show="palette" preset="card" title="Команды" style="width:min(510px,95vw)">
        <input v-model="search" class="wide" placeholder="Поиск команды" aria-label="Поиск команды"
            @keydown.enter="matches[0] && choose(matches[0].label)" />
        <div class="stack picker menu-list">
            <button v-for="c in matches" :key="c.label" :disabled="c.disabled" :class="{ 'action-danger': c.danger }"
                :title="c.disabled && c.reason ? c.reason : undefined" @click="choose(c.label)">
                <span class="palette-group">{{ c.group }}</span>
                <span>{{ c.label }}</span>
                <small v-if="c.disabled && c.reason">{{ c.reason }}</small>
                <small v-else-if="c.shortcut">{{ shortcutLabel(c.shortcut) }}</small>
            </button>
        </div>
    </n-modal>
</template>
