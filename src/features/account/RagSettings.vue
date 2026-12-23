<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref, useId, watch } from 'vue';
import { NAlert, NButton, NModal } from 'naive-ui';
import { ApiError, isRouteUnavailable, type GeoContextApi } from '../../api/api.ts';
import {
    dateLabel, type Capabilities, type Hit, type LlmKeyStatus, type LlmProvider, type NodeStatus,
    type RagConfig, type RagUpdateResult,
} from '../../api/contract.ts';
import {
    changedRagFields, confirmRagReload, formRequiresReindex, mapServerRagFieldErrors, mergeRagAfterSave,
    ragFieldLabel, ragFormFromConfig, ragOnLimitLabels, ragSearchModeLabels, ragUpdateFromForm,
    reindexChangedFields, validateRagForm, type RagField, type RagFormErrors, type RagFormState,
} from './rag.ts';
import { keyStatusLabel, modelReadyLabel, modelSourceLabel, nodeModelsBadgeState, nodeModelsStatusLabel } from './node.ts';

const props = defineProps<{ api: GeoContextApi; capabilities: Capabilities; demo: boolean }>();
const emit = defineEmits<{ expired: [] }>();

const modelListId = useId();

const loading = ref(true);
const unavailable = ref(false);
const loadError = ref('');
const config = ref<RagConfig | null>(null);
const form = ref<RagFormState | null>(null);
const saving = ref(false);
const saveError = ref('');
const conflict = ref(false);
const attempted = ref(false);
const serverErrors = ref<RagFormErrors>({});
const success = ref<RagUpdateResult | null>(null);

const node = ref<NodeStatus | null>(null);
const nodeUnavailable = ref(false);
const nodeError = ref('');

const keyDialog = ref(false);
const keyProvider = ref('');
const keyModel = ref('');
const keyValue = ref('');
const keyBusy = ref(false);
const keyError = ref('');
const keyNotice = ref('');
const keyFieldErrors = ref<{ provider?: string; model?: string; apiKey?: string }>({});
const removeBusy = ref(false);
const keyIdempotency = ref<string | null>(null);

const query = ref('');
const searchBusy = ref(false);
const searchError = ref('');
const hits = ref<Hit[] | null>(null);
const searched = ref<{ query: string; mode: RagConfig['searchMode'] } | null>(null);

let searchSeq = 0;
let formRevision = 0;
let disposed = false;

const canEdit = computed(() => props.capabilities.manageRag);
const canKeys = computed(() => props.capabilities.manageKeys);
const providers = computed<LlmProvider[]>(() => node.value?.llm.providers ?? []);
const keyStatus = computed<LlmKeyStatus | null>(() => node.value?.llm.keyStatus ?? null);
const selectedProvider = computed<LlmProvider | null>(() =>
    providers.value.find(provider => provider.id === keyProvider.value) ?? null);
const providerModels = computed(() => selectedProvider.value?.models ?? []);

const changes = computed<RagField[]>(() => {
    if (!config.value || !form.value) return [];
    return changedRagFields(config.value, form.value);
});
const dirty = computed(() => changes.value.length > 0);
const pendingReindex = computed(() => {
    if (!config.value || !form.value) return false;
    return formRequiresReindex(config.value, form.value);
});
const reindexLabels = computed(() => {
    if (!config.value || !form.value) return '';
    return reindexChangedFields(config.value, form.value).map(ragFieldLabel).join(', ');
});
const fieldErrors = computed<RagFormErrors>(() => {
    const result: RagFormErrors = { ...serverErrors.value };
    if (attempted.value && form.value) Object.assign(result, validateRagForm(form.value));
    return result;
});
const providerChoices = computed(() => {
    const list = providers.value.map(provider => ({
        id: provider.id,
        label: provider.name + ' (' + (provider.kind === 'local' ? 'локальная модель' : 'внешний провайдер') + ')',
    }));
    const current = form.value?.provider.trim();
    if (current && !list.some(item => item.id === current)) {
        list.unshift({ id: current, label: current });
    }
    return list;
});
const modelSuggestions = computed(() => {
    const values = new Set<string>();
    for (const provider of providers.value) {
        for (const model of provider.models) values.add(model);
    }
    if (form.value?.embeddingModel.trim()) values.add(form.value.embeddingModel.trim());
    if (form.value?.generationModel.trim()) values.add(form.value.generationModel.trim());
    if (node.value?.models?.embedding.model) values.add(node.value.models.embedding.model);
    if (node.value?.models?.generation.model) values.add(node.value.models.generation.model);
    return [...values];
});
const demoMode = computed(() => props.demo || !!config.value?.demo || !!node.value?.demo);

