<script setup lang="ts">
import type { GeoContextApi } from '../../../api/api.ts';
import type { Capabilities } from '../../../api/contract.ts';

defineProps<{
    api: GeoContextApi;
    capabilities: Capabilities;
    demo: boolean;
}>();
</script>

<template>
    <section class="account-stub" aria-labelledby="account-links-title">
        <h2 id="account-links-title">Связи</h2>
        <p>Внешние связи узла пока не подключены к API. В рабочем режиме фиктивные связи не показываются.</p>
        <p class="account-stub-state">Не подключено: раздел внешних связей ожидает появления API.</p>
        <p v-if="demo" class="meta">
            В демо-режиме здесь может появиться помеченный пример связей после подключения этапа 5.
        </p>
    </section>
</template>
