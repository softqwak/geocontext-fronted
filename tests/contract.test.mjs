import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { test } from 'node:test';
import SwaggerParser from '@apidevtools/swagger-parser';
import Ajv2020 from 'ajv/dist/2020.js';
import { isForm, isReport, supportedField } from '../src/api/contract.ts';

const json = async path => JSON.parse(await readFile(new URL('../' + path, import.meta.url), 'utf8'));
const ajv = new Ajv2020({ strict: false });

test('OpenAPI 3.1 references resolve and operation IDs are unique', async () => {
    const spec = await SwaggerParser.validate(fileURLToPath(new URL('../contract/openapi.json', import.meta.url)));
    const ids = Object.values(spec.paths).flatMap(path => Object.values(path)
        .filter(item => item && typeof item === 'object' && typeof item.operationId === 'string')
        .map(operation => operation.operationId));
    assert.equal(new Set(ids).size, ids.length);
    assert.ok(ids.includes('getForm') && ids.includes('confirmSources'));
});

test('Adding a built-in field changes the live definition without a client change', async () => {
    const validate = ajv.compile(await json('contract/form.schema.json'));
    const form = await json('demo/form.json');
    assert.ok(validate(form), JSON.stringify(validate.errors));
    form.fields.push({ id: 'scale', label: 'Масштаб', kind: 'number' });
    assert.ok(validate(form));
    assert.ok(isForm(form));
    assert.equal(supportedField(form.fields.at(-1)).kind, 'number');
    form.fields.push({ id: 'future', label: '<script>danger()</script>', kind: 'future', required: true });
    assert.ok(validate(form));
    assert.ok(isForm(form));
    assert.equal(supportedField(form.fields.at(-1)), undefined);
    form.fields.push({ id: 'missing-options', label: 'Недоступный выбор', kind: 'select' });
    assert.equal(validate(form), false);
    assert.equal(supportedField(form.fields.at(-1)), undefined);
    form.formatVersion++;
    assert.equal(validate(form), false);
    assert.equal(isForm(form), false);
});

test('Synthetic report has versioned sources and can carry an unknown block', async () => {
    const validate = ajv.compile(await json('contract/report.schema.json'));
    const report = await json('demo/report.json');
    assert.ok(validate(report), JSON.stringify(validate.errors));
    assert.ok(isReport(report));
    report.blocks.push({ ...report.blocks[0] });
    assert.equal(isReport(report), false);
    report.blocks.pop();
    report.sources[0].version = 0;
    assert.equal(validate(report), false);
    assert.equal(isReport(report), false);
});
