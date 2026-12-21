<script setup lang="ts">
defineProps<{ title: string }>();
defineEmits<{ close: [] }>();
</script>
<template>
    <aside class="dock">
        <header><strong>{{ title }}</strong><slot name="tools" /><button :aria-label="'Скрыть ' + title" @click="$emit('close')">×</button></header>
        <div class="scroll"><slot /></div>
    </aside>
</template>
