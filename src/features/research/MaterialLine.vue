<script setup lang="ts">
import { computed } from 'vue';
import {
    indexStatusLabels, materialHasNewer, materialKindLabels, versionLabel,
    type MaterialVersion,
} from '../../api/research-model.ts';
import AuthorChip from './AuthorChip.vue';
import PolicyBadge from './PolicyBadge.vue';
import Icon from '../../shared/Icon.vue';

const props = withDefaults(defineProps<{
    material: MaterialVersion;
    removable?: boolean;
    updatable?: boolean;
    readonlyReason?: string;
    showPolicy?: boolean;
    compact?: boolean;
}>(), {
    removable: false,
    updatable: false,
    readonlyReason: '',
    showPolicy: false,
    compact: false,
});
const emit = defineEmits<{
    preview: [material: MaterialVersion];
    showMap: [material: MaterialVersion];
    update: [material: MaterialVersion];
    remove: [material: MaterialVersion];
}>();
const signature = computed(() => props.material.signatures.at(-1));
const hasUpdate = computed(() => materialHasNewer(props.material));
</script>

<template>
    <div class="material-line" :class="{ compact }">
        <span class="material-line__icon" aria-hidden="true">
            <Icon :name="material.kind === 'geojson' ? 'map' : 'file-text'" :size="15" />
        </span>
        <div class="material-line__body">
            <div class="material-line__title">
                <button type="button" class="link-btn" :title="'Открыть предпросмотр: ' + material.name"
                    @click="emit('preview', material)">{{ material.name }}</button>
                <span class="material-line__version">ред. {{ versionLabel(material.version) }}</span>
                <span v-if="material.kind === 'geojson' && material.hasGeometry" class="status-pill success" title="Есть геометрия">
                    <Icon name="map" :size="11" />Геометрия
                </span>
            </div>
            <div class="material-line__meta">
                <span>{{ materialKindLabels[material.kind] }}</span>
                <span v-if="material.indexStatus" :class="'index-' + material.indexStatus">{{ indexStatusLabels[material.indexStatus] }}</span>
                <AuthorChip :agent="material.author" :signature="signature" compact />
                <PolicyBadge v-if="showPolicy" :policy="material.policy" :rights="material.rights" :status="material.status" compact />
            </div>
            <div v-if="hasUpdate || material.kind === 'geojson' || removable" class="material-line__actions">
                <button v-if="material.kind === 'geojson'" type="button" class="small-btn"
                    @click="emit('showMap', material)">
                    <Icon name="map" :size="13" />Показать на карте
                </button>
                <template v-if="hasUpdate">
                    <small>Доступна редакция {{ versionLabel(material.latestVersion) }}</small>
                    <button v-if="updatable" type="button" class="small-btn" :disabled="!!readonlyReason"
                        :title="readonlyReason || 'Обновить версию материала в вопросе'"
                        @click="emit('update', material)">Обновить до версии {{ versionLabel(material.latestVersion) }}</button>
                </template>
                <button v-if="removable" type="button" class="small-btn small-btn--danger" :disabled="!!readonlyReason"
                    :title="readonlyReason || 'Удалить материал из вопроса'"
                    :aria-label="'Удалить материал ' + material.name + ' из вопроса'"
                    @click="emit('remove', material)">
                    <Icon name="trash-2" :size="13" />Удалить
                </button>
            </div>
        </div>
    </div>
</template>
