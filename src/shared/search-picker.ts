import type { IconName } from './icons.ts';

export type SearchPickerOption = {
    value: string;
    label: string;
    group?: string;
    meta?: string;
    date?: string;
    icon?: IconName;
};

export type SearchPickerGroup = {
    label: string;
    items: SearchPickerOption[];
};

export function pickerGroups(options: SearchPickerOption[], query: string): SearchPickerGroup[] {
    const needle = query.trim().toLowerCase();
    const grouped = new Map<string, SearchPickerOption[]>();
    for (const option of options) {
        if (needle) {
            const haystack = (option.label + ' ' + (option.meta ?? '') + ' ' + (option.group ?? '')).toLowerCase();
            if (!haystack.includes(needle)) continue;
        }
        const key = option.group ?? '';
        const list = grouped.get(key);
        if (list) list.push(option);
        else grouped.set(key, [option]);
    }
    return [...grouped.entries()].map(([label, items]) => ({
        label,
        items: [...items].sort((a, b) => (b.date ?? '').localeCompare(a.date ?? '')),
    }));
}

export function pickerItems(groups: SearchPickerGroup[]): SearchPickerOption[] {
    return groups.flatMap(group => group.items);
}
