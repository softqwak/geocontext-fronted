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
    <section class="account-stub" aria-labelledby="account-copies-title">
        <h2 id="account-copies-title">Копии</h2>
        <p>Копии и резервные хранилища пока не подключены к API. В рабочем режиме фиктивные данные не показываются.</p>
        <p class="account-stub-state">Не подключено: раздел копий ожидает появления API.</p>
        <p v-if="demo" class="meta">
            В демо-режиме здесь может появиться помеченный пример копий после подключения этапа 5.
        </p>
    </section>
</template>
