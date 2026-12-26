<script setup lang="ts">
import { computed, ref } from 'vue';
import { NAlert, NModal, NPopover } from 'naive-ui';
import { ApiError } from '../../api/api.ts';
import { dateLabel } from '../../api/contract.ts';
import {
    agentOf, canDerive, canSupplement, cloneStudy, questionReady, runStateLabels,
    type ResearchApi, type ResearchRun, type ResearchStudy, type StudyInput,
} from '../../api/research-model.ts';
import AgentChip from '../../shared/AgentChip.vue';
import ConfirmDialog from '../../shared/ConfirmDialog.vue';
import Icon from '../../shared/Icon.vue';
import { useRememberedRef, useRememberedScroll } from '../../shared/page-state.ts';

const props = defineProps<{
    api: ResearchApi;
    list: ResearchStudy[];
    selected?: string;
    reload: () => Promise<void>;
    editable: (id: string) => boolean;
}>();
const emit = defineEmits<{
    expired: [];
    select: [study: ResearchStudy];
    removed: [id: string];
    open: [id: string];
    event: [text: string];
}>();

const query = useRememberedRef('research-catalog.query', '');
const filter = useRememberedRef<'all' | 'favorite' | 'archive'>('research-catalog.filter', 'all');
const status = useRememberedRef('research-catalog.status', '');
const catalogEl = ref<HTMLElement>();
useRememberedScroll('research-catalog', catalogEl);
const tour = ref(false);
const error = ref('');
const busyId = ref('');
const renamingId = ref('');
const renameValue = ref('');
const historyStudy = ref<ResearchStudy>();
const historyRuns = ref<ResearchRun[]>([]);
const historyLoading = ref(false);
const historyError = ref('');
const deleteTarget = ref<ResearchStudy>();
const archiveTarget = ref<ResearchStudy>();

const shown = computed(() => props.list
    .filter(study => filter.value === 'archive' ? study.archived
        : filter.value === 'favorite' ? !study.archived && study.favorite
        : !study.archived)
    .filter(study => !status.value
        || (status.value === 'report' && !!study.latestSuccessfulRunId)
        || (status.value === 'draft' && !study.latestSuccessfulRunId))
    .filter(study => {
        const needle = query.value.trim().toLowerCase();
        if (!needle) return true;
        return study.title.toLowerCase().includes(needle)
            || study.questions.some(question => question.text.toLowerCase().includes(needle))
            || study.authors.some(author => (author.name || '').toLowerCase().includes(needle));
    })
    .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt)));

const title = computed(() => filter.value === 'favorite' ? 'Избранное' : filter.value === 'archive' ? 'Архив' : 'Исследования');
const scopeCounts = computed(() => ({
    all: props.list.filter(study => !study.archived).length,
    favorite: props.list.filter(study => !study.archived && study.favorite).length,
    archive: props.list.filter(study => study.archived).length,
}));
const activeStudies = computed(() => props.list.filter(study => !study.archived));
const withResult = computed(() => activeStudies.value.filter(study => !!study.latestSuccessfulRunId).length);
const materialCount = computed(() => activeStudies.value.reduce((sum, study) =>
    sum + study.questions.reduce((inner, question) => inner + question.materials.length, 0), 0));
const questionCount = computed(() => activeStudies.value.reduce((sum, study) => sum + study.questions.length, 0));
const readyQuestionCount = computed(() => activeStudies.value.reduce((sum, study) =>
    sum + study.questions.filter(questionReady).length, 0));
const attentionStudies = computed(() => activeStudies.value
    .filter(study => !study.latestSuccessfulRunId
        && !(study.questions.length > 0 && study.questions.every(questionReady)))
    .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))
    .slice(0, 3));
defineExpose({ filter, query });

function statusLabel(study: ResearchStudy) {
    if (study.archived) return 'Архив';
    if (study.latestSuccessfulRunId) return 'Есть результат';
    return study.status === 'draft' ? 'Черновик' : 'Без результата';
}

