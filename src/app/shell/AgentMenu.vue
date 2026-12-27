<script setup lang="ts">
import { onMounted, onUnmounted, ref, watch } from 'vue';
import { useRoute } from 'vue-router';
import AgentAvatar from '../../shared/AgentAvatar.vue';
import Icon from '../../shared/Icon.vue';
import type { IconName } from '../../shared/icons.ts';

defineProps<{ agent: string; agentAvatar?: string | null }>();
const emit = defineEmits<{ home: []; account: []; settings: []; logout: [] }>();
const route = useRoute();
const root = ref<HTMLElement>();
const open = ref(false);

type MenuItem = { key: 'home' | 'account' | 'settings'; label: string; icon: IconName };
const sections: MenuItem[] = [
    { key: 'home', label: 'Главная', icon: 'house' },
    { key: 'account', label: 'Личный кабинет', icon: 'user' },
];
const extras: MenuItem[] = [
    { key: 'settings', label: 'Настройки', icon: 'settings' },
];

function toggle() {
    open.value = !open.value;
}
function close() {
    open.value = false;
}
function choose(key: 'home' | 'account' | 'settings' | 'logout') {
    open.value = false;
    if (key === 'home') emit('home');
    else if (key === 'account') emit('account');
    else if (key === 'settings') emit('settings');
    else emit('logout');
}
function outside(event: PointerEvent) {
    if (!open.value || !root.value) return;
    if (!root.value.contains(event.target as Node)) close();
}
function keys(event: KeyboardEvent) {
    if (event.key === 'Escape') close();
}
watch(() => route.fullPath, close);
onMounted(() => {
    document.addEventListener('pointerdown', outside);
    document.addEventListener('keydown', keys);
});
onUnmounted(() => {
    document.removeEventListener('pointerdown', outside);
    document.removeEventListener('keydown', keys);
});
</script>

<template>
    <div ref="root" class="agent-menu-wrap">
        <button type="button" class="agent-menu" :class="{ 'is-open': open }"
            :title="'Агент: ' + agent + '. Меню профиля'" :aria-label="'Меню профиля: ' + agent"
            aria-haspopup="menu" :aria-expanded="open" @click="toggle">
            <span class="agent-avatar"><AgentAvatar :src="agentAvatar" :size="15" /></span>
        </button>
        <div v-if="open" class="agent-popover" role="menu" aria-label="Меню профиля">
            <div class="agent-popover__head">
                <span class="agent-popover__avatar"><AgentAvatar :src="agentAvatar" :size="18" /></span>
                <span class="agent-popover__identity">
                    <strong>{{ agent }}</strong>
                    <small>Текущий агент</small>
                </span>
            </div>
            <div class="agent-popover__group">
                <button v-for="item in sections" :key="item.key" type="button" class="agent-popover__item"
                    role="menuitem" @click="choose(item.key)">
                    <Icon :name="item.icon" :size="16" />
                    <span>{{ item.label }}</span>
                </button>
            </div>
            <div class="agent-popover__divider"></div>
            <div class="agent-popover__group">
                <button v-for="item in extras" :key="item.key" type="button" class="agent-popover__item"
                    role="menuitem" @click="choose(item.key)">
                    <Icon :name="item.icon" :size="16" />
                    <span>{{ item.label }}</span>
                </button>
            </div>
            <div class="agent-popover__divider"></div>
            <button type="button" class="agent-popover__item agent-popover__item--logout" role="menuitem"
                @click="choose('logout')">
                <Icon name="log-out" :size="16" />
                <span>Выйти</span>
            </button>
        </div>
    </div>
</template>
