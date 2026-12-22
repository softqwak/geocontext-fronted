<script setup lang="ts">
import { onMounted, ref } from 'vue';
import { ApiError, type GeoContextApi } from '../../../api/api.ts';
import type { AgentDirectory, AgentRequest, Capabilities, TrustedAgent } from '../../../api/contract.ts';

const props = defineProps<{
    api: GeoContextApi;
    capabilities: Capabilities;
    demo: boolean;
}>();
const emit = defineEmits<{
    expired: [];
    changed: [];
}>();

type Draft = { name: string; did: string };

const directory = ref<AgentDirectory | null>(null);
const loading = ref(true);
const busy = ref(false);
const error = ref('');
const notice = ref('');
const drafts = ref<Record<string, Draft>>({});
const manual = ref({ name: '', url: '', did: '' });
const showManual = ref(false);

function hostName(url: string) {
    try { return new URL(url).hostname; } catch { return url; }
}

function ensureDraft(request: AgentRequest) {
    if (!drafts.value[request.url]) {
        drafts.value = {
            ...drafts.value,
            [request.url]: { name: hostName(request.url), did: '' },
        };
    }
}

function apply(next: AgentDirectory) {
    directory.value = next;
    for (const request of next.requests) ensureDraft(request);
}

function errorText(caught: unknown) {
    if (caught instanceof ApiError) {
        if (caught.status === 401) return 'Сеанс истёк. Войдите снова.';
        if (caught.code === 'invalid_name') return 'Укажите имя агента длиной до 200 символов.';
        if (caught.code === 'invalid_agent') return 'Укажите HTTPS-адрес агента без пути и параметров.';
        if (caught.code === 'invalid_did') return 'Укажите корректный DID агента did:cybercore:...';
        if (caught.code === 'agent_exists') return 'Агент с таким адресом уже подключён.';
        if (caught.code === 'did_exists') return 'Агент с таким DID уже подключён.';
        if (caught.code === 'limit_reached') return 'Достигнут предел дополнительных агентов.';
        if (caught.code === 'not_connected') return 'Подключение агентов недоступно в демо-режиме.';
    }
    return 'Не удалось выполнить действие. Проверьте подключение и повторите попытку.';
}

async function load() {
    loading.value = true;
    error.value = '';
    try {
        apply(await props.api.agents());
    } catch (caught) {
        if (caught instanceof ApiError && caught.status === 401) {
            emit('expired');
            return;
        }
        error.value = errorText(caught);
    } finally {
        loading.value = false;
    }
}

async function run(action: () => Promise<AgentDirectory>, success: string) {
    if (busy.value) return;
    busy.value = true;
    error.value = '';
    notice.value = '';
    try {
        apply(await action());
        notice.value = success;
        emit('changed');
    } catch (caught) {
        if (caught instanceof ApiError && caught.status === 401) {
            emit('expired');
            return;
        }
        error.value = errorText(caught);
    } finally {
        busy.value = false;
    }
}

function approve(request: AgentRequest) {
    const draft = drafts.value[request.url];
    if (!draft) return;
    void run(() => props.api.trustAgent({ name: draft.name, url: request.url, did: draft.did }),
        'Агент добавлен в доверенные. Теперь можно войти через него.');
}

function dismiss(request: AgentRequest) {
    void run(() => props.api.dismissAgentRequest(request.url), 'Заявка скрыта.');
}

function remove(agent: TrustedAgent) {
    void run(() => props.api.removeAgent(agent.url), 'Агент удалён из доверенных.');
}

function addManual() {
    void run(() => props.api.trustAgent({
        name: manual.value.name,
        url: manual.value.url,
        did: manual.value.did,
    }), 'Агент добавлен в доверенные.');
    manual.value = { name: '', url: '', did: '' };
}

onMounted(() => {
    void load();
});
</script>

