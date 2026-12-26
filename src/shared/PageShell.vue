<script setup lang="ts">
import PageHeader from './PageHeader.vue';

defineProps<{ eyebrow?: string; title: string; description?: string }>();
</script>

<template>
    <section class="page-shell">
        <div class="page-shell__inner">
            <PageHeader class="page-shell__header" :eyebrow="eyebrow" :title="title" :description="description">
                <template v-if="$slots.actions" #actions>
                    <slot name="actions" />
                </template>
            </PageHeader>
            <slot />
        </div>
    </section>
</template>
