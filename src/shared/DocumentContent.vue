<script setup lang="ts">
import { computed, ref, watch } from 'vue';
import { isMarkdownDocument, renderDocumentHtml, truncateDocumentText } from './document-text.ts';

const props = withDefaults(defineProps<{
    text: string;
    mediaType?: string;
    name?: string;
    emptyText?: string;
    limit?: number;
}>(), { mediaType: '', name: '', emptyText: 'Текст документа пуст.', limit: 12000 });

const expanded = ref(false);
const shownText = computed(() => expanded.value ? props.text : truncateDocumentText(props.text || '', props.limit));
const truncated = computed(() => (props.text || '').length > props.limit);
const html = computed(() => renderDocumentHtml(
    shownText.value,
    isMarkdownDocument(props.mediaType, props.name),
));

watch(() => props.text, () => { expanded.value = false; });
</script>

<template>
    <div v-if="text.trim()">
        <div class="document-content" v-html="html" />
        <div v-if="truncated" class="document-content__limit">
            <p v-if="!expanded">Показаны первые {{ shownText.length }} из {{ text.length }} знаков.</p>
            <p v-else>Документ показан полностью, {{ text.length }} знаков.</p>
            <button type="button" class="small-btn" @click="expanded = !expanded">
                {{ expanded ? 'Свернуть документ' : 'Показать документ полностью' }}
            </button>
        </div>
    </div>
    <p v-else class="document-content__empty">{{ emptyText }}</p>
</template>
