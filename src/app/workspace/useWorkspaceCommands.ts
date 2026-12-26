import { computed, type Ref } from 'vue';
import type { Router } from 'vue-router';
import type { ResearchStudy } from '../../api/research-model.ts';
import { resolveResearchActions, type ResearchActionId } from '../../features/research/actions.ts';
import { settings } from '../../shared/settings.ts';
import type { Command } from './commands.ts';

export type EditorCommandTarget = {
    dirty?: boolean;
    canRun?: boolean;
    section: (name: string) => void;
    startRun: () => unknown;
    flush: () => unknown;
};

export function useWorkspaceCommands(options: {
    router: Router;
    editor: () => EditorCommandTarget | undefined;
    item: () => ResearchStudy | undefined;
    editable: (id: string) => boolean;
    busy: () => boolean;
    demo: boolean;
    help: Ref<boolean>;
    openCommands: () => void;
    onLogout: () => void;
    onRefresh: () => void;
    onFilter: (label: string) => void;
    onAction: (study: ResearchStudy, cmd: string) => void;
}) {
    const { router, editor, item, editable, busy, demo, help } = options;
    const researchMenuIds: ResearchActionId[] = ['open', 'map', 'runs', 'report', 'rename', 'duplicate',
        'favorite', 'archive', 'export', 'delete'];

    const commands = computed<Command[]>(() => {
        const e = editor();
        const study = item();
        const research = resolveResearchActions(researchMenuIds, {
            hasStudy: !!study,
            favorite: study?.favorite,
            archived: study?.archived,
            successfulRun: study ? !!study.latestSuccessfulRunId : undefined,
            editable: study ? editable(study.id) : undefined,
        }).map(action => ({
            group: action.group,
            label: action.label,
            icon: action.icon,
            disabled: action.disabled,
            reason: action.reason,
            danger: action.danger,
            execute: () => study && options.onAction(study, action.command),
        }));
        return [
            { group: 'Файл', label: 'Новое исследование', icon: 'plus', tool: 'Новое исследование',
                shortcut: 'Ctrl+Alt+N', execute: () => router.push('/research/new') },
            { group: 'Файл', label: 'Все исследования', icon: 'list', shortcut: 'Alt+Digit1',
                execute: () => options.onFilter('Все') },
            { group: 'Файл', label: 'Личный кабинет', icon: 'user', execute: () => router.push('/account') },
            { group: 'Файл', label: 'Сохранить', icon: 'save', shortcut: 'Ctrl+S', disabled: !e?.dirty,
                reason: !e?.dirty ? 'Нет несохранённых изменений' : undefined, execute: () => { void e?.flush(); } },
            { group: 'Файл', label: 'Выйти', icon: 'log-out', disabled: busy(),
                reason: busy() ? 'Дождитесь завершения действия' : undefined, execute: () => options.onLogout() },
            ...research,
            { group: 'Навигация', label: 'Проводник', icon: 'folder-tree', shortcut: 'Ctrl+B',
                execute: () => router.push('/explorer') },
            { group: 'Навигация', label: 'Свойства', icon: 'info', shortcut: 'Alt+Enter',
                execute: () => router.push(study
                    ? { name: 'properties', query: { study: study.id } }
                    : { name: 'properties' }) },
            { group: 'Навигация', label: 'Диагностика', icon: 'activity', shortcut: 'Ctrl+J',
                execute: () => router.push('/diagnostics') },
            { group: 'Навигация', label: 'Настройки', icon: 'settings', shortcut: 'Ctrl+Comma',
                execute: () => router.push('/settings') },
            ...['Компактно', 'Комфортно', 'Увеличено'].map((label, index) => ({
                group: 'Вид', label, icon: 'sliders-horizontal' as const, submenu: 'Плотность',
                execute: () => { settings.density = index as 0 | 1 | 2; },
            })),
            { group: 'Исследование', label: 'Запустить исследование', icon: 'play', tool: 'Запуск',
                shortcut: 'Ctrl+Enter', disabled: !e || !e.canRun,
                reason: !e ? 'Откройте исследование' : !e.canRun ? 'Запуск сейчас недоступен' : undefined,
                execute: () => { e?.section('launch'); void e?.startRun(); } },
            { group: 'Данные', label: 'Библиотека', icon: 'library', tool: 'Библиотека',
                shortcut: 'Ctrl+Alt+L', execute: () => router.push('/library') },
            { group: 'Инструменты', label: 'Обновить список', icon: 'refresh-cw', execute: () => options.onRefresh() },
            { group: 'Инструменты', label: 'Поиск команды', icon: 'command', tool: 'Команды',
                shortcut: 'Ctrl+K', execute: () => options.openCommands() },
            ...demo ? [{ group: 'Справка', label: 'Пример результата запуска', icon: 'file-text' as const,
                execute: () => router.push('/reports/demo-run') }] : [],
            { group: 'Справка', label: 'Горячие клавиши', icon: 'keyboard', shortcut: 'F1',
                execute: () => { help.value = true; } },
        ];
    });

    return { commands };
}
