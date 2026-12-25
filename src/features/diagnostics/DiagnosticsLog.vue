<script setup lang="ts">
import type { LogEntry } from './diagnostics.ts';

defineProps<{ entries: LogEntry[]; emptyText: string }>();
const emit = defineEmits<{ open: [path: string] }>();
</script>

<template>
    <div class="diagnostics-list">
        <p v-if="!entries.length" class="page-empty">{{ emptyText }}</p>
        <div v-for="(entry, index) in entries" :key="entry.date + ':' + index" class="diagnostics-row"
            :class="{ 'diagnostics-row--error': entry.failed }">
            <time>{{ entry.date }}</time>
            <span class="diagnostics-row__text">{{ entry.text }}</span>
            <button v-if="entry.path" type="button" class="small-btn" @click="emit('open', entry.path)">
                {{ entry.label || 'Открыть' }}
            </button>
        </div>
    </div>
</template>
