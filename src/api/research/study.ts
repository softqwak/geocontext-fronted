import type { ObjectStatus, Policy, ResearchQuestion, ResearchStudy } from './types.ts';
import { canSupplement, canUse, canView } from './policy.ts';

export type QuestionStatusKey = 'ready' | 'needs_material' | 'draft' | 'readonly';

export type QuestionStatus = { key: QuestionStatusKey; label: string };

export function questionHasSources(question: ResearchQuestion): boolean {
    return question.materials.length > 0 || (question.statements?.length ?? 0) > 0;
}

export function questionStatus(question: ResearchQuestion): QuestionStatus {
    if (question.status === 'draft' || !question.authors.length) return { key: 'draft', label: 'Черновик' };
    if (!canSupplement(question)) return { key: 'readonly', label: 'Только использование' };
    if (!question.text.trim()) return { key: 'draft', label: 'Черновик' };
    if (!questionHasSources(question)) return { key: 'needs_material', label: 'Нужен материал' };
    return { key: 'ready', label: 'Готов' };
}

export function questionReady(question: ResearchQuestion): boolean {
    if (question.status === 'draft') return false;
    if (!question.text.trim() || !questionHasSources(question)) return false;
    return questionStatus(question).key === 'ready' || questionStatus(question).key === 'readonly';
}

export function readySummary(study: ResearchStudy): string {
    const total = study.questions.length;
    const ready = study.questions.filter(questionReady).length;
    return ready + ' из ' + total + ' готовы';
}

export type ReadinessIssue = {
    id: string;
    label: string;
    field?: string;
    target: { kind: 'title' } | { kind: 'questions' } | { kind: 'question'; questionId: string };
};

export function launchBlockReason(study: ResearchStudy): string {
    if (!canView(study)) return 'Политика запрещает видеть исследование';
    if (!canUse(study)) return 'Политика запрещает использовать исследование в запуске';
    return '';
}

export function readinessIssues(study: ResearchStudy): ReadinessIssue[] {
    const issues: ReadinessIssue[] = [];
    if (!study.title.trim()) {
        issues.push({ id: 'title', label: 'Укажите название', field: 'title', target: { kind: 'title' } });
    }
    if (!study.questions.length) {
        issues.push({ id: 'no-questions', label: 'Добавьте вопрос', field: 'questions', target: { kind: 'questions' } });
        return issues;
    }
    if (study.questions.length > 1) {
        issues.push({
            id: 'single-question',
            label: 'В исследовании должен быть ровно один вопрос: оставьте один',
            field: 'questions',
            target: { kind: 'questions' },
        });
    }
    study.questions.forEach((question, index) => {
        const number = index + 1;
        if (!question.text.trim()) {
            issues.push({
                id: question.id + '-text',
                label: 'Вопрос ' + number + ': заполните текст',
                field: 'questions[' + index + '].text',
                target: { kind: 'question', questionId: question.id },
            });
        }
        if (!questionHasSources(question)) {
            issues.push({
                id: question.id + '-materials',
                label: 'Вопрос ' + number + ': нужен материал',
                field: 'questions[' + index + '].materials',
                target: { kind: 'question', questionId: question.id },
            });
            if (!canSupplement(question)) {
                issues.push({
                    id: question.id + '-readonly-materials',
                    label: 'Вопрос ' + number + ': только использование, материалы недоступны для дополнения',
                    target: { kind: 'question', questionId: question.id },
                });
            }
        }
    });
    return issues;
}

export function issuesFromFieldErrors(fieldErrors: Record<string, string> | undefined, study: ResearchStudy): ReadinessIssue[] {
    if (!fieldErrors) return [];
    const issues: ReadinessIssue[] = [];
    for (const [field, code] of Object.entries(fieldErrors)) {
        if (field === 'title') {
            issues.push({ id: 'server-title', label: 'Сервер: укажите название (' + code + ')', field, target: { kind: 'title' } });
        } else if (field === 'questions') {
            issues.push({
                id: 'server-questions',
                label: code === 'single_question_required'
                    ? 'Сервер: в исследовании должен быть ровно один вопрос'
                    : 'Сервер: добавьте вопрос (' + code + ')',
                field,
                target: { kind: 'questions' },
            });
        } else {
            const match = /^questions\[(\d+)\](?:\.(.+))?$/.exec(field);
            const index = match ? Number(match[1]) : -1;
            const question = index >= 0 ? study.questions[index] : undefined;
            if (question) {
                issues.push({
                    id: 'server-' + field,
                    label: 'Вопрос ' + (index + 1) + ': ' + (code === 'material_required' ? 'нужен материал'
                        : code === 'question_text_required' ? 'заполните текст' : code),
                    field,
                    target: { kind: 'question', questionId: question.id },
                });
            }
        }
    }
    return issues;
}

export function studyEditable(study: ResearchStudy): boolean {
    return study.status === 'draft' || canSupplement(study);
}

export function questionEditable(question: ResearchQuestion): boolean {
    return question.status === 'draft' || canSupplement(question);
}

export function confidencePercent(confidence: number): number {
    return Math.round(Math.max(0, Math.min(1, confidence)) * 100);
}

export function confidenceLabel(confidence: number): string {
    if (confidence >= 0.75) return 'Высокая';
    if (confidence >= 0.45) return 'Средняя';
    return 'Низкая';
}

export function confidenceTone(confidence: number): 'high' | 'medium' | 'low' {
    if (confidence >= 0.75) return 'high';
    if (confidence >= 0.45) return 'medium';
    return 'low';
}
