<script setup lang="ts">
import { nextTick, onMounted, onUnmounted, ref } from 'vue';
import Icon from './Icon.vue';

withDefaults(defineProps<{ label?: string }>(), { label: 'Сведения' });
const open = ref(false);
const panel = ref<HTMLElement>();
let previousFocus: HTMLElement | null = null;

function show() {
    previousFocus = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    open.value = true;
    void nextTick(() => panel.value?.focus());
}
function close() {
    if (!open.value) return;
    open.value = false;
    void nextTick(() => (previousFocus ?? panel.value)?.focus?.());
}
function toggle() {
    if (open.value) close();
    else show();
}
function keydown(event: KeyboardEvent) {
    if (event.key === 'Escape' && open.value) {
        event.preventDefault();
        event.stopPropagation();
        close();
    }
}
onMounted(() => window.addEventListener('keydown', keydown, true));
onUnmounted(() => window.removeEventListener('keydown', keydown, true));
defineExpose({ open, show, close, toggle });
</script>

<template>
    <slot name="trigger" :open="open" :toggle="toggle" :close="close" />
    <Teleport to="body">
        <div v-if="open" class="detail-dialog" role="presentation" @pointerdown.self="close">
            <div ref="panel" class="detail-dialog__panel" role="dialog" aria-modal="true" :aria-label="label" tabindex="-1">
                <button type="button" class="icon-btn detail-dialog__close" aria-label="Закрыть" title="Закрыть"
                    @click="close">
                    <Icon name="x" :size="17" />
                </button>
                <slot :close="close" />
            </div>
        </div>
    </Teleport>
</template>
