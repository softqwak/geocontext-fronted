import { computed, reactive, ref, watch, watchEffect } from 'vue';
import type { GlobalThemeOverrides } from 'naive-ui';

export type ThemeMode = 'light' | 'dark' | 'system';
export type ListView = 'auto' | 'table' | 'cards';

export type Settings = {
    theme: ThemeMode;
    primary: string;
    density: 0 | 1 | 2;
    fontSize: number;
    radius: number;
    reducedMotion: boolean;
    listView: ListView;
    defaultSort: string;
    sortDescending: boolean;
    autosaveDelay: number;
};

export const colorPresets = [
    { id: 'github-blue', label: 'Синий', value: '#0969da' },
    { id: 'green', label: 'Зелёный', value: '#1f883d' },
    { id: 'teal', label: 'Бирюзовый', value: '#1b7c83' },
    { id: 'indigo', label: 'Индиго', value: '#6639ba' },
    { id: 'violet', label: 'Фиолетовый', value: '#8250df' },
    { id: 'amber', label: 'Янтарный', value: '#bc4c00' },
    { id: 'rose', label: 'Розовый', value: '#bf3989' },
    { id: 'graphite', label: 'Графитовый', value: '#6e7781' },
] as const;

export const sortOptions = ['Изменено', 'Название', 'Статус', 'Мат.', 'Вер.'] as const;

export const settingsDefaults: Settings = {
    theme: 'system',
    primary: '#0969da',
    density: 0,
    fontSize: 14,
    radius: 6,
    reducedMotion: false,
    listView: 'auto',
    defaultSort: 'Изменено',
    sortDescending: true,
    autosaveDelay: 400,
};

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
    const sort = typeof source.defaultSort === 'string' && sortOptions.includes(source.defaultSort as typeof sortOptions[number])
        ? source.defaultSort : base.defaultSort;
    return {
        theme,
        primary: hex(source.primary, base.primary),
        density,
        fontSize: integer(source.fontSize, 11, 18, base.fontSize),
        radius: integer(source.radius, 0, 10, base.radius),
        reducedMotion: flag(source.reducedMotion, base.reducedMotion),
        listView,
        defaultSort: sort,
        sortDescending: flag(source.sortDescending, base.sortDescending),
        autosaveDelay: integer(source.autosaveDelay, 150, 1500, base.autosaveDelay),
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
        if (saved && typeof saved === 'object') {
            const legacyDefaults = saved as Record<string, unknown>;
            const legacyPrimary = typeof legacyDefaults.primary === 'string'
                ? legacyDefaults.primary.toLowerCase() : '';
            if (['#0c6b54', '#2563eb', '#4f46e5', '#7c3aed'].includes(legacyPrimary)) {
                legacyDefaults.primary = settingsDefaults.primary;
            }
            if (legacyDefaults.primary === settingsDefaults.primary
                && legacyDefaults.fontSize === 13 && legacyDefaults.radius === 4) {
                legacyDefaults.fontSize = settingsDefaults.fontSize;
                legacyDefaults.radius = settingsDefaults.radius;
            }
            base = normalizeSettings(saved, base);
        }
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

function rgb(color: string) {
    const value = hex(color, '#0969da');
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
    bg: '#f6f8fa', panel: '#ffffff', surface: '#f6f8fa', muted: '#59636e',
    text: '#1f2328', border: '#d0d7de', line: '#d0d7de', hover: '#f3f4f6', danger: '#cf222e',
};
const darkPalette = {
    bg: '#0d1117', panel: '#161b22', surface: '#0d1117', muted: '#8d96a0',
    text: '#e6edf3', border: '#30363d', line: '#30363d', hover: '#21262d', danger: '#f85149',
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
                fontFamily: '-apple-system, BlinkMacSystemFont, "Segoe UI", "Noto Sans", Helvetica, Arial, sans-serif, "Apple Color Emoji", "Segoe UI Emoji"',
                bodyColor: palette.bg,
                cardColor: palette.panel,
                modalColor: palette.panel,
                popoverColor: palette.panel,
                tableColor: palette.panel,
                tableHeaderColor: palette.surface,
                inputColor: dark ? palette.surface : palette.panel,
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
                textColorHover: palette.text,
                textColorPressed: palette.text,
                border: '1px solid ' + palette.border,
                borderHover: '1px solid ' + palette.muted,
                borderPressed: '1px solid ' + palette.muted,
                color: palette.surface,
                colorHover: palette.hover,
                colorPressed: palette.hover,
                colorPrimary: dark ? '#f0f6fc' : '#1f2328',
                colorHoverPrimary: dark ? '#ffffff' : '#32383f',
                colorPressedPrimary: dark ? '#e6edf3' : '#0d1117',
                colorFocusPrimary: dark ? '#ffffff' : '#32383f',
                colorDisabledPrimary: dark ? '#f0f6fc' : '#1f2328',
                borderPrimary: '1px solid ' + (dark ? '#f0f6fc' : '#1f2328'),
                borderHoverPrimary: '1px solid ' + (dark ? '#ffffff' : '#32383f'),
                borderPressedPrimary: '1px solid ' + (dark ? '#e6edf3' : '#0d1117'),
                borderFocusPrimary: '1px solid ' + (dark ? '#ffffff' : '#32383f'),
                borderDisabledPrimary: '1px solid ' + (dark ? '#f0f6fc' : '#1f2328'),
                textColorPrimary: dark ? '#0d1117' : '#ffffff',
                textColorHoverPrimary: dark ? '#0d1117' : '#ffffff',
                textColorPressedPrimary: dark ? '#0d1117' : '#ffffff',
                textColorFocusPrimary: dark ? '#0d1117' : '#ffffff',
                textColorTextPrimary: dark ? '#e6edf3' : '#1f2328',
                textColorTextHoverPrimary: dark ? '#ffffff' : '#32383f',
                textColorTextPressedPrimary: dark ? '#e6edf3' : '#0d1117',
                textColorTextFocusPrimary: dark ? '#ffffff' : '#32383f',
            },
            Input: {
                color: dark ? palette.surface : palette.panel,
                colorFocus: dark ? palette.surface : palette.panel,
                border: '1px solid ' + palette.border,
                borderHover: '1px solid ' + primary,
                borderFocus: '1px solid ' + primary,
                textColor: palette.text,
                placeholderColor: palette.muted,
            },
            Select: {
                peers: {
                    InternalSelection: {
                        color: dark ? palette.surface : palette.panel,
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
                colorInfo: dark ? '#121d2f' : '#ddf4ff',
                borderInfo: dark ? '#1f6feb66' : '#54aeff66',
                titleTextColorInfo: palette.text,
                contentTextColorInfo: palette.text,
                colorError: dark ? '#2d1215' : '#ffebe9',
                borderError: dark ? '#6e2a2a' : '#ffcecb',
                contentTextColorError: palette.text,
                titleTextColorError: palette.text,
                colorWarning: dark ? '#2e2a1a' : '#fff8c5',
                borderWarning: dark ? '#6b5522' : '#d4a72c66',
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
        root.style.setProperty('--radius', settings.radius + 'px');
        root.style.setProperty('--base-font', settings.fontSize + 'px');
        document.querySelector('meta[name="theme-color"]')?.setAttribute('content', palette.bg);
    });

    return { resolvedTheme, themeOverrides };
}
