<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref, shallowRef, watch } from 'vue';
import MaterialActions from './MaterialActions.vue';
import { NButton, NAlert, NModal, NPopover } from 'naive-ui';
import { ApiError, type GeoContextApi } from '../../api/api.ts';
import { dateLabel, indexLabels, type Material, type Mode, type VersionRef } from '../../api/contract.ts';
import Icon from '../../shared/Icon.vue';
import { useRememberedRef, useRememberedScroll } from '../../shared/page-state.ts';

const props = defineProps<{ api: GeoContextApi; selected?: VersionRef[]; demo: boolean }>();
const emit = defineEmits<{ change: [values: VersionRef[]]; expired: []; document: [key: VersionRef]; inspect: [key: VersionRef]; search: [key: VersionRef]; refresh: [] }>();
const latest = ref<Material[]>([]);
const versions = ref(new Map<string, Material[]>());
const choice = ref<Record<string, number>>(Object.create(null));
const query = useRememberedRef('library.query', '');
const kind = useRememberedRef('library.kind', '');
const focused = useRememberedRef('library.focused', '');
const pageEl = ref<HTMLElement>();
useRememberedScroll('library', pageEl);
function focusMaterial(key: VersionRef) {
    focused.value = key.id;
    query.value = kind.value = '';
    choice.value[key.id] = key.version;
    void refresh();
}
defineExpose({ query, refresh, focusMaterial });
const mode = useRememberedRef<Mode>('library.mode', 'fulltext');
const excerpts = ref<Map<string, string>>();
const error = ref('');
const notice = ref('');
const uploading = ref(false);
const revisionsOpen = ref('');
const pending = shallowRef<{ file: File; key: string; previous?: VersionRef }>();
const updateTarget = shallowRef<{ selected: VersionRef; latest: Material }>();
const loading = ref(false);
let request = 0;
let catalog = 0;

const shown = computed(() => latest.value.filter(m =>
    (!focused.value || focused.value === m.key.id)
    && (!kind.value || m.kind === kind.value)
    && (!excerpts.value || excerpts.value.has(m.key.id))));

