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

const features = [
    {
        icon: 'search' as const,
        title: 'Ответы со ссылками на основания',
        text: 'Каждый вывод опирается на точные редакции документов и геоданных из вашей библиотеки.',
    },
    {
        icon: 'layers' as const,
        title: 'Проверяемая география',
        text: 'Объекты открываются на карте по снимку запуска, а не по текстовому упоминанию.',
    },
    {
        icon: 'circle-check' as const,
        title: 'Подписи и политика доступа',
        text: 'Видно, кто подписал объект, какие права действуют и что будет зафиксировано при утверждении.',
    },
];
</script>

<template>
    <main id="content" class="login-screen">
        <section class="login-hero" aria-label="О системе">
            <div class="login-brand">
                <span class="login-logo"><Icon name="layers" :size="22" /></span>
                <span class="login-brand__text">
                    <strong>Геоконтекст</strong>
                    <small>RAG-платформа для пространственных исследований</small>
                </span>
            </div>

            <div class="login-hero__copy">
                <span class="login-kicker">Исследования на основе ваших источников</span>
                <h2>От вопроса к проверяемому выводу</h2>
                <p>
                    Соберите библиотеку документов и геоданных, задайте вопросы и получите ответ
                    с выдержками, точными редакциями источников и картой. Каждый результат можно
                    проверить и превратить в подписанное утверждение.
                </p>
            </div>

            <ul class="login-features">
                <li v-for="item in features" :key="item.title">
                    <span class="login-feature__icon"><Icon :name="item.icon" :size="16" /></span>
                    <span>
                        <strong>{{ item.title }}</strong>
                        <small>{{ item.text }}</small>
                    </span>
                </li>
            </ul>

            <div class="login-hero__foot">
                <span class="login-hero__chip"><Icon name="library" :size="14" />Документы и GeoJSON</span>
                <span class="login-hero__chip"><Icon name="map" :size="14" />Карта и слои</span>
                <span class="login-hero__chip"><Icon name="circle-check" :size="14" />Подписи агентов</span>
            </div>
        </section>

        <section class="login-panel" aria-label="Вход в кабинет">
            <div class="login-card">
                <template v-if="props.loadingSession">
                    <span class="login-card__eyebrow">Подключение</span>
                    <h1>Проверяем сеанс</h1>
                    <p role="status" class="login-muted">Подождите, идёт проверка активного сеанса.</p>
                    <div class="login-skeleton" aria-hidden="true"><span></span><span></span><span></span></div>
                </template>

                <template v-else-if="props.sessionError">
                    <span class="login-card__eyebrow">Диагностика подключения</span>
                    <h1>Сервис недоступен</h1>
                    <n-alert v-if="props.actionError" type="error">{{ props.actionError }}</n-alert>
                    <p class="login-muted">{{ props.sessionError }}</p>
                    <n-button type="primary" size="large" @click="emit('retry')">Проверить снова</n-button>
                </template>

                <template v-else>
                    <span class="login-card__eyebrow">{{ props.demo ? 'Учебный режим' : 'Защищённый вход' }}</span>
                    <h1>Вход в кабинет</h1>

                    <n-alert v-if="props.actionError" type="error">{{ props.actionError }}</n-alert>

                    <template v-if="props.demo">
                        <p class="login-muted">
                            Учебный сеанс открывает кабинет с синтетическими исследованиями, материалами,
                            подписями и картой. Данные сохраняются только в этом браузере.
                        </p>
                        <div class="login-demo-actions">
                            <n-button type="primary" size="large" block :loading="props.busy" @click="emit('signIn')">
                                Войти в демо
                            </n-button>
                            <small>Подключение без сервера и аккаунта</small>
                        </div>
                    </template>

                    <template v-else>
                        <p class="login-muted">
                            Войдите через агента Cybercore. Сессия выдаётся после проверки подписи
                            утверждения агента, а права определяет владелец узла.
                        </p>

                        <div v-if="props.agents.length" class="agent-list">
                            <span class="login-label">Настроенные агенты</span>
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
                            <label for="agent-url">Или укажите адрес агента</label>
                            <input id="agent-url" v-model="model" type="url" inputmode="url" autocomplete="url"
                                placeholder="https://имя.hub.cybercore-hub.ru/" :aria-invalid="Boolean(props.agentError)">
                            <p v-if="props.agentError" class="agent-error" role="alert">{{ props.agentError }}</p>
                            <n-button type="primary" size="large" attr-type="submit" :loading="props.busy">
                                Войти через агента
                            </n-button>
                        </form>

                        <div class="login-note">
                            <Icon name="info" :size="14" />
                            <span>Адрес агента запоминается в браузере для следующего входа.</span>
                        </div>
                    </template>
                </template>
            </div>

            <footer class="login-footer">
                <span><Icon name="layers" :size="13" />Геоконтекст</span>
                <span>Документы, геоданные и проверяемые выводы</span>
            </footer>
        </section>
    </main>
