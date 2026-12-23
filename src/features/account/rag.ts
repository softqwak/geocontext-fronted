import { ragFields } from '../../api/contract.ts';
import type { RagConfig, RagUpdate, RagUpdateResult } from '../../api/contract.ts';

export type RagField = (typeof ragFields)[number];

export type RagFormState = {
    enabled: boolean;
    searchMode: RagConfig['searchMode'];
    topK: number | null;
    threshold: number | null;
    chunkSize: number | null;
    chunkOverlap: number | null;
    embeddingModel: string;
    generationModel: string;
    provider: string;
    limitEnabled: boolean;
    monthlyLimitAmount: number | null;
    monthlyLimitCurrency: string;
    onLimit: RagConfig['onLimit'];
};

export type RagFormErrors = Partial<Record<RagField, string>>;

export const ragFieldLabels: Record<RagField, string> = {
    enabled: 'Включение RAG',
    searchMode: 'Режим поиска',
    topK: 'Число фрагментов',
    threshold: 'Порог',
    chunkSize: 'Размер фрагмента',
    chunkOverlap: 'Перекрытие фрагментов',
    embeddingModel: 'Модель индексации',
    generationModel: 'Модель генерации',
    provider: 'Провайдер',
    monthlyLimit: 'Месячный лимит',
    onLimit: 'Поведение при достижении лимита',
};

export const ragSearchModeLabels: Record<RagConfig['searchMode'], string> = {
    fulltext: 'Полнотекстовый',
    semantic: 'Смысловой',
};

export const ragOnLimitLabels: Record<RagConfig['onLimit'], string> = {
    block: 'Блокировать запросы',
    degrade: 'Продолжать без модели',
};

// Изменение этих полей меняет индекс и требует переиндексации библиотеки.
export const reindexFields: readonly RagField[] = ['chunkSize', 'chunkOverlap', 'embeddingModel', 'provider'];
const reindexSet = new Set<string>(reindexFields);

export function ragFieldLabel(field: string): string {
    return ragFieldLabels[field as RagField] ?? field;
}

export function ragFormFromConfig(config: RagConfig): RagFormState {
    return {
        enabled: config.enabled,
        searchMode: config.searchMode,
        topK: config.topK,
        threshold: config.threshold,
        chunkSize: config.chunkSize,
        chunkOverlap: config.chunkOverlap,
        embeddingModel: config.embeddingModel,
        generationModel: config.generationModel,
        provider: config.provider,
        limitEnabled: config.monthlyLimit !== null,
        monthlyLimitAmount: config.monthlyLimit?.amount ?? null,
        monthlyLimitCurrency: config.monthlyLimit?.currency ?? '',
        onLimit: config.onLimit,
    };
}

function sameMonthlyLimit(config: RagConfig, form: RagFormState): boolean {
    if (!form.limitEnabled) return config.monthlyLimit === null;
    if (!config.monthlyLimit) return false;
    const currency = typeof form.monthlyLimitCurrency === 'string'
        ? form.monthlyLimitCurrency.trim().toUpperCase()
        : '';
    return form.monthlyLimitAmount === config.monthlyLimit.amount && currency === config.monthlyLimit.currency;
}

export function changedRagFields(config: RagConfig, form: RagFormState): RagField[] {
    const changed: RagField[] = [];
    if (form.enabled !== config.enabled) changed.push('enabled');
    if (form.searchMode !== config.searchMode) changed.push('searchMode');
    if (form.topK !== config.topK) changed.push('topK');
    if (form.threshold !== config.threshold) changed.push('threshold');
    if (form.chunkSize !== config.chunkSize) changed.push('chunkSize');
    if (form.chunkOverlap !== config.chunkOverlap) changed.push('chunkOverlap');
    if (form.embeddingModel.trim() !== config.embeddingModel) changed.push('embeddingModel');
    if (form.generationModel.trim() !== config.generationModel) changed.push('generationModel');
    if (form.provider.trim() !== config.provider) changed.push('provider');
    if (!sameMonthlyLimit(config, form)) changed.push('monthlyLimit');
    if (form.onLimit !== config.onLimit) changed.push('onLimit');
    return changed;
}

export function isRagDirty(config: RagConfig, form: RagFormState): boolean {
    return changedRagFields(config, form).length > 0;
}

export type RagSaveMerge = {
    config: RagConfig;
    form: RagFormState;
    dirty: boolean;
    keepLocal: boolean;
};

// Ответ сохранения не должен затирать правки, сделанные во время запроса.
export function mergeRagAfterSave(
    currentForm: RagFormState,
    currentRevision: number,
    submittedRevision: number,
    result: RagUpdateResult,
): RagSaveMerge {
    const config = result.config;
    if (currentRevision !== submittedRevision) {
        return { config, form: currentForm, dirty: isRagDirty(config, currentForm), keepLocal: true };
    }
    return { config, form: ragFormFromConfig(config), dirty: false, keepLocal: false };
}

export function confirmRagReload(dirty: boolean, confirm: (message: string) => boolean): boolean {
    if (!dirty) return true;
    return confirm('Есть несохранённые изменения настроек RAG. Обновить и потерять их?');
}

