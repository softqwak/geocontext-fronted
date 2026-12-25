export type VersionValue = string | number;

// В API v2 новые версии адресуются UUID (versionId), прежние - номером (version).
// Внутри клиента обе формы хранятся в поле version и преобразуются при обмене с сервером.
export type Address = { id: string; version: VersionValue };
export type VersionRef = Address;

export function isUuidVersion(value: unknown): value is string {
    return typeof value === 'string'
        && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value);
}

export function sameVersion(first: VersionValue, second: VersionValue): boolean {
    return first === second || String(first) === String(second);
}

export function parseVersionValue(value: unknown, fallback: VersionValue = 1): VersionValue {
    if (typeof value === 'number' && Number.isSafeInteger(value) && value >= 0) return value;
    if (typeof value === 'string' && value.trim()) {
        if (/^\d+$/.test(value)) {
            const number = Number(value);
            if (Number.isSafeInteger(number) && number >= 0) return number;
        }
        return value;
    }
    return fallback;
}

export function versionLabel(value: VersionValue | null | undefined): string {
    if (value === null || value === undefined) return '';
    return isUuidVersion(value) ? value.slice(0, 8) : String(value);
}
