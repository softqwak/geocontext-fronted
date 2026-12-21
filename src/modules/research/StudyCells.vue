<script setup lang="ts">
import type { Research } from '../../api/contract.ts';
import { dateLabel } from '../../api/contract.ts';

defineProps<{ item: Research; columns: string[]; renaming: boolean; busy: boolean }>();
const name = defineModel<string>({ required: true });
const emit = defineEmits<{ action: [label: string]; apply: []; cancel: []; menu: [event: MouseEvent] }>();
</script>

<template>
    <button :disabled="busy" :aria-label="item.favorite ? 'Из избранного' : 'В избранное'"
        @click.stop="emit('action', item.favorite ? 'Из избранного' : 'В избранное')">{{ item.favorite ? '★' : '☆' }}</button>
    <input v-if="renaming" v-model="name" aria-label="Новое название" :disabled="busy"
        @vue:mounted="($event.el as HTMLInputElement).select()" @keydown.enter="name.trim() && emit('apply')"
        @keydown.esc="emit('cancel')" @blur="!busy && emit('cancel')" />
    <router-link v-else class="study-title" :title="item.title" :to="{ name: 'editor', params: { id: item.key.id } }">{{ item.title }}</router-link>
    <span v-if="columns.includes('Статус')" :class="{ success: item.latestSuccessfulRunId && !item.archived }">
        {{ item.archived ? 'Архив' : item.latestSuccessfulRunId ? 'Есть отчёт' : 'Черновик' }}
    </span>
    <span v-if="columns.includes('Мат.')" title="Материалы">{{ item.materials.length }}</span>
    <span v-if="columns.includes('Вер.')" title="Версия">{{ item.key.version }}</span>
    <span v-if="columns.includes('Изменено')">{{ dateLabel(item.updatedAt) }}</span>
    <button :disabled="busy" :aria-label="'Действия · ' + item.title" @click="emit('menu', $event)">•••</button>
</template>
