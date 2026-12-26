import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
    commandResults, flattenResults, materialResults, pageResults, searchEverything, studyResults,
} from '../src/app/search/search-model.ts';
import {
    activeSection, desktopNav, isNavActive, primaryNav, secondaryNav, sectionTitle,
} from '../src/app/shell/navigation.ts';

const study = {
    id: 'park',
    title: 'Границы зелёной зоны',
    archived: false,
    favorite: false,
    updatedAt: '2026-01-02T00:00:00Z',
    latestSuccessfulRunId: null,
    status: 'draft',
    owner: { did: 'did:owner', name: 'Владелец' },
    authors: [{ did: 'did:author', name: 'Анна', role: 'author' }],
    questions: [{
        id: 'q1', text: 'Где границы парка?', materials: [{ id: 'm1', version: 2, name: 'Участок.geojson', kind: 'geojson' }],
    }],
};
const material = (id, name, kind = 'document', version = 1) => ({
    key: { id, version }, name, kind, mediaType: 'text/plain', indexStatus: 'indexed',
    createdAt: '2026-01-01T00:00:00Z', latestVersion: version, signatures: [],
});
const commands = [
    { label: 'Проводник', group: 'Навигация', icon: 'folder-tree' },
    { label: 'Новое исследование', group: 'Файл', icon: 'plus' },
    { label: 'Удалить', group: 'Опасные действия', icon: 'trash-2', disabled: true, reason: 'Нет доступа' },
];

test('Global search finds pages, studies, materials and commands without duplicates', () => {
    const studies = [study];
    const materials = [material('m1', 'Участок.geojson', 'geojson', 2), material('m2', 'Справка.txt')];
    const hits = [{ material: material('m2', 'Справка.txt', 'document', 3), excerpt: 'кадастрового плана' },
        { material: material('m3', 'Новый документ.txt'), excerpt: 'кадастрового' }];

    const groups = searchEverything('кадастрового', { studies, materials, commands, hits });
    assert.deepEqual(groups.map(group => group.kind), ['material']);
    const items = flattenResults(groups);
    assert.equal(items.length, 2);
    assert.equal(items[0].title, 'Справка.txt');
    assert.equal(items[0].excerpt, 'кадастрового плана');
    assert.equal(items[1].path, '/material/m3/1');

    assert.equal(studyResults(studies, ['зелёной']).length, 1);
    assert.equal(studyResults(studies, ['анна'])[0].path, '/research/park');
    assert.equal(materialResults(materials, ['geojson'])[0].title, 'Участок.geojson');
    assert.equal(commandResults(commands, ['удалить'])[0].disabled, true);
    assert.ok(pageResults(['проводник']).some(item => item.path === '/explorer'));
    assert.ok(pageResults([]).length >= 7);
    assert.equal(flattenResults(searchEverything('', { studies, materials, commands })).length >= 7, true);
});

test('Search results stay unique and respect limits', () => {
    const materials = [material('m1', 'Отчёт.txt'), material('m2', 'Отчёт второй.txt')];
    const hits = [{ material: material('m1', 'Отчёт.txt'), excerpt: 'фрагмент' }];
    const results = materialResults(materials, ['отчёт'], hits);
    assert.deepEqual(results.map(item => item.key), ['material:m1', 'material:m2']);
    assert.equal(results[0].excerpt, 'фрагмент');
    assert.equal(materialResults(materials, ['отчёт'], [], 1).length, 1);
    assert.equal(studyResults([study], []).length, 0);
    assert.equal(commandResults(commands, []).length, 0);
});

test('Phone-like navigation marks the active primary and secondary section', () => {
    assert.deepEqual(secondaryNav.map(item => item.path), ['/explorer', '/properties', '/diagnostics', '/settings']);
    assert.deepEqual(desktopNav.map(item => item.path), ['/research', '/library']);
    assert.equal(sectionTitle('/result/park/run-1'), 'Результат');
    assert.equal(sectionTitle('/document/demo-material/2'), 'Документ');
    assert.equal(sectionTitle('/research/park'), 'Исследования');
    assert.equal(sectionTitle('/'), 'Главная');
    assert.equal(primaryNav[0].path, '/');
    assert.equal(primaryNav[1].path, '/research');
    assert.equal(activeSection('/'), 'home');
    assert.equal(activeSection('/research'), 'researches');
    assert.equal(activeSection('/research/park'), 'researches');
    assert.equal(activeSection('/library'), 'library');
    assert.equal(activeSection('/material/m1/2'), 'library');
    assert.equal(activeSection('/account'), 'account');
    assert.equal(activeSection('/explorer'), 'explorer');
    assert.equal(activeSection('/properties?study=park'), '');
    assert.equal(activeSection('/properties'), 'properties');
    assert.equal(activeSection('/diagnostics'), 'diagnostics');
    assert.equal(isNavActive(primaryNav[2], '/material/m1/2'), true);
    assert.equal(isNavActive(primaryNav[3], '/account'), true);
});
