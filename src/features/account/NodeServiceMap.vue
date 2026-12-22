<script setup lang="ts">
import { computed, ref, watch } from 'vue';
import { Background, MarkerType, VueFlow, type NodeMouseEvent } from '@xyflow/vue';
import '@xyflow/vue/style.css';
import type { GeoContextApi } from '../../api/api.ts';
import { dateLabel, type Capabilities } from '../../api/contract.ts';
import {
    ageLabel, buildServiceGraph, sectionReasonLabel, serviceFields, serviceStatusLabel, staleAgeSeconds,
} from './node.ts';
import { useNodeStatus } from './useNodeStatus.ts';

const props = defineProps<{ api: GeoContextApi; capabilities: Capabilities; demo: boolean }>();
const emit = defineEmits<{ expired: [] }>();

const { status, loading, refreshing, error, unavailableReason, forbidden, refreshFailed, stale, now, refresh }
    = useNodeStatus(() => props.api, () => props.capabilities.viewNode, () => emit('expired'));

const synthetic = computed(() => props.demo || status.value?.demo === true);
const ageText = computed(() => status.value ? ageLabel(staleAgeSeconds(status.value, now.value)) : '');
const graph = computed(() => status.value
    ? buildServiceGraph(status.value)
    : { nodes: [], edges: [] });
const flowEdges = computed(() => graph.value.edges.map(edge => ({
    ...edge,
    markerEnd: { type: MarkerType.ArrowClosed, width: 14, height: 14, color: 'var(--muted)' },
    style: { stroke: 'var(--muted)', strokeWidth: 1.4 },
})));

const selectedId = ref<string | null>(null);
const selectedService = computed(() => {
    if (!selectedId.value || !status.value) return null;
    return status.value.services.find(service => service.id === selectedId.value) ?? null;
});

watch(graph, value => {
    if (selectedId.value && !value.nodes.some(node => node.id === selectedId.value)) selectedId.value = null;
});

function select(id: string) {
    selectedId.value = id;
}

function onNodeClick(event: NodeMouseEvent) {
    selectedId.value = event.node.id;
}

function clearSelection() {
    selectedId.value = null;
}

const fitViewOptions = { padding: 0.2 };
const proOptions = { hideAttribution: true };
</script>

