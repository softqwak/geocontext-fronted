import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { test } from 'node:test';
import { ApiError, createHttpApi } from '../src/api/api.ts';
import {
    changedRagFields, confirmRagReload, formRequiresReindex, isRagDirty, mapServerRagFieldErrors,
    mergeRagAfterSave, ragFormFromConfig, ragUpdateFromForm, reindexChangedFields, requiresReindex,
    validateRagForm,
} from '../src/features/account/rag.ts';
import {
    canLaunchOperation, isActiveOperation, operationBlockedLabel, operationStateLabels, operationStateTone,
} from '../src/features/account/operations.ts';
import { ownerCapabilities, viewerCapabilities } from '../src/api/contract.ts';

const config = {
    demo: true,
    version: 3,
    enabled: true,
    searchMode: 'semantic',
    topK: 5,
    threshold: 0.35,
    chunkSize: 800,
    chunkOverlap: 120,
    embeddingModel: 'demo-embed',
    generationModel: 'demo-local',
    provider: 'local',
    monthlyLimit: { amount: 10, currency: 'USD' },
    onLimit: 'block',
    updatedAt: '2026-12-08T09:00:00.000Z',
};

test('RAG form maps config, detects changes and dirty state', () => {
    const form = ragFormFromConfig(config);
    assert.equal(form.limitEnabled, true);
    assert.equal(form.monthlyLimitAmount, 10);
    assert.equal(form.monthlyLimitCurrency, 'USD');
    assert.deepEqual(changedRagFields(config, form), []);
    assert.equal(isRagDirty(config, form), false);

    assert.deepEqual(changedRagFields(config, { ...form, topK: 7 }), ['topK']);
    assert.deepEqual(changedRagFields(config, { ...form, enabled: false, onLimit: 'degrade' }), ['enabled', 'onLimit']);
    assert.deepEqual(changedRagFields(config, { ...form, embeddingModel: '  demo-embed  ' }), []);
    assert.deepEqual(changedRagFields(config, { ...form, limitEnabled: false }), ['monthlyLimit']);
    assert.deepEqual(changedRagFields(config, { ...form, monthlyLimitAmount: 0 }), ['monthlyLimit']);
    assert.deepEqual(changedRagFields(config, { ...form, monthlyLimitCurrency: 'eur' }), ['monthlyLimit']);
    assert.equal(isRagDirty(config, { ...form, threshold: 0.5 }), true);

    const noLimit = ragFormFromConfig({ ...config, monthlyLimit: null });
    assert.equal(noLimit.limitEnabled, false);
    assert.equal(noLimit.monthlyLimitCurrency, '');
    assert.deepEqual(changedRagFields({ ...config, monthlyLimit: null }, noLimit), []);
    assert.deepEqual(
        changedRagFields({ ...config, monthlyLimit: null }, { ...noLimit, limitEnabled: true, monthlyLimitAmount: 1, monthlyLimitCurrency: 'USD' }),
        ['monthlyLimit'],
    );
});

test('RAG form validation mirrors contract bounds', () => {
    const form = ragFormFromConfig(config);
    assert.deepEqual(validateRagForm(form), {});

    const errors = validateRagForm({
        ...form,
        topK: 0,
        threshold: 1.1,
        chunkSize: 32,
        chunkOverlap: 32,
        embeddingModel: ' ',
        generationModel: 'x'.repeat(129),
        provider: '',
        limitEnabled: true,
        monthlyLimitAmount: -1,
        monthlyLimitCurrency: 'US',
    });
    for (const field of [
        'topK', 'threshold', 'chunkSize', 'chunkOverlap', 'embeddingModel',
        'generationModel', 'provider', 'monthlyLimit',
    ]) {
        assert.ok(errors[field], field);
    }

    assert.ok(validateRagForm({ ...form, chunkOverlap: 800 }).chunkOverlap);
    assert.ok(validateRagForm({ ...form, chunkOverlap: 4097 }).chunkOverlap);
    assert.deepEqual(validateRagForm({ ...form, chunkOverlap: 0 }), {});
    assert.ok(validateRagForm({ ...form, topK: 1.5 }).topK);
    assert.ok(validateRagForm({ ...form, topK: null }).topK);
    assert.ok(validateRagForm({ ...form, threshold: Number.NaN }).threshold);
    assert.ok(validateRagForm({ ...form, limitEnabled: true, monthlyLimitCurrency: 'usd' }).monthlyLimit === undefined);
    assert.ok(validateRagForm({ ...form, limitEnabled: true, monthlyLimitAmount: null }).monthlyLimit);
    assert.deepEqual(validateRagForm({ ...form, limitEnabled: false, monthlyLimitAmount: null, monthlyLimitCurrency: '' }), {});
});