export function requiresReindex(fields: readonly string[]): boolean {
    return fields.some(field => reindexSet.has(field));
}

export function formRequiresReindex(config: RagConfig, form: RagFormState): boolean {
    return requiresReindex(changedRagFields(config, form));
}

export function reindexChangedFields(config: RagConfig, form: RagFormState): RagField[] {
    return changedRagFields(config, form).filter(field => reindexSet.has(field));
}

function integerInRange(value: unknown, min: number, max: number): value is number {
    return typeof value === 'number' && Number.isSafeInteger(value) && value >= min && value <= max;
}

function validModelName(value: unknown): boolean {
    if (typeof value !== 'string') return false;
    const trimmed = value.trim();
    return trimmed.length > 0 && trimmed.length <= 128;
}

export function validateRagForm(form: RagFormState): RagFormErrors {
    const errors: RagFormErrors = {};
    if (form.searchMode !== 'fulltext' && form.searchMode !== 'semantic') {
        errors.searchMode = 'Выберите полнотекстовый или смысловой поиск.';
    }
    if (!integerInRange(form.topK, 1, 50)) {
        errors.topK = 'Укажите целое число от 1 до 50.';
    }
    if (typeof form.threshold !== 'number' || !Number.isFinite(form.threshold)
        || form.threshold < 0 || form.threshold > 1) {
        errors.threshold = 'Укажите число от 0 до 1.';
    }
    if (!integerInRange(form.chunkSize, 64, 8192)) {
        errors.chunkSize = 'Укажите целое число от 64 до 8192.';
    }
    if (!integerInRange(form.chunkOverlap, 0, 4096)) {
        errors.chunkOverlap = 'Укажите целое число от 0 до 4096.';
    } else if (typeof form.chunkSize === 'number' && Number.isFinite(form.chunkSize)
        && form.chunkOverlap >= form.chunkSize) {
        errors.chunkOverlap = 'Перекрытие должно быть меньше размера фрагмента.';
    }
    if (!validModelName(form.embeddingModel)) {
        errors.embeddingModel = 'Укажите модель индексации длиной до 128 символов.';
    }
    if (!validModelName(form.generationModel)) {
        errors.generationModel = 'Укажите модель генерации длиной до 128 символов.';
    }
    if (!validModelName(form.provider)) {
        errors.provider = 'Выберите провайдера или укажите локальную модель.';
    }
    if (form.limitEnabled) {
        const amount = form.monthlyLimitAmount;
        const currency = typeof form.monthlyLimitCurrency === 'string'
            ? form.monthlyLimitCurrency.trim().toUpperCase()
            : '';
        if (typeof amount !== 'number' || !Number.isFinite(amount) || amount < 0
            || !/^[A-Z]{3}$/.test(currency)) {
            errors.monthlyLimit = 'Укажите сумму не меньше 0 и код валюты из трех заглавных латинских букв.';
        }
    }
    if (form.onLimit !== 'block' && form.onLimit !== 'degrade') {
        errors.onLimit = 'Выберите поведение при достижении лимита.';
    }
    return errors;
}

export function ragUpdateFromForm(form: RagFormState, version: number): RagUpdate {
    if (!Number.isSafeInteger(version) || version < 1) {
        throw new Error('Некорректная версия конфигурации RAG');
    }
    const amount = form.monthlyLimitAmount;
    const currency = form.monthlyLimitCurrency.trim().toUpperCase();
    return {
        version,
        enabled: form.enabled,
        searchMode: form.searchMode,
        topK: form.topK ?? 0,
        threshold: form.threshold ?? 0,
        chunkSize: form.chunkSize ?? 0,
        chunkOverlap: form.chunkOverlap ?? 0,
        embeddingModel: form.embeddingModel.trim(),
        generationModel: form.generationModel.trim(),
        provider: form.provider.trim(),
        monthlyLimit: form.limitEnabled && typeof amount === 'number' && Number.isFinite(amount)
            ? { amount, currency }
            : null,
        onLimit: form.onLimit,
    };
}

function formFieldForKey(key: string): RagField | null {
    if ((ragFields as readonly string[]).includes(key)) return key as RagField;
    if (key === 'monthlyLimit.amount' || key === 'monthlyLimit.currency' || key.startsWith('monthlyLimit.')) {
        return 'monthlyLimit';
    }
    return null;
}

export function mapServerRagFieldErrors(fieldErrors?: Record<string, string[] | string>): RagFormErrors {
    const errors: RagFormErrors = {};
    if (!fieldErrors) return errors;
    for (const [key, messages] of Object.entries(fieldErrors)) {
        const field = formFieldForKey(key);
        if (!field) continue;
        const list = Array.isArray(messages) ? messages : [messages];
        const text = list
            .filter(message => typeof message === 'string')
            .map(message => message.trim())
            .filter(Boolean)
            .join(' ');
        if (!text) continue;
        errors[field] = errors[field] ? errors[field] + ' ' + text : text;
    }
    return errors;
}
