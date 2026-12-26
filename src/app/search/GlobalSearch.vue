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
const overlayInput = ref<HTMLInputElement>();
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

function openOverlay() {
    overlay.value = true;
    clearQuery();
    focusFirst();
    void nextTick(() => overlayInput.value?.focus());
}
function closeOverlay() {
    if (!overlay.value) return;
    overlay.value = false;
    clearQuery();
}
function setActive(key: string) {
    activeKey.value = key;
}
function openSearch() {
    openOverlay();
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
    closeOverlay();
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
        closeOverlay();
    }
}
function globalSearchShortcut(event: KeyboardEvent) {
    if (event.defaultPrevented || event.ctrlKey || event.metaKey || event.altKey) return;
    if (event.key !== '/') return;
    const target = event.target as HTMLElement | null;
    if (target && (/^(INPUT|TEXTAREA|SELECT)$/.test(target.tagName) || target.isContentEditable)) return;
    event.preventDefault();
    openOverlay();
}
onMounted(() => {
    window.addEventListener('keydown', globalSearchShortcut);
});
onUnmounted(() => {
    window.removeEventListener('keydown', globalSearchShortcut);
});
defineExpose({ openSearch });
</script>

<template>
    <button v-if="compact" type="button" class="header-tool header-tool--icon" aria-label="Поиск по всему сайту"
        title="Поиск по всему сайту (/)" @click="openOverlay">
        <Icon name="search" :size="17" />
    </button>
    <button v-else type="button" class="global-search__trigger" aria-label="Поиск по всему сайту"
        aria-haspopup="dialog" title="Поиск по всему сайту (/)" @click="openOverlay">
        <Icon name="search" :size="16" />
        <span class="global-search__placeholder">Поиск по всему</span>
        <kbd>/</kbd>
    </button>

    <Teleport to="body">
        <div v-if="overlay" class="search-overlay" :class="{ 'search-overlay--compact': compact }" role="dialog"
            aria-modal="true" aria-label="Поиск по всему сайту" @pointerdown.self="closeOverlay">
            <div class="search-overlay__panel">
                <header class="search-overlay__head">
                    <button v-if="compact" type="button" class="icon-btn search-overlay__back" aria-label="Назад"
                        title="Закрыть поиск" @click="closeOverlay">
                        <Icon name="arrow-left" :size="19" />
                    </button>
                    <div class="global-search__box global-search__box--open">
                        <Icon name="search" :size="17" />
                        <input ref="overlayInput" v-model="query" type="search" role="combobox"
                            aria-label="Поиск по всему сайту" aria-autocomplete="list" aria-expanded="true"
                            placeholder="Поиск по исследованиям, материалам и разделам" @input="focusFirst()"
                            @keydown="keys" />
                        <button v-if="query" type="button" class="icon-btn global-search__clear"
                            aria-label="Очистить поиск" title="Очистить"
                            @click="clearQuery(); focusFirst(); overlayInput?.focus()">
                            <Icon name="x" :size="14" />
                        </button>
                    </div>
                    <button v-if="!compact" type="button" class="icon-btn search-overlay__close"
                        aria-label="Закрыть поиск" title="Закрыть поиск (Esc)" @click="closeOverlay">
                        <Icon name="x" :size="17" />
                    </button>
                </header>
                <div class="search-overlay__body">
                    <GlobalSearchResults :groups="results" :active-key="activeKey" :searching="searching"
                        :query="query" @pick="pick" @hover="setActive" />
                </div>
                <footer class="global-search__hint">
                    <span>Стрелки: выбор</span>
                    <span>Enter: открыть</span>
                    <span>Esc: закрыть</span>
                </footer>
            </div>
        </div>
    </Teleport>
</template>
