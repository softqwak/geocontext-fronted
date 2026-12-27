import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { test } from 'node:test';
import { ApiError } from '../src/api/api.ts';
import { createDemoApi } from '../src/api/demo/demo-api.ts';
import { createDemoResearchApi } from '../src/api/demo/research-demo.ts';
import { createResearchDraft } from '../src/features/research/editor-draft.ts';

function memoryStorage() {
    const map = new Map();
    return {
        getItem: key => map.get(key) ?? null,
        setItem: (key, value) => map.set(key, value),
        removeItem: key => map.delete(key),
    };
}

async function fixture() {
    const sessionStorage = memoryStorage();
    const workspace = memoryStorage();
    let time = Date.UTC(2026, 11, 21, 9);
    const now = () => (time += 1000);
    const api = createDemoApi(sessionStorage, () => assert.fail('Unexpected network request'), now, workspace);
    await api.signIn();
    const research = createDemoResearchApi(api, workspace, now);
    return { research };
}

function countingSave(research) {
    let saves = 0;
    const api = {
        ...research,
        async save(...args) {
            saves++;
            return research.save(...args);
        },
    };
    return { api, saves: () => saves };
}

test('Typing, pauses and field changes stay in memory until explicit save', async () => {
    const { research } = await fixture();
    const empty = await research.create({ kind: 'empty' });
    const { api, saves } = countingSave(research);
    const draft = createResearchDraft(api);
    draft.applySnapshot(empty);

    draft.study.value.title = 'Черновик';
    draft.markChanged();
    await new Promise(resolve => setTimeout(resolve, 450));
    assert.equal(saves(), 0);
    assert.equal(draft.dirty.value, true);
    assert.equal((await research.get(empty.data.id)).data.title, '');

    draft.study.value.questions[0].text = 'Первый вопрос целиком';
    draft.study.value.extraFields = { note: 'поле' };
    draft.markChanged();
    await new Promise(resolve => setTimeout(resolve, 450));
    assert.equal(saves(), 0);
    assert.equal((await research.get(empty.data.id)).data.version, empty.data.version);
    assert.equal((await research.get(empty.data.id)).data.questions[0].text, '');
});

test('Explicit save creates one full version and repeated save without changes adds none', async () => {
    const { research } = await fixture();
    const empty = await research.create({ kind: 'empty' });
    const { api, saves } = countingSave(research);
    const draft = createResearchDraft(api);
    draft.applySnapshot(empty);

    draft.study.value.title = 'Итоговое название';
    draft.study.value.questions[0].text = 'Полный текст вопроса';
    draft.markChanged();
    assert.equal(draft.dirty.value, true);

    assert.match(String(empty.data.version), /^[0-9a-f-]{36}$/i);
    assert.equal(await draft.save(), true);
    assert.equal(saves(), 1);
    assert.equal(draft.dirty.value, false);
    let latest = await research.get(empty.data.id);
    assert.notEqual(latest.data.version, empty.data.version);
    assert.equal(latest.data.previous?.version, empty.data.version);
    assert.equal(latest.data.title, 'Итоговое название');
    assert.equal(latest.data.questions[0].text, 'Полный текст вопроса');

    const savedVersion = latest.data.version;
    assert.equal(await draft.save(), true);
    assert.equal(saves(), 1);
    latest = await research.get(empty.data.id);
    assert.equal(latest.data.version, savedVersion);
});

test('Cancel edits restores the last saved version for existing and new studies', async () => {
    const { research } = await fixture();
    const park = await research.get('park');
    const { api, saves } = countingSave(research);
    const draft = createResearchDraft(api);
    draft.applySnapshot(park);

    draft.study.value.title = 'Изменено';
    draft.study.value.questions[0].text = 'Другой текст';
    draft.study.value.extraFields = { note: 'временное' };
    draft.markChanged();
    assert.equal(draft.dirty.value, true);
    assert.equal(draft.discard(), true);
    assert.equal(draft.dirty.value, false);
    assert.equal(draft.study.value.title, park.data.title);
    assert.equal(draft.study.value.questions[0].text, park.data.questions[0].text);
    assert.deepEqual(draft.study.value.extraFields, park.data.extraFields);
    assert.equal(saves(), 0);
    assert.equal((await research.get('park')).data.version, park.data.version);

    const empty = await research.create({ kind: 'empty' });
    draft.applySnapshot(empty);
    draft.study.value.title = 'Не сохранять';
    draft.study.value.questions[0].text = 'Тоже не сохранять';
    draft.markChanged();
    assert.equal(draft.discard(), true);
    assert.equal(draft.study.value.title, '');
    assert.equal(draft.study.value.questions[0].text, '');
    const latest = await research.get(empty.data.id);
    assert.equal(latest.data.title, '');
    assert.equal(latest.data.questions[0].text, '');
    assert.equal(latest.data.version, empty.data.version);
    assert.equal(saves(), 0);
});