function revisions(m: Material) {
    return versions.value.get(m.key.id) ?? [m];
}
function currentVersion(m: Material) {
    return choice.value[m.key.id] ?? m.key.version;
}
function chooseRevision(m: Material, version: Material) {
    choice.value[m.key.id] = version.key.version;
    revisionsOpen.value = '';
}
function setRevisions(id: string, value: boolean) {
    revisionsOpen.value = value ? id : (revisionsOpen.value === id ? '' : revisionsOpen.value);
}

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
function openUpdate(selected: VersionRef, latest: Material) {
    updateTarget.value = { selected, latest };
}
function previewUpdate() {
    const target = updateTarget.value;
    if (!target) return;
    updateTarget.value = undefined;
    emit('document', target.latest.key);
}
function acceptUpdate() {
    const target = updateTarget.value;
    if (!target) return;
    updateTarget.value = undefined;
    attach(target.latest.key);
}
function selectedVersion(id: string) {
    return props.selected?.find(k => k.id === id)?.version;
}
function pick(event: Event, previous?: VersionRef) {
    const input = event.target as HTMLInputElement;
    const file = input.files?.[0];
    input.value = '';
    if (!file) return;
    revisionsOpen.value = '';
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
    <section ref="pageEl" class="library-page">
        <div class="library-inner">
            <header class="library-bar">
                <div class="library-bar__title">
                    <h1>Библиотека</h1>
                    <span class="library-bar__hint">источники и редакции</span>
                </div>
                <div class="library-toolbar">
                    <label class="library-search">
                        <Icon name="search" :size="15" />
                        <input v-model="query" @input="focused = ''" type="search" aria-label="Поиск материалов" placeholder="Поиск по библиотеке" />
                    </label>
                    <select v-model="kind" aria-label="Тип материала">
                        <option value="">Все типы</option>
                        <option value="document">Документы</option>
                        <option value="geojson">GeoJSON</option>
                    </select>
                    <select v-model="mode" aria-label="Способ поиска">
                        <option value="fulltext">Полнотекстовый поиск</option>
                        <option value="semantic">Смысловой поиск</option>
                    </select>
                    <button v-if="focused" type="button" class="small-btn" @click="focused = ''">
                        Все материалы <Icon name="x" :size="13" />
                    </button>
                </div>
                <div class="library-bar__actions">
                    <label class="action action--primary library-upload">
                        <Icon name="upload" :size="14" />Загрузить файл
                        <input type="file" :disabled="uploading" @change="pick($event)" />
                    </label>
                    <button type="button" class="small-btn library-refresh" :disabled="loading"
                        aria-label="Обновить библиотеку" title="Обновить библиотеку" @click="refresh">
                        <Icon name="refresh-cw" :size="14" /><span>Обновить</span>
                    </button>
                </div>
            </header>

            <div class="library-selected" v-if="selected?.length">
                <h2>Выбрано для исследования: {{ selected.length }}</h2>
                <div v-for="item in selected" :key="item.id" class="selected library-selected__item">
                    <MaterialActions :api="api" :source="item" attached
                        :label="(versions.get(item.id)?.find(m => m.key.version === item.version)?.name ?? item.id) + ', ред. ' + item.version"
                        @open="emit('document',$event)" @inspect="emit('inspect',$event)" @search="emit('search',$event)"
                        @version="attach" @exclude="emit('change', selected!.filter(k => k.id !== item.id))" @error="fail(null)" />
                    <n-button size="small" @click="emit('change', selected!.filter(k => k.id !== item.id))">Исключить</n-button>
                    <template v-for="m in latest" :key="m.key.id">
                        <button v-if="m.key.id === item.id && m.key.version > item.version" type="button"
                            class="version-update-link" title="Открыть предложение о новой редакции"
                            @click="openUpdate(item, m)">
                            <Icon name="circle-alert" :size="14" />Доступна новая редакция
                        </button>
                    </template>
                </div>
            </div>

            <div v-if="demo" class="library-note">
                <Icon name="info" :size="13" />
                <span>Учебный режим: TXT, MD и GeoJSON до 200 КБ. Файлы остаются в этом браузере после выхода.</span>
                <small v-if="mode === 'semantic'">Учебные связи слов. Попробуйте «сквер».</small>
            </div>
            <n-alert v-if="error" type="error">{{ error }}
                <n-button v-if="pending" @click="upload">Повторить загрузку</n-button>
            </n-alert>
            <div v-if="notice" class="library-notice" role="status">
                <Icon name="circle-check" :size="14" />{{ notice }}
            </div>
            <div v-if="!loading && !shown.length" class="start-empty">
                <Icon name="search" :size="20" />
                <strong>Материалов не найдено</strong>
                <p>Измените запрос или загрузите новый документ.</p>
            </div>
            <div v-else class="library-table" role="table" aria-label="Материалы библиотеки">
                <div class="library-table__head" role="row">
                    <span role="columnheader">Материал</span>
                    <span role="columnheader">Индексация</span>
                    <span role="columnheader">Добавлен</span>
                    <span role="columnheader">Действия</span>
                </div>
                <div v-for="m in shown" :key="m.key.id" class="library-row" role="row">
                    <div class="library-row__main" role="cell">
                        <button type="button" class="study-title library-row__title"
                            @click="emit('document', { id: m.key.id, version: currentVersion(m) })">
                            <span class="library-row__icon"><Icon :name="m.kind === 'geojson' ? 'map' : 'file-text'" :size="16" /></span>
                            <span>{{ m.name }}</span>
                        </button>
                        <small class="meta library-row__meta">
                            Ред. {{ currentVersion(m) }}, {{ m.kind === 'geojson' ? 'GeoJSON' : 'Документ' }}
                        </small>
                        <p v-if="excerpts" class="library-row__excerpt">{{ excerpts.get(m.key.id) }}</p>
                    </div>
                    <span class="library-row__cell" role="cell">
                        <span :class="'index-' + m.indexStatus">{{ indexLabels[m.indexStatus] }}</span>
                    </span>
                    <time class="library-row__cell library-row__date" role="cell" :datetime="m.createdAt">{{ dateLabel(m.createdAt) }}</time>
                    <div class="library-row__actions" role="cell">
                        <n-button v-if="selected" type="primary" secondary
                            :disabled="selectedVersion(m.key.id) === currentVersion(m)"
                            @click="attach({ id: m.key.id, version: currentVersion(m) })">
                            {{ selectedVersion(m.key.id) ? 'Выбрать редакцию' : 'Добавить' }}
                        </n-button>
                        <button type="button" class="small-btn"
                            @click="emit('document', { id: m.key.id, version: currentVersion(m) })">
                            <Icon name="file-text" :size="13" />Открыть
                        </button>
                        <n-popover :show="revisionsOpen === m.key.id" trigger="click" placement="bottom-end"
                            :show-arrow="false" raw @update:show="setRevisions(m.key.id, $event)">
                            <template #trigger>
                                <button type="button" class="small-btn library-row__revisions"
                                    aria-haspopup="menu" :aria-expanded="revisionsOpen === m.key.id">
                                    <Icon name="layers" :size="14" />Редакции
                                    <span class="count">{{ revisions(m).length }}</span>
                                    <Icon name="chevron-down" :size="12" />
                                </button>
                            </template>
                            <div class="library-revisions" role="menu" :aria-label="'Редакции: ' + m.name">
                                <button v-for="v in revisions(m)" :key="v.key.version" type="button"
                                    role="menuitemradio" class="library-revisions__item"
                                    :class="{ chosen: v.key.version === currentVersion(m) }"
                                    :aria-checked="v.key.version === currentVersion(m)"
                                    @click="chooseRevision(m, v)">
                                    <span class="library-revisions__label">
                                        <strong>Ред. {{ v.key.version }}</strong>
                                        <small>{{ v.name }}</small>
                                    </span>
                                    <Icon v-if="v.key.version === currentVersion(m)" name="check" :size="14" />
                                </button>
                                <label class="library-revisions__upload" :class="{ disabled: uploading }">
                                    <Icon name="upload" :size="14" />Новая редакция
                                    <input type="file" :disabled="uploading" :aria-label="'Новая редакция ' + m.name"
                                        @change="pick($event, m.key)" />
                                </label>
                            </div>
                        </n-popover>
                    </div>
                </div>
            </div>
        </div>

        <n-modal :show="!!updateTarget" preset="card" title="Доступна новая редакция" style="width:min(540px,95vw)"
            @update:show="value => { if (!value) updateTarget = undefined; }">
            <div v-if="updateTarget" class="stack version-dialog">
                <div class="version-dialog__head">
                    <span class="version-dialog__icon"><Icon name="circle-alert" :size="20" /></span>
                    <div>
                        <strong>{{ updateTarget.latest.name }}</strong>
                        <small>
                            В исследовании выбрана редакция {{ updateTarget.selected.version }},
                            доступна редакция {{ updateTarget.latest.key.version }}.
                        </small>
                    </div>
                </div>
                <p>
                    Сначала ознакомьтесь с новой редакцией. Если она подходит, примите её, и в исследовании будет
                    использована редакция {{ updateTarget.latest.key.version }}.
                </p>
                <div class="actions">
                    <button type="button" class="small-btn small-btn--primary" @click="acceptUpdate">
                        <Icon name="check" :size="13" />Принять редакцию {{ updateTarget.latest.key.version }}
                    </button>
                    <button type="button" class="small-btn" @click="previewUpdate">
                        <Icon name="eye" :size="14" />Ознакомиться
                    </button>
                    <button type="button" class="small-btn" @click="updateTarget = undefined">Отмена</button>
                </div>
            </div>
        </n-modal>
    </section>
</template>
