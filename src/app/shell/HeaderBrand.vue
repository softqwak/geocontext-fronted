<script setup lang="ts">
import Icon from '../../shared/Icon.vue';

defineProps<{ demo: boolean }>();
</script>

<template>
    <router-link class="header-brand" to="/" aria-label="Геоконтекст">
        <Icon name="layers" :size="19" />
        <span class="header-brand__name">Геоконтекст</span>
        <small v-if="demo" class="demo">Демо</small>
    </router-link>
</template>
