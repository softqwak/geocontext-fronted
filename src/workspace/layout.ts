import { ref, watch } from 'vue';

export const defaults = {
    left: true, right: true, bottom: true, width: 248, inspector: 268, height: 145, density: 0,
};

export function useLayout() {
    const key = 'geocontext.layout.v1';
    const layout = ref({ ...defaults });
    try {
        const saved = JSON.parse(localStorage.getItem(key) || '{}');
        for (const k of ['left', 'right', 'bottom'] as const)
            if (typeof saved[k] === 'boolean') layout.value[k] = saved[k];
        for (const k of ['width', 'inspector', 'height', 'density'] as const)
            if (Number.isInteger(saved[k])) layout.value[k] = saved[k];
    } catch { /* Настройки необязательны. */ }
    const narrow = ref(false);
    const drawer = ref('');
    const maximized = ref(false);
    function resize() {
        narrow.value = innerWidth < 990;
        drawer.value = '';
        const l = layout.value;
        l.width = Math.max(210, Math.min(innerWidth * .3, l.width));
        l.inspector = Math.max(235, Math.min(innerWidth * .32, l.inspector));
        l.height = Math.max(85, Math.min(innerHeight * .48, l.height));
        l.density = Math.max(0, Math.min(2, l.density));
    }
    function toggle(panel: 'left' | 'right' | 'bottom') {
        maximized.value = false;
        if (narrow.value && panel !== 'bottom') drawer.value = drawer.value === panel ? '' : panel;
        else layout.value[panel] = !layout.value[panel];
    }
    function reset() {
        layout.value = { ...defaults };
        maximized.value = false;
        resize();
    }
    resize();
    watch(layout, value => {
        try { localStorage.setItem(key, JSON.stringify(value)); } catch { /* Нет места. */ }
    }, { deep: true });
    return { layout, narrow, drawer, maximized, resize, toggle, reset };
}
