<script setup lang="ts">
import { defineAsyncComponent, computed, onMounted, ref, shallowRef, watch } from 'vue';
import { RouterLink, useRoute, useRouter } from 'vue-router';
import { NAlert, NButton, NConfigProvider, NDrawer, NDrawerContent, NTag, ruRU } from 'naive-ui';
import type { GlobalThemeOverrides } from 'naive-ui';
import { ApiError } from './api.ts';
import type { GeoContextApi } from './api.ts';
import type { ReportDefinition, Session } from './contract.ts';
import type EditorComponent from './Editor.vue';

const Home = defineAsyncComponent(() => import('./Home.vue'));
const Library = defineAsyncComponent(() => import('./Library.vue'));
const Editor = defineAsyncComponent(() => import('./Editor.vue'));
const SchemaReport = defineAsyncComponent(() => import('./SchemaReport.vue'));

const props = defineProps<{ api: GeoContextApi; demo: boolean }>();
const route = useRoute();
const router = useRouter();
const session = shallowRef<Session | null>(null);
const loadingSession = ref(true);
const sessionError = ref('');
const actionError = ref('');
const pageError = ref('');
const busy = ref(false);
const menu = ref(false);
const editor = ref<InstanceType<typeof EditorComponent>>();
const report = shallowRef<ReportDefinition>();

const loadingPage = ref(false);
const reload = ref(0);
let expiry: ReturnType<typeof setTimeout>;
const title = computed(() => String(route.meta.title ?? 'Геоконтекст'));

const entries = computed(() => [
    { name: 'home', title: 'Главная' },
    { name: 'form', title: 'Новое исследование' },
    { name: 'library', title: 'Библиотека' },
    ...(props.demo ? [{ name: 'report', title: 'Пример отчёта' }] : []),
]);

const theme: GlobalThemeOverrides = {
    common: {
        primaryColor: '#14664f', primaryColorHover: '#197b5f', primaryColorPressed: '#0d503e',
        primaryColorSuppl: '#197b5f', borderRadius: '8px',
        fontFamily: 'system-ui, -apple-system, "Segoe UI", sans-serif',
        textColorBase: '#192a24',
    },
};

function section(id: string) {
    menu.value = false;
    document.getElementById(id)?.scrollIntoView();
}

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
    if (editor.value && !await editor.value.canLeave()) return;
    busy.value = true;
    actionError.value = '';
    try {
        await props.api.signOut();
        setSession(null);
        menu.value = false;
        await router.replace({ name: 'login' });
    } catch (error) {
        actionError.value = 'Не удалось завершить сеанс. Повторите выход.';
    } finally {
        busy.value = false;
    }
}

watch(() => route.fullPath, () => { menu.value = false; });
watch(title, value => { document.title = value + ' · Геоконтекст'; });
watch([session, loadingSession, sessionError, () => route.name], ([current, loading, error, name]) => {
    if (loading || error || !name) return;
    if (!current && name !== 'login') void router.replace({ name: 'login' });
    if (current && name === 'login') void router.replace({ name: 'home' });
});

watch([session, () => route.name, reload], async ([current, name], previous, onCleanup) => {
    let active = true;
    onCleanup(() => { active = false; });
    pageError.value = '';
    report.value = undefined;
    loadingPage.value = false;
    if (!current || !(props.demo && name === 'report')) return;
    loadingPage.value = true;
    try {
        const result = await props.api.report('demo-run');
        if (active) report.value = result;
    } catch (error) {
        if (!active) return;
        if (error instanceof ApiError && error.status === 401) {
            setSession(null);
        } else {
            pageError.value = message(error);
        }
    } finally {
        if (active) loadingPage.value = false;
    }
});

onMounted(checkSession);
</script>

