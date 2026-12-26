<script setup lang="ts">
import { computed } from 'vue';
import { NAlert, NButton } from 'naive-ui';
import type { LoginAgent } from '../../api/contract.ts';
import Icon from '../../shared/Icon.vue';
import AppFooter from '../../shared/AppFooter.vue';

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
    <main id="content" class="login-screen">
        <div class="login-center">
        <div class="login-shell">
            <header class="login-brand">
                <span class="login-logo"><Icon name="layers" :size="22" /></span>
                <strong>Геоконтекст</strong>
            </header>

            <section class="login-card" aria-label="Вход в кабинет">
                <template v-if="props.loadingSession">
                    <h1>Проверяем сеанс</h1>
                    <div class="login-skeleton" aria-hidden="true"><span></span><span></span><span></span></div>
                </template>

                <template v-else-if="props.sessionError">
                    <h1>Сервис недоступен</h1>
                    <n-alert v-if="props.actionError" type="error">{{ props.actionError }}</n-alert>
                    <p class="login-muted">{{ props.sessionError }}</p>
                    <n-button type="primary" size="large" @click="emit('retry')">Проверить снова</n-button>
                </template>

                <template v-else>
                    <h1>{{ props.demo ? 'Учебный режим' : 'Вход в кабинет' }}</h1>

                    <n-alert v-if="props.actionError" type="error">{{ props.actionError }}</n-alert>

                    <template v-if="props.demo">
                        <p class="login-muted">Данные сохраняются только в этом браузере.</p>
                        <n-button type="primary" size="large" block :loading="props.busy" @click="emit('signIn')">
                            Войти
                        </n-button>
                    </template>

                    <template v-else>
                        <div v-if="props.agents.length" class="agent-list">
                            <span class="login-label">Агенты</span>
                            <a v-for="agent in props.agents" :key="agent.url" class="agent-link" :href="loginLink(agent)">
                                <span class="agent-avatar"><Icon name="user" :size="16" /></span>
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
                                placeholder="https://имя.hub.cybercore-hub.ru/" :aria-invalid="Boolean(props.agentError)">
                            <p v-if="props.agentError" class="agent-error" role="alert">{{ props.agentError }}</p>
                            <n-button type="primary" size="large" attr-type="submit" :loading="props.busy">
                                Войти
                            </n-button>
                        </form>
                    </template>
                </template>
            </section>
        </div>
        </div>
        <AppFooter />
    </main>
</template>

<style scoped>
.login-screen {
    min-height: 100dvh;
    height: 100dvh;
    overflow: auto;
    display: flex;
    flex-direction: column;
    background: var(--bg);
}
.login-center {
    flex: 1;
    display: grid;
    place-items: center;
    padding: clamp(20px, 5vw, 48px);
}
.login-shell {
    width: min(100%, 380px);
    display: grid;
    gap: 18px;
}
.login-brand {
    display: flex;
    align-items: center;
    justify-content: center;
    gap: 10px;
    font-size: 1.18em;
    font-weight: 600;
    letter-spacing: -.01em;
}
.login-logo {
    display: inline-flex; align-items: center; justify-content: center;
    width: 38px; height: 38px; border-radius: 50%;
    color: var(--panel); background: var(--text);
}
.login-card {
    width: 100%;
    display: grid; gap: 14px; padding: clamp(20px, 4vw, 24px);
    border: 1px solid var(--line); border-radius: var(--radius); background: var(--panel);
    box-shadow: var(--shadow-sm);
}
.login-card h1 { margin: 0; font-size: 22px; font-weight: 600; line-height: 1.25; letter-spacing: -.01em; }
.login-muted { margin: 0; color: var(--muted); line-height: 1.5; font-size: .92em; }
.login-label { display: block; font-size: .84em; font-weight: 600; color: var(--muted); margin-bottom: 2px; }
.login-skeleton { display: grid; gap: 8px; margin-top: 6px; }
.login-skeleton span {
    height: 34px; border-radius: var(--radius); background: linear-gradient(90deg, var(--surface) 25%, var(--surface-2) 40%, var(--surface) 60%);
    background-size: 300% 100%; animation: login-shimmer 1.4s ease infinite;
}
@keyframes login-shimmer { from { background-position: 100% 0; } to { background-position: 0 0; } }
.agent-list { display: grid; gap: 8px; }
.agent-link {
    display: flex; align-items: center; gap: 10px;
    padding: 9px 12px; border: 1px solid var(--line); border-radius: var(--radius);
    background: var(--surface); color: var(--text); text-decoration: none;
    transition: border-color .12s ease, background .12s ease;
}
.agent-link:hover, .agent-link:focus-visible {
    border-color: var(--muted); background: var(--hover); text-decoration: none;
}
.agent-avatar {
    display: inline-flex; align-items: center; justify-content: center; flex: none;
    width: 32px; height: 32px; border-radius: 50%; background: var(--panel); color: var(--muted);
    border: 1px solid var(--line);
}
.agent-text { display: grid; gap: 1px; min-width: 0; flex: 1; }
.agent-name { font-weight: 600; font-size: .94em; }
.agent-url { color: var(--muted); font-size: .84em; overflow-wrap: anywhere; }
.agent-action {
    flex: none; padding: 4px 12px; border-radius: var(--radius);
    background: var(--cta-bg); color: var(--cta-fg); font-weight: 500; font-size: .88em;
}
.agent-form { display: grid; gap: 9px; padding-top: 14px; border-top: 1px solid var(--line-soft); }
.agent-list + .agent-form { margin-top: 2px; }
.login-card > .agent-form:first-of-type { padding-top: 0; border-top: 0; }
.agent-form label { font-weight: 600; font-size: .88em; }
.agent-form input {
    width: 100%; padding: 8px 12px; border: 1px solid var(--line);
    border-radius: var(--radius); background: var(--panel); color: var(--text); font: inherit;
    box-shadow: var(--shadow-sm);
}
.agent-form input:focus-visible { border-color: var(--primary); outline: none; box-shadow: 0 0 0 3px color-mix(in srgb, var(--primary) 25%, transparent); }
.agent-form input[aria-invalid="true"] { border-color: var(--danger); }
.agent-error { margin: 0; color: var(--danger); font-size: .88em; }
@media (prefers-reduced-motion: reduce) {
    .login-skeleton span { animation: none; }
    .agent-link { transition: none; }
}
</style>
