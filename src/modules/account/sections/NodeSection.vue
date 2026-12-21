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
    <section class="account-stub" aria-labelledby="account-node-title">
        <h2 id="account-node-title">Узел</h2>
        <p>Раздел состояния узла и карты сервисов ещё не подключён. Его заменит компонент этапа 5.</p>
        <p class="account-stub-state">Не подключено: экран мониторинга узла появится после интеграции этапа 5.</p>
        <p class="meta">
            Просмотр состояния узла: доступен.
            Управление узлом: {{ capabilities.manageNode ? 'доступно владельцу установки.' : 'только просмотр, изменения доступны владельцу установки.' }}
        </p>
        <p v-if="demo" class="meta">
            В демо-режиме раздел покажет помеченный синтетический пример только после подключения этапа 5.
        </p>
    </section>
</template>