test('RAG update builder trims text and keeps monthly limit nullable', () => {
    const form = ragFormFromConfig(config);
    const update = ragUpdateFromForm({
        ...form,
        topK: 7,
        embeddingModel: '  demo-embed  ',
        generationModel: ' demo-local ',
        provider: ' local ',
        monthlyLimitCurrency: 'eur',
    }, config.version);
    assert.equal(update.version, 3);
    assert.equal(update.topK, 7);
    assert.equal(update.embeddingModel, 'demo-embed');
    assert.equal(update.generationModel, 'demo-local');
    assert.equal(update.provider, 'local');
    assert.deepEqual(update.monthlyLimit, { amount: 10, currency: 'EUR' });

    const withoutLimit = ragUpdateFromForm({ ...form, limitEnabled: false }, config.version);
    assert.equal(withoutLimit.monthlyLimit, null);
    assert.throws(() => ragUpdateFromForm(form, 0));
});

test('Reindex requirement follows indexing fields only', () => {
    const form = ragFormFromConfig(config);
    assert.equal(requiresReindex([]), false);
    assert.equal(formRequiresReindex(config, form), false);

    for (const change of [
        { chunkSize: 900 },
        { chunkOverlap: 100 },
        { embeddingModel: 'other-embed' },
        { provider: 'demo-cloud' },
    ]) {
        const next = { ...form, ...change };
        assert.equal(formRequiresReindex(config, next), true, JSON.stringify(change));
        assert.equal(reindexChangedFields(config, next).length, 1);
    }

    for (const change of [
        { enabled: false },
        { searchMode: 'fulltext' },
        { topK: 9 },
        { threshold: 0.5 },
        { generationModel: 'demo-cloud-model' },
        { limitEnabled: false },
        { onLimit: 'degrade' },
    ]) {
        const next = { ...form, ...change };
        assert.equal(formRequiresReindex(config, next), false, JSON.stringify(change));
    }

    assert.equal(formRequiresReindex(config, { ...form, chunkSize: 900, topK: 9 }), true);
    assert.deepEqual(reindexChangedFields(config, { ...form, chunkSize: 900, topK: 9 }), ['chunkSize']);
});

test('Server field errors map to RAG form fields', () => {
    const errors = mapServerRagFieldErrors({
        topK: ['out_of_range'],
        'monthlyLimit.amount': ['must_be_positive'],
        monthlyLimit: ['invalid_currency'],
        unknown: ['ignored'],
    });
    assert.equal(errors.topK, 'out_of_range');
    assert.match(errors.monthlyLimit, /must_be_positive/);
    assert.match(errors.monthlyLimit, /invalid_currency/);
    assert.equal(errors.unknown, undefined);
    assert.deepEqual(mapServerRagFieldErrors(undefined), {});
});

