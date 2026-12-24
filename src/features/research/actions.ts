import type { IconName } from '../../shared/icons.ts';

export const researchActionGroups = ['Открыть', 'Изменить', 'Данные', 'Опасные действия'] as const;
export type ResearchActionGroup = typeof researchActionGroups[number];

export type ResearchActionId = 'open' | 'properties' | 'map' | 'runs' | 'report' | 'rename'
    | 'duplicate' | 'favorite' | 'archive' | 'materials' | 'export' | 'delete';

export type ResearchAction = {
    id: ResearchActionId;
    label: string;
    group: ResearchActionGroup;
    icon?: IconName;
    danger?: boolean;
};

export const researchActions: ResearchAction[] = [
    { id: 'open', label: 'Открыть', group: 'Открыть', icon: 'external-link' },
    { id: 'properties', label: 'Свойства', group: 'Открыть', icon: 'info' },
    { id: 'map', label: 'Карта', group: 'Открыть', icon: 'map' },
    { id: 'runs', label: 'История запусков', group: 'Открыть', icon: 'history' },
    { id: 'report', label: 'Утверждение', group: 'Открыть', icon: 'circle-check' },
    { id: 'rename', label: 'Переименовать', group: 'Изменить', icon: 'edit' },
    { id: 'duplicate', label: 'Дублировать', group: 'Изменить', icon: 'copy' },
    { id: 'favorite', label: 'В избранное', group: 'Изменить', icon: 'star' },
    { id: 'archive', label: 'В архив', group: 'Изменить', icon: 'archive' },
    { id: 'materials', label: 'Материалы исследования', group: 'Данные', icon: 'paperclip' },
    { id: 'export', label: 'Экспорт', group: 'Данные', icon: 'upload' },
    { id: 'delete', label: 'Удалить', group: 'Опасные действия', icon: 'trash-2', danger: true },
];

export type ResearchActionState = {
    hasStudy?: boolean;
    favorite?: boolean;
    archived?: boolean;
    successfulRun?: boolean;
    editable?: boolean;
};

export type ResolvedResearchAction = ResearchAction & {
    key: string;
    command: string;
    disabled: boolean;
    reason: string;
};

const editableActions: ResearchActionId[] = ['rename', 'favorite', 'archive', 'delete'];

export function favoriteActionLabel(favorite: boolean) {
    return favorite ? 'Из избранного' : 'В избранное';
}

export function archiveActionLabel(archived: boolean) {
    return archived ? 'Восстановить' : 'В архив';
}

export function resolveResearchActions(ids: readonly ResearchActionId[], state: ResearchActionState = {}): ResolvedResearchAction[] {
    const selected = new Set(ids);
    const hasStudy = state.hasStudy ?? true;
    return researchActions.filter(action => selected.has(action.id)).map(action => {
        const label = action.id === 'favorite' ? favoriteActionLabel(!!state.favorite)
            : action.id === 'archive' ? archiveActionLabel(!!state.archived) : action.label;
        let reason = '';
        if (!hasStudy) reason = 'Исследование не выбрано';
        else if ((action.id === 'report' || action.id === 'export') && state.successfulRun === false) reason = 'Нужен успешный запуск';
        else if (editableActions.includes(action.id) && state.editable === false) reason = 'Сначала завершите запуск или сохраните правки';
        return { ...action, label, key: label, command: label, disabled: !!reason, reason };
    });
}

export function researchAction(id: ResearchActionId) {
    return researchActions.find(action => action.id === id)!;
}
