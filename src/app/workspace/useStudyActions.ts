import { ref } from 'vue';
import type { Router } from 'vue-router';
import { ApiError } from '../../api/api.ts';
import {
    canDerive, cloneStudy,
    type ResearchApi, type ResearchStudy, type StudyInput,
} from '../../api/research-model.ts';

export function useStudyActions(options: {
    researchApi: ResearchApi;
    router: Router;
    reload: () => Promise<void>;
    record: (text: string, error?: boolean) => void;
    onExpired: () => void;
    openEditor: (id: string, section?: string) => Promise<void>;
}) {
    const { researchApi, router, reload, record, onExpired, openEditor } = options;
    const renameTarget = ref<ResearchStudy>();
    const renameText = ref('');
    const deleteTarget = ref<ResearchStudy>();

    async function perform(study: ResearchStudy, cmd: string) {
        const id = study.id;
        try {
            if (cmd === 'Карта') { await router.push('/map/' + id); return; }
            if (cmd === 'Результат' || cmd === 'Утверждение' || cmd === 'Отчёт' || cmd === 'Экспорт') {
                if (study.latestSuccessfulRunId) await router.push('/result/' + id + '/' + study.latestSuccessfulRunId);
                return;
            }
            if (cmd === 'Открыть') { await openEditor(id); return; }
            if (cmd === 'Материалы' || cmd === 'Материалы исследования') { await openEditor(id, 'materials'); return; }
            if (cmd === 'История запусков') { await openEditor(id, 'history'); return; }
            if (cmd === 'Свойства') {
                await router.push({ name: 'properties', query: { study: id } });
                return;
            }
            if (cmd === 'Дублировать') {
                if (study.status === 'draft' || !canDerive(study)) return;
                const copy = await researchApi.create({ kind: 'copy', id, version: study.version });
                await reload();
                await router.push('/research/' + copy.data.id);
                return;
            }
            if (cmd === 'Переименовать') {
                renameTarget.value = study;
                renameText.value = study.title;
                return;
            }
            if (cmd === 'В избранное' || cmd === 'Из избранного') {
                const latest = await researchApi.get(id);
                await researchApi.setFavorite(id, !study.favorite, latest.etag);
                await reload();
                return;
            }
            if (cmd === 'В архив' || cmd === 'Восстановить') {
                const latest = await researchApi.get(id);
                await researchApi.setArchived(id, !study.archived, latest.etag);
                await reload();
                return;
            }
            if (cmd === 'Удалить') {
                deleteTarget.value = study;
            }
        } catch (error) {
            if (error instanceof ApiError && error.status === 401) onExpired();
            else record('Не удалось выполнить действие с исследованием.', true);
        }
    }

    function action(study: ResearchStudy, cmd: string) {
        void perform(study, cmd);
    }

    async function confirmRename() {
        const target = renameTarget.value;
        renameTarget.value = undefined;
        if (!target) return;
        const title = renameText.value.trim();
        if (!title || title === target.title) return;
        try {
            const latest = await researchApi.get(target.id);
            const data = cloneStudy(latest.data);
            data.title = title;
            const input: StudyInput = {
                id: data.id, version: data.version, title: data.title, questions: data.questions,
                policy: data.policy, extraFields: data.extraFields,
                favorite: data.favorite, archived: data.archived,
            };
            await researchApi.save(target.id, input, latest.etag);
            await reload();
        } catch (error) {
            if (error instanceof ApiError && error.status === 401) onExpired();
            else record('Не удалось переименовать исследование.', true);
        }
    }

    async function confirmDeleteStudy() {
        const target = deleteTarget.value;
        deleteTarget.value = undefined;
        if (!target) return;
        try {
            const latest = await researchApi.get(target.id);
            await researchApi.remove(target.id, latest.etag);
            await reload();
        } catch (error) {
            if (error instanceof ApiError && error.status === 401) onExpired();
            else record('Не удалось удалить исследование.', true);
        }
    }

    return {
        renameTarget, renameText, deleteTarget,
        perform, action, confirmRename, confirmDeleteStudy,
    };
}
