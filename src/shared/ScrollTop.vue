<script setup lang="ts">
import { onMounted, onUnmounted, ref, watch } from 'vue';
import { useRoute } from 'vue-router';
import Icon from './Icon.vue';
import { settings } from './settings.ts';

const route = useRoute();
const visible = ref(false);
let target: HTMLElement | null = null;

function pageScrollElement(node: EventTarget | null): HTMLElement | null {
    if (typeof HTMLElement === 'undefined') return null;
    if (node === document || node === window) {
        const root = document.scrollingElement;
        return root instanceof HTMLElement && root.scrollHeight > root.clientHeight ? root : null;
    }
    if (!(node instanceof HTMLElement)) return null;
    if (node.classList.contains('login-screen')) return node;
    return node.parentElement?.classList.contains('app-page') ? node : null;
}

function updateState() {
    if (!target || !target.isConnected) {
        visible.value = false;
        return;
    }
    const range = target.scrollHeight - target.clientHeight;
    visible.value = range > 0 && target.scrollTop > range / 2;
}

function onScroll(event: Event) {
    const element = pageScrollElement(event.target);
    if (!element) return;
    target = element;
    updateState();
}

function backToTop() {
    if (!target) return;
    const reduced = settings.reducedMotion
        || (typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches);
    target.scrollTo({ top: 0, behavior: reduced ? 'auto' : 'smooth' });
}

function reset() {
    target = null;
    visible.value = false;
}

onMounted(() => {
    document.addEventListener('scroll', onScroll, true);
    window.addEventListener('resize', updateState);
});

onUnmounted(() => {
    document.removeEventListener('scroll', onScroll, true);
    window.removeEventListener('resize', updateState);
});

watch(() => route.path, reset);
</script>

<template>
    <Transition name="scroll-top">
        <button v-if="visible" type="button" class="scroll-top" aria-label="Наверх" title="Наверх"
            @click="backToTop">
            <Icon name="chevron-up" :size="16" />
        </button>
    </Transition>
</template>
