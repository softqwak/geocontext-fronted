<script setup lang="ts">
const props = defineProps<{ vertical?: boolean; reverse?: boolean; label: string; size: number }>();
const emit = defineEmits<{ resize: [size: number] }>();
let start = 0;
const position = (e: PointerEvent) => (props.vertical ? e.clientY : e.clientX) * (props.reverse ? -1 : 1);
function begin(e: PointerEvent) {
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    start = position(e) - props.size;
}
function move(e: PointerEvent) {
    if ((e.currentTarget as HTMLElement).hasPointerCapture(e.pointerId)) emit('resize', position(e) - start);
}
</script>

<template>
    <span role="separator" tabindex="0" :aria-label="label" :aria-valuenow="size"
        :aria-orientation="vertical ? 'horizontal' : 'vertical'" class="grip" :class="{ horizontal: vertical }"
        @pointerdown.prevent.stop="begin" @pointermove="move"
        @keydown.left.prevent="emit('resize', size - 10)" @keydown.right.prevent="emit('resize', size + 10)" />
</template>
