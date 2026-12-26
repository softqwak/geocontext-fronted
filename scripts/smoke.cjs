const { chromium } = require('playwright-core');
const assert = require('node:assert/strict');
(async () => {
    const browser = await chromium.launch({ channel: 'msedge', headless: true });
    try {
        for (const width of [390, 1280]) {
            const context = await browser.newContext({
                viewport: { width, height: 844 }, isMobile: width < 500, hasTouch: width < 500,
            });
            const page = await context.newPage();
            page.setDefaultTimeout(10000);
            const errors = [];
            page.on('pageerror', e => errors.push(e.message));
            page.on('request', r => {
                if (new URL(r.url()).pathname.startsWith('/api/')) errors.push('API');
            });
            const origin = process.env.GEO_ORIGIN || 'http://127.0.0.1:18771';
            const fit = async () => assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), 'overflow');
            try {
                await page.goto(origin + '/');
                await page.getByRole('button', { name: 'Войти', exact: true }).click();
                await page.locator('.home-page').waitFor();
                await fit();
                await page.goto(origin + '/research');
                await page.locator('.catalog').waitFor();
                await page.locator('.research-row').filter({ hasText: 'Участок у городского парка' }).waitFor();
                await fit();

                await page.locator('.study-title').filter({ hasText: 'Участок у городского парка' }).click();
                await page.waitForURL(/research\/park$/);
                await page.getByRole('tab', { name: /^Вопросы/ }).waitFor();
                await fit();

                await page.goto(origin + '/library');
                await page.locator('.library-page').waitFor();
                await page.locator('.library-row').filter({ hasText: 'Учебная справка.txt' }).waitFor();
                await page.getByLabel('Поиск материалов').fill('справка');
                await page.locator('.library-row').filter({ hasText: 'Учебная справка.txt' }).waitFor();
                await fit();

                await page.goto(origin + '/account');
                await page.locator('.account').waitFor();
                await page.getByRole('tab', { name: 'Узел', exact: true }).click();
                await page.getByText('Локальные модели').waitFor();
                await page.getByText(/^(Полный|Минимальный) RAG/).first().waitFor();
                await fit();
                await page.getByRole('tab', { name: 'RAG', exact: true }).click();
                await page.getByText('Настройки RAG').first().waitFor();
                await fit();

                await page.goto(origin + '/settings');
                await page.locator('.settings-page').waitFor();
                await fit();
                await page.goto(origin + '/explorer');
                await page.locator('.explorer-card').waitFor();
                await fit();
                await page.goto(origin + '/diagnostics');
                await page.locator('.diagnostics-card').waitFor();
                await fit();

                if (width >= 500) await page.getByRole('button', { name: /Меню агента/ }).click();
                else await page.getByRole('button', { name: 'Ещё', exact: true }).last().click();
                await page.getByText('Выйти', { exact: true }).click();
                await page.getByRole('button', { name: 'Войти', exact: true }).waitFor();
                assert.deepEqual(errors, []);
                console.log(width, 'passed');
            } finally {
                await context.close();
            }
        }
    } finally { await browser.close(); }
})();
