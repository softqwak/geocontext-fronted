import type { IconName } from '../../shared/icons.ts';

export type NavItem = {
    id: string;
    label: string;
    path: string;
    icon: IconName;
};

export const primaryNav: NavItem[] = [
    { id: 'home', label: 'Главная', path: '/', icon: 'house' },
    { id: 'researches', label: 'Исследования', path: '/research', icon: 'list' },
    { id: 'library', label: 'Библиотека', path: '/library', icon: 'library' },
    { id: 'account', label: 'Кабинет', path: '/account', icon: 'user' },
];

export const desktopNav: NavItem[] = primaryNav.filter(item => item.id !== 'home' && item.id !== 'account');

export const secondaryNav: NavItem[] = [
    { id: 'explorer', label: 'Проводник', path: '/explorer', icon: 'folder-tree' },
    { id: 'properties', label: 'Свойства', path: '/properties', icon: 'info' },
    { id: 'diagnostics', label: 'Диагностика', path: '/diagnostics', icon: 'activity' },
    { id: 'settings', label: 'Настройки', path: '/settings', icon: 'settings' },
];

export function activeSection(path: string) {
    if (path === '/' || path === '') return 'home';
    if (path === '/account' || path.startsWith('/account/')) return 'account';
    if (path === '/library' || path.startsWith('/library/') || path.startsWith('/material/') || path.startsWith('/document/')) return 'library';
    if (path === '/research' || path.startsWith('/research/') || path.startsWith('/map/') || path.startsWith('/result/') || path.startsWith('/statement/')) return 'researches';
    const secondary = secondaryNav.find(item => path === item.path || path.startsWith(item.path + '/'));
    return secondary?.id ?? '';
}

export function isNavActive(item: NavItem, path: string) {
    return activeSection(path) === item.id;
}

const rootTitles: Record<string, string> = {
    '': 'Главная',
    research: 'Исследования',
    library: 'Библиотека',
    material: 'Материал',
    document: 'Документ',
    map: 'Карта',
    result: 'Результат',
    statement: 'Утверждение',
    reports: 'Результат',
    account: 'Личный кабинет',
    settings: 'Настройки',
    explorer: 'Проводник',
    properties: 'Свойства',
    diagnostics: 'Диагностика',
};

export function sectionTitle(path: string) {
    const clean = path.split(/[?#]/)[0] ?? '';
    const root = clean.split('/').filter(Boolean)[0] ?? '';
    return rootTitles[root] ?? 'Геоконтекст';
}

