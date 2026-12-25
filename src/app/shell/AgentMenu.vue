<script setup lang="ts">
import { NDropdown } from 'naive-ui';
import Icon from '../../shared/Icon.vue';

defineProps<{ agent: string; compact?: boolean }>();
const emit = defineEmits<{ account: []; settings: []; logout: [] }>();
const options = [
    { key: 'account', label: 'Личный кабинет' },
    { key: 'settings', label: 'Настройки' },
    { type: 'divider', key: 'agent-divider' },
    { key: 'logout', label: 'Выйти' },
];
function choose(key: string) {
    if (key === 'account') emit('account');
    else if (key === 'settings') emit('settings');
    else if (key === 'logout') emit('logout');
}
</script>

<template>
    <n-dropdown trigger="click" :options="options" placement="bottom-end" @select="choose">
        <button type="button" class="agent-menu" :class="{ 'agent-menu--compact': compact }"
            :title="'Агент: ' + agent + '. Меню агента'" :aria-label="'Меню агента: ' + agent" aria-haspopup="menu">
            <span class="agent-avatar"><Icon name="user" :size="14" /></span>
            <span v-if="!compact" class="agent-name">{{ agent }}</span>
            <Icon v-if="!compact" name="chevron-down" :size="13" />
        </button>
    </n-dropdown>
</template>
