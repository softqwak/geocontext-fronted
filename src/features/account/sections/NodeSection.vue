<script setup lang="ts">
import { defineAsyncComponent } from 'vue';
import type { GeoContextApi } from '../../../api/api.ts';
import type { Capabilities } from '../../../api/contract.ts';

const NodeOverview = defineAsyncComponent(() => import('../NodeOverview.vue'));
const NodeServiceMap = defineAsyncComponent(() => import('../NodeServiceMap.vue'));
const NodeOperations = defineAsyncComponent(() => import('../NodeOperations.vue'));

defineProps<{
    api: GeoContextApi;
    capabilities: Capabilities;
    demo: boolean;
}>();

defineEmits<{ expired: [] }>();
</script>

<template>
    <div class="account-node stack">
        <NodeOverview :api="api" :capabilities="capabilities" :demo="demo" @expired="$emit('expired')" />
        <NodeServiceMap :api="api" :capabilities="capabilities" :demo="demo" @expired="$emit('expired')" />
        <NodeOperations :api="api" :capabilities="capabilities" :demo="demo" @expired="$emit('expired')" />
    </div>
</template>
