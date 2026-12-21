<script setup lang="ts">
import { computed, defineAsyncComponent, nextTick, ref, watch } from 'vue';
import type { GeoContextApi } from '../../api/api.ts';
import type { Capabilities, VersionRef } from '../../api/contract.ts';
import type { IconName } from '../../shared/icons.ts';
import Icon from '../../shared/Icon.vue';

const props = withDefaults(defineProps<{
    api: GeoContextApi;
    capabilities: Capabilities;
    demo: boolean;
    active?: boolean;
}>(), { active: true });

const emit = defineEmits<{
    expired: [];
    material: [ref: VersionRef];
    research: [id: string, runId: string | null];
}>();

type SectionId = 'overview' | 'node' | 'rag' | 'links' | 'copies';

type Section = {
    id: SectionId;
    label: string;
    icon: IconName;
    component: ReturnType<typeof defineAsyncComponent>;
};

const Overview = defineAsyncComponent(() => import('./Overview.vue'));
const NodeSection = defineAsyncComponent(() => import('./sections/NodeSection.vue'));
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

const sections = computed<Section[]>(() => [
    { id: 'overview', label: 'Обзор', icon: 'layout-grid', component: Overview },
    ...(props.capabilities.viewNode ? [
        { id: 'node', label: 'Узел', icon: 'activity', component: NodeSection } as Section,
        { id: 'rag', label: 'RAG', icon: 'library', component: RagSection } as Section,
        { id: 'links', label: 'Связи', icon: 'external-link', component: LinksSection } as Section,
        { id: 'copies', label: 'Копии', icon: 'copy', component: CopiesSection } as Section,
    ] : []),
]);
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
                <h1>Личный кабинет</h1>
                <p class="meta">Личная статистика текущего агента и разделы состояния узла.</p>
            </div>
            <span v-if="demo" class="demo">Демо</span>
        </header>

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
                @expired="emit('expired')" @material="emit('material', $event)"
                @research="(id: string, runId: string | null) => emit('research', id, runId)" />
        </div>

        <p v-if="!capabilities.viewNode" class="meta account-rights-note">
            В этом сеансе показана только личная статистика. Разделы узла, RAG, связей и копий появятся после обновления сеанса с правом просмотра узла.
        </p>
    </div>
</template>
