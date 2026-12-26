<script setup lang="ts">
import { computed, onUnmounted, ref, watch } from 'vue';
import { NAlert, NButton, NModal } from 'naive-ui';
import { ApiError, type GeoContextApi } from '../../api/api.ts';
import { dateLabel, type Capabilities, type LlmKeyInput, type LlmKeyStatus, type LlmProvider, type NodeStatus } from '../../api/contract.ts';

const props = defineProps<{
    api: GeoContextApi;
    capabilities: Capabilities;
    node: NodeStatus | null;
    nodeUnavailable: boolean;
    nodeError: string;
    demoMode: boolean;
}>();
const emit = defineEmits<{ expired: []; reloadNode: [showError?: boolean]; keyStatus: [status: LlmKeyStatus] }>();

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

const canKeys = computed(() => props.capabilities.manageKeys);
const providers = computed<LlmProvider[]>(() => props.node?.llm.providers ?? []);
const keyStatus = computed<LlmKeyStatus | null>(() => props.node?.llm.keyStatus ?? null);
const selectedProvider = computed<LlmProvider | null>(() =>
    providers.value.find(provider => provider.id === keyProvider.value) ?? null);
const providerModels = computed(() => selectedProvider.value?.models ?? []);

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

let disposed = false;

function saveKey() {
    if (!canKeys.value || keyBusy.value || !keyIdempotency.value) return;
    if (!validateKey()) return;
    const body: LlmKeyInput = {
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
            emit('keyStatus', status);
            keyValue.value = '';
            keyIdempotency.value = null;
            keyFieldErrors.value = {};
            keyDialog.value = false;
            keyNotice.value = 'Ключ сохранён. Значение ключа не возвращается сервером.';
            emit('reloadNode', false);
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
            const previous = keyStatus.value;
            const cleared: LlmKeyStatus = { configured: false, provider: null, model: null, updatedAt: null };
            if (previous?.demo) cleared.demo = previous.demo;
            emit('keyStatus', cleared);
            keyNotice.value = 'Ключ удалён.';
            emit('reloadNode', false);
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

onUnmounted(() => {
    disposed = true;
    keyValue.value = '';
});
</script>

<template>
    <section class="rag-section stack">
        <h3>Ключ LLM</h3>
        <small v-if="demoMode">Учебный ключ не хранит и не показывает реальный секрет.</small>
        <n-alert v-if="nodeUnavailable" type="warning">
            {{ nodeError || 'Сведения о ключе и провайдерах недоступны.' }}
            <n-button size="small" @click="emit('reloadNode')">Повторить</n-button>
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
.rag-section { border-top: 1px solid var(--line); padding-top: 16px; display: grid; gap: 8px; }
.rag-section h3 { font-size: 1em; margin: 0; }
.rag-field { display: grid; gap: 4px; align-content: start; min-width: 0; }
.rag-field > label { font-weight: 600; }
.rag-field input:not([type=checkbox]),
.rag-field select { width: 100%; }
.rag-error { color: var(--danger); }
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
</style>
