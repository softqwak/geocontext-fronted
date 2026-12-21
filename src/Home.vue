<script setup lang="ts">
import ExportButtons from './ExportButtons.vue';
import { computed, onMounted, ref, shallowRef, watch } from 'vue';
import { NAlert, NButton, NDropdown, NModal, NTag } from 'naive-ui';
import { ApiError, type GeoContextApi } from './api.ts';
import { content, dateLabel, states, type Research, type RunSummary } from './contract.ts';

const props = defineProps<{ api: GeoContextApi; agent: string; demo: boolean }>();
const emit = defineEmits<{ expired: [] }>();
const viewKey = 'geocontext.list.view';
const view = ref(localStorage.getItem(viewKey) || (matchMedia('(max-width:720px)').matches ? 'Карточки' : 'Таблица'));
const filter = ref('Все');
const list = shallowRef<Research[]>([]);
const error = ref('');
const busy = ref(false);
const modal = ref(false);
const action = ref('');
const target = shallowRef<Research>();
const name = ref('');
const runs = ref<RunSummary[]>([]);
const shown = computed(() => list.value.filter(s => filter.value !== 'Избранное' || s.favorite));
const duplicates = new Map<string,string>();

function options(s: Research) {
    return ['Переименовать', 'Дублировать', s.favorite ? 'Из избранного' : 'В избранное',
        'История запусков', 'Экспорт', s.archived ? 'Восстановить' : 'В архив', 'Удалить']
        .map(label => ({ label, key: label }));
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

async function refresh() {
    list.value = (await props.api.researches(filter.value === 'Архив')).sort((a,b) => Date.parse(b.updatedAt) - Date.parse(a.updatedAt));
}

function choose(item: Research, command: string) {
    target.value = item;
    name.value = item.title;
    action.value = command;
    error.value = '';
    if (command === 'История запусков') {
        void run(async () => {
            runs.value = await props.api.history(item.key.id);
            modal.value = true;
        });
    } else if (['Переименовать','Удалить','Экспорт'].includes(command)) modal.value = true;
    else apply();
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
            if (action.value === 'Удалить') await props.api.remove(id, etag);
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
        await refresh();
    });
}

watch(view, value => localStorage.setItem(viewKey, value));
onMounted(() => run(refresh));
</script>

<template>
    <div class="stack">
        <div class="panel-heading">
            <span class="agent"><span class="agent-dot"></span>{{ agent }} · сеанс активен</span>
            <div class="actions">
                <router-link class="action" to="/library">Библиотека</router-link>
                <router-link class="action action--primary" to="/research/new">+ Новое исследование</router-link>
            </div>
        </div>
        <div class="panel-heading">
            <h2>Исследования · {{ shown.length }}</h2>
            <div class="actions">
                <select v-model="filter" :disabled="busy" aria-label="Отбор исследований" @change="run(refresh)">
                    <option>Все</option><option>Избранное</option><option>Архив</option>
                </select>
                <div class="switch">
                    <button v-for="v in ['Таблица','Карточки']" :key="v" :aria-pressed="view === v" @click="view = v">{{ v }}</button>
                </div>
            </div>
        </div>
        <n-alert v-if="error && !modal" type="error">{{ error }} <n-button @click="run(refresh)">Обновить</n-button></n-alert>
        <p v-if="!shown.length">{{ busy ? 'Загрузка…' : 'Здесь пока нет исследований' }}</p>
        <div v-else :class="view === 'Таблица' ? 'rows' : 'cards'">
            <div v-if="view === 'Таблица'" class="study headings">
                <span>Название</span><span>Статус</span><span>Изменено</span><span></span>
            </div>
            <article v-for="s in shown" :key="s.key.id" class="study">
                <div>
                    <router-link class="study-title" :to="{ name: 'editor', params: { id: s.key.id } }">
                        <span v-if="s.favorite" aria-label="В избранном">★ </span>{{ s.title }}
                    </router-link>
                    <small class="meta">Материалы · {{ s.materials.length }} &nbsp; Версия · {{ s.key.version }}</small>
                </div>
                <n-tag :bordered="false" :type="s.latestSuccessfulRunId ? 'success' : 'default'" size="small">
                    {{ s.archived ? 'Архив' : s.latestSuccessfulRunId ? 'Есть отчёт' : 'Черновик' }}
                </n-tag>
                <small>{{ dateLabel(s.updatedAt) }}</small>
                <n-dropdown trigger="click" :options="options(s)" @select="choose(s, $event)">
                    <n-button :disabled="busy" :aria-label="'Действия · ' + s.title">•••</n-button>
                </n-dropdown>
            </article>
        </div>
        <n-modal v-model:show="modal" preset="card" :title="action" style="width:min(440px,92vw)">
            <div v-if="target" class="stack">
                <strong>{{ target.title }}</strong>
                <n-alert v-if="error" type="error">{{ error }}</n-alert>
                <template v-if="action === 'История запусков'">
                    <p v-if="!runs.length">Запусков пока нет</p>
                    <div v-for="r in runs" :key="r.id" class="actions">
                        {{ dateLabel(r.createdAt) }} · {{ states[r.state] }}
                        <router-link v-if="r.state === 'succeeded'" :to="{ name: 'editor', params: { id: target.key.id }, query: { run: r.id } }">Открыть отчёт</router-link>
                    </div>
                </template>
                <template v-else-if="action === 'Экспорт'">
                    <ExportButtons v-if="target.latestSuccessfulRunId" :api="api" :id="target.latestSuccessfulRunId" />
                    <p v-else>Для выгрузки нужен успешный запуск.</p>
                </template>
                <template v-else>
                    <input v-if="action === 'Переименовать'" v-model="name" aria-label="Новое название" />
                    <p v-else>Удалить исследование со всеми версиями? Материалы останутся в библиотеке.</p>
                    <n-button :loading="busy" :disabled="action === 'Переименовать' && !name.trim()"
                        :type="action === 'Удалить' ? 'error' : 'primary'" @click="apply">{{ action }}</n-button>
                </template>
            </div>
        </n-modal>
    </div>
</template>
