<script setup lang="ts" generic="T">
import { computed, ref, onMounted, onUnmounted } from 'vue';
import Grip from './Grip.vue';
import Icon from './Icon.vue';

const props = defineProps<{ rows: T[]; columns: { label: string; width: number }[];
    identify: (item: T) => string; selected?: string; sort: string; descending: boolean }>();
const emit = defineEmits<{ select: [row: T]; sort: [label: string]; context: [row: T, event: MouseEvent] }>();
const viewport = ref<HTMLElement>();
const height = ref(0);
const top = ref(0);
const step = ref(32);
const widths = ref(new Map<string, number>());
const width = (col: { label: string; width: number }) => widths.value.get(col.label) ?? col.width;
const gridTemplateColumns = computed(() => '34px ' + props.columns.map((col,i) =>
    i ? width(col) + 'px' : 'minmax(' + width(col) + 'px,1fr)').join(' ') + ' 42px');
const count = computed(() => Math.ceil(height.value / step.value) + 10);
const start = computed(() => Math.max(0, Math.min(props.rows.length - count.value, Math.floor(top.value / step.value) - 5)));
const observer = new ResizeObserver(() => {
    if (!viewport.value?.clientHeight) return;
    height.value = viewport.value.clientHeight;
    step.value = viewport.value!.querySelector('header')!.offsetHeight;
});
onMounted(() => {
    observer.observe(viewport.value!);
    observer.observe(viewport.value!.querySelector('header')!);
});
onUnmounted(() => observer.disconnect());
</script>

<template>
    <div ref="viewport" class="rows" @scroll="top = viewport!.scrollTop">
        <div :style="{ minWidth: Math.max(0, columns.reduce((n,c) => n + width(c), 76)) + 'px', width: '100%' }">
            <header class="study" :style="{ gridTemplateColumns }">
                <span class="grid-head-icon"><Icon name="star" :size="14" /></span>
                <div v-for="col in columns" :key="col.label">
                    <button :aria-label="'Сортировка: ' + col.label" @click="emit('sort', col.label)">
                        <span>{{ col.label }}</span>
                        <Icon v-if="sort === col.label" :name="descending ? 'chevron-down' : 'chevron-up'" :size="14" />
                    </button>
                    <Grip :label="col.label" :size="width(col)" @resize="widths.set(col.label, Math.min(800, Math.max(68, $event)))" />
                </div>
            </header>
            <div :style="{ height: rows.length * step + 'px', paddingTop: start * step + 'px' }">
                <article v-for="row in rows.slice(start, start + count)" :key="identify(row)" class="study"
                    :class="{ chosen: selected === identify(row) }" :style="{ gridTemplateColumns }"
                    @click="emit('select', row)" @contextmenu.prevent="emit('context', row, $event)">
                    <slot :row="row" />
                </article>
            </div>
        </div>
    </div>
</template>
