<script setup lang="ts">
import { computed } from 'vue';
import type { GeoContextApi } from '../../api/api.ts';
import { dateLabel, type Capabilities } from '../../api/contract.ts';
import { ageLabel, demoExampleAllowed, sectionReasonLabel, staleAgeSeconds } from './node.ts';
import { useNodeStatus } from './useNodeStatus.ts';

const props = defineProps<{ api: GeoContextApi; capabilities: Capabilities; demo: boolean }>();
const emit = defineEmits<{ expired: [] }>();

const { status, loading, refreshing, error, unavailableReason, forbidden, refreshFailed, stale, now, refresh }
    = useNodeStatus(() => props.api, () => props.capabilities.viewNode, () => emit('expired'));

const synthetic = computed(() => props.demo || status.value?.demo === true);
const ageText = computed(() => status.value ? ageLabel(staleAgeSeconds(status.value, now.value)) : '');
const section = computed(() => status.value?.sections.copies ?? null);
const showDemoExample = computed(() => demoExampleAllowed(props.demo, status.value));
</script>

<template>
    <article class="node-page">
        <header class="node-head">
            <div>
                <h2>Копии</h2>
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
            Просмотр раздела копий недоступен: у агента нет права на просмотр узла.
        </p>

        <template v-else>
            <p v-if="loading && !status" class="node-muted" role="status">Проверяем доступность раздела копий...</p>

            <div v-else-if="forbidden" class="node-notice error" role="alert">
                Недостаточно прав для просмотра раздела копий.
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

            <template v-else-if="status && section">
                <div v-if="stale" class="node-stale" role="status">
                    <strong>Данные устарели.</strong>
                    <span v-if="refreshFailed">{{ error || 'Не удалось обновить состояние узла. Показаны последние полученные данные.' }}</span>
                    <span v-else>С последней проверки прошло {{ ageText }} при пороге {{ status.staleAfterSeconds }} с.</span>
                </div>

                <p v-if="synthetic" class="node-muted">
                    Учебный режим: доступность раздела копий приходит из синтетического ответа узла.
                </p>

                <section class="node-section" aria-labelledby="node-copies-title">
                    <div class="node-section-head">
                        <h3 id="node-copies-title">{{ section.available ? 'Данные копий не переданы' : 'Возможность не подключена' }}</h3>
                        <span class="node-badge" :class="section.available ? 'state-degraded' : 'state-down'">
                            {{ section.available ? 'Нет данных' : 'Не подключено' }}
                        </span>
                    </div>
                    <p v-if="!section.available">
                        <strong>Копии узла ещё не подключены.</strong> {{ sectionReasonLabel(section.reason) }}
                    </p>
                    <p v-else>
                        Сервер отметил раздел копий как доступный, но в ответе состояния узла нет сведений о копиях.
                        Интерфейс не подставляет примеры вместо данных API.
                    </p>
                    <p>
                        После подключения отдельного API здесь появятся расписание копирования, время последней копии
                        и состояние результата. Сейчас эти сведения не запрашиваются и не имитируются, вымышленных
                        значений и графиков нет.
                    </p>
                    <p v-if="!section.available && section.reason" class="node-muted">
                        Код причины: <code class="node-code">{{ section.reason }}</code>
                    </p>
                </section>

                <aside v-if="showDemoExample" class="node-demo-example" aria-label="Демонстрационный пример">
                    <div class="node-section-head">
                        <h3>Учебный пример оформления</h3>
                        <span class="node-demo">Пример, не данные узла</span>
                    </div>
                    <p>
                        В учебном режиме показан только поясняющий пример будущих полей. Он не является состоянием копий
                        и не содержит вымышленных значений.
                    </p>
                    <ul class="node-example-list">
                        <li><span>Расписание</span><span>Появится после подключения API копий</span></li>
                        <li><span>Последняя копия</span><span>Появится после подключения API копий</span></li>
                        <li><span>Состояние результата</span><span>Появится после подключения API копий</span></li>
                    </ul>
                </aside>
            </template>

            <p v-else class="node-muted" role="status">Нет данных о разделе копий.</p>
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
.node-section, .node-demo-example { display: grid; gap: 8px; padding: 12px; border: 1px solid var(--line); border-radius: var(--radius); background: var(--panel); }
.node-demo-example { border-style: dashed; background: var(--surface); }
.node-section h3, .node-demo-example h3 { margin: 0; font-size: 16px; font-weight: 600; }
.node-section-head { display: flex; align-items: center; justify-content: space-between; gap: 8px; flex-wrap: wrap; }
.node-notice { display: flex; flex-wrap: wrap; align-items: center; gap: 8px; padding: 8px 10px; border: 1px solid var(--line); border-radius: var(--radius); background: var(--surface); }
.node-notice.error { color: var(--danger); background: var(--danger-bg); border-color: var(--danger-border); }
.node-stale { display: grid; gap: 2px; padding: 8px 10px; border: 1px solid color-mix(in srgb, var(--warning-text) 30%, transparent); border-radius: var(--radius); background: var(--warning-bg); color: var(--warning-text); }
.node-badge { display: inline-flex; align-items: center; padding: 1px 7px; border-radius: 999px; font-size: .82em; font-weight: 600; border: 1px solid var(--line); background: var(--surface-2); color: var(--muted); white-space: nowrap; }
.node-badge.state-degraded { color: var(--warning-text); background: var(--warning-bg); border-color: color-mix(in srgb, var(--warning-text) 25%, transparent); }
.node-badge.state-down { color: var(--danger); background: var(--danger-bg); border-color: var(--danger-border); }
.node-code { font-family: var(--mono-family); font-size: .92em; overflow-wrap: anywhere; }
.node-example-list { list-style: none; margin: 0; padding: 0; display: grid; gap: 4px; }
.node-example-list li { display: flex; flex-wrap: wrap; justify-content: space-between; gap: 4px 10px; padding: 5px 7px; border: 1px solid var(--line-soft); border-radius: var(--radius); background: var(--panel); }
.node-example-list li span:first-child { font-weight: 600; }
.node-example-list li span:last-child { color: var(--muted); }
</style>
