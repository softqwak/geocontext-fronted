// ????????????? ?????? ????-???????? ????????????.

import {
    cloneAuthor, clonePolicy, cloneQuestion, cloneStatementSource, statementSourceFromReport,
    type Address, type MaterialVersion, type Permissions, type Policy, type ReportAnswer, type ResearchReport,
    type ResearchQuestion, type ResearchRun, type ResearchStudy, type ResearchTemplate, type Statement,
    type StatementResultSource,
} from '../research-model.ts';
import {
    ME, ORION, VEGA, day, hash64, makeAuthor, makePolicy, makeSignature, makeRights,
    openPermissions, useOnlyPermissions, appendPermissions, hiddenPermissions, ownRights,
    exampleMaterial, exampleQuestion,
    type Database, type StoredMaterial,
} from './research-demo-shared.ts';

export function examples(): Database {
    const ownPolicy = makePolicy('pol-own', openPermissions(), ME.did, day(1));
    const researchPolicy = makePolicy('pol-research-open', openPermissions(), ME.did, day(2), { kind: 'author_default' });
    const orionUse = makePolicy('pol-orion-use', useOnlyPermissions(), ORION.did, day(3), { kind: 'author_default' });
    const orionAppend = makePolicy('pol-orion-append', appendPermissions(), ORION.did, day(4), { kind: 'author_default' });
    const vegaOpen = makePolicy('pol-vega-open', appendPermissions(), VEGA.did, day(4), { kind: 'author_default' });
    const hidden = makePolicy('pol-hidden', hiddenPermissions(), ORION.did, day(5), { kind: 'author_default' });

    const materials: StoredMaterial[] = [
        exampleMaterial({
            id: 'doc-zoning', version: 1, title: 'Регламент зонирования.txt', kind: 'document', author: ME,
            policy: ownPolicy, createdAt: day(2),
            content: { kind: 'document', title: 'Регламент зонирования.txt', mediaType: 'text/plain',
                text: 'На участке у парка действуют ограничения по высоте и озеленению. Требуется согласование с комиссией.' },
            indexStatus: 'indexed',
        }),
        exampleMaterial({
            id: 'doc-zoning', version: 2, title: 'Регламент зонирования.txt', kind: 'document', author: ME,
            policy: ownPolicy, createdAt: day(17),
            content: { kind: 'document', title: 'Регламент зонирования.txt', mediaType: 'text/plain',
                text: 'На участке у парка действуют ограничения по высоте до 18 метров, озеленение не менее 35 процентов. Требуется кадастровая проверка.' },
            indexStatus: 'indexed',
        }),
        exampleMaterial({
            id: 'geo-park', version: 1, title: 'Зелёная зона.geojson', kind: 'geojson', author: ME,
            policy: ownPolicy, createdAt: day(4),
            content: { kind: 'geojson', title: 'Зелёная зона.geojson', mediaType: 'application/geo+json', geoJson: {
                type: 'FeatureCollection',
                features: [
                    { type: 'Feature', properties: { name: 'Парк', category: 'зелёная зона' },
                        geometry: { type: 'Polygon', coordinates: [[[37.58, 55.72], [37.63, 55.72], [37.63, 55.76], [37.58, 55.76], [37.58, 55.72]]] } },
                    { type: 'Feature', properties: { name: 'Вход', category: 'точка доступа' },
                        geometry: { type: 'Point', coordinates: [37.605, 55.74] } },
                ],
            } },
            indexStatus: 'excluded',
        }),
        exampleMaterial({
            id: 'geo-boundary', version: 1, title: 'Границы зелёной зоны.geojson', kind: 'geojson', author: ME,
            policy: ownPolicy, createdAt: day(8),
            content: { kind: 'geojson', title: 'Границы зелёной зоны.geojson', mediaType: 'application/geo+json', geoJson: {
                type: 'FeatureCollection',
                features: [{ type: 'Feature', properties: { name: 'Граница зелёной зоны', area: '42 га' },
                    geometry: { type: 'Polygon', coordinates: [[[37.55, 55.7], [37.66, 55.7], [37.66, 55.78], [37.55, 55.78], [37.55, 55.7]]] } }],
            } },
            indexStatus: 'excluded',
        }),
        exampleMaterial({
            id: 'doc-plan', version: 1, title: 'Проект благоустройства.txt', kind: 'document', author: ME,
            policy: ownPolicy, createdAt: day(9),
            content: { kind: 'document', title: 'Проект благоустройства.txt', mediaType: 'text/plain',
                text: 'Проект предусматривает новые пешеходные дорожки, освещение и сохранение существующих деревьев.' },
            indexStatus: 'indexed',
        }),
        exampleMaterial({
            id: 'doc-river', version: 1, title: 'Водоохранная полоса.md', kind: 'document', author: ORION,
            policy: orionUse, createdAt: day(5),
            content: { kind: 'document', title: 'Водоохранная полоса.md', mediaType: 'text/markdown',
                text: 'Береговая полоса реки предназначена для общего пользования. В водоохранной зоне запрещены сбросы и стоянка транспорта.' },
            indexStatus: 'indexed',
        }),
        exampleMaterial({
            id: 'geo-river', version: 1, title: 'Береговая линия.geojson', kind: 'geojson', author: ORION,
            policy: orionUse, createdAt: day(5),
            content: { kind: 'geojson', title: 'Береговая линия.geojson', mediaType: 'application/geo+json', geoJson: {
                type: 'FeatureCollection',
                features: [{ type: 'Feature', properties: { name: 'Береговая линия', width: '20 м' },
                    geometry: { type: 'LineString', coordinates: [[37.67, 55.71], [37.7, 55.75], [37.74, 55.77]] } }],
            } },
            indexStatus: 'excluded',
        }),
        exampleMaterial({
            id: 'doc-cadastre', version: 1, title: 'Кадастровая выписка.txt', kind: 'document', author: VEGA,
            policy: orionUse, createdAt: day(6),
            content: { kind: 'document', title: 'Кадастровая выписка.txt', mediaType: 'text/plain',
                text: 'Границы кадастрового участка уточнены, обременение поймы реки зарегистрировано.' },
            indexStatus: 'indexed',
        }),
        exampleMaterial({
            id: 'doc-hidden', version: 1, title: 'Закрытый документ.txt', kind: 'document', author: ORION,
            policy: hidden, createdAt: day(7),
            content: { kind: 'document', title: 'Закрытый документ.txt', mediaType: 'text/plain',
                text: 'Секретные сведения контрагента не должны попадать в выборки.' },
            indexStatus: 'indexed',
        }),
        exampleMaterial({
            id: 'geo-hidden', version: 1, title: 'Закрытый слой.geojson', kind: 'geojson', author: ORION,
            policy: hidden, createdAt: day(7),
            content: { kind: 'geojson', title: 'Закрытый слой.geojson', mediaType: 'application/geo+json', geoJson: {
                type: 'FeatureCollection', features: [],
            } },
            indexStatus: 'excluded',
        }),
    ];

    const mat = (id: string, version = 1): MaterialVersion => {
        const found = materials.find(item => item.id === id && item.version === version);
        if (!found) throw new Error('Seed material not found: ' + id);
        const view = { ...found };
        delete (view as Partial<StoredMaterial>).content;
        return view;
    };

    const qMoon = exampleQuestion({
        id: 'q-orion-1', version: 2, homeDid: ORION.did,
        text: 'Какие ограничения действуют в водоохранной зоне?',
        authors: [makeAuthor(ORION.did, 'author', day(6))],
        signatures: [makeSignature(ORION.did, 'author', day(6), 2, 'q-orion-1')],
        policy: makePolicy('pol-q-orion-use', useOnlyPermissions(), ORION.did, day(6), { kind: 'author_default' }),
        materials: [mat('doc-river'), mat('geo-river')],
        createdAt: day(6),
    });
    const qOrionAppend = exampleQuestion({
        id: 'q-orion-2', version: 1, homeDid: ORION.did,
        text: 'Как согласовать работы в границах парка?',
        authors: [makeAuthor(ORION.did, 'author', day(6))],
        signatures: [makeSignature(ORION.did, 'author', day(6), 1, 'q-orion-2')],
        policy: makePolicy('pol-q-orion-append', appendPermissions(), ORION.did, day(6), { kind: 'author_default' }),
        materials: [mat('doc-river')],
        createdAt: day(6),
    });
    const qHidden = exampleQuestion({
        id: 'q-orion-hidden', version: 1, homeDid: ORION.did,
        text: 'Закрытый вопрос окружения контрагента',
        authors: [makeAuthor(ORION.did, 'author', day(7))],
        signatures: [makeSignature(ORION.did, 'author', day(7), 1, 'q-orion-hidden')],
        policy: makePolicy('pol-q-hidden', hiddenPermissions(), ORION.did, day(7), { kind: 'author_default' }),
        materials: [mat('doc-hidden')],
        createdAt: day(7),
    });
    const qVega = exampleQuestion({
        id: 'q-vega-1', version: 1, homeDid: VEGA.did,
        text: 'Где проходят границы кадастровых участков?',
        authors: [makeAuthor(VEGA.did, 'author', day(7))],
        signatures: [makeSignature(VEGA.did, 'author', day(7), 1, 'q-vega-1')],
        policy: makePolicy('pol-q-vega-use', useOnlyPermissions(), VEGA.did, day(7), { kind: 'author_default' }),
        materials: [mat('doc-cadastre')],
        createdAt: day(7),
    });

    const parkResearchPolicy = makePolicy('pol-research-park', openPermissions(), ME.did, day(10), { kind: 'author_default' });
    const inherited = (id: string, title: string, permissions: Permissions, authorDid: string, at: string, from: Address): Policy =>
        makePolicy(id, permissions, authorDid, at, { kind: 'inherited', from }, true);
    const park1 = exampleQuestion({
        id: 'q-park-1', version: 1, homeDid: ME.did,
        text: 'Какие ограничения действуют на участке у парка?',
        authors: [makeAuthor(ME.did, 'author', day(10))],
        signatures: [makeSignature(ME.did, 'author', day(10), 1, 'q-park-1')],
        policy: inherited('pol-q-park-1', 'park', openPermissions(), ME.did, day(10), { id: 'park', version: 5 }),
        materials: [mat('doc-zoning', 1), mat('geo-park')],
        createdAt: day(10),
    });
    const park2 = exampleQuestion({
        id: 'q-park-2', version: 2, homeDid: ME.did,
        text: 'Как оформить доступ к территории?',
        authors: [makeAuthor(ME.did, 'author', day(10)), makeAuthor(ORION.did, 'coauthor', day(11), 2)],
        signatures: [
            makeSignature(ME.did, 'author', day(10), 1, 'q-park-2'),
            makeSignature(ORION.did, 'coauthor', day(11), 2, 'q-park-2-v2'),
        ],
        policy: inherited('pol-q-park-2', 'park', openPermissions(), ME.did, day(10), { id: 'park', version: 5 }),
        materials: [mat('doc-river')],
        createdAt: day(10),
    });
    const park3 = exampleQuestion({
        id: 'q-park-3', version: 1, homeDid: ME.did,
        text: 'Нужно ли согласование с экологами?',
        authors: [makeAuthor(ME.did, 'author', day(10))],
        signatures: [makeSignature(ME.did, 'author', day(10), 1, 'q-park-3')],
        policy: inherited('pol-q-park-3', 'park', openPermissions(), ME.did, day(10), { id: 'park', version: 5 }),
        materials: [],
        createdAt: day(10),
    });
    const park4 = exampleQuestion({
        id: 'q-park-4', version: 2, homeDid: ORION.did,
        text: 'Какие ограничения действуют в водоохранной зоне?',
        authors: [makeAuthor(ORION.did, 'author', day(6))],
        signatures: [makeSignature(ORION.did, 'author', day(6), 2, 'q-orion-1')],
        policy: makePolicy('pol-q-park-4', useOnlyPermissions(), ORION.did, day(6),
            { kind: 'inherited', from: { id: 'q-orion-1', version: 2 } }),
        materials: [mat('doc-river'), mat('geo-river')],
        origin: { agent: { ...ORION }, sourceQuestionId: 'q-orion-1', sourceVersion: 2 },
        createdAt: day(6),
    });

    const boundary1 = exampleQuestion({
        id: 'q-boundary-1', version: 1, homeDid: ME.did,
        text: 'Где проходят границы зелёной зоны?',
        authors: [makeAuthor(ME.did, 'author', day(8))],
        signatures: [makeSignature(ME.did, 'author', day(8), 1, 'q-boundary-1')],
        policy: inherited('pol-q-boundary-1', 'boundary', openPermissions(), ME.did, day(8), { id: 'boundary', version: 5 }),
        materials: [mat('geo-boundary'), mat('doc-cadastre')],
        createdAt: day(8),
    });
    const boundary2 = exampleQuestion({
        id: 'q-boundary-2', version: 1, homeDid: ME.did,
        text: 'Какие ограничения действуют в водоохранной полосе?',
        authors: [makeAuthor(ME.did, 'author', day(8))],
        signatures: [makeSignature(ME.did, 'author', day(8), 1, 'q-boundary-2')],
        policy: inherited('pol-q-boundary-2', 'boundary', openPermissions(), ME.did, day(8), { id: 'boundary', version: 5 }),
        materials: [mat('doc-river')],
        createdAt: day(8),
    });
    const boundary3 = exampleQuestion({
        id: 'q-boundary-3', version: 1, homeDid: ME.did,
        text: 'Как изменятся границы после благоустройства?',
        authors: [makeAuthor(ME.did, 'author', day(8))],
        signatures: [makeSignature(ME.did, 'author', day(8), 1, 'q-boundary-3')],
        policy: inherited('pol-q-boundary-3', 'boundary', openPermissions(), ME.did, day(8), { id: 'boundary', version: 5 }),
        materials: [mat('doc-plan')],
        createdAt: day(8),
    });

    const park: ResearchStudy = {
        id: 'park', version: 5, title: 'Участок у городского парка',
        questions: [park1, park2, park3, park4],
        policy: clonePolicy(parkResearchPolicy), rights: ownRights(),
        authors: [makeAuthor(ME.did, 'author', day(18))],
        editorDid: null,
        signatures: [makeSignature(ME.did, 'author', day(18), 5, 'park')],
        status: 'signed', createdAt: day(10), updatedAt: day(18),
        previous: null, derivedFrom: null, links: [park1, park2, park3, park4].map(q => ({ id: q.id, version: q.version })),
        etag: '"' + hash64('park:5') + '"',
        homeDid: ME.did, owner: { ...ME }, owned: true, favorite: true, archived: false,
        latestSuccessfulRunId: null,
        additionalFields: { priority: 'high', comment: 'Проверить границы с кадастром' },
        extraFields: { priority: 'high', comment: 'Проверить границы с кадастром' },
        extraSchema: [
            { id: 'priority', label: 'Приоритет', kind: 'select',
                options: [{ value: 'high', label: 'Высокий' }, { value: 'normal', label: 'Обычный' }] },
            { id: 'comment', label: 'Комментарий', kind: 'textarea', help: 'Не влияет на готовность к запуску' },
        ],
        origin: { kind: 'empty' },
    };

    const boundaryPolicy = makePolicy('pol-boundary', openPermissions(), ME.did, day(8), { kind: 'author_default' });
    const boundary: ResearchStudy = {
        id: 'boundary', version: 5, title: 'Границы зелёной зоны',
        questions: [boundary1, boundary2, boundary3],
        policy: clonePolicy(boundaryPolicy), rights: ownRights(),
        authors: [makeAuthor(ME.did, 'author', day(12))],
        editorDid: ORION.did,
        signatures: [
            makeSignature(ME.did, 'author', day(12), 3, 'boundary-v3'),
            makeSignature(ORION.did, 'editor', day(16), 4, 'boundary-v4'),
            makeSignature(ORION.did, 'editor', day(17), 5, 'boundary-v5'),
        ],
        status: 'signed', createdAt: day(3), updatedAt: day(17),
        previous: { id: 'boundary', version: 4 }, derivedFrom: null,
        links: [boundary1, boundary2, boundary3].map(q => ({ id: q.id, version: q.version })),
        etag: '"' + hash64('boundary:5') + '"',
        homeDid: ME.did, owner: { ...ME }, owned: true, favorite: false, archived: false,
        latestSuccessfulRunId: 'demo-run', origin: { kind: 'empty' },
    };

    const archive: ResearchStudy = {
        id: 'archive', version: 2, title: 'План озеленения квартала',
        questions: [exampleQuestion({
            id: 'q-archive-1', version: 1, homeDid: ME.did,
            text: 'Какие породы деревьев предусмотрены проектом?',
            authors: [makeAuthor(ME.did, 'author', day(4))],
            signatures: [makeSignature(ME.did, 'author', day(4), 1, 'q-archive-1')],
            policy: makePolicy('pol-q-archive', openPermissions(), ME.did, day(4),
                { kind: 'inherited', from: { id: 'archive', version: 2 } }),
            materials: [mat('doc-plan')], createdAt: day(4),
        })],
        policy: makePolicy('pol-archive', openPermissions(), ME.did, day(4), { kind: 'author_default' }),
        rights: ownRights(),
        authors: [makeAuthor(ME.did, 'author', day(4))],
        editorDid: null, signatures: [makeSignature(ME.did, 'author', day(4), 2, 'archive')],
        status: 'signed', createdAt: day(4), updatedAt: day(4),
        previous: null, derivedFrom: null, links: [{ id: 'q-archive-1', version: 1 }],
        etag: '"' + hash64('archive:2') + '"',
        homeDid: ME.did, owner: { ...ME }, owned: true, favorite: false, archived: true,
        latestSuccessfulRunId: null, origin: { kind: 'empty' },
    };

    const orionStudy: ResearchStudy = {
        id: 'orion-review', version: 2, title: 'Обзор водоохранных ограничений',
        questions: [cloneQuestion(qMoon)],
        policy: makePolicy('pol-orion-study', useOnlyPermissions(), ORION.did, day(5), { kind: 'author_default' }),
        rights: makeRights(useOnlyPermissions(), 'policy'),
        authors: [makeAuthor(ORION.did, 'author', day(5))],
        editorDid: null, signatures: [makeSignature(ORION.did, 'author', day(6), 2, 'orion-review')],
        status: 'signed', createdAt: day(5), updatedAt: day(6),
        previous: { id: 'orion-review', version: 1 }, derivedFrom: null,
        links: [{ id: qMoon.id, version: qMoon.version }],
        etag: '"' + hash64('orion-review:2') + '"',
        homeDid: ORION.did, owner: { ...ORION }, owned: false, favorite: false, archived: false,
        latestSuccessfulRunId: null, origin: { kind: 'empty' },
    };

    const vegaQuestion = exampleQuestion({
        id: 'q-vega-study-1', version: 1, homeDid: VEGA.did,
        text: 'Какие обременения есть у участка?',
        authors: [makeAuthor(VEGA.did, 'author', day(7))],
        signatures: [makeSignature(VEGA.did, 'author', day(7), 1, 'q-vega-study-1')],
        policy: makePolicy('pol-q-vega-study', appendPermissions(), VEGA.did, day(7),
            { kind: 'inherited', from: { id: 'vega-contour', version: 3 } }),
        materials: [mat('doc-cadastre')], createdAt: day(7),
    });
    const vegaStudy: ResearchStudy = {
        id: 'vega-contour', version: 3, title: 'Кадастровый контур участка',
        questions: [vegaQuestion],
        policy: makePolicy('pol-vega-study', appendPermissions(), VEGA.did, day(7), { kind: 'author_default' }),
        rights: makeRights(appendPermissions(), 'policy'),
        authors: [makeAuthor(VEGA.did, 'author', day(7))],
        editorDid: null, signatures: [makeSignature(VEGA.did, 'author', day(7), 3, 'vega-contour')],
        status: 'signed', createdAt: day(6), updatedAt: day(7),
        previous: { id: 'vega-contour', version: 2 }, derivedFrom: null,
        links: [{ id: vegaQuestion.id, version: vegaQuestion.version }],
        etag: '"' + hash64('vega-contour:3') + '"',
        homeDid: VEGA.did, owner: { ...VEGA }, owned: false, favorite: false, archived: false,
        latestSuccessfulRunId: null, origin: { kind: 'empty' },
    };

    const templatePolicy = makePolicy('pol-tpl', openPermissions(), ME.did, day(7), { kind: 'author_default' });
    const tplQ1 = exampleQuestion({
        id: 'q-tpl-1', version: 1, homeDid: ME.did,
        text: 'Какие ограничения действуют на участке?',
        authors: [makeAuthor(ME.did, 'author', day(7))],
        signatures: [makeSignature(ME.did, 'author', day(7), 1, 'q-tpl-1')],
        policy: makePolicy('pol-q-tpl-1', openPermissions(), ME.did, day(7),
            { kind: 'derived', from: { id: 'tpl-standard', version: 2 } }),
        materials: [mat('doc-zoning', 2), mat('geo-park')], createdAt: day(7),
    });
    const template: ResearchTemplate = {
        id: 'tpl-standard', version: 2, homeDid: ME.did,
        title: 'Городской регламент',
        description: 'Каркас для проверки ограничений участка и состава согласований.',
        questions: [tplQ1],
        policy: clonePolicy(templatePolicy), rights: ownRights(),
        authors: [makeAuthor(ME.did, 'author', day(7))],
        signatures: [makeSignature(ME.did, 'author', day(7), 2, 'tpl-standard')],
        createdAt: day(7), updatedAt: day(7), questionCount: 1, materialCount: 2,
        derivedFrom: null,
    };

    const demoRunSnapshot: ResearchRun['snapshot'] = {
        title: 'Границы зелёной зоны',
        researchAuthors: [makeAuthor(ME.did, 'author', day(12))],
        researchPolicy: clonePolicy(boundaryPolicy),
        materialCount: 4,
        questions: [boundary1, boundary2, boundary3].map((question, position) => ({
            id: question.id, version: question.version, position, text: question.text,
            authors: question.authors.map(cloneAuthor),
            policy: clonePolicy(question.policy),
            materials: question.materials.map(material => ({
                id: material.id, version: material.version, title: material.name, kind: material.kind,
                authors: material.authors.map(cloneAuthor), policy: clonePolicy(material.policy),
                payloadHash: hash64(material.id + ':' + material.version),
            })),
        })),
    };

    const demoReportAnswers: ReportAnswer[] = [
        {
            question: { id: boundary1.id, version: boundary1.version }, position: 0, questionText: boundary1.text,
            authors: boundary1.authors.map(cloneAuthor), status: 'answered', confidence: 0.86,
            confidenceExplanation: 'Граница подтверждена геослоем и кадастровой выпиской.',
            answer: 'Зелёная зона ограничена контуром GeoJSON и совпадает с кадастровыми границами участка.',
            evidence: [
                {
                    fragment: 'Контур зелёной зоны площадью 42 га (GeoJSON).',
                    material: { id: 'geo-boundary', version: 1 },
                    materialTitle: 'Границы зелёной зоны.geojson', materialKind: 'geojson',
                    materialAuthorDid: ME.did, materialAuthors: [makeAuthor(ME.did, 'author', day(8))],
                    materialSignature: makeSignature(ME.did, 'author', day(8), 1, 'geo-boundary'),
                },
                {
                    fragment: 'Границы кадастрового участка уточнены, обременение поймы реки зарегистрировано.',
                    material: { id: 'doc-cadastre', version: 1 },
                    materialTitle: 'Кадастровая выписка.txt', materialKind: 'document',
                    materialAuthorDid: VEGA.did, materialAuthors: [makeAuthor(VEGA.did, 'author', day(6))],
                    materialSignature: makeSignature(VEGA.did, 'author', day(6), 1, 'doc-cadastre'),
                },
            ],
        },
        {
            question: { id: boundary2.id, version: boundary2.version }, position: 1, questionText: boundary2.text,
            authors: boundary2.authors.map(cloneAuthor), status: 'partial', confidence: 0.52,
            confidenceExplanation: 'Использован один источник, часть ограничений может быть не учтена.',
            answer: 'В водоохранной полосе запрещены сбросы и стоянка транспорта; требуется дополнительная проверка.',
            evidence: [{
                fragment: 'Береговая полоса реки предназначена для общего пользования. В водоохранной зоне запрещены сбросы и стоянка транспорта.',
                material: { id: 'doc-river', version: 1 },
                materialTitle: 'Водоохранная полоса.md', materialKind: 'document',
                materialAuthorDid: ORION.did, materialAuthors: [makeAuthor(ORION.did, 'author', day(5))],
                materialSignature: makeSignature(ORION.did, 'author', day(5), 1, 'doc-river'),
            }],
        },
        {
            question: { id: boundary3.id, version: boundary3.version }, position: 2, questionText: boundary3.text,
            authors: boundary3.authors.map(cloneAuthor), status: 'insufficient_data', confidence: 0.18,
            confidenceExplanation: 'В проекте благоустройства нет сведений об изменении границ.',
            answer: '',
            evidence: [{
                fragment: 'Проект предусматривает новые пешеходные дорожки, освещение и сохранение существующих деревьев.',
                material: { id: 'doc-plan', version: 1 },
                materialTitle: 'Проект благоустройства.txt', materialKind: 'document',
                materialAuthorDid: ME.did, materialAuthors: [makeAuthor(ME.did, 'author', day(9))],
                materialSignature: makeSignature(ME.did, 'author', day(9), 1, 'doc-plan'),
            }],
        },
    ];
    const demoReportSignature = makeSignature(ME.did, 'author', day(12), 1, 'report-demo-run');
    const orionReportAnswers: ReportAnswer[] = [{
        question: { id: qMoon.id, version: qMoon.version }, position: 0, questionText: qMoon.text,
        authors: qMoon.authors.map(cloneAuthor), status: 'answered', confidence: 0.78,
        confidenceExplanation: 'Ограничения подтверждены водным и геодезическим материалами.',
        answer: 'В водоохранной зоне запрещены сбросы и стоянка транспорта; береговая полоса открыта для общего пользования.',
        evidence: [
            {
                fragment: 'Береговая полоса реки предназначена для общего пользования. В водоохранной зоне запрещены сбросы и стоянка транспорта.',
                material: { id: 'doc-river', version: 1 },
                materialTitle: 'Водоохранная полоса.md', materialKind: 'document',
                materialAuthorDid: ORION.did, materialAuthors: [makeAuthor(ORION.did, 'author', day(5))],
                materialSignature: makeSignature(ORION.did, 'author', day(5), 1, 'doc-river'),
            },
            {
                fragment: 'Береговая линия, ширина полосы 20 м (GeoJSON).',
                material: { id: 'geo-river', version: 1 },
                materialTitle: 'Береговая линия.geojson', materialKind: 'geojson',
                materialAuthorDid: ORION.did, materialAuthors: [makeAuthor(ORION.did, 'author', day(5))],
                materialSignature: makeSignature(ORION.did, 'author', day(5), 1, 'geo-river'),
            },
        ],
    }];
    const orionReportSignature = makeSignature(ORION.did, 'author', day(13), 1, 'report-orion-run');
    const reports: ResearchReport[] = [{
        id: 'report-orion-run', version: 1, homeDid: ORION.did,
        runId: 'orion-run', run: { id: 'orion-run', version: 1 },
        researchId: 'orion-review', research: { id: 'orion-review', version: 2 },
        researchTitle: 'Обзор водоохранных ограничений', researchVersion: 2, runNumber: 1,
        createdAt: day(13), executor: { ...ORION }, executorDid: ORION.did,
        signature: orionReportSignature,
        researchAuthors: [makeAuthor(ORION.did, 'author', day(5))],
        summary: {
            questionCount: 1, answeredCount: 1, averageConfidence: 0.78, evidenceCount: 2,
            statusCounts: { answered: 1 },
        },
        answers: orionReportAnswers,
        etag: '"' + hash64('report-orion-run:1') + '"',
    }, {
        id: 'report-demo-run', version: 1, homeDid: ME.did,
        runId: 'demo-run', run: { id: 'demo-run', version: 1 },
        researchId: 'boundary', research: { id: 'boundary', version: 3 },
        researchTitle: 'Границы зелёной зоны', researchVersion: 3, runNumber: 1,
        createdAt: day(12), executor: { ...ME }, executorDid: ME.did,
        signature: demoReportSignature,
        researchAuthors: [makeAuthor(ME.did, 'author', day(12))],
        summary: {
            questionCount: 3, answeredCount: 1, averageConfidence: 0.52, evidenceCount: 4,
            statusCounts: { answered: 1, partial: 1, insufficient_data: 1 },
        },
        answers: demoReportAnswers,
        etag: '"' + hash64('report-demo-run:1') + '"',
    }];

    const boundaryQuestions = [boundary1, boundary2, boundary3].map(question => ({
        id: question.id, version: question.version, position: 0, text: question.text,
        authors: question.authors.map(cloneAuthor), policy: clonePolicy(question.policy),
        materials: question.materials.map(material => ({
            id: material.id, version: material.version, title: material.name, kind: material.kind,
            authors: material.authors.map(cloneAuthor), policy: clonePolicy(material.policy),
            payloadHash: hash64(material.id + ':' + material.version),
        })),
    }));
    boundaryQuestions.forEach((question, index) => { question.position = index; });

    const orionQuestions = [{
        id: qMoon.id, version: qMoon.version, position: 0, text: qMoon.text,
        authors: qMoon.authors.map(cloneAuthor), policy: clonePolicy(qMoon.policy),
        materials: qMoon.materials.map(material => ({
            id: material.id, version: material.version, title: material.name, kind: material.kind,
            authors: material.authors.map(cloneAuthor), policy: clonePolicy(material.policy),
            payloadHash: hash64(material.id + ':' + material.version),
        })),
    }];

    const runs: ResearchRun[] = [
        {
            id: 'orion-run', version: 1, number: 1, researchId: 'orion-review', researchVersion: 2,
            state: 'succeeded', startedAt: day(13), completedAt: day(13), createdAt: day(13), updatedAt: day(13),
            executor: { ...ORION }, executorDid: ORION.did,
            signature: orionReportSignature,
            progress: { step: 'Готово', completed: 4, total: 4 },
            failure: null, report: { id: 'report-orion-run', version: 1 }, reportId: 'report-orion-run',
            previousSuccessfulRunId: null,
            snapshot: {
                title: 'Обзор водоохранных ограничений',
                researchAuthors: [makeAuthor(ORION.did, 'author', day(5))],
                researchPolicy: clonePolicy(orionStudy.policy),
                questions: orionQuestions, materialCount: 2,
            },
            etag: '"' + hash64('run:orion-run') + '"',
        },
        {
            id: 'demo-failure', version: 1, number: 2, researchId: 'boundary', researchVersion: 4,
            state: 'failed', startedAt: day(14), completedAt: day(14), createdAt: day(14), updatedAt: day(14),
            executor: { ...ME }, executorDid: ME.did,
            progress: { step: 'Ошибка', completed: 2, total: 4 },
            failure: 'Учебный сбой', report: null, reportId: null,
            previousSuccessfulRunId: 'demo-run',
            snapshot: {
                title: 'Границы зелёной зоны',
                researchAuthors: demoRunSnapshot.researchAuthors,
                researchPolicy: demoRunSnapshot.researchPolicy,
                questions: boundaryQuestions, materialCount: 4,
            },
            etag: '"' + hash64('run:demo-failure') + '"',
        },
        {
            id: 'demo-run', version: 1, number: 1, researchId: 'boundary', researchVersion: 3,
            state: 'succeeded', startedAt: day(12), completedAt: day(12), createdAt: day(12), updatedAt: day(12),
            executor: { ...ME }, executorDid: ME.did,
            signature: demoReportSignature,
            progress: { step: 'Готово', completed: 4, total: 4 },
            failure: null, report: { id: 'report-demo-run', version: 1 }, reportId: 'report-demo-run',
            previousSuccessfulRunId: null,
            snapshot: {
                title: 'Границы зелёной зоны',
                researchAuthors: demoRunSnapshot.researchAuthors,
                researchPolicy: demoRunSnapshot.researchPolicy,
                questions: boundaryQuestions, materialCount: 4,
            },
            etag: '"' + hash64('run:demo-run') + '"',
        },
    ];

    const database: Database = {
        materials,
        counterpartyQuestions: [qMoon, qOrionAppend, qHidden, qVega],
        studies: [park, boundary, archive, orionStudy, vegaStudy],
        templates: [template],
        runs,
        reports,
        statements: [],
    };
    const materialPolicies: Record<string, Policy> = {};
    for (const material of materials) materialPolicies[material.id + ':' + material.version] = clonePolicy(material.policy);
    const seedSource = (report: ResearchReport, answerIndex: number): StatementResultSource => {
        const study = database.studies.find(item => item.id === report.researchId);
        const run = database.runs.find(item => item.id === report.runId);
        return statementSourceFromReport(report, report.answers[answerIndex], {
            researchPolicy: study?.policy,
            run,
            materialPolicies,
        });
    };
    const seedResults = [
        seedSource(reports[1], 0),
        seedSource(reports[0], 0),
    ];
    const seedAt = day(14);
    const seedPolicy = makePolicy('pol-statement-boundary', openPermissions(), ME.did, seedAt, { kind: 'author_explicit' });
    const seedStatement: Statement = {
        id: 'statement-boundary-orion',
        version: 1,
        homeDid: ME.did,
        title: 'Границы зелёной зоны и водоохранные ограничения',
        text: 'Зелёная зона ограничена контуром GeoJSON и совпадает с кадастровыми границами участка. '
            + 'В водоохранной зоне запрещены сбросы и стоянка транспорта; береговая полоса открыта для общего пользования.',
        results: seedResults.map(cloneStatementSource),
        authors: [makeAuthor(ME.did, 'author', seedAt)],
        editorDid: null,
        signatures: [makeSignature(ME.did, 'author', seedAt, 1, 'statement-boundary-orion')],
        policy: seedPolicy,
        rights: ownRights(),
        status: 'signed',
        createdAt: seedAt,
        updatedAt: seedAt,
        previous: null,
        derivedFrom: null,
        etag: '"' + hash64('statement-boundary-orion:1') + '"',
    };
    database.statements.push(seedStatement);
    return database;
}
