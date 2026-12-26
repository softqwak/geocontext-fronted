<script setup lang="ts">
import { computed } from 'vue';
import { useRouter } from 'vue-router';
import type { GeoContextApi } from '../../api/api.ts';
import { dateLabel } from '../../api/contract.ts';
import type { ResearchApi, ResearchStudy } from '../../api/research-model.ts';
import PageShell from '../../shared/PageShell.vue';
import Icon from '../../shared/Icon.vue';
import SearchPicker from '../../shared/SearchPicker.vue';
import type { SearchPickerOption } from '../../shared/search-picker.ts';
import { diagnosticsTabs, type LogEntry } from './diagnostics.ts';
import { useDiagnostics } from './useDiagnostics.ts';
import DiagnosticsRuns from './DiagnosticsRuns.vue';
import DiagnosticsLog from './DiagnosticsLog.vue';

const props = defineProps<{
    api: GeoContextApi;
    researchApi: ResearchApi;
    studies: ResearchStudy[];
    log: LogEntry[];
}>();
const emit = defineEmits<{ expired: []; event: [text: string, error: boolean] }>();
const router = useRouter();
const { activeTab, selectedId, selectedStudy, runs, loading, error, setTab, selectStudy, loadRuns } = useDiagnostics({
    researchApi: props.researchApi,
    studies: () => props.studies,
    onExpired: () => emit('expired'),
    onError: (text, failed) => emit('event', text, failed),
});
const shownLog = computed(() => activeTab.value === 'Ошибки' ? props.log.filter(entry => entry.failed) : props.log);
const studyOptions = computed<SearchPickerOption[]>(() => props.studies.map(study => ({
    value: study.id,
    label: study.title || 'Без названия',
    meta: dateLabel(study.updatedAt),
    date: study.updatedAt,
    icon: 'layers' as const,
})));
function openRun(studyId: string, run: string) {
    void router.push({ name: 'result', params: { id: studyId, run } });
}
function openPath(path: string) {
    void router.push(path);
}
</script>

<template>
    <PageShell eyebrow="Состояние и журнал" title="Диагностика"
        description="Запуски исследований, журнал действий и ошибки собраны на отдельной странице и доступны в любой момент.">
        <template #actions>
            <button type="button" class="small-btn" @click="loadRuns">
                <Icon name="refresh-cw" :size="14" />Обновить запуски
            </button>
        </template>

        <div class="page-card diagnostics-card">
            <nav class="page-tabs tabs-nav" role="tablist" aria-label="Разделы диагностики">
                <button v-for="tab in diagnosticsTabs" :key="tab" type="button" role="tab"
                    :aria-selected="activeTab === tab" :class="{ active: activeTab === tab }"
                    @click="setTab(tab)">
                    {{ tab }}
                    <span v-if="tab === 'Ошибки' && log.some(entry => entry.failed)" class="count">
                        {{ log.filter(entry => entry.failed).length }}
                    </span>
                </button>
            </nav>

            <div v-if="activeTab === 'Запуски'" class="diagnostics-panel">
                <div class="diagnostics-study">
                    <label for="diagnostics-study">Исследование</label>
                    <SearchPicker input-id="diagnostics-study" :model-value="selectedId" :options="studyOptions"
                        placeholder="Поиск исследования" label="Исследование для истории запусков"
                        empty-text="Исследования не найдены" @update:model-value="selectStudy" />
                </div>
                <p v-if="selectedStudy" class="meta">История запусков: {{ selectedStudy.title || 'Без названия' }}</p>
                <DiagnosticsRuns :runs="runs" :loading="loading" :error="error" :study-id="selectedId"
                    @retry="loadRuns" @open="openRun" />
            </div>
            <div v-else class="diagnostics-panel">
                <DiagnosticsLog :entries="shownLog"
                    :empty-text="activeTab === 'Ошибки' ? 'Ошибок пока нет.' : 'Журнал пока пуст.'"
                    @open="openPath" />
            </div>
        </div>
    </PageShell>
</template>
