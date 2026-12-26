import type {
    ActivityDay, CostEstimate, PersonalStats, StatsError, StatsPeriod, StatsPeriodKind, VersionRef,
} from '../../api/contract.ts';

export const statsPeriods: { value: StatsPeriodKind; label: string }[] = [
    { value: '7d', label: '7 дней' },
    { value: '30d', label: '30 дней' },
    { value: 'all', label: 'Всё время' },
];

export const AUTO_REFRESH_MS = 60_000;

export function periodLabel(kind: StatsPeriodKind): string {
    return statsPeriods.find(item => item.value === kind)?.label ?? kind;
}

export function shouldAutoRefresh(active: boolean, documentVisible: boolean): boolean {
    return active && documentVisible;
}

export function defaultTimezone(): string {
    try {
        return Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC';
    } catch {
        return 'UTC';
    }
}

export type StatsViewState = 'loading' | 'error' | 'empty' | 'ready';

export function statsViewState(input: {
    loading?: boolean;
    error?: string;
    stats?: PersonalStats | null;
}): StatsViewState {
    if (input.stats) return statsIsEmpty(input.stats) ? 'empty' : 'ready';
    if (input.error) return 'error';
    return 'loading';
}

function formatWithTimezone(iso: string, timeZone: string | undefined, options: Intl.DateTimeFormatOptions): string {
    const date = new Date(iso);
    if (!Number.isFinite(date.getTime())) return iso;
    try {
        return new Intl.DateTimeFormat('ru-RU', { ...options, timeZone: timeZone || undefined }).format(date);
    } catch {
        return new Intl.DateTimeFormat('ru-RU', options).format(date);
    }
}

export function formatDateTime(iso: string, timeZone?: string): string {
    return formatWithTimezone(iso, timeZone, { dateStyle: 'medium', timeStyle: 'short' });
}

export function formatDate(iso: string, timeZone?: string): string {
    return formatWithTimezone(iso, timeZone, { dateStyle: 'medium' });
}

export function periodRangeLabel(period: StatsPeriod): string {
    const to = formatDateTime(period.to, period.timezone);
    if (period.kind === 'all' || period.from === null) return 'За всё время, по ' + to;
    return formatDateTime(period.from, period.timezone) + ' - ' + to;
}

export function shortDay(date: string): string {
    const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(date);
    if (!match) return date;
    return match[3] + '.' + match[2];
}

export function calendarDate(date: string): string {
    const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(date);
    if (!match) return date;
    return match[3] + '.' + match[2] + '.' + match[1];
}

export function formatCount(value: number): string {
    if (!Number.isFinite(value) || value < 0) return '0';
    return new Intl.NumberFormat('ru-RU').format(value);
}

export function formatBytes(bytes: number): string {
    if (!Number.isFinite(bytes) || bytes <= 0) return '0 Б';
    const units = ['Б', 'КБ', 'МБ', 'ГБ', 'ТБ'];
    let value = bytes;
    let unit = 0;
    while (value >= 1024 && unit < units.length - 1) {
        value /= 1024;
        unit++;
    }
    const formatted = new Intl.NumberFormat('ru-RU', {
        maximumFractionDigits: unit === 0 ? 0 : 1,
    }).format(value);
    return formatted + ' ' + units[unit];
}

export function formatMoney(cost: CostEstimate): string {
    const amount = new Intl.NumberFormat('ru-RU', {
        maximumFractionDigits: 4,
        minimumFractionDigits: 0,
    }).format(cost.amount);
    return amount + ' ' + cost.currency;
}

export function tariffPeriodLabel(period: string): string {
    const normalized = period.trim().toLowerCase();
    const labels: Record<string, string> = {
        hour: 'час', hourly: 'час',
        day: 'день', daily: 'день',
        month: 'месяц', monthly: 'месяц',
        year: 'год', yearly: 'год',
        request: 'запрос', requests: 'запрос',
    };
    return labels[normalized] ?? period;
}

export function costCaption(cost: CostEstimate | null): string {
    if (!cost) return 'Сервер не вернул оценку стоимости';
    return 'оценка, тарифный период: ' + tariffPeriodLabel(cost.tariffPeriod);
}

export function costLabel(cost: CostEstimate | null): string {
    if (!cost) return 'Оценка недоступна';
    return formatMoney(cost) + ', ' + costCaption(cost);
}

export function errorKindLabel(kind: StatsError['kind']): string {
    return kind === 'run' ? 'Запуск' : 'Индексация';
}

export type AttentionTarget =
    | { kind: 'material'; ref: VersionRef; label: string }
    | { kind: 'research'; id: string; runId: string | null; label: string };

export function attentionTarget(error: StatsError): AttentionTarget | null {
    if (error.kind === 'indexing' && error.material) {
        return { kind: 'material', ref: error.material, label: 'Открыть материал в библиотеке' };
    }
    if (error.researchId) {
        return {
            kind: 'research', id: error.researchId, runId: error.runId,
            label: error.runId ? 'Открыть исследование и историю запусков' : 'Открыть исследование',
        };
    }
    if (error.material) {
        return { kind: 'material', ref: error.material, label: 'Открыть материал в библиотеке' };
    }
    return null;
}

export function activityHasData(activity: ActivityDay[]): boolean {
    return activity.some(day => day.studies > 0 || day.recordBytes > 0 || day.files > 0 || day.fileBytes > 0
        || day.runsSucceeded > 0 || day.runsFailed > 0 || day.reports > 0 || day.llmRequests > 0
        || day.inputTokens > 0 || day.outputTokens > 0);
}

export function statsHasActivity(stats: PersonalStats): boolean {
    return stats.studies.created > 0 || stats.studies.recordBytes > 0
        || stats.files.uploaded > 0 || stats.files.bytes > 0
        || stats.runs.total > 0 || stats.reports.completed > 0
        || stats.llm.requests > 0 || stats.llm.inputTokens > 0 || stats.llm.outputTokens > 0
        || activityHasData(stats.activity);
}

export function statsIsEmpty(stats: PersonalStats): boolean {
    return !statsHasActivity(stats) && stats.errors.length === 0;
}

export function activityIsEmpty(stats: PersonalStats): boolean {
    return !activityHasData(stats.activity);
}

export type ChartSeries = {
    name: string;
    type: 'bar' | 'line';
    data: number[];
};

export type ChartData = {
    categories: string[];
    series: ChartSeries[];
};

export function activityChartData(activity: ActivityDay[]): ChartData {
    return {
        categories: activity.map(day => shortDay(day.date)),
        series: [
            { name: 'Исследования', type: 'bar', data: activity.map(day => day.studies) },
            { name: 'Файлы', type: 'bar', data: activity.map(day => day.files) },
            { name: 'Результаты', type: 'bar', data: activity.map(day => day.reports) },
            { name: 'Успешные запуски', type: 'line', data: activity.map(day => day.runsSucceeded) },
            { name: 'Неуспешные запуски', type: 'line', data: activity.map(day => day.runsFailed) },
        ],
    };
}

export function tokenChartData(activity: ActivityDay[]): ChartData {
    return {
        categories: activity.map(day => shortDay(day.date)),
        series: [
            { name: 'Входные токены', type: 'bar', data: activity.map(day => day.inputTokens) },
            { name: 'Выходные токены', type: 'bar', data: activity.map(day => day.outputTokens) },
            { name: 'Запросы к LLM', type: 'line', data: activity.map(day => day.llmRequests) },
        ],
    };
}
