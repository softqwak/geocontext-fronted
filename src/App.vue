<script setup lang="ts">
import { computed, onMounted, ref, shallowRef, watch } from 'vue';
import { RouterLink, useRoute, useRouter } from 'vue-router';
import { NAlert, NButton, NConfigProvider, NDrawer, NDrawerContent, NTag, ruRU } from 'naive-ui';
import type { GlobalThemeOverrides } from 'naive-ui';
import { ApiError } from './api.ts';
import type { GeoContextApi } from './api.ts';
import type { FieldValue, FormDefinition, ReportDefinition, Session } from './contract.ts';
import SchemaForm from './SchemaForm.vue';
import SchemaReport from './SchemaReport.vue';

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
const schema = shallowRef<FormDefinition>();
const report = shallowRef<ReportDefinition>();
const values = shallowRef(new Map<string, FieldValue>());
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
    schema.value = undefined;
    report.value = undefined;
    loadingPage.value = false;
    if (current !== previous[0] || name !== previous[1]) values.value = new Map();
    if (!current || (name !== 'form' && !(props.demo && name === 'report'))) return;
    loadingPage.value = true;
    try {
        if (name === 'form') {
            const result = await props.api.form();
            if (active) schema.value = result;
        } else {
            const result = await props.api.report('demo-run');
            if (active) report.value = result;
        }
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
                        <section v-if="route.name === 'home'" class="panel">
                            <h2>Рабочее пространство</h2>
                            <p>Откройте форму исследования или перейдите в библиотеку материалов.</p>
                            <div class="actions">
                                <router-link class="action action--primary" :to="{ name: 'form' }">Новое исследование</router-link>
                                <router-link class="action" :to="{ name: 'library' }">Библиотека</router-link>
                            </div>
                        </section>
                        <section v-else-if="route.name === 'library'" class="panel">
                            <p>Личная библиотека появится на следующем этапе.</p>
                        </section>
                        <section v-else-if="route.name === 'form' || (demo && route.name === 'report')" class="panel">
                            <p v-if="loadingPage" role="status">Загрузка…</p>
                            <template v-else-if="pageError">
                                <n-alert type="error">{{ pageError }}</n-alert>
                                <n-button class="reload" @click="reload++">Повторить</n-button>
                            </template>
                            <template v-else-if="schema">
                                <div class="panel-heading">
                                    <h2>{{ schema.title }}</h2>
                                    <n-button v-if="demo" size="small" secondary @click="reload++">Обновить схему</n-button>
                                </div>
                                <p v-if="demo">Предпросмотр полей. Введённые значения остаются в памяти этой страницы.</p>
                                <schema-form v-model="values" :definition="schema" />
                            </template>
                            <schema-report v-else-if="report" :report="report" />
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
                <p class="agent"><span class="agent-dot" aria-hidden="true"></span>{{ session.agent.name }}</p>
            </n-drawer-content>
        </n-drawer>
    </n-config-provider>
</template>
