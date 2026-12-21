<script setup lang="ts">
import { shallowRef, watch } from 'vue';
import type { GeoContextApi } from '../api/api.ts';
import { supportedField, type FormDefinition, dateLabel, indexLabels, type Material, type Research, type VersionRef } from '../api/contract.ts';

const props = defineProps<{ api: GeoContextApi; item?: Research; source?: VersionRef; studies: Research[];
    attributes?: Record<string, unknown>; run?: string }>();
const emit = defineEmits<{ source: [key: VersionRef]; event: [text: string, error: boolean] }>();
const fields = shallowRef<FormDefinition['fields']>([]);
function display(field: FormDefinition['fields'][number]) {
    const value = props.item?.values[field.id];
    const supported = supportedField(field);
    if (supported?.kind === 'select') return supported.options.find(o => o.value === value)?.label ?? value ?? 'Не задано';
    if (typeof value === 'boolean') return value ? 'Да' : 'Нет';
    return value === null || value === undefined || value === '' ? 'Не задано' : value;
}
const versions = shallowRef<Material[]>([]);
const names = shallowRef<string[]>([]);
watch(() => [props.item, props.source] as const, async ([item, source], _, cleanup) => {
    let active = true;
    cleanup(() => { active = false; });
    fields.value = [];
    versions.value = [];
    names.value = [];
    try {
        if (source) {
            const result = await props.api.versions(source.id);
            if (active) versions.value = result;
        } else if (item) {
            const form = await props.api.form(item.form);
            const list = await Promise.all(item.materials.map(k => props.api.material(k)));
            if (active) {
                fields.value = form.fields;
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
                <dl v-for="m in versions.filter(m => m.key.version === source?.version)" :key="m.key.id">
                    <dt>Формат</dt><dd>{{ m.mediaType }}</dd>
                    <dt>Индекс</dt><dd>{{ indexLabels[m.indexStatus] }}</dd>
                    <dt>Создан</dt><dd>{{ dateLabel(m.createdAt) }}</dd>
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
                    <dt v-if="run">Запуск</dt><dd v-if="run">{{ run }}</dd>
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
            <details><summary>Технические сведения</summary>{{ item.key.id }}, форма {{ item.form.id }} v{{ item.form.version }}</details>
        </template>
        <p v-else>Выберите строку исследования или откройте материал.</p>
    </div>
</template>
