<script setup lang="ts">
import type { ReportDefinition } from '../../../api/contract.ts';
import type { GeoContextApi } from '../../../api/api.ts';
import { isKey, same, isRecord, type VersionRef } from '../../../api/contract.ts';
import Source from '../../evidence/Source.vue';
import GeoMap from '../../map/GeoMap.vue';
import ExportButtons from '../ExportButtons.vue';

const props = withDefaults(defineProps<{ report: ReportDefinition; api: GeoContextApi; exportButtons?: boolean }>(), {
    exportButtons: true,
});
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
    <div v-if="exportButtons" class="result-toolbar">
        <span class="meta">Выгрузка результата запуска</span>
        <ExportButtons :api="api" :id="report.runId" />
    </div>
    <div class="result-blocks">
        <section v-for="block in report.blocks" :key="block.id" class="result-block">
            <h3>{{ block.title }}</h3>
            <p v-if="block.kind === 'text' && typeof block.text === 'string'" class="result-text">{{ block.text }}</p>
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
            <details v-else-if="block.kind === 'evidence' && linked(block.sources) && typeof block.text === 'string'"
                class="result-evidence">
                <summary>Показать обоснование</summary>
                <p>{{ block.text }}</p>
                <div class="result-sources-list">
                    <Source v-for="s in block.sources" :key="s.id + ':' + s.version" :source="s" :api="api" />
                </div>
            </details>
            <GeoMap v-else-if="block.kind === 'map' && layers(block.layers)" :api="api"
                :refs="block.layers.map(l => l.material)" :titles="block.layers.map(l => l.title)" />
            <div v-else class="result-unknown">Этот блок требует более новой версии клиента.</div>
        </section>
    </div>
    <p v-if="!report.blocks.some(b => b.kind === 'map')" class="result-spatial-note">
        Пространственных данных в результате нет.
    </p>
    <details v-if="report.sources.length" class="result-all-sources">
        <summary>Источники результата: {{ report.sources.length }}</summary>
        <div class="result-sources-list">
            <Source v-for="s in report.sources" :key="s.id + ':' + s.version" :source="s" :api="api" />
        </div>
    </details>
</template>
