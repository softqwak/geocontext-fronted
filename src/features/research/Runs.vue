<script setup lang="ts">
import { computed, watch, nextTick, onMounted, onUnmounted, ref, shallowRef } from 'vue';

import { NAlert, NButton, NTag, NModal } from 'naive-ui';
import { ApiError, type GeoContextApi } from '../../api/api.ts';
import { dateLabel, finished, states, type ReportDefinition, type Run, type RunSummary, type VersionRef } from '../../api/contract.ts';
import SchemaReport from './schema/SchemaReport.vue';
import Source from '../evidence/Source.vue';

const props = defineProps<{ api: GeoContextApi; demo: boolean; study?: VersionRef; active: boolean; disabled: boolean; uid: number; run?: string }>();
const emit = defineEmits<{ expired: []; lock: [value: boolean]; refresh: []; report: [id: string]; event: [text: string, error: boolean] }>();

const history = shallowRef<RunSummary[]>([]);
const current = shallowRef<Run>();
const report = shallowRef<ReportDefinition>();
const dialog = ref(false);
const waiting = computed(() => current.value?.state === 'awaiting_confirmation');
watch([waiting, () => props.active], ([pending, active]) => { dialog.value = pending && active; });
const accepted = ref<string[]>([]);
const simulate = ref(false);
const busy = ref(true);
const error = ref('');
const reportError = ref(false);
let timer: ReturnType<typeof setTimeout>;
let disposed = false;
let request = 0;
let retry: () => void;

async function show(id: string, scroll = true) {
    const seq = ++request;
    reportError.value = false;
    try {
        const result = await props.api.report(id);
        if (seq !== request || disposed) return;
        report.value = result;
        await nextTick();
        if (scroll) document.getElementById('report-' + props.uid)?.scrollIntoView();
    } catch (e) {
        if (e instanceof ApiError && e.status === 401) emit('expired');
        else if (seq === request) reportError.value = true;
    }
}

async function perform(action: () => Promise<void>) {
    if (disposed) return;
    busy.value = true;
    error.value = '';
    try { await action(); }
    catch (e) {
        if (e instanceof ApiError && e.status === 401) emit('expired');
        else if (e instanceof ApiError && e.status === 409) {
            error.value = 'Версия или состояние запуска изменились. Обновите исследование.';
            retry = () => location.reload();
        } else {
            error.value = 'Не удалось получить состояние запуска.';
            retry = () => perform(action);
        }
        dialog.value = false;
    } finally { busy.value = false; }
}

async function track(run: Run) {
    if (disposed) return;
    current.value = run;
    history.value = [run, ...history.value.filter(r => r.id !== run.id)];
    emit('lock', !finished(run.state));
    emit('event', states[run.state], run.state === 'failed');
    if (finished(run.state)) {
        if (run.state === 'succeeded') await show(run.id);
        else if (run.failure?.code === 'conflict') emit('refresh');
    } else if (run.state !== 'awaiting_confirmation') {
        timer = setTimeout(() => perform(async () => track(await props.api.status(run.id))), 650);
    }
}

const unavailable = computed(() => props.disabled || !props.study || busy.value || !!error.value || (!!current.value && !finished(current.value.state)));
watch(error, text => { if (text) emit('event', text, true); });
defineExpose({ start, unavailable, history, show });
function start() {
    if (unavailable.value) return;
    const study = props.study!;
    const key = crypto.randomUUID();
    const fail = simulate.value;
    simulate.value = false;
    accepted.value = [];
    emit('lock', true);
    void perform(async () => track(await props.api.start(study, key, fail)));
}
function confirmSources() {
    const run = current.value!;
    const refs = run.suggestedSources.filter(s => accepted.value.includes(s.id));
    void perform(async () => {
        const result = await props.api.decide(run.id, refs);
        if (refs.length) emit('refresh');
        await track(result);
        dialog.value = false;
    });
}

