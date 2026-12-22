<script setup lang="ts">
import Icon from '../../shared/Icon.vue';

defineProps<{ title: string; side?: 'left' | 'right' }>();
defineEmits<{ close: [] }>();
</script>
<template>
    <aside class="dock">
        <header>
            <strong>{{ title }}</strong>
            <slot name="tools" />
            <button class="icon-btn" :title="'Свернуть ' + title" :aria-label="'Свернуть ' + title"
                @click="$emit('close')">
                <Icon :name="side === 'right' ? 'panel-right-close' : 'panel-left-close'" />
            </button>
        </header>
        <div class="scroll"><slot /></div>
    </aside>
</template>
