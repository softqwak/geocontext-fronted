import { ref, shallowRef } from 'vue';
import { ApiError, isRouteUnavailable } from '../../api/api.ts';
import {
    cloneStudy,
    type ReadinessIssue, type ResearchApi, type ResearchStudy, type StudyInput, type StudySnapshot,
} from '../../api/research-model.ts';

export type ResearchDraftEvents = {
    onExpired?: () => void;
    onSaved?: (id: string, clean: boolean) => void;
    onRefresh?: () => void;
};

export function meaningfulStudy(study: ResearchStudy): boolean {
    return !!study.title.trim() || study.questions.some(question =>
        !!question.text.trim() || question.materials.length > 0 || question.authors.length > 0
        || question.origin !== undefined);
}

export function buildStudyInput(study: ResearchStudy): StudyInput {
    const copy = cloneStudy(study);
    return {
        id: copy.id,
        version: copy.version,
        title: copy.title,
        questions: copy.questions,
        policy: copy.policy,
        extraFields: copy.extraFields,
        favorite: copy.favorite,
        archived: copy.archived,
    };
}

function canonical(value: unknown): unknown {
    if (Array.isArray(value)) return value.map(canonical);
    if (value && typeof value === 'object') {
        const source = value as Record<string, unknown>;
        return Object.fromEntries(Object.keys(source).sort().map(key => [key, canonical(source[key])]));
    }
    return value;
}

function sameJson(first: unknown, second: unknown): boolean {
    return JSON.stringify(canonical(first)) === JSON.stringify(canonical(second));
}

function samePermissions(first: ResearchStudy['policy'], second: ResearchStudy['policy']): boolean {
    return first.fixed === second.fixed && sameJson(first.permissions, second.permissions);
}

function refs(value: readonly { id: string; version: string | number }[] | undefined) {
    return (value ?? []).map(item => ({ id: item.id, version: item.version }));
}

export function sameStudyContent(input: StudyInput, study: ResearchStudy): boolean {
    if (input.id !== study.id || input.title !== study.title) return false;
    if (!sameJson(input.extraFields ?? {}, study.extraFields ?? {})) return false;
    if (!samePermissions(input.policy, study.policy)) return false;
    if ((input.favorite ?? study.favorite) !== study.favorite) return false;
    if ((input.archived ?? study.archived) !== study.archived) return false;
    if (input.questions.length !== study.questions.length) return false;
    for (let index = 0; index < input.questions.length; index++) {
        const local = input.questions[index];
        const saved = study.questions[index];
        if (!saved || local.id !== saved.id || local.text !== saved.text) return false;
        if (!samePermissions(local.policy, saved.policy)) return false;
        if (!sameJson(refs(local.materials), refs(saved.materials))) return false;
        if (!sameJson(refs(local.statements), refs(saved.statements))) return false;
    }
    return true;
}

// Повтор после потери ответа: если сервер уже применил эту же правку, не создаём новую версию.
export async function saveStudySnapshot(
    api: ResearchApi,
    input: StudyInput,
    etag: string,
): Promise<{ snapshot: StudySnapshot; recovered: boolean }> {
    try {
        return { snapshot: await api.save(input.id, input, etag), recovered: false };
    } catch (error) {
        if (!(error instanceof ApiError) || error.status !== 412) throw error;
        let latest: StudySnapshot;
        try {
            latest = await api.get(input.id);
        } catch (caught) {
            if (caught instanceof ApiError && caught.status === 401) throw caught;
            throw error;
        }
        if (sameStudyContent(input, latest.data)) return { snapshot: latest, recovered: true };
        throw error;
    }
}

function researchErrorMessage(error: unknown, fallback: string) {
    if (isRouteUnavailable(error)) return 'Сервис новой модели исследования ещё не подключён.';
    if (error instanceof ApiError && error.status === 403) return 'Политика запрещает это действие.';
    if (error instanceof ApiError && error.status === 412) return 'Исследование изменилось в другой вкладке. Введённые данные остались на странице.';
    if (error instanceof ApiError && error.status === 409) return 'Состояние изменилось. Обновите данные и повторите.';
    if (error instanceof ApiError && error.status === 422) return 'Проверьте данные: часть изменений не прошла проверку.';
    return fallback;
}

