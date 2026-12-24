<script setup lang="ts">
import { computed } from 'vue';
import { NAlert, NButton } from 'naive-ui';
import type { LoginAgent } from '../../api/contract.ts';
import Icon from '../../shared/Icon.vue';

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
                    <h1>{{ props.demo ? 'Демо-режим' : 'Вход в кабинет' }}</h1>

                    <n-alert v-if="props.actionError" type="error">{{ props.actionError }}</n-alert>

                    <template v-if="props.demo">
                        <p class="login-muted">Данные сохраняются только в этом браузере.</p>
                        <n-button type="primary" size="large" block :loading="props.busy" @click="emit('signIn')">
                            Войти в демо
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
    </main>
</template>

<style scoped>
.login-screen {
    min-height: 100dvh;
    height: 100dvh;
    overflow: auto;
    display: grid;
    place-items: center;
    padding: clamp(20px, 5vw, 48px);
    background:
        radial-gradient(760px 460px at 12% -10%, color-mix(in srgb, var(--primary) 14%, transparent), transparent 65%),
        radial-gradient(640px 420px at 92% 108%, color-mix(in srgb, var(--primary) 9%, transparent), transparent 62%),
        var(--bg);
}
.login-shell {
    width: min(100%, 420px);
    display: grid;
    gap: 18px;
}
.login-brand {
    display: flex;
    align-items: center;
    justify-content: center;
    gap: 10px;
    font-size: 1.12em;
    letter-spacing: -.01em;
}
.login-logo {
    display: inline-flex; align-items: center; justify-content: center;
    width: 38px; height: 38px; border-radius: 11px;
    color: var(--primary-on); background: linear-gradient(145deg, var(--primary), color-mix(in srgb, var(--primary) 65%, #0b1f1b));
    box-shadow: 0 8px 20px color-mix(in srgb, var(--primary) 28%, transparent);
}
.login-card {
    width: 100%;
    display: grid; gap: 14px; padding: clamp(22px, 4vw, 30px);
    border: 1px solid var(--line); border-radius: 16px; background: var(--panel);
    box-shadow: 0 22px 60px rgb(16 40 34 / 12%), 0 2px 6px rgb(16 40 34 / 5%);
}
.login-card h1 { margin: 0; font-size: 1.55em; line-height: 1.2; letter-spacing: -.02em; }
.login-muted { margin: 0; color: var(--muted); line-height: 1.5; }
.login-label { display: block; font-size: .86em; font-weight: 650; color: var(--muted); margin-bottom: 2px; }
.login-skeleton { display: grid; gap: 8px; margin-top: 6px; }
.login-skeleton span {
    height: 34px; border-radius: 8px; background: linear-gradient(90deg, var(--surface) 25%, var(--surface-2) 40%, var(--surface) 60%);
    background-size: 300% 100%; animation: login-shimmer 1.4s ease infinite;
}
@keyframes login-shimmer { from { background-position: 100% 0; } to { background-position: 0 0; } }
.agent-list { display: grid; gap: 8px; }
.agent-link {
    display: flex; align-items: center; gap: 10px;
    padding: 10px 12px; border: 1px solid var(--line); border-radius: 10px;
    background: var(--surface); color: var(--text); text-decoration: none;
    transition: border-color .14s ease, background .14s ease, transform .14s ease;
}
.agent-link:hover, .agent-link:focus-visible {
    border-color: var(--primary); background: var(--primary-soft); transform: translateY(-1px);
}
.agent-avatar {
    display: inline-flex; align-items: center; justify-content: center; flex: none;
    width: 34px; height: 34px; border-radius: 9px; background: var(--panel); color: var(--primary);
    border: 1px solid var(--line-soft);
}
.agent-text { display: grid; gap: 1px; min-width: 0; flex: 1; }
.agent-name { font-weight: 650; }
.agent-url { color: var(--muted); font-size: .88em; overflow-wrap: anywhere; }
.agent-action {
    flex: none; padding: 5px 11px; border-radius: 8px;
    background: var(--primary); color: var(--primary-on); font-weight: 650; font-size: .92em;
}
.agent-form { display: grid; gap: 9px; padding-top: 14px; border-top: 1px solid var(--line-soft); }
.agent-list + .agent-form { margin-top: 2px; }
.login-card > .agent-form:first-of-type { padding-top: 0; border-top: 0; }
.agent-form label { font-weight: 650; font-size: .92em; }
.agent-form input {
    width: 100%; padding: 10px 12px; border: 1px solid var(--line);
    border-radius: 9px; background: var(--surface); color: var(--text); font: inherit;
}
.agent-form input:focus-visible { border-color: var(--primary); outline: 2px solid color-mix(in srgb, var(--primary) 25%, transparent); }
.agent-form input[aria-invalid="true"] { border-color: var(--danger); }
.agent-error { margin: 0; color: var(--danger); font-size: .92em; }
@media (prefers-reduced-motion: reduce) {
    .login-skeleton span { animation: none; }
    .agent-link { transition: none; }
}
</style>
