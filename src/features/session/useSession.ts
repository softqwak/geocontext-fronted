import { onMounted, ref, shallowRef, watch } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import { ApiError } from '../../api/api.ts';
import type { GeoContextApi } from '../../api/api.ts';
import type { Session } from '../../api/contract.ts';
import {
    agentUrlError, clearPendingAgentUrl, forgetAgent, normalizeAgentUrl, readPendingAgentUrl,
    readRememberedAgents, rememberAgent, rememberPendingAgentUrl, stateFromAssertion, type RememberedAgent,
} from './agent-url.ts';

export function useSession(props: { api: GeoContextApi; demo: boolean }) {
    const route = useRoute();
    const router = useRouter();
    const session = shallowRef<Session | null>(null);
    const loadingSession = ref(true);
    const agents = ref<RememberedAgent[]>([]);
    const agentAvatar = ref<string | null>(null);
    const sessionError = ref('');
    const actionError = ref('');
    const busy = ref(false);
    let expiry: ReturnType<typeof setTimeout> | undefined;
    let avatarRequest = 0;
    let currentAgentUrl: string | undefined;

    function message(error: unknown) {
        if (error instanceof ApiError && error.code === 'unsupported_response') {
            return 'Получен несовместимый ответ. Проверьте версию контракта.';
        }
        return 'Не удалось получить ответ от API. Повторите попытку.';
    }

    function signInMessage(error: unknown) {
        if (error instanceof ApiError) {
            if (error.status === 429) return 'Слишком много попыток входа. Подождите и повторите.';
            if (error.code === 'invalid_agent') return agentUrlError;
            if (error.code === 'unknown_agent') return 'Агент не подключён. Заявка на подключение отправлена владельцу узла, подтвердите агента в личном кабинете.';
            if (error.status === 403) return 'Узел отклонил запрос входа. Проверьте адрес кабинета и повторите.';
            if (error.status >= 500 || error.code === 'unsupported_response') {
                return 'API узла недоступен. Повторите попытку позже.';
            }
            if (error.detail) return error.detail;
            return 'Не удалось начать вход. Повторите попытку.';
        }
        return 'API узла недоступен. Проверьте соединение и повторите попытку.';
    }

    function exchangeMessage(status?: number) {
        if (status === 429) return 'Слишком много попыток входа. Подождите и повторите.';
        if (status === 403) return 'Запрос входа отклонён. Откройте кабинет по правильному адресу и повторите.';
        if (status === 401) {
            return 'Подтверждение входа отклонено или устарело. Повторите вход через Cybercore.';
        }
        return 'API узла недоступен или не принял подтверждение. Повторите вход через Cybercore.';
    }

    function refreshAgents() {
        agents.value = props.demo ? [] : readRememberedAgents();
    }

    function adoptPendingAgent(current: Session | null) {
        if (!current || props.demo) {
            currentAgentUrl = undefined;
            return;
        }
        const pending = readPendingAgentUrl();
        if (!pending) return;
        currentAgentUrl = pending;
        clearPendingAgentUrl();
        rememberAgent({ url: pending, name: current.agent?.name });
        refreshAgents();
    }

    async function loadAgentAvatar(current: Session | null) {
        const request = ++avatarRequest;
        agentAvatar.value = null;
        if (!current || props.demo) return;
        try {
            const avatar = await props.api.agentAvatar();
            if (request === avatarRequest && session.value) {
                agentAvatar.value = avatar;
                if (avatar && currentAgentUrl) {
                    rememberAgent({ url: currentAgentUrl, avatar });
                    refreshAgents();
                }
            }
        } catch {
            // Старый сервер или недоступный агент: остаётся иконка по умолчанию.
        }
    }

    function setSession(next: Session | null) {
        if (expiry !== undefined) clearTimeout(expiry);
        const remaining = next ? Date.parse(next.expiresAt) - Date.now() : 0;
        session.value = remaining > 0 ? next : null;
        if (session.value) {
            adoptPendingAgent(session.value);
            expiry = setTimeout(() => setSession(null), Math.min(remaining, 2_147_483_647));
        } else {
            currentAgentUrl = undefined;
        }
        void loadAgentAvatar(session.value);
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

    async function signInWithAgent(url: string) {
        actionError.value = '';
        const normalized = normalizeAgentUrl(url);
        if (!normalized) {
            actionError.value = agentUrlError;
            return;
        }
        rememberAgent({ url: normalized });
        rememberPendingAgentUrl(normalized);
        refreshAgents();
        busy.value = true;
        try {
            await props.api.signIn(normalized);
        } catch (error) {
            clearPendingAgentUrl();
            actionError.value = signInMessage(error);
        } finally {
            busy.value = false;
        }
    }

    function forgetRememberedAgent(url: string) {
        forgetAgent(url);
        refreshAgents();
    }

    function clearActionError() {
        actionError.value = '';
    }

    async function completeSignIn() {
        const queryState = new URLSearchParams(globalThis.location.search).get('state') ?? undefined;
        let fragment = globalThis.location.hash.startsWith('#a=') ? globalThis.location.hash.slice(3) : '';
        // Фрагмент содержит подписанное утверждение и не должен оставаться в адресной строке
        // или попадать в журналы до отправки обмена.
        if (fragment) {
            globalThis.history.replaceState(null, '',
                globalThis.location.pathname + globalThis.location.search);
        }
        if (!fragment) {
            actionError.value = 'Вход отменён или ссылка неполная. Повторите вход через Cybercore.';
            return false;
        }
        try {
            const normalized = fragment.replace(/-/g, '+').replace(/_/g, '/');
            const bytes = Uint8Array.from(atob(normalized.padEnd(Math.ceil(normalized.length / 4) * 4, '=')),
                symbol => symbol.charCodeAt(0));
            const assertion = JSON.parse(new TextDecoder().decode(bytes));
            const state = queryState ?? stateFromAssertion(assertion);
            if (!state) {
                actionError.value = 'Вход отменён или ссылка неполная. Повторите вход через Cybercore.';
                return false;
            }
            const response = await fetch('/api/geocontext/viewer/session', {
                method: 'POST',
                credentials: 'same-origin',
                mode: 'same-origin',
                redirect: 'error',
                cache: 'no-store',
                headers: { 'Content-Type': 'application/json', Accept: 'application/json, application/problem+json' },
                body: JSON.stringify({ state, assertion }),
            });
            if (!response.ok) {
                actionError.value = exchangeMessage(response.status);
                return false;
            }
            globalThis.history.replaceState(null, '', '/');
            await router.replace({ name: 'home' });
            return true;
        } catch {
            actionError.value = exchangeMessage();
            return false;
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
        refreshAgents();
        let callbackOk = true;
        if (route.name === 'authCallback') callbackOk = await completeSignIn();
        if (callbackOk) {
            await checkSession();
        } else {
            loadingSession.value = false;
        }
    });

    return {
        session, setSession, loadingSession, agents, agentAvatar, sessionError, actionError,
        busy, checkSession, signInWithAgent, forgetRememberedAgent, clearActionError, signIn, signOut,
    };
}
