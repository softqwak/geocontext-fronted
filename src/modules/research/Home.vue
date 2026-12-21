<script setup lang="ts">
import ExportButtons from '../reports/ExportButtons.vue';
import { computed, onMounted, onUnmounted, ref, shallowRef, watch } from 'vue';
import { NAlert, NButton, NDropdown, NModal, NPopover } from 'naive-ui';
import { ApiError, type GeoContextApi } from '../../api/api.ts';
import { content, dateLabel, states, type Material, type Research, type RunSummary } from '../../api/contract.ts';
import { settings } from '../../shared/settings.ts';
import Icon from '../../shared/Icon.vue';
import StudyCells from './StudyCells.vue';
import StudyCard from './StudyCard.vue';
import DataGrid from '../../shared/DataGrid.vue';
import { menuOptions } from '../../workspace/commands.ts';
import { resolveResearchActions, type ResearchActionId } from './actions.ts';

const props = defineProps<{ api: GeoContextApi; list: Research[]; materials?: Material[]; selected?: string; reload: () => Promise<void>;
    editable: (id: string) => boolean }>();
const emit = defineEmits<{ expired: []; select: [item: Research]; removed: [id: string]; event: [text: string] }>();
const media = window.matchMedia('(max-width:720px)');
const narrowViewport = ref(media.matches);
const onMedia = (event: MediaQueryListEvent) => { narrowViewport.value = event.matches; };
onMounted(() => media.addEventListener('change', onMedia));
onUnmounted(() => media.removeEventListener('change', onMedia));
const view = computed<'table' | 'cards'>(() =>
    settings.listView === 'auto' ? (narrowViewport.value ? 'cards' : 'table') : settings.listView);
function toggleView() {
    settings.listView = view.value === 'table' ? 'cards' : 'table';
}
const filter = ref('Все');

const error = ref('');
const busy = ref(false);
const modal = ref(false);
const action = ref('');
const target = shallowRef<Research>();
const name = ref('');
const runs = ref<RunSummary[]>([]);
const query = ref('');
const status = ref('');
const sort = ref(settings.defaultSort);
const descending = ref(settings.sortDescending);
watch([sort, descending], ([value, down]) => {
    settings.defaultSort = value;
    settings.sortDescending = down;
});
const columns = [
    { label: 'Название', width: 180 }, { label: 'Статус', width: 105 },
    { label: 'Мат.', width: 68 }, { label: 'Вер.', width: 68 }, { label: 'Изменено', width: 170 },
];
const visible = ref(columns.map(c => c.label));
const columnsOpen = ref(false);
watch(view, value => { if (value !== 'table') columnsOpen.value = false; });
const menu = shallowRef<{ item: Research; x: number; y: number }>();
function context(item: Research, event: MouseEvent) {
    emit('select', item);
    const rect = (event.currentTarget as HTMLElement).getBoundingClientRect();
    menu.value = { item, x: event.clientX || rect.right, y: event.clientY || rect.bottom };
}
function order(key: string) {
    descending.value = key === sort.value && !descending.value;
    sort.value = key;
}
function value(s: Research) {
    switch (sort.value) {
        case 'Название': return s.title;
        case 'Статус': return +!!s.latestSuccessfulRunId;
        case 'Мат.': return s.materials.length;
        case 'Вер.': return s.key.version;
        default: return s.updatedAt;
    }
}
const shown = computed(() => props.list.filter(s => s.archived === (filter.value === 'Архив')
    && (filter.value !== 'Избранное' || s.favorite)
    && (!status.value || !!s.latestSuccessfulRunId === (status.value === 'Есть результат'))
    && s.title.toLowerCase().includes(query.value.toLowerCase().trim()))
    .sort((a,b) => String(value(a)).localeCompare(String(value(b)), 'ru', { numeric: true }) * (descending.value ? -1 : 1)));
watch(error, text => { if (text) emit('event', text); });
defineExpose({ filter, query, choose });
const duplicates = new Map<string,string>();

const contextActions: ResearchActionId[] = ['runs', 'rename', 'duplicate', 'favorite', 'archive', 'export', 'delete'];
function options(s: Research) {
    return menuOptions(resolveResearchActions(contextActions, {
        favorite: s.favorite,
        archived: s.archived,
        successfulRun: !!s.latestSuccessfulRunId,
        editable: props.editable(s.key.id),
    }).map(action => ({
        key: action.command,
        label: action.label,
        group: action.group,
        disabled: action.disabled,
        reason: action.reason,
        danger: action.danger,
    })));
}

async function run(task: () => Promise<void>) {
    if (busy.value) return;
    busy.value = true;
    error.value = '';
    try {
        await task();
    } catch (e) {
        if (e instanceof ApiError && e.status === 401) emit('expired');
        else error.value = e instanceof ApiError && e.status === 412
            ? 'Версия изменилась. Обновите список перед повтором.' : 'Не удалось выполнить действие. Повторите попытку.';
    } finally {
        busy.value = false;
    }
}

function choose(item: Research, command: string) {
    menu.value = undefined;
    if (busy.value) return;
    if (!['История запусков','Экспорт','Дублировать'].includes(command) && !props.editable(item.key.id)) {
        error.value = 'Сначала завершите запуск или сохраните правки в исследовании.';
        return;
    }
    target.value = item;
    name.value = item.title;
    action.value = command;
    error.value = '';
    if (command === 'История запусков') {
        void run(async () => {
            runs.value = await props.api.history(item.key.id);
            modal.value = true;
        });
    } else if (['Удалить','Экспорт'].includes(command)) modal.value = true;
    else if (command !== 'Переименовать') apply();
}

