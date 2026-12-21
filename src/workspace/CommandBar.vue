<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref } from 'vue';
import { NDropdown, NModal, NDrawer, NDrawerContent, type DropdownOption } from 'naive-ui';
import { invoke, shortcut, shortcutLabel, type Command } from './commands.ts';
import Icon from '../shared/Icon.vue';

const props = defineProps<{
    commands: Command[];
    demo: boolean;
    agent: string;
    narrow: boolean;
    showQuick: boolean;
    labels: boolean;
    leftOpen: boolean;
    bottomOpen: boolean;
}>();
const emit = defineEmits<{ toggle: [panel: 'left' | 'bottom']; settings: [] }>();
const menu = ref(false);
const palette = ref(false);
const search = ref('');
const groups = computed(() => [...new Set(props.commands.map(c => c.group))]);
const matches = computed(() => props.commands.filter(c => (c.group + ' ' + c.label).toLowerCase().includes(search.value.toLowerCase())));
function options(group: string) {
    const items: DropdownOption[] = [];
    for (const c of props.commands.filter(c => c.group === group)) {
        const option = {
            key: c.label,
            label: c.label + (c.shortcut ? '     ' + shortcutLabel(c.shortcut) : ''),
            disabled: c.disabled,
        };
        if (c.submenu) {
            let item = items.find(o => o.key === c.submenu);
            if (!item) {
                item = { key: c.submenu, label: c.submenu, children: [] };
                items.push(item);
            }
            item.children!.push(option);
        } else items.push(option);
    }
    return items;
}
function choose(label: string) {
    palette.value = menu.value = false;
    invoke(props.commands.find(c => c.label === label));
}
function keys(e: KeyboardEvent) {
    if (!document.querySelector('.n-modal, .n-drawer') && !e.defaultPrevented) shortcut(props.commands, e);
}
function open() {
    search.value = '';
    palette.value = true;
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
        <span class="account">{{ agent }}</span>
        <button class="icon-btn" title="Настройки" aria-label="Настройки" @click="emit('settings')">
            <Icon name="settings" />
        </button>
        <button title="Завершить сеанс" @click="choose('Выйти')">Выйти</button>
    </header>
    <nav class="quick" aria-label="Панель инструментов">
        <div class="view-switch" role="group" aria-label="Панели">
            <button :aria-pressed="leftOpen" title="Показать или скрыть проводник (Ctrl+B)"
                @click="emit('toggle', 'left')">
                <Icon name="folder-tree" />
                <span v-if="labels">Проводник</span>
            </button>
            <button :aria-pressed="bottomOpen" title="Показать или скрыть диагностику (Ctrl+J)"
                @click="emit('toggle', 'bottom')">
                <Icon name="activity" />
                <span v-if="labels">Диагностика</span>
            </button>
        </div>
        <template v-if="showQuick">
            <template v-for="(c,i) in commands" :key="c.label">
                <button v-if="c.icon" :title="c.label + (c.shortcut ? ' (' + shortcutLabel(c.shortcut) + ')' : '')"
                    :aria-label="c.label" :disabled="c.disabled"
                    :class="{ divide: commands[i-1]?.group !== c.group, primary: c.label === 'Новое исследование' }"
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
                    @click="choose(c.label)">{{ c.label }}</button>
            </div>
        </n-drawer-content>
    </n-drawer>
    <n-modal v-model:show="palette" preset="card" title="Команды" style="width:min(510px,95vw)">
        <input v-model="search" class="wide" placeholder="Поиск команды" aria-label="Поиск команды"
            @keydown.enter="matches[0] && choose(matches[0].label)" />
        <div class="stack picker menu-list">
            <button v-for="c in matches" :key="c.label" :disabled="c.disabled" @click="choose(c.label)">
                <span class="palette-group">{{ c.group }}</span>
                <span>{{ c.label }}</span>
                <small v-if="c.shortcut">{{ shortcutLabel(c.shortcut) }}</small>
            </button>
        </div>
    </n-modal>
</template>
