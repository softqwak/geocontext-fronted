import { ref, type Ref } from 'vue';
import { ApiError } from '../../api/api.ts';
import {
    issuesFromFieldErrors, runStateLabels, unfinishedRun,
    type DivergenceView, type ReadinessIssue, type ResearchApi, type ResearchReport, type ResearchRun,
    type ResearchStudy, type StartRunOptions,
} from '../../api/research-model.ts';

export function useEditorRuns(options: {
    api: ResearchApi;
    studyId: () => string | undefined;
    study: Ref<ResearchStudy | undefined>;
    dirty: Ref<boolean>;
    saveError: Ref<string>;
    serverIssues: Ref<ReadinessIssue[]>;
    divergence: Ref<DivergenceView | null>;
    isDisposed: () => boolean;
    getLoadNumber: () => number;
    onExpired: () => void;
    onRefresh: () => void;
    onEvent: (text: string, error: boolean) => void;
    showNotice: (text: string, error?: boolean) => void;
    messageFor: (error: unknown, fallback: string) => string;
}) {
    const {
        api, studyId, study, dirty, saveError, serverIssues, divergence, isDisposed, getLoadNumber,
        onExpired, onRefresh, onEvent, showNotice, messageFor,
    } = options;

    const history = ref<ResearchRun[]>([]);
    const reports = ref<ResearchReport[]>([]);
    const runsLoading = ref(false);
    const runsError = ref('');
    const activeRun = ref<ResearchRun>();
    const starting = ref(false);

    let pollTimer: ReturnType<typeof setTimeout>;
    let pollToken = 0;

    async function loadRuns(seq?: number) {
        if (!studyId()) return;
        runsLoading.value = true;
        runsError.value = '';
        try {
            const [list, reportList, divergenceResult] = await Promise.all([
                api.runs(String(studyId())),
                api.reportsFor(String(studyId())).catch(() => [] as ResearchReport[]),
                api.divergence(String(studyId())).catch(() => null),
            ]);
            if ((seq !== undefined && seq !== getLoadNumber()) || isDisposed()) return;
            history.value = list;
            reports.value = reportList;
            divergence.value = divergenceResult;
            const unfinished = list.find(run => unfinishedRun(run));
            if (unfinished) {
                activeRun.value = unfinished;
                schedulePoll(unfinished);
            } else if (activeRun.value && !list.some(run => run.id === activeRun.value?.id)) {
                activeRun.value = undefined;
            }
        } catch (error) {
            if ((seq !== undefined && seq !== getLoadNumber()) || isDisposed()) return;
            if (error instanceof ApiError && error.status === 401) onExpired();
            else runsError.value = messageFor(error, 'Не удалось получить историю запусков.');
        } finally {
            if (seq === undefined || seq === getLoadNumber()) runsLoading.value = false;
        }
    }

    function schedulePoll(run: ResearchRun) {
        clearTimeout(pollTimer);
        const token = ++pollToken;
        const ref = { id: run.id, version: run.version };
        pollTimer = setTimeout(async () => {
            if (isDisposed() || token !== pollToken) return;
            try {
                const next = await api.runStatus(ref);
                if (isDisposed() || token !== pollToken) return;
                await trackRun(next);
            } catch (error) {
                if (isDisposed() || token !== pollToken) return;
                if (error instanceof ApiError && error.status === 401) onExpired();
                else onEvent('Не удалось получить состояние запуска.', true);
            }
        }, 650);
    }

    async function trackRun(run: ResearchRun) {
        activeRun.value = run;
        const index = history.value.findIndex(item => item.id === run.id);
        if (index >= 0) history.value.splice(index, 1, run);
        else history.value.unshift(run);
        if (unfinishedRun(run)) {
            schedulePoll(run);
            return;
        }
        pollToken++;
        clearTimeout(pollTimer);
        if (run.state === 'succeeded') {
            activeRun.value = undefined;
            onEvent(runStateLabels[run.state], false);
            if (study.value) study.value.latestSuccessfulRunId = run.id;
            await loadRuns();
            onRefresh();
        } else {
            onEvent(runStateLabels[run.state], true);
        }
    }

    async function startRun(runOptions: StartRunOptions = {}) {
        if (!study.value || starting.value) return;
        if (dirty.value) {
            showNotice('Сохраните исследование перед запуском.', true);
            return;
        }
        if (saveError.value) {
            showNotice('Сначала устраните ошибку сохранения.', true);
            return;
        }
        starting.value = true;
        serverIssues.value = [];
        try {
            const run = await api.startRun(study.value.id, study.value.version, runOptions);
            onEvent(runStateLabels[run.state], false);
            await trackRun(run);
        } catch (error) {
            if (error instanceof ApiError && error.status === 401) onExpired();
            else if (error instanceof ApiError && error.status === 422) {
                const fieldErrors: Record<string, string> = {};
                if (error.fieldErrors) {
                    for (const [key, value] of Object.entries(error.fieldErrors)) {
                        fieldErrors[key] = Array.isArray(value) ? value.join(', ') : value;
                    }
                }
                serverIssues.value = issuesFromFieldErrors(fieldErrors, study.value);
                showNotice(messageFor(error, 'Исправьте условия готовности и повторите запуск.'), true);
            } else showNotice(messageFor(error, 'Не удалось запустить исследование.'), true);
        } finally {
            starting.value = false;
        }
    }

    function retryActiveRun() {
        void startRun({});
    }

    function dispose() {
        clearTimeout(pollTimer);
        pollToken++;
    }

    return {
        history,
        reports,
        divergence,
        runsLoading,
        runsError,
        activeRun,
        starting,
        loadRuns,
        startRun,
        retryActiveRun,
        dispose,
    };
}
