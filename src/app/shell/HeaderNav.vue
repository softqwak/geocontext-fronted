<script setup lang="ts">
import { computed } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import { NDropdown } from 'naive-ui';
import Icon from '../../shared/Icon.vue';
import { activeSection, isNavActive, primaryNav, secondaryNav } from './navigation.ts';

const route = useRoute();
const router = useRouter();
const secondaryActive = computed(() => secondaryNav.some(item => item.id === activeSection(route.path)));
const moreOptions = secondaryNav.map(item => ({ key: item.path, label: item.label }));
function openMore(path: string) {
    void router.push(path);
}
</script>

<template>
    <nav class="header-nav" aria-label="Разделы сайта">
        <router-link v-for="item in primaryNav" :key="item.id" :to="item.path"
            class="header-nav__link" :class="{ active: isNavActive(item, route.path) }"
            :title="item.id === 'account' ? 'Личный кабинет' : undefined">
            <Icon :name="item.icon" :size="15" />
            <span>{{ item.label }}</span>
        </router-link>
        <n-dropdown trigger="click" :options="moreOptions" placement="bottom-start" @select="openMore">
            <button type="button" class="header-nav__link header-nav__more"
                :class="{ active: secondaryActive }" aria-haspopup="menu">
                <Icon name="ellipsis" :size="15" />
                <span>Ещё</span>
                <Icon name="chevron-down" :size="12" />
            </button>
        </n-dropdown>
    </nav>
</template>
