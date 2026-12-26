<script setup lang="ts">
import { computed, shallowRef, watch } from 'vue';
import type { GeoContextApi } from '../../api/api.ts';
import { dateLabel, indexLabels, type Material, type VersionRef } from '../../api/contract.ts';
import { agentOf, materialKindLabels, rightLabels, type ResearchStudy, type Statement } from '../../api/research-model.ts';
import CopyableId from '../../shared/CopyableId.vue';
import AgentChip from '../../shared/AgentChip.vue';
import Icon from '../../shared/Icon.vue';
import PolicyBadge from '../research/PolicyBadge.vue';

const props = defineProps<{
    api: GeoContextApi;
    item?: ResearchStudy;
    source?: VersionRef;
    studies: ResearchStudy[];
    statement?: Statement;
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
const editorAgent = computed(() => {
    const item = props.item;
    if (!item?.editorDid) return undefined;
    const author = item.authors.find(author => author.did === item.editorDid);
    if (author) return agentOf(author);
    if (item.owner.did === item.editorDid) return agentOf(item.owner);
    return agentOf({ did: item.editorDid });
});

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
                    <dt>ID</dt><dd><CopyableId :value="selectedMaterial.key.id" label="ID материала" compact /></dd>
                    <dt>Версия</dt><dd>{{ selectedMaterial.key.version }}</dd>
                    <dt>Имя</dt><dd>{{ selectedMaterial.name }}</dd>
                    <dt>Тип</dt><dd>{{ selectedMaterial.kind === 'geojson' ? 'GeoJSON' : 'Документ' }}</dd>
                    <dt>MIME</dt><dd>{{ selectedMaterial.mediaType }}</dd>
                    <dt>Статус индексации</dt><dd>{{ indexLabels[selectedMaterial.indexStatus] }}</dd>
                    <dt>Создан</dt><dd>{{ dateLabel(selectedMaterial.createdAt) }}</dd>
                    <dt>Создан (ISO)</dt><dd><CopyableId :value="selectedMaterial.createdAt" label="Время создания материала" compact /></dd>
                    <dt>В исследованиях</dt><dd>{{ usingStudies.length }}</dd>
                </dl>
            </details>
            <details open>
                <summary>В исследованиях</summary>
                <router-link v-for="study in usingStudies" :key="study.id" class="link-underline"
                    :to="'/research/' + study.id">{{ study.title }}</router-link>
                <small v-if="!usingStudies.length">Материал пока не привязан к вопросам.</small>
            </details>
            <div v-if="selectedMaterial" class="properties-links">
                <router-link :to="{ name: 'material', params: { id: source.id, version: source.version } }" class="small-btn">
                    <Icon :name="selectedMaterial.kind === 'geojson' ? 'map' : 'file-text'" :size="14" />Открыть материал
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
                        <AgentChip v-for="authorItem in item.authors" :key="authorItem.did" :agent="agentOf(authorItem)"
                            :role="authorItem.role" :signature="item.signatures.find(s => s.signerDid === authorItem.did)"
                            compact />
                    </div>
                    <PolicyBadge :policy="item.policy" :rights="item.rights" :status="item.status" compact />
                    <dl>
                        <template v-for="right in rightLabels" :key="right.key">
                            <dt><Icon :name="right.icon" :size="13" />{{ right.label }}</dt>
                            <dd>{{ item.policy.permissions[right.key] ? 'Да' : 'Нет' }}</dd>
                        </template>
                        <template v-for="(value, key) in item.policy.permissions" :key="key">
                            <template v-if="!['view', 'use', 'derive', 'supplement'].includes(String(key))">
                                <dt>{{ key }}</dt><dd>{{ value ? 'Да' : 'Нет' }}</dd>
                            </template>
                        </template>
                    </dl>
                    <small>
                        Основание прав: {{ item.rights.basis === 'author' ? 'права автора' : 'политика объекта' }}.
                        Дополнять: {{ item.rights.permissions.supplement ? 'можно' : 'нельзя' }}.
                    </small>
                </div>
            </details>
            <details open>
                <summary>Вопросы: {{ item.questions.length }}</summary>
                <small v-if="!item.questions.length">Вопросов нет.</small>
                <router-link v-for="(question, index) in item.questions" :key="question.id"
                    class="properties-entity-link"
                    :to="{ name: 'editor', params: { id: item.id }, query: { tab: 'questions' } }">
                    <Icon name="research" :size="14" />
                    <span>{{ index + 1 }}. {{ question.text || 'Вопрос без текста' }} ({{ question.materials.length }} матер.)</span>
                </router-link>
            </details>
            <details open>
                <summary>Материалы вопросов: {{ studyMaterials.length }}</summary>
                <small v-if="!studyMaterials.length">Материалов нет.</small>
                <router-link v-for="material in studyMaterials" :key="material.id + ':' + material.version"
                    class="properties-entity-link"
                    :to="{ name: 'material', params: { id: material.id, version: material.version } }">
                    <Icon :name="material.kind === 'geojson' ? 'map' : 'file-text'" :size="14" />
                    <span>{{ material.name }}, ред. {{ material.version }} ({{ materialKindLabels[material.kind] }})</span>
                </router-link>
            </details>
            <details open>
                <summary>Технические сведения</summary>
                <dl>
                    <dt>ID</dt><dd><CopyableId :value="item.id" label="ID исследования" compact /></dd>
                    <dt>Версия</dt><dd>{{ item.version }}</dd>
                    <dt>Статус</dt><dd>{{ item.status }}</dd>
                    <dt>ETag</dt><dd><CopyableId v-if="item.etag" :value="item.etag" label="ETag исследования" compact /><span v-else>нет</span></dd>
                    <dt>Редактор версии</dt><dd><AgentChip v-if="editorAgent" :agent="editorAgent" role="editor" compact /><span v-else>нет</span></dd>
                    <dt>Предыдущая версия</dt><dd><CopyableId v-if="item.previous" :value="item.previous.id + ':' + item.previous.version" label="Предыдущая версия исследования" compact /><span v-else>нет</span></dd>
                    <dt>Исходное исследование</dt><dd><CopyableId v-if="item.derivedFrom" :value="item.derivedFrom.id + ':' + item.derivedFrom.version" label="Исходное исследование" compact /><span v-else>нет</span></dd>
                    <dt>Происхождение</dt><dd>{{ item.origin.kind }}<template v-if="item.origin.source">: {{ item.origin.source.title || 'Источник' }}, версия {{ item.origin.source.version }} <CopyableId :value="item.origin.source.id + ':' + item.origin.source.version" label="Исходный объект" compact /></template></dd>
                    <dt>Изменено (ISO)</dt><dd><CopyableId :value="item.updatedAt" label="Время изменения исследования" compact /></dd>
                    <template v-if="run">
                        <dt>Текущий запуск</dt><dd><CopyableId :value="run" label="ID текущего запуска" compact /></dd>
                    </template>
                    <template v-if="item.latestSuccessfulRunId">
                        <dt>Последний успешный запуск</dt><dd><CopyableId :value="item.latestSuccessfulRunId" label="ID успешного запуска" compact /></dd>
                    </template>
                    <dt>Владелец</dt><dd>{{ item.owner.name }} <CopyableId :value="item.owner.did" label="DID владельца" compact /></dd>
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
                <router-link :to="{ name: 'editor', params: { id: item.id }, query: { tab: 'questions' } }" class="small-btn">
                    <Icon name="research" :size="14" />Открыть исследование
                </router-link>
                <router-link v-if="statement" class="small-btn"
                    :to="{ name: 'statement', params: { id: statement.id, version: statement.version } }">
                    <Icon name="statement" :size="14" />Открыть утверждение
                </router-link>
                <router-link v-else-if="item.latestSuccessfulRunId" class="small-btn"
                    :to="{ name: 'result', params: { id: item.id, run: item.latestSuccessfulRunId } }">
                    <Icon name="file-text" :size="14" />Открыть результат
                </router-link>
            </div>
        </template>
        <p v-else class="page-empty">Выберите исследование или материал, чтобы посмотреть свойства.</p>
    </div>
</template>