function apply() {
    const item = target.value!;
    const { id, version } = item.key;
    void run(async () => {
        if (action.value === 'Дублировать') {
            const source = id + ':' + version;
            const key = duplicates.get(source) ?? crypto.randomUUID();
            duplicates.set(source, key);
            await props.api.duplicate(item.key, key);
            duplicates.delete(source);
            filter.value = 'Все';
        } else {
            const { data, etag } = await props.api.get(id);
            if (data.key.version !== version) throw new ApiError(412, 'version_conflict');
            if (action.value === 'Удалить') { await props.api.remove(id, etag); emit('removed', id); }
            else {
                const body = content(data);
                if (action.value === 'Переименовать') {
                    body.title = name.value.trim();
                    body.values = { ...body.values, name: body.title };
                } else if (['В избранное', 'Из избранного'].includes(action.value)) body.favorite = !body.favorite;
                else body.archived = !body.archived;
                await props.api.update(id, body, etag);
            }
        }
        modal.value = false;
        action.value = '';
        await props.reload();
    });
}
</script>

<template>
    <div class="catalog">
        <div class="actions tools">
            <h2>Исследования: {{ shown.length }}</h2>
            <input v-model="query" type="search" aria-label="Поиск исследований" placeholder="Поиск" />
            <select v-model="filter" :disabled="busy" aria-label="Отбор исследований">
                <option>Все</option><option>Избранное</option><option>Архив</option>
            </select>
            <n-popover trigger="click">
                <template #trigger>
                    <button class="tool-btn"><Icon name="filter" :size="14" />Фильтр<Icon name="chevron-down" :size="13" /></button>
                </template>
                <select v-model="status" aria-label="Статус"><option value="">Любой статус</option><option>Есть результат</option><option>Черновик</option></select>
            </n-popover>
            <n-popover v-if="view === 'table'" v-model:show="columnsOpen" trigger="click">
                <template #trigger>
                    <button class="tool-btn"><Icon name="sliders-horizontal" :size="14" />Столбцы<Icon name="chevron-down" :size="13" /></button>
                </template>
                <div class="stack">
                    <label v-for="c in columns.slice(1)" :key="c.label"><input v-model="visible" type="checkbox" :value="c.label" /> {{ c.label }}</label>
                </div>
            </n-popover>
            <button class="icon-btn view-toggle" :aria-label="view === 'table' ? 'Показать карточки' : 'Показать таблицу'"
                :title="view === 'table' ? 'Карточки' : 'Таблица'" :aria-pressed="view === 'cards'" @click="toggleView">
                <Icon :name="view === 'table' ? 'layout-grid' : 'table-2'" :size="16" />
            </button>
        </div>
        <n-alert v-if="error && !modal" type="error">{{ error }} <n-button @click="run(reload)">Обновить</n-button></n-alert>
        <p v-if="!shown.length" class="panel">Нет подходящих исследований</p>
        <DataGrid v-else-if="view === 'table'" v-slot="{ row }" :columns="columns.filter(c => visible.includes(c.label))"
            :rows="shown" :identify="s => s.key.id" :selected="selected" :sort="sort" :descending="descending"
            @select="emit('select', $event)" @sort="order" @context="context">
            <StudyCells v-model="name" :item="row" :columns="visible" :busy="busy"
                :renaming="action === 'Переименовать' && target?.key.id === row.key.id"
                @menu="context(row, $event)" @action="choose(row, $event)" @apply="apply" @cancel="action = ''" />
        </DataGrid>
        <div v-else class="cards">
            <StudyCard v-for="row in shown" :key="row.key.id" v-model="name" :item="row" :materials="materials"
                :busy="busy" :renaming="action === 'Переименовать' && target?.key.id === row.key.id"
                :class="{ chosen: selected === row.key.id }"
                @click="emit('select', row)" @contextmenu.prevent="context(row, $event)"
                @menu="context(row, $event)" @action="choose(row, $event)" @apply="apply" @cancel="action = ''" />
        </div>
        <n-dropdown v-if="menu" trigger="manual" show :x="menu.x" :y="menu.y" :options="options(menu.item)"
            @clickoutside="menu = undefined" @esc="menu = undefined" @select="choose(menu!.item, $event)" />
        <n-modal v-model:show="modal" preset="card" :title="action" style="width:min(440px,92vw)">
            <div v-if="target" class="stack">
                <strong>{{ target.title }}</strong>
                <n-alert v-if="error" type="error">{{ error }}</n-alert>
                <template v-if="action === 'История запусков'">
                    <p v-if="!runs.length">Запусков пока нет</p>
                    <div v-for="r in runs" :key="r.id" class="actions">
                        <span>{{ dateLabel(r.createdAt) }}</span>
                        <span>{{ states[r.state] }}</span>
                        <router-link v-if="r.state === 'succeeded'" :to="{ name: 'result', params: { id: target.key.id, run: r.id } }" @click="modal = false">Открыть утверждение</router-link>
                    </div>
                </template>
                <template v-else-if="action === 'Экспорт'">
                    <ExportButtons v-if="target.latestSuccessfulRunId" :api="api" :id="target.latestSuccessfulRunId" />
                    <p v-else>Для выгрузки нужен успешный запуск.</p>
                </template>
                <template v-else>
                    <p>Удалить исследование со всеми версиями? Материалы останутся в библиотеке.</p>
                    <n-button :loading="busy"
                        :type="action === 'Удалить' ? 'error' : 'primary'" @click="apply">{{ action }}</n-button>
                </template>
            </div>
        </n-modal>
    </div>
</template>
