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
import AgentMenu from './AgentMenu.vue';
import MoreSheet from './MoreSheet.vue';
import { useViewport } from './useViewport.ts';

const props = defineProps<{
    api: GeoContextApi;
    studies: ResearchStudy[];
    materials: Material[];
    commands: Command[];
    demo: boolean;
    agent: string;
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
        <HeaderBrand :demo="demo" />
        <HeaderNav v-if="!narrow" />
        <div v-if="!narrow" class="app-header__search">
            <GlobalSearch ref="search" :api="api" :studies="studies" :materials="materials" :commands="commands"
                @expired="emit('expired')" />
        </div>
        <span class="app-header__spacer"></span>
        <div class="app-header__actions">
            <button v-if="!narrow" type="button" class="header-tool" title="Команды (Ctrl+K)" @click="openCommands">
                <Icon name="command" :size="16" />
                <span>Команды</span>
                <kbd>Ctrl+K</kbd>
            </button>
            <button v-else type="button" class="icon-btn header-action" aria-label="Команды" title="Команды (Ctrl+K)"
                @click="openCommands">
                <Icon name="command" :size="20" />
            </button>
            <GlobalSearch v-if="narrow" ref="search" compact :api="api" :studies="studies" :materials="materials"
                :commands="commands" @expired="emit('expired')" />
            <AgentMenu v-if="!narrow" :agent="agent" @account="account" @settings="settings"
                @logout="emit('logout')" />
        </div>
        <CommandPalette ref="palette" :commands="commands" />
        <MoreSheet :show="more" :demo="demo" :agent="agent" @close="more = false" @logout="emit('logout')" />
    </header>
</template>
