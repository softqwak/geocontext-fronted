import { computed, ref } from 'vue';
import { ApiError, type GeoContextApi } from '../../api/api.ts';
import type { AgentDirectory, AgentRequest, Capabilities, TrustedAgent } from '../../api/contract.ts';

export type ManualAgentDraft = { name: string; url: string };
export type AgentRequestDraft = { name: string };

export type AgentsControllerOptions = {
    onExpired?: () => void;
    onChanged?: () => void;
};

export function emptyManualAgent(): ManualAgentDraft {
    return { name: '', url: '' };
}

export function hostName(url: string) {
    try { return new URL(url).hostname; } catch { return url; }
}

export function agentsErrorText(caught: unknown) {
    if (caught instanceof ApiError) {
        if (caught.status === 401) return 'Сеанс истёк. Войдите снова.';
        if (caught.code === 'invalid_name') return 'Укажите имя агента длиной до 200 символов.';
        if (caught.code === 'invalid_agent') return 'Укажите HTTPS-адрес агента без пути и параметров.';
        if (caught.code === 'invalid_did') return 'Укажите корректный DID агента did:cybercore:...';
        if (caught.code === 'did_unresolved') return 'Не удалось автоматически получить DID агента. Проверьте адрес и доступность агента.';
        if (caught.code === 'agent_exists') return 'Агент с таким адресом уже подключён.';
        if (caught.code === 'did_exists') return 'Агент с таким DID уже подключён.';
        if (caught.code === 'limit_reached') return 'Достигнут предел дополнительных агентов.';
        if (caught.code === 'not_connected') return 'Подключение агентов недоступно в учебном режиме.';
    }
    return 'Не удалось выполнить действие. Проверьте подключение и повторите попытку.';
}

function sameDraft(first: ManualAgentDraft, second: ManualAgentDraft): boolean {
    return first.name === second.name && first.url === second.url;
}

export function createAgentsController(
    api: GeoContextApi,
    capabilities: () => Capabilities,
    options: AgentsControllerOptions = {},
) {
    const directory = ref<AgentDirectory | null>(null);
    const loading = ref(true);
    const busy = ref(false);
    const error = ref('');
    const notice = ref('');
    const drafts = ref<Record<string, AgentRequestDraft>>({});
    const manual = ref<ManualAgentDraft>(emptyManualAgent());
    const showManual = ref(false);
    const canManage = computed(() => capabilities().manageNode);
    const autoTrust = computed(() => directory.value?.autoTrust ?? false);

    function ensureDraft(request: AgentRequest) {
        if (!drafts.value[request.url]) {
            drafts.value = {
                ...drafts.value,
                [request.url]: { name: hostName(request.url) },
            };
        }
    }

    function apply(next: AgentDirectory) {
        directory.value = next;
        for (const request of next.requests) ensureDraft(request);
    }

    async function load() {
        loading.value = true;
        error.value = '';
        try {
            apply(await api.agents());
        } catch (caught) {
            if (caught instanceof ApiError && caught.status === 401) {
                options.onExpired?.();
                return;
            }
            error.value = agentsErrorText(caught);
        } finally {
            loading.value = false;
        }
    }

    async function run(action: () => Promise<AgentDirectory>, success: string): Promise<boolean> {
        if (busy.value || !canManage.value) return false;
        busy.value = true;
        error.value = '';
        notice.value = '';
        try {
            apply(await action());
            notice.value = success;
            options.onChanged?.();
            return true;
        } catch (caught) {
            if (caught instanceof ApiError && caught.status === 401) {
                options.onExpired?.();
                return false;
            }
            error.value = agentsErrorText(caught);
            return false;
        } finally {
            busy.value = false;
        }
    }

    async function approve(request: AgentRequest): Promise<boolean> {
        if (!canManage.value) return false;
        const draft = drafts.value[request.url];
        if (!draft) return false;
        return run(
            () => api.trustAgent({ name: draft.name, url: request.url }),
            'Агент добавлен в доверенные. Теперь можно войти через него.',
        );
    }

    async function dismiss(request: AgentRequest): Promise<boolean> {
        if (!canManage.value) return false;
        return run(() => api.dismissAgentRequest(request.url), 'Заявка скрыта.');
    }

    async function remove(agent: TrustedAgent): Promise<boolean> {
        if (!canManage.value) return false;
        return run(() => api.removeAgent(agent.url), 'Агент удалён из доверенных.');
    }

    async function setAutoTrust(enabled: boolean): Promise<boolean> {
        if (!canManage.value) return false;
        return run(
            () => api.setAgentAutoTrust(enabled),
            enabled ? 'Автоматическое доверие новым агентам включено.' : 'Автоматическое доверие новым агентам выключено.',
        );
    }

    async function addManual(): Promise<boolean> {
        if (!canManage.value) return false;
        const submitted = { ...manual.value };
        const ok = await run(
            () => api.trustAgent({ name: submitted.name, url: submitted.url }),
            'Агент добавлен в доверенные.',
        );
        if (ok && sameDraft(manual.value, submitted)) manual.value = emptyManualAgent();
        return ok;
    }

    return {
        directory, loading, busy, error, notice, drafts, manual, showManual, canManage, autoTrust,
        load, approve, dismiss, remove, setAutoTrust, addManual,
    };
}
