<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref, shallowRef, watch } from 'vue';

import { NButton, NAlert, NModal } from 'naive-ui';
import { ApiError, type GeoContextApi } from '../../api/api.ts';
import { supportedField, type Content, type FieldValue, type FormDefinition, type VersionRef } from '../../api/contract.ts';
import { draftWriter } from './draft.ts';
import SchemaForm from '../../schemas/SchemaForm.vue';
import Runs from '../runs/Runs.vue';
import Library from '../library/Library.vue';
import { settings } from '../../shared/settings.ts';

const props = defineProps<{ api: GeoContextApi; demo: boolean; id?: string; active: boolean; uid: number; run?: string }>();
const emit = defineEmits<{ expired: []; saved: [id: string]; refresh: []; report: [id: string]; map: []; document: [key: VersionRef]; inspect: [key: VersionRef]; search: [key: VersionRef]; event: [text: string, error: boolean] }>();
const picker = ref(false);
const runs = ref<InstanceType<typeof Runs>>();
const schema = shallowRef<FormDefinition>();
const values = shallowRef(new Map<string, FieldValue>());
const materials = shallowRef<VersionRef[]>([]);
const study = shallowRef<VersionRef>();
const locked = ref(false);
const incomplete = computed(() => schema.value?.fields.some(f =>
    f.required && !String(values.value.get(f.id) ?? '').trim()) ?? true);
const status = ref('');
const error = ref('');
const conflict = ref(false);
const dirty = ref(false);
const blocked = computed(() => schema.value?.fields.some(f => f.required && !supportedField(f)));
let base: Content;
let write: ReturnType<typeof draftWriter>;
let timer: ReturnType<typeof setTimeout>;
let saving: Promise<void> | undefined;

let disposed = false;
let revision = 0;
let savedId = '';
let loadNumber = 0;

async function load() {
    const current = ++loadNumber;
    error.value = '';
    try {
        const saved = props.id ? await props.api.get(String(props.id)) : undefined;
        const form = await props.api.form(saved?.data.form);
        if (current !== loadNumber) return;
        schema.value = form;
        base = saved?.data ?? { title: '', form: { id: form.schemaId, version: form.schemaVersion },
            favorite: false, archived: false, values: {}, materials: [] };
        values.value = new Map(Object.entries(base.values));
        materials.value = base.materials;
        study.value = saved?.data.key;
        write = draftWriter(props.api, saved);
        savedId = saved?.data.key.id ?? '';
        status.value = saved ? 'Сохранено, версия ' + saved.data.key.version : 'Черновик появится после первого изменения';
        conflict.value = dirty.value = false;
        if (saved) emit('refresh');
    } catch (e) {
        if (e instanceof ApiError && e.status === 401) emit('expired');
        else error.value = 'Не удалось открыть исследование или его форму.';
    }
}

function changed() {
    revision++;
    dirty.value = true;
    status.value = 'Есть изменения';
    clearTimeout(timer);
    if (!error.value) timer = setTimeout(flush, settings.autosaveDelay);
}

async function drain() {
    error.value = '';
    while (dirty.value && !disposed && !blocked.value) {
        const current = revision;
        const form = schema.value!;
        status.value = 'Сохранение';
        try {
            const result = await write({
                title: String(values.value.get('name') ?? '').trim() || 'Без названия',
                form: { id: form.schemaId, version: form.schemaVersion }, values: Object.fromEntries(values.value),
                materials: materials.value, archived: base.archived, favorite: base.favorite,
            });
            study.value = result?.data.key;
            dirty.value = current !== revision;
            status.value = result ? 'Сохранено, версия ' + result.data.key.version : 'Пустой черновик';
            if (result && !disposed) {
                savedId = result.data.key.id;
                emit('saved', savedId);
            }
        } catch (e) {
            if (e instanceof ApiError && e.status === 401) emit('expired');
            conflict.value = e instanceof ApiError && e.status === 412;
            status.value = 'Не сохранено';
            error.value = conflict.value ? 'Исследование изменилось в другой вкладке. Скопируйте нужные правки перед загрузкой новой версии.'
                : 'Сохранение не удалось. Введённые данные остались на странице.';
            break;
        }
    }
}

function flush() {
    clearTimeout(timer);
    return saving ??= drain().finally(() => { saving = undefined; });
}

async function refreshSchema() {
    try {
        const form = await props.api.form();
        error.value = '';
        if (schema.value?.schemaVersion !== form.schemaVersion) {
            schema.value = form;
            if (savedId && !blocked.value) changed();
        }
    } catch {
        error.value = 'Не удалось обновить схему.';
    }
}

function unload(e: BeforeUnloadEvent) {
    if (dirty.value) e.preventDefault();
}
async function canLeave() {
    if (dirty.value && !error.value) await flush();
    return !dirty.value || confirm('Покинуть страницу и потерять несохранённые изменения?');
}
watch(error, text => { if (text) emit('event', text, true); });
function section(name: string) {
    if (name === 'materials' && !locked.value && !blocked.value) picker.value = true;
    else document.getElementById(name + '-' + props.uid)?.scrollIntoView();
}
defineExpose({ canLeave, flush, dirty, locked, load, status, schema, values, materials, section, runs });
onMounted(() => {
    window.addEventListener('beforeunload', unload);
    void load();
});
onUnmounted(() => {
    disposed = true;
    clearTimeout(timer);

    window.removeEventListener('beforeunload', unload);
});
</script>

<template>
    <div class="stack">
        <div class="panel-heading">
            <span class="save" role="status">{{ status || 'Загрузка' }}</span>
            <router-link to="/">Все исследования</router-link>
        </div>
        <n-alert v-if="error" type="error">
            {{ error }}
            <n-button v-if="conflict" @click="load">Загрузить последнюю версию</n-button>
            <n-button v-else @click="!schema ? load() : dirty ? flush() : refreshSchema()">Повторить</n-button>
        </n-alert>
        <template v-if="schema">
            <n-alert v-if="blocked" type="warning">Для изменения обязательных полей обновите кабинет.</n-alert>
            <div :id="'task-' + uid" class="panel stack">
                <div class="panel-heading">
                    <h2>{{ schema.title }}</h2>
                    <n-button v-if="demo" size="small" secondary :disabled="dirty || locked" @click="refreshSchema">Обновить схему</n-button>
                </div>
                <div :inert="blocked || locked">
                    <schema-form :prefix="uid" :model-value="values" :definition="schema" @update:model-value="values = $event; changed()" />
                </div>
            </div>
            <div class="actions">
                <n-button :disabled="!!blocked || locked" @click="picker = true">Материалы исследования: {{ materials.length }}</n-button>
                <n-button :disabled="!study" @click="emit('map')">Карта</n-button>
            </div>
            <n-modal v-model:show="picker" preset="card" title="Материалы исследования" style="width:min(920px,95vw)">
                <div class="picker" :inert="blocked || locked">
                    <Library :api="api" :demo="demo" :selected="materials" @expired="emit('expired')"
                        @inspect="picker = false; emit('inspect', $event)" @search="picker = false; emit('search', $event)"
                        @document="emit('document', $event); picker = false" @refresh="emit('refresh')"
                        @change="materials = $event; changed()" />
                </div>
            </n-modal>
            <Runs ref="runs" :active="active" :key="study?.id" :uid="uid" :run="run" :api="api" :demo="demo" :study="study"
                :disabled="dirty || incomplete || !!blocked || !!error" @lock="locked = $event"
                @expired="emit('expired')" @refresh="load(); emit('refresh')" @report="emit('report', $event)"
                @event="(text, failed) => emit('event', text, failed)" />
        </template>
    </div>
</template>
