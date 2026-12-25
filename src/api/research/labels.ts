import { shortDid } from '../../shared/identity.ts';
import type { AgentRef, AnswerStatus, MaterialIndexStatus, MaterialKind, PolicyOriginKind, RunState, SignatureRole, SignatureScheme } from './types.ts';

export const rightLabels: { key: 'view' | 'use' | 'derive' | 'supplement'; label: string; hint: string }[] = [
    { key: 'view', label: 'Видеть', hint: 'Обнаруживать объект и читать содержимое, подписи и политику' },
    { key: 'use', label: 'Использовать', hint: 'Включать в исследование, окружение и запуск' },
    { key: 'derive', label: 'Создавать производные', hint: 'Создавать копии, шаблоны и производные вопросы' },
    { key: 'supplement', label: 'Дополнять', hint: 'Создавать новые версии, менять объект и подписывать вклад' },
];

export const signatureRoleLabels: Record<SignatureRole, string> = {
    author: 'Автор',
    coauthor: 'Соавтор',
    editor: 'Редактор',
};

export const signatureSchemeLabels: Record<SignatureScheme, string> = {
    'did:cybercore': 'did:cybercore (P-256)',
    'session-attested': 'session-attested',
};

export const materialKindLabels: Record<MaterialKind, string> = {
    document: 'Документ',
    geojson: 'GeoJSON',
};

export const indexStatusLabels: Record<MaterialIndexStatus, string> = {
    pending: 'Ожидает',
    queued: 'В очереди',
    ingesting: 'Обработка',
    indexed: 'В индексе',
    error: 'Ошибка',
    excluded: 'Вне индекса',
};

export const runStateLabels: Record<RunState, string> = {
    queued: 'В очереди',
    running: 'В работе',
    succeeded: 'Готово',
    failed: 'Ошибка',
};

export const answerStatusLabels: Record<AnswerStatus, string> = {
    answered: 'Ответ получен',
    partial: 'Частичный ответ',
    insufficient_data: 'Недостаточно данных',
    no_answer: 'Нет ответа',
    failed: 'Ошибка выполнения',
};

export const originLabels: Record<PolicyOriginKind, string> = {
    author_default: 'Политика по умолчанию автора',
    author_explicit: 'Явная политика автора',
    inherited: 'Унаследована',
    derived: 'Производная от исходного объекта',
};

export function agentFromDid(did: string, name?: string): AgentRef {
    return { did, name: name || shortDid(did) };
}

export function agentOf(value: { did: string; name?: string } | AgentRef): AgentRef {
    return { did: value.did, name: value.name || shortDid(value.did) };
}
