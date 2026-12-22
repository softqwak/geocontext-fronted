<script setup lang="ts">
import { ref, shallowRef } from 'vue';
import type { GeoContextApi } from '../../api/api.ts';
import { type Material, type VersionRef } from '../../api/contract.ts';
import Actions from '../../shared/Actions.vue';

const props = defineProps<{ api: GeoContextApi; source: VersionRef; label: string; attached?: boolean; level?: 1 | 2 | 3 }>();
const emit = defineEmits<{ open: [key: VersionRef]; inspect: [key: VersionRef]; exclude: []; search: [key: VersionRef];
    version: [key: VersionRef]; error: [] }>();
const options = ['Открыть в новой вкладке', 'Свойства и связи', 'Выбрать версию', 'Найти в библиотеке', 'Скачать оригинал'];
const menu = ref<InstanceType<typeof Actions>>();
const versions = shallowRef<Material[]>([]);
async function choose(cmd: string) {
    const key = props.source;
    try {
        switch (cmd) {
            case 'Открыть в новой вкладке': return emit('open', key);
            case 'Свойства и связи': return emit('inspect', key);
            case 'Найти в библиотеке': return emit('search', key);
            case 'Исключить': return emit('exclude');
            case 'Выбрать версию':
                versions.value = await props.api.versions(key.id);
                return;
            case 'Скачать оригинал': {
                const material = await props.api.material(key);
                const content = await props.api.original(key);
                const link = document.createElement('a');
                link.href = URL.createObjectURL(new Blob([content], { type: 'application/octet-stream' }));
                link.download = material.name;
                link.click();
                setTimeout(() => URL.revokeObjectURL(link.href), 1000);
            }
        }
    } catch { emit('error'); }
}
</script>

<template>
    <div class="file-line" :class="level ? 'tree-depth-' + level : undefined" @contextmenu.prevent.stop="menu?.open($event)">
        <button class="node" :title="label" @click="emit('open', source)">{{ label }}</button>
        <Actions ref="menu" :label="label" :items="attached ? [...options, 'Исключить'] : options" @select="choose" />
    </div>
    <select v-if="versions.length" aria-label="Выбрать версию" :value="source.version"
        @change="emit('version', { id: source.id, version: Number(($event.target as HTMLSelectElement).value) }); versions = []"
        @keydown.esc="versions = []">
        <option v-for="m in versions" :key="m.key.version" :value="m.key.version">{{ m.key.version }}: {{ m.name }}</option>
    </select>
</template>
