export const agentUrlError = 'Укажите HTTPS-адрес агента, например https://имя.hub.cybercore-hub.ru/.';
export const rememberedAgentStorageKey = 'geocontext.login.agent.v1';

type AgentStorage = Pick<Storage, 'getItem' | 'setItem'>;

export function normalizeAgentUrl(value: string): string | undefined {
    const trimmed = value.trim();
    if (!trimmed) return undefined;
    try {
        const url = new URL(trimmed);
        if (url.protocol !== 'https:' || url.username || url.password
            || url.pathname !== '/' || url.search || url.hash) return undefined;
        return url.origin;
    } catch {
        return undefined;
    }
}

function defaultStorage(): AgentStorage | undefined {
    try {
        return typeof localStorage === 'undefined' ? undefined : localStorage;
    } catch {
        return undefined;
    }
}

export function readRememberedAgentUrl(storage: AgentStorage | undefined = defaultStorage()): string | undefined {
    if (!storage) return undefined;
    try {
        const value = storage.getItem(rememberedAgentStorageKey);
        return value ? normalizeAgentUrl(value) : undefined;
    } catch {
        return undefined;
    }
}

export function rememberAgentUrl(value: string, storage: AgentStorage | undefined = defaultStorage()): void {
    const normalized = normalizeAgentUrl(value);
    if (!normalized) return;
    try {
        storage?.setItem(rememberedAgentStorageKey, normalized);
    } catch {
        // localStorage может быть недоступен в приватном режиме.
    }
}

/** Извлекает state из base64-поля payload утверждения VIEWER-ASSERTION/2. */
export function stateFromAssertion(assertion: unknown): string | undefined {
    if (typeof assertion !== 'object' || assertion === null || Array.isArray(assertion)) return undefined;
    const payload = (assertion as Record<string, unknown>).payload;
    if (typeof payload !== 'string' || !payload) return undefined;
    try {
        const normalized = payload.replace(/-/g, '+').replace(/_/g, '/');
        const padded = normalized.padEnd(Math.ceil(normalized.length / 4) * 4, '=');
        const binary = atob(padded);
        const bytes = Uint8Array.from(binary, symbol => symbol.charCodeAt(0));
        const text = new TextDecoder().decode(bytes);
        const line = text.split('\n').find(item => item.startsWith('state='));
        const state = line?.slice('state='.length);
        return state && /^[A-Za-z0-9_-]{43}$/.test(state) ? state : undefined;
    } catch {
        return undefined;
    }
}
