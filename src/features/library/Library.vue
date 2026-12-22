<script setup lang="ts">
import { onMounted, onUnmounted, ref, shallowRef, watch } from 'vue';
import MaterialActions from './MaterialActions.vue';
import { NButton, NAlert } from 'naive-ui';
import { ApiError, type GeoContextApi } from '../../api/api.ts';
import { dateLabel, indexLabels, type Material, type Mode, type VersionRef } from '../../api/contract.ts';
import Icon from '../../shared/Icon.vue';

const props = defineProps<{ api: GeoContextApi; selected?: VersionRef[]; demo: boolean }>();
const emit = defineEmits<{ change: [values: VersionRef[]]; expired: []; document: [key: VersionRef]; inspect: [key: VersionRef]; search: [key: VersionRef]; refresh: [] }>();
const latest = ref<Material[]>([]);
const versions = ref(new Map<string, Material[]>());
const choice = ref<Record<string, number>>(Object.create(null));
const query = ref('');
const kind = ref('');
const focused = ref('');
function focusMaterial(key: VersionRef) {
    focused.value = key.id;
    query.value = kind.value = '';
    choice.value[key.id] = key.version;
    void refresh();
}
defineExpose({ query, refresh, focusMaterial });
const mode = ref<Mode>('fulltext');
const excerpts = ref<Map<string, string>>();
const error = ref('');
const notice = ref('');
const uploading = ref(false);
const pending = shallowRef<{ file: File; key: string; previous?: VersionRef }>();
const loading = ref(false);
let request = 0;
let catalog = 0;

function fail(e: unknown) {
    if (e instanceof ApiError && e.status === 401) emit('expired');
    error.value = e instanceof ApiError && e.status === 409 ? 'Редакция устарела. Выберите файл ещё раз.'
        : e instanceof ApiError && [413,422].includes(e.status) ? 'Проверьте размер и формат файла.'
        : 'Не удалось получить или сохранить материалы. Проверьте подключение и свободное место.';
}

async function refresh() {
    const current = ++catalog;
    loading.value = true;
    error.value = '';
    try {
        const list = await props.api.materials();
        const all = await Promise.all(list.map(async m => [m.key.id, await props.api.versions(m.key.id)] as const));
        if (current !== catalog) return;
        latest.value = list;
        versions.value = new Map(all);
        await search();
    } catch (e) {
        if (current === catalog) {
            fail(e);
            loading.value = false;
        }
    }
}

async function search() {
    const current = ++request;
    loading.value = true;
    try {
        const hits = query.value.trim() ? await props.api.search(query.value.trim(), mode.value) : null;
        if (current === request) excerpts.value = hits ? new Map(hits.map(h => [h.material.key.id, h.excerpt])) : undefined;
    } catch (e) {
        if (current === request) fail(e);
    } finally {
        if (current === request) loading.value = false;
    }
}

function attach(key: VersionRef) {
    emit('change', [...(props.selected ?? []).filter(k => k.id !== key.id), key]);
}
function selectedVersion(id: string) {
    return props.selected?.find(k => k.id === id)?.version;
}
function pick(event: Event, previous?: VersionRef) {
    const input = event.target as HTMLInputElement;
    const file = input.files?.[0];
    input.value = '';
    if (!file) return;
    pending.value = { file, previous, key: crypto.randomUUID() };
    void upload();
}
async function upload() {
    if (!pending.value || uploading.value) return;
    const { file, previous, key } = pending.value;
    uploading.value = true;
    notice.value = error.value = '';
    try {
        const material = await props.api.upload(file, key, previous);
        emit('refresh');
        pending.value = undefined;
        query.value = '';
        choice.value[material.key.id] = material.key.version;
        if (!previous && props.selected) attach(material.key);
        notice.value = material.name + ', редакция ' + material.key.version + ' в библиотеке';
        await refresh();
    } catch (e) {
        if (e instanceof ApiError && [409,413,422].includes(e.status)) {
            pending.value = undefined;
            await refresh();
        }
        fail(e);
    } finally {
        uploading.value = false;
    }
}
watch([query, mode], () => { if (!uploading.value) void search(); });
onMounted(() => {
    void refresh();
    window.addEventListener('focus', refresh);
});
onUnmounted(() => window.removeEventListener('focus', refresh));
</script>

