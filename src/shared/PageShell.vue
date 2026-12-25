<script setup lang="ts">
defineProps<{ eyebrow?: string; title: string; description?: string }>();
</script>

<template>
    <section class="page-shell">
        <div class="page-shell__inner">
            <header class="page-shell__header">
                <div class="page-shell__heading">
                    <span v-if="eyebrow" class="page-shell__eyebrow">{{ eyebrow }}</span>
                    <h1>{{ title }}</h1>
                    <p v-if="description">{{ description }}</p>
                </div>
                <div v-if="$slots.actions" class="page-shell__actions">
                    <slot name="actions" />
                </div>
            </header>
            <slot />
        </div>
    </section>
</template>