function plural(count: number, one: string, few: string, many: string) {
    const tail = count % 100;
    if (tail >= 11 && tail <= 14) return many;
    const last = count % 10;
    if (last === 1) return one;
    if (last >= 2 && last <= 4) return few;
    return many;
}

function studyFacts(study: ResearchStudy) {
    const questions = study.questions.length;
    const materials = study.questions.reduce((sum, question) => sum + question.materials.length, 0);
    return `${questions} ${plural(questions, 'вопрос', 'вопроса', 'вопросов')}, ${materials} ${plural(materials, 'материал', 'материала', 'материалов')}`;
}

function primaryAgent(study: ResearchStudy) {
    const author = study.authors[0];
    return author ? agentOf(author) : agentOf(study.owner);
}

function primarySignature(study: ResearchStudy) {
    const did = study.authors[0]?.did ?? study.owner.did;
    return [...study.signatures].reverse().find(signature => signature.signerDid === did);
}

function shortDate(iso: string) {
    const date = new Date(iso);
    if (Number.isNaN(date.getTime())) return dateLabel(iso);
    const currentYear = new Date().getFullYear();
    return date.toLocaleDateString('ru', {
        day: 'numeric',
        month: 'short',
        ...(date.getFullYear() === currentYear ? {} : { year: 'numeric' }),
    });
}

function nextStep(study: ResearchStudy) {
    if (study.latestSuccessfulRunId) {
        return {
            label: 'Открыть результат',
            hint: 'Результат готов: проверьте ответ и основание',
            icon: 'file-text' as const,
            kind: 'result' as const,
        };
    }
    const allReady = study.questions.length > 0 && study.questions.every(questionReady);
    if (allReady) {
        return {
            label: 'Открыть и запустить',
            hint: 'Вопросы и материалы готовы, осталось запустить исследование',
            icon: 'play' as const,
            kind: 'editor' as const,
        };
    }
    return {
        label: study.questions.length ? 'Продолжить настройку' : 'Начать настройку',
        hint: study.questions.length ? 'Заполните вопросы и добавьте материалы к каждому' : 'Добавьте первый вопрос и источники',
        icon: 'edit' as const,
        kind: 'editor' as const,
    };
}

function canEdit(study: ResearchStudy) {
    return props.editable(study.id) && (study.status === 'draft' || canSupplement(study));
}
function menu(study: ResearchStudy) {
    const lockedReason = !props.editable(study.id) ? 'В исследовании есть несохранённые правки' : '';
    const editReason = lockedReason || (study.status !== 'draft' && !canSupplement(study) ? 'Политика запрещает дополнять исследование' : '');
    const deleteReason = !study.owned ? 'Доступно владельцу исследования'
        : study.status !== 'draft' ? 'Подписанное исследование нельзя удалить в API v2' : lockedReason;
    return [
        { id: 'history', label: 'История запусков', disabled: false, reason: '' },
        { id: 'rename', label: 'Переименовать', disabled: !!editReason, reason: editReason },
        { id: 'duplicate', label: 'Дублировать', disabled: study.status === 'draft' || !canDerive(study) || !!lockedReason,
            reason: study.status === 'draft' ? 'Сначала сохраните исследование' : !canDerive(study) ? 'Политика запрещает создавать производные' : lockedReason },
        { id: 'favorite', label: study.favorite ? 'Убрать из избранного' : 'В избранное', disabled: !study.owned || !!lockedReason,
            reason: !study.owned ? 'Доступно владельцу исследования' : lockedReason },
        { id: 'archive', label: study.archived ? 'Восстановить' : 'В архив', disabled: !study.owned || !!lockedReason,
            reason: !study.owned ? 'Доступно владельцу исследования' : lockedReason },
        { id: 'delete', label: 'Удалить', disabled: !study.owned || study.status !== 'draft' || !!lockedReason,
            reason: deleteReason, danger: true },
    ];
}

