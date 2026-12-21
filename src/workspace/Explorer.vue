<script setup lang="ts">
import { computed, ref } from 'vue';
import type { Material, Research, VersionRef } from '../api/contract.ts';
import type { GeoContextApi } from '../api/api.ts';
import MaterialActions from '../modules/library/MaterialActions.vue';
import Actions from '../shared/Actions.vue';
import { resolveResearchActions, type ResearchActionId } from '../modules/research/actions.ts';

const props = defineProps<{ api: GeoContextApi; studies: Research[]; materials: Material[]; selected?: string;
    editable?: (id: string) => boolean }>();
const emit = defineEmits<{ action: [item: Research, cmd: string]; source: [key: VersionRef]; filter: [value: string]; inspect: [key: VersionRef]; search: [key: VersionRef]; error: [] }>();
const query = ref('');
const match = (text: string) => text.toLowerCase().includes(query.value.toLowerCase());
const groups = computed(() => ['Исследования', 'Избранное', 'Архив'].map(label => ({
    label, rows: props.studies.filter(s => s.archived === (label === 'Архив') && (label !== 'Избранное' || s.favorite)
        && (match(s.title) || s.materials.some(k => match(name(k))))),
})));
const name = (key: VersionRef) => props.materials.find(m => m.key.id === key.id)?.name ?? key.id;
const menus = new Map<string, InstanceType<typeof Actions>>();
const menuIds: ResearchActionId[] = ['open', 'properties', 'map', 'runs', 'report', 'rename', 'duplicate',
    'favorite', 'archive', 'materials', 'export', 'delete'];
function menu(study: Research) {
    return resolveResearchActions(menuIds, {
        favorite: study.favorite,
        archived: study.archived,
        successfulRun: !!study.latestSuccessfulRunId,
        editable: props.editable ? props.editable(study.key.id) : undefined,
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
    <div class="tree">
        <input v-model="query" type="search" placeholder="Фильтр" aria-label="Фильтр проводника" />
        <details v-for="group in groups" :key="group.label" :open="!!query || group.label === 'Исследования'">
            <summary>
                <button :title="group.label" @click="emit('filter', group.label)">
                    {{ group.label }}<span class="count">{{ group.rows.length }}</span>
                </button>
            </summary>
            <details v-for="s in group.rows" :key="s.key.id" :open="s.key.id === selected || !!query">
                <summary class="tree-depth-1" :class="{ chosen: s.key.id === selected }"
                    @contextmenu.prevent="menus.get(group.label + s.key.id)?.open($event)">
                    <button class="node" :title="s.title" @click="emit('action', s, 'Открыть')">{{ s.title }}</button>
                    <Actions :ref="el => { if (el) menus.set(group.label + s.key.id, el as InstanceType<typeof Actions>); else menus.delete(group.label + s.key.id) }"
                        :items="menu(s)" :label="s.title" @select="emit('action', s, $event)" />
                </summary>
                <button class="tree-depth-2" @click="emit('action', s, 'Открыть')">Задача</button>
                <details :open="!!query">
                    <summary class="tree-depth-2">
                        <button title="Материалы" @click="emit('action', s, 'Материалы')">
                            Материалы<span class="count">{{ s.materials.length }}</span>
                        </button>
                    </summary>
                    <MaterialActions v-for="k in s.materials" :key="k.id" :level="3" :api="api" :source="k"
                        :label="name(k) + ', ред. ' + k.version"
                        @open="emit('source',$event)" @version="emit('source',$event)" @inspect="emit('inspect',$event)"
                        @search="emit('search',$event)" @error="emit('error')" />
                </details>
                <button class="tree-depth-2" @click="emit('action', s, 'Карта')">Карта</button>
                <button class="tree-depth-2" @click="emit('action', s, 'История запусков')">Запуски</button>
                <button v-if="s.latestSuccessfulRunId" class="tree-depth-2" @click="emit('action', s, 'Отчёт')">Последний отчёт</button>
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
