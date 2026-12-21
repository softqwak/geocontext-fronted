<script setup lang="ts">
import { ref } from 'vue';
import type { VersionRef } from '../../api/contract.ts';
import type { GeoContextApi } from '../../api/api.ts';

const props = defineProps<{ api: GeoContextApi; source: VersionRef }>();
const name = ref(props.source.id);
const text = ref<string>();
props.api.material(props.source).then(m => name.value = m.name).catch(() => {});
async function show() {
    if (text.value !== undefined) return;
    try { text.value = await props.api.original(props.source); }
    catch { text.value = 'Не удалось прочитать источник.'; }
}
</script>

<template>
    <details @toggle="show">
        <summary>{{ name }} · ред. {{ source.version }}</summary>
        <pre class="original">{{ text ?? 'Загрузка…' }}</pre>
    </details>
</template>
