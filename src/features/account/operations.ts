import type { Capabilities, Operation, OperationDefinition, OperationState } from '../../api/contract.ts';

export const operationStateLabels: Record<OperationState, string> = {
    queued: 'В очереди',
    running: 'Выполняется',
    succeeded: 'Готово',
    failed: 'Ошибка',
};

export type OperationTagTone = 'default' | 'info' | 'success' | 'error' | 'warning';

export function operationStateTone(state: OperationState): OperationTagTone {
    if (state === 'running') return 'info';
    if (state === 'succeeded') return 'success';
    if (state === 'failed') return 'error';
    return 'default';
}

export function isActiveOperation(operation: Pick<Operation, 'state'>): boolean {
    return operation.state === 'queued' || operation.state === 'running';
}

export function operationBlockedLabel(definition: OperationDefinition): string | null {
    if (definition.available) return null;
    const reason = definition.blockedReason?.trim();
    if (!reason) return 'Недоступно';
    if (reason === 'not_connected') return 'Не подключено';
    return reason;
}

export function canLaunchOperation(
    definition: OperationDefinition,
    capabilities: Capabilities,
    launching = false,
    hasActive = false,
): boolean {
    return capabilities.manageNode && definition.available && !launching && !hasActive;
}
