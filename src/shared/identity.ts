const didPrefix = 'did:cybercore:';

/** Сокращает DID для компактного отображения, сохраняя начало и конец ключа. */
export function shortDid(did: string) {
    if (did.startsWith(didPrefix) && did.length > didPrefix.length + 12) {
        const key = did.slice(didPrefix.length);
        return didPrefix + key.slice(0, 6) + '...' + key.slice(-6);
    }
    if (did.length <= 30) return did;
    return did.slice(0, 17) + '...' + did.slice(-8);
}

/** Сокращает длинный идентификатор или подпись для карточки с копированием полного значения. */
export function shortIdentifier(value: string) {
    if (value.startsWith(didPrefix)) return shortDid(value);
    if (value.length > 48) return value.slice(0, 12) + '...' + value.slice(-8);
    return value;
}
