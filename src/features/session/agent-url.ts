export const agentUrlError = 'Укажите имя агента и сервер, например kuzichev и qwak.space.';
export const rememberedAgentsStorageKey = 'geocontext.login.agents.v2';
export const legacyRememberedAgentStorageKey = 'geocontext.login.agent.v1';
export const pendingAgentStorageKey = 'geocontext.login.pending.v1';

export type RememberedAgent = {
    url: string;
    name?: string;
    avatar?: string | null;
    lastUsedAt?: number;
};

type AgentStorage = Pick<Storage, 'getItem' | 'setItem'> & Partial<Pick<Storage, 'removeItem'>>;

const maxRememberedAgents = 12;
const agentNamePattern = /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/;
const serverPattern = /^(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$/;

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

/** Собирает HTTPS-адрес агента из имени и домена сервера: https://имя.сервер. */
export function composeAgentUrl(name: string, server: string): string | undefined {
    const cleanName = name.trim().toLowerCase();
    const cleanServer = server.trim().toLowerCase().replace(/^\.+|\.+$/g, '');
    if (!agentNamePattern.test(cleanName) || !serverPattern.test(cleanServer)) return undefined;
    return normalizeAgentUrl(`https://${cleanName}.${cleanServer}`);
}

export function agentHost(url: string): string {
    try {
        return new URL(url).host;
    } catch {
        return url;
    }
}

export function agentDisplayName(agent: RememberedAgent): string {
    const saved = agent.name?.trim();
    if (saved) return saved;
    const host = agentHost(agent.url);
    const first = host.split('.')[0];
    return first || host;
}

function defaultStorage(): AgentStorage | undefined {
    try {
        return typeof localStorage === 'undefined' ? undefined : localStorage;
    } catch {
        return undefined;
    }
}

function cleanAgent(value: unknown): RememberedAgent | undefined {
    if (typeof value !== 'object' || value === null || Array.isArray(value)) return undefined;
    const raw = value as Record<string, unknown>;
    if (typeof raw.url !== 'string') return undefined;
    const url = normalizeAgentUrl(raw.url);
    if (!url) return undefined;
    const name = typeof raw.name === 'string' && raw.name.trim() && raw.name.length <= 200
        && ![...raw.name].some(char => char.charCodeAt(0) < 32)
        ? raw.name.trim()
        : undefined;
    const avatar = typeof raw.avatar === 'string' && raw.avatar.startsWith('data:image/') ? raw.avatar : null;
    const lastUsedAt = typeof raw.lastUsedAt === 'number' && Number.isFinite(raw.lastUsedAt)
        ? raw.lastUsedAt
        : undefined;
    return { url, ...(name ? { name } : {}), ...(avatar ? { avatar } : {}), ...(lastUsedAt !== undefined ? { lastUsedAt } : {}) };
}

function parseAgents(value: string | null): RememberedAgent[] {
    if (!value) return [];
    try {
        const parsed: unknown = JSON.parse(value);
        if (!Array.isArray(parsed)) return [];
        const result: RememberedAgent[] = [];
        const seen = new Set<string>();
        for (const item of parsed) {
            const agent = cleanAgent(item);
            if (!agent || seen.has(agent.url)) continue;
            seen.add(agent.url);
            result.push(agent);
            if (result.length >= maxRememberedAgents) break;
        }
        return result;
    } catch {
        return [];
    }
}

function readLegacyAgent(storage: AgentStorage): RememberedAgent[] {
    try {
        const legacy = storage.getItem(legacyRememberedAgentStorageKey);
        const url = legacy ? normalizeAgentUrl(legacy) : undefined;
        return url ? [{ url }] : [];
    } catch {
        return [];
    }
}

export function readRememberedAgents(storage: AgentStorage | undefined = defaultStorage()): RememberedAgent[] {
    if (!storage) return [];
    try {
        const raw = storage.getItem(rememberedAgentsStorageKey);
        return raw === null ? readLegacyAgent(storage) : parseAgents(raw);
    } catch {
        return [];
    }
}

function writeRememberedAgents(agents: RememberedAgent[], storage: AgentStorage): void {
    try {
        storage.setItem(rememberedAgentsStorageKey, JSON.stringify(agents));
    } catch {
        // localStorage может быть недоступен в приватном режиме.
    }
}

export function rememberAgent(
    input: RememberedAgent | string,
    storage: AgentStorage | undefined = defaultStorage(),
): RememberedAgent | undefined {
    const candidate = cleanAgent(typeof input === 'string' ? { url: input } : input);
    if (!candidate || !storage) return undefined;
    const existing = readRememberedAgents(storage);
    const previous = existing.find(agent => agent.url === candidate.url);
    const name = candidate.name ?? previous?.name;
    const avatar = candidate.avatar ?? previous?.avatar;
    const merged: RememberedAgent = {
        url: candidate.url,
        lastUsedAt: candidate.lastUsedAt ?? Date.now(),
    };
    if (name) merged.name = name;
    if (avatar) merged.avatar = avatar;
    const next = [merged, ...existing.filter(agent => agent.url !== merged.url)].slice(0, maxRememberedAgents);
    writeRememberedAgents(next, storage);
    return merged;
}

export function forgetAgent(url: string, storage: AgentStorage | undefined = defaultStorage()): void {
    const normalized = normalizeAgentUrl(url);
    if (!normalized || !storage) return;
    const next = readRememberedAgents(storage).filter(agent => agent.url !== normalized);
    writeRememberedAgents(next, storage);
}

export function readPendingAgentUrl(storage: AgentStorage | undefined = defaultStorage()): string | undefined {
    if (!storage) return undefined;
    try {
        const value = storage.getItem(pendingAgentStorageKey);
        return value ? normalizeAgentUrl(value) : undefined;
    } catch {
        return undefined;
    }
}

export function rememberPendingAgentUrl(url: string, storage: AgentStorage | undefined = defaultStorage()): void {
    const normalized = normalizeAgentUrl(url);
    if (!normalized || !storage) return;
    try {
        storage.setItem(pendingAgentStorageKey, normalized);
    } catch {
        // localStorage может быть недоступен в приватном режиме.
    }
}

export function clearPendingAgentUrl(storage: AgentStorage | undefined = defaultStorage()): void {
    if (!storage) return;
    try {
        if (typeof storage.removeItem === 'function') storage.removeItem(pendingAgentStorageKey);
        else storage.setItem(pendingAgentStorageKey, '');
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
