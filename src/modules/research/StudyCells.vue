<script setup lang="ts">
import type { Research } from '../../api/contract.ts';
import { dateLabel } from '../../api/contract.ts';
import Icon from '../../shared/Icon.vue';
import { favoriteActionLabel } from './actions.ts';

defineProps<{ item: Research; columns: string[]; renaming: boolean; busy: boolean }>();
const name = defineModel<string>({ required: true });
const emit = defineEmits<{ action: [label: string]; apply: []; cancel: []; menu: [event: MouseEvent] }>();
</script>

<template>
    <button class="icon-btn" :disabled="busy" :class="{ active: item.favorite }"
        :aria-label="favoriteActionLabel(item.favorite)"
        :title="favoriteActionLabel(item.favorite)"
        @click.stop="emit('action', favoriteActionLabel(item.favorite))">
        <Icon name="star" :size="15" :filled="item.favorite" />
    </button>
    <input v-if="renaming" v-model="name" aria-label="Новое название" :disabled="busy"
        @vue:mounted="($event.el as HTMLInputElement).select()" @keydown.enter="name.trim() && emit('apply')"
        @keydown.esc="emit('cancel')" @blur="!busy && emit('cancel')" />
    <router-link v-else class="study-title" :title="item.title" :to="{ name: 'editor', params: { id: item.key.id } }">{{ item.title }}</router-link>
    <span v-if="columns.includes('Статус')" class="status-text" :class="{ success: item.latestSuccessfulRunId && !item.archived, archived: item.archived }">
        {{ item.archived ? 'Архив' : item.latestSuccessfulRunId ? 'Есть результат' : 'Черновик' }}
    </span>
    <span v-if="columns.includes('Мат.')" title="Материалы">{{ item.materials.length }}</span>
    <span v-if="columns.includes('Вер.')" title="Версия">{{ item.key.version }}</span>
    <span v-if="columns.includes('Изменено')">{{ dateLabel(item.updatedAt) }}</span>
    <button class="icon-btn" :disabled="busy" :aria-label="'Действия: ' + item.title" title="Действия"
        @click.stop="emit('menu', $event)"><Icon name="ellipsis" /></button>
</template>
