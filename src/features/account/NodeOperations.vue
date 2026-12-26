<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref } from 'vue';
import { NAlert, NButton, NModal, NTag } from 'naive-ui';
import { ApiError, isRouteUnavailable, type GeoContextApi } from '../../api/api.ts';
import { dateLabel, type Capabilities, type Operation, type OperationDefinition } from '../../api/contract.ts';
import {
    canLaunchOperation, isActiveOperation, operationBlockedLabel, operationStateLabels, operationStateTone,
} from './operations.ts';

const props = defineProps<{ api: GeoContextApi; capabilities: Capabilities; demo: boolean }>();
const emit = defineEmits<{ expired: [] }>();

const catalog = ref<OperationDefinition[]>([]);
const log = ref<Operation[]>([]);
const active = ref<Operation[]>([]);
const loading = ref(false);
const logBusy = ref(false);
const catalogUnavailable = ref(false);
const catalogError = ref('');
const logError = ref('');
const actionError = ref('');
const notice = ref('');
const pollError = ref('');
const launching = ref<string | null>(null);
const confirmOp = ref<OperationDefinition | null>(null);

const pendingKeys = new Map<string, string>();
let timer: ReturnType<typeof setTimeout> | undefined;
let disposed = false;
let polling = false;
let logSeq = 0;

const demoMode = computed(() => props.demo
    || catalog.value.some(item => item.demo)
    || log.value.some(item => item.demo));
const anyBusy = computed(() => loading.value || logBusy.value);

function mergeOperation(operation: Operation) {
    log.value = [operation, ...log.value.filter(item => item.id !== operation.id)]
        .sort((left, right) => Date.parse(right.createdAt) - Date.parse(left.createdAt));
    const exists = active.value.some(item => item.id === operation.id);
    if (isActiveOperation(operation)) {
        active.value = exists
            ? active.value.map(item => item.id === operation.id ? operation : item)
            : [operation, ...active.value];
    } else {
        active.value = active.value.filter(item => item.id !== operation.id);
    }
}

async function loadCatalog() {
    loading.value = true;
    catalogError.value = '';
    catalogUnavailable.value = false;
    try {
        const items = await props.api.operations();
        if (disposed) return;
        catalog.value = items;
    } catch (error) {
        if (disposed) return;
        if (error instanceof ApiError && error.status === 401) {
            emit('expired');
            return;
        }
        if (isRouteUnavailable(error)) catalogUnavailable.value = true;
        else catalogError.value = 'Не удалось получить список операций узла.';
    } finally {
        if (!disposed) loading.value = false;
    }
}

async function loadLog() {
    const seq = ++logSeq;
    logBusy.value = true;
    logError.value = '';
    try {
        const items = await props.api.operationLog();
        if (disposed || seq !== logSeq) return;
        const activeById = new Map(active.value.map(item => [item.id, item] as const));
        const nextActive = [...active.value];
        for (const item of items) {
            if (isActiveOperation(item) && !activeById.has(item.id)) {
                nextActive.push(item);
                activeById.set(item.id, item);
            }
        }
        active.value = nextActive;
        const knownIds = new Set(items.map(item => item.id));
        const merged = items.map(item => activeById.get(item.id) ?? item);
        for (const item of active.value) {
            if (!knownIds.has(item.id)) merged.unshift(item);
        }
        log.value = merged;
        if (active.value.length) schedulePoll();
    } catch (error) {
        if (disposed || seq !== logSeq) return;
        if (error instanceof ApiError && error.status === 401) {
            emit('expired');
            return;
        }
        logError.value = isRouteUnavailable(error)
            ? 'Журнал операций не подключен на сервере.'
            : 'Не удалось получить журнал операций.';
    } finally {
        if (!disposed && seq === logSeq) logBusy.value = false;
    }
}

function refresh() {
    void loadCatalog();
    void loadLog();
}

function visible() {
    return typeof document === 'undefined' || document.visibilityState === 'visible';
}

