<script setup lang="ts">
import { ref } from 'vue';
import type { GeoContextApi } from '../../../api/api.ts';
import type { Capabilities } from '../../../api/contract.ts';
import RagSettings from '../RagSettings.vue';

defineProps<{
    api: GeoContextApi;
    capabilities: Capabilities;
    demo: boolean;
}>();

defineEmits<{ expired: [] }>();

const settings = ref<InstanceType<typeof RagSettings> | null>(null);

function canLeave() {
    return settings.value?.canLeave() ?? true;
}

defineExpose({ canLeave });
</script>

<template>
    <RagSettings ref="settings" :api="api" :capabilities="capabilities" :demo="demo" @expired="$emit('expired')" />
</template>
