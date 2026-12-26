<script setup lang="ts">
import { NModal } from 'naive-ui';
import Icon from './Icon.vue';

withDefaults(defineProps<{
    show: boolean;
    title: string;
    message?: string;
    confirmLabel?: string;
    cancelLabel?: string;
    busy?: boolean;
    danger?: boolean;
}>(), {
    message: '',
    confirmLabel: 'Подтвердить',
    cancelLabel: 'Отмена',
    busy: false,
    danger: false,
});
const emit = defineEmits<{ 'update:show': [value: boolean]; confirm: []; cancel: [] }>();

function close() {
    emit('update:show', false);
    emit('cancel');
}
function submit() {
    emit('confirm');
}
</script>

<template>
    <n-modal :show="show" preset="card" :title="title" style="width:min(500px,95vw)"
        @update:show="value => { if (!value) close(); }">
        <div v-if="show" class="confirm-dialog">
            <div class="confirm-dialog__body">
                <span class="confirm-dialog__icon" :class="{ 'confirm-dialog__icon--danger': danger }">
                    <Icon name="circle-alert" :size="20" />
                </span>
                <div class="confirm-dialog__text">
                    <strong v-if="message">{{ message }}</strong>
                    <slot />
                </div>
            </div>
            <div class="actions confirm-dialog__actions">
                <button type="button" class="small-btn" :class="danger ? 'small-btn--danger' : 'small-btn--primary'"
                    :disabled="busy" @click="submit">
                    <Icon name="check" :size="14" />{{ busy ? 'Выполнение...' : confirmLabel }}
                </button>
                <button type="button" class="small-btn" :disabled="busy" @click="close">
                    <Icon name="x" :size="14" />{{ cancelLabel }}
                </button>
            </div>
        </div>
    </n-modal>
</template>
