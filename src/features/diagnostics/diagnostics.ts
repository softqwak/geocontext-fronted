export type DiagnosticsTab = 'Запуски' | 'Журнал' | 'Ошибки';

export const diagnosticsTabs: DiagnosticsTab[] = ['Запуски', 'Журнал', 'Ошибки'];

export type LogEntry = {
    date: string;
    text: string;
    failed: boolean;
    path?: string;
    label?: string;
};

export function isDiagnosticsTab(value: unknown): value is DiagnosticsTab {
    return typeof value === 'string' && diagnosticsTabs.includes(value as DiagnosticsTab);
}
