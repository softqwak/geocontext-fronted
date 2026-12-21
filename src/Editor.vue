<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref, shallowRef, watch } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import { NButton, NAlert } from 'naive-ui';
import { ApiError, type GeoContextApi } from './api.ts';
import { supportedField, type Content, type FieldValue, type FormDefinition, type VersionRef } from './contract.ts';
import { draftWriter } from './draft.ts';
import SchemaForm from './SchemaForm.vue';
import Runs from './Runs.vue';
import GeoMap from './GeoMap.vue';
import Library from './Library.vue';

const props = defineProps<{ api: GeoContextApi; demo: boolean }>();
const emit = defineEmits<{ expired: [] }>();
const route = useRoute();
const router = useRouter();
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
let leaving = false;
let disposed = false;
let revision = 0;
let savedId = '';
let loadNumber = 0;

async function load() {
    const current = ++loadNumber;
    error.value = '';
    try {
        const saved = route.params.id ? await props.api.get(String(route.params.id)) : undefined;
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
        status.value = saved ? 'Сохранено · версия ' + saved.data.key.version : 'Черновик появится после первого изменения';
        conflict.value = dirty.value = false;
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
    if (!error.value) timer = setTimeout(flush, 400);
}

async function drain() {
    error.value = '';
    while (dirty.value && !disposed && !blocked.value) {
        const current = revision;
        const form = schema.value!;
        status.value = 'Сохранение…';
        try {
            const result = await write({
                title: String(values.value.get('name') ?? '').trim() || 'Без названия',
                form: { id: form.schemaId, version: form.schemaVersion }, values: Object.fromEntries(values.value),
                materials: materials.value, archived: base.archived, favorite: base.favorite,
            });
            study.value = result?.data.key;
            dirty.value = current !== revision;
            status.value = result ? 'Сохранено · версия ' + result.data.key.version : 'Пустой черновик';
            if (result && !savedId && !disposed) {
                savedId = result.data.key.id;
                if (!leaving) void router.replace({ name: 'editor', params: { id: savedId } });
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
    leaving = true;
    if (dirty.value && !error.value) await flush();
    leaving = false;
    return !dirty.value || confirm('Покинуть страницу и потерять несохранённые изменения?');
}
defineExpose({ canLeave });
const unregister = router.beforeEach(to => {
    if (to.name === 'editor' && to.params.id === savedId) return true;
    return canLeave();
});
watch(() => route.path, () => {
    if (route.name === 'form' || (route.name === 'editor' && savedId !== route.params.id)) {
        locked.value = false;
        study.value = undefined;
        schema.value = undefined;
        dirty.value = false;
        status.value = '';
        void load();
    }
});
onMounted(() => {
    window.addEventListener('beforeunload', unload);
    void load();
});
onUnmounted(() => {
    disposed = true;
    clearTimeout(timer);
    unregister();
    window.removeEventListener('beforeunload', unload);
});
</script>

<template>
    <div class="stack">
        <div class="panel-heading">
            <span class="save" role="status">{{ status || 'Загрузка…' }}</span>
            <router-link to="/">Все исследования</router-link>
        </div>
        <n-alert v-if="error" type="error">
            {{ error }}
            <n-button v-if="conflict" @click="load">Загрузить последнюю версию</n-button>
            <n-button v-else @click="!schema ? load() : dirty ? flush() : refreshSchema()">Повторить</n-button>
        </n-alert>
        <template v-if="schema">
            <n-alert v-if="blocked" type="warning">Для изменения обязательных полей обновите кабинет.</n-alert>
            <div id="task" class="panel stack">
                <div class="panel-heading">
                    <h2>{{ schema.title }}</h2>
                    <n-button v-if="demo" size="small" secondary :disabled="dirty || locked" @click="refreshSchema">Обновить схему</n-button>
                </div>
                <div :inert="blocked || locked">
                    <schema-form :model-value="values" :definition="schema" @update:model-value="values = $event; changed()" />
                </div>
            </div>
            <div id="materials" :inert="blocked || locked">
                <Library :api="api" :demo="demo" :selected="materials" @expired="emit('expired')"
                    @change="materials = $event; changed()" />
            </div>
            <section id="map" class="panel stack">
                <h2>Карта</h2>
                <GeoMap :api="api" :refs="materials" />
            </section>
            <Runs :key="study?.id" :api="api" :demo="demo" :study="study"
                :disabled="dirty || incomplete || !!blocked || !!error" @lock="locked = $event"
                @expired="emit('expired')" @refresh="load" />
        </template>
    </div>
</template>