<template>
    <section class="panel stack">
        <h2 v-if="selected">Материалы исследования: {{ selected.length }}</h2>
        <div v-for="item in selected" :key="item.id" class="selected stack">
            <div class="panel-heading">
                <MaterialActions :api="api" :source="item" attached
                    :label="(versions.get(item.id)?.find(m => m.key.version === item.version)?.name ?? item.id) + ', ред. ' + item.version"
                    @open="emit('document',$event)" @inspect="emit('inspect',$event)" @search="emit('search',$event)"
                    @version="attach" @exclude="emit('change', selected!.filter(k => k.id !== item.id))" @error="fail(null)" />
                <n-button size="small" @click="emit('change', selected!.filter(k => k.id !== item.id))">Исключить</n-button>
            </div>
            <template v-for="m in latest" :key="m.key.id">
                <div v-if="m.key.id === item.id && m.key.version > item.version" class="actions">
                    Доступна редакция {{ m.key.version }}
                    <n-button size="small" secondary type="primary" @click="attach(m.key)">Обновить ссылку</n-button>
                </div>
            </template>
        </div>
        <div class="panel-heading">
            <h2>Личная библиотека</h2>
            <div class="actions">
                <label class="action action--primary upload">
                    <Icon name="upload" :size="14" />Загрузить файл
                    <input type="file" :disabled="uploading" @change="pick($event)" />
                </label>
                <n-button @click="refresh" :loading="loading">
                    <template #icon><Icon name="refresh-cw" /></template>
                    Обновить
                </n-button>
            </div>
        </div>
        <small v-if="demo">Только учебные TXT, MD и GeoJSON до 200 КБ. Файлы останутся в этом браузере после выхода.</small>
        <div class="actions">
            <button v-if="focused" @click="focused = ''">Все материалы <Icon name="x" :size="13" /></button>
            <input v-model="query" @input="focused = ''" type="search" aria-label="Поиск материалов" placeholder="Поиск по библиотеке" />
            <select v-model="kind" aria-label="Тип материала"><option value="">Все типы</option><option value="document">Документы</option><option value="geojson">GeoJSON</option></select>
            <select v-model="mode" aria-label="Способ поиска">
                <option value="fulltext">Полнотекстовый</option>
                <option value="semantic">Смысловой</option>
            </select>
        </div>
        <small v-if="demo && mode === 'semantic'">Учебные связи слов для индексированных материалов. Попробуйте «сквер».</small>
        <n-alert v-if="error" type="error">{{ error }}
            <n-button v-if="pending" @click="upload">Повторить загрузку</n-button>
        </n-alert>
        <div v-if="notice" role="status">{{ notice }}</div>
        <p v-if="!loading && !(excerpts?.size ?? latest.length)">Материалов не найдено</p>
        <article v-for="m in latest.filter(x => (!focused || focused === x.key.id) && (!kind || x.kind === kind) && (!excerpts || excerpts.has(x.key.id)))" :key="m.key.id" class="material stack">
            <div>
                <button class="study-title" @click="emit('document', { id: m.key.id, version: choice[m.key.id] ?? m.key.version })">
                    <Icon :name="m.kind === 'geojson' ? 'map' : 'file-text'" :size="14" />{{ m.name }}
                </button>
                <small class="meta material-meta">
                    <span>{{ m.kind === 'geojson' ? 'GeoJSON' : 'Документ' }}</span>
                    <span :class="'index-' + m.indexStatus">{{ indexLabels[m.indexStatus] }}</span>
                    <span>{{ dateLabel(m.createdAt) }}</span>
                </small>
                <p v-if="excerpts">{{ excerpts.get(m.key.id) }}</p>
            </div>
            <div class="actions">
                <select :aria-label="'Редакция ' + m.name" :value="choice[m.key.id] ?? m.key.version"
                    @change="choice[m.key.id] = Number(($event.target as HTMLSelectElement).value)">
                    <option v-for="v in versions.get(m.key.id)" :key="v.key.version" :value="v.key.version">
                        Ред. {{ v.key.version }}: {{ v.name }}
                    </option>
                </select>
                <n-button v-if="selected" type="primary" secondary
                    :disabled="selectedVersion(m.key.id) === (choice[m.key.id] ?? m.key.version)"
                    @click="attach({ id: m.key.id, version: choice[m.key.id] ?? m.key.version })">
                    {{ selectedVersion(m.key.id) ? 'Выбрать редакцию' : 'Добавить' }}
                </n-button>
                <label class="action upload">Новая редакция
                    <input type="file" :disabled="uploading" :aria-label="'Новая редакция ' + m.name" @change="pick($event, m.key)" />
                </label>
            </div>
        </article>
    </section>
</template>
