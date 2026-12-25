<script setup lang="ts">
import { nextTick, onMounted, onUnmounted, ref } from 'vue';
import { useRouter } from 'vue-router';
import type { GeoContextApi } from '../../api/api.ts';
import type { Material } from '../../api/contract.ts';
import type { ResearchStudy } from '../../api/research-model.ts';
import Icon from '../../shared/Icon.vue';
import GlobalSearchResults from './GlobalSearchResults.vue';
import { useGlobalSearch } from './useGlobalSearch.ts';
import type { SearchableCommand, SearchResultItem } from './search-model.ts';

type SearchCommand = SearchableCommand & { execute?: () => unknown };

const props = defineProps<{
    api: GeoContextApi;
    studies: ResearchStudy[];
    materials: Material[];
    commands: SearchCommand[];
    compact?: boolean;
}>();
const emit = defineEmits<{ expired: [] }>();
const router = useRouter();
const root = ref<HTMLElement>();
const input = ref<HTMLInputElement>();
const overlayInput = ref<HTMLInputElement>();
const open = ref(false);
const overlay = ref(false);

const {
    query, searching, results, activeKey, activeItem, move, activate, clearQuery, focusFirst,
} = useGlobalSearch({
    api: props.api,
    studies: () => props.studies,
    materials: () => props.materials,
    commands: () => props.commands,
    onExpired: () => emit('expired'),
});

function close() {
    open.value = false;
}
function setActive(key: string) {
    activeKey.value = key;
}
function openOverlay() {
    overlay.value = true;
    clearQuery();
    focusFirst();
    void nextTick(() => overlayInput.value?.focus());
}
async function closeOverlay() {
    overlay.value = false;
    clearQuery();
    open.value = false;
}
function openSearch() {
    if (props.compact) openOverlay();
    else {
        open.value = true;
        void nextTick(() => input.value?.focus());
    }
}
function pick(item?: SearchResultItem) {
    const target = activate(item);
    if (!target) return;
    if (target.kind === 'command') {
        const command = props.commands.find(entry => entry.label === target.commandLabel);
        if (!command || command.disabled) return;
        closeOverlay();
        command.execute?.();
        return;
    }
    void closeOverlay();
    void router.push(target.path);
}
function keys(event: KeyboardEvent) {
    if (event.key === 'ArrowDown') {
        event.preventDefault();
        move(1);
    } else if (event.key === 'ArrowUp') {
        event.preventDefault();
        move(-1);
    } else if (event.key === 'Enter') {
        event.preventDefault();
        pick();
    } else if (event.key === 'Escape') {
        event.preventDefault();
        if (props.compact) void closeOverlay();
        else { close(); input.value?.blur(); }
    }
}
function outside(event: PointerEvent) {
    if (!open.value || !root.value) return;
    if (!root.value.contains(event.target as Node)) close();
}
function globalSearchShortcut(event: KeyboardEvent) {
    if (event.defaultPrevented || event.ctrlKey || event.metaKey || event.altKey) return;
    if (event.key !== '/') return;
    const target = event.target as HTMLElement | null;
    if (target && (/^(INPUT|TEXTAREA|SELECT)$/.test(target.tagName) || target.isContentEditable)) return;
    event.preventDefault();
    openSearch();
}
onMounted(() => {
    document.addEventListener('pointerdown', outside);
    window.addEventListener('keydown', globalSearchShortcut);
});
onUnmounted(() => {
    document.removeEventListener('pointerdown', outside);
    window.removeEventListener('keydown', globalSearchShortcut);
});
defineExpose({ openSearch });
</script>

<template>
    <div v-if="!compact" ref="root" class="global-search">
        <div class="global-search__box" :class="{ 'global-search__box--open': open }">
            <Icon name="search" :size="16" />
            <input ref="input" v-model="query" type="search" role="combobox" aria-label="Поиск по всему сайту"
                aria-autocomplete="list" :aria-expanded="open" placeholder="Поиск по всему"
                @focus="open = true" @input="focusFirst()" @keydown="keys" />
            <button v-if="query" type="button" class="icon-btn global-search__clear" aria-label="Очистить поиск"
                title="Очистить" @click="clearQuery(); focusFirst(); input?.focus()">
                <Icon name="x" :size="14" />
            </button>
            <kbd v-else class="global-search__kbd">/</kbd>
        </div>
        <div v-if="open" class="global-search__panel">
            <GlobalSearchResults :groups="results" :active-key="activeKey" :searching="searching" :query="query"
                @pick="pick" @hover="setActive" />
            <footer class="global-search__hint">
                <span>Стрелки: выбор</span>
                <span>Enter: открыть</span>
                <span>Esc: закрыть</span>
            </footer>
        </div>
    </div>

    <template v-else>
        <button type="button" class="icon-btn header-action" aria-label="Поиск по всему сайту"
            title="Поиск по всему сайту (/)" @click="openOverlay">
            <Icon name="search" :size="19" />
        </button>
        <Teleport to="body">
            <div v-if="overlay" class="search-overlay" role="dialog" aria-modal="true" aria-label="Поиск по всему сайту"
                @pointerdown.self="closeOverlay">
                <div class="search-overlay__panel">
                    <header class="search-overlay__head">
                        <button type="button" class="icon-btn" aria-label="Назад" title="Закрыть поиск"
                            @click="closeOverlay">
                            <Icon name="arrow-left" :size="19" />
                        </button>
                        <div class="global-search__box global-search__box--open">
                            <Icon name="search" :size="16" />
                            <input ref="overlayInput" v-model="query" type="search" role="combobox"
                                aria-label="Поиск по всему сайту" aria-autocomplete="list" aria-expanded="true"
                                placeholder="Исследования, материалы, разделы" @input="focusFirst()" @keydown="keys" />
                            <button v-if="query" type="button" class="icon-btn global-search__clear"
                                aria-label="Очистить поиск" title="Очистить"
                                @click="clearQuery(); focusFirst(); overlayInput?.focus()">
                                <Icon name="x" :size="14" />
                            </button>
                        </div>
                    </header>
                    <div class="search-overlay__body">
                        <GlobalSearchResults :groups="results" :active-key="activeKey" :searching="searching"
                            :query="query" @pick="pick" @hover="setActive" />
                    </div>
                </div>
            </div>
        </Teleport>
    </template>
</template>
