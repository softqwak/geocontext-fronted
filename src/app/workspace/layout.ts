import { computed, ref } from 'vue';
import { settings, resetLayoutSettings } from '../../shared/settings.ts';

export const defaults = {
    left: true, right: true, bottom: true, width: 248, inspector: 268, height: 145, density: 0,
};

export function useLayout() {
    const layout = computed(() => settings);
    const narrow = ref(false);
    const drawer = ref('');
    const maximized = ref(false);
    function resize() {
        narrow.value = innerWidth < 990;
        drawer.value = '';
        settings.width = Math.max(210, Math.min(innerWidth * .3, settings.width));
        settings.inspector = Math.max(235, Math.min(innerWidth * .32, settings.inspector));
        settings.height = Math.max(85, Math.min(innerHeight * .48, settings.height));
        settings.density = Math.max(0, Math.min(2, settings.density)) as typeof settings.density;
    }
    function toggle(panel: 'left' | 'right' | 'bottom') {
        maximized.value = false;
        if (narrow.value && panel !== 'bottom') drawer.value = drawer.value === panel ? '' : panel;
        else settings[panel] = !settings[panel];
    }
    function reset() {
        resetLayoutSettings();
        settings.density = 0;
        maximized.value = false;
        resize();
    }
    resize();
    return { layout, narrow, drawer, maximized, resize, toggle, reset };
}
