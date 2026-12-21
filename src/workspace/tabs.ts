import { computed, ref, watch } from 'vue';
import { useRoute, useRouter } from 'vue-router';

export type Tab = { uid: number; kind: string; id: string; version: number; run: string; path: string; pinned: boolean };
export function useTabs(leave: (tab: Tab) => Promise<boolean>) {
    const router = useRouter();
    const route = useRoute();
    const tabs = ref<Tab[]>([{ uid: 0, kind: 'home', path: '/', id: '', version: 0, run: '', pinned: true }]);
    let counter = 0;
    const active = ref(0);
    const beside = ref<number>();
    let previous = 0;
    const current = computed(() => tabs.value.find(t => t.uid === active.value)!);
    watch(() => route.fullPath, () => {
        const kind = String(route.name);
        if (kind === 'login') return;
        let tab = tabs.value.find(t => t.path === route.path);
        if (!tab) {
            tabs.value.push({ uid: ++counter, kind, id: String(route.params.id ?? ''),
                version: Number(route.params.version || 0), run: String(route.params.run ?? route.query.run ?? ''),
                path: route.path, pinned: false });
            tab = tabs.value.at(-1)!;
        }
        if (beside.value === tab.uid) beside.value = active.value;
        if (active.value !== tab.uid) previous = active.value;
        active.value = tab.uid;
    }, { immediate: true });
    function cycle(by: number) {
        const index = tabs.value.indexOf(current.value);
        void router.push(tabs.value[(index + by + tabs.value.length) % tabs.value.length].path);
    }
    function split() {
        beside.value = beside.value === undefined
            ? (tabs.value.find(t => t.uid === previous && t.uid !== active.value) ?? [...tabs.value].reverse().find(t => t.uid !== active.value))?.uid
            : undefined;
    }
    async function close(tab: Tab, force = false) {
        if (!tab.uid || (!force && (tab.pinned || !await leave(tab)))) return;
        if (beside.value === tab.uid) beside.value = undefined;
        if (active.value === tab.uid) {
            const next = [...tabs.value].reverse().find(t => t.uid !== tab.uid && t.uid !== beside.value) ?? tabs.value[0];
            if (next.uid === beside.value) beside.value = undefined;
            await router.push(next.path);
        }
        if (active.value !== tab.uid) tabs.value = tabs.value.filter(t => t.uid !== tab.uid);
    }
    function saved(tab: Tab, id: string) {
        if (tab.kind !== 'form') return;
        tab.kind = 'editor';
        tab.id = id;
        tab.path = router.resolve({ name: 'editor', params: { id } }).path;
        if (active.value === tab.uid) void router.replace(tab.path);
    }
    function move(from: number, to: number) {
        if (from < 0 || from >= tabs.value.length || to < 0 || to >= tabs.value.length) return;
        tabs.value.splice(to, 0, ...tabs.value.splice(from, 1));
    }
    return { tabs, active, beside, current, cycle, split, close, saved, move };
}
