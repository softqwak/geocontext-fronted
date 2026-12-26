<script setup lang="ts">
import { computed } from 'vue';
import { dateLabel, indexLabels, type Material } from '../../api/contract.ts';
import { agentOf, questionReady, type ResearchStudy } from '../../api/research-model.ts';
import AgentChip from '../../shared/AgentChip.vue';
import Icon from '../../shared/Icon.vue';

const props = defineProps<{
    studies: ResearchStudy[];
    materials: Material[];
    agent: string;
}>();

const activeStudies = computed(() => props.studies.filter(study => !study.archived));
const withResult = computed(() => activeStudies.value.filter(study => !!study.latestSuccessfulRunId).length);
const questionCount = computed(() => activeStudies.value.reduce((sum, study) => sum + study.questions.length, 0));
const readyCount = computed(() => activeStudies.value.reduce((sum, study) =>
    sum + study.questions.filter(questionReady).length, 0));
const materialCount = computed(() => props.studies.reduce((sum, study) =>
    sum + study.questions.reduce((inner, question) => inner + question.materials.length, 0), 0));
const recentStudies = computed(() => [...activeStudies.value]
    .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))
    .slice(0, 4));
const attentionStudies = computed(() => activeStudies.value
    .filter(study => !study.latestSuccessfulRunId
        && !(study.questions.length > 0 && study.questions.every(questionReady)))
    .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))
    .slice(0, 3));
const recentMaterials = computed(() => [...props.materials]
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
    .slice(0, 5));

const sections = [
    { label: 'Исследования', hint: 'Вопросы, запуски и утверждения', path: '/research', icon: 'list' as const },
    { label: 'Библиотека', hint: 'Материалы и редакции', path: '/library', icon: 'library' as const },
    { label: 'Личный кабинет', hint: 'Статистика и узел', path: '/account', icon: 'user' as const },
    { label: 'Настройки', hint: 'Тема, размер и вид списка', path: '/settings', icon: 'settings' as const },
];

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
    return questions + ' ' + plural(questions, 'вопрос', 'вопроса', 'вопросов')
        + ', ' + materials + ' ' + plural(materials, 'материал', 'материала', 'материалов');
}

function primaryAgent(study: ResearchStudy) {
    const author = study.authors[0];
    return author ? agentOf(author) : agentOf(study.owner);
}

function statusLabel(study: ResearchStudy) {
    if (study.latestSuccessfulRunId) return 'Есть результат';
    return study.status === 'draft' ? 'Черновик' : 'Без результата';
}

function nextStep(study: ResearchStudy) {
    if (study.latestSuccessfulRunId) {
        return {
            label: 'Открыть результат',
            hint: 'Результат готов: проверьте ответ и основание',
            icon: 'file-text' as const,
            to: { name: 'result', params: { id: study.id, run: study.latestSuccessfulRunId } },
        };
    }
    const allReady = study.questions.length > 0 && study.questions.every(questionReady);
    if (allReady) {
        return {
            label: 'Открыть и запустить',
            hint: 'Вопрос и материалы готовы, осталось запустить исследование',
            icon: 'play' as const,
            to: { name: 'editor', params: { id: study.id }, query: { tab: 'launch' } },
        };
    }
    return {
        label: study.questions.length ? 'Продолжить настройку' : 'Начать настройку',
        hint: study.questions.length ? 'Проверьте вопрос и добавьте материалы' : 'Добавьте первый вопрос и источники',
        icon: 'edit' as const,
        to: { name: 'editor', params: { id: study.id } },
    };
}

function shortDate(iso: string) {
    const date = new Date(iso);
    if (Number.isNaN(date.getTime())) return dateLabel(iso);
    return date.toLocaleDateString('ru', { day: 'numeric', month: 'short' });
}
</script>

