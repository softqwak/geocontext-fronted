import type { IconName } from '../shared/icons.ts';

export type Command = {
    group: string;
    label: string;
    execute: () => unknown;
    shortcut?: string;
    disabled?: boolean;
    icon?: IconName;
    tool?: string;
    submenu?: string;
};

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