<template>
    <article class="node-page">
        <header class="node-head">
            <div>
                <h2>Карта сервисов</h2>
                <p v-if="status" class="node-sub">Проверка: {{ dateLabel(status.checkedAt) }}, {{ ageText }}</p>
            </div>
            <div class="node-head-actions">
                <span v-if="synthetic" class="node-demo" title="Демонстрационные данные">Демо</span>
                <button v-if="capabilities.viewNode && status" type="button" class="node-btn"
                    :disabled="refreshing" @click="refresh">
                    {{ refreshing ? 'Обновляем...' : 'Обновить' }}
                </button>
            </div>
        </header>

        <p v-if="!capabilities.viewNode" class="node-notice" role="status">
            Просмотр карты сервисов недоступен: у агента нет права на просмотр узла.
        </p>

        <template v-else>
            <p v-if="loading && !status" class="node-muted" role="status">Загружаем карту сервисов...</p>

            <div v-else-if="forbidden" class="node-notice error" role="alert">
                Недостаточно прав для просмотра карты сервисов.
            </div>

            <div v-else-if="unavailableReason" class="node-notice" role="status">
                <strong>Состояние узла не подключено.</strong>
                <span>{{ sectionReasonLabel(unavailableReason) }}</span>
                <button type="button" class="node-btn" :disabled="refreshing" @click="refresh">Проверить снова</button>
            </div>

            <div v-else-if="!status && error" class="node-notice error" role="alert">
                <span>{{ error }}</span>
                <button type="button" class="node-btn" :disabled="refreshing" @click="refresh">Повторить</button>
            </div>

            <template v-else-if="status">
                <div v-if="stale" class="node-stale" role="status">
                    <strong>Данные устарели.</strong>
                    <span v-if="refreshFailed">{{ error || 'Не удалось обновить состояние узла. Показаны последние полученные данные.' }}</span>
                    <span v-else>С последней проверки прошло {{ ageText }} при пороге {{ status.staleAfterSeconds }} с.</span>
                </div>

                <p v-if="synthetic" class="node-muted">
                    Демонстрационный режим: карта построена по синтетическому реестру сервисов.
                </p>

                <div v-if="!graph.nodes.length" class="node-notice" role="status">
                    Сервер не вернул сервисы реестра. Карта не строится, связи не достраиваются.
                </div>

                <template v-else>
                    <p v-if="!graph.edges.length" class="node-muted" role="note">
                        Зависимости между сервисами не переданы. Показаны только известные сервисы, без выдуманных связей.
                    </p>
                    <p v-else class="node-muted">
                        Зависимости показаны по ответу реестра узла. Карта только для просмотра, изменять связи нельзя.
                    </p>

                    <div class="map-layout">
                        <div class="map-canvas" :aria-label="'Карта сервисов узла ' + status.node.name">
                            <VueFlow :nodes="graph.nodes" :edges="flowEdges" :fit-view="true"
                                :fit-view-options="fitViewOptions" :min-zoom="0.35" :max-zoom="1.4"
                                :nodes-draggable="false" :nodes-connectable="false" :elements-selectable="true"
                                :pan-on-drag="true" :zoom-on-scroll="false" :zoom-on-double-click="false"
                                :prevent-scrolling="false" :pro-options="proOptions"
                                @node-click="onNodeClick" @pane-click="clearSelection">
                                <Background :gap="18" :size="1" />
                                <template #node-service="slotProps">
                                    <button type="button" class="service-node"
                                        :class="['state-' + slotProps.data.status, { selected: selectedId === slotProps.id }]"
                                        :aria-pressed="selectedId === slotProps.id"
                                        @click="select(slotProps.id)">
                                        <span class="service-node-top">
                                            <strong>{{ slotProps.data.name }}</strong>
                                            <span class="node-badge" :class="'state-' + slotProps.data.status">
                                                {{ slotProps.data.statusLabel }}
                                            </span>
                                        </span>
                                        <span class="service-node-role">{{ slotProps.data.role }}</span>
                                        <span class="service-node-meta">
                                            {{ slotProps.data.availabilityLabel }}<template v-if="slotProps.data.version">, версия {{ slotProps.data.version }}</template>
                                        </span>
                                        <span v-if="slotProps.data.metrics.length" class="service-node-meta">
                                            {{ slotProps.data.metrics.map(metric => metric.label + ': ' + metric.value).join(', ') }}
                                        </span>
                                    </button>
                                </template>
                            </VueFlow>
                        </div>

                        <aside class="map-details" aria-live="polite">
                            <template v-if="selectedService">
                                <div class="map-details-head">
                                    <h3>{{ selectedService.name }}</h3>
                                    <span class="node-badge" :class="'state-' + selectedService.status">
                                        {{ serviceStatusLabel(selectedService.status) }}
                                    </span>
                                </div>
                                <dl class="node-grid compact">
                                    <div v-for="field in serviceFields(selectedService)" :key="field.id">
                                        <dt>{{ field.label }}</dt>
                                        <dd>{{ field.value }}</dd>
                                    </div>
                                </dl>
                            </template>
                            <p v-else class="node-muted">Выберите сервис на карте, чтобы открыть его сведения.</p>
                        </aside>
                    </div>
                </template>
            </template>

            <p v-else class="node-muted" role="status">Нет данных для карты сервисов.</p>
        </template>
    </article>
</template>