<template>
    <section class="home-page">
        <div class="home-page__inner">
            <header class="home-hero">
                <div class="home-hero__text">
                    <span class="home-hero__eyebrow">Рабочее пространство</span>
                    <h1>Главная</h1>
                    <p>Здравствуйте, {{ agent }}. Здесь собраны исследования, материалы и ближайшие шаги по работе.</p>
                </div>
                <div class="home-hero__actions">
                    <router-link to="/research/new" class="catalog-new">
                        <Icon name="plus" :size="16" />Новое исследование
                    </router-link>
                    <router-link to="/research" class="small-btn">
                        <Icon name="list" :size="15" />Все исследования
                    </router-link>
                </div>
            </header>

            <dl class="home-stats" aria-label="Сводка рабочего пространства">
                <div class="home-stat">
                    <dt><Icon name="research" :size="15" />Активных исследований</dt>
                    <dd>{{ activeStudies.length }}</dd>
                    <small>Черновики и подписанные работы</small>
                </div>
                <div class="home-stat">
                    <dt><Icon name="circle-check" :size="15" />С результатом</dt>
                    <dd>{{ withResult }}</dd>
                    <small>Можно открыть и проверить основание</small>
                </div>
                <div class="home-stat">
                    <dt><Icon name="file-text" :size="15" />Вопросов готово</dt>
                    <dd>{{ readyCount }} из {{ questionCount }}</dd>
                    <small>Готовы к запуску</small>
                </div>
                <div class="home-stat">
                    <dt><Icon name="paperclip" :size="15" />Материалов</dt>
                    <dd>{{ materialCount }}</dd>
                    <small>В библиотеке: {{ props.materials.length }}</small>
                </div>
            </dl>

            <div class="home-grid">
                <section class="home-card home-card--main" aria-labelledby="home-recent-title">
                    <header class="home-card__head">
                        <div>
                            <h2 id="home-recent-title">Продолжить работу</h2>
                            <small>Последние активные исследования</small>
                        </div>
                        <router-link to="/research" class="home-card__link">Все исследования</router-link>
                    </header>
                    <div v-if="!recentStudies.length" class="home-empty">
                        <Icon name="research" :size="22" />
                        <strong>Исследований пока нет</strong>
                        <p>Создайте первое исследование, чтобы задать вопрос и подключить источники.</p>
                        <router-link to="/research/new" class="catalog-new">
                            <Icon name="plus" :size="15" />Новое исследование
                        </router-link>
                    </div>
                    <ul v-else class="home-studies">
                        <li v-for="study in recentStudies" :key="study.id" class="home-study">
                            <div class="home-study__main">
                                <div class="home-study__title-row">
                                    <router-link class="home-study__title" :to="nextStep(study).to">
                                        {{ study.title || 'Без названия' }}
                                    </router-link>
                                    <span class="status-pill" :class="study.latestSuccessfulRunId ? 'success' : 'draft'">
                                        <Icon :name="study.latestSuccessfulRunId ? 'circle-check' : 'file-text'" :size="12" />
                                        {{ statusLabel(study) }}
                                    </span>
                                </div>
                                <div class="home-study__meta">
                                    <span>{{ studyFacts(study) }}</span>
                                    <time :datetime="study.updatedAt">{{ shortDate(study.updatedAt) }}</time>
                                    <AgentChip :agent="primaryAgent(study)" compact />
                                </div>
                            </div>
                            <router-link class="home-study__cta" :to="nextStep(study).to">
                                <Icon :name="nextStep(study).icon" :size="14" />
                                <span>{{ nextStep(study).label }}</span>
                                <Icon name="chevron-right" :size="15" />
                            </router-link>
                        </li>
                    </ul>
                </section>

                <aside class="home-side">
                    <section class="home-card" aria-labelledby="home-sections-title">
                        <header class="home-card__head">
                            <h2 id="home-sections-title">Разделы</h2>
                        </header>
                        <nav class="home-links" aria-label="Быстрый переход">
                            <router-link v-for="section in sections" :key="section.path" :to="section.path"
                                class="home-link">
                                <span class="home-link__icon"><Icon :name="section.icon" :size="16" /></span>
                                <span class="home-link__text">
                                    <strong>{{ section.label }}</strong>
                                    <small>{{ section.hint }}</small>
                                </span>
                                <Icon name="chevron-right" :size="15" />
                            </router-link>
                        </nav>
                    </section>

                    <section class="home-card" aria-labelledby="home-materials-title">
                        <header class="home-card__head">
                            <div>
                                <h2 id="home-materials-title">Последние материалы</h2>
                                <small>Библиотека источников</small>
                            </div>
                            <router-link to="/library" class="home-card__link">Библиотека</router-link>
                        </header>
                        <p v-if="!recentMaterials.length" class="home-empty home-empty--compact">
                            Материалов пока нет. Загрузите документ или GeoJSON в библиотеке.
                        </p>
                        <ul v-else class="home-materials">
                            <li v-for="material in recentMaterials" :key="material.key.id">
                                <router-link class="home-material"
                                    :to="{ name: 'document', params: { id: material.key.id, version: material.key.version } }">
                                    <span class="home-material__icon">
                                        <Icon :name="material.kind === 'geojson' ? 'map' : 'file-text'" :size="15" />
                                    </span>
                                    <span class="home-material__text">
                                        <strong>{{ material.name }}</strong>
                                        <small>ред. {{ material.key.version }}, {{ indexLabels[material.indexStatus] }}</small>
                                    </span>
                                </router-link>
                            </li>
                        </ul>
                    </section>
                </aside>
            </div>

            <section v-if="attentionStudies.length" class="home-card" aria-labelledby="home-attention-title">
                <header class="home-card__head">
                    <div>
                        <h2 id="home-attention-title">Требует внимания</h2>
                        <small>Исследования без результата, в которых ещё есть незаполненные шаги</small>
                    </div>
                </header>
                <ul class="home-attention">
                    <li v-for="study in attentionStudies" :key="study.id">
                        <router-link class="home-attention__title" :to="nextStep(study).to">
                            {{ study.title || 'Без названия' }}
                        </router-link>
                        <small>{{ nextStep(study).hint }}</small>
                        <router-link class="home-attention__go" :to="nextStep(study).to">
                            {{ nextStep(study).label }}<Icon name="chevron-right" :size="14" />
                        </router-link>
                    </li>
                </ul>
            </section>
        </div>
    </section>
</template>
