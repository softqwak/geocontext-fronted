<script setup lang="ts">
import { onMounted, onUnmounted, ref, watch } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import type { GeoContextApi } from '../../api/api.ts';
import type { Material } from '../../api/contract.ts';
import type { ResearchStudy } from '../../api/research-model.ts';
import Icon from '../../shared/Icon.vue';
import { shortcut, type Command } from '../workspace/commands.ts';
import GlobalSearch from '../search/GlobalSearch.vue';
import CommandPalette from './CommandPalette.vue';
import HeaderBrand from './HeaderBrand.vue';
import HeaderNav from './HeaderNav.vue';
import HistoryNav from './HistoryNav.vue';
import AgentMenu from './AgentMenu.vue';
import MoreSheet from './MoreSheet.vue';
import { useViewport } from './useViewport.ts';

const props = defineProps<{
    api: GeoContextApi;
    studies: ResearchStudy[];
    materials: Material[];
    commands: Command[];
    agent: string;
    agentAvatar?: string | null;
    pageTitle: string;
}>();
const emit = defineEmits<{ logout: []; expired: [] }>();
const route = useRoute();
const router = useRouter();
const { narrow } = useViewport();
const palette = ref<InstanceType<typeof CommandPalette>>();
const search = ref<InstanceType<typeof GlobalSearch>>();
const more = ref(false);

function openCommands() {
    palette.value?.open();
}
function openSearch() {
    search.value?.openSearch();
}
function openMore() {
    more.value = true;
}
function home() {
    void router.push('/');
}
function account() {
    void router.push('/account');
}
function settings() {
    void router.push('/settings');
}
function keys(event: KeyboardEvent) {
    if (document.querySelector('.n-modal, .n-drawer') || event.defaultPrevented) return;
    shortcut(props.commands, event);
}
watch(() => route.fullPath, () => { more.value = false; });
onMounted(() => window.addEventListener('keydown', keys));
onUnmounted(() => window.removeEventListener('keydown', keys));
defineExpose({ openCommands, openSearch, openMore });
</script>

<template>
    <header class="app-header">
        <div class="app-header__left">
            <button type="button" class="header-tool header-tool--icon" aria-label="Меню разделов"
                title="Меню разделов" aria-haspopup="dialog" :aria-expanded="more" @click="openMore">
                <Icon name="ellipsis" :size="18" />
            </button>
            <HeaderBrand :title="pageTitle" />
            <HistoryNav />
        </div>
        <div class="app-header__right">
            <div class="app-header__search" :class="{ 'app-header__search--compact': narrow }">
                <GlobalSearch ref="search" :compact="narrow" :api="api" :studies="studies" :materials="materials"
                    :commands="commands" @expired="emit('expired')" />
            </div>
            <HeaderNav />
            <button type="button" class="header-tool header-tool--command" aria-label="Команды (Ctrl+K)"
                title="Команды (Ctrl+K)" @click="openCommands">
                <Icon name="command" :size="16" />
                <kbd>Ctrl+K</kbd>
            </button>
            <AgentMenu :agent="agent" :agent-avatar="agentAvatar" @home="home" @account="account"
                @settings="settings" @logout="emit('logout')" />
        </div>
        <CommandPalette ref="palette" :commands="commands" />
        <MoreSheet :show="more" :agent="agent" :agent-avatar="agentAvatar" @close="more = false"
            @logout="emit('logout')" />
    </header>
</template>
