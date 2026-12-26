const { chromium } = require('playwright-core');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');

async function scenario(browser, width) {
    const mobile = width === 390;
    const context = await browser.newContext({ viewport: { width, height: 844 }, isMobile: mobile, hasTouch: mobile });
    const page = await context.newPage();
    page.setDefaultTimeout(12000);
    const errors = [];
    page.on('pageerror', e => errors.push(e.message));
    const origin = process.env.GEO_ORIGIN || 'http://127.0.0.1:18771';
    await page.route('**/*', route => {
        const url = new URL(route.request().url());
        if (url.origin === origin && !url.pathname.startsWith('/api/')) return route.continue();
        errors.push('Unexpected request');
        return route.abort();
    });
    const fit = async () => assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
    const save = async () => {
        await page.getByRole('button', { name: 'Сохранить', exact: true }).click();
        await page.locator('.save-state').filter({ hasText: /Сохранено/ }).waitFor();
    };
    async function downloadStatement(format) {
        await page.getByRole('button', { name: 'Скачать ' + format, exact: true }).click();
        const modal = page.locator('.n-modal');
        await modal.getByRole('button', { name: 'Скачать ' + format, exact: true }).waitFor();
        const pending = page.waitForEvent('download');
        await modal.getByRole('button', { name: 'Скачать ' + format, exact: true }).click();
        const file = await pending;
        assert.ok(file.suggestedFilename().endsWith('.' + format.toLowerCase()));
        return JSON.parse(await fs.readFile(await file.path(), 'utf8'));
    }
    try {
        await page.goto(origin);
        await page.getByRole('button', { name: 'Войти', exact: true }).click();
        await page.locator('.home-page').waitFor();
        await fit();
        await page.goto(origin + '/research');
        await page.locator('.catalog').waitFor();
        await fit();
        await page.getByText('Новое исследование', { exact: true }).first().click();
        await page.getByRole('button', { name: 'Создать', exact: true }).first().click();
        await page.waitForURL(/research\/[a-f0-9-]+$/);
        await page.getByLabel('Название исследования').fill('Проверка карты');
        if (await page.getByLabel('Развернуть вопрос 1').count()) await page.getByLabel('Развернуть вопрос 1').click();
        await page.getByLabel('Текст вопроса').fill('Какие ограничения действуют на участке?');
        await save();

        await page.getByRole('tab', { name: /^Материалы/ }).click();
        const file = {
            name: 'pin.geojson', mimeType: 'application/geo+json', buffer: Buffer.from(JSON.stringify({
                type: 'Feature', properties: { label: 'Демо' }, geometry: { type: 'Point', coordinates: [37, 55] },
            })),
        };
        await page.locator('.editor-page input[type=file]').first().setInputFiles(file);
        await page.locator('.n-modal').getByRole('button', { name: 'Подтвердить и подписать' }).click();
        await page.locator('.palette-notice').filter({ hasText: 'pin.geojson' }).waitFor();
        await page.locator('.palette-item').filter({ hasText: 'pin.geojson' })
            .getByRole('button', { name: 'Добавить', exact: true }).click();
        await page.waitForTimeout(300);

        await page.getByRole('tab', { name: /^Карта/ }).click();
        const map = page.locator('.geo-map-view');
        await map.locator('.geo canvas').waitFor();
        const point = map.locator('.geo');
        await point.waitFor();
        await context.setOffline(true);
        const box = await point.boundingBox();
        assert.ok(box && box.width > 0 && box.height > 0);
        await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
        await page.getByText('label: Демо', { exact: true }).waitFor();
        await map.getByRole('button', { name: 'Увеличить карту' }).click();
        const layer = map.getByRole('checkbox').first();
        await layer.uncheck();
        await page.getByText('Объект на карте', { exact: true }).waitFor({ state: 'hidden' });
        await layer.check();
        await fit();
        await context.setOffline(false);
        await save();

        await page.getByRole('tab', { name: 'Запуск', exact: true }).click();
        await page.getByRole('button', { name: 'Запустить исследование' }).click();
        await page.getByRole('button', { name: 'Да, запустить', exact: true }).click();
        await page.getByRole('button', { name: 'Результат', exact: true }).waitFor();
        await page.getByRole('button', { name: 'Результат', exact: true }).click();
        await page.waitForURL(/\/result\//);
        await page.getByRole('link', { name: 'Открыть утверждение' }).click();
        await page.waitForURL(/\/result\/.*\/statement/);
        await page.getByRole('button', { name: 'Принять и подписать утверждение' }).click();
        await page.getByRole('button', { name: 'Да, подписать утверждение', exact: true }).click();
        await page.waitForURL(/\/statement\//);
        await page.getByText('Утверждение подписано и зафиксировано').waitFor();
        await fit();

        const exported = await downloadStatement('JSON');
        assert.equal(exported.results.length, 1);
        assert.match(exported.text, /Какие ограничения/);
        const geometry = await downloadStatement('GeoJSON');
        assert.equal(geometry.type, 'FeatureCollection');
        assert.equal(geometry.features[0].properties.label, 'Демо');

        await page.goto(origin + '/research');
        await page.locator('.research-row').first().waitFor();
        await fit();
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
