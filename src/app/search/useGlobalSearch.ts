import { computed, onUnmounted, ref, watch } from 'vue';
import { ApiError, type GeoContextApi } from '../../api/api.ts';
import type { Hit, Material } from '../../api/contract.ts';
import type { ResearchStudy } from '../../api/research-model.ts';
import {
    flattenResults, searchEverything, type SearchableCommand, type SearchResultItem,
} from './search-model.ts';

export function useGlobalSearch(options: {
    api: GeoContextApi;
    studies: () => ResearchStudy[];
    materials: () => Material[];
    commands: () => SearchableCommand[];
    onExpired: () => void;
}) {
    const query = ref('');
    const hits = ref<Hit[]>([]);
    const searching = ref(false);
    const activeKey = ref('');
    let timer: ReturnType<typeof setTimeout> | undefined;
    let request = 0;

    const results = computed(() => searchEverything(query.value, {
        studies: options.studies(),
        materials: options.materials(),
        commands: options.commands(),
        hits: hits.value,
    }));
    const flat = computed(() => flattenResults(results.value));
    const activeItem = computed(() => flat.value.find(item => item.key === activeKey.value) ?? flat.value[0]);

    function resetHits() {
        hits.value = [];
        searching.value = false;
    }

    watch(query, value => {
        const text = value.trim();
        if (timer) clearTimeout(timer);
        const current = ++request;
        if (text.length < 2) {
            resetHits();
            return;
        }
        searching.value = true;
        timer = setTimeout(async () => {
            try {
                const found = await options.api.search(text, 'fulltext');
                if (current === request && query.value.trim() === text) hits.value = found;
            } catch (error) {
                if (current === request) hits.value = [];
                if (error instanceof ApiError && error.status === 401) options.onExpired();
            } finally {
                if (current === request) searching.value = false;
            }
        }, 220);
    });

    watch(flat, items => {
        if (!items.some(item => item.key === activeKey.value)) activeKey.value = items[0]?.key ?? '';
    });

    function move(by: number) {
        const items = flat.value;
        if (!items.length) return;
        const index = Math.max(0, items.findIndex(item => item.key === activeItem.value?.key));
        const next = (index + by + items.length) % items.length;
        activeKey.value = items[next].key;
    }
    function activate(item?: SearchResultItem) {
        return item ?? activeItem.value;
    }
    function clearQuery() {
        query.value = '';
        resetHits();
    }
    function focusFirst() {
        activeKey.value = flat.value[0]?.key ?? '';
    }
    onUnmounted(() => { if (timer) clearTimeout(timer); });

    return {
        query, hits, searching, results, flat, activeKey, activeItem,
        move, activate, clearQuery, focusFirst,
    };
}