test('Failed explicit save keeps local input editable for correction or retry', async () => {
    const { research } = await fixture();
    const empty = await research.create({ kind: 'empty' });
    let mode = 'network';
    const api = {
        ...research,
        async save(...args) {
            if (mode === 'network') throw new Error('offline');
            if (mode === 'validation') throw new ApiError(422, 'validation_failed');
            return research.save(...args);
        },
    };
    const draft = createResearchDraft(api);
    draft.applySnapshot(empty);
    draft.study.value.title = 'Важно';
    draft.study.value.questions[0].text = 'Исходный текст';
    draft.markChanged();

    assert.equal(await draft.save(), false);
    assert.equal(draft.dirty.value, true);
    assert.equal(draft.saving.value, false);
    assert.ok(draft.saveError.value);
    assert.equal(draft.study.value.title, 'Важно');
    assert.equal(draft.study.value.questions[0].text, 'Исходный текст');

    mode = 'validation';
    draft.study.value.questions[0].text = 'Исправленный текст';
    draft.markChanged();
    assert.equal(await draft.save(), false);
    assert.equal(draft.dirty.value, true);
    assert.equal(draft.study.value.questions[0].text, 'Исправленный текст');
    assert.match(draft.saveError.value, /Проверьте данные/);

    mode = 'ok';
    assert.equal(await draft.save(), true);
    const latest = await research.get(empty.data.id);
    assert.notEqual(latest.data.version, empty.data.version);
    assert.equal(latest.data.previous?.version, empty.data.version);
    assert.equal(latest.data.questions[0].text, 'Исправленный текст');
    assert.equal(draft.dirty.value, false);
    assert.equal(draft.saveError.value, '');
});

test('Retry after a lost save response does not create a duplicate version', async () => {
    const { research } = await fixture();
    const empty = await research.create({ kind: 'empty' });
    let lost = true;
    const api = {
        ...research,
        async save(...args) {
            const result = await research.save(...args);
            if (lost) {
                lost = false;
                throw new Error('response lost');
            }
            return result;
        },
    };
    const draft = createResearchDraft(api);
    draft.applySnapshot(empty);
    draft.study.value.title = 'Один раз';
    draft.study.value.questions[0].text = 'Текст после потери ответа';
    draft.markChanged();

    assert.equal(await draft.save(), false);
    assert.equal(draft.dirty.value, true);
    const savedVersion = (await research.get(empty.data.id)).data.version;
    assert.notEqual(savedVersion, empty.data.version);

    assert.equal(await draft.save(), true);
    const latest = await research.get(empty.data.id);
    assert.equal(latest.data.version, savedVersion);
    assert.equal(latest.data.title, 'Один раз');
    assert.equal(latest.data.questions[0].text, 'Текст после потери ответа');
    assert.equal(draft.dirty.value, false);
});

test('Editor exposes explicit save, discard and three-way leave dialog without autosave timer', async () => {
    const source = await readFile(new URL('../src/features/research/Editor.vue', import.meta.url), 'utf8');
    assert.doesNotMatch(source, /autosaveDelay/);
    assert.doesNotMatch(source, /setTimeout\(\(\) => \{ void flush\(\); \}/);
    assert.match(source, /@click="saveNow"/);
    assert.match(source, /Отменить изменения/);
    assert.match(source, /Продолжить редактирование/);
    assert.match(source, /leaveDiscard/);
    assert.match(source, /leaveSave/);
    assert.doesNotMatch(source, /achievedView/);
    assert.match(source, /else tab\.value = 'questions'/);
});