function numberValue(value: number | null): string | number {
    return typeof value === 'number' && Number.isFinite(value) ? value : '';
}

function clearFeedback() {
    serverErrors.value = {};
    saveError.value = '';
    success.value = null;
}

function update<K extends keyof RagFormState>(field: K, value: RagFormState[K]) {
    if (!form.value) return;
    form.value = { ...form.value, [field]: value };
    formRevision++;
    clearFeedback();
}

function setNumber(field: 'topK' | 'threshold' | 'chunkSize' | 'chunkOverlap' | 'monthlyLimitAmount', event: Event) {
    if (!form.value) return;
    const raw = (event.target as HTMLInputElement).value;
    const parsed = raw.trim() === '' ? null : Number(raw);
    const value = typeof parsed === 'number' && Number.isFinite(parsed) ? parsed : null;
    form.value = { ...form.value, [field]: value };
    formRevision++;
    clearFeedback();
}

function setText(field: 'embeddingModel' | 'generationModel', event: Event) {
    update(field, (event.target as HTMLInputElement).value);
}

function setSearchMode(event: Event) {
    update('searchMode', (event.target as HTMLSelectElement).value as RagFormState['searchMode']);
}

function setProvider(event: Event) {
    update('provider', (event.target as HTMLSelectElement).value);
}

function setOnLimit(event: Event) {
    update('onLimit', (event.target as HTMLSelectElement).value as RagFormState['onLimit']);
}

function setCurrency(event: Event) {
    update('monthlyLimitCurrency', (event.target as HTMLInputElement).value.toUpperCase());
}

async function load() {
    loading.value = true;
    unavailable.value = false;
    loadError.value = '';
    success.value = null;
    try {
        const next = await props.api.rag();
        if (disposed) return;
        config.value = next;
        form.value = ragFormFromConfig(next);
        formRevision++;
        attempted.value = false;
        serverErrors.value = {};
        saveError.value = '';
        conflict.value = false;
    } catch (error) {
        if (disposed) return;
        if (error instanceof ApiError && error.status === 401) {
            emit('expired');
            return;
        }
        if (isRouteUnavailable(error)) unavailable.value = true;
        else loadError.value = 'Не удалось загрузить конфигурацию RAG.';
    } finally {
        if (!disposed) loading.value = false;
    }
}

async function loadNode(showError = true) {
    try {
        const result = await props.api.node();
        if (disposed) return;
        node.value = result;
        nodeUnavailable.value = false;
        nodeError.value = '';
    } catch (error) {
        if (disposed) return;
        if (error instanceof ApiError && error.status === 401) {
            emit('expired');
            return;
        }
        if (showError) {
            nodeUnavailable.value = true;
            nodeError.value = isRouteUnavailable(error)
                ? 'Раздел ключей и провайдеров не подключен на сервере.'
                : 'Не удалось получить список провайдеров и состояние ключа.';
        }
    }
}

function reloadLatest() {
    if (saving.value) return;
    if (!confirmRagReload(dirty.value, message => typeof window === 'undefined' ? false : window.confirm(message))) return;
    success.value = null;
    void load();
    void loadNode();
}

function save() {
    if (!config.value || !form.value || !canEdit.value || saving.value || !dirty.value) return;
    attempted.value = true;
    serverErrors.value = {};
    conflict.value = false;
    saveError.value = '';
    success.value = null;
    const clientErrors = validateRagForm(form.value);
    if (Object.keys(clientErrors).length) {
        saveError.value = 'Проверьте выделенные поля перед сохранением.';
        return;
    }
    const body = ragUpdateFromForm(form.value, config.value.version);
    const submittedRevision = formRevision;
    saving.value = true;
    void (async () => {
        try {
            const result = await props.api.updateRag(body);
            if (disposed) return;
            const merged = mergeRagAfterSave(form.value!, formRevision, submittedRevision, result);
            config.value = merged.config;
            form.value = merged.form;
            success.value = result;
            if (!merged.keepLocal) {
                attempted.value = false;
                serverErrors.value = {};
            }
            conflict.value = false;
            saveError.value = '';
            void loadNode(false);
        } catch (error) {
            if (disposed) return;
            if (error instanceof ApiError) {
                if (error.status === 401) {
                    emit('expired');
                    return;
                }
                if (error.status === 409) {
                    conflict.value = true;
                    saveError.value = '';
                    return;
                }
                if (error.status === 422) {
                    const mapped = mapServerRagFieldErrors(error.fieldErrors);
                    serverErrors.value = mapped;
                    saveError.value = Object.keys(mapped).length
                        ? 'Сервер отклонил часть полей.'
                        : 'Сервер отклонил изменения. Проверьте параметры.';
                    return;
                }
                if (error.status === 403) {
                    saveError.value = 'Недостаточно прав для изменения настроек RAG.';
                    return;
                }
                saveError.value = 'Не удалось сохранить настройки RAG. Повторите попытку.';
                return;
            }
            saveError.value = 'Не удалось сохранить настройки RAG. Проверьте подключение.';
        } finally {
            if (!disposed) saving.value = false;
        }
    })();
}

