import { h } from 'vue';
import type { DropdownDividerOption, DropdownGroupOption, DropdownOption } from 'naive-ui';
import type { IconName } from '../../shared/icons.ts';

export type Command = {
    group: string;
    label: string;
    execute: () => unknown;
    shortcut?: string;
    disabled?: boolean;
    reason?: string;
    danger?: boolean;
    icon?: IconName;
    tool?: string;
    submenu?: string;
};

export type MenuAction = {
    key?: string;
    label: string;
    group?: string;
    submenu?: string;
    shortcut?: string;
    disabled?: boolean;
    reason?: string;
    danger?: boolean;
};

export type DropdownItem = DropdownOption | DropdownGroupOption | DropdownDividerOption;

export function invoke(command?: Command) {
    if (command && !command.disabled) command.execute();
}

export function shortcutLabel(value?: string) {
    if (!value) return '';
    return value.replace('Comma', ',').replace('BracketLeft', '[').replace('BracketRight', ']')
        .replace('Digit1', '1').replace('Digit2', '2').replace('Digit3', '3');
}

export function shortcut(commands: Command[], event: KeyboardEvent) {
    const key = (event.ctrlKey || event.metaKey ? 'Ctrl+' : '') + (event.altKey ? 'Alt+' : '')
        + (event.shiftKey ? 'Shift+' : '') + event.code.replace(/^Key/, '');
    const found = commands.find(c => c.shortcut === key);
    if (found) {
        event.preventDefault();
        if (!event.repeat) invoke(found);
    }
}

export function actionLabel(action: { label: string; shortcut?: string; disabled?: boolean; reason?: string }) {
    return action.label
        + (action.shortcut ? '     ' + shortcutLabel(action.shortcut) : '')
        + (action.disabled && action.reason ? ' (' + action.reason + ')' : '');
}

function option(action: MenuAction): DropdownOption {
    const text = actionLabel(action);
    const props: Record<string, string> = {};
    if (action.reason) props.title = action.reason;
    if (action.danger) props.class = 'action-danger-item';
    return {
        key: action.key ?? action.label,
        disabled: action.disabled,
        label: action.danger ? () => h('span', { class: 'action-danger' }, text) : text,
        props,
    };
}

function buildItems(list: MenuAction[]): (DropdownOption | DropdownDividerOption)[] {
    const items: (DropdownOption | DropdownDividerOption)[] = [];
    for (const action of list) {
        if (action.danger && items.length) {
            items.push({ type: 'divider', key: 'divider-' + (action.key ?? action.label) });
        }
        const item = option(action);
        if (action.submenu) {
            const parent = items.find(entry => entry.key === action.submenu && 'children' in entry) as DropdownOption | undefined;
            if (parent) parent.children!.push(item);
            else items.push({ key: action.submenu, label: action.submenu, children: [item] });
        } else items.push(item);
    }
    return items;
}

export function menuOptions(actions: MenuAction[]): DropdownItem[] {
    const result: DropdownItem[] = [];
    const groups = new Map<string, MenuAction[]>();
    for (const action of actions) {
        const key = action.group ?? '';
        if (!groups.has(key)) groups.set(key, []);
        groups.get(key)!.push(action);
    }
    for (const [group, list] of groups) {
        const items = buildItems(list);
        if (!group) {
            result.push(...items);
            continue;
        }
        if (group === 'Опасные действия' && result.length) {
            result.push({ type: 'divider', key: 'divider-' + group });
        }
        result.push({ type: 'group', key: 'group-' + group, label: group, children: items });
    }
    return result;
}
