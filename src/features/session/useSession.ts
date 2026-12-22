import { onMounted, ref, shallowRef, watch } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import { ApiError } from '../../api/api.ts';
import type { GeoContextApi } from '../../api/api.ts';
import type { LoginAgent, Session } from '../../api/contract.ts';
import { agentUrlError, normalizeAgentUrl } from './agent-url.ts';

export function useSession(props: { api: GeoContextApi; demo: boolean }) {
    const route = useRoute();
    const router = useRouter();
    const session = shallowRef<Session | null>(null);
    const loadingSession = ref(true);
    const agents = ref<LoginAgent[]>([]);
    const sessionError = ref('');
    const actionError = ref('');
    const agentUrl = ref('');
    const agentError = ref('');
    const busy = ref(false);
    let expiry: ReturnType<typeof setTimeout> | undefined;

    function message(error: unknown) {
        if (error instanceof ApiError && error.code === 'unsupported_response') {
            return 'Получен несовместимый ответ. Проверьте версию контракта.';
        }
        return 'Не удалось получить ответ от API. Повторите попытку.';
    }

    function setSession(next: Session | null) {
        if (expiry !== undefined) clearTimeout(expiry);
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

    async function signOut(canLeave: () => boolean | Promise<boolean> = () => true) {
        if (!await canLeave()) return;
        busy.value = true;
        actionError.value = '';
        try {
            await props.api.signOut();
            setSession(null);
            await router.replace({ name: 'login' });
        } catch {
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

    return {
        session, setSession, loadingSession, agents, sessionError, actionError, agentUrl, agentError,
        busy, checkSession, signInWithUrl, signIn, signOut,
    };
}
