<script setup lang="ts">
import { computed, ref } from 'vue';
import type { Material, VersionRef } from '../../api/contract.ts';
import type { GeoContextApi } from '../../api/api.ts';
import type { ResearchStudy } from '../../api/research-model.ts';
import MaterialActions from '../library/MaterialActions.vue';
import Actions from '../../shared/Actions.vue';
import { resolveResearchActions, type ResearchActionId } from '../research/actions.ts';

const props = defineProps<{
    api: GeoContextApi;
    studies: ResearchStudy[];
    materials: Material[];
    selected?: string;
    editable?: (id: string) => boolean;
}>();
const emit = defineEmits<{
    action: [item: ResearchStudy, cmd: string];
    source: [key: VersionRef];
    filter: [value: string];
    inspect: [key: VersionRef];
    search: [key: VersionRef];
    error: [];
}>();
const query = ref('');
const match = (text: string) => text.toLowerCase().includes(query.value.toLowerCase());
const studyMaterials = (study: ResearchStudy) => study.questions.flatMap(question => question.materials);
const materialsText = (study: ResearchStudy) => studyMaterials(study).map(material => material.name).join(' ');
const groups = computed(() => ['Исследования', 'Избранное', 'Архив'].map(label => ({
    label,
    rows: props.studies.filter(study => study.archived === (label === 'Архив')
        && (label !== 'Избранное' || study.favorite)
        && (match(study.title) || study.questions.some(question => match(question.text)) || match(materialsText(study)))),
})));
const menus = new Map<string, InstanceType<typeof Actions>>();
const menuIds: ResearchActionId[] = ['open', 'properties', 'map', 'runs', 'report', 'rename', 'duplicate',
    'favorite', 'archive', 'materials', 'export', 'delete'];
function menu(study: ResearchStudy) {
    return resolveResearchActions(menuIds, {
        favorite: study.favorite,
        archived: study.archived,
        successfulRun: !!study.latestSuccessfulRunId,
        editable: props.editable ? props.editable(study.id) : undefined,
    }).map(action => ({
        key: action.command,
        label: action.label,
        group: action.group,
        disabled: action.disabled,
        reason: action.reason,
        danger: action.danger,
    }));
}
</script>

<template>
    <div class="tree explorer-tree">
        <label class="explorer-filter">
            <span>Фильтр</span>
            <input v-model="query" type="search" placeholder="Исследования и материалы" aria-label="Фильтр проводника" />
        </label>
        <details v-for="group in groups" :key="group.label" :open="!!query || group.label === 'Исследования'">
            <summary>
                <button :title="group.label" @click="emit('filter', group.label)">
                    {{ group.label }}<span class="count">{{ group.rows.length }}</span>
                </button>
            </summary>
            <details v-for="study in group.rows" :key="study.id" :open="study.id === selected || !!query">
                <summary class="tree-depth-1" :class="{ chosen: study.id === selected }"
                    @contextmenu.prevent="menus.get(group.label + study.id)?.open($event)">
                    <button class="node" :title="study.title || 'Без названия'"
                        @click="emit('action', study, 'Открыть')">{{ study.title || 'Без названия' }}</button>
                    <Actions :ref="el => { if (el) menus.set(group.label + study.id, el as InstanceType<typeof Actions>); else menus.delete(group.label + study.id) }"
                        :items="menu(study)" :label="study.title" @select="emit('action', study, $event)" />
                </summary>
                <button class="tree-depth-2" @click="emit('action', study, 'Открыть')">
                    Вопросы<span class="count">{{ study.questions.length }}</span>
                </button>
                <details :open="!!query">
                    <summary class="tree-depth-2">
                        <button title="Материалы" @click="emit('action', study, 'Материалы')">
                            Материалы<span class="count">{{ studyMaterials(study).length }}</span>
                        </button>
                    </summary>
                    <button v-for="material in studyMaterials(study)"
                        :key="study.id + ':' + material.id + ':' + material.version" class="file-line tree-depth-3"
                        :title="material.name + ', ред. ' + material.version"
                        @click="emit('action', study, 'Открыть')">
                        <span class="node">{{ material.name }}, ред. {{ material.version }}</span>
                    </button>
                </details>
                <button class="tree-depth-2" @click="emit('action', study, 'Карта')">Карта</button>
                <button class="tree-depth-2" @click="emit('action', study, 'История запусков')">Запуски</button>
                <button v-if="study.latestSuccessfulRunId" class="tree-depth-2" @click="emit('action', study, 'Утверждение')">Последнее утверждение</button>
            </details>
        </details>
        <details :open="!!query">
            <summary>
                <router-link to="/library" title="Библиотека">Библиотека<span class="count">{{ materials.length }}</span></router-link>
            </summary>
            <MaterialActions v-for="m in materials.filter(m => match(m.name))" :key="m.key.id" :level="1" :api="api" :source="m.key" :label="m.name"
                @open="emit('source',$event)" @version="emit('source',$event)" @inspect="emit('inspect',$event)"
                @search="emit('search',$event)" @error="emit('error')" />
        </details>
    </div>
</template>