test('Operation helpers describe availability, state and launch rights', () => {
    const available = {
        id: 'reindex-library', title: 'Переиндексация', available: true,
        blockedReason: null, confirmationRequired: true, destructive: false,
    };
    const blocked = {
        id: 'create-backup', title: 'Копия', available: false,
        blockedReason: 'not_connected', confirmationRequired: true, destructive: false,
    };
    assert.equal(operationBlockedLabel(available), null);
    assert.equal(operationBlockedLabel(blocked), 'Не подключено');
    assert.equal(operationBlockedLabel({ ...blocked, blockedReason: 'maintenance' }), 'maintenance');
    assert.equal(operationBlockedLabel({ ...blocked, blockedReason: '' }), 'Недоступно');

    assert.equal(canLaunchOperation(available, ownerCapabilities), true);
    assert.equal(canLaunchOperation(available, viewerCapabilities), false);
    assert.equal(canLaunchOperation(available, ownerCapabilities, true), false);
    assert.equal(canLaunchOperation(available, ownerCapabilities, false, true), false);
    assert.equal(canLaunchOperation(blocked, ownerCapabilities), false);

    assert.equal(isActiveOperation({ state: 'queued' }), true);
    assert.equal(isActiveOperation({ state: 'running' }), true);
    assert.equal(isActiveOperation({ state: 'succeeded' }), false);
    assert.equal(isActiveOperation({ state: 'failed' }), false);
    assert.equal(operationStateTone('running'), 'info');
    assert.equal(operationStateTone('succeeded'), 'success');
    assert.equal(operationStateTone('failed'), 'error');
    assert.ok(operationStateLabels.queued);
});

test('RAG save response keeps edits made while the request was pending', () => {
    const savedConfig = { ...config, version: config.version + 1, topK: 5 };
    const result = {
        config: savedConfig,
        effectiveForNewRuns: ['topK'],
        reindexRequired: false,
        reindexReason: null,
    };
    const submitted = ragFormFromConfig({ ...config, version: config.version + 1, topK: 5 });
    const clean = mergeRagAfterSave(submitted, 1, 1, result);
    assert.equal(clean.keepLocal, false);
    assert.equal(clean.dirty, false);
    assert.equal(clean.config.version, savedConfig.version);
    assert.equal(clean.form.topK, 5);

    const edited = { ...submitted, topK: 9 };
    const merged = mergeRagAfterSave(edited, 3, 1, result);
    assert.equal(merged.keepLocal, true);
    assert.equal(merged.form.topK, 9);
    assert.equal(merged.dirty, true);
    assert.deepEqual(changedRagFields(merged.config, merged.form), ['topK']);
    const next = ragUpdateFromForm(merged.form, merged.config.version);
    assert.equal(next.version, savedConfig.version);
    assert.equal(next.topK, 9);
});

test('RAG refresh asks before discarding a dirty draft and skips dialog when clean', () => {
    let prompts = 0;
    let message = '';
    assert.equal(confirmRagReload(false, text => {
        prompts++;
        message = text;
        return false;
    }), true);
    assert.equal(prompts, 0);
    assert.equal(message, '');

    assert.equal(confirmRagReload(true, text => {
        prompts++;
        message = text;
        return false;
    }), false);
    assert.equal(prompts, 1);
    assert.match(message, /несохранённые изменения/i);

    assert.equal(confirmRagReload(true, () => true), true);
});

test('RAG settings component uses save merge and guarded refresh helpers', async () => {
    const source = await readFile(new URL('../src/features/account/RagSettings.vue', import.meta.url), 'utf8');
    assert.match(source, /mergeRagAfterSave\(/);
    assert.match(source, /confirmRagReload\(/);
    assert.match(source, /const submittedRevision = formRevision/);
    assert.doesNotMatch(source, /form\.value = ragFormFromConfig\(result\.config\)/);
});

test('HTTP API keeps validation field errors from Problem responses', async () => {
    const api = createHttpApi(async () => Response.json({
        title: 'Ошибка проверки', status: 422, code: 'validation_failed',
        fieldErrors: { topK: ['out_of_range'] },
    }, { status: 422 }));
    await assert.rejects(
        api.updateRag({
            version: 1, enabled: true, searchMode: 'semantic', topK: 99, threshold: 0.3,
            chunkSize: 800, chunkOverlap: 120, embeddingModel: 'embed', generationModel: 'gen',
            provider: 'local', monthlyLimit: null, onLimit: 'block',
        }),
        error => error instanceof ApiError && error.status === 422
            && error.code === 'validation_failed'
            && error.fieldErrors?.topK?.[0] === 'out_of_range',
    );
});