export function createResearchDraft(api: ResearchApi, events: ResearchDraftEvents = {}) {
    const study = ref<ResearchStudy>();
    const baseSnapshot = shallowRef<ResearchStudy>();
    const etag = ref('');
    const dirty = ref(false);
    const saving = ref(false);
    const saveError = ref('');
    const conflict = ref(false);
    const serverIssues = ref<ReadinessIssue[]>([]);

    let revision = 0;
    let disposed = false;
    let savingPromise: Promise<boolean> | undefined;

    function applyServerMeta(server: ResearchStudy, payload: StudyInput) {
        const local = study.value;
        if (!local) return;
        local.version = server.version;
        local.status = server.status;
        local.authors = server.authors;
        local.signatures = server.signatures;
        local.editorDid = server.editorDid;
        local.policy = server.policy;
        local.rights = server.rights;
        local.updatedAt = server.updatedAt;
        local.latestSuccessfulRunId = server.latestSuccessfulRunId;
        local.owner = server.owner;
        local.owned = server.owned;
        local.etag = server.etag;
        const byId = new Map(server.questions.map(question => [question.id, question]));
        for (const question of local.questions) {
            const saved = byId.get(question.id);
            if (!saved) continue;
            question.version = saved.version;
            question.status = saved.status;
            question.authors = saved.authors;
            question.signatures = saved.signatures;
            question.editorDid = saved.editorDid;
            question.etag = saved.etag;
            const payloadQuestion = payload.questions.find(item => item.id === question.id);
            if (question.status !== 'draft'
                && (!payloadQuestion || JSON.stringify(question.policy.permissions) === JSON.stringify(payloadQuestion.policy.permissions))) {
                question.policy = saved.policy;
                question.rights = saved.rights;
            }
        }
    }

    function beginLoad() {
        saveError.value = '';
        conflict.value = false;
        dirty.value = false;
        revision++;
    }

    function applySnapshot(snapshot: StudySnapshot) {
        etag.value = snapshot.etag;
        baseSnapshot.value = cloneStudy(snapshot.data);
        study.value = cloneStudy(snapshot.data);
        dirty.value = false;
        saveError.value = '';
        conflict.value = false;
        serverIssues.value = [];
        revision++;
    }

    function markChanged() {
        revision++;
        dirty.value = true;
        serverIssues.value = [];
    }

    function discard(): boolean {
        if (saving.value || !baseSnapshot.value) return false;
        study.value = cloneStudy(baseSnapshot.value);
        dirty.value = false;
        saveError.value = '';
        conflict.value = false;
        serverIssues.value = [];
        revision++;
        return true;
    }

    async function doSave(): Promise<boolean> {
        const current = study.value;
        if (!current || saving.value || disposed) return false;
        if (!dirty.value) return true;
        if (current.status === 'draft' && !meaningfulStudy(current)) {
            dirty.value = false;
            return true;
        }
        saveError.value = '';
        conflict.value = false;
        const currentRevision = revision;
        const payload = buildStudyInput(current);
        saving.value = true;
        try {
            const { snapshot } = await saveStudySnapshot(api, payload, etag.value);
            if (disposed) return false;
            etag.value = snapshot.etag;
            baseSnapshot.value = cloneStudy(snapshot.data);
            if (revision === currentRevision) {
                study.value = cloneStudy(snapshot.data);
                dirty.value = false;
                serverIssues.value = [];
            } else {
                applyServerMeta(snapshot.data, payload);
                dirty.value = true;
            }
            saveError.value = '';
            conflict.value = false;
            const clean = !dirty.value;
            events.onSaved?.(payload.id, clean);
            events.onRefresh?.();
            return true;
        } catch (error) {
            if (disposed) return false;
            if (error instanceof ApiError && error.status === 401) {
                events.onExpired?.();
                return false;
            }
            conflict.value = error instanceof ApiError && error.status === 412;
            saveError.value = conflict.value
                ? 'Исследование изменилось в другой вкладке. Введённые данные остались на странице.'
                : researchErrorMessage(error, 'Не удалось сохранить исследование. Введённые данные остались на странице.');
            return false;
        } finally {
            if (!disposed) saving.value = false;
        }
    }

    function save(): Promise<boolean> {
        if (savingPromise) return savingPromise;
        savingPromise = doSave().finally(() => {
            savingPromise = undefined;
        });
        return savingPromise;
    }

    function dispose() {
        disposed = true;
    }

    return {
        study, etag, dirty, saving, saveError, conflict, serverIssues,
        beginLoad, applySnapshot, markChanged, discard, save, dispose,
    };
}
