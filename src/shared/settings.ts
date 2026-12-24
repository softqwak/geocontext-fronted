import { computed, reactive, ref, watch, watchEffect } from 'vue';
import type { GlobalThemeOverrides } from 'naive-ui';

export type ThemeMode = 'light' | 'dark' | 'system';
export type ListView = 'auto' | 'table' | 'cards';
export type DiagnosticsTab = 'Запуски' | 'Журнал' | 'Ошибки';

export type Settings = {
    theme: ThemeMode;
    primary: string;
    density: 0 | 1 | 2;
    fontSize: number;
    radius: number;
    reducedMotion: boolean;
    toolbarLabels: boolean;
    left: boolean;
    right: boolean;
    bottom: boolean;
    width: number;
    inspector: number;
    height: number;
    split: number;
    autoOpenDiagnostics: boolean;
    listView: ListView;
    defaultSort: string;
    sortDescending: boolean;
    autosaveDelay: number;
    showQuick: boolean;
    showStatus: boolean;
    diagnosticsTab: DiagnosticsTab;
};

export const colorPresets = [
    { id: 'emerald', label: 'Изумрудный', value: '#0c6b54' },
    { id: 'ocean', label: 'Синий', value: '#2563eb' },
    { id: 'indigo', label: 'Индиго', value: '#4f46e5' },
    { id: 'teal', label: 'Бирюзовый', value: '#0e7490' },
    { id: 'violet', label: 'Фиолетовый', value: '#7c3aed' },
    { id: 'amber', label: 'Янтарный', value: '#b45309' },
    { id: 'rose', label: 'Розовый', value: '#be185d' },
    { id: 'graphite', label: 'Графитовый', value: '#475569' },
] as const;

export const sortOptions = ['Изменено', 'Название', 'Статус', 'Мат.', 'Вер.'] as const;
export const diagnosticsTabs: DiagnosticsTab[] = ['Запуски', 'Журнал', 'Ошибки'];

export const settingsDefaults: Settings = {
    theme: 'system',
    primary: '#0c6b54',
    density: 0,
    fontSize: 13,
    radius: 4,
    reducedMotion: false,
    toolbarLabels: true,
    left: false,
    right: false,
    bottom: false,
    width: 248,
    inspector: 268,
    height: 145,
    split: 50,
    autoOpenDiagnostics: true,
    listView: 'auto',
    defaultSort: 'Изменено',
    sortDescending: true,
    autosaveDelay: 400,
    showQuick: false,
    showStatus: true,
    diagnosticsTab: 'Запуски',
};

export const layoutKeys = ['left', 'right', 'bottom', 'width', 'inspector', 'height', 'split'] as const;

const storageKey = 'geocontext.settings.v1';
const legacyLayoutKey = 'geocontext.layout.v1';
const legacyViewKey = 'geocontext.list.view';

function integer(value: unknown, min: number, max: number, fallback: number) {
    return typeof value === 'number' && Number.isInteger(value) ? Math.max(min, Math.min(max, value)) : fallback;
}

function flag(value: unknown, fallback: boolean) {
    return typeof value === 'boolean' ? value : fallback;
}

function hex(value: unknown, fallback: string) {
    return typeof value === 'string' && /^#[0-9a-f]{6}$/i.test(value) ? value.toLowerCase() : fallback;
}

export function normalizeSettings(raw: unknown, base: Settings = settingsDefaults): Settings {
    const source = raw && typeof raw === 'object' ? raw as Record<string, unknown> : {};
    const theme = source.theme === 'light' || source.theme === 'dark' || source.theme === 'system'
        ? source.theme : base.theme;
    const density = integer(source.density, 0, 2, base.density) as Settings['density'];
    const listView = source.listView === 'auto' || source.listView === 'table' || source.listView === 'cards'
        ? source.listView : base.listView;
    const diagnosticsTab = diagnosticsTabs.includes(source.diagnosticsTab as DiagnosticsTab)
        ? source.diagnosticsTab as DiagnosticsTab : base.diagnosticsTab;
    const sort = typeof source.defaultSort === 'string' && sortOptions.includes(source.defaultSort as typeof sortOptions[number])
        ? source.defaultSort : base.defaultSort;
    return {
        theme,
        primary: hex(source.primary, base.primary),
        density,
        fontSize: integer(source.fontSize, 11, 18, base.fontSize),
        radius: integer(source.radius, 0, 10, base.radius),
        reducedMotion: flag(source.reducedMotion, base.reducedMotion),
        toolbarLabels: flag(source.toolbarLabels, base.toolbarLabels),
        left: flag(source.left, base.left),
        right: flag(source.right, base.right),
        bottom: flag(source.bottom, base.bottom),
        width: integer(source.width, 210, 480, base.width),
        inspector: integer(source.inspector, 235, 480, base.inspector),
        height: integer(source.height, 85, 360, base.height),
        split: integer(source.split, 25, 75, base.split),
        autoOpenDiagnostics: flag(source.autoOpenDiagnostics, base.autoOpenDiagnostics),
        listView,
        defaultSort: sort,
        sortDescending: flag(source.sortDescending, base.sortDescending),
        autosaveDelay: integer(source.autosaveDelay, 150, 1500, base.autosaveDelay),
        showQuick: flag(source.showQuick, base.showQuick),
        showStatus: flag(source.showStatus, base.showStatus),
        diagnosticsTab,
    };
}

