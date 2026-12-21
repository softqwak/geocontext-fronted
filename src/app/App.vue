<script setup lang="ts">
import { defineAsyncComponent, onMounted, ref, shallowRef, watch } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import { NAlert, NButton, NConfigProvider, ruRU } from 'naive-ui';
import type { GlobalThemeOverrides } from 'naive-ui';
import { ApiError } from '../api/api.ts';
import type { GeoContextApi } from '../api/api.ts';
import type { Session } from '../api/contract.ts';
const Workspace = defineAsyncComponent(() => import('../workspace/Workspace.vue'));

const props = defineProps<{ api: GeoContextApi; demo: boolean }>();
const route = useRoute();
const router = useRouter();
const session = shallowRef<Session | null>(null);
const loadingSession = ref(true);
const sessionError = ref('');
const actionError = ref('');
const busy = ref(false);
const workspace = ref<InstanceType<typeof Workspace>>();
let expiry: ReturnType<typeof setTimeout>;
const theme: GlobalThemeOverrides = {
    common: {
        primaryColor: '#14664f', primaryColorHover: '#197b5f', primaryColorPressed: '#0d503e',
        primaryColorSuppl: '#197b5f', borderRadius: '3px', fontSize: '13px', heightMedium: '28px', heightSmall: '25px',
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

onMounted(checkSession);
</script>

<template>
    <n-config-provider :theme-overrides="theme" :locale="ruRU">
        <a class="skip" href="#content">Перейти к содержимому</a>
        <Workspace v-if="session" ref="workspace" :api="api" :demo="demo" :agent="session.agent.name"
            :busy="busy" :error="actionError" @expired="setSession(null)" @logout="signOut" />
        <main v-else id="content" class="guest">
            <h2>Геоконтекст</h2>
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
        </main>
    </n-config-provider>
</template>