<template>
    <div class="agents-page">
        <header class="agents-head">
            <div>
                <h2>Агенты</h2>
                <p class="agents-muted">
                    Агенты Cybercore, которым разрешён вход в этот кабинет. Новый агент, который попытался войти,
                    появляется здесь как заявка и отмечается уведомлением в кабинете.
                </p>
            </div>
            <button type="button" class="agents-btn" :disabled="loading || busy" @click="load">
                Обновить
            </button>
        </header>

        <div v-if="notice" class="agents-notice success" role="status">{{ notice }}</div>
        <div v-if="error" class="agents-notice error" role="alert">{{ error }}</div>
        <p v-if="loading && !directory" class="agents-muted" role="status">Загружаем список агентов...</p>

        <template v-if="directory">
            <section v-if="directory.requests.length" class="agents-section" aria-labelledby="agent-requests-title">
                <div class="agents-section-head">
                    <h3 id="agent-requests-title">Заявки на подключение</h3>
                    <span class="agents-badge warning">{{ directory.requests.length }}</span>
                </div>
                <article v-for="request in directory.requests" :key="request.url" class="agents-card pending">
                    <p class="agents-url"><code>{{ request.url }}</code></p>
                    <p class="agents-muted">
                        Попыток входа: {{ request.attempts }}. Последняя: {{ new Date(request.lastSeenAt).toLocaleString('ru') }}.
                    </p>
                    <div v-if="drafts[request.url]" class="agents-form">
                        <label>
                            <span>Имя агента</span>
                            <input v-model="drafts[request.url].name" type="text" maxlength="200"
                                placeholder="Например, Локальный агент" />
                        </label>
                        <label>
                            <span>DID агента</span>
                            <input v-model="drafts[request.url].did" type="text" spellcheck="false"
                                placeholder="did:cybercore:..." />
                        </label>
                        <p class="agents-hint">
                            DID указан в файле <code>.local/credentials.txt</code> или в настройках агента.
                        </p>
                        <div class="agents-actions">
                            <button type="button" class="agents-btn primary" :disabled="busy"
                                @click="approve(request)">
                                Сделать доверенным
                            </button>
                            <button type="button" class="agents-btn" :disabled="busy" @click="dismiss(request)">
                                Скрыть заявку
                            </button>
                        </div>
                    </div>
                </article>
            </section>

            <section class="agents-section" aria-labelledby="trusted-agents-title">
                <div class="agents-section-head">
                    <h3 id="trusted-agents-title">Доверенные агенты</h3>
                    <span class="agents-badge">{{ directory.items.length }}</span>
                </div>
                <p v-if="!directory.items.length" class="agents-muted">Доверенных агентов пока нет.</p>
                <article v-for="agent in directory.items" :key="agent.url" class="agents-card">
                    <div class="agents-card-head">
                        <strong>{{ agent.name }}</strong>
                        <span class="agents-badge" :class="{ dynamic: agent.source === 'cabinet' }">
                            {{ agent.source === 'cabinet' ? 'подключён в кабинете' : 'из конфигурации' }}
                        </span>
                    </div>
                    <p class="agents-url"><code>{{ agent.url }}</code></p>
                    <p class="agents-did"><span>DID:</span> <code>{{ agent.did }}</code></p>
                    <p v-if="agent.addedAt" class="agents-muted">
                        Добавлен: {{ new Date(agent.addedAt).toLocaleString('ru') }}
                    </p>
                    <div v-if="agent.source === 'cabinet'" class="agents-actions">
                        <button type="button" class="agents-btn danger" :disabled="busy" @click="remove(agent)">
                            Удалить из доверенных
                        </button>
                    </div>
                </article>
            </section>

            <section class="agents-section" aria-labelledby="add-agent-title">
                <div class="agents-section-head">
                    <h3 id="add-agent-title">Подключить агента вручную</h3>
                    <button type="button" class="agents-btn" @click="showManual = !showManual">
                        {{ showManual ? 'Скрыть' : 'Показать' }}
                    </button>
                </div>
                <div v-if="showManual" class="agents-card agents-form">
                    <label>
                        <span>Имя агента</span>
                        <input v-model="manual.name" type="text" maxlength="200" placeholder="Например, Локальный агент" />
                    </label>
                    <label>
                        <span>Адрес агента (HTTPS-origin)</span>
                        <input v-model="manual.url" type="url" spellcheck="false"
                            placeholder="https://agent.example" />
                    </label>
                    <label>
                        <span>DID агента</span>
                        <input v-model="manual.did" type="text" spellcheck="false" placeholder="did:cybercore:..." />
                    </label>
                    <div class="agents-actions">
                        <button type="button" class="agents-btn primary" :disabled="busy" @click="addManual">
                            Добавить доверенного агента
                        </button>
                    </div>
                </div>
            </section>
        </template>
    </div>
</template>

<style scoped>
.agents-page { display: grid; gap: 12px; padding: 8px; align-content: start; }
.agents-head { display: flex; flex-wrap: wrap; align-items: flex-start; justify-content: space-between; gap: 8px; }
.agents-head h2 { margin: 0; }
.agents-muted { color: var(--muted); font-size: .92em; margin: 0; }
.agents-section { display: grid; gap: 8px; }
.agents-section-head { display: flex; align-items: center; justify-content: space-between; gap: 8px; }
.agents-section-head h3 { margin: 0; font-size: 1em; }
.agents-card { display: grid; gap: 6px; padding: 10px; border: 1px solid var(--line); border-radius: var(--radius); background: var(--panel); }
.agents-card.pending { border-color: color-mix(in srgb, var(--warning-text) 35%, var(--line)); }
.agents-card-head { display: flex; flex-wrap: wrap; align-items: center; gap: 8px; }
.agents-url, .agents-did { margin: 0; overflow-wrap: anywhere; font-size: .92em; }
.agents-did span { color: var(--muted); }
.agents-badge { display: inline-flex; align-items: center; padding: 1px 7px; border-radius: 999px; font-size: .82em; font-weight: 600; border: 1px solid var(--line); background: var(--surface-2); color: var(--muted); white-space: nowrap; }
.agents-badge.warning { color: var(--warning-text); background: var(--warning-bg); }
.agents-badge.dynamic { color: var(--primary); }
.agents-form { display: grid; gap: 8px; }
.agents-form label { display: grid; gap: 4px; font-weight: 600; }
.agents-form input { width: 100%; padding: 7px 9px; border: 1px solid var(--line); border-radius: var(--radius); background: var(--surface); color: var(--text); font: inherit; }
.agents-hint { margin: 0; color: var(--muted); font-size: .88em; }
.agents-actions { display: flex; flex-wrap: wrap; gap: 8px; }
.agents-btn { border: 1px solid var(--line); background: var(--panel); color: var(--text); border-radius: var(--radius); padding: 5px 10px; min-height: 28px; font: inherit; cursor: pointer; }
.agents-btn:hover:not(:disabled) { background: var(--hover); color: var(--primary); }
.agents-btn:disabled { opacity: .55; cursor: default; }
.agents-btn.primary { background: var(--primary); color: var(--primary-on); border-color: var(--primary); }
.agents-btn.danger { color: var(--danger); }
.agents-notice { padding: 8px 10px; border: 1px solid var(--line); border-radius: var(--radius); }
.agents-notice.success { color: var(--primary); background: var(--hover); }
.agents-notice.error { color: var(--danger); background: var(--danger-bg); border-color: var(--danger-border); }
</style>
