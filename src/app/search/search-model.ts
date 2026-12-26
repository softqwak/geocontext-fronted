import type { Material } from '../../api/contract.ts';
import type { Hit } from '../../api/contract.ts';
import type { ResearchStudy } from '../../api/research-model.ts';
import type { IconName } from '../../shared/icons.ts';

export type SearchPageEntry = {
    id: string;
    title: string;
    description: string;
    path: string;
    keywords?: string;
    icon: IconName;
};

export type SearchableCommand = {
    label: string;
    group: string;
    icon?: IconName;
    disabled?: boolean;
    reason?: string;
};

export type SearchResultItem =
    | { kind: 'page'; key: string; title: string; subtitle: string; path: string; icon: IconName }
    | { kind: 'study'; key: string; title: string; subtitle: string; path: string; icon: IconName }
    | { kind: 'material'; key: string; title: string; subtitle: string; path: string; icon: IconName; excerpt?: string }
    | { kind: 'command'; key: string; title: string; subtitle: string; icon: IconName; commandLabel: string; disabled?: boolean; reason?: string };

export type SearchGroup = {
    kind: SearchResultItem['kind'];
    label: string;
    items: SearchResultItem[];
};

export const searchPages: SearchPageEntry[] = [
    { id: 'home', title: 'Главная', description: 'Рабочее пространство и сводка', path: '/', keywords: 'рабочий стол обзор', icon: 'house' },
    { id: 'researches', title: 'Исследования', description: 'Каталог исследований', path: '/research', keywords: 'список работы', icon: 'list' },
    { id: 'library', title: 'Библиотека', description: 'Документы и GeoJSON', path: '/library', keywords: 'материалы файлы источники', icon: 'library' },
    { id: 'explorer', title: 'Проводник', description: 'Дерево исследований и материалов', path: '/explorer', keywords: 'дерево навигация', icon: 'folder-tree' },
    { id: 'properties', title: 'Свойства', description: 'Сведения об объекте', path: '/properties', keywords: 'информация материал исследование', icon: 'info' },
    { id: 'diagnostics', title: 'Диагностика', description: 'Запуски, журнал и ошибки', path: '/diagnostics', keywords: 'журнал ошибки запуски', icon: 'activity' },
    { id: 'account', title: 'Личный кабинет', description: 'Статистика, узел, RAG', path: '/account', keywords: 'профиль агент кабинет', icon: 'user' },
    { id: 'settings', title: 'Настройки', description: 'Оформление и список', path: '/settings', keywords: 'тема цвет шрифт плотность', icon: 'settings' },
];

const materialKinds: Record<string, string> = { document: 'Документ', geojson: 'GeoJSON' };

export function tokenize(query: string) {
    return query.trim().toLowerCase().split(/\s+/).filter(Boolean);
}

function includesAll(haystack: string, tokens: string[]) {
    const text = haystack.toLowerCase();
    return tokens.every(token => text.includes(token));
}

function plural(count: number, one: string, few: string, many: string) {
    const tail = count % 100;
    if (tail >= 11 && tail <= 14) return many;
    const last = count % 10;
    if (last === 1) return one;
    if (last >= 2 && last <= 4) return few;
    return many;
}

export function pageResults(tokens: string[], limit = 8): SearchResultItem[] {
    const pages = tokens.length
        ? searchPages.filter(page => includesAll([page.title, page.description, page.keywords ?? ''].join(' '), tokens))
        : searchPages;
    return pages.slice(0, limit).map(page => ({
        kind: 'page', key: 'page:' + page.id, title: page.title, subtitle: page.description,
        path: page.path, icon: page.icon,
    }));
}

export function studyResults(studies: ResearchStudy[], tokens: string[], limit = 5): SearchResultItem[] {
    if (!tokens.length) return [];
    return studies
        .filter(study => includesAll([
            study.title,
            study.owner.name,
            study.authors.map(author => author.name || author.did).join(' '),
            study.questions.map(question => question.text).join(' '),
            study.questions.flatMap(question => question.materials).map(material => material.name).join(' '),
        ].join(' '), tokens))
        .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))
        .slice(0, limit)
        .map(study => {
            const count = study.questions.length;
            const materials = study.questions.reduce((sum, question) => sum + question.materials.length, 0);
            const question = study.questions.find(item => item.text && includesAll(item.text, tokens))?.text;
            return {
                kind: 'study' as const,
                key: 'study:' + study.id,
                title: study.title || 'Без названия',
                subtitle: question || `${count} ${plural(count, 'вопрос', 'вопроса', 'вопросов')}, ${materials} ${plural(materials, 'материал', 'материала', 'материалов')}`,
                path: '/research/' + study.id,
                icon: 'file-text' as const,
            };
        });
}

function materialResult(material: Material, excerpt?: string): SearchResultItem {
    const kind = materialKinds[material.kind] ?? material.kind;
    return {
        kind: 'material',
        key: 'material:' + material.key.id,
        title: material.name,
        subtitle: `${kind}, редакция ${material.key.version}`,
        path: `/material/${material.key.id}/${material.key.version}`,
        icon: material.kind === 'geojson' ? 'map' : 'file',
        excerpt,
    };
}

export function materialResults(materials: Material[], tokens: string[], hits: Hit[] = [], limit = 5): SearchResultItem[] {
    if (!tokens.length) return [];
    const result: SearchResultItem[] = [];
    const seen = new Set<string>();
    for (const material of materials) {
        if (result.length >= limit) break;
        if (!includesAll([material.name, materialKinds[material.kind] ?? '', material.key.id].join(' '), tokens)) continue;
        seen.add(material.key.id);
        result.push(materialResult(material));
    }
    for (const hit of hits) {
        if (result.length >= limit) break;
        if (seen.has(hit.material.key.id)) {
            const existing = result.find(item => item.key === 'material:' + hit.material.key.id);
            if (existing && existing.kind === 'material') existing.excerpt = hit.excerpt;
            continue;
        }
        seen.add(hit.material.key.id);
        result.push(materialResult(hit.material, hit.excerpt));
    }
    return result;
}

export function commandResults(commands: SearchableCommand[], tokens: string[], limit = 5): SearchResultItem[] {
    if (!tokens.length) return [];
    return commands
        .filter(command => includesAll([command.group, command.label].join(' '), tokens))
        .slice(0, limit)
        .map(command => ({
            kind: 'command' as const,
            key: 'command:' + command.label,
            title: command.label,
            subtitle: `${command.group}${command.disabled && command.reason ? ': ' + command.reason : ''}`,
            icon: command.icon ?? 'command',
            commandLabel: command.label,
            disabled: command.disabled,
            reason: command.reason,
        }));
}

export function searchEverything(query: string, context: {
    studies: ResearchStudy[];
    materials: Material[];
    commands: SearchableCommand[];
    hits?: Hit[];
}): SearchGroup[] {
    const tokens = tokenize(query);
    const groups: SearchGroup[] = [
        { kind: 'page', label: 'Разделы', items: pageResults(tokens) },
        { kind: 'study', label: 'Исследования', items: studyResults(context.studies, tokens) },
        { kind: 'material', label: 'Материалы', items: materialResults(context.materials, tokens, context.hits) },
        { kind: 'command', label: 'Команды', items: commandResults(context.commands, tokens) },
    ];
    return groups.filter(group => group.items.length > 0);
}

export function flattenResults(groups: SearchGroup[]): SearchResultItem[] {
    return groups.flatMap(group => group.items);
}
