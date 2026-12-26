<script setup lang="ts">
import Icon from '../../shared/Icon.vue';

withDefaults(defineProps<{ title?: string }>(), { title: 'Геоконтекст' });
</script>

<template>
    <router-link class="header-brand" to="/" aria-label="Геоконтекст, на главную" title="На главную">
        <span class="header-brand__logo"><Icon name="layers" :size="18" /></span>
        <span class="header-brand__title">{{ title }}</span>
    </router-link>
</template>
