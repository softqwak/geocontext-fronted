<script setup lang="ts">
import { computed, ref, watch } from 'vue';
import type {
    AgentRef, DivergenceView, ReadinessIssue, ResearchReport, ResearchRun, ResearchStudy, StartRunOptions,
} from '../../api/research-model.ts';
import {
    answerStatusLabels, confidenceLabel, confidencePercent, confidenceTone, launchBlockReason, readinessIssues,
    runStateLabels, sameVersion, unfinishedRun, versionLabel,
} from '../../api/research-model.ts';
import { dateLabel } from '../../api/contract.ts';
import AuthorChip from './AuthorChip.vue';
import GeoMapView, { type MapLayer } from '../map/GeoMapView.vue';
import Icon from '../../shared/Icon.vue';

const props = defineProps<{
    study: ResearchStudy;
    agent: AgentRef;
    demo: boolean;
    history: ResearchRun[];
    activeRun?: ResearchRun;
    lastReport?: ResearchReport;
    lastSuccessfulRun?: ResearchRun;
    mapLayers: MapLayer[];
    mapActiveIds: string[];
    divergence?: DivergenceView | null;
    serverIssues?: ReadinessIssue[];
    saving: boolean;
    starting: boolean;
}>();
const emit = defineEmits<{
    start: [options: StartRunOptions];
    retry: [];
    'open-report': [runId: string];
    'jump-issue': [issue: ReadinessIssue];
    'expand-map': [];
    blocked: [reason: string];
}>();

const simulateFailure = ref(false);
const mapExpanded = ref(props.mapLayers.length > 0);

watch(() => props.mapLayers.length, length => {
    if (length > 0) mapExpanded.value = true;
});
watch(() => props.mapActiveIds.length, length => {
    if (length > 0) mapExpanded.value = true;
});

const blockedReason = computed(() => launchBlockReason(props.study));
const issues = computed<ReadinessIssue[]>(() => {
    if (blockedReason.value) return [];
    const merged = [...(props.serverIssues ?? []), ...readinessIssues(props.study)];
    const seen = new Set<string>();
    return merged.filter(issue => !seen.has(issue.id) && seen.add(issue.id));
});
const busy = computed(() => props.starting || unfinishedRun(props.activeRun));
const canStart = computed(() => !blockedReason.value && issues.value.length === 0 && !busy.value && !props.saving);
const materialsCount = computed(() => props.study.questions.reduce((sum, question) => sum + question.materials.length, 0));
const mapHint = 'Добавьте GeoJSON к вопросу, чтобы увидеть слой на карте';
const latestRun = computed(() => props.history[0]);
const activeProgress = computed(() => {
    const run = props.activeRun;
    if (!run) return 0;
    if (run.progress) return run.progress.completed;
    return run.state === 'queued' ? 0 : run.state === 'running' ? 2 : 4;
});
const divergenceWarning = computed(() => Boolean(props.divergence?.diverged)
    || (!!props.lastReport && !sameVersion(props.study.version, props.lastReport.researchVersion)));

function start() {
    if (!canStart.value) return;
    const options: StartRunOptions = {};
    if (props.demo) {
        options.simulateFailure = simulateFailure.value;
        simulateFailure.value = false;
    }
    emit('start', options);
}
function jump(issue: ReadinessIssue) {
    emit('jump-issue', issue);
}
</script>

