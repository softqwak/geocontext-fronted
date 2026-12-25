import type { AgentRef, StatementFreshnessReason, StatementMaterialRef, StatementResultSource } from '../../api/research-model.ts';
import type { MapLayer } from '../map/GeoMapView.vue';
import type { Shape } from '../map/geo.ts';

export type EvidenceGeoState = { status: 'loading' | 'loaded' | 'empty' | 'error'; shapes: Shape[] };

export function evidenceGeoKey(item: StatementMaterialRef) {
    return item.material.id + ':' + item.material.version;
}

export function evidenceMapLayers(item: StatementMaterialRef, geoState: Record<string, EvidenceGeoState>): MapLayer[] {
    const state = geoState[evidenceGeoKey(item)];
    if (!state || state.status !== 'loaded') return [];
    return [{
        id: 'evidence:' + evidenceGeoKey(item),
        title: item.title + ', ред. ' + item.material.version,
        shapes: state.shapes,
    }];
}

export function sourceHasGeo(source: StatementResultSource) {
    return source.evidence.some(item => item.kind === 'geojson');
}

export function uniqueEditions(source: StatementResultSource) {
    return new Set(source.evidence.map(item => item.material.id + ':' + item.material.version)).size;
}

export function verificationNotes(source: StatementResultSource) {
    const notes: string[] = [];
    if (!source.answer.trim()) notes.push('Содержательный ответ не получен: проверьте основание или пересоберите запуск.');
    if (!source.evidence.length) notes.push('Нет подтверждающих фрагментов: вывод нельзя проверить по источникам.');
    if (source.status === 'partial') notes.push('Ответ неполный: часть вопроса осталась без подтверждения.');
    if (source.status === 'insufficient_data') notes.push('Недостаточно данных для вывода: просмотрите доступные материалы и пробелы.');
    if (source.status === 'no_answer' || source.status === 'failed') notes.push('Запуск не дал пригодного ответа: основание нужно проверить вручную.');
    if (confidenceTone(source.confidence) === 'low') notes.push('Низкая уверенность: процент не заменяет проверку выдержек и редакций.');
    return notes;
}

export function sourceAgent(source: StatementResultSource): AgentRef {
    return source.run.executor ?? source.result.executor;
}

export function messageRoleLabel(role: string) {
    if (role === 'system') return 'Системный промпт';
    if (role === 'user') return 'Запрос пользователя';
    if (role === 'assistant') return 'Ответ модели';
    return role || 'Сообщение';
}

export function modelTotalTokens(model: NonNullable<StatementResultSource['model']>) {
    return model.usage.totalTokens || model.usage.promptTokens + model.usage.completionTokens;
}

export function modelLatency(model: NonNullable<StatementResultSource['model']>) {
    const value = model.latencyMs?.total;
    if (typeof value !== 'number') return '';
    return value >= 1000 ? (value / 1000).toFixed(1).replace('.', ',') + ' с' : value + ' мс';
}

export function outdatedReasonKey(reason: StatementFreshnessReason, index: number) {
    return reason.code + ':' + reason.research.id + ':' + index;
}

function confidenceTone(confidence: number): 'high' | 'medium' | 'low' {
    if (confidence >= 0.75) return 'high';
    if (confidence >= 0.45) return 'medium';
    return 'low';
}
