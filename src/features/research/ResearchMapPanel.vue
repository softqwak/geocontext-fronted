<script setup lang="ts">
import GeoMapView, { type MapLayer } from '../map/GeoMapView.vue';

defineProps<{
    layers: MapLayer[];
    activeIds: string[];
}>();
</script>

<template>
    <section class="map-page" aria-labelledby="research-map-title">
        <header class="map-page__head">
            <div>
                <h2 id="research-map-title">Карта <span class="count">{{ layers.length }}</span></h2>
                <p>Слои GeoJSON из вопросов исследования. Отметьте слои, чтобы показать или скрыть их.</p>
            </div>
        </header>
        <GeoMapView v-if="layers.length" :layers="layers" :active-ids="activeIds" mode="full" />
        <p v-else class="map-page__empty">
            Добавьте GeoJSON к вопросу, чтобы увидеть слой на карте.
        </p>
    </section>
</template>
