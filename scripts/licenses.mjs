import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const read = async path => JSON.parse(await readFile(new URL('../' + path, import.meta.url), 'utf8'));
const manifest = await read('package.json');
const lock = await read('package-lock.json');
const notices = await readFile(new URL('../THIRD-PARTY-NOTICES.md', import.meta.url), 'utf8');

for (const [scope, direct] of [
    ['runtime', manifest.dependencies],
    ['dev', manifest.devDependencies],
]) {
    for (const [name, version] of Object.entries(direct)) {
        const dependency = lock.packages['node_modules/' + name];
        const installed = await read('node_modules/' + name + '/package.json');
        const expected = name === 'ol' ? 'BSD-2-Clause' : ['typescript', 'echarts', 'pdfjs-dist'].includes(name) ? 'Apache-2.0' : 'MIT';
        assert.equal(dependency.version, version, name);
        assert.equal(installed.version, version, name);
        assert.equal(dependency.license, expected, name);
        assert.equal(installed.license, expected, name);
        assert.ok(notices.includes('| ' + [name, version, expected, scope].join(' | ') + ' |'), name);
        console.log(name, version, expected, scope);
    }
}
