const { chromium } = require('playwright-core');
const assert = require('node:assert/strict');
(async()=>{
    const browser = await chromium.launch({channel:'msedge',headless:true});
    try {
        for(const width of [390,1280]){
            const context = await browser.newContext({viewport:{width,height:844},isMobile:width<500,hasTouch:width<500});
            const p = await context.newPage();
            p.setDefaultTimeout(5000);
            const errors=[];
            p.on('pageerror', e=>errors.push(e.message));
            p.on('request', r=>{if(new URL(r.url()).pathname.startsWith('/api/'))errors.push('API')});
            const t = s=>p.getByText(s,{exact:true}).filter({visible:true}).first();
            const click = s=>t(s).click();
            const fit=async()=>assert.ok(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),'overflow');
            const home=()=>click('Обзор');
            const newStudy=()=>p.locator('.quick [aria-label="Новое исследование"]').click();
            const showTable=async()=>{
                if (!await p.locator('.catalog .rows').count()) await p.locator('.catalog [aria-label="Показать таблицу"]').click();
            };
            const showCards=async()=>{
                if (!await p.locator('.catalog .cards').count()) await p.locator('.catalog [aria-label="Показать карточки"]').click();
            };
            try{
                await p.goto((process.env.GEO_ORIGIN || 'http://127.0.0.1:18771') + '/');
                await click('Войти в демо');
                await p.locator('.catalog').waitFor();
                await showTable();
                await p.locator('.rows').waitFor();
                await fit();
                await showCards();
                await p.locator('.cards').waitFor();
                await p.reload();
                await p.locator('.cards').waitFor();
                await fit();
                await newStudy();
                await t('Постановка задачи').waitFor();
                await fit();
                await home();
                await t('Исследования: 3').waitFor();
                await newStudy();
                await p.evaluate(() => {
                    const original = Storage.prototype.setItem;
                    Storage.prototype.setItem = function(key, value) {
                        original.call(this,key,value);
                        if (key === 'geocontext.demo.workspace.v2' && JSON.parse(value).receipts.length) {
                            Storage.prototype.setItem = original;
                            throw new Error('Simulated lost response');
                        }
                    };
                });
                await p.locator('[id^="schema-field-0-"]:visible').fill('Проба');
                await t('Не сохранено').waitFor();
                await click('Повторить');

                await p.waitForURL(/research\/[a-f0-9-]+$/);
                await p.reload();
                await t('Сохранено, версия 1').waitFor();
                assert.equal(await p.locator('[id^="schema-field-0-"]:visible').inputValue(),'Проба');
                await p.locator('.quick [aria-label=Материалы]').click();
                await p.locator('.picker input[type=file]').first().setInputFiles({name:'one.txt',mimeType:'text/plain',buffer:Buffer.from('Пример поиска')});
                await t('Сохранено, версия 2').waitFor();
                await fit();
                await p.getByLabel('Новая редакция one.txt').setInputFiles({name:'two.txt',mimeType:'text/plain',buffer:Buffer.from('Озеро')});
                await click('Обновить ссылку');
                await t('Сохранено, версия 3').waitFor();
                await p.keyboard.press('Escape');
                await p.locator('.picker').waitFor({state:'hidden'});
                const other = await context.newPage();
                await other.goto((process.env.GEO_ORIGIN || 'http://127.0.0.1:18771') + '/');
                await other.getByText('Войти в демо',{exact:true}).click();
                await other.locator('.catalog').getByText('Исследования: 4').waitFor({timeout:5000});
                await other.goto(p.url());
                await other.locator('.save').filter({hasText:'Сохранено, версия 3'}).waitFor();
                await p.locator('[id^="schema-field-1-"]:visible').fill('Вопрос 1');
                await t('Сохранено, версия 4').waitFor();
                await other.locator('[id^="schema-field-1-"]:visible').fill('Вопрос 2');
                await other.getByText('Загрузить последнюю версию').click({timeout:5000});
                await other.locator('.save').filter({hasText:'Сохранено, версия 4'}).waitFor();
                assert.equal(await other.locator('[id^="schema-field-1-"]:visible').inputValue(),'Вопрос 1');
                await other.close();

                await p.locator('.quick [aria-label=Материалы]').click();
                await p.getByLabel('Способ поиска').selectOption('semantic');
                await p.getByLabel('Поиск материалов').fill('сквер');
                await p.locator('.material').filter({hasText:'Границы парка'}).waitFor();
                await p.keyboard.press('Escape');
                await home();
                await t('Исследования: 4').waitFor();
                const act = async (label, cmd) => {
                    await p.locator('.n-dropdown-menu').waitFor({state:'hidden'});
                    await p.locator('.catalog').getByLabel('Действия: '+label,{exact:true}).click();
                    await p.locator('.n-dropdown-menu').getByText(cmd,{exact:true}).click();
                };
                await act('Проба','Переименовать');
                await p.getByLabel('Новое название').fill('Проба 2');
                await p.getByLabel('Новое название').press('Enter');
                await act('Проба 2','В избранное');
                await p.locator('.cards article').filter({hasText:'Проба 2'}).getByLabel('Из избранного').waitFor();
                await act('Проба 2','Дублировать');
                await t('Исследования: 5').waitFor();
                await act('Проба 2 (копия)','В архив');
                await t('Исследования: 4').waitFor();
                await p.getByLabel('Отбор исследований').selectOption({label:'Архив'});
                await act('Проба 2 (копия)','Восстановить');
                await t('Исследования: 1').waitFor();
                await p.getByLabel('Отбор исследований').selectOption({label:'Все'});
                await act('Проба 2 (копия)','Удалить');
                await p.getByRole('button',{name:'Удалить',exact:true}).click();
                await t('Исследования: 4').waitFor();
                await showTable();
                await p.locator('.rows').waitFor();
                await p.locator('.study-title').filter({hasText:'Участок у городского парка'}).click();
                await p.locator('.quick [aria-label=Материалы]').click();
                await click('Обновить ссылку');
                await p.keyboard.press('Escape');
                await t('Сохранено, версия 2').waitFor();
                await home();
                await p.locator('.study-title').filter({hasText:'Пешеходный маршрут вдоль реки'}).click();
                await p.locator('.quick [aria-label=Материалы]').click();
                await t('Учебная справка.txt, ред. 1').waitFor();
                await p.keyboard.press('Escape');
                await home();
                await act('Границы зелёной зоны','История запусков');
                await p.locator('.n-modal').getByText('Открыть отчёт').first().click();
                await t('Показать обоснование').waitFor();
                await click('Выйти');
                await t('Войти в демо').waitFor();
                assert.deepEqual(errors,[]);
                console.log(width,'passed');
            } finally {
                await context.close();
            }
        }
    } finally {await browser.close()}
})()
