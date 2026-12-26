<script setup lang="ts">
import { computed } from 'vue';
import { isMarkdownDocument, renderDocumentHtml } from './document-text.ts';

const props = withDefaults(defineProps<{
    text: string;
    mediaType?: string;
    name?: string;
    emptyText?: string;
}>(), { mediaType: '', name: '', emptyText: 'Текст документа пуст.' });

const html = computed(() => renderDocumentHtml(
    props.text || '',
    isMarkdownDocument(props.mediaType, props.name),
));
</script>

<template>
    <div v-if="text.trim()" class="document-content" v-html="html" />
    <p v-else class="document-content__empty">{{ emptyText }}</p>
</template>
