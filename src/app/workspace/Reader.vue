<script setup lang="ts">
import { shallowRef, ref, onMounted } from 'vue';
import type { ReportDefinition, VersionRef } from '../../api/contract.ts';
import { ApiError, type GeoContextApi } from '../../api/api.ts';
import SchemaReport from '../../features/research/schema/SchemaReport.vue';
import GeoMap from '../../features/map/GeoMap.vue';

const props = defineProps<{ api: GeoContextApi; run?: string; source?: VersionRef; geo?: boolean }>();
const emit = defineEmits<{ expired: []; event: [text: string, failed: boolean] }>();
const report = shallowRef<ReportDefinition>();
const text = ref<string>();
const failed = ref(false);
async function load() {
    failed.value = false;
    try {
        if (props.source) text.value = await props.api.original(props.source);
        else if (props.run) report.value = await props.api.report(props.run);
    } catch (e) {
        if (e instanceof ApiError && e.status === 401) emit('expired');
        failed.value = true;
        emit('event', 'Не удалось прочитать документ или отчёт', true);
    }
}
onMounted(load);
</script>

<template>
    <section class="panel stack">
        <SchemaReport v-if="report" :api="api" :report="report" />
        <template v-else-if="text !== undefined">
            <GeoMap v-if="geo && source" :api="api" :refs="[source]" />
            <pre>{{ text }}</pre>
        </template>
        <button v-else-if="failed" @click="load">Повторить</button>
        <p v-else>Загрузка</p>
    </section>
</template>
