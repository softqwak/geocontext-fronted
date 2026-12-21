<script setup lang="ts">
import { computed, shallowRef, watch } from 'vue';
import type { GeoContextApi } from '../api/api.ts';
import { supportedField, type FormDefinition, dateLabel, indexLabels, type Material, type Research, type VersionRef } from '../api/contract.ts';
import CopyableId from '../shared/CopyableId.vue';

const props = defineProps<{ api: GeoContextApi; item?: Research; source?: VersionRef; studies: Research[];
    attributes?: Record<string, unknown>; run?: string }>();
const emit = defineEmits<{ source: [key: VersionRef]; event: [text: string, error: boolean] }>();
const fields = shallowRef<FormDefinition['fields']>([]);
const form = shallowRef<FormDefinition>();
function display(field: FormDefinition['fields'][number]) {
    const value = props.item?.values[field.id];
    const supported = supportedField(field);
    if (supported?.kind === 'select') return supported.options.find(o => o.value === value)?.label ?? value ?? 'Не задано';
    if (typeof value === 'boolean') return value ? 'Да' : 'Нет';
    return value === null || value === undefined || value === '' ? 'Не задано' : value;
}
const versions = shallowRef<Material[]>([]);
const names = shallowRef<string[]>([]);
const selectedMaterial = computed(() => props.source
    ? versions.value.find(m => m.key.version === props.source?.version) : undefined);
const usingStudies = computed(() => props.source
    ? props.studies.filter(s => s.materials.some(k => k.id === props.source!.id)).length : 0);
watch(() => [props.item, props.source] as const, async ([item, source], _, cleanup) => {
    let active = true;
    cleanup(() => { active = false; });
    form.value = undefined;
    fields.value = [];
    versions.value = [];
    names.value = [];
    try {
        if (source) {
            const result = await props.api.versions(source.id);
            if (active) versions.value = result;
        } else if (item) {
            const definition = await props.api.form(item.form);
            const list = await Promise.all(item.materials.map(k => props.api.material(k)));
            if (active) {
                form.value = definition;
                fields.value = definition.fields;
                names.value = list.map(m => m.name);
            }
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
                    <dt>В исследованиях</dt><dd>{{ usingStudies }}</dd>
                </dl>
            </details>
            <details open>
                <summary>В исследованиях</summary>
                <router-link v-for="s in studies.filter(s => s.materials.some(k => k.id === source?.id && k.version === source.version))"
                    :key="s.key.id" :to="'/research/' + s.key.id">{{ s.title }}</router-link>
            </details>
        </template>
        <template v-else-if="item">
            <details open>
                <summary>Основные</summary>
                <dl>
                    <dt>Название</dt><dd><strong>{{ item.title }}</strong></dd>
                    <dt>Версия</dt><dd>{{ item.key.version }}</dd>
                    <dt>Изменено</dt><dd>{{ dateLabel(item.updatedAt) }}</dd>
                </dl>
            </details>
            <details open>
                <summary>Атрибуты</summary>
                <dl><template v-for="f in fields.filter(f => f.id !== 'name')" :key="f.id">
                    <dt>{{ f.label }}</dt><dd>{{ display(f) }}</dd>
                </template></dl>
            </details>
            <details open>
                <summary>Материалы: {{ item.materials.length }}</summary>
                <button v-for="(k,i) in item.materials" :key="k.id" @click="emit('source', k)">
                    {{ names[i] ?? k.id }}, ред. {{ k.version }}
                </button>
            </details>
            <details open>
                <summary>Технические сведения</summary>
                <dl>
                    <dt>ID</dt><dd><CopyableId :value="item.key.id" label="ID исследования" /></dd>
                    <dt>Версия</dt><dd>{{ item.key.version }}</dd>
                    <template v-if="form?.title">
                        <dt>Форма</dt><dd>{{ form.title }}</dd>
                    </template>
                    <dt>ID формы</dt><dd><CopyableId :value="item.form.id" label="ID формы" /></dd>
                    <dt>Версия формы</dt><dd>{{ item.form.version }}</dd>
                    <template v-if="form">
                        <dt>ID схемы</dt><dd><CopyableId :value="form.schemaId" label="ID схемы" /></dd>
                        <dt>Версия схемы</dt><dd>{{ form.schemaVersion }}</dd>
                        <dt>Версия формата</dt><dd>{{ form.formatVersion }}</dd>
                    </template>
                    <dt>Изменено</dt><dd>{{ dateLabel(item.updatedAt) }}</dd>
                    <dt>Изменено (ISO)</dt><dd><code class="identifier">{{ item.updatedAt }}</code></dd>
                    <template v-if="run">
                        <dt>Текущий запуск</dt><dd><CopyableId :value="run" label="ID текущего запуска" /></dd>
                    </template>
                    <template v-if="item.latestSuccessfulRunId">
                        <dt>Последний успешный запуск</dt><dd><CopyableId :value="item.latestSuccessfulRunId" label="ID успешного запуска" /></dd>
                    </template>
                    <dt>Материалов</dt><dd>{{ item.materials.length }}</dd>
                </dl>
            </details>
        </template>
        <p v-else>Выберите строку исследования или откройте материал.</p>
    </div>
</template>