async function runSearch() {
    const text = query.value.trim();
    if (!text || !form.value || searchBusy.value) return;
    const seq = ++searchSeq;
    searchBusy.value = true;
    searchError.value = '';
    try {
        const result = await props.api.search(text, form.value.searchMode);
        if (disposed || seq !== searchSeq) return;
        hits.value = result;
        searched.value = { query: text, mode: form.value.searchMode };
    } catch (error) {
        if (disposed || seq !== searchSeq) return;
        if (error instanceof ApiError && error.status === 401) {
            emit('expired');
            return;
        }
        hits.value = null;
        searched.value = null;
        searchError.value = 'Не удалось выполнить проверочный поиск.';
    } finally {
        if (!disposed && seq === searchSeq) searchBusy.value = false;
    }
}

function openKeyDialog() {
    if (!canKeys.value || !providers.value.length) return;
    keyNotice.value = '';
    keyError.value = '';
    keyFieldErrors.value = {};
    const current = keyStatus.value;
    const initial = current?.provider && providers.value.some(provider => provider.id === current.provider)
        ? current.provider
        : providers.value[0].id;
    const provider = providers.value.find(item => item.id === initial);
    keyProvider.value = initial;
    keyModel.value = current?.model && provider?.models.includes(current.model)
        ? current.model
        : (provider?.models[0] ?? '');
    keyValue.value = '';
    keyIdempotency.value = crypto.randomUUID();
    keyDialog.value = true;
}

function closeKeyDialog() {
    keyDialog.value = false;
    keyValue.value = '';
    keyError.value = '';
    keyFieldErrors.value = {};
    keyIdempotency.value = null;
}

function setKeyDialog(show: boolean) {
    if (show) keyDialog.value = true;
    else closeKeyDialog();
}

function onKeyInput(event: Event) {
    keyValue.value = (event.target as HTMLInputElement).value;
    keyIdempotency.value = crypto.randomUUID();
    keyFieldErrors.value = { ...keyFieldErrors.value, apiKey: undefined };
}

function validateKey(): boolean {
    const errors: { provider?: string; model?: string; apiKey?: string } = {};
    if (!keyProvider.value || !providers.value.some(provider => provider.id === keyProvider.value)) {
        errors.provider = 'Выберите провайдера из списка.';
    }
    const model = keyModel.value.trim();
    if (model.length > 128) errors.model = 'Название модели не длиннее 128 символов.';
    else if (selectedProvider.value?.kind === 'local' && !model) {
        errors.model = 'Выберите локальную модель.';
    }
    if (keyValue.value.length === 0) errors.apiKey = 'Введите ключ.';
    else if (keyValue.value.trim().length === 0) errors.apiKey = 'Ключ не может состоять из пробелов.';
    else if (keyValue.value.length > 4096) errors.apiKey = 'Ключ не длиннее 4096 символов.';
    keyFieldErrors.value = errors;
    return !Object.keys(errors).length;
}

