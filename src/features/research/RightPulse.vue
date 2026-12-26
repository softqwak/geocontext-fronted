<script setup lang="ts">
import { computed, ref } from 'vue';
import type {
    AgentRef, DivergenceView, ReadinessIssue, ResearchReport, ResearchRun, ResearchStudy, StartRunOptions,
} from '../../api/research-model.ts';
import {
    answerStatusLabels, confidenceLabel, confidencePercent, confidenceTone, launchBlockReason, readinessIssues,
    runStateLabels, sameVersion, unfinishedRun, versionLabel,
} from '../../api/research-model.ts';
import { dateLabel } from '../../api/contract.ts';
import AgentChip from '../../shared/AgentChip.vue';
import ConfirmDialog from '../../shared/ConfirmDialog.vue';
import Icon from '../../shared/Icon.vue';

const props = defineProps<{
    study: ResearchStudy;
    agent: AgentRef;
    demo: boolean;
    history: ResearchRun[];
    activeRun?: ResearchRun;
    lastReport?: ResearchReport;
    lastSuccessfulRun?: ResearchRun;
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
    blocked: [reason: string];
}>();

const simulateFailure = ref(false);
const confirmOpen = ref(false);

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
const latestRun = computed(() => props.history[0]);
const lastResultToken = computed(() => props.lastSuccessfulRun
    ? props.lastSuccessfulRun.id + ':' + props.lastSuccessfulRun.version
    : props.lastReport?.runId ?? '');
const activeProgress = computed(() => {
    const run = props.activeRun;
    if (!run) return 0;
    if (run.progress) return run.progress.completed;
    return run.state === 'queued' ? 0 : run.state === 'running' ? 2 : 4;
});
const divergenceWarning = computed(() => Boolean(props.divergence?.diverged)
    || (!!props.lastReport && !sameVersion(props.study.version, props.lastReport.researchVersion)));

function askStart() {
    if (!canStart.value) return;
    confirmOpen.value = true;
}
function confirmStart() {
    confirmOpen.value = false;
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
    <aside class="research-pulse launch-page" aria-label="Запуск исследования">
        <section class="pulse-section pulse-launch" aria-labelledby="pulse-launch-title">
            <div class="panel-heading">
                <div>
                    <h2 id="pulse-launch-title">Запуск исследования</h2>
                    <small>Проверьте готовность и запустите. Результат откроется отдельно, история останется во вкладке «История».</small>
                </div>
            </div>
            <div class="executor-line">
                <AgentChip :agent="agent" compact />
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
                    @click="askStart">
                    <Icon name="play" :size="15" />
                    {{ starting || saving ? 'Подготовка...' : 'Запустить исследование' }}
                </button>
            </template>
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
                    @click="emit('open-report', lastResultToken)">
                    <Icon name="file-text" :size="13" />Предыдущий результат
                </button>
                <p v-else class="pulse-empty">Успешных результатов пока нет.</p>
            </template>
            <template v-else-if="lastReport">
                <div class="last-report">
                    <div class="panel-heading">
                        <span class="status-pill success"><Icon name="circle-check" :size="12" />Готово</span>
                        <small>Запуск {{ lastReport.runNumber || 'по снимку' }}, версия {{ lastReport.researchVersion }}, {{ dateLabel(lastReport.createdAt) }}</small>
                    </div>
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
                            <p>Проверьте результат: возможно, стоит обновить утверждение.</p>
                        </div>
                    </div>
                    <button type="button" class="small-btn small-btn--primary"
                        @click="emit('open-report', lastResultToken)">
                        <Icon name="file-text" :size="13" />Результат
                    </button>
                </div>
            </template>
            <template v-else-if="latestRun">
                <p class="pulse-empty">Последний запуск: {{ runStateLabels[latestRun.state] }} (№ {{ latestRun.number }}, версия {{ latestRun.researchVersion }}, {{ dateLabel(latestRun.createdAt) }}).</p>
            </template>
            <p v-else class="pulse-empty">Запусков ещё не было.</p>
        </section>

        <ConfirmDialog :show="confirmOpen" title="Запустить исследование?" confirm-label="Да, запустить"
            :busy="starting" @update:show="confirmOpen = $event" @confirm="confirmStart">
            <p>
                Будет запущено исследование «{{ study.title || 'Без названия' }}»:
                вопросов {{ study.questions.length }}, материалов {{ materialsCount }}, версия {{ versionLabel(study.version) }}.
            </p>
            <p v-if="demo && simulateFailure" class="version-warning">
                <Icon name="circle-alert" :size="14" />
                Следующий запуск завершится имитацией сбоя.
            </p>
            <p class="policy-note">После запуска откроется результат, а история запусков сохранится в исследовании.</p>
        </ConfirmDialog>
    </aside>
</template>
