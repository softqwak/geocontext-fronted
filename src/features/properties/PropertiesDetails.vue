<script setup lang="ts">
import { computed, shallowRef, watch } from 'vue';
import type { GeoContextApi } from '../../api/api.ts';
import { dateLabel, indexLabels, type Material, type VersionRef } from '../../api/contract.ts';
import { agentOf, materialKindLabels, rightLabels, type ResearchStudy } from '../../api/research-model.ts';
import CopyableId from '../../shared/CopyableId.vue';
import AuthorChip from '../research/AuthorChip.vue';
import PolicyBadge from '../research/PolicyBadge.vue';

const props = defineProps<{
    api: GeoContextApi;
    item?: ResearchStudy;
    source?: VersionRef;
    studies: ResearchStudy[];
    attributes?: Record<string, unknown>;
    run?: string;
}>();
const emit = defineEmits<{ source: [key: VersionRef]; event: [text: string, error: boolean] }>();

const versions = shallowRef<Material[]>([]);
const selectedMaterial = computed(() => props.source
    ? versions.value.find(m => m.key.version === props.source?.version) : undefined);
const usingStudies = computed(() => {
    const source = props.source;
    if (!source) return [];
    return props.studies.filter(study => study.questions.some(question => question.materials.some(material => material.id === source.id)));
});
const studyMaterials = computed(() => props.item
    ? props.item.questions.flatMap(question => question.materials) : []);

watch(() => [props.item, props.source] as const, async ([, source], _, cleanup) => {
    let active = true;
    cleanup(() => { active = false; });
    versions.value = [];
    try {
        if (source) {
            const result = await props.api.versions(source.id);
            if (active) versions.value = result;
        }
    } catch { if (active) emit('event', 'Не удалось прочитать свойства', true); }
}, { immediate: true });
</script>