function fail(e: unknown, fallback: string) {
    if (e instanceof ApiError && e.status === 401) {
        emit('expired');
        return;
    }
    const text = e instanceof ApiError && e.status === 403 ? 'Политика запрещает это действие.'
        : e instanceof ApiError && e.status === 412 ? 'Версия изменилась. Обновите список.' : fallback;
    error.value = text;
    emit('event', text);
}
async function run(study: ResearchStudy, action: () => Promise<void>, fallback: string) {
    if (busyId.value) return;
    busyId.value = study.id;
    error.value = '';
    try {
        await action();
        await props.reload();
    } catch (e) {
        fail(e, fallback);
    } finally {
        busyId.value = '';
    }
}
function choose(study: ResearchStudy, command: string) {
    if (command === 'open') {
        emit('open', study.id);
    } else if (command === 'history') {
        void openHistory(study);
    } else if (command === 'rename') {
        renamingId.value = study.id;
        renameValue.value = study.title;
    } else if (command === 'duplicate') {
        if (study.status === 'draft' || !canDerive(study)) return;
        void run(study, async () => {
            const copy = await props.api.create({ kind: 'copy', id: study.id, version: study.version });
            emit('open', copy.data.id);
        }, 'Не удалось скопировать исследование.');
    } else if (command === 'favorite') {
        void run(study, async () => {
            const latest = await props.api.get(study.id);
            await props.api.setFavorite(study.id, !study.favorite, latest.etag);
        }, 'Не удалось изменить избранное.');
    } else if (command === 'archive') {
        archiveTarget.value = study;
    } else if (command === 'delete') {
        deleteTarget.value = study;
    }
}
async function applyRename(study: ResearchStudy) {
    if (renamingId.value !== study.id || busyId.value) return;
    const name = renameValue.value.trim();
    if (!name) {
        error.value = 'Укажите название исследования.';
        return;
    }
    if (name === study.title) {
        renamingId.value = '';
        return;
    }
    renamingId.value = '';
    await run(study, async () => {
        const latest = await props.api.get(study.id);
        const data = cloneStudy(latest.data);
        data.title = name;
        const input: StudyInput = {
            id: data.id, version: data.version, title: data.title, questions: data.questions,
            policy: data.policy, extraFields: data.extraFields,
            favorite: data.favorite, archived: data.archived,
        };
        await props.api.save(study.id, input, latest.etag);
    }, 'Не удалось переименовать исследование.');
}
async function openHistory(study: ResearchStudy) {
    historyStudy.value = study;
    historyLoading.value = true;
    historyError.value = '';
    historyRuns.value = [];
    try {
        historyRuns.value = await props.api.runs(study.id);
    } catch (e) {
        if (e instanceof ApiError && e.status === 401) emit('expired');
        else historyError.value = 'Не удалось получить историю запусков.';
    } finally {
        historyLoading.value = false;
    }
}
async function confirmArchive() {
    const study = archiveTarget.value;
    archiveTarget.value = undefined;
    if (!study) return;
    await run(study, async () => {
        const latest = await props.api.get(study.id);
        await props.api.setArchived(study.id, !study.archived, latest.etag);
    }, 'Не удалось изменить архив.');
}

async function confirmDelete() {
    const study = deleteTarget.value;
    deleteTarget.value = undefined;
    if (!study) return;
    await run(study, async () => {
        const latest = await props.api.get(study.id);
        await props.api.remove(study.id, latest.etag);
        emit('removed', study.id);
    }, 'Не удалось удалить исследование.');
}
</script>

