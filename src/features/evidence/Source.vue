<script setup lang="ts">
import { defineAsyncComponent, ref } from 'vue';
import type { VersionRef } from '../../api/contract.ts';
import type { GeoContextApi } from '../../api/api.ts';

const PdfViewer = defineAsyncComponent(() => import('../research/PdfViewer.vue'));
const pdfUrl = ref('');
const props = defineProps<{ api: GeoContextApi; source: VersionRef }>();
const name = ref(props.source.id);
const text = ref<string>();
props.api.material(props.source).then(m => name.value = m.name).catch(() => {});
async function show() {
    if (text.value !== undefined || pdfUrl.value) return;
    try {
        const { id, version } = props.source;
        const material = await props.api.material(props.source);
        if (material.mediaType === 'application/pdf') pdfUrl.value = '/api/v1/materials/' + encodeURIComponent(id) + '/' +
            encodeURIComponent(String(version)) + '/content';
        else text.value = await props.api.original(props.source);
    }
    catch { text.value = 'Не удалось прочитать источник.'; }
}
</script>

<template>
    <details @toggle="show">
        <summary>{{ name }}, ред. {{ source.version }}</summary>
        <PdfViewer v-if="pdfUrl" :url="pdfUrl" />
        <pre v-else class="original">{{ text ?? 'Загрузка' }}</pre>
    </details>
</template>
