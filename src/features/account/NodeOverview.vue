<script setup lang="ts">
import { computed } from 'vue';
import type { GeoContextApi } from '../../api/api.ts';
import type { Capabilities } from '../../api/contract.ts';
import { dateLabel } from '../../api/contract.ts';
import {
    ageLabel, formatNumber, keyStatusLabel, llmCostLabel, modelReadyLabel, modelSourceLabel, nodeModelBadgeLabel,
    nodeModelsBadgeState, nodeModelsModeLabel, nodeModelsStatusLabel, nodeStatusLabel, sectionReasonLabel,
    serviceFields, serviceStatusLabel, staleAgeSeconds, storageRows,
} from './node.ts';
import { useNodeStatus } from './useNodeStatus.ts';
import CopyableId from '../../shared/CopyableId.vue';

const props = defineProps<{ api: GeoContextApi; capabilities: Capabilities; demo: boolean }>();
const emit = defineEmits<{ expired: [] }>();

const { status, loading, refreshing, error, unavailableReason, forbidden, refreshFailed, stale, now, refresh }
    = useNodeStatus(() => props.api, () => props.capabilities.viewNode, () => emit('expired'));

const synthetic = computed(() => props.demo || status.value?.demo === true);
const ageText = computed(() => status.value ? ageLabel(staleAgeSeconds(status.value, now.value)) : '');
</script>

