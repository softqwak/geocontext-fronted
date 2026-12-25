<script setup lang="ts">
import { computed, ref } from 'vue';
import { NModal } from 'naive-ui';
import { invoke, shortcutLabel, type Command } from '../workspace/commands.ts';
import Icon from '../../shared/Icon.vue';

const props = defineProps<{ commands: Command[] }>();
const show = ref(false);
const search = ref('');
const groups = computed(() => [...new Set(props.commands.map(command => command.group))]);
const matches = computed(() => props.commands.filter(command =>
    (command.group + ' ' + command.label).toLowerCase().includes(search.value.trim().toLowerCase())));

function open() {
    search.value = '';
    show.value = true;
}
function choose(command?: Command) {
    if (!command || command.disabled) return;
    show.value = false;
    invoke(command);
}
defineExpose({ open });
</script>

<template>
    <n-modal v-model:show="show" preset="card" title="Команды" style="width:min(540px,95vw)">
        <div class="command-palette">
            <div class="global-search__box global-search__box--open">
                <Icon name="command" :size="16" />
                <input v-model="search" type="search" placeholder="Поиск команды" aria-label="Поиск команды"
                    @keydown.enter="choose(matches[0])" />
            </div>
            <div class="stack picker menu-list command-palette__list">
                <button v-for="command in matches" :key="command.label" type="button" :disabled="command.disabled"
                    :class="{ 'action-danger': command.danger }"
                    :title="command.disabled && command.reason ? command.reason : undefined" @click="choose(command)">
                    <span class="palette-group">{{ command.group }}</span>
                    <span class="command-palette__label">
                        <Icon v-if="command.icon" :name="command.icon" :size="14" />{{ command.label }}
                    </span>
                    <small v-if="command.disabled && command.reason">{{ command.reason }}</small>
                    <small v-else-if="command.shortcut">{{ shortcutLabel(command.shortcut) }}</small>
                </button>
                <p v-if="!matches.length" class="page-empty">Команды не найдены.</p>
            </div>
        </div>
    </n-modal>
</template>
