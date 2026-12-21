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
    <section class="account-stub" aria-labelledby="account-rag-title">
        <h2 id="account-rag-title">RAG</h2>
        <p>Раздел конфигурации RAG ещё не подключён. Его заменит компонент этапа 6.</p>
        <p class="account-stub-state">Не подключено: настройки RAG появятся после интеграции этапа 6.</p>
        <p class="meta">
            {{ capabilities.manageRag
                ? 'Управление RAG доступно владельцу установки.'
                : 'Только просмотр: управление RAG доступно владельцу установки.' }}
        </p>
        <p v-if="demo" class="meta">
            В демо-режиме форма RAG и ключи LLM будут показаны с явной пометкой после подключения этапа 6.
        </p>
    </section>
</template>
