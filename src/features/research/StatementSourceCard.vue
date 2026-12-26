<script setup lang="ts">
import { useRouter } from 'vue-router';
import {
    agentFromDid, agentOf, answerStatusLabels, confidenceLabel, confidencePercent, confidenceTone, policyLabel,
    type StatementMaterialRef, type StatementResultSource,
} from '../../api/research-model.ts';
import { dateLabel } from '../../api/contract.ts';
import AgentChip from '../../shared/AgentChip.vue';
import PolicyBadge from './PolicyBadge.vue';
import GeoMapView from '../map/GeoMapView.vue';
import CopyableId from '../../shared/CopyableId.vue';
import Icon from '../../shared/Icon.vue';
import {
    evidenceGeoKey, evidenceMapLayers, modelLatency, modelTotalTokens, messageRoleLabel, sourceAgent,
    sourceHasGeo, uniqueEditions, verificationNotes, type EvidenceGeoState,
} from './statement-view.ts';

const props = defineProps<{
    source: StatementResultSource;
    index: number;
    geoState: Record<string, EvidenceGeoState>;
}>();
const emit = defineEmits<{ openSourceMap: [source: StatementResultSource] }>();
const router = useRouter();

function openEvidence(item: StatementMaterialRef) {
    void router.push({ name: 'material', params: { id: item.material.id, version: item.material.version } });
}
</script>