function stopTimer() {
    if (timer !== undefined) {
        clearTimeout(timer);
        timer = undefined;
    }
}

function schedulePoll(delay = 800) {
    stopTimer();
    if (disposed || !visible() || !active.value.length) return;
    timer = setTimeout(() => {
        timer = undefined;
        void poll();
    }, delay);
}

async function poll() {
    if (disposed || !visible() || !active.value.length || polling) return;
    polling = true;
    const ids = active.value.map(item => item.id);
    try {
        const results = await Promise.all(ids.map(async id => {
            try {
                return await props.api.operation(id);
            } catch (error) {
                if (error instanceof ApiError && error.status === 401) {
                    emit('expired');
                    return null;
                }
                if (error instanceof ApiError && error.status === 403) {
                    return null;
                }
                if (error instanceof ApiError && error.status === 404) {
                    active.value = active.value.filter(item => item.id !== id);
                    actionError.value = 'Операция больше не найдена на сервере.';
                    return null;
                }
                return undefined;
            }
        }));
        if (disposed) return;
        let transient = false;
        for (const operation of results) {
            if (operation === undefined) {
                transient = true;
                continue;
            }
            if (!operation) continue;
            mergeOperation(operation);
            if (!isActiveOperation(operation)) {
                notice.value = operation.state === 'succeeded'
                    ? 'Операция «' + operation.title + '» завершена.'
                    : 'Операция «' + operation.title + '» завершилась с ошибкой.';
            }
        }
        pollError.value = transient ? 'Не удалось обновить состояние операции. Повторим попытку.' : '';
    } finally {
        polling = false;
        schedulePoll();
    }
}

function hasActive(operationId: string) {
    return active.value.some(item => item.operationId === operationId);
}

function launchDisabled(definition: OperationDefinition) {
    return !canLaunchOperation(definition, props.capabilities, launching.value !== null, hasActive(definition.id));
}

function requestStart(definition: OperationDefinition) {
    if (launchDisabled(definition)) return;
    if (definition.confirmationRequired || definition.destructive) {
        confirmOp.value = definition;
        return;
    }
    void launch(definition);
}

function confirmStart() {
    const definition = confirmOp.value;
    confirmOp.value = null;
    if (definition) void launch(definition);
}

async function launch(definition: OperationDefinition) {
    if (disposed || launching.value !== null || !props.capabilities.manageNode || !definition.available) return;
    if (hasActive(definition.id)) return;
    actionError.value = '';
    notice.value = '';
    pollError.value = '';
    launching.value = definition.id;
    const key = pendingKeys.get(definition.id) ?? crypto.randomUUID();
    pendingKeys.set(definition.id, key);
    try {
        const operation = await props.api.startOperation(definition.id, key);
        if (disposed) return;
        pendingKeys.delete(definition.id);
        mergeOperation(operation);
        notice.value = 'Операция «' + operation.title + '» запущена.';
        schedulePoll(0);
    } catch (error) {
        if (disposed) return;
        if (error instanceof ApiError) {
            if (error.status === 401) {
                emit('expired');
                pendingKeys.delete(definition.id);
                return;
            }
            if (error.status === 403) {
                pendingKeys.delete(definition.id);
                actionError.value = 'Недостаточно прав для запуска операций.';
                return;
            }
            if (error.status === 404) {
                pendingKeys.delete(definition.id);
                actionError.value = 'Операция не найдена на сервере.';
                return;
            }
            if (error.status === 409) {
                pendingKeys.delete(definition.id);
                actionError.value = 'Операция уже выполняется, недоступна или запрос конфликтует с предыдущим.';
                void loadCatalog();
                void loadLog();
                return;
            }
            if (error.status === 422) {
                pendingKeys.delete(definition.id);
                actionError.value = 'Сервер отклонил параметры операции.';
                return;
            }
        }
        actionError.value = 'Не удалось запустить операцию. Повторите попытку.';
    } finally {
        if (!disposed) launching.value = null;
    }
}

