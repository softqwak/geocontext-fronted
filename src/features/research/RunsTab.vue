<script setup lang="ts">
import { computed } from 'vue';
import type { ResearchReport, ResearchRun, ResearchStudy } from '../../api/research-model.ts';
import {
    answerStatusLabels, confidencePercent, runStateLabels, unfinishedRun,
} from '../../api/research-model.ts';
import { dateLabel } from '../../api/contract.ts';
import AgentChip from '../../shared/AgentChip.vue';
import Icon from '../../shared/Icon.vue';

const props = defineProps<{
    study: ResearchStudy;
    history: ResearchRun[];
    reports: ResearchReport[];
    activeRun?: ResearchRun;
    loading: boolean;
    error: string;
}>();
const emit = defineEmits<{
    reload: [];
    'open-report': [runId: string];
    'retry-run': [];
}>();

const reportByRun = computed(() => new Map(props.reports.map(report => [report.runId, report])));
const previousReport = computed(() => {
    const sorted = [...props.reports].sort((a, b) => b.createdAt.localeCompare(a.createdAt));
    return sorted[0];
});
function reportFor(run: ResearchRun) {
    return reportByRun.value.get(run.id);
}
function progressOf(run: ResearchRun) {
    if (run.progress) return run.progress;
    if (run.state === 'queued') return { step: 'В очереди', completed: 0, total: 4 };
    if (run.state === 'running') return { step: 'В работе', completed: 2, total: 4 };
    if (run.state === 'succeeded') return { step: 'Готово', completed: 4, total: 4 };
    return { step: 'Ошибка', completed: 2, total: 4 };
}
function reportToken(run: ResearchRun) {
    return run.id + ':' + run.version;
}
function previousRunToken(run: ResearchRun) {
    const previousId = run.previousSuccessfulRunId || previousReport.value?.runId;
    if (!previousId) return '';
    const previous = props.history.find(item => item.id === previousId);
    if (previous) return reportToken(previous);
    if (previousReport.value && previousReport.value.runId === previousId) {
        return previousReport.value.runId + (previousReport.value.run ? ':' + previousReport.value.run.version : '');
    }
    return previousId;
}
</script>

<template>
    <div class="runs-tab stack">
        <div v-if="activeRun" class="runs-active panel stack" role="status">
            <div class="panel-heading">
                <h3>Активный запуск {{ activeRun.number }}</h3>
                <span class="status-pill" :class="activeRun.state === 'failed' ? 'error' : activeRun.state === 'succeeded' ? 'success' : 'draft'">
                    {{ runStateLabels[activeRun.state] }}
                </span>
            </div>
            <p>Версия исследования {{ activeRun.researchVersion }}, {{ dateLabel(activeRun.createdAt) }}</p>
            <template v-if="unfinishedRun(activeRun)">
                <p>{{ progressOf(activeRun).step }}: {{ progressOf(activeRun).completed }} из {{ progressOf(activeRun).total }}</p>
                <progress max="4" :value="progressOf(activeRun).completed" aria-label="Ход активного запуска"></progress>
            </template>
            <div v-if="activeRun.state === 'failed'" class="launch-error" role="alert">
                <strong>{{ activeRun.failure ?? 'Запуск завершился с ошибкой.' }}</strong>
                <button type="button" class="small-btn small-btn--primary" @click="emit('retry-run')">
                    <Icon name="refresh-cw" :size="13" />Повторить запуск
                </button>
            </div>
        </div>

        <div class="panel-heading">
            <h2>История запусков</h2>
            <button type="button" class="small-btn" :disabled="loading" @click="emit('reload')">
                <Icon name="refresh-cw" :size="13" />Обновить
            </button>
        </div>
        <p v-if="loading" role="status">Загрузка истории запусков</p>
        <div v-else-if="error" class="runs-error" role="alert">
            {{ error }} <button type="button" class="small-btn" @click="emit('reload')">Повторить</button>
        </div>
        <div v-else-if="!history.length && !activeRun" class="runs-empty">
            <Icon name="history" :size="20" />
            <strong>Запусков ещё не было</strong>
            <p>Откройте вкладку «Запуск» и запустите исследование.</p>
        </div>
        <ol v-else class="runs-list">
            <li v-for="run in history" :key="run.id" class="run-card">
                <header class="run-card__head">
                    <div class="run-number">№ {{ run.number }}</div>
                    <div class="run-main">
                        <small>{{ dateLabel(run.createdAt) }} ({{ run.createdAt }})</small>
                    </div>
                    <span class="run-version">Версия исследования {{ run.researchVersion }}</span>
                    <span class="status-pill" :class="run.state === 'failed' ? 'error' : run.state === 'succeeded' ? 'success' : 'draft'">
                        {{ runStateLabels[run.state] }}
                    </span>
                    <button v-if="run.state === 'succeeded'" type="button" class="small-btn small-btn--primary"
                        @click="emit('open-report', reportToken(run))">
                        <Icon name="file-text" :size="13" />Результат
                    </button>
                </header>
                <div class="run-card__meta">
                    <span>Исполнитель:</span>
                    <AgentChip :agent="run.executor" :signature="run.signature" compact />
                    <span v-if="run.signature" class="run-signature">Подпись результата приложена</span>
                </div>

                <template v-if="run.state === 'succeeded'">
                    <div v-if="reportFor(run)" class="run-report-summary">
                        <p>Отвечено {{ reportFor(run)!.summary.answeredCount }} из {{ reportFor(run)!.summary.questionCount }},
                            средняя уверенность {{ confidencePercent(reportFor(run)!.summary.averageConfidence) }}%,
                            материалов-доказательств {{ reportFor(run)!.summary.evidenceCount }}.</p>
                        <ul class="result-questions">
                            <li v-for="(answer, index) in reportFor(run)!.answers" :key="answer.question.id + ':' + answer.question.version">
                                <span>Вопрос {{ index + 1 }}</span>
                                <span class="answer-status" :class="'answer-status--' + answer.status">{{ answerStatusLabels[answer.status] }}</span>
                                <span>{{ confidencePercent(answer.confidence) }}%</span>
                            </li>
                        </ul>
                    </div>
                    <p v-else class="pulse-empty">Результат формируется или недоступен в краткой сводке.</p>
                </template>
                <template v-else-if="run.state === 'failed'">
                    <div class="launch-error" role="alert">
                        <strong>Ошибка запуска</strong>
                        <span>{{ run.failure ?? 'Не удалось выполнить запуск.' }}</span>
                    </div>
                    <p v-if="previousRunToken(run)" class="run-previous-note">
                        Предыдущий результат остаётся доступен.
                        <button v-if="previousRunToken(run)" type="button" class="small-btn"
                            @click="emit('open-report', previousRunToken(run))">Открыть предыдущий результат</button>
                    </p>
                </template>
                <template v-else>
                    <p>{{ progressOf(run).step }}: {{ progressOf(run).completed }} из {{ progressOf(run).total }}</p>
                    <progress max="4" :value="progressOf(run).completed" aria-label="Ход запуска"></progress>
                </template>
            </li>
        </ol>
    </div>
</template>
