<script setup lang="ts">
import { computed, onMounted, ref, watch } from 'vue';
import { ApiError } from '../../api/api.ts';
import { dateLabel } from '../../api/contract.ts';
import {
    agentFromDid, agentOf, answerStatusLabels, confidenceLabel, confidencePercent, confidenceTone,
    type MaterialVersion, type ReportAnswer, type ReportEvidence, type ResearchApi, type ResearchReport,
} from '../../api/research-model.ts';
import AuthorChip from './AuthorChip.vue';
import MaterialPreviewModal from './MaterialPreviewModal.vue';
import Icon from '../../shared/Icon.vue';

const props = defineProps<{ api: ResearchApi; researchId: string; runId: string }>();
const emit = defineEmits<{ expired: [] }>();

const report = ref<ResearchReport>();
const loading = ref(true);
const error = ref('');
const activeQuestionId = ref('');
const exportBusy = ref(false);
const exportError = ref('');
const openingId = ref('');
const sourceError = ref('');
const previewShow = ref(false);
const previewMaterial = ref<MaterialVersion>();
let request = 0;

const summary = computed(() => report.value?.summary);

async function load() {
    const seq = ++request;
    loading.value = true;
    error.value = '';
    try {
        const result = await props.api.report(props.runId);
        if (seq !== request) return;
        report.value = result;
        activeQuestionId.value = result.answers[0]?.question.id ?? '';
    } catch (e) {
        if (seq !== request) return;
        if (e instanceof ApiError && e.status === 401) emit('expired');
        else if (e instanceof ApiError && e.status === 404) error.value = 'Отчёт не найден или доступ к нему потерян.';
        else if (e instanceof ApiError && e.status === 409) error.value = 'Отчёт ещё не готов или запуск завершился ошибкой.';
        else error.value = 'Не удалось загрузить отчёт.';
    } finally {
        if (seq === request) loading.value = false;
    }
}
watch(() => [props.researchId, props.runId] as const, () => { void load(); });
onMounted(load);

function signatureFor(_answer: ReportAnswer, _did: string) {
    return undefined;
}
function scrollToAnswer(questionId: string) {
    activeQuestionId.value = questionId;
    document.getElementById('answer-' + props.runId + '-' + questionId)?.scrollIntoView({ behavior: 'smooth', block: 'start' });
}
async function download(format: 'json' | 'geojson') {
    if (!report.value || exportBusy.value) return;
    exportBusy.value = true;
    exportError.value = '';
    try {
        const data = await props.api.exportReport(report.value.runId, format);
        const type = format === 'json' ? 'application/json' : 'application/geo+json';
        const link = document.createElement('a');
        link.href = URL.createObjectURL(new Blob([JSON.stringify(data, null, 2)], { type }));
        link.download = 'report-' + report.value.runId + '.' + format;
        link.click();
        setTimeout(() => URL.revokeObjectURL(link.href), 30000);
    } catch (e) {
        if (e instanceof ApiError && e.status === 401) emit('expired');
        else exportError.value = 'Выгрузка не удалась. Повторите попытку.';
    } finally {
        exportBusy.value = false;
    }
}
async function openEvidence(evidence: ReportEvidence) {
    if (openingId.value) return;
    openingId.value = evidence.material.id + ':' + evidence.material.version;
    sourceError.value = '';
    try {
        const material = await props.api.material({
            id: evidence.material.id,
            version: evidence.material.version,
        });
        previewMaterial.value = material;
        previewShow.value = true;
    } catch (e) {
        if (e instanceof ApiError && e.status === 401) emit('expired');
        else sourceError.value = 'Источник недоступен.';
    } finally {
        openingId.value = '';
    }
}
function evidenceMaterialLabel(evidence: ReportEvidence) {
    return evidence.materialTitle + ', редакция ' + evidence.material.version;
}
function evidenceKey(evidence: ReportEvidence) {
    return evidence.material.id + ':' + evidence.material.version;
}
function agentFromDidEvidence(evidence: ReportEvidence) {
    return agentFromDid(evidence.materialAuthorDid, evidence.materialAuthors[0]?.name);
}
</script>