<style scoped>
.node-page { display: grid; gap: 10px; padding: 8px; align-content: start; }
.node-head { display: flex; flex-wrap: wrap; align-items: flex-start; justify-content: space-between; gap: 8px; }
.node-head h2 { margin: 0; }
.node-head-actions { display: flex; align-items: center; flex-wrap: wrap; gap: 6px; }
.node-sub, .node-muted { color: var(--muted); font-size: .92em; }
.node-demo { color: var(--warning-text); background: var(--warning-bg); padding: 1px 7px; border-radius: 999px; font-size: .86em; font-weight: 600; }
.node-btn { border: 1px solid var(--line); background: var(--panel); color: var(--text); border-radius: var(--radius); padding: 3px 9px; min-height: 26px; font: inherit; cursor: pointer; }
.node-btn:hover:not(:disabled) { background: var(--hover); color: var(--primary); }
.node-btn:disabled { opacity: .55; cursor: default; }
.node-notice { display: flex; flex-wrap: wrap; align-items: center; gap: 8px; padding: 8px 10px; border: 1px solid var(--line); border-radius: var(--radius); background: var(--surface); }
.node-notice.error { color: var(--danger); background: var(--danger-bg); border-color: var(--danger-border); }
.node-stale { display: grid; gap: 2px; padding: 8px 10px; border: 1px solid color-mix(in srgb, var(--warning-text) 30%, transparent); border-radius: var(--radius); background: var(--warning-bg); color: var(--warning-text); }
.node-badge { display: inline-flex; align-items: center; padding: 1px 7px; border-radius: 999px; font-size: .82em; font-weight: 600; border: 1px solid var(--line); background: var(--surface-2); color: var(--muted); white-space: nowrap; }
.node-badge.state-ok { color: var(--primary); background: var(--primary-soft); border-color: var(--primary-soft-strong); }
.node-badge.state-degraded { color: var(--warning-text); background: var(--warning-bg); border-color: color-mix(in srgb, var(--warning-text) 25%, transparent); }
.node-badge.state-down { color: var(--danger); background: var(--danger-bg); border-color: var(--danger-border); }
.map-layout { display: grid; grid-template-columns: minmax(0, 1fr) minmax(200px, 260px); gap: 10px; align-items: start; }
.map-canvas { height: min(52vh, 440px); min-height: 280px; border: 1px solid var(--line); border-radius: var(--radius); background: var(--surface); overflow: hidden; }
.map-canvas :deep(.vue-flow) {
    --xy-background-color: transparent;
    --xy-edge-stroke: var(--muted);
    --xy-edge-label-color: var(--muted);
    --xy-edge-label-background-color: var(--surface);
    color: var(--text);
}
.map-canvas :deep(.vue-flow__node-service) { padding: 0; border: 0; background: transparent; width: auto; }
.map-canvas :deep(.vue-flow__edge-text) { fill: var(--muted); font-size: 11px; }
.map-canvas :deep(.vue-flow__edge-textbg) { fill: var(--surface); }
.map-canvas :deep(.vue-flow__background-pattern.dots) { fill: var(--line); }
.service-node { width: 224px; min-height: 96px; box-sizing: border-box; display: grid; gap: 3px; align-content: center; align-items: stretch; justify-content: stretch; justify-items: stretch; text-align: left; padding: 9px 10px; border: 1px solid var(--line); border-left-width: 3px; border-radius: var(--radius); background: var(--panel); color: var(--text); font: inherit; cursor: pointer; white-space: normal; }
.service-node:hover { background: var(--panel); border-color: var(--primary); }
.service-node.selected { box-shadow: 0 0 0 2px var(--primary-soft-strong); border-color: var(--primary); }
.service-node.state-ok { border-left-color: var(--primary); }
.service-node.state-degraded { border-left-color: var(--warning-text); }
.service-node.state-down { border-left-color: var(--danger); }
.service-node-top { display: flex; align-items: flex-start; justify-content: space-between; gap: 6px; }
.service-node-top strong { min-width: 0; overflow-wrap: anywhere; }
.service-node-role { font-family: ui-monospace, SFMono-Regular, Consolas, "Liberation Mono", monospace; font-size: .84em; color: var(--muted); overflow-wrap: anywhere; }
.service-node-meta { font-size: .84em; color: var(--muted); overflow-wrap: anywhere; }
.map-details { display: grid; gap: 7px; padding: 9px; border: 1px solid var(--line); border-radius: var(--radius); background: var(--panel); min-width: 0; }
.map-details-head { display: flex; align-items: flex-start; justify-content: space-between; gap: 6px; flex-wrap: wrap; }
.map-details h3 { margin: 0; font-size: 1em; }
.node-grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(120px, 1fr)); gap: 6px 10px; margin: 0; }
.node-grid > div { min-width: 0; display: grid; gap: 1px; }
.node-grid dt { color: var(--muted); font-size: .84em; }
.node-grid dd { margin: 0; overflow-wrap: anywhere; }
@media (max-width: 860px) {
    .map-layout { grid-template-columns: minmax(0, 1fr); }
}
</style>
