<script setup lang="ts">
import { computed } from 'vue';
import { useRoute } from 'vue-router';
import Icon from '../../shared/Icon.vue';
import { activeSection, isNavActive, primaryNav } from './navigation.ts';

const emit = defineEmits<{ search: []; more: [] }>();
const route = useRoute();
const tabs = computed(() => primaryNav.filter(item => item.id !== 'account'));
const section = computed(() => activeSection(route.path));
</script>

<template>
    <nav class="mobile-tabs" aria-label="Основная навигация">
        <router-link v-for="item in tabs" :key="item.id" :to="item.path"
            class="mobile-tab" :class="{ active: isNavActive(item, route.path) }">
            <Icon :name="item.icon" :size="21" />
            <span>{{ item.label }}</span>
        </router-link>
        <button type="button" class="mobile-tab" @click="emit('search')">
            <Icon name="search" :size="21" />
            <span>Поиск</span>
        </button>
        <button type="button" class="mobile-tab" :class="{ active: ['account', 'explorer', 'properties', 'diagnostics', 'settings'].includes(section) }"
            @click="emit('more')">
            <Icon name="menu" :size="21" />
            <span>Ещё</span>
        </button>
    </nav>
</template>
