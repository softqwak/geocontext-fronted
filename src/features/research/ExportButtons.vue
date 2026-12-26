<script setup lang="ts">
import { ref } from 'vue';
import type { GeoContextApi } from '../../api/api.ts';
import Icon from '../../shared/Icon.vue';

const props = defineProps<{ api: GeoContextApi; id: string }>();
const busy = ref(false);
const error = ref(false);
async function download(format: 'json' | 'geojson') {
    busy.value = true;
    error.value = false;
    try {
        const id = props.id;
        const data = await props.api.exportRun(id, format);
        const type = format === 'json' ? 'application/json' : 'application/geo+json';
        const link = document.createElement('a');
        link.href = URL.createObjectURL(new Blob([JSON.stringify(data, null, 2)], { type }));
        link.download = 'result-' + id + '.' + format;
        link.click();
        setTimeout(() => URL.revokeObjectURL(link.href), 30000);
    } catch { error.value = true; }
    finally { busy.value = false; }
}
</script>

<template>
    <div class="actions">
        <button type="button" class="small-btn" :disabled="busy" @click="download('json')">
            <Icon name="download" :size="13" />Скачать JSON
        </button>
        <button type="button" class="small-btn" :disabled="busy" @click="download('geojson')">
            <Icon name="download" :size="13" />Скачать GeoJSON
        </button>
        <small v-if="error" role="alert">Выгрузка не удалась. Повторите попытку.</small>
    </div>
</template>