<template>
    <aside class="research-pulse" aria-label="Правый пульт исследования">
        <section class="pulse-section pulse-launch" aria-labelledby="pulse-launch-title">
            <h2 id="pulse-launch-title">Запуск</h2>
            <div class="executor-line">
                <AuthorChip :agent="agent" compact />
                <small>Текущий агент сеанса</small>
            </div>
            <dl class="pulse-summary">
                <div><dt>Вопросов</dt><dd>{{ study.questions.length }}</dd></div>
                <div><dt>Материалов</dt><dd>{{ materialsCount }}</dd></div>
                <div><dt>Версия</dt><dd>{{ versionLabel(study.version) }}</dd></div>
            </dl>

            <div v-if="blockedReason" class="launch-blocked" role="alert">
                <Icon name="circle-alert" :size="15" />
                <span>{{ blockedReason }}</span>
            </div>
            <template v-else>
                <div v-if="issues.length" class="readiness-list" aria-label="Чек-лист готовности">
                    <strong>Для запуска нужно исправить:</strong>
                    <button v-for="issue in issues" :key="issue.id" type="button" class="readiness-issue"
                        @click="jump(issue)">
                        <Icon name="circle-alert" :size="13" />{{ issue.label }}
                    </button>
                </div>
                <div v-else class="readiness-ok" role="status">
                    <Icon name="circle-check" :size="15" />
                    <span>Готово к запуску</span>
                </div>
            </template>

            <template v-if="activeRun">
                <div class="active-run" role="status">
                    <div class="panel-heading">
                        <strong>Запуск {{ activeRun.number }}</strong>
                        <span class="status-pill" :class="activeRun.state === 'failed' ? 'error' : activeRun.state === 'succeeded' ? 'success' : 'draft'">
                            {{ runStateLabels[activeRun.state] }}
                        </span>
                    </div>
                    <p v-if="activeRun.progress">{{ activeRun.progress.step }}: {{ activeRun.progress.completed }} из {{ activeRun.progress.total }}</p>
                    <progress v-if="unfinishedRun(activeRun)" aria-label="Ход запуска" max="4" :value="activeProgress"></progress>
                    <div v-if="activeRun.state === 'failed'" class="launch-error" role="alert">
                        <strong>Запуск завершился с ошибкой</strong>
                        <span>{{ activeRun.failure ?? 'Не удалось выполнить запуск.' }}</span>
                        <button type="button" class="small-btn small-btn--primary" @click="emit('retry')">
                            <Icon name="refresh-cw" :size="13" />Повторить запуск
                        </button>
                    </div>
                </div>
            </template>
            <template v-else>
                <label v-if="demo && !busy" class="demo-check">
                    <input v-model="simulateFailure" type="checkbox" /> Имитировать сбой следующего запуска
                </label>
                <button type="button" class="launch-button" :disabled="!canStart"
                    :title="blockedReason || (issues.length ? 'Исправьте замечания чек-листа' : saving ? 'Дождитесь сохранения' : 'Запустить исследование')"
                    @click="start">
                    <Icon name="play" :size="15" />
                    {{ starting || saving ? 'Подготовка...' : 'Запустить исследование' }}
                </button>
            </template>
        </section>

        <section class="pulse-section pulse-map" aria-labelledby="pulse-map-title">
            <div class="pulse-section__head">
                <button type="button" class="section-toggle" :aria-expanded="mapExpanded"
                    @click="mapExpanded = !mapExpanded">
                    <Icon :name="mapExpanded ? 'chevron-down' : 'chevron-right'" :size="14" />
                    <h2 id="pulse-map-title">Карта</h2>
                    <span class="count">{{ mapLayers.length }}</span>
                </button>
                <button v-if="mapLayers.length" type="button" class="small-btn"
                    @click="emit('expand-map')">Развернуть</button>
            </div>
            <template v-if="mapExpanded">
                <GeoMapView v-if="mapLayers.length" :layers="mapLayers" :active-ids="mapActiveIds"
                    mode="compact" />
                <p v-else class="pulse-empty">{{ mapHint }}</p>
            </template>
            <p v-else-if="!mapLayers.length" class="pulse-empty">{{ mapHint }}</p>
        </section>

        <section class="pulse-section pulse-result" aria-labelledby="pulse-result-title">
            <h2 id="pulse-result-title">Последний результат</h2>
            <template v-if="latestRun?.state === 'failed' && !unfinishedRun(activeRun)">
                <div class="launch-error" role="alert">
                    <strong>Последний запуск завершился ошибкой</strong>
                    <span>{{ latestRun.failure ?? 'Не удалось выполнить запуск.' }}</span>
                    <small>Версия исследования {{ latestRun.researchVersion }}, {{ dateLabel(latestRun.createdAt) }}</small>
                </div>
                <button v-if="lastReport" type="button" class="small-btn"
                    @click="emit('open-report', lastReport.runId + ':' + lastReport.version)">
                    <Icon name="circle-check" :size="13" />Предыдущий результат
                </button>
                <p v-else class="pulse-empty">Успешных результатов пока нет.</p>
            </template>
            <template v-else-if="lastReport">
                <div class="last-report">
                    <div class="panel-heading">
                        <span class="status-pill success"><Icon name="circle-check" :size="12" />Готово</span>
                        <small>Запуск {{ lastReport.runNumber || 'по снимку' }}, версия {{ lastReport.researchVersion }}</small>
                    </div>
                    <small>{{ dateLabel(lastReport.createdAt) }}</small>
                    <dl class="result-summary">
                        <div><dt>Отвечено</dt><dd>{{ lastReport.summary.answeredCount }} из {{ lastReport.summary.questionCount }}</dd></div>
                        <div><dt>Средняя уверенность</dt><dd>{{ confidencePercent(lastReport.summary.averageConfidence) }}%</dd></div>
                    </dl>
                    <ul class="result-questions">
                        <li v-for="(answer, index) in lastReport.answers" :key="answer.question.id + ':' + answer.question.version">
                            <span>Вопрос {{ index + 1 }}</span>
                            <span class="answer-status" :class="'answer-status--' + answer.status">{{ answerStatusLabels[answer.status] }}</span>
                            <span :class="'confidence confidence--' + confidenceTone(answer.confidence)">{{ confidencePercent(answer.confidence) }}%, {{ confidenceLabel(answer.confidence) }}</span>
                        </li>
                    </ul>
                    <div v-if="divergenceWarning" class="version-warning" role="status">
                        <Icon name="circle-alert" :size="14" />
                        <div>
                            <strong>Настройка изменена после запуска</strong>
                            <p v-for="change in divergence?.changes ?? []" :key="change.code + (change.question?.id ?? '')">
                                {{ change.message }}
                            </p>
                            <p>Проверьте утверждение: возможно, требуется его обновить.</p>
                        </div>
                    </div>
                    <button type="button" class="small-btn small-btn--primary"
                        @click="emit('open-report', lastReport.runId + ':' + lastReport.version)">
                        <Icon name="search" :size="13" />Проверить ответ
                    </button>
                </div>
            </template>
            <template v-else-if="latestRun">
                <p class="pulse-empty">Последний запуск: {{ runStateLabels[latestRun.state] }} (№ {{ latestRun.number }}, версия {{ latestRun.researchVersion }}, {{ dateLabel(latestRun.createdAt) }}).</p>
            </template>
            <p v-else class="pulse-empty">Запусков ещё не было.</p>
        </section>
    </aside>
</template>
