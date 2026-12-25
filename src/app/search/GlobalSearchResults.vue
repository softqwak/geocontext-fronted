<script setup lang="ts">
import Icon from '../../shared/Icon.vue';
import type { SearchGroup, SearchResultItem } from './search-model.ts';

defineProps<{ groups: SearchGroup[]; activeKey: string; searching?: boolean; query?: string }>();
const emit = defineEmits<{ pick: [item: SearchResultItem]; hover: [key: string] }>();
</script>

<template>
    <div class="search-results" role="listbox" aria-label="Результаты поиска">
        <p v-if="!groups.length && searching" class="search-results__empty">Поиск...</p>
        <p v-else-if="!groups.length && query" class="search-results__empty">Ничего не найдено. Попробуйте изменить запрос.</p>
        <section v-for="group in groups" :key="group.kind" class="search-results__group">
            <h3>{{ group.label }}</h3>
            <button v-for="item in group.items" :key="item.key" type="button" role="option"
                class="search-result" :class="{ 'search-result--active': item.key === activeKey, 'search-result--disabled': item.kind === 'command' && item.disabled }"
                :disabled="item.kind === 'command' && item.disabled"
                :aria-selected="item.key === activeKey" :title="item.kind === 'command' ? item.reason : undefined"
                @mouseenter="emit('hover', item.key)" @mousedown.prevent="emit('pick', item)">
                <span class="search-result__icon"><Icon :name="item.icon" :size="16" /></span>
                <span class="search-result__body">
                    <strong>{{ item.title }}</strong>
                    <small>{{ item.subtitle }}</small>
                    <small v-if="item.kind === 'material' && item.excerpt" class="search-result__excerpt">
                        {{ item.excerpt }}
                    </small>
                </span>
                <span v-if="item.kind === 'page' || item.kind === 'study' || item.kind === 'material'" class="search-result__kind">
                    {{ item.kind === 'page' ? 'Раздел' : item.kind === 'study' ? 'Исследование' : 'Материал' }}
                </span>
            </button>
        </section>
        <p v-if="searching && groups.length" class="search-results__status">Ищем по материалам...</p>
    </div>
</template>
