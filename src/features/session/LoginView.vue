<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, ref } from 'vue';
import { NButton } from 'naive-ui';
import AgentAvatar from '../../shared/AgentAvatar.vue';
import Icon from '../../shared/Icon.vue';
import AppFooter from '../../shared/AppFooter.vue';
import {
    agentDisplayName, agentHost, agentUrlError, composeAgentUrl, type RememberedAgent,
} from './agent-url.ts';

const props = defineProps<{
    demo: boolean;
    loadingSession: boolean;
    sessionError: string;
    actionError: string;
    busy: boolean;
    agents: RememberedAgent[];
}>();

const emit = defineEmits<{
    (e: 'retry'): void;
    (e: 'signIn'): void;
    (e: 'signInAgent', url: string): void;
    (e: 'forgetAgent', url: string): void;
    (e: 'clearError'): void;
}>();

const showConnect = ref(false);
const connectName = ref('');
const connectServer = ref('qwak.space');
const connectError = ref('');
const menuUrl = ref<string | null>(null);
const infoDialog = ref<'about' | 'forgot' | null>(null);
const nameInput = ref<HTMLInputElement | null>(null);

const info = computed(() => {
    if (infoDialog.value === 'about') {
        return {
            title: 'Что такое агент?',
            paragraphs: [
                'Агент CyberCore: это ваш личный узел, через который вы входите в «Геоконтекст». У каждого агента свой адрес из имени и сервера, например kuzichev.qwak.space.',
                '«Геоконтекст» не хранит пароль агента: подтверждение входа подписывает сам агент. Список агентов, через которых вы входили, хранится только в этом браузере.',
            ],
        };
    }
    return {
        title: 'Забыли пароль?',
        paragraphs: [
            'Пароль хранится только у вашего агента. Откройте адрес агента в браузере и нажмите «Забыли пароль?»: для смены понадобится код восстановления, который выдавался при создании агента.',
            'Если код восстановления утерян, обратитесь к владельцу сервера агента.',
        ],
    };
});

const modalError = computed(() => connectError.value || props.actionError);

function validateConnect(): string | undefined {
    if (!connectName.value.trim()) return 'Введите имя агента, например kuzichev.';
    if (!connectServer.value.trim()) return 'Введите имя сервера, например qwak.space.';
    if (!composeAgentUrl(connectName.value, connectServer.value)) return agentUrlError;
    return undefined;
}

function openConnect() {
    connectName.value = '';
    connectServer.value = 'qwak.space';
    connectError.value = '';
    emit('clearError');
    menuUrl.value = null;
    showConnect.value = true;
    void nextTick(() => nameInput.value?.focus());
}

function closeConnect() {
    if (props.busy) return;
    showConnect.value = false;
    connectError.value = '';
    emit('clearError');
}

function submitConnect() {
    const validation = validateConnect();
    if (validation) {
        connectError.value = validation;
        return;
    }
    const url = composeAgentUrl(connectName.value, connectServer.value);
    if (!url) {
        connectError.value = agentUrlError;
        return;
    }
    connectError.value = '';
    emit('clearError');
    emit('signInAgent', url);
}

function connectAgent(url: string) {
    menuUrl.value = null;
    emit('clearError');
    emit('signInAgent', url);
}

function toggleMenu(url: string) {
    menuUrl.value = menuUrl.value === url ? null : url;
}

function forget(url: string) {
    menuUrl.value = null;
    emit('forgetAgent', url);
}

function openInfo(kind: 'about' | 'forgot') {
    menuUrl.value = null;
    infoDialog.value = kind;
}

function onDocumentPointer(event: PointerEvent) {
    const target = event.target;
    if (menuUrl.value && target instanceof Element && !target.closest('[data-agent-menu]')) {
        menuUrl.value = null;
    }
}

function onDocumentKeydown(event: KeyboardEvent) {
    if (event.key !== 'Escape') return;
    if (menuUrl.value) {
        menuUrl.value = null;
        return;
    }
    if (showConnect.value && !props.busy) showConnect.value = false;
    else if (infoDialog.value) infoDialog.value = null;
}

