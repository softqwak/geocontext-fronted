<script setup lang="ts">
import { computed, defineAsyncComponent, nextTick, onMounted, ref, watch } from 'vue';
import { ApiError, type GeoContextApi } from '../../api/api.ts';
import type { AgentRequest, Capabilities, VersionRef } from '../../api/contract.ts';
import type { IconName } from '../../shared/icons.ts';
import Icon from '../../shared/Icon.vue';

const props = withDefaults(defineProps<{
    api: GeoContextApi;
    capabilities: Capabilities;
    demo: boolean;
    active?: boolean;
    agent?: string;
}>(), { active: true, agent: '' });

const emit = defineEmits<{
    expired: [];
    material: [ref: VersionRef];
    research: [id: string, runId: string | null];
}>();

type SectionId = 'overview' | 'node' | 'agents' | 'rag' | 'links' | 'copies';

type Section = {
    id: SectionId;
    label: string;
    icon: IconName;
    component: ReturnType<typeof defineAsyncComponent>;
};

const Overview = defineAsyncComponent(() => import('./Overview.vue'));
const NodeSection = defineAsyncComponent(() => import('./sections/NodeSection.vue'));
const AgentsSection = defineAsyncComponent(() => import('./sections/AgentsSection.vue'));
const RagSection = defineAsyncComponent(() => import('./sections/RagSection.vue'));
const LinksSection = defineAsyncComponent(() => import('./sections/LinksSection.vue'));
const CopiesSection = defineAsyncComponent(() => import('./sections/CopiesSection.vue'));

const section = ref<SectionId>('overview');
const tabs = ref<HTMLElement>();
const activeInstance = ref<{ canLeave?: () => boolean } | null>(null);

function setActiveInstance(instance: unknown) {
    activeInstance.value = (instance as { canLeave?: () => boolean } | null) ?? null;
}

function chooseSection(id: SectionId) {
    if (!sections.value.some(item => item.id === id)) return false;
    if (id === section.value) return true;
    if (section.value === 'rag' && activeInstance.value?.canLeave && !activeInstance.value.canLeave()) return false;
    section.value = id;
    return true;
}

function canLeave() {
    return section.value !== 'rag' || (activeInstance.value?.canLeave?.() ?? true);
}

defineExpose({ canLeave });

const pending = ref<AgentRequest[]>([]);

const sections = computed<Section[]>(() => [
    { id: 'overview', label: 'Обзор', icon: 'layout-grid', component: Overview },
    ...(props.capabilities.viewNode ? [
        { id: 'node', label: 'Узел', icon: 'activity', component: NodeSection } as Section,
        ...(!props.demo ? [{ id: 'agents', label: pending.value.length ? `Агенты (${pending.value.length})` : 'Агенты', icon: 'user', component: AgentsSection } as Section] : []),
        { id: 'rag', label: 'RAG', icon: 'library', component: RagSection } as Section,
        { id: 'links', label: 'Связи', icon: 'external-link', component: LinksSection } as Section,
        { id: 'copies', label: 'Копии', icon: 'copy', component: CopiesSection } as Section,
    ] : []),
]);

async function loadPending() {
    if (props.demo || !props.capabilities.viewNode) return;
    try {
        const directory = await props.api.agents();
        pending.value = directory.requests;
    } catch (caught) {
        if (caught instanceof ApiError && caught.status === 401) emit('expired');
    }
}

function openAgents() {
    chooseSection('agents');
}

function onAgentsChanged() {
    void loadPending();
}

onMounted(() => {
    void loadPending();
});

watch(() => props.active, value => {
    if (value) void loadPending();
});
const activeSection = computed(() => sections.value.find(item => item.id === section.value) ?? sections.value[0]);
const sectionProps = computed(() => activeSection.value.id === 'overview'
    ? { api: props.api, capabilities: props.capabilities, demo: props.demo, active: props.active }
    : { api: props.api, capabilities: props.capabilities, demo: props.demo });

watch(() => props.capabilities.viewNode, () => {
    if (!sections.value.some(item => item.id === section.value)) section.value = 'overview';
});

function focusTab(index: number) {
    const list = sections.value;
    if (!list.length) return;
    const next = (index + list.length) % list.length;
    if (!chooseSection(list[next].id)) return;
    void nextTick(() => tabs.value?.querySelectorAll<HTMLButtonElement>('[role="tab"]')[next]?.focus());
}

function onTabKeydown(event: KeyboardEvent, index: number) {
    if (event.key === 'ArrowRight') {
        event.preventDefault();
        focusTab(index + 1);
    } else if (event.key === 'ArrowLeft') {
        event.preventDefault();
        focusTab(index - 1);
    } else if (event.key === 'Home') {
        event.preventDefault();
        focusTab(0);
    } else if (event.key === 'End') {
        event.preventDefault();
        focusTab(sections.value.length - 1);
    }
}
</script>

<template>
    <div class="account">
        <header class="account-header">
            <div>
                <h1>Личный кабинет{{ agent ? ': ' + agent : '' }}</h1>
                <p class="meta">Личная статистика {{ agent ? 'агента «' + agent + '»' : 'текущего агента' }} и разделы состояния узла.</p>
            </div>
            <span v-if="demo" class="demo">Демо</span>
        </header>

        <div v-if="pending.length" class="account-agent-notice" role="status">
            <div>
                <strong>Новый агент запрашивает подключение</strong>
                <span class="account-agent-url">{{ pending[0].url }}</span>
            </div>
            <button type="button" class="tool-btn" @click="openAgents">Открыть «Агенты»</button>
        </div>

        <nav ref="tabs" class="account-tabs" role="tablist" aria-label="Разделы личного кабинета">
            <button v-for="(item, index) in sections" :id="'account-tab-' + item.id" :key="item.id"
                type="button" role="tab" :aria-selected="activeSection.id === item.id"
                :aria-controls="'account-panel-' + item.id" :tabindex="activeSection.id === item.id ? 0 : -1"
                @click="chooseSection(item.id)" @keydown="onTabKeydown($event, index)">
                <Icon :name="item.icon" :size="15" />
                <span>{{ item.label }}</span>
            </button>
        </nav>

        <div :id="'account-panel-' + activeSection.id" class="account-panel" role="tabpanel"
            :aria-labelledby="'account-tab-' + activeSection.id" tabindex="0">
            <component :is="activeSection.component" :ref="setActiveInstance" v-bind="sectionProps"
                @expired="emit('expired')" @material="emit('material', $event)" @changed="onAgentsChanged"
                @research="(id: string, runId: string | null) => emit('research', id, runId)" />
        </div>

        <p v-if="!capabilities.viewNode" class="meta account-rights-note">
            В этом сеансе показана только личная статистика. Разделы узла, RAG, связей и копий появятся после обновления сеанса с правом просмотра узла.
        </p>
    </div>
</template>

<style scoped>
.account-agent-notice {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: space-between;
    gap: 8px;
    padding: 9px 11px;
    border: 1px solid color-mix(in srgb, var(--warning-text) 35%, var(--line));
    border-radius: var(--radius);
    background: var(--warning-bg);
    color: var(--warning-text);
}
.account-agent-notice > div { display: grid; gap: 2px; min-width: 0; }
.account-agent-url { overflow-wrap: anywhere; font-size: .9em; }
</style>
