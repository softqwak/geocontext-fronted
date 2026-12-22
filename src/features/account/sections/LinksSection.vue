<script setup lang="ts">
import type { GeoContextApi } from '../../../api/api.ts';
import type { Capabilities } from '../../../api/contract.ts';
import NodeConnections from '../NodeConnections.vue';

defineProps<{
    api: GeoContextApi;
    capabilities: Capabilities;
    demo: boolean;
}>();

defineEmits<{ expired: [] }>();
</script>

<template>
    <NodeConnections :api="api" :capabilities="capabilities" :demo="demo" @expired="$emit('expired')" />
</template>