<template>
    <div class="properties">
        <details v-if="attributes" open>
            <summary>Атрибуты объекта</summary>
            <dl><template v-for="(v,k) in attributes" :key="k"><dt>{{ k }}</dt><dd>{{ v }}</dd></template></dl>
        </details>
        <template v-if="source">
            <details open>
                <summary>Материал</summary>
                <select :value="source.version" aria-label="Версия документа"
                    @change="emit('source', { id: source.id, version: Number(($event.target as HTMLSelectElement).value) })">
                    <option v-for="m in versions" :key="m.key.version" :value="m.key.version">
                        Версия {{ m.key.version }}: {{ m.name }}
                    </option>
                </select>
            </details>
            <details v-if="selectedMaterial" open>
                <summary>Технические сведения</summary>
                <dl>
                    <dt>ID</dt><dd><CopyableId :value="selectedMaterial.key.id" label="ID материала" /></dd>
                    <dt>Версия</dt><dd>{{ selectedMaterial.key.version }}</dd>
                    <dt>Имя</dt><dd>{{ selectedMaterial.name }}</dd>
                    <dt>Тип</dt><dd>{{ selectedMaterial.kind === 'geojson' ? 'GeoJSON' : 'Документ' }}</dd>
                    <dt>MIME</dt><dd>{{ selectedMaterial.mediaType }}</dd>
                    <dt>Статус индексации</dt><dd>{{ indexLabels[selectedMaterial.indexStatus] }}</dd>
                    <dt>Создан</dt><dd>{{ dateLabel(selectedMaterial.createdAt) }}</dd>
                    <dt>Создан (ISO)</dt><dd><code class="identifier">{{ selectedMaterial.createdAt }}</code></dd>
                    <dt>В исследованиях</dt><dd>{{ usingStudies.length }}</dd>
                </dl>
            </details>
            <details open>
                <summary>В исследованиях</summary>
                <router-link v-for="study in usingStudies" :key="study.id" :to="'/research/' + study.id">{{ study.title }}</router-link>
                <small v-if="!usingStudies.length">Материал пока не привязан к вопросам.</small>
            </details>
            <div v-if="selectedMaterial" class="properties-links">
                <router-link :to="{ name: 'material', params: { id: source.id, version: source.version } }" class="small-btn">
                    Открыть материал
                </router-link>
            </div>
        </template>
        <template v-else-if="item">
            <details open>
                <summary>Основные</summary>
                <dl>
                    <dt>Название</dt><dd><strong>{{ item.title || 'Без названия' }}</strong></dd>
                    <dt>Версия</dt><dd>{{ item.version }}</dd>
                    <dt>Изменено</dt><dd>{{ dateLabel(item.updatedAt) }}</dd>
                    <dt>Владелец</dt><dd>{{ item.owner.name }}</dd>
                    <dt>Доступ</dt><dd>{{ item.owned ? 'Собственное' : 'Контрагент' }}</dd>
                    <dt>Архив</dt><dd>{{ item.archived ? 'Да' : 'Нет' }}</dd>
                </dl>
            </details>
            <details open>
                <summary>Авторы и политика</summary>
                <div class="stack">
                    <div class="actions">
                        <span v-if="!item.authors.length" class="draft-author">Черновик без подписи</span>
                        <AuthorChip v-for="authorItem in item.authors" :key="authorItem.did" :agent="agentOf(authorItem)"
                            :role="authorItem.role" :signature="item.signatures.find(s => s.signerDid === authorItem.did)"
                            compact />
                    </div>
                    <PolicyBadge :policy="item.policy" :rights="item.rights" :status="item.status" compact />
                    <dl>
                        <template v-for="right in rightLabels" :key="right.key">
                            <dt>{{ right.label }}</dt><dd>{{ item.policy.permissions[right.key] ? 'Да' : 'Нет' }}</dd>
                        </template>
                        <template v-for="(value, key) in item.policy.permissions" :key="key">
                            <template v-if="!['view', 'use', 'derive', 'supplement'].includes(String(key))">
                                <dt>{{ key }}</dt><dd>{{ value ? 'Да' : 'Нет' }}</dd>
                            </template>
                        </template>
                    </dl>
                    <small>Действующие права: basis={{ item.rights.basis }}, supplement={{ !!item.rights.permissions.supplement }}</small>
                </div>
            </details>
            <details open>
                <summary>Вопросы: {{ item.questions.length }}</summary>
                <div v-for="(question, index) in item.questions" :key="question.id" class="inspector-question">
                    {{ index + 1 }}. {{ question.text || 'Вопрос без текста' }} ({{ question.materials.length }} матер.)
                </div>
            </details>
            <details open>
                <summary>Материалы вопросов: {{ studyMaterials.length }}</summary>
                <small v-if="!studyMaterials.length">Материалов нет.</small>
                <div v-for="material in studyMaterials" :key="material.id + ':' + material.version" class="file-line">
                    <span class="node">{{ material.name }}, ред. {{ material.version }} ({{ materialKindLabels[material.kind] }})</span>
                </div>
            </details>
            <details open>
                <summary>Технические сведения</summary>
                <dl>
                    <dt>ID</dt><dd><CopyableId :value="item.id" label="ID исследования" /></dd>
                    <dt>Версия</dt><dd>{{ item.version }}</dd>
                    <dt>Статус</dt><dd>{{ item.status }}</dd>
                    <dt>ETag</dt><dd><code class="identifier">{{ item.etag ?? 'нет' }}</code></dd>
                    <dt>Редактор версии</dt><dd><CopyableId v-if="item.editorDid" :value="item.editorDid" label="DID редактора" /><span v-else>нет</span></dd>
                    <dt>previous</dt><dd>{{ item.previous ? item.previous.id + ':' + item.previous.version : 'нет' }}</dd>
                    <dt>derivedFrom</dt><dd>{{ item.derivedFrom ? item.derivedFrom.id + ':' + item.derivedFrom.version : 'нет' }}</dd>
                    <dt>Происхождение</dt><dd>{{ item.origin.kind }}<template v-if="item.origin.source">: {{ item.origin.source.title }} ({{ item.origin.source.id }}, версия {{ item.origin.source.version }})</template></dd>
                    <dt>Изменено (ISO)</dt><dd><code class="identifier">{{ item.updatedAt }}</code></dd>
                    <template v-if="run">
                        <dt>Текущий запуск</dt><dd><CopyableId :value="run" label="ID текущего запуска" /></dd>
                    </template>
                    <template v-if="item.latestSuccessfulRunId">
                        <dt>Последний успешный запуск</dt><dd><CopyableId :value="item.latestSuccessfulRunId" label="ID успешного запуска" /></dd>
                    </template>
                    <dt>DID владельца</dt><dd><CopyableId :value="item.owner.did" label="DID владельца" /></dd>
                </dl>
            </details>
            <details v-if="item.extraSchema?.length">
                <summary>Дополнительные поля</summary>
                <dl>
                    <template v-for="field in item.extraSchema" :key="field.id">
                        <dt>{{ field.label }}</dt><dd>{{ item.extraFields?.[field.id] ?? 'Не задано' }}</dd>
                    </template>
                </dl>
            </details>
            <div class="properties-links">
                <router-link :to="{ name: 'editor', params: { id: item.id } }" class="small-btn">Открыть исследование</router-link>
                <router-link v-if="item.latestSuccessfulRunId" class="small-btn"
                    :to="{ name: 'result', params: { id: item.id, run: item.latestSuccessfulRunId } }">Открыть утверждение</router-link>
            </div>
        </template>
        <p v-else class="page-empty">Выберите исследование или материал, чтобы посмотреть свойства.</p>
    </div>
</template>
