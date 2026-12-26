<script setup lang="ts">
import { nextTick, ref, shallowRef } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import type { GeoContextApi } from '../../api/api.ts';
import type { Capabilities, Material, VersionRef } from '../../api/contract.ts';
import {
    parseVersionValue, type ResearchApi, type ResearchStudy,
} from '../../api/research-model.ts';
import HomePage from '../../features/home/HomePage.vue';
import ResearchCatalog from '../../features/research/ResearchCatalog.vue';
import Editor from '../../features/research/Editor.vue';
import ResearchStart from '../../features/research/ResearchStart.vue';
import ResearchStatement from '../../features/research/ResearchStatement.vue';
import ResearchResult from '../../features/research/ResearchResult.vue';
import ResearchMapPage from '../../features/research/ResearchMapPage.vue';
import MaterialPage from '../../features/research/MaterialPage.vue';
import Library from '../../features/library/Library.vue';
import ExplorerPage from '../../features/explorer/ExplorerPage.vue';
import PropertiesPage from '../../features/properties/PropertiesPage.vue';
import DiagnosticsPage from '../../features/diagnostics/DiagnosticsPage.vue';
import Account from '../../features/account/Account.vue';
import Reader from './Reader.vue';
import SettingsPage from './SettingsPage.vue';
import type { LogEntry } from '../../features/diagnostics/diagnostics.ts';

const props = defineProps<{
    api: GeoContextApi;
    researchApi: ResearchApi;
    demo: boolean;
    agent: string;
    capabilities: Capabilities;
    studies: ResearchStudy[];
    materials: Material[];
    log: LogEntry[];
    selected: string;
    editable: (id: string) => boolean;
    reload: () => Promise<void>;
}>();
const emit = defineEmits<{
    expired: [];
    select: [id: string];
    changed: [];
    record: [text: string, error: boolean];
    action: [study: ResearchStudy, cmd: string];
}>();
const route = useRoute();
const router = useRouter();
const editor = shallowRef<InstanceType<typeof Editor>>();
const home = shallowRef<InstanceType<typeof ResearchCatalog>>();
const library = shallowRef<InstanceType<typeof Library>>();
const account = ref<{ canLeave?: () => boolean | Promise<boolean> } | null>(null);

const researchId = () => String(route.params.id ?? '');
const routeVersion = () => parseVersionValue(route.params.version, 0);
const parsedStatementVersion = () => {
    const value = routeVersion();
    return value ? value : undefined;
};

function setAccount(instance: unknown) {
    account.value = (instance as { canLeave?: () => boolean | Promise<boolean> } | null) ?? null;
}
async function canLeave() {
    if (editor.value && !await editor.value.canLeave()) return false;
    return await (account.value?.canLeave?.() ?? true);
}
async function openSource(key: VersionRef) {
    await router.push({ name: 'document', params: { id: key.id, version: key.version } });
}
function openProperties(key: VersionRef) {
    void router.push({ name: 'properties', query: { material: key.id, version: String(key.version) } });
}
function openResult(id: string, run: string) {
    void router.push({ name: 'result', params: { id, run } });
}
function openStatement(id: string, version: string | number) {
    void router.push({ name: 'statement', params: { id, version } });
}
async function findMaterial(key: VersionRef) {
    await router.push('/library');
    await nextTick();
    library.value?.focusMaterial(key);
}
async function filter(label: string) {
    await router.push('/research');
    await nextTick();
    if (home.value) home.value.filter = label === 'Исследования' || label === 'Все'
        ? 'all' : label === 'Избранное' ? 'favorite' : 'archive';
}
async function openAccountResearch(id: string, runId: string | null) {
    await router.push({ name: 'editor', params: { id }, query: { tab: 'runs' } });
    await nextTick();
    if (runId) editor.value?.section('history');
}
async function created(id: string) {
    emit('select', id);
    emit('changed');
    await router.replace({ name: 'editor', params: { id } });
}

defineExpose({ editor, home, library, canLeave, filter });
</script>