<template>
    <article class="node-page">
        <header class="node-head">
            <div>
                <h2>Узел{{ status ? ': ' + status.node.name : '' }}</h2>
                <p v-if="status" class="node-sub">Проверка: {{ dateLabel(status.checkedAt) }}, {{ ageText }}</p>
            </div>
            <div class="node-head-actions">
                <button v-if="capabilities.viewNode && status" type="button" class="node-btn"
                    :disabled="refreshing" @click="refresh">
                    {{ refreshing ? 'Обновляем...' : 'Обновить' }}
                </button>
            </div>
        </header>

        <p v-if="!capabilities.viewNode" class="node-notice" role="status">
            Просмотр состояния узла недоступен: у агента нет права на просмотр узла.
        </p>

        <template v-else>
            <p v-if="loading && !status" class="node-muted" role="status">Загружаем состояние узла...</p>

            <div v-else-if="forbidden" class="node-notice error" role="alert">
                Недостаточно прав для просмотра состояния узла.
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
                    Учебный режим: сведения узла синтетические и не относятся к рабочей установке.
                </p>

                <section class="node-section" aria-labelledby="node-state-title">
                    <div class="node-section-head">
                        <h3 id="node-state-title">Общее состояние</h3>
                        <span class="node-badge" :class="'state-' + status.status">{{ nodeStatusLabel(status.status) }}</span>
                    </div>
                    <dl class="node-grid">
                        <div>
                            <dt>Узел</dt>
                            <dd>{{ status.node.name }}</dd>
                        </div>
                        <div>
                            <dt>Идентификатор</dt>
                            <dd><CopyableId :value="status.node.id" label="Идентификатор узла" compact /></dd>
                        </div>
                        <div>
                            <dt>Последняя проверка</dt>
                            <dd>{{ dateLabel(status.checkedAt) }}, {{ ageText }}</dd>
                        </div>
                        <div>
                            <dt>Порог устаревания</dt>
                            <dd>{{ status.staleAfterSeconds }} с</dd>
                        </div>
                    </dl>
                </section>

                <section class="node-section" aria-labelledby="node-services-title">
                    <h3 id="node-services-title">Сервисы</h3>
                    <p v-if="!status.services.length" class="node-muted">Сервер не вернул сервисы реестра.</p>
                    <ul v-else class="node-list">
                        <li v-for="service in status.services" :key="service.id" class="node-item">
                            <div class="node-item-head">
                                <strong>{{ service.name }}</strong>
                                <span class="node-badge" :class="'state-' + service.status">
                                    {{ serviceStatusLabel(service.status) }}
                                </span>
                            </div>
                            <dl class="node-grid compact">
                                <div v-for="field in serviceFields(service)" :key="field.id">
                                    <dt>{{ field.label }}</dt>
                                    <dd>{{ field.value }}</dd>
                                </div>
                            </dl>
                        </li>
                    </ul>
                </section>

                <section v-if="status.models" class="node-section" aria-labelledby="node-models-title">
                    <div class="node-section-head">
                        <h3 id="node-models-title">Локальные модели</h3>
                        <span class="node-badge" :class="'state-' + nodeModelsBadgeState(status.models.status)">
                            {{ nodeModelsStatusLabel(status.models.status) }}
                        </span>
                    </div>
                    <p class="node-muted">{{ nodeModelsModeLabel(status.models.mode) }}</p>
                    <ul class="node-list">
                        <li class="node-item">
                            <div class="node-item-head">
                                <strong>Эмбеддинги документов</strong>
                                <span class="node-badge" :class="'state-' + (status.models.embedding.ready && status.models.embedding.active ? 'ok' : 'down')">
                                    {{ nodeModelBadgeLabel(status.models.embedding) }}
                                </span>
                            </div>
                            <dl class="node-grid compact">
                                <div>
                                    <dt>Модель</dt>
                                    <dd>{{ status.models.embedding.model }}</dd>
                                </div>
                                <div v-if="status.models.embedding.dimensions">
                                    <dt>Размерность</dt>
                                    <dd>{{ status.models.embedding.dimensions }}</dd>
                                </div>
                                <div>
                                    <dt>Источник</dt>
                                    <dd>{{ modelSourceLabel(status.models.embedding.source) }}</dd>
                                </div>
                                <div>
                                    <dt>Состояние</dt>
                                    <dd>{{ status.models.embedding.active ? 'Активна' : 'Отключена' }}</dd>
                                </div>
                            </dl>
                        </li>
                        <li class="node-item">
                            <div class="node-item-head">
                                <strong>Реранкер</strong>
                                <span class="node-badge" :class="'state-' + (status.models.reranker.ready && status.models.reranker.active ? 'ok' : 'down')">
                                    {{ nodeModelBadgeLabel(status.models.reranker) }}
                                </span>
                            </div>
                            <dl class="node-grid compact">
                                <div>
                                    <dt>Модель</dt>
                                    <dd>{{ status.models.reranker.model }}</dd>
                                </div>
                                <div>
                                    <dt>Источник</dt>
                                    <dd>{{ modelSourceLabel(status.models.reranker.source) }}</dd>
                                </div>
                                <div>
                                    <dt>Состояние</dt>
                                    <dd>{{ status.models.reranker.active ? 'Активна' : 'Отключена' }}</dd>
                                </div>
                            </dl>
                        </li>
                    </ul>
                    <dl class="node-grid">
                        <div>
                            <dt>Генерация ответов</dt>
                            <dd>{{ status.models.generation.provider ?? 'не выбрана' }} / {{ status.models.generation.model ?? 'не выбрана' }}</dd>
                        </div>
                        <div>
                            <dt>Источник генерации</dt>
                            <dd>{{ status.models.generation.external ? 'Внешний ИИ-сервис' : 'Локальная модель' }}</dd>
                        </div>
                        <div>
                            <dt>API-ключ</dt>
                            <dd>{{ keyStatusLabel({ configured: status.models.generation.keyConfigured }) }}</dd>
                        </div>
                        <div>
                            <dt>Готовность генерации</dt>
                            <dd>{{ status.models.generation.ready == null
                                ? 'Не проверяется'
                                : modelReadyLabel(status.models.generation.ready) }}</dd>
                        </div>
                    </dl>
                </section>

                <section class="node-section" aria-labelledby="node-storage-title">
                    <h3 id="node-storage-title">Хранилище</h3>
                    <dl class="node-grid">
                        <div v-for="row in storageRows(status.storage)" :key="row.id">
                            <dt>{{ row.label }}</dt>
                            <dd>{{ row.value }}</dd>
                        </div>
                    </dl>
                    <p class="node-muted">
                        Измерено: {{ dateLabel(status.storage.measuredAt) }}. Размеры показаны раздельно и не суммируются.
                    </p>
                </section>

                <section class="node-section" aria-labelledby="node-llm-title">
                    <h3 id="node-llm-title">Общие запросы к LLM</h3>
                    <dl class="node-grid">
                        <div>
                            <dt>Ключ</dt>
                            <dd>{{ keyStatusLabel(status.llm.keyStatus) }}</dd>
                        </div>
                        <div>
                            <dt>Провайдер</dt>
                            <dd>{{ status.llm.provider ?? 'Не указан' }}</dd>
                        </div>
                        <div>
                            <dt>Модель</dt>
                            <dd>{{ status.llm.model ?? 'Не указана' }}</dd>
                        </div>
                        <div>
                            <dt>Запросы</dt>
                            <dd>{{ formatNumber(status.llm.usage.requests) }}</dd>
                        </div>
                        <div>
                            <dt>Входные токены</dt>
                            <dd>{{ formatNumber(status.llm.usage.inputTokens) }}</dd>
                        </div>
                        <div>
                            <dt>Выходные токены</dt>
                            <dd>{{ formatNumber(status.llm.usage.outputTokens) }}</dd>
                        </div>
                        <div class="node-wide">
                            <dt>Оценка стоимости</dt>
                            <dd>{{ llmCostLabel(status.llm.usage) }}</dd>
                        </div>
                    </dl>
                    <p class="node-muted">
                        Стоимость является оценкой сервера по тарифам и валюте из конфигурации, а не итоговым счётом.
                    </p>
                </section>

            </template>

            <p v-else class="node-muted" role="status">Нет данных о состоянии узла.</p>
        </template>
    </article>
