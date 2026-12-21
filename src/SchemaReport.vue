<script setup lang="ts">
import { NAlert } from 'naive-ui';
import type { ReportDefinition } from './contract.ts';

defineProps<{ report: ReportDefinition }>();

function validTable(columns: unknown, rows: unknown): rows is string[][] {
    return Array.isArray(columns) && columns.every(column => typeof column === 'string')
        && Array.isArray(rows) && rows.every(row => Array.isArray(row)
            && row.length === columns.length && row.every(cell => typeof cell === 'string'));
}
</script>

<template>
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
        <details v-else-if="block.kind === 'evidence' && typeof block.text === 'string'">
            <summary>Показать обоснование</summary>
            <p>{{ block.text }}</p>
        </details>
        <n-alert v-else type="info">Этот блок требует более новой версии клиента.</n-alert>
    </section>
</template>
