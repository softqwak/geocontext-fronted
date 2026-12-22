<script setup lang="ts">
import { computed } from 'vue';
import { NAlert, NButton } from 'naive-ui';
import type { LoginAgent } from '../../api/contract.ts';

const props = defineProps<{
    demo: boolean;
    loadingSession: boolean;
    sessionError: string;
    actionError: string;
    busy: boolean;
    agents: LoginAgent[];
    agentUrl: string;
    agentError: string;
}>();

const emit = defineEmits<{
    (e: 'update:agentUrl', value: string): void;
    (e: 'retry'): void;
    (e: 'signIn'): void;
    (e: 'signInWithUrl'): void;
}>();

const model = computed({
    get: () => props.agentUrl,
    set: (value: string) => emit('update:agentUrl', value),
});

function loginLink(agent: LoginAgent) {
    return '/api/v1/session/login?agent=' + encodeURIComponent(agent.url);
}

function agentHost(url: string) {
    try {
        return new URL(url).host;
    } catch {
        return url;
    }
}
</script>

<template>
    <main id="content" class="guest">
        <h2>Геоконтекст</h2>
        <n-alert v-if="actionError" type="error">{{ actionError }}</n-alert>
        <p v-if="loadingSession" role="status">Проверяем сеанс</p>
        <section v-else-if="sessionError" class="panel guest">
            <h1>Сервис недоступен</h1>
            <p>{{ sessionError }}</p>
            <n-button type="primary" @click="emit('retry')">Проверить снова</n-button>
        </section>
        <section v-else class="panel guest">
            <h1>Вход в кабинет</h1>
            <template v-if="demo">
                <p>Учебный сеанс открывает кабинет с синтетическими схемами.</p>
                <n-button type="primary" :loading="busy" @click="emit('signIn')">Войти в демо</n-button>
            </template>
            <template v-else>
                <p>Войдите через реального агента Cybercore по его ссылке.</p>
                <div v-if="agents.length" class="agent-list">
                    <a v-for="agent in agents" :key="agent.url" class="agent-link" :href="loginLink(agent)">
                        <span class="agent-text">
                            <span class="agent-name">{{ agent.name }}</span>
                            <span class="agent-url">{{ agentHost(agent.url) }}</span>
                        </span>
                        <span class="agent-action">Войти</span>
                    </a>
                </div>
                <form class="agent-form" novalidate @submit.prevent="emit('signInWithUrl')">
                    <label for="agent-url">Адрес агента</label>
                    <input id="agent-url" v-model="model" type="url" inputmode="url" autocomplete="url"
                        placeholder="https://имя.hub.cybercore-hub.ru/" :aria-invalid="Boolean(agentError)">
                    <p v-if="agentError" class="agent-error" role="alert">{{ agentError }}</p>
                    <n-button type="primary" attr-type="submit" :loading="busy">Войти через агента</n-button>
                </form>
                <p class="agent-note">Сессия выдаётся только после проверки подписи утверждения агента.</p>
            </template>
        </section>
    </main>
</template>

<style scoped>
.agent-list { display: grid; gap: 8px; margin-top: 16px; }
.agent-link {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 12px;
    padding: 10px 12px;
    border: 1px solid var(--line);
    border-radius: var(--radius);
    background: var(--surface);
    color: var(--text);
    text-decoration: none;
}
.agent-link:hover, .agent-link:focus-visible { border-color: var(--primary); background: var(--hover); }
.agent-text { display: grid; gap: 2px; min-width: 0; }
.agent-name { font-weight: 600; }
.agent-url { color: var(--muted); font-size: .92em; overflow-wrap: anywhere; }
.agent-action {
    flex: none;
    padding: 4px 10px;
    border-radius: var(--radius);
    background: var(--primary);
    color: var(--primary-on);
    font-weight: 600;
}
.agent-form { display: grid; gap: 10px; margin-top: 18px; }
.agent-form label { font-weight: 600; }
.agent-form input {
    width: 100%;
    padding: 10px 12px;
    border: 1px solid var(--line);
    border-radius: var(--radius);
    background: var(--surface);
    color: var(--text);
    font: inherit;
}
.agent-form input:focus-visible { border-color: var(--primary); outline: none; }
.agent-form input[aria-invalid="true"] { border-color: #c85d5d; }
.agent-error { margin: 0; color: #b33a3a; }
.agent-note { margin: 14px 0 0; color: var(--muted); font-size: .9em; }
</style>
