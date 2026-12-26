<script setup lang="ts">
import { onMounted, onBeforeUnmount, ref, watch } from 'vue';
import { getDocument, GlobalWorkerOptions, type PDFDocumentProxy, type RenderTask } from 'pdfjs-dist';
import worker from 'pdfjs-dist/build/pdf.worker.min.mjs?url';

GlobalWorkerOptions.workerSrc = worker;
const props = defineProps<{ url: string }>();
const surface = ref<HTMLElement>();
const page = ref(1);
const count = ref(0);
const error = ref('');
let pdf: PDFDocumentProxy | undefined;
let loading: ReturnType<typeof getDocument> | undefined;
let render: RenderTask | undefined;
let revision = 0;

async function draw() {
    const current = ++revision;
    render?.cancel();
    if (!pdf || !surface.value) return;
    try {
        const sheet = await pdf.getPage(page.value);
        if (current !== revision || !surface.value) return;
        const unit = sheet.getViewport({ scale: 1 });
        const scale = Math.min(2, 2000 / Math.max(unit.width, unit.height));
        const viewport = sheet.getViewport({ scale });
        const canvas = document.createElement('canvas');
        canvas.width = Math.ceil(viewport.width);
        canvas.height = Math.ceil(viewport.height);
        canvas.setAttribute('aria-label', 'Страница ' + page.value);
        render = sheet.render({ canvas, viewport });
        await render.promise;
        if (current === revision) {
            surface.value.replaceChildren(canvas);
            error.value = '';
        }
    } catch {
        if (current === revision) error.value = 'Не удалось показать страницу PDF.';
    }
}
watch(page, draw);
onMounted(async () => {
    const assets = import.meta.env.DEV ? '/node_modules/pdfjs-dist/' : '/pdfjs/';
    loading = getDocument({ url: props.url, cMapUrl: assets + 'cmaps/', cMapPacked: true,
        standardFontDataUrl: assets + 'standard_fonts/', wasmUrl: assets + 'wasm/', iccUrl: assets + 'iccs/' });
    try {
        pdf = await loading.promise;
        count.value = pdf.numPages;
        await draw();
    } catch { error.value = 'Не удалось открыть оригинал PDF.'; }
});
onBeforeUnmount(() => {
    ++revision;
    render?.cancel();
    void loading?.destroy();
});
</script>

<template>
    <div class="stack">
        <nav v-if="count" aria-label="Страницы PDF">
            <button type="button" :disabled="page <= 1" @click="page--">Назад</button>
            <span aria-live="polite"> {{ page }} из {{ count }} </span>
            <button type="button" :disabled="page >= count" @click="page++">Вперёд</button>
        </nav>
        <p v-if="error" role="alert">{{ error }}</p>
        <p v-else-if="!count" role="status">Загрузка PDF</p>
        <div ref="surface" class="pdf-sheet"></div>
    </div>
</template>

<style scoped>
.pdf-sheet :deep(canvas) { display: block; max-width: 100%; height: auto; }
</style>
