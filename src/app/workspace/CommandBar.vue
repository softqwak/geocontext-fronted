<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref } from 'vue';
import { useRoute } from 'vue-router';
import { NDrawer, NDrawerContent, NDropdown, NModal, NPopover } from 'naive-ui';
import { invoke, shortcut, shortcutLabel, type Command } from './commands.ts';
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
const route = useRoute();
const menu = ref(false);
const palette = ref(false);
const panels = ref(false);
const search = ref('');
const available = computed(() => props.narrow ? props.commands.filter(c => c.group !== 'Окно') : props.commands);
const groups = computed(() => [...new Set(available.value.map(c => c.group))]);
const matches = computed(() => available.value.filter(c => (c.group + ' ' + c.label).toLowerCase().includes(search.value.toLowerCase())));
const quickCommands = computed(() => props.commands.filter(c =>
    c.icon && ['Новое исследование', 'Библиотека', 'Поиск команды'].includes(c.label)));
const activeNav = computed(() => route.path === '/' ? 'home' : route.path.startsWith('/library') ? 'library'
    : route.path.startsWith('/account') ? 'account' : '');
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
        <button v-if="narrow" class="menu-btn" aria-label="Меню" title="Меню" @click="menu = true">
            <Icon name="menu" :size="19" />
        </button>
        <router-link class="brand" to="/" aria-label="Геоконтекст">
            <Icon name="layers" :size="19" />
            <span v-if="!narrow">Геоконтекст</span>
        </router-link>
        <nav v-if="!narrow" class="topnav" aria-label="Разделы">
            <router-link to="/" :class="{ active: activeNav === 'home' }">Исследования</router-link>
            <router-link to="/library" :class="{ active: activeNav === 'library' }">Библиотека</router-link>
            <router-link to="/account" :class="{ active: activeNav === 'account' }">Личный кабинет</router-link>
        </nav>
        <small v-if="demo" class="demo">Демо</small>
        <span class="menubar__spacer"></span>
        <n-popover v-if="!narrow" v-model:show="panels" trigger="click" placement="bottom-end">
            <template #trigger>
                <button type="button" class="menubar__tool" :aria-expanded="panels" aria-haspopup="true" title="Рабочие панели">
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
        <button type="button" class="menubar__tool" title="Поиск команды (Ctrl+K)" aria-label="Поиск команды"
            @click="open">
            <Icon name="search" :size="15" />
            <span v-if="!narrow">Команды</span>
            <kbd v-if="!narrow" class="menubar__kbd">Ctrl+K</kbd>
        </button>
        <n-dropdown trigger="click" :options="agentOptions" @select="chooseAgent">
            <button type="button" class="agent-menu" :title="'Агент: ' + agent + '. Меню агента'"
                :aria-label="'Меню агента: ' + agent" aria-haspopup="menu">
                <span class="agent-avatar"><Icon name="user" :size="14" /></span>
                <span v-if="!narrow" class="agent-name">{{ agent }}</span>
                <Icon v-if="!narrow" name="chevron-down" :size="13" />
            </button>
        </n-dropdown>
    </header>
    <nav v-if="showQuick" class="quick" aria-label="Панель инструментов">
        <template v-for="c in quickCommands" :key="c.label">
            <button v-if="c.icon" :title="commandTitle(c)"
                :aria-label="c.label" :disabled="c.disabled"
                :class="{ primary: c.label === 'Новое исследование', 'action-danger': c.danger }"
                @click="invoke(c)">
                <Icon :name="c.icon" :size="15" />
                <span v-if="labels && c.tool">{{ c.tool }}</span>
            </button>
        </template>
    </nav>
    <n-drawer v-model:show="menu" placement="left" :width="292">
        <n-drawer-content body-content-style="padding: 0;">
            <div class="drawer-menu">
                <div class="drawer-menu__top">
                    <button type="button" class="icon-btn drawer-menu__close" aria-label="Закрыть меню"
                        title="Закрыть меню" @click="menu = false">
                        <Icon name="x" :size="18" />
                    </button>
                </div>
                <section v-for="group in groups" :key="group" class="drawer-menu__group">
                    <strong class="drawer-menu__title">{{ group }}</strong>
                    <button v-for="c in available.filter(c => c.group === group)" :key="c.label" type="button"
                        class="drawer-menu__item" :disabled="c.disabled" :class="{ 'action-danger': c.danger }"
                        :title="c.disabled && c.reason ? c.reason : undefined" @click="choose(c.label)">
                        <span class="drawer-menu__icon"><Icon v-if="c.icon" :name="c.icon" :size="16" /></span>
                        <span class="drawer-menu__text">
                            {{ c.label }}
                            <small v-if="c.disabled && c.reason">{{ c.reason }}</small>
                        </span>
                    </button>
                </section>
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
