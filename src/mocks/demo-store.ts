import { ApiError } from '../api/api.ts';
import { parseGeo } from '../modules/map/geo.ts';
import { same, finished, type ReportDefinition, type Run, content } from '../api/contract.ts';
import type { Content, FormDefinition, Material, Research, RunSummary, VersionRef } from '../api/contract.ts';

type Entry = { material: Material; text: string };
type Job = { run: Run; key: string; fail: boolean; report?: ReportDefinition };
type Database = {
    jobs: Job[];
    studies: Research[];
    deleted: string[];
    entries: Entry[];
    forms: FormDefinition[];
    receipts: { operation: string; key: string; body: string; result: Research | Material }[];
};
const shared = { id: 'demo-material', version: 1 };
const reportSource = { ...shared, version: 2 };
const day = (n: number) => new Date(Date.UTC(2026, 11, n, 9)).toISOString();

function examples(): Database {
    function study(id: string, title: string, date: number, ref = shared): Research {
        return {
            key: { id, version: 1 }, title, values: { name: title, topic: 'territory' },
            materials: [ref], form: { id: 'research', version: 2 }, favorite: id === 'park',
            archived: id === 'archive', updatedAt: day(date), latestSuccessfulRunId: id === 'boundary' ? 'demo-run' : null,
        };
    }
    function entry(key: VersionRef, name: string, text: string, indexStatus: Material['indexStatus'] = 'indexed'): Entry {
        const geo = name.endsWith('.geojson');
        return { material: { key, name, createdAt: day(key.version), kind: geo ? 'geojson' : 'document',
            mediaType: geo ? 'application/geo+json' : 'text/plain', indexStatus }, text };
    }
    return {
        jobs: [], receipts: [], forms: [], deleted: [],
        studies: [
            study('park', 'Участок у городского парка', 18),
            study('trail', 'Пешеходный маршрут вдоль реки', 15),
            study('boundary', 'Границы зелёной зоны', 12, reportSource),
            study('archive', 'План озеленения квартала', 4),
        ],
        entries: [
            entry(reportSource, 'Учебная справка.txt', 'Границы парка проходят вдоль реки. Требуется уточнение кадастрового плана.'),
            entry(shared, 'Учебная справка.txt', 'Парк расположен у реки.'),
            entry({ id: 'river', version: 1 }, 'Водоохранная зона.txt', 'Береговая полоса реки предназначена для общего пользования.'),
            entry({ id: 'point', version: 1 }, 'Участок.geojson', '{"type":"Point","coordinates":[37.6,55.7]}', 'excluded'),
            entry({ id: 'plan', version: 1 }, 'Проект.txt', 'Схема размещения остановок.', 'pending'),
        ],
    };
}

export function demoHistory(id: string): RunSummary[] {
    return id === 'boundary' ? [
        { id: 'demo-failure', state: 'failed', createdAt: day(12) },
        { id: 'demo-run', state: 'succeeded', createdAt: day(10) },
    ] : [];
}

