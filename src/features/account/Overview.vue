<script setup lang="ts">
import { computed, defineAsyncComponent, onMounted, onUnmounted, ref, shallowRef, watch } from 'vue';
import { NAlert, NButton } from 'naive-ui';
import { ApiError, isRouteUnavailable, type GeoContextApi } from '../../api/api.ts';
import type { Capabilities, PersonalStats, StatsPeriodKind, VersionRef } from '../../api/contract.ts';
import Icon from '../../shared/Icon.vue';
import {
    AUTO_REFRESH_MS, activityChartData, activityIsEmpty, attentionTarget, costCaption, defaultTimezone,
    errorKindLabel, formatBytes, formatCount, formatDateTime, formatMoney, periodRangeLabel, shouldAutoRefresh,
    statsHasActivity, statsPeriods, statsViewState, tokenChartData,
} from './stats.ts';

const props = defineProps<{
    api: GeoContextApi;
    capabilities: Capabilities;
    demo: boolean;
    active?: boolean;
}>();
const emit = defineEmits<{
    expired: [];
    material: [ref: VersionRef];
    research: [id: string, runId: string | null];
}>();

const AccountChart = defineAsyncComponent(() => import('./AccountChart.vue'));

const period = ref<StatsPeriodKind>('30d');
const timezone = defaultTimezone();
const stats = shallowRef<PersonalStats | null>(null);
const loading = ref(false);
const error = ref('');
const visible = ref(typeof document === 'undefined' ? true : document.visibilityState === 'visible');
let sequence = 0;
let timer: ReturnType<typeof setInterval> | undefined;

function errorMessage(e: unknown) {
    if (e instanceof ApiError) {
        if (isRouteUnavailable(e)) return 'Личная статистика на сервере ещё не подключена.';
        if (e.status === 403) return 'Недостаточно прав для просмотра личной статистики.';
        if (e.code === 'unsupported_response') return 'Получен несовместимый ответ статистики. Проверьте версию контракта.';
    }
    return 'Не удалось загрузить личную статистику. Проверьте подключение и повторите попытку.';
}

async function load(reset = false) {
    const current = ++sequence;
    if (reset) stats.value = null;
    loading.value = true;
    error.value = '';
    try {
        const result = await props.api.stats(period.value, timezone);
        if (current !== sequence) return;
        stats.value = result;
    } catch (e) {
        if (current !== sequence) return;
        if (e instanceof ApiError && e.status === 401) {
            emit('expired');
            return;
        }
        error.value = errorMessage(e);
    } finally {
        if (current === sequence) loading.value = false;
    }
}

function retry() {
    void load(false);
}

function schedule() {
    clearInterval(timer);
    timer = undefined;
    if (!shouldAutoRefresh(props.active !== false, visible.value)) return;
    timer = setInterval(() => {
        if (!loading.value) void load(false);
    }, AUTO_REFRESH_MS);
}

function onVisibility() {
    visible.value = document.visibilityState === 'visible';
}

watch(period, () => {
    void load(true);
});

watch([() => props.active !== false, visible], ([active, isVisible], previous) => {
    schedule();
    const running = shouldAutoRefresh(Boolean(active), Boolean(isVisible));
    const wasRunning = previous
        ? shouldAutoRefresh(Boolean(previous[0]), Boolean(previous[1])) : false;
    if (running && !wasRunning && stats.value) void load(false);
}, { immediate: true });

onMounted(() => {
    document.addEventListener('visibilitychange', onVisibility);
    void load(true);
});

onUnmounted(() => {
    document.removeEventListener('visibilitychange', onVisibility);
    clearInterval(timer);
    sequence++;
});

const viewState = computed(() => statsViewState({
    loading: loading.value,
    error: error.value,
    stats: stats.value,
}));
const hasActivity = computed(() => !!stats.value && statsHasActivity(stats.value));
const rangeLabel = computed(() => stats.value ? periodRangeLabel(stats.value.period) : '');
const updatedLabel = computed(() => stats.value
    ? formatDateTime(stats.value.generatedAt, stats.value.period.timezone) : '');
