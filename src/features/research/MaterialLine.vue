<script setup lang="ts">
import { computed, ref } from 'vue';
import { NModal } from 'naive-ui';
import {
    indexStatusLabels, materialHasNewer, materialKindLabels, versionLabel,
    type MaterialVersion,
} from '../../api/research-model.ts';
import AgentChip from '../../shared/AgentChip.vue';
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
const updateOpen = ref(false);

function acceptUpdate() {
    if (!props.updatable || props.readonlyReason) return;
    updateOpen.value = false;
    emit('update', props.material);
}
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
                <AgentChip :agent="material.author" :signature="signature" compact />
                <PolicyBadge v-if="showPolicy" :policy="material.policy" :rights="material.rights" :status="material.status" compact />
            </div>
            <div v-if="hasUpdate || material.kind === 'geojson' || removable" class="material-line__actions">
                <button v-if="material.kind === 'geojson'" type="button" class="small-btn"
                    @click="emit('showMap', material)">
                    <Icon name="map" :size="13" />Показать на карте
                </button>
                <button v-if="hasUpdate" type="button" class="version-update-link"
                    :title="'Открыть предложение о новой редакции материала ' + material.name"
                    @click="updateOpen = true">
                    <Icon name="circle-alert" :size="14" />Доступна новая редакция
                </button>
                <button v-if="removable" type="button" class="small-btn small-btn--danger" :disabled="!!readonlyReason"
                    :title="readonlyReason || 'Удалить материал из вопроса'"
                    :aria-label="'Удалить материал ' + material.name + ' из вопроса'"
                    @click="emit('remove', material)">
                    <Icon name="trash-2" :size="13" />Удалить
                </button>
            </div>
        </div>

        <n-modal v-model:show="updateOpen" preset="card" title="Доступна новая редакция" style="width:min(540px,95vw)">
            <div class="stack version-dialog">
                <div class="version-dialog__head">
                    <span class="version-dialog__icon"><Icon name="circle-alert" :size="20" /></span>
                    <div>
                        <strong>{{ material.name }}</strong>
                        <small>
                            К вопросу привязана редакция {{ versionLabel(material.version) }},
                            доступна редакция {{ versionLabel(material.latestVersion) }}.
                        </small>
                    </div>
                </div>
                <p>
                    Сначала ознакомьтесь с новой редакцией. Если она подходит, примите её, и в вопросе будет
                    использована редакция {{ versionLabel(material.latestVersion) }}.
                </p>
                <p v-if="updatable && readonlyReason" class="palette-error" role="alert">{{ readonlyReason }}</p>
                <div class="actions">
                    <button v-if="updatable" type="button" class="small-btn small-btn--primary"
                        :disabled="!!readonlyReason" :title="readonlyReason || 'Принять новую редакцию материала'"
                        @click="acceptUpdate">
                        <Icon name="check" :size="13" />Принять редакцию {{ versionLabel(material.latestVersion) }}
                    </button>
                    <router-link class="small-btn"
                        :to="{ name: 'material', params: { id: material.id, version: String(material.latestVersion) } }"
                        target="_blank" rel="noopener" title="Открыть новую редакцию для ознакомления">
                        <Icon name="eye" :size="14" />Ознакомиться
                    </router-link>
                    <button type="button" class="small-btn" @click="updateOpen = false">Отмена</button>
                </div>
            </div>
        </n-modal>
    </div>
</template>
