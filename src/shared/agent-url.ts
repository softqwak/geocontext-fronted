export const agentUrlError = 'Укажите HTTPS-адрес агента, например https://имя.hub.cybercore-hub.ru/.';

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