function onVisibility() {
    if (visible()) {
        if (active.value.length) schedulePoll(0);
    } else {
        stopTimer();
    }
}

onMounted(() => {
    document.addEventListener('visibilitychange', onVisibility);
    refresh();
});

onUnmounted(() => {
    disposed = true;
    stopTimer();
    document.removeEventListener('visibilitychange', onVisibility);
});
</script>

<template>
    <section class="ops stack">
        <div class="panel-heading">
            <h2>Операции узла</h2>
            <n-button size="small" :loading="anyBusy" :disabled="anyBusy" @click="refresh">Обновить</n-button>
        </div>
        <small v-if="demoMode">Учебные операции: ход выполнения имитируется учебным адаптером.</small>
        <small v-if="!capabilities.manageNode">Просмотр доступен всем авторизованным агентам. Запуск операций доступен только владельцу установки.</small>

        <n-alert v-if="actionError" type="error">{{ actionError }}</n-alert>
        <div v-if="notice" class="ops-notice" role="status">{{ notice }}</div>
        <n-alert v-if="pollError" type="warning">{{ pollError }}</n-alert>

        <section class="ops-section stack">
            <h3>Каталог операций</h3>
            <n-alert v-if="catalogUnavailable" type="warning">Операции узла не подключены на сервере.</n-alert>
            <n-alert v-else-if="catalogError" type="error">
                {{ catalogError }}
                <n-button size="small" @click="loadCatalog">Повторить</n-button>
            </n-alert>
            <p v-else-if="!loading && !catalog.length">Сервер не вернул доступных операций.</p>
            <article v-for="definition in catalog" :key="definition.id" class="ops-item stack"
                :class="{ 'ops-destructive': definition.destructive }">
                <div class="ops-item-head">
                    <div class="ops-item-title">
                        <strong>{{ definition.title }}</strong>
                        <small v-if="definition.description">{{ definition.description }}</small>
                    </div>
                    <n-tag v-if="!definition.available" type="warning" size="small">
                        {{ operationBlockedLabel(definition) }}
                    </n-tag>
                    <n-tag v-else-if="definition.destructive" type="error" size="small">Опасная</n-tag>
                    <n-tag v-else-if="definition.confirmationRequired" type="info" size="small">С подтверждением</n-tag>
                </div>
                <div class="actions">
                    <template v-if="capabilities.manageNode">
                        <n-button :type="definition.destructive ? 'error' : 'primary'"
                            :secondary="!definition.destructive"
                            :loading="launching === definition.id"
                            :disabled="launchDisabled(definition)" @click="requestStart(definition)">
                            {{ hasActive(definition.id) ? 'Выполняется' : launching === definition.id ? 'Запуск' : 'Запустить' }}
                        </n-button>
                    </template>
                    <small v-if="!definition.available">{{ operationBlockedLabel(definition) }}</small>
                    <small v-else-if="hasActive(definition.id)">Операция уже выполняется.</small>
                    <small v-else-if="capabilities.manageNode && definition.destructive">Опасная операция, потребуется подтверждение.</small>
                </div>
            </article>
        </section>

        <section v-if="active.length" class="ops-section stack">
            <h3>Выполняются сейчас</h3>
            <article v-for="operation in active" :key="operation.id" class="ops-running stack">
                <div class="panel-heading">
                    <strong>{{ operation.title }}</strong>
                    <n-tag :type="operationStateTone(operation.state)" size="small">
                        {{ operationStateLabels[operation.state] }}
                    </n-tag>
                </div>
                <progress v-if="operation.progress && operation.progress.completed !== null && operation.progress.total !== null && operation.progress.total > 0"
                    class="ops-progress" :max="operation.progress.total" :value="operation.progress.completed"></progress>
                <progress v-else class="ops-progress"></progress>
                <small>
                    {{ operation.progress?.step ?? 'Ожидание' }}
                    <template v-if="operation.progress && operation.progress.completed !== null && operation.progress.total !== null">
                        : {{ operation.progress.completed }} из {{ operation.progress.total }}
                    </template>
                </small>
            </article>
        </section>

        <section class="ops-section stack">
            <h3>Журнал операций</h3>
            <small>Журнал доступен всем авторизованным агентам для просмотра.</small>
            <n-alert v-if="logError" type="error">
                {{ logError }}
                <n-button size="small" @click="loadLog">Повторить</n-button>
            </n-alert>
            <p v-else-if="!log.length && !logBusy">Журнал операций пуст.</p>
            <article v-for="operation in log" :key="operation.id" class="ops-log-item stack">
                <div class="panel-heading">
                    <strong>{{ operation.title }}</strong>
                    <n-tag :type="operationStateTone(operation.state)" size="small">
                        {{ operationStateLabels[operation.state] }}
                    </n-tag>
                </div>
                <small class="ops-meta">
                    <span>Инициатор: {{ operation.initiator.name }}</span>
                    <span>{{ dateLabel(operation.createdAt) }}</span>
                </small>
                <small v-if="operation.progress">Ход: {{ operation.progress.step }}</small>
                <p v-if="operation.result">Итог: {{ operation.result.summary }}, {{ dateLabel(operation.result.at) }}</p>
                <n-alert v-if="operation.failure" type="error">
                    Ошибка: {{ operation.failure.title }} ({{ operation.failure.code }})<template v-if="operation.failure.correlationId">, код обращения {{ operation.failure.correlationId }}</template>.
                </n-alert>
            </article>
        </section>

        <n-modal :show="!!confirmOp" preset="card" title="Подтверждение операции" style="width:min(520px,94vw)"
            @update:show="value => { if (!value) confirmOp = null }">
            <div v-if="confirmOp" class="stack">
                <p><strong>{{ confirmOp.title }}</strong></p>
                <p v-if="confirmOp.description">{{ confirmOp.description }}</p>
                <n-alert v-if="confirmOp.destructive" type="error">
                    Опасная операция. Проверьте последствия перед запуском.
                </n-alert>
                <small>Запуск отправляется с идемпотентным ключом. Повторный клик заблокирован до ответа сервера.</small>
                <div class="actions ops-dialog-actions">
                    <n-button :type="confirmOp.destructive ? 'error' : 'primary'" :disabled="launching !== null"
                        @click="confirmStart">Подтвердить и запустить</n-button>
                    <n-button :disabled="launching !== null" @click="confirmOp = null">Отмена</n-button>
                </div>
            </div>
        </n-modal>
    </section>
</template>

<style scoped>
.ops { padding: 0; display: grid; gap: 16px; align-content: start; }
.ops-section { border-top: 1px solid var(--line); padding-top: 16px; display: grid; gap: 8px; }
.ops-section h3 { font-size: 1em; margin: 0; }
.ops-item {
    border: 1px solid var(--line);
    border-radius: var(--radius);
    padding: 12px 16px;
    background: var(--panel);
    display: grid;
    gap: 8px;
}
.ops-item.ops-destructive { border-color: var(--danger-border); }
.ops-item-head {
    display: flex;
    align-items: flex-start;
    justify-content: space-between;
    gap: 8px;
    flex-wrap: wrap;
}
.ops-item-title { display: grid; gap: 2px; min-width: 0; }
.ops-running,
.ops-log-item {
    border-top: 1px solid var(--line-soft);
    padding-top: 6px;
}
.ops-progress { width: 100%; accent-color: var(--primary); }
.ops-meta { display: flex; flex-wrap: wrap; gap: 4px 12px; }
.ops-notice {
    color: var(--text);
    background: var(--surface);
    border: 1px solid var(--line);
    padding: 4px 8px;
    border-radius: var(--radius);
}
.ops-dialog-actions { justify-content: flex-end; }
</style>