function saveKey() {
    if (!canKeys.value || keyBusy.value || !keyIdempotency.value) return;
    if (!validateKey()) return;
    const body = {
        provider: keyProvider.value,
        model: keyModel.value.trim() || null,
        apiKey: keyValue.value,
    };
    const key = keyIdempotency.value;
    keyBusy.value = true;
    keyError.value = '';
    keyNotice.value = '';
    void (async () => {
        try {
            const status = await props.api.setLlmKey(body, key);
            if (disposed) return;
            const current = node.value;
            if (current) {
                node.value = { ...current, llm: { ...current.llm, keyStatus: status } };
            }
            keyValue.value = '';
            keyIdempotency.value = null;
            keyFieldErrors.value = {};
            keyDialog.value = false;
            keyNotice.value = 'Ключ сохранён. Значение ключа не возвращается сервером.';
            void loadNode(false);
        } catch (error) {
            if (disposed) return;
            if (error instanceof ApiError) {
                if (error.status === 401) {
                    emit('expired');
                    return;
                }
                if (error.status === 409) {
                    keyIdempotency.value = crypto.randomUUID();
                    keyError.value = 'Запрос с этим ключом уже обработан с другими параметрами. Проверьте данные и повторите сохранение.';
                    return;
                }
                if (error.status === 403) {
                    keyError.value = 'Недостаточно прав для управления ключом.';
                    return;
                }
                if (error.status === 422) {
                    keyError.value = 'Сервер отклонил ключ или выбранную модель. Проверьте поля.';
                    return;
                }
                keyError.value = 'Не удалось сохранить ключ. Повторите попытку.';
                return;
            }
            keyError.value = 'Не удалось сохранить ключ. Проверьте подключение.';
        } finally {
            if (!disposed) keyBusy.value = false;
        }
    })();
}

function removeKey() {
    if (!canKeys.value || removeBusy.value) return;
    if (typeof window !== 'undefined'
        && !window.confirm('Удалить сохранённый ключ LLM? Запросы к модели станут недоступны.')) return;
    removeBusy.value = true;
    keyNotice.value = '';
    keyError.value = '';
    void (async () => {
        try {
            await props.api.removeLlmKey();
            if (disposed) return;
            const previous = node.value?.llm.keyStatus;
            const cleared: LlmKeyStatus = { configured: false, provider: null, model: null, updatedAt: null };
            if (previous?.demo) cleared.demo = previous.demo;
            const current = node.value;
            if (current) {
                node.value = { ...current, llm: { ...current.llm, keyStatus: cleared } };
            }
            keyNotice.value = 'Ключ удалён.';
            void loadNode(false);
        } catch (error) {
            if (disposed) return;
            if (error instanceof ApiError && error.status === 401) {
                emit('expired');
                return;
            }
            keyError.value = error instanceof ApiError && error.status === 403
                ? 'Недостаточно прав для удаления ключа.'
                : 'Не удалось удалить ключ. Повторите попытку.';
        } finally {
            if (!disposed) removeBusy.value = false;
        }
    })();
}

function canLeave(): boolean {
    if (saving.value) return false;
    if (!dirty.value) return true;
    if (typeof window === 'undefined') return false;
    return window.confirm('Есть несохранённые изменения настроек RAG. Покинуть раздел без сохранения?');
}

function onBeforeUnload(event: BeforeUnloadEvent) {
    if (!dirty.value) return;
    event.preventDefault();
    event.returnValue = '';
}

watch(keyProvider, () => {
    if (!keyDialog.value) return;
    const provider = providers.value.find(item => item.id === keyProvider.value);
    if (provider && !provider.models.includes(keyModel.value)) {
        keyModel.value = provider.models[0] ?? '';
    }
    keyIdempotency.value = crypto.randomUUID();
});

watch(keyModel, () => {
    if (keyDialog.value) keyIdempotency.value = crypto.randomUUID();
});

onMounted(() => {
    void load();
    void loadNode();
    window.addEventListener('beforeunload', onBeforeUnload);
});

onUnmounted(() => {
    disposed = true;
    keyValue.value = '';
    window.removeEventListener('beforeunload', onBeforeUnload);
});

defineExpose({ canLeave, dirty });
</script>