export function readSettings(storage?: Storage): Settings {
    const target = storage ?? (typeof localStorage !== 'undefined' ? localStorage : undefined);
    if (!target) return { ...settingsDefaults };
    let base: Settings = { ...settingsDefaults };
    try {
        const raw = JSON.parse(target.getItem(legacyLayoutKey) || 'null');
        const legacy = raw && typeof raw === 'object' ? raw as Record<string, unknown> : {};
        const view = target.getItem(legacyViewKey);
        if (view === 'Таблица' || view === 'Карточки') legacy.listView = view === 'Карточки' ? 'cards' : 'table';
        if (Object.keys(legacy).length) base = normalizeSettings(legacy, base);
    } catch { /* Старые настройки необязательны. */ }
    try {
        const saved = JSON.parse(target.getItem(storageKey) || 'null');
        if (saved && typeof saved === 'object') base = normalizeSettings(saved, base);
    } catch { /* Повреждённые настройки заменяются значениями по умолчанию. */ }
    return base;
}

export const settings = reactive<Settings>(readSettings());
export const settingsSaved = ref(0);

watch(settings, () => {
    try {
        localStorage.setItem(storageKey, JSON.stringify(settings));
        settingsSaved.value = Date.now();
    } catch { /* Настройки необязательны. */ }
}, { deep: true });

export function resetSettings() {
    Object.assign(settings, settingsDefaults);
    void settingsSaved.value;
}

export function resetLayoutSettings() {
    settings.left = settingsDefaults.left;
    settings.right = settingsDefaults.right;
    settings.bottom = settingsDefaults.bottom;
    settings.width = settingsDefaults.width;
    settings.inspector = settingsDefaults.inspector;
    settings.height = settingsDefaults.height;
    settings.split = settingsDefaults.split;
}

function rgb(color: string) {
    const value = hex(color, '#0c6b54');
    return [parseInt(value.slice(1, 3), 16), parseInt(value.slice(3, 5), 16), parseInt(value.slice(5, 7), 16)];
}

export function mixHex(first: string, second: string, amount: number) {
    const a = rgb(first);
    const b = rgb(second);
    const t = Math.max(0, Math.min(1, amount));
    return '#' + a.map((channel, index) =>
        Math.round(channel + (b[index] - channel) * t).toString(16).padStart(2, '0')).join('');
}

export function onColor(color: string) {
    const [r, g, b] = rgb(color).map(channel => channel / 255);
    const linear = [r, g, b].map(channel => channel <= .03928 ? channel / 12.92 : ((channel + .055) / 1.055) ** 2.4);
    const luminance = .2126 * linear[0] + .7152 * linear[1] + .0722 * linear[2];
    return luminance > .58 ? '#10201b' : '#ffffff';
}

const lightPalette = {
    bg: '#f2f5f6', panel: '#ffffff', surface: '#f7f9fa', muted: '#5d6d68',
    text: '#182622', border: '#cbd6d3', line: '#d9e1e1', hover: '#e8f0ee', danger: '#b42318',
};
const darkPalette = {
    bg: '#0d1513', panel: '#151f1c', surface: '#111a17', muted: '#96aba3',
    text: '#e4eeea', border: '#34463f', line: '#2a3a35', hover: '#21332d', danger: '#f97066',
};

const systemDark = ref(false);
if (typeof window !== 'undefined' && window.matchMedia) {
    const media = window.matchMedia('(prefers-color-scheme: dark)');
    systemDark.value = media.matches;
    media.addEventListener('change', event => { systemDark.value = event.matches; });
}

