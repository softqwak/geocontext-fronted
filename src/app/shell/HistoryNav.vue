<script setup lang="ts">
import { onMounted, onUnmounted, ref, watch } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import Icon from '../../shared/Icon.vue';

const route = useRoute();
const router = useRouter();
const canBack = ref(false);
const canForward = ref(false);

function sync() {
    const state = window.history.state as { back?: string | null; forward?: string | null; position?: number } | null;
    canBack.value = !!state?.back || (state?.position ?? 0) > 0;
    canForward.value = !!state?.forward;
}
function back() {
    if (canBack.value) router.back();
}
function forward() {
    if (canForward.value) router.forward();
}
watch(() => route.fullPath, () => requestAnimationFrame(sync), { flush: 'post' });
onMounted(() => {
    sync();
    window.addEventListener('popstate', sync);
});
onUnmounted(() => window.removeEventListener('popstate', sync));
</script>

<template>
    <nav class="history-nav" aria-label="История переходов">
        <button type="button" class="icon-btn history-nav__btn" :disabled="!canBack"
            aria-label="Назад" title="Назад" @click="back">
            <Icon name="arrow-left" :size="17" />
        </button>
        <button type="button" class="icon-btn history-nav__btn" :disabled="!canForward"
            aria-label="Вперёд" title="Вперёд" @click="forward">
            <Icon name="arrow-right" :size="17" />
        </button>
    </nav>
</template>