<template>
    <section class="rag-settings stack">
        <div class="panel-heading">
            <h2>Настройки RAG</h2>
            <div class="actions">
                <n-button v-if="canEdit" type="primary" :loading="saving" :disabled="!dirty || saving || !form || !config"
                    @click="save">Сохранить настройки</n-button>
                <n-button :loading="loading" :disabled="loading" @click="reloadLatest">Обновить</n-button>
            </div>
        </div>
        <small v-if="demoMode">Демонстрационные данные. Изменения сохраняются только в учебном хранилище браузера.</small>
        <small v-if="!canEdit">Только чтение: управление настройками RAG доступно владельцу установки.</small>

        <n-alert v-if="loading && !config" type="info">Загрузка настроек RAG.</n-alert>
        <n-alert v-else-if="unavailable" type="warning">Раздел настроек RAG не подключен на сервере.</n-alert>
        <n-alert v-else-if="loadError" type="error">
            {{ loadError }}
            <n-button size="small" @click="load">Повторить</n-button>
        </n-alert>

        <section v-if="node?.models" class="rag-section stack" aria-label="Модели узла">
            <div class="panel-heading">
                <h3>Модели узла</h3>
                <span class="node-badge" :class="'state-' + nodeModelsBadgeState(node.models.status)">
                    {{ nodeModelsStatusLabel(node.models.status) }}
                </span>
            </div>
            <small>
                Эмбеддинги: {{ node.models.embedding.model }} ({{ modelReadyLabel(node.models.embedding.ready).toLowerCase() }}<template v-if="node.models.embedding.dimensions">, {{ node.models.embedding.dimensions }} измерений</template>, {{ modelSourceLabel(node.models.embedding.source).toLowerCase() }}).
                Реранкер: {{ node.models.reranker.model }} ({{ modelReadyLabel(node.models.reranker.ready).toLowerCase() }}, {{ modelSourceLabel(node.models.reranker.source).toLowerCase() }}).
                Генерация: {{ node.models.generation.provider ?? 'не выбрана' }} / {{ node.models.generation.model ?? 'не выбрана' }}
                ({{ node.models.generation.external ? 'внешний ИИ-сервис' : 'локальная модель' }}, {{ keyStatusLabel({ configured: node.models.generation.keyConfigured }).toLowerCase() }}).
            </small>
        </section>

        <template v-if="form && config">
            <n-alert v-if="conflict" type="warning" title="Конфигурация изменена на сервере">
                Настройки уже изменились в другой вкладке или другим агентом. Загрузите актуальную конфигурацию, чтобы не перезаписать чужие изменения.
                <div class="rag-conflict-actions">
                    <n-button type="primary" size="small" :loading="loading" @click="reloadLatest">Загрузить актуальную конфигурацию</n-button>
                </div>
            </n-alert>
            <n-alert v-if="saveError" type="error">{{ saveError }}</n-alert>
            <div v-if="dirty" class="rag-dirty" role="status">
                Есть несохранённые изменения: {{ changes.length }}.
            </div>
            <n-alert v-if="pendingReindex" type="warning" title="Потребуется переиндексация">
                Изменены параметры индексации: {{ reindexLabels }}. После сохранения они вступят в силу для новых запусков, а библиотеку потребуется переиндексировать. Уже запущенные и завершённые исследования не изменятся.
            </n-alert>
            <n-alert v-if="success" :type="success.reindexRequired ? 'warning' : 'success'" title="Настройки сохранены">
                <p v-if="success.effectiveForNewRuns.length">
                    Для новых запусков вступят в силу: {{ success.effectiveForNewRuns.map(ragFieldLabel).join(', ') }}.
                </p>
                <p v-else>Значения полей не изменились.</p>
                <p v-if="success.reindexRequired">
                    Требуется переиндексация: {{ success.reindexReason ?? 'изменились параметры индексации' }}.
                </p>
                <p v-else>Переиндексация не требуется.</p>
                <p>Сохранение не меняет уже запущенные и завершённые исследования.</p>
            </n-alert>

            <form class="rag-form" @submit.prevent="save">
                <div class="rag-field rag-check">
                    <label for="rag-enabled">Включить RAG</label>
                    <input id="rag-enabled" type="checkbox" :checked="form.enabled" :disabled="!canEdit"
                        @change="update('enabled', ($event.target as HTMLInputElement).checked)" />
                </div>

                <div class="rag-field">
                    <label for="rag-search-mode">Режим поиска</label>
                    <select id="rag-search-mode" :value="form.searchMode" :disabled="!canEdit"
                        :aria-invalid="!!fieldErrors.searchMode"
                        @change="setSearchMode">
                        <option v-for="(label, value) in ragSearchModeLabels" :key="value" :value="value">{{ label }}</option>
                    </select>
                    <small v-if="fieldErrors.searchMode" class="rag-error">{{ fieldErrors.searchMode }}</small>
                </div>

                <div class="rag-field">
                    <label for="rag-topk">Число фрагментов (topK)</label>
                    <input id="rag-topk" type="number" min="1" max="50" step="1" :value="numberValue(form.topK)"
                        :disabled="!canEdit" :aria-invalid="!!fieldErrors.topK" @input="setNumber('topK', $event)" />
                    <small v-if="fieldErrors.topK" class="rag-error">{{ fieldErrors.topK }}</small>
                </div>

                <div class="rag-field">
                    <label for="rag-threshold">Порог сходства</label>
                    <input id="rag-threshold" type="number" min="0" max="1" step="0.01"
                        :value="numberValue(form.threshold)" :disabled="!canEdit"
                        :aria-invalid="!!fieldErrors.threshold" @input="setNumber('threshold', $event)" />
                    <small v-if="fieldErrors.threshold" class="rag-error">{{ fieldErrors.threshold }}</small>
                </div>

                <div class="rag-field">
                    <label for="rag-chunk-size">Размер фрагмента</label>
                    <input id="rag-chunk-size" type="number" min="64" max="8192" step="1"
                        :value="numberValue(form.chunkSize)" :disabled="!canEdit"
                        :aria-invalid="!!fieldErrors.chunkSize" @input="setNumber('chunkSize', $event)" />
                    <small v-if="fieldErrors.chunkSize" class="rag-error">{{ fieldErrors.chunkSize }}</small>
                </div>

                <div class="rag-field">
                    <label for="rag-chunk-overlap">Перекрытие фрагментов</label>
                    <input id="rag-chunk-overlap" type="number" min="0" max="4096" step="1"
                        :value="numberValue(form.chunkOverlap)" :disabled="!canEdit"
                        :aria-invalid="!!fieldErrors.chunkOverlap" @input="setNumber('chunkOverlap', $event)" />
                    <small v-if="fieldErrors.chunkOverlap" class="rag-error">{{ fieldErrors.chunkOverlap }}</small>
                </div>

                <div class="rag-field">
                    <label for="rag-embedding-model">Модель индексации</label>
                    <input id="rag-embedding-model" type="text" maxlength="128" :list="modelListId"
                        :value="form.embeddingModel" :disabled="!canEdit"
                        :aria-invalid="!!fieldErrors.embeddingModel" @input="setText('embeddingModel', $event)" />
                    <small v-if="fieldErrors.embeddingModel" class="rag-error">{{ fieldErrors.embeddingModel }}</small>
                </div>

                <div class="rag-field">
                    <label for="rag-generation-model">Модель генерации</label>
                    <input id="rag-generation-model" type="text" maxlength="128" :list="modelListId"
                        :value="form.generationModel" :disabled="!canEdit"
                        :aria-invalid="!!fieldErrors.generationModel" @input="setText('generationModel', $event)" />
                    <small v-if="fieldErrors.generationModel" class="rag-error">{{ fieldErrors.generationModel }}</small>
                </div>

                <div class="rag-field">
                    <label for="rag-provider">Провайдер или локальная модель</label>
                    <select id="rag-provider" :value="form.provider" :disabled="!canEdit || !providerChoices.length"
                        :aria-invalid="!!fieldErrors.provider" @change="setProvider">
                        <option v-for="choice in providerChoices" :key="choice.id" :value="choice.id">{{ choice.label }}</option>
                    </select>
                    <small v-if="nodeUnavailable">Список провайдеров с сервера недоступен.</small>
                    <small v-if="fieldErrors.provider" class="rag-error">{{ fieldErrors.provider }}</small>
                </div>

                <datalist :id="modelListId">
                    <option v-for="model in modelSuggestions" :key="model" :value="model" />
                </datalist>

                <div class="rag-field-group">
                    <label class="rag-check">
                        <input type="checkbox" :checked="form.limitEnabled" :disabled="!canEdit"
                            @change="update('limitEnabled', ($event.target as HTMLInputElement).checked)" />
                        Ограничивать месячные расходы
                    </label>
                    <div v-if="form.limitEnabled" class="rag-inline-fields">
                        <div class="rag-field">
                            <label for="rag-limit-amount">Сумма лимита</label>
                            <input id="rag-limit-amount" type="number" min="0" step="0.01"
                                :value="numberValue(form.monthlyLimitAmount)" :disabled="!canEdit"
                                :aria-invalid="!!fieldErrors.monthlyLimit"
                                @input="setNumber('monthlyLimitAmount', $event)" />
                        </div>
                        <div class="rag-field">
                            <label for="rag-limit-currency">Валюта</label>
                            <input id="rag-limit-currency" type="text" maxlength="3" placeholder="USD"
                                :value="form.monthlyLimitCurrency" :disabled="!canEdit"
                                :aria-invalid="!!fieldErrors.monthlyLimit" @input="setCurrency" />
                        </div>
                    </div>
                    <small v-if="fieldErrors.monthlyLimit" class="rag-error">{{ fieldErrors.monthlyLimit }}</small>
                </div>

                <div class="rag-field">
                    <label for="rag-on-limit">При достижении лимита</label>
                    <select id="rag-on-limit" :value="form.onLimit" :disabled="!canEdit"
                        :aria-invalid="!!fieldErrors.onLimit" @change="setOnLimit">
                        <option v-for="(label, value) in ragOnLimitLabels" :key="value" :value="value">{{ label }}</option>
                    </select>
                    <small v-if="fieldErrors.onLimit" class="rag-error">{{ fieldErrors.onLimit }}</small>
                </div>
            </form>

            <section class="rag-section stack">
                <h3>Проверочный поиск</h3>
                <small>
                    Поиск по библиотеке через api.search в режиме формы: {{ ragSearchModeLabels[form.searchMode] }}. Генерация ответа модели не вызывается.
                </small>
                <div class="actions">
                    <input v-model="query" type="search" aria-label="Проверочный поисковый запрос"
                        placeholder="Введите поисковый запрос" @keydown.enter.prevent="runSearch" />
                    <n-button :loading="searchBusy" :disabled="searchBusy || !query.trim()" @click="runSearch">
                        Проверить поиск
                    </n-button>
                </div>
                <n-alert v-if="searchError" type="error">{{ searchError }}</n-alert>
                <template v-if="searched && hits">
                    <small>
                        Запрос «{{ searched.query }}», режим: {{ ragSearchModeLabels[searched.mode] }}. Найдено: {{ hits.length }}.
                    </small>
                    <p v-if="!hits.length">Ничего не найдено.</p>
                    <article v-for="hit in hits" :key="hit.material.key.id + ':' + hit.material.key.version"
                        class="rag-hit stack">
                        <strong>{{ hit.material.name }}, редакция {{ hit.material.key.version }}</strong>
                        <p>{{ hit.excerpt }}</p>
                    </article>
                </template>
            </section>
        </template>

        <section class="rag-section stack">
            <h3>Ключ LLM</h3>
            <small v-if="demoMode">Учебный ключ не хранит и не показывает реальный секрет.</small>
            <n-alert v-if="nodeUnavailable" type="warning">
                {{ nodeError || 'Сведения о ключе и провайдерах недоступны.' }}
                <n-button size="small" @click="loadNode()">Повторить</n-button>
            </n-alert>
            <template v-else-if="keyStatus">
                <dl class="rag-key-status">
                    <dt>Состояние</dt>
                    <dd>{{ keyStatus.configured ? 'Ключ задан' : 'Ключ не задан' }}</dd>
                    <dt>Провайдер</dt>
                    <dd>{{ keyStatus.provider ?? 'Не указан' }}</dd>
                    <dt>Модель</dt>
                    <dd>{{ keyStatus.model ?? 'Не указана' }}</dd>
                    <dt>Изменён</dt>
                    <dd>{{ keyStatus.updatedAt ? dateLabel(keyStatus.updatedAt) : 'Нет данных' }}</dd>
                </dl>
                <small>Сохранённый ключ нельзя прочитать: доступны только замена и удаление.</small>
                <div v-if="canKeys" class="actions">
                    <n-button type="primary" :disabled="!providers.length || keyBusy" @click="openKeyDialog">
                        {{ keyStatus.configured ? 'Заменить ключ' : 'Задать ключ' }}
                    </n-button>
                    <n-button v-if="keyStatus.configured" class="rag-danger" :loading="removeBusy"
                        :disabled="removeBusy" @click="removeKey">Удалить ключ</n-button>
                </div>
                <small v-else>Управление ключом доступно только владельцу установки.</small>
                <small v-if="canKeys && !providers.length">Провайдеры не подключены: задать ключ нельзя.</small>
            </template>
            <n-alert v-if="keyNotice" type="success">{{ keyNotice }}</n-alert>
            <n-alert v-if="keyError && !keyDialog" type="error">{{ keyError }}</n-alert>
        </section>

        <n-modal :show="keyDialog" preset="card" title="Ключ LLM" style="width:min(560px,94vw)"
            @update:show="setKeyDialog">
            <div v-if="keyDialog" class="stack">
                <small>Ключ сохраняется на сервере в зашифрованном виде и после сохранения не возвращается в браузер.
                    Для внешнего провайдера вопрос и найденные фрагменты отправляются через разрешённый шлюз выбранному API;
                    сохранение ключа подтверждает это согласие.</small>
                <div class="rag-field">
                    <label for="llm-key-provider">Провайдер</label>
                    <select id="llm-key-provider" v-model="keyProvider" :disabled="keyBusy">
                        <option v-for="provider in providers" :key="provider.id" :value="provider.id">
                            {{ provider.name }} ({{ provider.kind === 'local' ? 'локальная модель' : 'внешний провайдер' }})
                        </option>
                    </select>
                    <small v-if="keyFieldErrors.provider" class="rag-error">{{ keyFieldErrors.provider }}</small>
                </div>
                <div class="rag-field">
                    <label for="llm-key-model">Модель</label>
                    <select v-if="providerModels.length" id="llm-key-model" v-model="keyModel" :disabled="keyBusy">
                        <option v-for="model in providerModels" :key="model" :value="model">{{ model }}</option>
                    </select>
                    <input v-else id="llm-key-model" v-model="keyModel" type="text" maxlength="128"
                        autocomplete="off" placeholder="Необязательно" :disabled="keyBusy" />
                    <small v-if="keyFieldErrors.model" class="rag-error">{{ keyFieldErrors.model }}</small>
                </div>
                <div class="rag-field">
                    <label for="llm-key-value">{{ keyStatus?.configured ? 'Новый ключ' : 'Ключ' }}</label>
                    <input id="llm-key-value" :value="keyValue" type="password" maxlength="4096"
                        autocomplete="new-password" spellcheck="false" :disabled="keyBusy" @input="onKeyInput" />
                    <small v-if="keyFieldErrors.apiKey" class="rag-error">{{ keyFieldErrors.apiKey }}</small>
                </div>
                <n-alert v-if="keyError" type="error">{{ keyError }}</n-alert>
                <div class="actions rag-dialog-actions">
                    <n-button type="primary" :loading="keyBusy" :disabled="keyBusy" @click="saveKey">Сохранить ключ</n-button>
                    <n-button :disabled="keyBusy" @click="closeKeyDialog">Отмена</n-button>
                </div>
            </div>
        </n-modal>
    </section>
