<script setup lang="ts">
import { NAlert } from 'naive-ui';
import type { ReportDefinition } from '../api/contract.ts';

import type { GeoContextApi } from '../api/api.ts';
import { isKey, same, isRecord, type VersionRef } from '../api/contract.ts';
import Source from '../modules/reports/Source.vue';
import GeoMap from '../modules/map/GeoMap.vue';
import ExportButtons from '../modules/reports/ExportButtons.vue';

const props = defineProps<{ report: ReportDefinition; api: GeoContextApi }>();
function linked(value: unknown): value is VersionRef[] {
    return Array.isArray(value) && value.every(v => isKey(v) && props.report.sources.some(s => same(s, v)));
}
function layers(value: unknown): value is { title: string; material: VersionRef }[] {
    return Array.isArray(value) && value.every(v => isRecord(v) && typeof v.title === 'string' && isKey(v.material));
}

function validTable(columns: unknown, rows: unknown): rows is string[][] {
    return Array.isArray(columns) && columns.every(column => typeof column === 'string')
        && Array.isArray(rows) && rows.every(row => Array.isArray(row)
            && row.length === columns.length && row.every(cell => typeof cell === 'string'));
}
</script>

<template>
    <div class="panel-heading">
        <h2>{{ report.title }}</h2>
        <ExportButtons :api="api" :id="report.runId" />
    </div>
    <section v-for="block in report.blocks" :key="block.id" class="report-block">
        <h2>{{ block.title }}</h2>
        <p v-if="block.kind === 'text' && typeof block.text === 'string'">{{ block.text }}</p>
        <div v-else-if="block.kind === 'table' && Array.isArray(block.columns) && validTable(block.columns, block.rows)"
            class="table-scroll">
            <table>
                <thead><tr><th v-for="(col, i) in block.columns" :key="i" scope="col">{{ col }}</th></tr></thead>
                <tbody>
                    <tr v-for="(row, i) in block.rows" :key="i">
                        <td v-for="(cell, j) in row" :key="j">{{ cell }}</td>
                    </tr>
                </tbody>
            </table>
        </div>
        <details v-else-if="block.kind === 'evidence' && linked(block.sources) && typeof block.text === 'string'">
            <summary>Показать обоснование</summary>
            <p>{{ block.text }}</p>
            <Source v-for="s in block.sources" :key="s.id + ':' + s.version" :source="s" :api="api" />
        </details>
        <GeoMap v-else-if="block.kind === 'map' && layers(block.layers)" :api="api"
            :refs="block.layers.map(l => l.material)" :titles="block.layers.map(l => l.title)" />
        <n-alert v-else type="info">Этот блок требует более новой версии клиента.</n-alert>
    </section>
    <p v-if="!report.blocks.some(b => b.kind === 'map')">Пространственных данных нет.</p>
    <details v-if="report.sources.length">
        <summary>Все источники · {{ report.sources.length }}</summary>
        <Source v-for="s in report.sources" :key="s.id + ':' + s.version" :source="s" :api="api" />
    </details>
</template>