<template>
    <HomePage v-if="route.name === 'home'" :studies="studies" :materials="materials" :agent="agent" />

    <ResearchCatalog v-else-if="route.name === 'researches'" ref="home"
        :api="researchApi" :list="studies" :selected="selected" :editable="editable" :reload="props.reload"
        @select="study => emit('select', study.id)" @removed="emit('changed')"
        @open="id => router.push('/research/' + id)" @expired="emit('expired')"
        @event="text => emit('record', text, true)" />

    <ResearchStart v-else-if="route.name === 'form'" :api="researchApi" :demo="demo"
        @created="created" @expired="emit('expired')" />

    <Editor v-else-if="route.name === 'editor'" ref="editor"
        :api="researchApi" :demo="demo" :id="researchId()" :uid="0" :active="true"
        :run="String(route.query.run ?? '')"
        @expired="emit('expired')" @refresh="emit('changed')"
        @report="run => openResult(researchId(), run)" @open="id => router.push('/research/' + id)"
        @event="(text, error) => emit('record', text, error)" />

    <Library v-else-if="route.name === 'library'" ref="library"
        :api="api" :demo="demo" @expired="emit('expired')" @refresh="reload"
        @document="openSource" @inspect="openProperties" />

    <Account v-else-if="route.name === 'account'" :ref="setAccount"
        :api="api" :capabilities="capabilities" :demo="demo" :agent="agent" :active="true"
        @expired="emit('expired')" @material="findMaterial" @research="openAccountResearch" />

    <ResearchMapPage v-else-if="route.name === 'map'" :api="researchApi" :id="researchId()"
        @expired="emit('expired')" />

    <ResearchResult v-else-if="route.name === 'result'" :api="researchApi" :research-id="researchId()"
        :run-id="String(route.params.run ?? '')" :active="true" @expired="emit('expired')" />

    <ResearchStatement v-else-if="route.name === 'resultStatement'" :api="researchApi" :research-id="researchId()"
        :run-id="String(route.params.run ?? '')" :active="true" @expired="emit('expired')" @saved="openStatement" />

    <ResearchStatement v-else-if="route.name === 'statement'" :api="researchApi" :research-id="researchId()"
        :statement-id="researchId()" :version="parsedStatementVersion()" :active="true"
        @expired="emit('expired')" @saved="openStatement" />

    <MaterialPage v-else-if="route.name === 'material'" :api="researchApi" :id="researchId()"
        :version="routeVersion()" :active="true" @expired="emit('expired')" />

    <SettingsPage v-else-if="route.name === 'settings'" />

    <ExplorerPage v-else-if="route.name === 'explorer'" :api="api" :studies="studies" :materials="materials"
        :selected="selected" :editable="editable" @action="(study, cmd) => emit('action', study, cmd)"
        @source="openSource" @filter="filter" @inspect="openProperties" @search="findMaterial"
        @error="emit('record', 'Материал недоступен', true)" />

    <PropertiesPage v-else-if="route.name === 'properties'" :api="api" :research-api="researchApi"
        :studies="studies" :materials="materials"
        @event="(text, error) => emit('record', text, error)" />

    <DiagnosticsPage v-else-if="route.name === 'diagnostics'" :api="api" :research-api="researchApi"
        :studies="studies" :log="log" @expired="emit('expired')"
        @event="(text, error) => emit('record', text, error)" />

    <Reader :key="route.fullPath" v-else-if="['document', 'report'].includes(String(route.name))" :api="api"
        :source="route.name === 'document' ? { id: researchId(), version: Number(route.params.version) || 0 } : undefined"
        :geo="route.name === 'document' && materials.some(m => m.key.id === researchId() && m.kind === 'geojson')"
        :run="route.name === 'report' ? 'demo-run' : String(route.query.run ?? '')"
        @expired="emit('expired')" @event="(text, error) => emit('record', text, error)" />

    <section v-else class="page-shell">
        <div class="page-shell__inner">
            <div class="page-card page-empty">
                <h1>Страница не найдена</h1>
                <p>Проверьте адрес или вернитесь к исследованиям.</p>
                <router-link to="/research" class="small-btn small-btn--primary">К исследованиям</router-link>
            </div>
        </div>
    </section>
</template>
