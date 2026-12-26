<script setup lang="ts">
import { computed, onMounted, ref } from 'vue';
import { ApiError } from '../../api/api.ts';
import { dateLabel } from '../../api/contract.ts';
import {
    agentOf, canDerive, canUse,
    type ResearchApi, type ResearchStudy, type ResearchTemplate,
} from '../../api/research-model.ts';
import AgentChip from '../../shared/AgentChip.vue';
import PolicyBadge from './PolicyBadge.vue';
import Icon from '../../shared/Icon.vue';

const props = defineProps<{ api: ResearchApi; demo: boolean }>();
const emit = defineEmits<{ created: [id: string]; expired: [] }>();

const templates = ref<ResearchTemplate[]>([]);
const studies = ref<ResearchStudy[]>([]);
const templatesLoading = ref(true);
const studiesLoading = ref(true);
const templatesError = ref('');
const studiesError = ref('');
const query = ref('');
const creating = ref('');
const error = ref('');

const copyable = computed(() => studies.value
    .filter(study => canUse(study) || canDerive(study))
    .filter(study => {
        const needle = query.value.trim().toLowerCase();
        if (!needle) return true;
        return study.title.toLowerCase().includes(needle)
            || study.authors.some(author => (author.name || '').toLowerCase().includes(needle));
    })
    .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt)));

async function loadTemplates() {
    templatesLoading.value = true;
    templatesError.value = '';
    try {
        templates.value = await props.api.templates();
    } catch (e) {
        if (e instanceof ApiError && e.status === 401) emit('expired');
        else templatesError.value = 'Не удалось загрузить шаблоны.';
    } finally {
        templatesLoading.value = false;
    }
}
async function loadStudies() {
    studiesLoading.value = true;
    studiesError.value = '';
    try {
        studies.value = await props.api.list();
    } catch (e) {
        if (e instanceof ApiError && e.status === 401) emit('expired');
        else studiesError.value = 'Не удалось получить доступные исследования.';
    } finally {
        studiesLoading.value = false;
    }
}
onMounted(() => {
    void loadTemplates();
    void loadStudies();
});

function handleError(e: unknown, fallback: string) {
    if (e instanceof ApiError && e.status === 401) {
        emit('expired');
        return;
    }
    if (e instanceof ApiError && e.status === 403) {
        error.value = 'Политика запрещает это действие.';
        return;
    }
    error.value = fallback;
}

async function createBlank() {
    if (creating.value) return;
    creating.value = 'blank';
    error.value = '';
    try {
        const snapshot = await props.api.create({ kind: 'empty' });
        emit('created', snapshot.data.id);
    } catch (e) {
        handleError(e, 'Не удалось создать исследование. Повторите попытку.');
    } finally {
        creating.value = '';
    }
}
async function createFromTemplate(template: ResearchTemplate) {
    if (creating.value) return;
    creating.value = 'template:' + template.id;
    error.value = '';
    try {
        const snapshot = await props.api.create({ kind: 'template', id: template.id, version: template.version });
        emit('created', snapshot.data.id);
    } catch (e) {
        handleError(e, 'Не удалось создать исследование из шаблона.');
    } finally {
        creating.value = '';
    }
}
async function copyStudy(study: ResearchStudy) {
    if (creating.value) return;
    if (!canDerive(study)) {
        error.value = 'Политика запрещает создавать производные этого исследования.';
        return;
    }
    creating.value = 'copy:' + study.id;
    error.value = '';
    try {
        const snapshot = await props.api.create({ kind: 'copy', id: study.id, version: study.version });
        emit('created', snapshot.data.id);
    } catch (e) {
        handleError(e, 'Не удалось скопировать исследование.');
    } finally {
        creating.value = '';
    }
}
</script>

