<script setup lang="ts">
import { computed, nextTick, ref, useId, watch } from 'vue';
import Icon from './Icon.vue';
import { pickerGroups, pickerItems, type SearchPickerOption } from './search-picker.ts';

const props = withDefaults(defineProps<{
    modelValue?: string;
    options: SearchPickerOption[];
    inputId?: string;
    placeholder?: string;
    label: string;
    emptyText?: string;
    disabled?: boolean;
}>(), {
    modelValue: '',
    inputId: undefined,
    placeholder: 'Найти',
    emptyText: 'Ничего не найдено',
    disabled: false,
});
const emit = defineEmits<{ 'update:modelValue': [value: string] }>();

const uid = useId();
const listId = 'search-picker-' + uid;
const root = ref<HTMLElement>();
const input = ref<HTMLInputElement>();
const open = ref(false);
const display = ref('');
const active = ref(0);

const selected = computed(() => props.options.find(option => option.value === props.modelValue));
const selectedLabel = computed(() => selected.value?.label ?? '');
const searching = computed(() => {
    const query = display.value.trim().toLowerCase();
    return query.length > 0 && query !== selectedLabel.value.trim().toLowerCase();
});
const groups = computed(() => pickerGroups(props.options, searching.value ? display.value : ''));
const flat = computed(() => pickerItems(groups.value));

watch(selectedLabel, label => {
    if (!open.value) display.value = label;
}, { immediate: true });

watch(flat, items => {
    if (active.value >= items.length) active.value = Math.max(0, items.length - 1);
});

function optionId(option: SearchPickerOption) {
    return listId + '-' + option.value.replace(/[^A-Za-z0-9_-]/g, '_');
}

function scrollActive() {
    void nextTick(() => {
        root.value?.querySelector<HTMLElement>('.search-picker__option--active')?.scrollIntoView({ block: 'nearest' });
    });
}

function openList() {
    if (props.disabled) return;
    open.value = true;
    const index = flat.value.findIndex(option => option.value === props.modelValue);
    active.value = index >= 0 ? index : 0;
    scrollActive();
}

function close() {
    open.value = false;
    display.value = selectedLabel.value;
    active.value = 0;
}

function choose(option?: SearchPickerOption) {
    if (!option) return;
    open.value = false;
    display.value = option.label;
    emit('update:modelValue', option.value);
    input.value?.blur();
}

function clear() {
    display.value = '';
    open.value = true;
    active.value = 0;
    input.value?.focus();
}

function setActive(option: SearchPickerOption) {
    const index = flat.value.findIndex(item => item.value === option.value);
    if (index >= 0) active.value = index;
}

function onInput() {
    open.value = true;
    active.value = 0;
}

function move(delta: number) {
    if (!flat.value.length) return;
    active.value = (active.value + delta + flat.value.length) % flat.value.length;
    scrollActive();
}

function onKeydown(event: KeyboardEvent) {
    if (event.key === 'ArrowDown') {
        event.preventDefault();
        if (!open.value) openList();
        else move(1);
    } else if (event.key === 'ArrowUp') {
        event.preventDefault();
        if (!open.value) openList();
        else move(-1);
    } else if (event.key === 'Enter') {
        if (!open.value) return;
        event.preventDefault();
        choose(flat.value[active.value]);
    } else if (event.key === 'Escape') {
        if (!open.value) return;
        event.preventDefault();
        close();
        input.value?.blur();
    } else if (event.key === 'Tab') {
        close();
    }
}
</script>

<template>
    <div ref="root" class="search-picker" :class="{ 'search-picker--open': open, 'search-picker--disabled': disabled }">
        <div class="search-picker__field">
            <Icon name="search" :size="15" />
            <input :id="inputId" ref="input" v-model="display" type="search" role="combobox" autocomplete="off"
                :aria-label="label" :placeholder="placeholder" aria-autocomplete="list"
                :aria-expanded="open" :aria-controls="listId"
                :aria-activedescendant="open && flat[active] ? optionId(flat[active]) : undefined"
                :disabled="disabled" @focus="openList" @click="openList" @input="onInput"
                @keydown="onKeydown" @blur="close" />
            <button v-if="open && display" type="button" class="icon-btn search-picker__clear"
                aria-label="Очистить поиск" title="Очистить" @mousedown.prevent @click="clear">
                <Icon name="x" :size="13" />
            </button>
            <Icon v-else name="chevron-down" :size="14" class="search-picker__chevron" />
        </div>

        <div v-if="open" :id="listId" class="search-picker__panel" role="listbox" :aria-label="label">
            <p v-if="!flat.length" class="search-picker__empty">{{ emptyText }}</p>
            <div v-for="group in groups" :key="group.label || '_'" class="search-picker__group">
                <div v-if="group.label" class="search-picker__group-label" role="presentation">{{ group.label }}</div>
                <button v-for="option in group.items" :id="optionId(option)" :key="option.value" type="button"
                    class="search-picker__option"
                    :class="{
                        'search-picker__option--active': flat[active]?.value === option.value,
                        'search-picker__option--selected': option.value === modelValue,
                    }"
                    role="option" :aria-selected="option.value === modelValue"
                    @mousedown.prevent @click="choose(option)" @mousemove="setActive(option)">
                    <span v-if="option.icon" class="search-picker__icon"><Icon :name="option.icon" :size="15" /></span>
                    <span class="search-picker__text">
                        <strong>{{ option.label }}</strong>
                        <small v-if="option.meta">{{ option.meta }}</small>
                    </span>
                    <Icon v-if="option.value === modelValue" name="check" :size="14" />
                </button>
            </div>
        </div>
    </div>