onMounted(() => perform(async () => {
    if (!props.study) return;
    const runs = await props.api.history(props.study.id);
    history.value = runs;
    const success = runs.filter(r => r.state === 'succeeded');
    const chosen = success.find(r => r.id === props.run);
    if (success.length) void show((chosen ?? success[0]).id, !!chosen);
    if (runs[0]?.state === 'failed') current.value = await props.api.status(runs[0].id);
    if (runs.length && !finished(runs[0].state)) {
        emit('lock', true);
        await track(await props.api.status(runs[0].id));
    }
}));
onUnmounted(() => { disposed = true; clearTimeout(timer); });
</script>

<template>
    <section :id="'launch-' + uid" class="panel stack">
        <div class="panel-heading">
            <h2>Запуск</h2>
            <n-button type="primary" :disabled="unavailable"
                @click="start">Запустить исследование</n-button>
        </div>
        <small v-if="disabled || !study">Заполните обязательные поля и дождитесь сохранения.</small>
        <label v-if="demo && (!current || finished(current.state))">
            <input v-model="simulate" type="checkbox" /> Имитировать сбой следующего запуска
        </label>
        <n-alert v-if="error" type="error">{{ error }} <n-button @click="retry">Повторить</n-button></n-alert>
        <template v-if="current">
            <div role="status" class="actions">
                <n-tag :type="current.state === 'failed' ? 'error' : 'success'">{{ states[current.state] }}</n-tag>
                <small>Исследование, версия {{ current.research.version }}, {{ dateLabel(current.createdAt) }}</small>
            </div>
            <progress v-if="!finished(current.state)" aria-label="Ход запуска" max="4"
                :value="current.state === 'queued' ? 0 : current.state === 'searching' ? 1 : current.state === 'awaiting_confirmation' ? 2 : 3"
                style="width: 100%; accent-color: var(--green)" />
            <n-alert v-if="current.state === 'failed'" type="error">
                {{ current.failure?.code === 'conflict' ? 'Версия изменилась в другой вкладке.' : 'Запуск завершился с ошибкой.' }}
                {{ report ? 'Предыдущий результат доступен ниже.' : '' }}
            </n-alert>
            <n-button v-if="waiting" @click="dialog = true">Выбрать источники</n-button>
            <n-modal v-model:show="dialog" preset="card" title="Выбор источников" style="width:min(720px,94vw)">
                <div class="selected stack picker sources">
                <strong>Рекомендации из библиотеки</strong>
                <small>Отмеченные версии останутся в материалах исследования. Раскройте источник для проверки.</small>
                <div v-for="s in current.suggestedSources" :key="s.id + ':' + s.version" class="actions">
                    <label><input v-model="accepted" type="checkbox" :value="s.id" /> Включить</label>
                    <Source :api="api" :source="s" />
                </div>
                <div><n-button type="primary" :disabled="busy || !!error" @click="confirmSources">
                    {{ accepted.length ? 'Подтвердить выбор: ' + accepted.length : 'Отклонить все и продолжить' }}
                </n-button></div>
                </div>
            </n-modal>
        </template>
    </section>
    <section :id="'history-' + uid" class="panel stack">
        <h2>История запусков</h2>
        <small v-if="!history.length">Запусков пока нет</small>
        <div v-for="(r, i) in history" :key="r.id" class="actions">
            <strong>№ {{ history.length - i }}</strong>
            <span>{{ dateLabel(r.createdAt) }}</span>
            <span>{{ states[r.state] }}</span>
            <n-button v-if="r.state === 'succeeded'" size="small" secondary @click="show(r.id)">
                {{ report?.runId === r.id ? 'К результату' : 'Открыть результат' }}
            </n-button>
        </div>
    </section>
    <section :id="'report-' + uid" class="panel stack">
        <h2>Результат запуска</h2>
        <n-alert v-if="reportError" type="error">Результат недоступен. Повторите выбор в истории.</n-alert>
        <template v-if="report">
            <n-button @click="emit('report', report.runId)">Результат в отдельной вкладке</n-button>
            <small>Запуск № {{ history.length - history.findIndex(r => r.id === report?.runId) }}</small>
            <SchemaReport :key="report.runId" :report="report" :api="api" />
        </template>
        <small v-else>Здесь появится результат успешного запуска.</small>
    </section>
</template>