<template>
    <article class="statement-source-card">
        <header class="statement-source-card__head">
            <div class="statement-source-card__identity">
                <span class="result-index">{{ index + 1 }}</span>
                <div class="statement-source-card__research">
                    <span class="meta-label">Исследование</span>
                    <router-link :to="'/research/' + source.research.id">
                        <strong>{{ source.research.title || 'Исследование без названия' }}</strong>
                    </router-link>
                    <small>
                        версия {{ source.research.version }}, запуск № {{ source.run.number || 'по снимку' }},
                        {{ dateLabel(source.result.createdAt) }}
                    </small>
                </div>
            </div>
            <div class="statement-source-card__badges">
                <span class="answer-status" :class="'answer-status--' + source.status">
                    {{ answerStatusLabels[source.status] }}
                </span>
                <PolicyBadge :policy="source.research.policy" :status="'signed'"
                    :label="'Политика исследования: ' + policyLabel(source.research.policy, 'signed')" compact />
                <button v-if="sourceHasGeo(source)" type="button" class="small-btn" @click="emit('openSourceMap', source)">
                    <Icon name="map" :size="13" />Открыть геометрию
                </button>
            </div>
        </header>

        <div class="statement-source-grid statement-source-grid--evidence">
            <section class="result-question-block" aria-label="Проверяемый вопрос">
                <span class="meta-label">Вопрос</span>
                <p class="statement-source-question">{{ source.question.text || 'Вопрос без текста' }}</p>
                <small>
                    Вопрос, редакция {{ source.question.version }}
                    <CopyableId :value="source.question.id + ':' + source.question.version" label="Ссылка на вопрос" compact />
                </small>
                <div class="answer-authors">
                    <AgentChip v-for="item in source.question.authors" :key="item.did"
                        :agent="agentOf(item)" :role="item.role" compact />
                    <small v-if="!source.question.authors.length">Авторы вопроса не указаны</small>
                </div>
            </section>

            <section class="result-answer-block" aria-label="Ответ и проверка вывода">
                <div class="result-answer-block__head">
                    <span class="meta-label">Ответ результата запуска</span>
                    <small>
                        Запуск № {{ source.run.number || 'по снимку' }}
                        <CopyableId :value="source.run.id + ':' + source.run.version" label="Ссылка на запуск" compact />,
                        результат
                        <CopyableId :value="source.result.id + ':' + source.result.version" label="Ссылка на результат" compact />
                    </small>
                </div>
                <div class="answer-text" :class="{ 'answer-text--empty': !source.answer.trim() }">
                    <p>{{ source.answer || 'Содержательный ответ не получен.' }}</p>
                </div>
                <div class="answer-verification" :class="'confidence--' + confidenceTone(source.confidence)">
                    <div class="answer-verification__row">
                        <span class="meta-label">Основание вывода</span>
                        <strong>{{ source.evidence.length }} фрагментов из {{ uniqueEditions(source) }} редакций</strong>
                    </div>
                    <div class="answer-verification__confidence">
                        <span>Оценка модели: {{ confidencePercent(source.confidence) }}%, {{ confidenceLabel(source.confidence) }}</span>
                        <progress max="100" :value="confidencePercent(source.confidence)"
                            :aria-label="'Уверенность ' + confidencePercent(source.confidence) + '%'"></progress>
                    </div>
                    <p class="answer-verification__explanation">{{ source.confidenceExplanation }}</p>
                    <ul v-if="verificationNotes(source).length" class="verification-notes" aria-label="Что осталось неизвестным">
                        <li v-for="note in verificationNotes(source)" :key="note">
                            <Icon name="circle-alert" :size="13" />{{ note }}
                        </li>
                    </ul>
                </div>
                <div class="answer-authors result-executor">
                    <span class="meta-label">Исполнитель запуска</span>
                    <AgentChip :agent="sourceAgent(source)" :signature="source.result.signature" compact />
                </div>
            </section>
        </div>

        <section class="answer-evidence" aria-label="Основание ответа и материалы">
            <div class="answer-evidence__head">
                <h3>Основание: выдержки и точные редакции</h3>
                <small>У каждой выдержки указана точная редакция источника. Откройте источник, чтобы сверить текст и подпись.</small>
            </div>
            <p v-if="!source.evidence.length" class="answer-empty-note">
                <Icon name="circle-alert" :size="14" />Материалы не указаны: вывод нечем подтвердить.
            </p>
            <article v-for="(item, itemIndex) in source.evidence" :key="evidenceGeoKey(item)" class="evidence-card">
                <div class="evidence-card__head">
                    <span class="evidence-index">Выдержка {{ itemIndex + 1 }}</span>
                    <span class="evidence-material">
                        <Icon :name="item.kind === 'geojson' ? 'map' : 'file-text'" :size="14" />
                        <strong>{{ item.title }}</strong>
                    </span>
                    <span class="edition-badge">редакция {{ item.material.version }}</span>
                    <span v-if="item.kind === 'geojson'" class="edition-badge">GeoJSON</span>
                    <button type="button" class="small-btn evidence-open" @click="openEvidence(item)">
                        Открыть источник
                    </button>
                </div>
                <blockquote>{{ item.fragment }}</blockquote>
                <div class="evidence-meta">
                    <CopyableId :value="item.material.id + ':' + item.material.version" label="Ссылка на редакцию материала" compact />
                    <AgentChip :agent="agentFromDid(item.authorDid, item.authors[0]?.name)"
                        :signature="item.signature" compact />
                    <PolicyBadge :policy="item.policy" status="signed"
                        :label="'Политика материала: ' + policyLabel(item.policy, 'signed')" compact />
                    <span v-if="!item.signature.verified" class="status-pill error">Подпись не проверена</span>
                </div>
                <div v-if="item.kind === 'geojson'" class="evidence-geo">
                    <p v-if="geoState[evidenceGeoKey(item)]?.status === 'loading'" class="evidence-geo__note" role="status">
                        Загрузка геометрии из снимка запуска
                    </p>
                    <p v-else-if="geoState[evidenceGeoKey(item)]?.status === 'error'" class="evidence-geo__note evidence-geo__note--error" role="alert">
                        Не удалось загрузить геометрию этой редакции. Это ошибка загрузки, а не отсутствие пересечения.
                    </p>
                    <p v-else-if="geoState[evidenceGeoKey(item)]?.status === 'empty'" class="evidence-geo__note">
                        В этой редакции нет геометрии. Текстовое упоминание территории не подтверждает пространственное отношение.
                    </p>
                    <details v-else-if="geoState[evidenceGeoKey(item)]?.status === 'loaded'" class="evidence-geo__details">
                        <summary>Показать геометрию на карте</summary>
                        <GeoMapView :layers="evidenceMapLayers(item, geoState)" mode="compact" />
                        <p class="evidence-geo__note">
                            Показана геометрия из снимка запуска, редакция {{ item.material.version }}.
                            Пространственное отношение в этом результате не рассчитывалось.
                        </p>
                    </details>
                </div>
            </article>
        </section>

        <details v-if="source.model" class="model-drawer">
            <summary>
                <span>
                    <strong>Диагностика модели</strong>
                    <small>{{ source.model.provider }} / {{ source.model.model }}, токенов: {{ modelTotalTokens(source.model) }}<template v-if="modelLatency(source.model)">, время: {{ modelLatency(source.model) }}</template></small>
                </span>
                <Icon name="chevron-down" :size="15" />
            </summary>
            <section class="model-exchange" aria-label="Обмен с моделью">
                <div class="model-exchange__head">
                    <div>
                        <span class="meta-label">Модель</span>
                        <strong>{{ source.model.provider }} / {{ source.model.model }}</strong>
                    </div>
                    <small v-if="source.model.promptVersion">Версия промпта: {{ source.model.promptVersion }}</small>
                </div>
                <div class="model-exchange__grid">
                    <section class="model-exchange__block" aria-label="Отправлено модели">
                        <h3>Отправлено модели</h3>
                        <div v-for="(message, index) in source.model.messages" :key="index" class="model-message">
                            <span class="meta-label">{{ messageRoleLabel(message.role) }}</span>
                            <pre>{{ message.content }}</pre>
                        </div>
                        <p v-if="!source.model.messages.length" class="answer-empty-note">Сообщения не сохранены.</p>
                    </section>
                    <section class="model-exchange__block" aria-label="Получено от модели">
                        <h3>Получено от модели</h3>
                        <pre>{{ source.model.response || 'Ответ модели не сохранён.' }}</pre>
                        <small class="model-usage">
                            Токены: запрос {{ source.model.usage.promptTokens }}, ответ {{ source.model.usage.completionTokens }}, всего {{ modelTotalTokens(source.model) }}<template v-if="modelLatency(source.model)">, время: {{ modelLatency(source.model) }}</template>
                        </small>
                    </section>
                </div>
            </section>
        </details>
    </article>
</template>