</template>

<style scoped>
.node-page { display: grid; gap: 12px; padding: 0; align-content: start; }
.node-head { display: flex; flex-wrap: wrap; align-items: flex-start; justify-content: space-between; gap: 8px; }
.node-head h2 { margin: 0; font-size: 20px; font-weight: 600; }
.node-head-actions { display: flex; align-items: center; flex-wrap: wrap; gap: 6px; }
.node-sub, .node-muted { color: var(--muted); font-size: .92em; }
.node-demo { color: var(--warning-text); background: var(--warning-bg); padding: 1px 7px; border-radius: 999px; font-size: .86em; font-weight: 600; }
.node-btn { border: 1px solid var(--line); background: var(--surface); color: var(--text); border-radius: var(--radius); padding: 0 12px; height: var(--btn-height, 32px); min-height: var(--btn-height, 32px); font-family: inherit; font-size: .92em; line-height: 1; font-weight: 500; cursor: pointer; box-shadow: var(--shadow-sm); }
.node-btn:hover:not(:disabled) { background: var(--hover); color: var(--text); }
.node-btn:disabled { opacity: .55; cursor: default; }
.node-section { display: grid; gap: 8px; padding: 12px; border: 1px solid var(--line); border-radius: var(--radius); background: var(--panel); }
.node-section h3 { margin: 0; font-size: 16px; font-weight: 600; }
.node-section-head { display: flex; align-items: center; justify-content: space-between; gap: 8px; flex-wrap: wrap; }
.node-grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(180px, 1fr)); gap: 6px 12px; margin: 0; }
.node-grid.compact { grid-template-columns: repeat(auto-fit, minmax(140px, 1fr)); }
.node-grid > div { min-width: 0; display: grid; gap: 1px; }
.node-grid dt { color: var(--muted); font-size: .86em; }
.node-grid dd { margin: 0; overflow-wrap: anywhere; }
.node-wide { grid-column: 1 / -1; }
.node-code { font-family: var(--mono-family); font-size: .92em; overflow-wrap: anywhere; }
.node-list { list-style: none; margin: 0; padding: 0; display: grid; gap: 6px; }
.node-item { border: 1px solid var(--line-soft); border-radius: var(--radius); padding: 10px 12px; background: var(--surface); display: grid; gap: 6px; }
.node-item-head { display: flex; align-items: center; justify-content: space-between; gap: 8px; flex-wrap: wrap; }
.node-badge { display: inline-flex; align-items: center; padding: 1px 7px; border-radius: 999px; font-size: .82em; font-weight: 600; border: 1px solid var(--line); background: var(--surface-2); color: var(--muted); white-space: nowrap; }
.node-badge.state-ok { color: var(--success); background: var(--success-soft); border-color: var(--success-border); }
.node-badge.state-degraded { color: var(--warning-text); background: var(--warning-bg); border-color: color-mix(in srgb, var(--warning-text) 25%, transparent); }
.node-badge.state-down { color: var(--danger); background: var(--danger-bg); border-color: var(--danger-border); }
.node-notice { display: flex; flex-wrap: wrap; align-items: center; gap: 8px; padding: 8px 10px; border: 1px solid var(--line); border-radius: var(--radius); background: var(--surface); }
.node-notice.error { color: var(--danger); background: var(--danger-bg); border-color: var(--danger-border); }
.node-stale { display: grid; gap: 2px; padding: 8px 10px; border: 1px solid color-mix(in srgb, var(--warning-text) 30%, transparent); border-radius: var(--radius); background: var(--warning-bg); color: var(--warning-text); }
.node-error-text { color: var(--danger); }
.node-table-wrap { overflow-x: auto; }
.node-table { width: 100%; border-collapse: collapse; font-size: .94em; }
.node-table th, .node-table td { text-align: left; padding: 5px 6px; border-bottom: 1px solid var(--line-soft); vertical-align: top; }
.node-table th { color: var(--muted); font-weight: 600; background: var(--surface); }
@media (max-width: 720px) {
    .node-grid { grid-template-columns: minmax(0, 1fr); }
}
</style>