</template>

<style scoped>
.search-picker { position: relative; min-width: 0; }
.search-picker__field {
    display: flex;
    align-items: center;
    gap: 7px;
    height: var(--btn-height, 32px);
    min-height: var(--btn-height, 32px);
    padding: 0 9px;
    border: 1px solid var(--line);
    border-radius: var(--radius);
    background: var(--panel);
    color: var(--muted);
    font-size: .92em;
    transition: border-color .12s ease, box-shadow .12s ease;
}
.search-picker--open .search-picker__field,
.search-picker__field:focus-within {
    border-color: var(--primary);
    box-shadow: 0 0 0 2px color-mix(in srgb, var(--primary) 16%, transparent);
}
.search-picker__field > input {
    flex: 1 1 auto;
    min-width: 0;
    min-height: 0;
    padding: 0;
    border: 0;
    background: transparent;
    box-shadow: none;
    color: var(--text);
    outline: none;
}
.search-picker__field > input::-webkit-search-cancel-button { display: none; }
.search-picker__field > input:focus-visible { outline: none; }
.search-picker__clear { min-width: 24px; min-height: 24px; padding: 2px; border-radius: 6px; color: var(--muted); }
.search-picker__clear:hover:not(:disabled) { color: var(--text); background: var(--hover); }
.search-picker__chevron { flex: none; }
.search-picker__panel {
    position: absolute;
    top: calc(100% + 6px);
    left: 0;
    right: 0;
    z-index: 40;
    min-width: min(100%, 300px);
    max-height: min(320px, 58dvh);
    overflow: auto;
    padding: 6px;
    border: 1px solid var(--line);
    border-radius: 10px;
    background: var(--panel);
    box-shadow: var(--shadow);
    scrollbar-width: thin;
}
.search-picker__group { display: grid; gap: 2px; }
.search-picker__group + .search-picker__group { margin-top: 4px; padding-top: 4px; border-top: 1px solid var(--line-soft); }
.search-picker__group-label {
    padding: 5px 8px 3px;
    color: var(--muted);
    font-size: .72em;
    font-weight: 700;
    letter-spacing: .06em;
    text-transform: uppercase;
}
.search-picker__option {
    width: 100%;
    display: flex;
    align-items: center;
    gap: 9px;
    min-height: 0;
    padding: 7px 8px;
    border: 1px solid transparent;
    border-radius: 8px;
    background: transparent;
    color: var(--text);
    text-align: left;
    white-space: normal;
}
.search-picker__option:hover:not(:disabled),
.search-picker__option--active {
    background: var(--hover);
}
.search-picker__option--selected,
.search-picker__option--selected:hover:not(:disabled),
.search-picker__option--selected.search-picker__option--active {
    background: var(--surface-2);
    border-color: transparent;
}
.search-picker__option > .icon { color: var(--muted); flex: none; }
.search-picker__icon {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    width: 28px;
    height: 28px;
    flex: none;
    border: 1px solid var(--line-soft);
    border-radius: 8px;
    background: var(--surface);
    color: var(--muted);
}
.search-picker__option--active .search-picker__icon,
.search-picker__option--selected .search-picker__icon {
    color: var(--text);
    background: var(--panel);
    border-color: var(--line);
}
.search-picker__text { flex: 1 1 auto; min-width: 0; display: grid; gap: 1px; }
.search-picker__text strong { font-size: .93em; font-weight: 600; overflow-wrap: anywhere; }
.search-picker__text small { color: var(--muted); font-size: .8em; line-height: 1.35; }
.search-picker__empty { padding: 14px 10px; color: var(--muted); text-align: center; font-size: .9em; }
</style>
