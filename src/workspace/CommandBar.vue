<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref } from 'vue';
import { NDropdown, NModal, NDrawer, NDrawerContent, type DropdownOption } from 'naive-ui';
import { invoke, shortcut, type Command } from './commands.ts';

const props = defineProps<{ commands: Command[]; demo: boolean; agent: string; narrow: boolean }>();
const menu = ref(false);
const palette = ref(false);
const search = ref('');
const groups = computed(() => [...new Set(props.commands.map(c => c.group))]);
const matches = computed(() => props.commands.filter(c => (c.group + ' ' + c.label).toLowerCase().includes(search.value.toLowerCase())));
function options(group: string) {
    const items: DropdownOption[] = [];
    for (const c of props.commands.filter(c => c.group === group)) {
        const option = { key: c.label, label: c.label + (c.shortcut ? '     ' + c.shortcut : ''), disabled: c.disabled };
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
        <button v-if="narrow" @click="menu = true">Меню</button>
        <router-link class="brand" to="/">
            <svg width="20" height="20" viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.7">
                <path d="M1 6 10 1 19 6 10 11Z M1 10 10 15 19 10 M1 14 10 19 19 14" />
            </svg>Геоконтекст
        </router-link>
        <template v-if="!narrow">
            <n-dropdown v-for="group in groups" :key="group" trigger="click" :options="options(group)" @select="choose">
                <button>{{ group }}</button>
            </n-dropdown>
        </template>
        <small v-if="demo" class="demo">Демо</small>
        <span class="account">{{ agent }}</span>
        <button @click="choose('Выйти')">Выйти</button>
    </header>
    <nav class="quick">
        <template v-for="(c,i) in commands" :key="c.label">
            <button v-if="c.icon" :title="c.label + (c.shortcut ? ' · ' + c.shortcut : '')" :aria-label="c.label"
                :disabled="c.disabled" :class="{ divide: commands[i-1]?.group !== c.group, primary: c.label === 'Новое исследование' }"
                @click="invoke(c)"><span>{{ c.icon }}</span>{{ c.tool }}</button>
        </template>
    </nav>
    <n-drawer v-model:show="menu" placement="left" :width="285">
        <n-drawer-content title="Геоконтекст" closable>
            <div v-for="group in groups" :key="group" class="stack menu-list">
                <strong>{{ group }}</strong>
                <button v-for="c in commands.filter(c => c.group === group)" :key="c.label" :disabled="c.disabled" @click="choose(c.label)">{{ c.label }}</button>
            </div>
        </n-drawer-content>
    </n-drawer>
    <n-modal v-model:show="palette" preset="card" title="Команды" style="width:min(510px,95vw)">
        <input v-model="search" class="wide" placeholder="Поиск команды…" @keydown.enter="matches[0] && choose(matches[0].label)" />
        <div class="stack picker menu-list">
            <button v-for="c in matches" :key="c.label" :disabled="c.disabled" @click="choose(c.label)">
                {{ c.group }} › {{ c.label }} <small>{{ c.shortcut }}</small>
            </button>
        </div>
    </n-modal>
</template>