</template>

<style scoped>
.login-screen {
    min-height: 100dvh;
    height: 100dvh;
    overflow: auto;
    display: grid;
    grid-template-columns: minmax(0, 1.15fr) minmax(380px, 0.85fr);
    background:
        radial-gradient(900px 520px at 8% -8%, color-mix(in srgb, var(--primary) 18%, transparent), transparent 65%),
        radial-gradient(720px 480px at 96% 104%, color-mix(in srgb, var(--primary) 10%, transparent), transparent 62%),
        var(--bg);
}
.login-hero {
    display: flex;
    flex-direction: column;
    justify-content: center;
    gap: 28px;
    padding: clamp(28px, 6vw, 72px);
    max-width: 760px;
    margin-left: auto;
    width: 100%;
}
.login-brand { display: flex; align-items: center; gap: 12px; }
.login-logo {
    display: inline-flex; align-items: center; justify-content: center;
    width: 44px; height: 44px; border-radius: 12px;
    color: var(--primary-on); background: linear-gradient(145deg, var(--primary), color-mix(in srgb, var(--primary) 65%, #0b1f1b));
    box-shadow: 0 10px 24px color-mix(in srgb, var(--primary) 32%, transparent);
}
.login-brand__text { display: grid; gap: 1px; }
.login-brand__text strong { font-size: 1.12em; letter-spacing: -.01em; }
.login-brand__text small { color: var(--muted); font-size: .92em; }
.login-hero__copy { display: grid; gap: 14px; }
.login-kicker {
    justify-self: start; padding: 4px 10px; border-radius: 999px;
    color: var(--primary); background: var(--primary-soft); border: 1px solid var(--primary-soft-strong);
    font-size: .86em; font-weight: 650; letter-spacing: .01em;
}
.login-hero__copy h2 {
    margin: 0; font-size: clamp(2em, 4.2vw, 3.1em); line-height: 1.08;
    letter-spacing: -.03em; font-weight: 720; color: var(--text);
}
.login-hero__copy p { margin: 0; max-width: 58ch; font-size: 1.06em; line-height: 1.6; color: var(--muted); }
.login-features { list-style: none; margin: 0; padding: 0; display: grid; gap: 10px; max-width: 560px; }
.login-features li {
    display: flex; align-items: flex-start; gap: 12px; padding: 12px 14px;
    border: 1px solid var(--line); border-radius: 12px; background: color-mix(in srgb, var(--panel) 86%, transparent);
    box-shadow: 0 1px 2px rgb(16 40 34 / 4%);
}
.login-feature__icon {
    display: inline-flex; align-items: center; justify-content: center; flex: none;
    width: 32px; height: 32px; border-radius: 9px; color: var(--primary); background: var(--primary-soft);
}
.login-features li > span:last-child { display: grid; gap: 2px; min-width: 0; }
.login-features strong { font-size: .98em; }
.login-features small { font-size: .9em; line-height: 1.45; color: var(--muted); }
.login-hero__foot { display: flex; flex-wrap: wrap; gap: 8px; }
.login-hero__chip {
    display: inline-flex; align-items: center; gap: 6px; padding: 5px 10px;
    border-radius: 999px; border: 1px solid var(--line); background: var(--panel);
    color: var(--muted); font-size: .88em;
}
.login-panel {
    display: flex; flex-direction: column; justify-content: center; gap: 18px;
    padding: clamp(22px, 4vw, 48px);
    background: color-mix(in srgb, var(--panel) 78%, transparent);
    border-left: 1px solid var(--line);
    backdrop-filter: blur(8px);
}
.login-card {
    width: 100%; max-width: 430px; margin: 0 auto;
    display: grid; gap: 14px; padding: clamp(22px, 3vw, 32px);
    border: 1px solid var(--line); border-radius: 16px; background: var(--panel);
    box-shadow: 0 22px 60px rgb(16 40 34 / 12%), 0 2px 6px rgb(16 40 34 / 5%);
}
.login-card__eyebrow {
    font-size: .82em; font-weight: 700; text-transform: uppercase; letter-spacing: .08em; color: var(--primary);
}
.login-card h1 { margin: 0; font-size: 1.65em; line-height: 1.2; letter-spacing: -.02em; }
.login-muted { margin: 0; color: var(--muted); line-height: 1.55; }
.login-label { display: block; font-size: .86em; font-weight: 650; color: var(--muted); margin-bottom: 2px; }
.login-demo-actions { display: grid; gap: 8px; padding-top: 4px; }
.login-demo-actions small { text-align: center; color: var(--muted); font-size: .86em; }
.login-skeleton { display: grid; gap: 8px; margin-top: 6px; }
.login-skeleton span {
    height: 34px; border-radius: 8px; background: linear-gradient(90deg, var(--surface) 25%, var(--surface-2) 40%, var(--surface) 60%);
    background-size: 300% 100%; animation: login-shimmer 1.4s ease infinite;
}
@keyframes login-shimmer { from { background-position: 100% 0; } to { background-position: 0 0; } }
.agent-list { display: grid; gap: 8px; margin-top: 2px; }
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
.agent-form { display: grid; gap: 9px; margin-top: 4px; padding-top: 14px; border-top: 1px solid var(--line-soft); }
.agent-form label { font-weight: 650; font-size: .92em; }
.agent-form input {
    width: 100%; padding: 10px 12px; border: 1px solid var(--line);
    border-radius: 9px; background: var(--surface); color: var(--text); font: inherit;
}
.agent-form input:focus-visible { border-color: var(--primary); outline: 2px solid color-mix(in srgb, var(--primary) 25%, transparent); }
.agent-form input[aria-invalid="true"] { border-color: var(--danger); }
.agent-error { margin: 0; color: var(--danger); font-size: .92em; }
.login-note {
    display: flex; align-items: flex-start; gap: 7px; padding: 9px 10px;
    border-radius: 9px; background: var(--surface); border: 1px solid var(--line-soft);
    color: var(--muted); font-size: .88em;
}
.login-note .icon { color: var(--primary); margin-top: 1px; }
.login-footer {
    max-width: 430px; margin: 0 auto; width: 100%;
    display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 8px;
    color: var(--muted); font-size: .84em;
}
.login-footer span { display: inline-flex; align-items: center; gap: 5px; }
@media (max-width: 920px) {
    .login-screen { grid-template-columns: minmax(0, 1fr); height: auto; min-height: 100dvh; }
    .login-hero { max-width: 620px; margin: 0 auto; padding: 28px 20px 10px; gap: 20px; }
    .login-features { display: none; }
    .login-hero__copy h2 { font-size: 2em; }
    .login-panel { border-left: 0; padding: 16px 20px 32px; background: transparent; }
    .login-card { max-width: 520px; }
    .login-footer { max-width: 520px; }
}
</style>
