<script setup lang="ts">
import { defineAsyncComponent, onMounted, ref, shallowRef, watch } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import { NAlert, NButton, NConfigProvider, darkTheme, ruRU } from 'naive-ui';
import { agentUrlError, normalizeAgentUrl } from '../shared/agent-url.ts';
import { ApiError } from '../api/api.ts';
import type { GeoContextApi } from '../api/api.ts';
import type { ResearchApi } from '../api/research-model.ts';
import { sessionCapabilities, type LoginAgent, type Session } from '../api/contract.ts';
import { useAppearance } from '../shared/settings.ts';
const Workspace = defineAsyncComponent(() => import('../workspace/Workspace.vue'));

const props = defineProps<{ api: GeoContextApi; researchApi: ResearchApi; demo: boolean }>();
const route = useRoute();
const router = useRouter();
const { resolvedTheme, themeOverrides: theme } = useAppearance();
const session = shallowRef<Session | null>(null);
const loadingSession = ref(true);
const agents = ref<LoginAgent[]>([]);
const sessionError = ref('');
const actionError = ref('');
const agentUrl = ref('');
const agentError = ref('');
const busy = ref(false);
const workspace = ref<InstanceType<typeof Workspace>>();
let expiry: ReturnType<typeof setTimeout>;

function message(error: unknown) {
    if (error instanceof ApiError && error.code === 'unsupported_response') {
        return 'Получен несовместимый ответ. Проверьте версию контракта.';
    }
    return 'Не удалось получить ответ от API. Повторите попытку.';
}

function setSession(next: Session | null) {
    clearTimeout(expiry);
    const remaining = next ? Date.parse(next.expiresAt) - Date.now() : 0;
    session.value = remaining > 0 ? next : null;
    if (session.value) {
        expiry = setTimeout(() => setSession(null), Math.min(remaining, 2_147_483_647));
    }
}

async function checkSession() {
    loadingSession.value = true;
    sessionError.value = '';
    try {
        setSession(await props.api.session());
    } catch (error) {
        setSession(null);
        sessionError.value = message(error);
    } finally {
        loadingSession.value = false;
    }
}

async function loadAgents() {
    if (props.demo) return;
    try {
        agents.value = await props.api.loginAgents();
    } catch {
        agents.value = [];
    }
}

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

async function signInWithUrl() {
    agentError.value = '';
    const url = normalizeAgentUrl(agentUrl.value);
    if (!url) {
        agentError.value = agentUrlError;
        return;
    }
    busy.value = true;
    try {
        await props.api.signIn(url);
    } catch (error) {
        actionError.value = message(error);
    } finally {
        busy.value = false;
    }
}

async function completeSignIn() {
    const state = new URLSearchParams(globalThis.location.search).get('state');
    const fragment = globalThis.location.hash.startsWith('#a=') ? globalThis.location.hash.slice(3) : '';
    if (!state || !fragment) {
        sessionError.value = 'Ссылка входа неполная. Повторите вход через Cybercore.';
        return;
    }
    try {
        const normalized = fragment.replace(/-/g, '+').replace(/_/g, '/');
        const bytes = Uint8Array.from(atob(normalized.padEnd(Math.ceil(normalized.length / 4) * 4, '=')),
            symbol => symbol.charCodeAt(0));
        const assertion = JSON.parse(new TextDecoder().decode(bytes));
        const response = await fetch('/api/geocontext/viewer/session', {
            method: 'POST',
            credentials: 'same-origin',
            mode: 'same-origin',
            redirect: 'error',
            cache: 'no-store',
            headers: { 'Content-Type': 'application/json', Accept: 'application/json, application/problem+json' },
            body: JSON.stringify({ state, assertion }),
        });
        if (!response.ok) throw new Error('exchange_failed');
        globalThis.history.replaceState(null, '', '/');
        await router.replace({ name: 'home' });
    } catch {
        sessionError.value = 'Не удалось завершить вход. Повторите попытку.';
    }
}

async function signIn() {
    busy.value = true;
    actionError.value = '';
    try {
        const entered = await props.api.signIn();
        if (entered) {
            setSession(entered);
            await router.replace({ name: 'home' });
        }
    } catch (error) {
        actionError.value = message(error);
    } finally {
        busy.value = false;
    }
}

async function signOut() {
    if (workspace.value && !await workspace.value.canLeave()) return;
    busy.value = true;
    actionError.value = '';
    try {
        await props.api.signOut();
        setSession(null);
        await router.replace({ name: 'login' });
    } catch (error) {
        actionError.value = 'Не удалось завершить сеанс. Повторите выход.';
    } finally {
        busy.value = false;
    }
}

watch([session, loadingSession, sessionError, () => route.name], ([current, loading, error, name]) => {
    if (loading || error || !name) return;
    if (!current && name !== 'login') void router.replace({ name: 'login' });
    if (current && name === 'login') void router.replace({ name: 'home' });
});

onMounted(async () => {
    if (route.name === 'authCallback') await completeSignIn();
    if (!props.demo) await loadAgents();
    await checkSession();
});
</script>

<template>
    <n-config-provider :theme="resolvedTheme === 'dark' ? darkTheme : null" :theme-overrides="theme" :locale="ruRU">
        <a class="skip" href="#content">Перейти к содержимому</a>
        <Workspace v-if="session" ref="workspace" :api="api" :research-api="researchApi" :demo="demo" :agent="session.agent.name"
            :capabilities="sessionCapabilities(session)" :busy="busy" :error="actionError"
            @expired="setSession(null)" @logout="signOut" />
        <main v-else id="content" class="guest">
            <h2>Геоконтекст</h2>
        <n-alert v-if="actionError" type="error">{{ actionError }}</n-alert>
        <p v-if="loadingSession" role="status">Проверяем сеанс</p>
        <section v-else-if="sessionError" class="panel guest">
            <h1>Сервис недоступен</h1>
            <p>{{ sessionError }}</p>
            <n-button type="primary" @click="checkSession">Проверить снова</n-button>
        </section>
        <section v-else-if="!session" class="panel guest">
            <h1>Вход в кабинет</h1>
            <template v-if="demo">
                <p>Учебный сеанс открывает кабинет с синтетическими схемами.</p>
                <n-button type="primary" :loading="busy" @click="signIn">Войти в демо</n-button>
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
                <form class="agent-form" novalidate @submit.prevent="signInWithUrl">
                    <label for="agent-url">Адрес агента</label>
                    <input id="agent-url" v-model="agentUrl" type="url" inputmode="url" autocomplete="url"
                        placeholder="https://имя.hub.cybercore-hub.ru/" :aria-invalid="Boolean(agentError)">
                    <p v-if="agentError" class="agent-error" role="alert">{{ agentError }}</p>
                    <n-button type="primary" attr-type="submit" :loading="busy">Войти через агента</n-button>
                </form>
                <p class="agent-note">Сессия выдаётся только после проверки подписи утверждения агента.</p>
            </template>
        </section>
        </main>
    </n-config-provider>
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