export function useAppearance() {
    const resolvedTheme = computed<'light' | 'dark'>(() =>
        settings.theme === 'system' ? (systemDark.value ? 'dark' : 'light') : settings.theme);
    const themeOverrides = computed<GlobalThemeOverrides>(() => {
        const dark = resolvedTheme.value === 'dark';
        const palette = dark ? darkPalette : lightPalette;
        const primary = settings.primary;
        const hover = mixHex(primary, '#000000', .12);
        const pressed = mixHex(primary, '#000000', .24);
        const unit = [26, 32, 37][settings.density];
        const fontSize = settings.fontSize + [0, 1, 3][settings.density];
        return {
            common: {
                primaryColor: primary,
                primaryColorHover: hover,
                primaryColorPressed: pressed,
                primaryColorSuppl: hover,
                borderRadius: settings.radius + 'px',
                borderRadiusSmall: Math.max(2, settings.radius - 1) + 'px',
                fontSize: fontSize + 'px',
                fontSizeMini: Math.max(11, fontSize - 2) + 'px',
                fontSizeSmall: Math.max(12, fontSize - 1) + 'px',
                fontSizeMedium: fontSize + 'px',
                fontSizeLarge: (fontSize + 1) + 'px',
                heightSmall: (unit - 1) + 'px',
                heightMedium: (unit + 2) + 'px',
                heightLarge: (unit + 6) + 'px',
                fontFamily: '"Inter", "Segoe UI Variable Text", "Segoe UI", system-ui, -apple-system, sans-serif',
                bodyColor: palette.bg,
                cardColor: palette.panel,
                modalColor: palette.panel,
                popoverColor: palette.panel,
                tableColor: palette.panel,
                tableHeaderColor: palette.surface,
                inputColor: palette.panel,
                inputColorDisabled: palette.surface,
                borderColor: palette.border,
                dividerColor: palette.line,
                textColorBase: palette.text,
                textColor1: palette.text,
                textColor2: palette.text,
                textColor3: palette.muted,
                placeholderColor: palette.muted,
                hoverColor: palette.hover,
                pressedColor: mixHex(primary, palette.panel, .82),
                scrollbarColor: palette.line,
                scrollbarColorHover: palette.muted,
            },
            Button: {
                textColor: palette.text,
                textColorHover: primary,
                textColorPressed: pressed,
                border: '1px solid ' + palette.border,
                borderHover: '1px solid ' + primary,
                borderPressed: '1px solid ' + pressed,
                color: palette.panel,
                colorHover: palette.hover,
                colorPressed: palette.hover,
            },
            Input: {
                color: palette.panel,
                colorFocus: palette.panel,
                border: '1px solid ' + palette.border,
                borderHover: '1px solid ' + primary,
                borderFocus: '1px solid ' + primary,
                textColor: palette.text,
                placeholderColor: palette.muted,
            },
            Select: {
                peers: {
                    InternalSelection: {
                        color: palette.panel,
                        border: '1px solid ' + palette.border,
                        borderHover: '1px solid ' + primary,
                        borderActive: '1px solid ' + primary,
                        borderFocus: '1px solid ' + primary,
                        textColor: palette.text,
                        placeholderColor: palette.muted,
                    },
                    InternalSelectMenu: {
                        color: palette.panel,
                        optionTextColor: palette.text,
                        optionTextColorActive: primary,
                        optionColorPending: palette.hover,
                    },
                },
            },
            Alert: {
                colorInfo: mixHex(primary, palette.panel, .9),
                borderInfo: mixHex(primary, palette.panel, .65),
                titleTextColorInfo: palette.text,
                contentTextColorInfo: palette.text,
                colorError: dark ? '#2b1a18' : '#fef3f2',
                borderError: dark ? '#6b2a23' : '#fecdca',
                contentTextColorError: palette.text,
                titleTextColorError: palette.text,
                colorWarning: dark ? '#2b2415' : '#fffaeb',
                borderWarning: dark ? '#6b5320' : '#fedf89',
                contentTextColorWarning: palette.text,
                titleTextColorWarning: palette.text,
            },
        };
    });

    watchEffect(() => {
        if (typeof document === 'undefined') return;
        const root = document.documentElement;
        const dark = resolvedTheme.value === 'dark';
        const palette = dark ? darkPalette : lightPalette;
        const primary = settings.primary;
        root.dataset.theme = resolvedTheme.value;
        root.dataset.reducedMotion = String(settings.reducedMotion);
        root.style.setProperty('--primary', primary);
        root.style.setProperty('--primary-hover', mixHex(primary, '#000000', .12));
        root.style.setProperty('--primary-pressed', mixHex(primary, '#000000', .24));
        root.style.setProperty('--primary-soft', mixHex(primary, palette.panel, .86));
        root.style.setProperty('--primary-soft-strong', mixHex(primary, palette.panel, .74));
        root.style.setProperty('--primary-on', onColor(primary));
        root.style.setProperty('--footer-bg', mixHex(primary, '#0b1512', .42));
        root.style.setProperty('--radius', settings.radius + 'px');
        root.style.setProperty('--base-font', settings.fontSize + 'px');
        document.querySelector('meta[name="theme-color"]')?.setAttribute('content', palette.bg);
    });

    return { resolvedTheme, themeOverrides };
}
