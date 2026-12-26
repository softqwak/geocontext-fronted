<script setup lang="ts">
import { useRoute } from 'vue-router';
import Icon from '../../shared/Icon.vue';
import { desktopNav, isNavActive } from './navigation.ts';

const route = useRoute();
</script>

<template>
    <nav class="header-nav" aria-label="Разделы сайта">
        <router-link v-for="item in desktopNav" :key="item.id" :to="item.path"
            class="header-tool header-tool--icon header-tool--nav" :class="{ active: isNavActive(item, route.path) }"
            :aria-label="item.label" :title="item.label">
            <Icon :name="item.icon" :size="17" />
        </router-link>
    </nav>
</template>
