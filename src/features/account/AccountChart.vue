<script setup lang="ts">
import { nextTick, onMounted, onUnmounted, ref, watch } from 'vue';
import { init, use, type EChartsCoreOption, type EChartsType } from 'echarts/core';
import { BarChart, LineChart } from 'echarts/charts';
import { GridComponent, LegendComponent, TooltipComponent } from 'echarts/components';
import { CanvasRenderer } from 'echarts/renderers';
import { settings } from '../../shared/settings.ts';
import { formatCount, type ChartSeries } from './stats.ts';

use([BarChart, LineChart, GridComponent, LegendComponent, TooltipComponent, CanvasRenderer]);

const props = defineProps<{
    title: string;
    description: string;
    categories: string[];
    series: ChartSeries[];
    label: string;
}>();

const host = ref<HTMLDivElement>();
let chart: EChartsType | undefined;
let observer: ResizeObserver | undefined;
let themeObserver: MutationObserver | undefined;

function cssValue(name: string, fallback: string) {
    const value = getComputedStyle(document.documentElement).getPropertyValue(name).trim();
    return value || fallback;
}

function render() {
    if (!host.value) return;
    if (!chart) chart = init(host.value);
    const dark = document.documentElement.dataset.theme === 'dark';
    const text = cssValue('--text', '#1f2328');
    const muted = cssValue('--muted', '#59636e');
    const line = cssValue('--line', '#d0d7de');
    const panel = cssValue('--panel', dark ? '#161b22' : '#ffffff');
    const palette = dark
        ? ['#4493f8', '#3fb950', '#f0883e', '#f85149', '#ab7df8']
        : ['#0969da', '#1a7f37', '#bc4c00', '#cf222e', '#8250df'];
    const option: EChartsCoreOption = {
        animation: !settings.reducedMotion,
        color: palette,
        tooltip: {
            trigger: 'axis',
            backgroundColor: panel,
            borderColor: line,
            borderWidth: 1,
            textStyle: { color: text },
            extraCssText: 'border-radius:6px;box-shadow:0 8px 24px rgba(140,149,159,.2);',
        },
        legend: {
            type: 'scroll',
            top: 0,
            left: 0,
            textStyle: { color: muted },
            pageTextStyle: { color: muted },
            pageIconColor: muted,
            pageIconInactiveColor: line,
        },
        grid: { left: 8, right: 12, bottom: 6, top: 42, containLabel: true },
        xAxis: {
            type: 'category',
            data: props.categories,
            axisLabel: { color: muted, hideOverlap: true },
            axisLine: { lineStyle: { color: line } },
            axisTick: { lineStyle: { color: line } },
        },
        yAxis: {
            type: 'value',
            minInterval: 1,
            axisLabel: { color: muted, formatter: (value: number) => formatCount(value) },
            splitLine: { lineStyle: { color: line } },
        },
        series: props.series.map(item => ({
            name: item.name,
            type: item.type,
            data: item.data,
            barMaxWidth: 18,
            symbolSize: 5,
            emphasis: { focus: 'series' },
            lineStyle: { width: 2 },
        })),
    };
    chart.setOption(option, true);
}

function resize() {
    chart?.resize();
}

onMounted(() => {
    void nextTick(() => {
        render();
        if (host.value && typeof ResizeObserver !== 'undefined') {
            observer = new ResizeObserver(resize);
            observer.observe(host.value);
        }
        if (typeof MutationObserver !== 'undefined') {
            themeObserver = new MutationObserver(render);
            themeObserver.observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });
        }
    });
});

watch(() => [props.categories, props.series], render, { deep: true });
watch(() => [settings.primary, settings.reducedMotion], render);

onUnmounted(() => {
    observer?.disconnect();
    themeObserver?.disconnect();
    chart?.dispose();
    chart = undefined;
});
</script>

<template>
    <figure class="account-chart">
        <figcaption>
            <strong>{{ title }}</strong>
            <small>{{ description }}</small>
        </figcaption>
        <div ref="host" class="account-chart-canvas" role="img" :aria-label="label"></div>
    </figure>
</template>
