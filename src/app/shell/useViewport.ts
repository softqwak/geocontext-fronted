import { onMounted, onUnmounted, ref } from 'vue';

export function useViewport(breakpoint = 990) {
    const narrow = ref(typeof window !== 'undefined' ? window.innerWidth < breakpoint : false);
    function update() {
        narrow.value = window.innerWidth < breakpoint;
    }
    onMounted(() => window.addEventListener('resize', update));
    onUnmounted(() => window.removeEventListener('resize', update));
    return { narrow, update };
}