export function demoStore(storage: Storage, requireSession: () => Promise<void>, now: () => number) {
    const name = 'geocontext.demo.workspace.v2';
    async function transaction<T>(change: (db: Database) => T, write = false) {
        async function execute() {
            await requireSession();
            const raw = storage.getItem(name);
            const db: Database = raw ? JSON.parse(raw) : examples();
            db.jobs ??= [];
            const result = change(db);
            if (write) storage.setItem(name, JSON.stringify(db));
            return result;
        }
        return globalThis.navigator?.locks ? navigator.locks.request(name, execute) : execute();
    }

    function once<T extends Material | Research>(db: Database, operation: string, key: string, input: unknown, run: () => T): T {
        const body = JSON.stringify(input);
        const old = db.receipts.find(r => r.operation === operation && r.key === key);
        if (old) {
            if (old.body !== body) throw new ApiError(409, 'conflict');
            return old.result as T;
        }
        const result = run();
        db.receipts.push({ operation, key, body, result });
        return result;
    }

    function find(db: Database, id: string, version?: number) {
        const data = db.studies.find(s => s.key.id === id && (!version || s.key.version === version));
        if (!data || db.deleted.includes(id)) throw new ApiError(404, 'not_found');
        return data;
    }
    const snapshot = (data: Research) => ({ data, etag: '"' + data.key.version + '"' });
    function check(db: Database, id: string, etag: string) {
        const data = find(db, id);
        if (snapshot(data).etag !== etag) throw new ApiError(412, 'version_conflict');
        return data;
    }
    function save(db: Database, body: Content, old?: Research) {
        const key = old ? { id: old.key.id, version: old.key.version + 1 } : { id: crypto.randomUUID(), version: 1 };
        const data = { ...content(body), key, updatedAt: new Date(now()).toISOString(),
            latestSuccessfulRunId: old?.latestSuccessfulRunId ?? null };
        db.studies.unshift(data);
        return data;
    }
    function latest(db: Database) {
        return db.entries.filter((e,i) => db.entries.findIndex(m => m.material.key.id === e.material.key.id) === i);
    }
    function entry(db: Database, ref: VersionRef) {
        const item = db.entries.find(e => same(e.material.key, ref));
        if (!item) throw new ApiError(404, 'not_found');
        return item;
    }

    function suggestions(db: Database, run: Run) {
        const study = find(db, run.research.id, run.research.version);
        const terms = new Set((study.title + ' ' + (study.values.question ?? ''))
            .toLowerCase().match(/[а-яёa-z0-9]{3,}/g));
        return latest(db).filter(({ material: m }) => m.indexStatus === 'indexed'
            && !run.selectedSources.some(s => s.id === m.key.id))
            .map(({ material, text }) => {
                const document = (material.name + ' ' + text).toLowerCase();
                return { ref: material.key, score: [...terms].filter(word => document.includes(word)).length };
            })
            .sort((a, b) => b.score - a.score).map(item => item.ref);
    }

    function job(db: Database, id: string) {
        const item = db.jobs.find(j => j.run.id === id);
        if (!item) throw new ApiError(404, 'not_found');
        return item;
    }

    function complete(db: Database, item: Job) {
        const { run } = item;
        if (item.fail) {
            run.state = 'failed';
            run.failure = { status: 503, title: 'Учебный сбой', code: 'unavailable' };
            return;
        }
        const study = find(db, run.research.id, run.research.version);
        const sources = [...run.selectedSources, ...run.confirmedSources];
        const inputs = sources.map(ref => entry(db, ref));
        const layers = inputs.filter(e => e.material.kind === 'geojson')
            .map(({ material }) => ({ title: material.name, material: material.key }));
        item.report = {
            formatVersion: 1, schemaId: 'demo-result', schemaVersion: 1, runId: run.id,
            title: study.title, sources,
            blocks: [
                { kind: 'text', id: 'input', title: 'Интерпретация задачи',
                    text: String(study.values.question || study.title) },
                { kind: 'text', id: 'result', title: 'Учебный вывод',
                    text: sources.length ? 'Материалы собраны для проверки. Геометрический анализ не выполнялся.'
                        : 'Без источников недостаточно данных для вывода.' },
                { kind: 'table', id: 'inputs', title: 'Использованные версии', columns: ['Материал', 'Ред.', 'Выбор'],
                    rows: inputs.map(({ material: m }, i) => [m.name, String(m.key.version),
                        i < run.selectedSources.length ? 'Вручную' : 'Подтверждён']) },
                ...inputs.map(({ material, text }, i) => ({
                    kind: 'evidence', id: 'proof-' + i, title: material.name, sources: [material.key],
                    text: material.kind === 'geojson' ? 'Объекты исходного слоя показаны без изменений.' : text.slice(0, 320),
                })),
                { kind: 'map', id: 'map', title: 'Пространственные данные', layers },
            ],
        };
        run.state = 'succeeded';
        find(db, study.key.id).latestSuccessfulRunId = run.id;
    }

    return {
        material: (ref: VersionRef) => transaction(db => entry(db, ref).material),
        original: (ref: VersionRef) => transaction(db => entry(db, ref).text),
        start: (ref: VersionRef, key: string, fail = false) => transaction(db => {
            const previous = db.jobs.find(j => j.key === key);
            if (previous) {
                if (!same(previous.run.research, ref) || previous.fail !== fail) throw new ApiError(409, 'conflict');
                return previous.run;
            }
            const study = find(db, ref.id);
            if (!same(study.key, ref) || db.jobs.some(j => j.run.research.id === ref.id && !finished(j.run.state)))
                throw new ApiError(409, 'conflict');
            study.materials.forEach(m => entry(db, m));
            const time = new Date(now()).toISOString();
            const run: Run = {
                id: crypto.randomUUID(), research: ref, state: 'queued', createdAt: time, updatedAt: time,
                selectedSources: study.materials, suggestedSources: [], confirmedSources: [],
            };
            db.jobs.unshift({ run, key, fail });
            return run;
        }, true),
        status: (id: string) => transaction<Run>(db => {
            const example = demoHistory('boundary').find(r => r.id === id);
            if (example) {
                find(db, 'boundary');
                return {
                    ...example, updatedAt: example.createdAt, research: { id: 'boundary', version: 1 },
                    selectedSources: [reportSource], suggestedSources: [], confirmedSources: [],
                    failure: example.state === 'failed' ? { code: 'unavailable', status: 503, title: 'Учебный сбой' } : undefined,
                };
            }
            const item = job(db, id);
            const { run } = item;
            if (finished(run.state)) return run;
            if (run.state === 'queued') run.state = 'searching';
            else if (run.state === 'searching') {
                run.suggestedSources = suggestions(db, run);
                run.state = run.suggestedSources.length ? 'awaiting_confirmation' : 'running';
            } else if (run.state === 'running') complete(db, item);
            if (run.state === 'awaiting_confirmation' && !same(find(db, run.research.id).key, run.research)) {
                run.state = 'failed';
                run.failure = { status: 409, title: 'Версия изменилась', code: 'conflict' };
            }
            run.updatedAt = new Date(now()).toISOString();
            return run;
        }, true),
        decide: (id: string, accepted: VersionRef[]) => transaction(db => {
            const { run } = job(db, id);
            if (new Set(accepted.map(a => a.id)).size !== accepted.length ||
                accepted.some(a => !run.suggestedSources.some(s => same(a, s)))) throw new ApiError(422, 'validation_failed');
            if (run.state !== 'awaiting_confirmation') {
                if ((run.state === 'running' || finished(run.state)) && run.failure?.code !== 'conflict'
                    && accepted.length === run.confirmedSources.length
                    && accepted.every(a => run.confirmedSources.some(s => same(a, s)))) return run;
                throw new ApiError(409, 'conflict');
            }
            const study = find(db, run.research.id);
            if (!same(run.research, study.key)) throw new ApiError(409, 'conflict');
            if (accepted.length) save(db, { ...study, materials: [...study.materials, ...accepted] }, study);
            run.confirmedSources = accepted;
            run.state = 'running';
            run.updatedAt = new Date(now()).toISOString();
            return run;
        }, true),
        report: (id: string) => transaction(db => {
            if (id === 'demo-failure') {
                find(db, 'boundary');
                throw new ApiError(409, 'conflict');
            }
            const report = job(db, id).report;
            if (!report) throw new ApiError(409, 'conflict');
            return report;
        }),
        remember: (form: FormDefinition) => transaction(db => {
            if (!db.forms.some(f => f.schemaId === form.schemaId && f.schemaVersion === form.schemaVersion)) db.forms.push(form);
            return form;
        }, true),
        schema: (key: VersionRef) => transaction(db => db.forms.find(f => f.schemaId === key.id && f.schemaVersion === key.version)),
        researches: (archived: boolean) => transaction(db => db.studies.filter((s,i) =>
            !db.deleted.includes(s.key.id) && s.archived === archived && db.studies.findIndex(x => x.key.id === s.key.id) === i)),
        get: (id: string) => transaction(db => snapshot(find(db, id))),
        create: (body: Content, key: string) => transaction(db =>
            snapshot(once(db, 'create', key, body, () => save(db, body))), true),
        update: (id: string, body: Content, etag: string) => transaction(db => snapshot(save(db, body, check(db, id, etag))), true),
        duplicate: (source: VersionRef, key: string) => transaction(db => snapshot(once(db, 'duplicate', key, source, () => {
            const original = find(db, source.id, source.version);
            const title = original.title + ' (копия)';
            return save(db, { ...original, title, values: { ...original.values, name: title }, favorite: false, archived: false });
        })), true),
        remove: (id: string, etag: string) => transaction(db => {
            check(db, id, etag);
            db.deleted.push(id);
            db.jobs = db.jobs.filter(j => j.run.research.id !== id);
            db.studies = db.studies.filter(s => s.key.id !== id);
            db.receipts = db.receipts.filter(r => r.result.key.id !== id);
        }, true),
        history: (id: string) => transaction(db => [
            ...db.jobs.filter(j => j.run.research.id === id).map(({ run: { id, state, createdAt } }) => ({ id, state, createdAt })),
            ...demoHistory(find(db, id).key.id),
        ]),
        materials: () => transaction(db => latest(db).map(e => e.material)),
        versions: (id: string) => transaction(db => db.entries.map(e => e.material).filter(m => m.key.id === id)),
        search: (query: string, mode: string) => transaction(db => {
            const terms = [query.toLowerCase()];
            if (mode === 'semantic') {
                for (const group of [['зел', 'парк', 'сквер', 'лес'], ['вод', 'берег', 'рек', 'набереж'], ['земл', 'участ', 'кадастр']]) {
                    if (group.some(t => terms[0].includes(t))) terms.push(...group);
                }
            }
            return latest(db).flatMap(({ material, text }) => {
                if (mode === 'semantic' && material.indexStatus !== 'indexed') return [];
                const line = material.name + ' ' + text;
                const pos = terms.map(term => line.toLowerCase().indexOf(term)).find(i => i >= 0);
                return pos === undefined ? [] : [{ material, excerpt: line.slice(Math.max(0, pos - 40), pos + 120) }];
            });
        }),
        async upload(file: File, key: string, previous?: VersionRef) {
            if (file.size > 200000) throw new ApiError(413, 'too_large');
            const text = await file.text();
            const geo = /\.geojson$/i.test(file.name);
            if (geo) {
                try { parseGeo(text); } catch { throw new ApiError(422, 'validation_failed'); }
            } else if (!/\.(txt|md)$/i.test(file.name)) throw new ApiError(422, 'validation_failed');
            return transaction(db => once(db, 'upload', key, [file.name, file.type, text, previous], () => {
                const last = db.entries.find(e => e.material.key.id === previous?.id)?.material;
                const kind = geo ? 'geojson' : 'document';
                if (previous && (last?.key.version !== previous.version || last.kind !== kind)) throw new ApiError(409, 'conflict');
                const material: Material = {
                    key: { id: previous?.id ?? crypto.randomUUID(), version: (previous?.version ?? 0) + 1 },
                    name: file.name, kind, createdAt: new Date(now()).toISOString(),
                    indexStatus: geo ? 'excluded' : 'indexed', mediaType: geo ? 'application/geo+json' : file.type || 'text/plain',
                };
                db.entries.unshift({ material, text });
                return material;
            }), true);
        },
    };
}
