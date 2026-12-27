<script setup lang="ts">
import { computed, onMounted, onUnmounted } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import AgentAvatar from '../../shared/AgentAvatar.vue';
import Icon from '../../shared/Icon.vue';
import { activeSection, primaryNav, secondaryNav } from './navigation.ts';

const props = defineProps<{ show: boolean; agent: string; agentAvatar?: string | null }>();
const emit = defineEmits<{ close: []; logout: [] }>();
const router = useRouter();
const route = useRoute();
const section = computed(() => activeSection(route.path));

function go(path: string) {
    emit('close');
    void router.push(path);
}
function logout() {
    emit('close');
    emit('logout');
}
function keys(event: KeyboardEvent) {
    if (event.key === 'Escape' && props.show) emit('close');
}
onMounted(() => document.addEventListener('keydown', keys));
onUnmounted(() => document.removeEventListener('keydown', keys));
</script>

<template>
    <Teleport to="body">
        <div v-if="props.show" class="more-sheet" role="dialog" aria-modal="true" aria-label="Навигация"
            @pointerdown.self="emit('close')">
            <aside class="more-sheet__panel">
                <header class="more-sheet__head">
                    <router-link class="more-sheet__brand" to="/" aria-label="Геоконтекст, на главную"
                        title="На главную" @click="emit('close')">
                        <span class="more-sheet__logo"><Icon name="layers" :size="18" /></span>
                    </router-link>
                    <button type="button" class="icon-btn more-sheet__close" aria-label="Закрыть меню"
                        title="Закрыть" @click="emit('close')">
                        <Icon name="x" :size="18" />
                    </button>
                </header>
                <nav class="more-sheet__body" aria-label="Все разделы">
                    <div class="more-sheet__links">
                        <button v-for="item in primaryNav" :key="item.id" type="button" class="more-sheet__item"
                            :class="{ active: section === item.id }" @click="go(item.path)">
                            <Icon :name="item.icon" :size="16" />
                            <span>{{ item.label }}</span>
                        </button>
                    </div>
                    <div class="more-sheet__divider"></div>
                    <div class="more-sheet__links">
                        <button v-for="item in secondaryNav" :key="item.id" type="button" class="more-sheet__item"
                            :class="{ active: section === item.id }" @click="go(item.path)">
                            <Icon :name="item.icon" :size="16" />
                            <span>{{ item.label }}</span>
                        </button>
                    </div>
                    <div class="more-sheet__divider"></div>
                    <div class="more-sheet__account">
                        <span class="more-sheet__avatar"><AgentAvatar :src="agentAvatar" :size="16" /></span>
                        <span class="more-sheet__who">
                            <strong>{{ agent }}</strong>
                            <small>Текущий агент</small>
                        </span>
                    </div>
                    <button type="button" class="more-sheet__item more-sheet__logout" @click="logout">
                        <Icon name="log-out" :size="16" />
                        <span>Выйти</span>
                    </button>
                </nav>
            </aside>
        </div>
    </Teleport>
</template>
