<script setup lang="ts">
import { computed, ref } from 'vue';
import { NDropdown } from 'naive-ui';
import Icon from './Icon.vue';
import { menuOptions, type MenuAction } from '../app/workspace/commands.ts';

const props = defineProps<{ label: string; items: (string | MenuAction)[] }>();
const emit = defineEmits<{ select: [label: string] }>();
const visible = ref(false);
const x = ref(0);
const y = ref(0);
const button = ref<HTMLButtonElement>();
const options = computed(() => menuOptions(props.items.map(item => typeof item === 'string'
    ? { key: item, label: item } : item)));
function open(event?: MouseEvent) {
    const rect = button.value!.getBoundingClientRect();
    x.value = event?.clientX || rect.left;
    y.value = event?.clientY || rect.bottom;
    visible.value = true;
}
function close() {
    visible.value = false;
    button.value?.focus({ preventScroll: true });
}
defineExpose({ open });
</script>

<template>
    <button ref="button" class="icon-btn" :aria-label="'Действия: ' + label" aria-haspopup="menu" title="Действия"
        @click.stop="open()"><Icon name="ellipsis" /></button>
    <n-dropdown trigger="manual" placement="bottom-end" :x="x" :y="y" :show="visible"
        :options="options" @clickoutside="visible = false"
        @select="close(); emit('select', $event)" @esc="close" />
</template>