<template>
    <div class="research-start">
        <div class="research-start__inner">
            <header class="research-start__header">
                <router-link to="/research" class="back-link">
                    <Icon name="chevron-left" :size="14" />Все исследования
                </router-link>
                <h1>Новое исследование</h1>
                <p>Выберите способ начать исследование: с пустой формы, из своего шаблона или копией доступного исследования.</p>
                <small v-if="demo">Учебный режим: синтетические агенты, подписи, политики и контрагенты.</small>
            </header>

            <div v-if="error" class="editor-notice editor-notice--error" role="alert">
                <span>{{ error }}</span>
                <button type="button" class="icon-btn" aria-label="Скрыть сообщение" @click="error = ''">
                    <Icon name="x" :size="13" />
                </button>
            </div>

            <section class="start-section start-blank" aria-labelledby="start-blank-title">
                <div>
                    <h2 id="start-blank-title">Пустое исследование</h2>
                    <p>Название и первые вопросы. Создаётся один пустой неподписанный вопрос, который подпишется после первого сохранения.</p>
                </div>
                <button type="button" class="launch-button" :disabled="!!creating" @click="createBlank">
                    <Icon name="plus" :size="15" />
                    {{ creating === 'blank' ? 'Создание...' : 'Создать' }}
                </button>
            </section>

            <section class="start-section" aria-labelledby="start-templates-title">
                <div class="start-section__head">
                    <div>
                        <h2 id="start-templates-title">Из моего шаблона</h2>
                        <p>Шаблон хранит каркас: название-заготовку, вопросы, материалы, авторов и политики. Запуски и результаты в него не входят.</p>
                    </div>
                    <button type="button" class="small-btn" :disabled="templatesLoading" @click="loadTemplates">
                        <Icon name="refresh-cw" :size="13" />Обновить
                    </button>
                </div>
                <p v-if="templatesLoading" role="status">Загрузка шаблонов</p>
                <div v-else-if="templatesError" class="template-error" role="alert">
                    {{ templatesError }}
                    <button type="button" class="small-btn" @click="loadTemplates">Повторить</button>
                </div>
                <div v-else-if="!templates.length" class="start-empty">
                    <Icon name="file-text" :size="22" />
                    <strong>Своих шаблонов пока нет</strong>
                    <p>Сохранить исследование как шаблон можно из его меню «Действия».</p>
                </div>
                <div v-else class="template-grid">
                    <article v-for="template in templates" :key="template.id + ':' + template.version" class="template-card">
                        <header>
                            <h3>{{ template.title }}</h3>
                            <span class="template-version">версия {{ template.version }}</span>
                        </header>
                        <p v-if="template.description">{{ template.description }}</p>
                        <dl class="template-stats">
                            <div><dt>Вопросов</dt><dd>{{ template.questionCount }}</dd></div>
                            <div><dt>Материалов</dt><dd>{{ template.materialCount }}</dd></div>
                        </dl>
                        <div class="template-badges">
                            <PolicyBadge :policy="template.policy" :rights="template.rights" :status="'signed'" compact />
                            <AgentChip v-for="item in template.authors" :key="item.did" :agent="agentOf(item)"
                                :role="item.role"
                                :signature="[...template.signatures].reverse().find(s => s.signerDid === item.did)"
                                compact />
                        </div>
                        <small>Изменён {{ dateLabel(template.updatedAt) }}</small>
                        <button type="button" class="small-btn small-btn--primary"
                            :disabled="!!creating" @click="createFromTemplate(template)">
                            <Icon name="plus" :size="13" />
                            {{ creating === 'template:' + template.id ? 'Создание...' : 'Создать' }}
                        </button>
                    </article>
                </div>
            </section>

            <section class="start-section" aria-labelledby="start-copy-title">
                <div class="start-section__head">
                    <div>
                        <h2 id="start-copy-title">Копия существующего</h2>
                        <p>Доступные свои и контрагентские исследования. Копия переносит содержание, авторов и политики, но не запуски и результаты.</p>
                    </div>
                    <button type="button" class="small-btn" :disabled="studiesLoading" @click="loadStudies">
                        <Icon name="refresh-cw" :size="13" />Обновить
                    </button>
                </div>
                <input v-model="query" type="search" class="start-search" aria-label="Поиск доступных исследований"
                    placeholder="Поиск по названию или автору" />
                <p v-if="studiesLoading" role="status">Загрузка доступных исследований</p>
                <div v-else-if="studiesError" class="template-error" role="alert">
                    {{ studiesError }}
                    <button type="button" class="small-btn" @click="loadStudies">Повторить</button>
                </div>
                <div v-else-if="!copyable.length" class="start-empty">
                    <Icon name="search" :size="22" />
                    <strong>{{ query.trim() ? 'Ничего не найдено' : 'Нет доступных исследований для копирования' }}</strong>
                    <p v-if="query.trim()">Измените поисковый запрос.</p>
                    <p v-else>Исследования появятся, когда вы создадите своё или контрагент откроет доступ к использованию и производным.</p>
                </div>
                <ul v-else class="copy-list">
                    <li v-for="study in copyable" :key="study.id" class="copy-row">
                        <div class="copy-row__main">
                            <strong>{{ study.title || 'Без названия' }}</strong>
                            <div class="copy-row__meta">
                                <span v-if="study.owned" class="status-pill draft">Своё</span>
                                <span v-else class="status-pill">Контрагент: {{ study.owner.name }}</span>
                                <span>версия {{ study.version }}</span>
                                <span>{{ dateLabel(study.updatedAt) }}</span>
                            </div>
                            <div class="copy-row__authors">
                                <span v-if="!study.authors.length" class="draft-author">Черновик без подписи</span>
                                <AgentChip v-for="item in study.authors" :key="item.did" :agent="agentOf(item)"
                                    :role="item.role"
                                    :signature="[...study.signatures].reverse().find(s => s.signerDid === item.did)"
                                    compact />
                                <PolicyBadge :policy="study.policy" :rights="study.rights" :status="study.status" compact />
                            </div>
                        </div>
                        <div class="copy-row__action">
                            <button v-if="canDerive(study)" type="button" class="small-btn small-btn--primary"
                                :disabled="!!creating" @click="copyStudy(study)">
                                <Icon name="copy" :size="13" />
                                {{ creating === 'copy:' + study.id ? 'Копирование...' : 'Копировать' }}
                            </button>
                            <small v-else>Копирование запрещено политикой</small>
                        </div>
                    </li>
                </ul>
            </section>
        </div>
    </div>
</template>
