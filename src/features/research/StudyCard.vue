<script setup lang="ts">
import { computed } from 'vue';
import type { Material, Research } from '../../api/contract.ts';
import { dateLabel } from '../../api/contract.ts';
import Icon from '../../shared/Icon.vue';
import { favoriteActionLabel, researchAction } from './actions.ts';

const props = defineProps<{ item: Research; materials?: Material[]; renaming: boolean; busy: boolean }>();
const name = defineModel<string>({ required: true });
const emit = defineEmits<{ action: [label: string]; apply: []; cancel: []; menu: [event: MouseEvent] }>();
const status = computed(() => props.item.archived ? 'Архив' : props.item.latestSuccessfulRunId ? 'Есть результат' : 'Черновик');
const statusIcon = computed(() => props.item.archived ? 'archive' as const
    : props.item.latestSuccessfulRunId ? 'circle-check' as const : 'file-text' as const);
const question = computed(() => {
    const value = props.item.values.question ?? props.item.values.description;
    return typeof value === 'string' && value.trim() ? value.trim() : '';
});
const files = computed(() => props.item.materials.map(ref => {
    const material = props.materials?.find(item => item.key.id === ref.id);
    return { id: ref.id, version: ref.version, name: material?.name ?? ref.id, kind: material?.kind ?? 'document' };
}));
const openAction = researchAction('open');
const mapAction = researchAction('map');
const reportAction = researchAction('report');
const favoriteLabel = computed(() => favoriteActionLabel(props.item.favorite));
</script>

<template>
    <article class="study-card" :class="{ chosen: false, archived: item.archived }">
        <header class="card-head">
            <button class="icon-btn favorite" :disabled="busy" :class="{ active: item.favorite }"
                :aria-label="favoriteLabel"
                :title="favoriteLabel"
                @click.stop="emit('action', favoriteLabel)">
                <Icon name="star" :size="16" :filled="item.favorite" />
            </button>
            <div class="card-title">
                <input v-if="renaming" v-model="name" class="card-rename" aria-label="Новое название" :disabled="busy"
                    @click.stop @vue:mounted="($event.el as HTMLInputElement).select()"
                    @keydown.enter="name.trim() && emit('apply')" @keydown.esc="emit('cancel')"
                    @blur="!busy && emit('cancel')" />
                <router-link v-else class="study-title" :title="item.title"
                    :to="{ name: 'editor', params: { id: item.key.id } }">{{ item.title }}</router-link>
                <div class="card-badges">
                    <span class="status-pill" :class="item.archived ? 'archived' : item.latestSuccessfulRunId ? 'success' : 'draft'">
                        <Icon :name="statusIcon" :size="12" />{{ status }}
                    </span>
                    <span v-if="item.favorite" class="status-pill favorite-pill">
                        <Icon name="star" :size="12" filled />Избранное
                    </span>
                </div>
            </div>
            <button class="icon-btn" :disabled="busy" :aria-label="'Действия: ' + item.title" title="Действия"
                @click.stop="emit('menu', $event)"><Icon name="ellipsis" /></button>
        </header>

        <p v-if="question" class="card-question">{{ question }}</p>

        <dl class="card-stats">
            <div>
                <dt><Icon name="paperclip" :size="13" />Материалы</dt>
                <dd>{{ item.materials.length }}</dd>
            </div>
            <div>
                <dt><Icon name="history" :size="13" />Версия</dt>
                <dd>{{ item.key.version }}</dd>
            </div>
            <div class="wide-stat">
                <dt><Icon name="clock" :size="13" />Изменено</dt>
                <dd>{{ dateLabel(item.updatedAt) }}</dd>
            </div>
        </dl>

        <div v-if="files.length" class="card-files">
            <span v-for="file in files.slice(0, 3)" :key="file.id + ':' + file.version" class="file-chip" :title="file.name">
                <Icon :name="file.kind === 'geojson' ? 'map' : 'file-text'" :size="12" />
                <span>{{ file.name }}</span>
            </span>
            <span v-if="files.length > 3" class="file-more">и ещё {{ files.length - 3 }}</span>
        </div>

        <footer class="card-actions" @click.stop>
            <router-link class="card-action primary" :to="{ name: 'editor', params: { id: item.key.id } }">
                <Icon :name="openAction.icon ?? 'external-link'" :size="14" />{{ openAction.label }}
            </router-link>
            <router-link class="card-action" :to="{ name: 'map', params: { id: item.key.id } }">
                <Icon :name="mapAction.icon ?? 'map'" :size="14" />{{ mapAction.label }}
            </router-link>
            <router-link v-if="item.latestSuccessfulRunId" class="card-action"
                :to="{ name: 'result', params: { id: item.key.id, run: item.latestSuccessfulRunId } }">
                <Icon :name="reportAction.icon ?? 'circle-check'" :size="14" />{{ reportAction.label }}
            </router-link>
        </footer>
    </article>
</template>
