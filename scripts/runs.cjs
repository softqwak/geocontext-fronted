const { chromium } = require('playwright-core');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');

async function scenario(browser, width) {
    const mobile = width === 390;
    const context = await browser.newContext({ viewport: { width, height: 844 }, isMobile: mobile, hasTouch: mobile });
    const page = await context.newPage();
    page.setDefaultTimeout(9000);
    const errors = [];
    page.on('pageerror', e => errors.push(e.message));
    const origin = process.env.GEO_ORIGIN || 'http://127.0.0.1:18771';
    await page.route('**/*', route => {
        const url = new URL(route.request().url());
        if (url.origin === origin && !url.pathname.startsWith('/api/')) return route.continue();
        errors.push('Unexpected request');
        return route.abort();
    });
    const text = s => page.getByText(s, { exact: true }).filter({visible:true}).first();
    const click = s => text(s).click();
    const newStudy = () => page.locator('.quick [aria-label="Новое исследование"]').click();
    const run = () => page.locator('[id^=launch-]:visible').getByText('Запустить исследование').click();
    const decline = () => click('Отклонить все и продолжить');
    async function download(format) {
        const pending = page.waitForEvent('download');
        await click('Скачать ' + format);
        const file = await pending;
        assert.ok(file.suggestedFilename().endsWith('.' + format.toLowerCase()));
        return JSON.parse(await fs.readFile(await file.path(), 'utf8'));
    }
    const fit = async () => assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
    try {
        await page.goto(origin);
        await click('Войти в демо');
        await newStudy();
        await page.locator('[id^="schema-field-0-"]:visible').fill('Проверка карты');
        await text('Сохранено, версия 1').waitFor();
        await page.locator('.quick [aria-label=Карта]').click();
        await text('Пространственных данных нет.').waitFor();
        await page.locator('.tabs').getByText('Проверка карты',{exact:true}).click();
        await page.locator('.quick [aria-label=Материалы]').click();
        const file = { name: 'pin.geojson', mimeType: 'application/geo+json', buffer: Buffer.from(JSON.stringify({
            type: 'Feature', properties: { label: 'Демо' }, geometry: { type: 'Point', coordinates: [37, 55] },
        })) };
        await page.locator('.picker input[type=file]').first().setInputFiles(file);
        await text('Сохранено, версия 2').waitFor();
        await page.keyboard.press('Escape');
        await page.locator('.quick [aria-label=Карта]').click();
        const map = page.locator('.pane:visible');
        const point = map.locator('.geo circle').first();
        await point.waitFor();
        await context.setOffline(true);
        if (mobile) await point.tap();
        else await point.click();
        await text('label: Демо').waitFor();
        await map.getByLabel('Увеличить').click();
        await text('Масштаб: 2').waitFor();
        const layer = map.getByRole('checkbox').first();
        await layer.uncheck();
        await point.waitFor({ state: 'hidden' });
        await layer.check();
        await map.locator('input[type=file]').setInputFiles(file);
        await text('Убрать подложку').waitFor();
        await fit();
        await context.setOffline(false);
        await page.locator('.tabs').getByText('Проверка карты',{exact:true}).click();
        await run();
        await decline();
        await text('Запуск № 1').waitFor();
        const first = await download('JSON');
        assert.equal(first.sources.length, 1);
        assert.equal((await download('GeoJSON')).features[0].properties.label, 'Демо');
        await run();
        await text('Рекомендации из библиотеки').waitFor();
        await page.reload();
        await page.locator('.sources input').first().check();
        await click('Подтвердить выбор: 1');
        await text('Запуск № 2').waitFor();
        assert.equal((await download('JSON')).sources.length, 2);
        await text('Материалы исследования: 2').waitFor();
        await page.getByLabel('Имитировать сбой следующего запуска').check();
        await run();
        await decline();
        await page.locator('[id^="launch-"]:visible').getByText(/Предыдущий отчёт доступен/).waitFor();
        await page.reload();
        await text('Запуск № 2').waitFor();
        await page.locator('[id^=history-]:visible').getByText('Открыть отчёт').first().click();
        await text('Запуск № 1').waitFor();
        assert.deepEqual(await download('JSON'), first);
        await fit();
        await click('Обзор');
        await page.locator('.catalog').getByLabel('Действия: Проверка карты').click();
        await page.locator('.n-dropdown-menu').getByText('Экспорт').click();
        assert.equal((await download('JSON')).sources.length, 2);
        await page.keyboard.press('Escape');
        await newStudy();
        await page.locator('[id^="schema-field-0-"]:visible').fill('Без рекомендаций');
        await text('Сохранено, версия 1').waitFor();
        await run();
        await page.locator('.sources input').first().waitFor();
        for (const input of await page.locator('.sources input').all()) await input.check();
        await click('Подтвердить выбор: 2');
        await text('Запуск № 1').waitFor();
        await run();
        await text('Запуск № 2').waitFor();
        assert.deepEqual((await download('GeoJSON')).features, []);
        assert.deepEqual(errors, []);
        console.log(width, 'runs passed');
    } finally { await context.close(); }
}

(async () => {
    // Compose может вернуть управление до открытия порта Vite.
    for (let attempt = 0; attempt < 30; attempt++) {
        const ready = await fetch((process.env.GEO_ORIGIN || 'http://127.0.0.1:18771') + '/', { signal: AbortSignal.timeout(1000) })
            .then(response => response.ok).catch(() => false);
        if (ready) break;
        if (attempt === 29) throw new Error('Демо недоступно');
        await new Promise(resolve => setTimeout(resolve, 500));
    }
    const browser = await chromium.launch({ channel: 'msedge', headless: true });
    try {
        for (const width of [390, 1280]) await scenario(browser, width);
    } finally { await browser.close(); }
})();