</template>

<style scoped>
.rag-settings { padding: 8px; }
.rag-form {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(240px, 1fr));
    gap: 10px 14px;
}
.rag-field { display: grid; gap: 4px; align-content: start; min-width: 0; }
.rag-field > label { font-weight: 600; }
.rag-field input:not([type=checkbox]),
.rag-field select { width: 100%; }
.rag-check { display: flex; align-items: center; gap: 6px; }
.rag-field.rag-check { grid-template-columns: minmax(0, 1fr) auto; }
.rag-field-group { grid-column: 1 / -1; display: grid; gap: 6px; }
.rag-inline-fields {
    display: grid;
    grid-template-columns: minmax(0, 1fr) 96px;
    gap: 8px;
}
.rag-error { color: var(--danger); }
.rag-dirty {
    color: var(--warning-text);
    background: var(--warning-bg);
    padding: 4px 8px;
    border-radius: var(--radius);
}
.rag-section { border-top: 1px solid var(--line); padding-top: 8px; }
.rag-section h3 { font-size: 1em; margin: 0; }
.node-badge { display: inline-flex; align-items: center; padding: 1px 7px; border-radius: 999px; font-size: .82em; font-weight: 600; border: 1px solid var(--line); background: var(--surface-2); color: var(--muted); white-space: nowrap; }
.node-badge.state-ok { color: var(--primary); background: var(--primary-soft); border-color: var(--primary-soft-strong); }
.node-badge.state-degraded { color: var(--warning-text); background: var(--warning-bg); border-color: color-mix(in srgb, var(--warning-text) 25%, transparent); }
.node-badge.state-down { color: var(--danger); background: var(--danger-bg); border-color: var(--danger-border); }
.rag-hit { border-top: 1px solid var(--line-soft); padding-top: 6px; }
.rag-key-status {
    display: grid;
    grid-template-columns: minmax(110px, 30%) minmax(0, 1fr);
    gap: 0 8px;
}
.rag-key-status dt,
.rag-key-status dd {
    padding: 4px 0;
    border-bottom: 1px solid var(--line-soft);
}
.rag-danger { color: var(--danger); }
.rag-dialog-actions { justify-content: flex-end; }
.rag-conflict-actions { margin-top: 6px; }
@media (max-width: 600px) {
    .rag-form { grid-template-columns: minmax(0, 1fr); }
    .rag-inline-fields { grid-template-columns: minmax(0, 1fr) 90px; }
}
</style>
