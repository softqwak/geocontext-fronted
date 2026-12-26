<script setup lang="ts">
import { computed, onUnmounted, ref } from 'vue';
import { shortIdentifier } from './identity.ts';
import Icon from './Icon.vue';

const props = defineProps<{ value: string; label?: string; full?: boolean; compact?: boolean }>();
const shown = computed(() => props.full ? props.value : shortIdentifier(props.value));
const copied = ref(false);
let timer: ReturnType<typeof setTimeout> | undefined;

async function writeClipboard() {
    if (navigator.clipboard?.writeText) {
        try {
            await navigator.clipboard.writeText(props.value);
            return true;
        } catch { /* Попробуем запасной способ ниже. */ }
    }
    try {
        const area = document.createElement('textarea');
        area.value = props.value;
        area.setAttribute('readonly', '');
        area.style.position = 'fixed';
        area.style.opacity = '0';
        document.body.appendChild(area);
        area.select();
        const ok = document.execCommand('copy');
        area.remove();
        return ok;
    } catch {
        return false;
    }
}

async function copy() {
    if (!await writeClipboard()) return;
    copied.value = true;
    clearTimeout(timer);
    timer = setTimeout(() => { copied.value = false; }, 1500);
}
onUnmounted(() => clearTimeout(timer));
</script>

<template>
    <span class="identifier-wrap" :class="{ 'identifier-wrap--compact': compact }">
        <button type="button" class="copy-btn" :class="{ 'copy-btn--compact': compact }"
            :title="copied ? 'Скопировано' : 'Копировать ' + (label || 'идентификатор')"
            :aria-label="'Копировать ' + (label || 'идентификатор')" @click="copy">
            <Icon :name="copied ? 'check' : 'copy'" :size="compact ? 14 : 12" />
            <span v-if="!compact">{{ copied ? 'Скопировано' : 'Копировать' }}</span>
        </button>
        <code class="identifier" :class="{ 'identifier--compact': compact }" :title="props.value">{{ shown }}</code>
    </span>
</template>
