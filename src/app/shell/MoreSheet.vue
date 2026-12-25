<script setup lang="ts">
import { useRouter } from 'vue-router';
import Icon from '../../shared/Icon.vue';
import { secondaryNav } from './navigation.ts';

const props = defineProps<{ show: boolean; demo: boolean; agent: string }>();
const emit = defineEmits<{ close: []; logout: [] }>();
const router = useRouter();
const links = [
    { label: 'Личный кабинет', path: '/account', icon: 'user' as const },
    ...secondaryNav,
];
function go(path: string) {
    emit('close');
    void router.push(path);
}
function logout() {
    emit('close');
    emit('logout');
}
</script>

<template>
    <Teleport to="body">
        <div v-if="props.show" class="more-sheet" role="dialog" aria-modal="true" aria-label="Навигация"
            @pointerdown.self="emit('close')">
            <div class="more-sheet__panel">
                <header class="more-sheet__head">
                    <div>
                        <strong>{{ agent }}</strong>
                        <small v-if="demo">Демо</small>
                    </div>
                    <button type="button" class="icon-btn" aria-label="Закрыть меню" title="Закрыть"
                        @click="emit('close')">
                        <Icon name="x" :size="18" />
                    </button>
                </header>
                <nav class="more-sheet__links" aria-label="Все разделы">
                    <button v-for="item in links" :key="item.path" type="button" class="more-sheet__item"
                        @click="go(item.path)">
                        <span class="more-sheet__icon"><Icon :name="item.icon" :size="18" /></span>
                        <span>{{ item.label }}</span>
                    </button>
                </nav>
                <button type="button" class="more-sheet__item more-sheet__logout" @click="logout">
                    <span class="more-sheet__icon"><Icon name="log-out" :size="18" /></span>
                    <span>Выйти</span>
                </button>
            </div>
        </div>
    </Teleport>
</template>
