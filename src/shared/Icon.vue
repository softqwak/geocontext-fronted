<script setup lang="ts">
import { computed } from 'vue';
import { icons, type IconName } from './icons.ts';

const props = withDefaults(defineProps<{
    name: IconName;
    size?: number | string;
    stroke?: number;
    filled?: boolean;
    label?: string;
}>(), { size: 16, stroke: 1.8, filled: false });

const content = computed(() => icons[props.name]);
</script>

<template>
    <svg class="icon" :class="{ filled }" :width="size" :height="size" viewBox="0 0 24 24"
        :fill="filled ? 'currentColor' : 'none'" stroke="currentColor" :stroke-width="stroke"
        stroke-linecap="round" stroke-linejoin="round"
        :role="label ? 'img' : undefined" :aria-label="label" :aria-hidden="label ? undefined : 'true'">
        <g v-html="content" />
    </svg>
</template>