onMounted(() => {
    document.addEventListener('pointerdown', onDocumentPointer);
    document.addEventListener('keydown', onDocumentKeydown);
});

onBeforeUnmount(() => {
    document.removeEventListener('pointerdown', onDocumentPointer);
    document.removeEventListener('keydown', onDocumentKeydown);
});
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
                        <div v-if="props.actionError" class="login-error" role="alert" aria-live="assertive">
                            <Icon name="circle-alert" :size="16" />
                            <span>{{ props.actionError }}</span>
                        </div>
                        <p class="login-muted">{{ props.sessionError }}</p>
                        <n-button type="primary" size="large" @click="emit('retry')">Проверить снова</n-button>
                    </template>

                    <template v-else>
                        <h1>{{ props.demo ? 'Учебный режим' : 'Вход в кабинет' }}</h1>

                        <div v-if="props.actionError && !showConnect" class="login-error" role="alert"
                            aria-live="assertive">
                            <Icon name="circle-alert" :size="16" />
                            <span>{{ props.actionError }}</span>
                        </div>

                        <template v-if="props.demo">
                            <p class="login-muted">Данные сохраняются только в этом браузере.</p>
                            <n-button type="primary" size="large" block :loading="props.busy" @click="emit('signIn')">
                                Войти в демо
                            </n-button>
                        </template>

                        <template v-else>
                            <div v-if="props.agents.length" class="agent-list"
                                aria-label="Агенты, через которых вы входили в этом браузере">
                                <div v-for="agent in props.agents" :key="agent.url" class="agent-row">
                                    <button type="button" class="agent-link" :disabled="props.busy"
                                        @click="connectAgent(agent.url)">
                                        <span class="agent-avatar"><AgentAvatar :src="agent.avatar" :size="16" /></span>
                                        <span class="agent-text">
                                            <span class="agent-name">{{ agentDisplayName(agent) }}</span>
                                            <span class="agent-url">{{ agentHost(agent.url) }}</span>
                                        </span>
                                    </button>
                                    <div class="agent-more-wrap" data-agent-menu>
                                        <button type="button" class="agent-more"
                                            :aria-label="'Действия с агентом ' + agentHost(agent.url)"
                                            aria-haspopup="menu" :aria-expanded="menuUrl === agent.url"
                                            @click="toggleMenu(agent.url)">
                                            <Icon name="ellipsis" :size="18" />
                                        </button>
                                        <div v-if="menuUrl === agent.url" class="agent-menu" role="menu">
                                            <button type="button" class="agent-menu__item" role="menuitem"
                                                @click="forget(agent.url)">
                                                <Icon name="trash-2" :size="14" />
                                                Удалить запоминание
                                            </button>
                                        </div>
                                    </div>
                                </div>
                            </div>
                            <p v-else class="login-muted login-empty">
                                Здесь появятся агенты, через которых вы входили в этом браузере.
                            </p>

                            <n-button type="primary" size="large" block :loading="props.busy && !showConnect"
                                @click="openConnect">
                                Войти
                            </n-button>

                            <div class="login-links">
                                <button type="button" class="login-link" @click="openInfo('about')">Что такое агент?</button>
                                <a class="login-link" href="https://qwak.space/join" target="_blank"
                                    rel="noopener noreferrer">Создать агента</a>
                                <button type="button" class="login-link" @click="openInfo('forgot')">Забыли пароль?</button>
                            </div>
                        </template>
                    </template>
                </section>
            </div>
        </div>
        <AppFooter />

        <Teleport to="body">
            <div v-if="showConnect" class="login-modal" role="presentation" @click.self="closeConnect">
                <section class="login-modal__card" role="dialog" aria-modal="true" aria-labelledby="connect-title">
                    <header class="login-modal__head">
                        <h2 id="connect-title">Вход через агента</h2>
                        <button type="button" class="login-modal__close" aria-label="Закрыть"
                            :disabled="props.busy" @click="closeConnect">
                            <Icon name="x" :size="18" />
                        </button>
                    </header>
                    <form class="connect-form" novalidate @submit.prevent="submitConnect">
                        <label for="connect-agent-name">Адрес агента</label>
                        <div class="agent-address" :class="{ 'agent-address--invalid': Boolean(modalError) }">
                            <span class="agent-address__scheme">https://</span>
                            <input id="connect-agent-name" ref="nameInput" v-model="connectName" type="text"
                                inputmode="url" autocomplete="off" autocapitalize="none" spellcheck="false"
                                placeholder="имя" :aria-invalid="Boolean(modalError)" @input="connectError = ''">
                            <span class="agent-address__dot" aria-hidden="true">.</span>
                            <input v-model="connectServer" type="text" inputmode="url" autocomplete="off"
                                autocapitalize="none" spellcheck="false" placeholder="qwak.space" aria-label="Сервер"
                                :aria-invalid="Boolean(modalError)" @input="connectError = ''">
                        </div>
                        <div v-if="modalError" class="login-error" role="alert" aria-live="assertive">
                            <Icon name="circle-alert" :size="16" />
                            <span>{{ modalError }}</span>
                        </div>
                        <n-button type="primary" size="large" block attr-type="submit" :loading="props.busy">
                            Войти
                        </n-button>
                    </form>
                </section>
            </div>

            <div v-if="infoDialog" class="login-modal" role="presentation" @click.self="infoDialog = null">
                <section class="login-modal__card login-modal__card--info" role="dialog" aria-modal="true"
                    aria-labelledby="login-info-title">
                    <header class="login-modal__head">
                        <h2 id="login-info-title">{{ info.title }}</h2>
                        <button type="button" class="login-modal__close" aria-label="Закрыть" @click="infoDialog = null">
                            <Icon name="x" :size="18" />
                        </button>
                    </header>
                    <p v-for="text in info.paragraphs" :key="text" class="login-muted">{{ text }}</p>
                    <n-button type="primary" size="large" block @click="infoDialog = null">Понятно</n-button>
                </section>
            </div>
        </Teleport>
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
.login-empty { text-align: center; padding: 2px 0 4px; }
.login-skeleton { display: grid; gap: 8px; margin-top: 6px; }
.login-skeleton span {
    height: 34px; border-radius: var(--radius); background: linear-gradient(90deg, var(--surface) 25%, var(--surface-2) 40%, var(--surface) 60%);
    background-size: 300% 100%; animation: login-shimmer 1.4s ease infinite;
}
@keyframes login-shimmer { from { background-position: 100% 0; } to { background-position: 0 0; } }
.agent-list { display: grid; gap: 8px; }
.agent-row {
    position: relative; display: flex; align-items: center; gap: 4px;
    border: 1px solid var(--line); border-radius: var(--radius);
    background: var(--surface);
    transition: border-color .12s ease, background .12s ease;
}
.agent-row:hover, .agent-row:focus-within { border-color: var(--muted); background: var(--hover); }
.agent-link {
    flex: 1; min-width: 0; display: flex; align-items: center; gap: 10px;
    padding: 9px 4px 9px 12px; border: 0; border-radius: var(--radius);
    background: transparent; color: var(--text); text-align: left; white-space: normal;
}
.agent-link:hover:not(:disabled), .agent-link:focus-visible { background: transparent; }
.agent-avatar {
    display: inline-flex; align-items: center; justify-content: center; flex: none;
    width: 32px; height: 32px; border-radius: 50%; background: var(--panel); color: var(--muted);
    border: 1px solid var(--line);
}
.agent-text { display: grid; gap: 1px; min-width: 0; flex: 1; }
.agent-name { font-weight: 600; font-size: .94em; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.agent-url { color: var(--muted); font-size: .84em; overflow-wrap: anywhere; }
.agent-more-wrap { position: relative; flex: none; padding-right: 4px; }
.agent-more {
    width: 32px; height: 32px; min-height: 32px; padding: 0;
    border: 0; border-radius: var(--radius); background: transparent; color: var(--muted);
}
.agent-more:hover, .agent-more[aria-expanded="true"] { color: var(--text); background: var(--surface-2); }
.agent-menu {
    position: absolute; right: 0; top: calc(100% + 4px); z-index: 5;
    min-width: 190px; padding: 4px;
    border: 1px solid var(--line); border-radius: var(--radius);
    background: var(--panel); box-shadow: var(--shadow);
}
.agent-menu__item {
    width: 100%; justify-content: flex-start; gap: 8px; padding: 7px 10px;
    color: var(--danger); font-weight: 500; white-space: nowrap;
}
.agent-menu__item:hover:not(:disabled) { background: var(--danger-bg); }
.login-links { display: flex; flex-wrap: wrap; justify-content: center; gap: 4px 16px; padding-top: 2px; }
.login-link {
    display: inline; padding: 2px 0; min-height: 0; border: 0; background: transparent;
    color: var(--muted); font-size: .84em; font-weight: 400; text-decoration: underline;
    text-underline-offset: 2px;
}
a.login-link { text-decoration: underline; }
.login-link:hover:not(:disabled), a.login-link:hover { color: var(--primary); background: transparent; }
.login-links { align-items: center; }
.login-modal {
    position: fixed; inset: 0; z-index: 1000;
    display: grid; place-items: center; padding: 20px;
    background: rgb(16 40 34 / 48%);
    backdrop-filter: blur(3px);
    animation: login-fade .12s ease;
}
.login-modal__card {
    width: min(100%, 420px); display: grid; gap: 14px; padding: clamp(20px, 4vw, 24px);
    border: 1px solid var(--line); border-radius: 12px; background: var(--panel);
    box-shadow: 0 22px 60px rgb(16 40 34 / 28%), 0 2px 6px rgb(16 40 34 / 10%);
    animation: login-pop .14s ease;
}
.login-modal__head { display: flex; align-items: center; justify-content: space-between; gap: 12px; }
.login-modal__head h2 { margin: 0; font-size: 18px; font-weight: 600; line-height: 1.25; }
.login-modal__close {
    width: 32px; height: 32px; min-height: 32px; padding: 0; flex: none;
    border: 0; border-radius: var(--radius); background: transparent; color: var(--muted);
}
.login-modal__close:hover:not(:disabled) { color: var(--text); background: var(--hover); }
.connect-form { display: grid; gap: 10px; }
.connect-form label { font-weight: 600; font-size: .88em; }
.agent-address {
    display: flex; align-items: center; min-width: 0;
    padding: 0 12px; border: 1px solid var(--line); border-radius: var(--radius);
    background: var(--panel); box-shadow: var(--shadow-sm);
    transition: border-color .12s ease, box-shadow .12s ease;
}
.agent-address:focus-within {
    border-color: var(--primary);
    box-shadow: 0 0 0 3px color-mix(in srgb, var(--primary) 25%, transparent);
}
.agent-address--invalid { border-color: var(--danger); }
.agent-address__scheme, .agent-address__dot {
    flex: none; color: var(--muted); font-size: .92em; line-height: 40px; user-select: none;
}
.agent-address input {
    flex: 1 1 0; min-width: 0; width: 100%; height: 40px; padding: 0 3px;
    border: 0; border-radius: 0; background: transparent; color: var(--text);
    font: inherit; box-shadow: none;
}
.agent-address input:focus-visible { border: 0; box-shadow: none; outline: none; }
.agent-address input::placeholder { color: var(--muted); opacity: .75; }
.login-error {
    display: flex; align-items: flex-start; gap: 8px;
    padding: 9px 11px; border: 1px solid var(--danger-border); border-radius: var(--radius);
    background: var(--danger-bg); color: var(--danger); font-size: .9em; line-height: 1.4;
}
.login-error .icon { flex: none; margin-top: 2px; }
.login-error span { min-width: 0; overflow-wrap: anywhere; }
@keyframes login-fade { from { opacity: 0; } to { opacity: 1; } }
@keyframes login-pop { from { opacity: 0; transform: translateY(6px) scale(.985); } to { opacity: 1; transform: none; } }
@media (max-width: 420px) {
    .agent-address input { font-size: 16px; }
}
@media (prefers-reduced-motion: reduce) {
    .login-skeleton span { animation: none; }
    .agent-row { transition: none; }
    .login-modal, .login-modal__card { animation: none; }
}
</style>