<template>
    <n-config-provider :theme-overrides="theme" :locale="ruRU">
        <a class="skip" href="#content">Перейти к содержимому</a>
        <div class="shell" :class="{ 'shell--guest': !session }">
            <aside v-if="session" class="sidebar">
                <router-link :to="{ name: 'home' }" class="brand">Геоконтекст</router-link>
                <nav aria-label="Основная навигация" class="nav">
                    <router-link v-for="entry in entries" :key="entry.name" :to="{ name: entry.name }">
                        {{ entry.title }}
                    </router-link>
                </nav>
            </aside>

            <div class="workspace">
                <header class="topbar">
                    <div class="topbar-group">
                        <n-button v-if="session" class="mobile-menu" secondary
                            :aria-expanded="menu" @click="menu = true">Меню</n-button>
                        <span class="topbar-title">{{ session ? title : 'Геоконтекст' }}</span>
                        <n-tag v-if="demo" size="small" type="warning" :bordered="false">Демо</n-tag>
                    </div>
                    <div v-if="session" class="topbar-group account">
                        <span class="agent"><span class="agent-dot" aria-hidden="true"></span>{{ session.agent.name }}</span>
                        <n-button secondary :loading="busy" @click="signOut">Выйти</n-button>
                    </div>
                </header>

                <main id="content" class="content" tabindex="-1">
                    <n-alert v-if="actionError" type="error">{{ actionError }}</n-alert>
                    <p v-if="loadingSession" role="status">Проверяем сеанс…</p>
                    <section v-else-if="sessionError" class="panel guest">
                        <h1>Сервис недоступен</h1>
                        <p>{{ sessionError }}</p>
                        <n-button type="primary" @click="checkSession">Проверить снова</n-button>
                    </section>
                    <section v-else-if="!session" class="panel guest">
                        <h1>Вход в кабинет</h1>
                        <p v-if="demo">Учебный сеанс открывает кабинет с синтетическими схемами.</p>
                        <p v-else>Войдите через вашего агента Cybercore.</p>
                        <n-button type="primary" :loading="busy" @click="signIn">
                            {{ demo ? 'Войти в демо' : 'Войти через Cybercore' }}
                        </n-button>
                    </section>
                    <template v-else>
                        <h1>{{ title }}</h1>
                        <Home v-if="route.name === 'home'" :api="api" :agent="session.agent.name" :demo="demo" @expired="setSession(null)" />
                        <Library v-else-if="route.name === 'library'" :api="api" :demo="demo" @expired="setSession(null)" />
                        <Editor v-else-if="route.name === 'form' || route.name === 'editor'" ref="editor"
                            :api="api" :demo="demo" @expired="setSession(null)" />
                        <section v-else-if="demo && route.name === 'report'" class="panel">
                            <p v-if="loadingPage" role="status">Загрузка…</p>
                            <template v-else-if="pageError">
                                <n-alert type="error">{{ pageError }}</n-alert>
                                <n-button class="reload" @click="reload++">Повторить</n-button>
                            </template>
                            <schema-report v-else-if="report" :report="report" :api="api" />
                        </section>
                        <section v-else class="panel">
                            <router-link :to="{ name: 'home' }">Вернуться на главную</router-link>
                        </section>
                    </template>
                </main>
            </div>
        </div>

        <n-drawer v-if="session && menu" v-model:show="menu" placement="left" :width="280">
            <n-drawer-content title="Геоконтекст" closable>
                <nav aria-label="Навигация на телефоне" class="nav">
                    <router-link v-for="entry in entries" :key="entry.name" :to="{ name: entry.name }"
                        @click="menu = false">{{ entry.title }}</router-link>
                </nav>
                <div v-if="route.name === 'form' || route.name === 'editor'" class="stack">
                    <h3>В исследовании</h3>
                    <n-button @click="section('task')">Постановка задачи</n-button>
                    <n-button @click="section('materials')">Материалы</n-button>
                    <n-button @click="section('map')">Карта</n-button>
                    <n-button @click="section('launch')">Запуск и источники</n-button>
                    <n-button @click="section('history')">История запусков</n-button>
                    <n-button @click="section('report')">Отчёт</n-button>
                </div>
                <p class="agent"><span class="agent-dot" aria-hidden="true"></span>{{ session.agent.name }}</p>
            </n-drawer-content>
        </n-drawer>
    </n-config-provider>
</template>
