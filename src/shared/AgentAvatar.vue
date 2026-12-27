<script setup lang="ts">
import Icon from './Icon.vue';

withDefaults(defineProps<{ src?: string | null; size?: number | string }>(), { src: null, size: 16 });
</script>

<template>
    <img v-if="src" class="agent-avatar__image" :src="src" alt="" aria-hidden="true" draggable="false">
    <Icon v-else name="user" :size="size" />
</template>
