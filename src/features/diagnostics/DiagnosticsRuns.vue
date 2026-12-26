<script setup lang="ts">
import { dateLabel } from '../../api/contract.ts';
import { runStateLabels, type ResearchRun } from '../../api/research-model.ts';
import CopyableId from '../../shared/CopyableId.vue';

defineProps<{ runs: ResearchRun[]; loading: boolean; error: string; studyId: string }>();
const emit = defineEmits<{ retry: []; open: [studyId: string, run: string] }>();
</script>

<template>
    <div class="diagnostics-list">
        <p v-if="loading" role="status">Загрузка запусков</p>
        <div v-else-if="error" class="editor-state editor-state--error" role="alert">
            <p>{{ error }}</p>
            <button type="button" class="small-btn" @click="emit('retry')">Повторить</button>
        </div>
        <p v-else-if="!runs.length" class="page-empty">Нет запусков для выбранного исследования.</p>
        <template v-else>
            <div v-for="run in runs" :key="run.id" class="diagnostics-row">
                <time :datetime="run.createdAt">{{ dateLabel(run.createdAt) }}</time>
                <span class="status-pill" :class="run.state === 'failed' ? 'archived' : run.state === 'succeeded' ? 'success' : 'draft'">
                    {{ runStateLabels[run.state] }}
                </span>
                <span class="diagnostics-row__meta">
                    Запуск № {{ run.number || 'по снимку' }}
                    <CopyableId :value="run.id + ':' + run.version" label="Ссылка на запуск" compact />
                </span>
                <button v-if="studyId && run.state === 'succeeded'" type="button" class="small-btn"
                    @click="emit('open', studyId, run.id + ':' + run.version)">Открыть утверждение</button>
            </div>
        </template>
    </div>
</template>