<template>
    <div class="research-report">
        <div class="research-report__inner">
            <p v-if="loading" class="editor-state" role="status">Загрузка отчёта</p>
            <div v-else-if="error" class="editor-state editor-state--error" role="alert">
                <Icon name="circle-alert" :size="20" />
                <strong>Отчёт недоступен</strong>
                <p>{{ error }}</p>
                <button type="button" class="small-btn" @click="load">Повторить</button>
            </div>
            <template v-else-if="report">
                <header class="report-header">
                    <div class="report-header__title">
                        <h1>{{ report.researchTitle || 'Без названия' }}</h1>
                        <div class="report-header__meta">
                            <span class="status-pill success"><Icon name="circle-check" :size="12" />Отчёт готов</span>
                            <span>Запуск № {{ report.runNumber || report.runId.slice(0, 8) }}</span>
                            <span>Версия исследования {{ report.researchVersion }}</span>
                            <span>{{ dateLabel(report.createdAt) }}</span>
                        </div>
                    </div>
                    <div class="report-header__actions">
                        <button type="button" class="small-btn" :disabled="exportBusy" @click="download('json')">
                            <Icon name="upload" :size="13" />Скачать JSON
                        </button>
                        <button type="button" class="small-btn" :disabled="exportBusy" @click="download('geojson')">
                            <Icon name="map" :size="13" />Скачать GeoJSON
                        </button>
                    </div>
                    <small v-if="exportError" class="report-export-error" role="alert">{{ exportError }}</small>
                    <div class="report-header__attribution">
                        <div>
                            <span class="meta-label">Исполнитель</span>
                            <AuthorChip :agent="report.executor" :signature="report.signature" compact />
                        </div>
                        <div>
                            <span class="meta-label">Авторы исследования</span>
                            <AuthorChip v-for="item in report.researchAuthors" :key="item.did"
                                :agent="agentOf(item)" :role="item.role" compact />
                        </div>
                    </div>
                    <small v-if="report.etag">ETag отчёта: <code class="identifier">{{ report.etag }}</code></small>
                    <dl v-if="summary" class="report-summary">
                        <div><dt>Вопросов</dt><dd>{{ summary.questionCount }}</dd></div>
                        <div><dt>Отвечено</dt><dd>{{ summary.answeredCount }}</dd></div>
                        <div><dt>Средняя уверенность</dt><dd>{{ confidencePercent(summary.averageConfidence) }}%</dd></div>
                        <div><dt>Доказательств</dt><dd>{{ summary.evidenceCount }}</dd></div>
                    </dl>
                </header>

                <div class="report-layout">
                    <aside class="report-nav" aria-label="Вопросы отчёта">
                        <strong>Вопросы</strong>
                        <button v-for="(answer, index) in report.answers" :key="answer.question.id + ':' + answer.question.version"
                            type="button" class="report-nav__item"
                            :class="{ active: activeQuestionId === answer.question.id }"
                            :aria-current="activeQuestionId === answer.question.id ? 'true' : undefined"
                            @click="scrollToAnswer(answer.question.id)">
                            <span class="report-nav__number">{{ index + 1 }}</span>
                            <span class="report-nav__text">{{ answer.questionText }}</span>
                            <span class="answer-status" :class="'answer-status--' + answer.status">{{ answerStatusLabels[answer.status] }}</span>
                            <span class="confidence" :class="'confidence--' + confidenceTone(answer.confidence)">{{ confidencePercent(answer.confidence) }}%</span>
                        </button>
                    </aside>

                    <div class="report-answers">
                        <article v-for="(answer, index) in report.answers"
                            :key="answer.question.id + ':' + answer.question.version"
                            :id="'answer-' + report.runId + '-' + answer.question.id" class="answer-card"
                            :class="{
                                'answer-card--low': answer.confidence < 0.45,
                                'answer-card--empty': answer.status === 'no_answer' || answer.status === 'insufficient_data' || answer.status === 'failed',
                            }">
                            <header class="answer-card__head">
                                <span class="answer-number">Вопрос {{ index + 1 }}</span>
                                <span class="answer-status" :class="'answer-status--' + answer.status">
                                    {{ answerStatusLabels[answer.status] }}
                                </span>
                            </header>
                            <h2>{{ answer.questionText || 'Вопрос без текста' }}</h2>
                            <small>Версия вопроса {{ answer.question.version }}, позиция {{ answer.position + 1 }}</small>
                            <div class="answer-authors">
                                <AuthorChip v-for="item in answer.authors" :key="item.did" :agent="agentOf(item)"
                                    :role="item.role" :signature="signatureFor(answer, item.did)" compact />
                                <small v-if="!answer.authors.length">Авторы вопроса не указаны</small>
                            </div>
                            <div class="answer-confidence" :class="'confidence--' + confidenceTone(answer.confidence)">
                                <div class="answer-confidence__head">
                                    <strong>Уверенность: {{ confidencePercent(answer.confidence) }}%, {{ confidenceLabel(answer.confidence) }}</strong>
                                    <Icon v-if="confidenceTone(answer.confidence) === 'low'" name="circle-alert" :size="14" />
                                </div>
                                <progress max="100" :value="confidencePercent(answer.confidence)" :aria-label="'Уверенность ' + confidencePercent(answer.confidence) + '%'"></progress>
                                <p>{{ answer.confidenceExplanation }}</p>
                            </div>
                            <div class="answer-text">
                                <p v-if="answer.status === 'no_answer' || answer.status === 'insufficient_data' || answer.status === 'failed'" class="answer-empty-note">
                                    <Icon name="circle-alert" :size="14" />Содержательный ответ не получен ({{ answer.status }}).
                                </p>
                                <p>{{ answer.answer || 'Ответ не сформирован.' }}</p>
                            </div>
                            <section class="answer-evidence" aria-label="Доказательства">
                                <h3>Доказательства: {{ answer.evidence.length }}</h3>
                                <p v-if="!answer.evidence.length" class="answer-empty-note">Доказательства отсутствуют.</p>
                                <article v-for="evidence in answer.evidence" :key="evidenceKey(evidence)" class="evidence-card">
                                    <blockquote>{{ evidence.fragment }}</blockquote>
                                    <div class="evidence-meta">
                                        <span class="evidence-material">
                                            <Icon :name="evidence.materialKind === 'geojson' ? 'map' : 'file-text'" :size="14" />
                                            {{ evidenceMaterialLabel(evidence) }}
                                        </span>
                                        <AuthorChip :agent="agentFromDidEvidence(evidence)" :signature="evidence.materialSignature" compact />
                                        <span v-if="!evidence.materialSignature.verified" class="status-pill error">Подпись не проверена</span>
                                        <button type="button" class="small-btn" :disabled="openingId === evidenceKey(evidence)"
                                            @click="openEvidence(evidence)">
                                            {{ openingId === evidenceKey(evidence) ? 'Открытие...' : 'Открыть источник' }}
                                        </button>
                                    </div>
                                </article>
                                <small v-if="sourceError" role="alert">{{ sourceError }}</small>
                            </section>
                        </article>
                    </div>
                </div>
            </template>
        </div>
        <MaterialPreviewModal v-model:show="previewShow" :api="api" :material="previewMaterial" />
    </div>
</template>