<template>
    <div ref="catalogEl" class="catalog research-catalog">
        <h1 class="catalog-sr-title">{{ title }}</h1>

        <div class="catalog-topbar">
            <router-link to="/research/new" class="catalog-new">
                <Icon name="plus" :size="17" />Новое исследование
            </router-link>
            <button type="button" class="catalog-tour-btn" @click="tour = true">
                <Icon name="info" :size="16" />Экскурсия
            </button>
        </div>

        <div class="catalog-controls">
            <div class="catalog-search">
                <Icon name="search" :size="17" />
                <input v-model="query" type="search" aria-label="Поиск исследований"
                    placeholder="Поиск по названию, вопросу или автору" />
            </div>
            <div class="catalog-filters">
                <div class="catalog-scope tabs-nav" role="group" aria-label="Отбор исследований">
                    <button type="button" :aria-pressed="filter === 'all'" @click="filter = 'all'">
                        Все<span class="catalog-scope__count">{{ scopeCounts.all }}</span>
                    </button>
                    <button type="button" :aria-pressed="filter === 'favorite'" @click="filter = 'favorite'">
                        Избранное<span v-if="scopeCounts.favorite" class="catalog-scope__count">{{ scopeCounts.favorite }}</span>
                    </button>
                    <button type="button" :aria-pressed="filter === 'archive'" @click="filter = 'archive'">
                        Архив<span v-if="scopeCounts.archive" class="catalog-scope__count">{{ scopeCounts.archive }}</span>
                    </button>
                </div>
                <label class="catalog-status">
                    <Icon name="filter" :size="14" />
                    <select v-model="status" aria-label="Статус">
                        <option value="">Любой статус</option>
                        <option value="report">Есть результат</option>
                        <option value="draft">Без результата</option>
                    </select>
                </label>
            </div>
        </div>

        <n-alert v-if="error" type="error" class="catalog-alert">
            {{ error }} <button type="button" class="small-btn" @click="error = ''; reload()">Обновить</button>
        </n-alert>

        <div v-if="!shown.length" class="start-empty catalog-empty">
            <Icon name="search" :size="24" />
            <strong>{{ query.trim() || status || filter !== 'all' ? 'Нет подходящих исследований' : 'Пока нет исследований' }}</strong>
            <p>{{ query.trim() || status || filter !== 'all' ? 'Измените фильтр или начните новое исследование.' : 'Создайте первое исследование, чтобы задать вопросы и подключить источники.' }}</p>
            <router-link v-if="filter === 'all' && !query.trim() && !status" to="/research/new" class="catalog-new">
                <Icon name="plus" :size="16" />Новое исследование
            </router-link>
        </div>

        <ul v-else class="research-list">
            <li v-for="study in shown" :key="study.id" class="research-row"
                :class="{ chosen: selected === study.id, archived: study.archived }"
                @click="emit('select', study)">
                <div class="research-row__main">
                    <div class="research-row__title-row">
                        <input v-if="renamingId === study.id" v-model="renameValue" class="research-row__rename"
                            aria-label="Новое название" :disabled="busyId === study.id"
                            @click.stop @keydown.enter="applyRename(study)" @keydown.esc="renamingId = ''"
                            @blur="applyRename(study)" />
                        <router-link v-else class="study-title" :to="{ name: 'editor', params: { id: study.id } }"
                            @click="emit('select', study)">{{ study.title || 'Без названия' }}</router-link>
                    </div>
                    <div class="research-row__meta">
                        <span class="status-pill" :class="study.archived ? 'archived' : study.latestSuccessfulRunId ? 'success' : 'draft'">
                            <Icon :name="study.archived ? 'archive' : study.latestSuccessfulRunId ? 'circle-check' : 'file-text'" :size="12" />
                            {{ statusLabel(study) }}
                        </span>
                        <span class="research-row__facts">{{ studyFacts(study) }}</span>
                        <time :datetime="study.updatedAt">{{ shortDate(study.updatedAt) }}</time>
                        <AgentChip :agent="primaryAgent(study)" :signature="primarySignature(study)" compact />
                    </div>
                </div>
                <div class="research-row__tools">
                    <button v-if="study.owned" type="button" class="icon-btn favorite" :class="{ active: study.favorite }"
                        :disabled="busyId === study.id"
                        :aria-label="study.favorite ? 'Убрать из избранного' : 'В избранное'"
                        :title="study.favorite ? 'Убрать из избранного' : 'В избранное'"
                        @click.stop="choose(study, 'favorite')">
                        <Icon name="star" :size="16" :filled="study.favorite" />
                    </button>
                    <n-popover trigger="click" placement="bottom-end" :show-arrow="false" raw>
                        <template #trigger>
                            <button type="button" class="icon-btn" :disabled="busyId === study.id"
                                :aria-label="'Действия: ' + study.title" title="Действия"
                                @click.stop><Icon name="ellipsis" :size="17" /></button>
                        </template>
                        <div class="question-menu" role="menu" :aria-label="'Действия: ' + study.title">
                            <button type="button" role="menuitem" @click="choose(study, 'open')">Открыть</button>
                            <button v-for="item in menu(study)" :key="item.id" type="button" role="menuitem"
                                :class="{ 'action-danger': item.danger }" :disabled="item.disabled"
                                :title="item.reason || item.label" @click="choose(study, item.id)">
                                <span>{{ item.label }}</span>
                                <small v-if="item.disabled && item.reason">{{ item.reason }}</small>
                            </button>
                        </div>
                    </n-popover>
                </div>
                <router-link v-if="nextStep(study).kind === 'result'" class="research-row__cta"
                    :to="{ name: 'result', params: { id: study.id, run: study.latestSuccessfulRunId } }"
                    @click.stop>
                    <span class="research-row__cta-label"><Icon :name="nextStep(study).icon" :size="15" />{{ nextStep(study).label }}</span>
                    <Icon class="research-row__cta-arrow" name="chevron-right" :size="16" />
                </router-link>
                <router-link v-else class="research-row__cta"
                    :to="{ name: 'editor', params: { id: study.id } }" @click.stop>
                    <span class="research-row__cta-label"><Icon :name="nextStep(study).icon" :size="15" />{{ nextStep(study).label }}</span>
                    <Icon class="research-row__cta-arrow" name="chevron-right" :size="16" />
                </router-link>
            </li>
        </ul>

        <n-modal v-model:show="tour" preset="card" title="Экскурсия по исследованиям" class="catalog-tour"
            style="width:min(580px,94vw)">
            <div class="catalog-tour__body">
                <p class="catalog-tour__lead">Вопросы, источники и проверяемые ответы. У каждого исследования показано следующее осмысленное действие.</p>
                <dl class="catalog-tour__metrics" aria-label="Сводка по активным исследованиям">
                    <div><dt>Активных</dt><dd>{{ activeStudies.length }}</dd></div>
                    <div><dt>С результатом</dt><dd>{{ withResult }}</dd></div>
                    <div><dt>Вопросов</dt><dd>{{ questionCount }}</dd></div>
                    <div><dt>Материалов</dt><dd>{{ materialCount }}</dd></div>
                </dl>
                <div v-if="questionCount" class="catalog-tour__progress">
                    <progress max="100" :value="Math.round(readyQuestionCount / questionCount * 100)"
                        aria-label="Доля готовых вопросов"></progress>
                    <span>{{ readyQuestionCount }} из {{ questionCount }} вопросов готовы к запуску</span>
                </div>
                <section class="catalog-tour__section">
                    <h3>Как проверяется ответ</h3>
                    <ol class="catalog-steps">
                        <li>
                            <span class="catalog-step__number">1</span>
                            <div><strong>Вопрос и источники</strong><small>Добавьте документы и GeoJSON с точными редакциями.</small></div>
                        </li>
                        <li>
                            <span class="catalog-step__number">2</span>
                            <div><strong>Запуск и цитаты</strong><small>Получите ответ с выдержками и оценкой уверенности.</small></div>
                        </li>
                        <li>
                            <span class="catalog-step__number">3</span>
                            <div><strong>Проверка и решение</strong><small>Сверьте основание и подпишите утверждение.</small></div>
                        </li>
                    </ol>
                </section>
                <section class="catalog-tour__section">
                    <h3>Требует внимания</h3>
                    <ul v-if="attentionStudies.length" class="catalog-attention">
                        <li v-for="study in attentionStudies" :key="study.id">
                            <router-link :to="{ name: 'editor', params: { id: study.id } }" @click="tour = false; emit('select', study)">
                                {{ study.title || 'Без названия' }}
                            </router-link>
                            <small>{{ nextStep(study).hint }}</small>
                        </li>
                    </ul>
                    <p v-else class="pulse-empty">
                        {{ activeStudies.length ? 'Все активные исследования готовы к запуску или уже имеют результат.' : 'Активных исследований пока нет.' }}
                    </p>
                </section>
            </div>
        </n-modal>

        <n-modal :show="!!historyStudy" preset="card" :title="historyStudy ? 'История запусков: ' + historyStudy.title : 'История запусков'"
            style="width:min(760px,95vw)" @update:show="value => { if (!value) historyStudy = undefined; }">
            <div v-if="historyStudy" class="stack">
                <p v-if="historyLoading" role="status">Загрузка истории запусков</p>
                <p v-else-if="historyError" role="alert">{{ historyError }}</p>
                <p v-else-if="!historyRuns.length">Запусков пока нет.</p>
                <ol v-else class="runs-list">
                    <li v-for="run in historyRuns" :key="run.id" class="run-card">
                        <div class="panel-heading">
                            <strong>№ {{ run.number }}</strong>
                            <span>{{ dateLabel(run.createdAt) }}</span>
                            <span>Версия {{ run.researchVersion }}</span>
                            <span class="status-pill" :class="run.state === 'failed' ? 'error' : run.state === 'succeeded' ? 'success' : 'draft'">
                                {{ runStateLabels[run.state] }}
                            </span>
                            <router-link v-if="run.state === 'succeeded'" class="small-btn"
                                :to="{ name: 'result', params: { id: historyStudy!.id, run: run.id + ':' + run.version } }"
                                @click="historyStudy = undefined">
                                <Icon name="file-text" :size="13" />Результат
                            </router-link>
                        </div>
                        <div class="run-card__meta">
                            <AgentChip :agent="run.executor" :signature="run.signature" compact />
                        </div>
                    </li>
                </ol>
            </div>
        </n-modal>

        <ConfirmDialog :show="!!archiveTarget" :title="archiveTarget?.archived ? 'Восстановить из архива?' : 'Архивировать исследование?'"
            :message="archiveTarget ? 'Исследование «' + (archiveTarget.title || 'Без названия') + '» ' + (archiveTarget.archived ? 'вернётся в список активных.' : 'будет перенесено в архив.') : ''"
            :confirm-label="archiveTarget?.archived ? 'Да, восстановить' : 'Да, архивировать'"
            :danger="!archiveTarget?.archived" :busy="!!busyId"
            @update:show="value => { if (!value) archiveTarget = undefined; }" @confirm="confirmArchive" />

        <n-modal :show="!!deleteTarget" preset="card" title="Удалить исследование?" style="width:min(460px,95vw)"
            @update:show="value => { if (!value) deleteTarget = undefined; }">
            <div v-if="deleteTarget" class="stack">
                <p><strong>{{ deleteTarget.title || 'Без названия' }}</strong></p>
                <p>Удалить исследование вместе с вопросами, запусками и результатами? Материалы останутся в библиотеке.</p>
                <div class="actions">
                    <button type="button" class="small-btn small-btn--danger" @click="confirmDelete">Удалить</button>
                    <button type="button" class="small-btn" @click="deleteTarget = undefined">Отмена</button>
                </div>
            </div>
        </n-modal>
    </div>
</template>