const polling = computed(() => shouldAutoRefresh(props.active !== false, visible.value));
const activityEmpty = computed(() => !!stats.value && activityIsEmpty(stats.value));
const activityData = computed(() => stats.value ? activityChartData(stats.value.activity) : null);
const tokenData = computed(() => stats.value ? tokenChartData(stats.value.activity) : null);
const attentionRows = computed(() => [...(stats.value?.errors ?? [])]
    .sort((a, b) => Date.parse(b.occurredAt) - Date.parse(a.occurredAt))
    .map(item => ({ item, target: attentionTarget(item) })));
const totalTokens = computed(() => stats.value
    ? stats.value.llm.inputTokens + stats.value.llm.outputTokens : 0);
const demoData = computed(() => props.demo || !!stats.value?.demo);

function setPeriod(value: StatsPeriodKind) {
    if (period.value === value || (loading.value && !stats.value)) return;
    period.value = value;
}
</script>

<template>
    <div class="account-overview">
        <div class="account-toolbar">
            <div class="segmented" role="group" aria-label="Период личной статистики">
                <button v-for="item in statsPeriods" :key="item.value" type="button"
                    :aria-pressed="period === item.value" :disabled="loading && !stats"
                    @click="setPeriod(item.value)">
                    {{ item.label }}
                </button>
            </div>
            <div class="account-toolbar-meta">
                <span v-if="updatedLabel" class="meta">
                    Обновлено: <time :datetime="stats?.generatedAt">{{ updatedLabel }}</time>
                    ({{ stats?.period.timezone }})
                </span>
                <button type="button" class="tool-btn" :disabled="loading" @click="retry">
                    <Icon name="refresh-cw" :size="14" />
                    {{ loading ? 'Обновление' : 'Обновить' }}
                </button>
            </div>
        </div>

        <p v-if="stats" class="meta account-range">
            Период: {{ rangeLabel }}.
            {{ polling ? 'Автообновление раз в минуту при видимой вкладке.' : 'Автообновление приостановлено, пока вкладка скрыта.' }}
        </p>

        <div v-if="demoData" class="account-demo-note">
            <strong>Учебный режим</strong>
            <span>Показана синтетическая личная статистика текущего агента, она не смешивается с показателями узла.</span>
        </div>

        <n-alert v-if="error" type="error" title="Личная статистика не загружена">
            <div class="account-alert">
                <span>{{ error }}</span>
                <n-button size="small" :loading="loading" @click="retry">Повторить</n-button>
            </div>
        </n-alert>

        <div v-if="viewState === 'loading'" class="account-state" role="status">
            Загрузка личной статистики
        </div>

        <section v-if="viewState === 'empty' && stats" class="account-empty" aria-label="Нет данных">
            <h3>За выбранный период данных нет</h3>
            <p>
                Создайте исследование, загрузите файл или запустите задачу, чтобы увидеть личную статистику.
                Нулевые показатели не выдаются за реальные данные.
            </p>
            <small>{{ rangeLabel }}</small>
        </section>

        <section v-if="stats && hasActivity" class="account-section" aria-labelledby="account-metrics-title">
            <h3 id="account-metrics-title">Личные показатели за период</h3>
            <div class="account-metrics">
                <article class="account-card">
                    <h4>Исследования</h4>
                    <strong>{{ formatCount(stats.studies.created) }}</strong>
                    <small>Создано исследований</small>
                    <p>Объём сохранённых записей: <b>{{ formatBytes(stats.studies.recordBytes) }}</b></p>
                </article>
                <article class="account-card">
                    <h4>Файлы</h4>
                    <strong>{{ formatCount(stats.files.uploaded) }}</strong>
                    <small>Загружено файлов</small>
                    <p>Объём файлов: <b>{{ formatBytes(stats.files.bytes) }}</b></p>
                </article>
                <article class="account-card">
                    <h4>Запуски</h4>
                    <strong>{{ formatCount(stats.runs.total) }}</strong>
                    <small>Всего запусков</small>
                    <p>
                        Успешно: <b>{{ formatCount(stats.runs.succeeded) }}</b>;
                        с ошибкой: <b>{{ formatCount(stats.runs.failed) }}</b>
                    </p>
                </article>
                <article class="account-card">
                    <h4>Результаты</h4>
                    <strong>{{ formatCount(stats.reports.completed) }}</strong>
                    <small>Готовые результаты</small>
                </article>
                <article class="account-card">
                    <h4>Запросы к LLM</h4>
                    <strong>{{ formatCount(stats.llm.requests) }}</strong>
                    <small>Запросов за период</small>
                </article>
                <article class="account-card">
                    <h4>Токены</h4>
                    <strong>{{ formatCount(totalTokens) }}</strong>
                    <small>Всего токенов</small>
                    <p>
                        Входные: <b>{{ formatCount(stats.llm.inputTokens) }}</b>;
                        выходные: <b>{{ formatCount(stats.llm.outputTokens) }}</b>
                    </p>
                </article>
                <article class="account-card">
                    <h4>Оценка стоимости LLM</h4>
                    <strong>{{ stats.llm.estimatedCost ? formatMoney(stats.llm.estimatedCost) : 'Оценка недоступна' }}</strong>
                    <small>{{ costCaption(stats.llm.estimatedCost) }}</small>
                </article>
            </div>
        </section>

        <section v-if="stats && !hasActivity && attentionRows.length" class="account-empty" aria-label="Нет активности">
            <h3>Активности за период нет</h3>
            <p>Исследования, файлы, запуски и запросы LLM за выбранный период не зафиксированы.</p>
        </section>

        <section v-if="stats && activityData && !activityEmpty" class="account-section" aria-labelledby="account-charts-title">
            <h3 id="account-charts-title">Активность и расходы по дням</h3>
            <div class="account-chart-grid">
                <AccountChart title="Активность по дням"
                    description="Исследования, файлы, результаты и запуски в выбранном периоде."
                    :categories="activityData.categories" :series="activityData.series"
                    label="График активности по дням: исследования, файлы, результаты, успешные и неуспешные запуски" />
                <AccountChart title="Расход токенов по дням"
                    description="Входные и выходные токены LLM и число запросов. Стоимость показана общей оценкой выше."
                    :categories="tokenData!.categories" :series="tokenData!.series"
                    label="График расхода токенов LLM по дням: входные токены, выходные токены и запросы" />
            </div>
        </section>

        <section v-if="stats" class="account-section" aria-labelledby="account-errors-title">
            <div class="panel-heading">
                <h3 id="account-errors-title">Требует внимания</h3>
                <span v-if="attentionRows.length" class="count">{{ attentionRows.length }}</span>
            </div>
            <p v-if="!attentionRows.length" class="meta">
                Ошибок запусков и индексации за выбранный период нет.
            </p>
            <ul v-else class="account-errors">
                <li v-for="row in attentionRows" :key="row.item.id" class="account-error">
                    <div class="account-error-head">
                        <span class="status-pill archived">{{ errorKindLabel(row.item.kind) }}</span>
                        <strong>{{ row.item.title }}</strong>
                    </div>
                    <div class="meta account-error-meta">
                        <time :datetime="row.item.occurredAt">
                            {{ formatDateTime(row.item.occurredAt, stats.period.timezone) }}
                        </time>
                        <span class="identifier">{{ row.item.code }}</span>
                    </div>
                    <template v-if="row.target">
                        <button v-if="row.target.kind === 'material'" type="button" class="account-link"
                            @click="emit('material', row.target.ref)">
                            {{ row.target.label }}
                        </button>
                        <button v-else type="button" class="account-link"
                            @click="emit('research', row.target.id, row.target.runId)">
                            {{ row.target.label }}
                        </button>
                    </template>
                </li>
            </ul>
        </section>
    </div>
</template>
