<script setup lang="ts">
import { computed, ref } from 'vue';
import { NAlert, NModal, NPopover } from 'naive-ui';
import { ApiError } from '../../api/api.ts';
import { dateLabel } from '../../api/contract.ts';
import {
    agentOf, canDerive, canSupplement, cloneStudy, runStateLabels,
    type ResearchApi, type ResearchRun, type ResearchStudy, type StudyInput,
} from '../../api/research-model.ts';
import AuthorChip from './AuthorChip.vue';
import Icon from '../../shared/Icon.vue';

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

const query = ref('');
const filter = ref<'all' | 'favorite' | 'archive'>('all');
const status = ref('');
const error = ref('');
const busyId = ref('');
const renamingId = ref('');
const renameValue = ref('');
const historyStudy = ref<ResearchStudy>();
const historyRuns = ref<ResearchRun[]>([]);
const historyLoading = ref(false);
const historyError = ref('');
const deleteTarget = ref<ResearchStudy>();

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
            || study.authors.some(author => (author.name || author.did).toLowerCase().includes(needle));
    })
    .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt)));

const title = computed(() => filter.value === 'favorite' ? 'Избранное' : filter.value === 'archive' ? 'Архив' : 'Исследования');
defineExpose({ filter, query });

function statusLabel(study: ResearchStudy) {
    if (study.archived) return 'Архив';
    if (study.latestSuccessfulRunId) return 'Есть результат';
    return study.status === 'draft' ? 'Черновик' : 'Без результата';
}

function canEdit(study: ResearchStudy) {
    return props.editable(study.id) && (study.status === 'draft' || canSupplement(study));
}
function menu(study: ResearchStudy) {
    const lockedReason = !props.editable(study.id) ? 'В другой вкладке есть несохранённые правки' : '';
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
        void run(study, async () => {
            const latest = await props.api.get(study.id);
            await props.api.setArchived(study.id, !study.archived, latest.etag);
        }, 'Не удалось изменить архив.');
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
    <div class="catalog research-catalog">
        <div class="tools catalog-tools">
            <h2>{{ title }}: {{ shown.length }}</h2>
            <input v-model="query" type="search" aria-label="Поиск исследований" placeholder="Поиск по названию, вопросу или автору" />
            <select v-model="filter" aria-label="Отбор исследований">
                <option value="all">Все</option>
                <option value="favorite">Избранное</option>
                <option value="archive">Архив</option>
            </select>
            <select v-model="status" aria-label="Статус">
                <option value="">Любой статус</option>
                <option value="report">Есть результат</option>
                <option value="draft">Без результата</option>
            </select>
            <router-link to="/research/new" class="card-action primary">
                <Icon name="plus" :size="14" />Новое исследование
            </router-link>
        </div>
        <n-alert v-if="error" type="error" class="catalog-alert">
            {{ error }} <button type="button" class="small-btn" @click="error = ''; reload()">Обновить</button>
        </n-alert>
        <div v-if="!shown.length" class="start-empty catalog-empty">
            <Icon name="search" :size="22" />
            <strong>Нет подходящих исследований</strong>
            <p>Измените фильтр или создайте новое исследование.</p>
        </div>
        <ul v-else class="research-list">
            <li v-for="study in shown" :key="study.id" class="research-row"
                :class="{ chosen: selected === study.id, archived: study.archived }"
                @click="emit('select', study)">
                <button v-if="study.owned" type="button" class="icon-btn favorite" :class="{ active: study.favorite }"
                    :disabled="busyId === study.id"
                    :aria-label="study.favorite ? 'Убрать из избранного' : 'В избранное'"
                    :title="study.favorite ? 'Убрать из избранного' : 'В избранное'"
                    @click.stop="choose(study, 'favorite')">
                    <Icon name="star" :size="15" :filled="study.favorite" />
                </button>
                <span v-else class="icon-space"></span>
                <div class="research-row__main">
                    <input v-if="renamingId === study.id" v-model="renameValue" class="research-row__rename"
                        aria-label="Новое название" :disabled="busyId === study.id"
                        @click.stop @keydown.enter="applyRename(study)" @keydown.esc="renamingId = ''"
                        @blur="applyRename(study)" />
                    <router-link v-else class="study-title" :to="{ name: 'editor', params: { id: study.id } }"
                        @click="emit('select', study)">{{ study.title || 'Без названия' }}</router-link>
                    <div class="research-row__meta">
                        <span class="status-pill" :class="study.archived ? 'archived' : study.latestSuccessfulRunId ? 'success' : 'draft'">
                            <Icon :name="study.archived ? 'archive' : study.latestSuccessfulRunId ? 'circle-check' : 'file-text'" :size="12" />
                            {{ statusLabel(study) }}
                        </span>
                        <span>Вопросов: {{ study.questions.length }}</span>
                        <span>Материалов: {{ study.questions.reduce((sum, item) => sum + item.materials.length, 0) }}</span>
                        <span>Версия {{ study.version }}</span>
                        <span>{{ dateLabel(study.updatedAt) }}</span>
                        <span v-if="!study.owned">Контрагент: {{ study.owner.name }}</span>
                    </div>
                    <div class="research-row__authors">
                        <AuthorChip v-for="item in study.authors" :key="item.did" :agent="agentOf(item)"
                            :role="item.role"
                            :signature="[...study.signatures].reverse().find(s => s.signerDid === item.did)"
                            compact />
                    </div>
                </div>
                <div class="research-row__actions">
                    <router-link v-if="study.latestSuccessfulRunId" class="small-btn"
                        :to="{ name: 'result', params: { id: study.id, run: study.latestSuccessfulRunId } }"
                        @click.stop>Открыть утверждение</router-link>
                    <n-popover trigger="click" placement="bottom-end" :show-arrow="false" raw>
                        <template #trigger>
                            <button type="button" class="icon-btn" :disabled="busyId === study.id"
                                :aria-label="'Действия: ' + study.title" title="Действия"
                                @click.stop><Icon name="ellipsis" :size="15" /></button>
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
            </li>
        </ul>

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
                                @click="historyStudy = undefined">Открыть утверждение</router-link>
                        </div>
                        <div class="run-card__meta">
                            <AuthorChip :agent="run.executor" :signature="run.signature" compact />
                        </div>
                    </li>
                </ol>
            </div>
        </n-modal>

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
