import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readdir, readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { join, extname } from 'node:path';
import { mixHex, normalizeSettings, onColor, readSettings, settingsDefaults } from '../src/shared/settings.ts';
import { shortDid, shortIdentifier } from '../src/shared/identity.ts';

const forbidden = /[\u00B7\u2022\u2023\u2026\u2027\u2039\u203A\u2012-\u2014\u00D7\u2190-\u21FF\u2212\u2219\u22C5\u22EE\u22EF\u25A0-\u25FF\u2600-\u26FF\u27F0-\u27FF\u2900-\u297F\u2B00-\u2BFF\u30FB\uFE19\uFF65]/g;

async function walk(directory) {
    const files = [];
    for (const entry of await readdir(directory, { withFileTypes: true })) {
        const path = join(directory, entry.name);
        if (entry.isDirectory()) files.push(...await walk(path));
        else if (['.vue', '.ts', '.css'].includes(extname(entry.name))) files.push(path);
    }
    return files;
}

test('Interface avoids decorative dot, arrow and symbol glyphs', async () => {
    const base = fileURLToPath(new URL('../', import.meta.url));
    const root = join(base, 'src');
    const extra = ['index.html', 'contract/openapi.json', 'demo/form.json', 'demo/report.json'];
    const files = [...await walk(root), ...[...extra].map(path => join(base, path))];
    const hits = [];
    for (const file of files) {
        const text = await readFile(file, 'utf8');
        for (const match of text.matchAll(forbidden)) {
            const line = text.slice(0, match.index).split('\n').length;
            hits.push(file.replace(base, '').replaceAll('\\', '/') + ':' + line + ' U+' + match[0].codePointAt(0).toString(16).toUpperCase());
        }
    }
    assert.deepEqual(hits, []);
});

test('Settings normalize values, clamp ranges and migrate old preferences', () => {
    const custom = normalizeSettings({
        theme: 'neon', primary: 'red', density: 9, fontSize: 99, radius: -5, width: 1,
        inspector: 999, height: 9999, listView: 'grid', autosaveDelay: 1, diagnosticsTab: 'Панель',
        defaultSort: 'Случайно', left: false, toolbarLabels: false, showStatus: 'нет',
    });
    assert.equal(custom.theme, settingsDefaults.theme);
    assert.equal(custom.primary, settingsDefaults.primary);
    assert.equal(custom.density, 2);
    assert.equal(custom.fontSize, 18);
    assert.equal(custom.radius, 0);
    assert.equal(custom.width, 210);
    assert.equal(custom.inspector, 480);
    assert.equal(custom.height, 360);
    assert.equal(custom.listView, settingsDefaults.listView);
    assert.equal(custom.autosaveDelay, 150);
    assert.equal(custom.diagnosticsTab, settingsDefaults.diagnosticsTab);
    assert.equal(custom.defaultSort, settingsDefaults.defaultSort);
    assert.equal(custom.left, false);
    assert.equal(custom.toolbarLabels, false);
    assert.equal(custom.showStatus, settingsDefaults.showStatus);

    const map = new Map([
        ['geocontext.layout.v1', JSON.stringify({ left: false, width: 300, density: 2 })],
        ['geocontext.list.view', 'Карточки'],
    ]);
    const storage = { getItem: key => map.get(key) ?? null, setItem() {}, removeItem() {} };
    const migrated = readSettings(storage);
    assert.equal(migrated.left, false);
    assert.equal(migrated.width, 300);
    assert.equal(migrated.density, 2);
    assert.equal(migrated.listView, 'cards');
    assert.equal(migrated.primary, settingsDefaults.primary);

    const viewOnly = new Map([['geocontext.list.view', 'Таблица']]);
    const fromView = readSettings({ getItem: key => viewOnly.get(key) ?? null, setItem() {}, removeItem() {} });
    assert.equal(fromView.listView, 'table');
});

test('Agent name stays primary while DIDs are compact and copyable', async () => {
    const did = 'did:cybercore:' + 'A'.repeat(60) + 'Z'.repeat(10);
    assert.equal(shortDid(did), 'did:cybercore:AAAAAA...ZZZZZZ');
    assert.equal(shortDid('did:cybercore:short'), 'did:cybercore:short');
    assert.equal(shortIdentifier('f'.repeat(64)), 'f'.repeat(12) + '...' + 'f'.repeat(8));
    assert.equal(shortIdentifier('00000000-0000-0000-0000-000000000001'), '00000000-0000-0000-0000-000000000001');
    const base = fileURLToPath(new URL('../', import.meta.url));
    const agents = await readFile(join(base, 'src/features/account/sections/AgentsSection.vue'), 'utf8');
    assert.match(agents, /<strong>\{\{ agent\.name \}\}<\/strong>/);
    assert.match(agents, /<CopyableId :value="agent\.did"/);
    const copy = await readFile(join(base, 'src/shared/CopyableId.vue'), 'utf8');
    assert.match(copy, /shortIdentifier\(props\.value\)/);
    assert.match(copy, /writeText\(props\.value\)/);
});

test('Theme colors are mixed and readable', () => {
    assert.equal(mixHex('#000000', '#ffffff', 0), '#000000');
    assert.equal(mixHex('#000000', '#ffffff', 1), '#ffffff');
    assert.equal(mixHex('#000000', '#ffffff', .5), '#808080');
    assert.equal(onColor('#ffffff'), '#10201b');
    assert.equal(onColor('#08694f'), '#ffffff');
});
