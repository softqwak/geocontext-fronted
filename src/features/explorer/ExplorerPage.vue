<script setup lang="ts">
import type { GeoContextApi } from '../../api/api.ts';
import type { Material, VersionRef } from '../../api/contract.ts';
import type { ResearchStudy } from '../../api/research-model.ts';
import PageShell from '../../shared/PageShell.vue';
import ExplorerTree from './ExplorerTree.vue';

defineProps<{
    api: GeoContextApi;
    studies: ResearchStudy[];
    materials: Material[];
    selected?: string;
    editable?: (id: string) => boolean;
}>();
const emit = defineEmits<{
    action: [item: ResearchStudy, cmd: string];
    source: [key: VersionRef];
    filter: [value: string];
    inspect: [key: VersionRef];
    search: [key: VersionRef];
    error: [];
}>();
</script>

<template>
    <PageShell eyebrow="Дерево данных" title="Проводник"
        description="Исследования, вопросы и материалы в одном дереве. Открывайте разделы и переходите к свойствам без боковых панелей.">
        <div class="page-card explorer-card">
            <ExplorerTree :api="api" :studies="studies" :materials="materials" :selected="selected" :editable="editable"
                @action="(item, cmd) => emit('action', item, cmd)" @source="key => emit('source', key)"
                @filter="value => emit('filter', value)" @inspect="key => emit('inspect', key)"
                @search="key => emit('search', key)" @error="emit('error')" />
        </div>
    </PageShell>
</template>
