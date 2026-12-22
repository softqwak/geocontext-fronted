import { isRecord } from '../../api/contract.ts';

export type Point = number[];
export type Shape = { kind: 'point' | 'line' | 'area'; paths: Point[][]; attributes: Record<string, unknown> };

function check(condition: unknown): asserts condition {
    if (!condition) throw new Error('Invalid GeoJSON');
}

function position(p: unknown): Point {
    check(Array.isArray(p) && p.length >= 2 && p.every(Number.isFinite)
        && Math.abs(p[0]) <= 180 && Math.abs(p[1]) <= 90);
    return p;
}

function sequence(value: unknown): unknown[] {
    check(Array.isArray(value));
    return value;
}

function line(value: unknown, ring = false) {
    const points = sequence(value).map(position);
    check(points.length >= (ring ? 4 : 2));
    if (ring) check(points[0].every((v, i) => v === points.at(-1)![i]));
    return points;
}

export function parseGeo(text: string) {
    const data: unknown = JSON.parse(text);
    check(isRecord(data));
    const features = data.type === 'FeatureCollection' ? sequence(data.features)
        : data.type === 'Feature' ? [data] : [{ type: 'Feature', properties: {}, geometry: data }];
    const shapes: Shape[] = [];
    for (const feature of features) {
        check(isRecord(feature) && feature.type === 'Feature' && (feature.properties === null || isRecord(feature.properties)));
        const attributes = feature.properties ?? {};
        function geometry(g: unknown, depth = 0) {
            check(depth < 32 && isRecord(g));
            const point = (p: unknown) => shapes.push({ kind: 'point', paths: [[position(p)]], attributes });
            const path = (p: unknown) => shapes.push({ kind: 'line', paths: [line(p)], attributes });
            const area = (p: unknown) => {
                const paths = sequence(p).map(r => line(r, true));
                check(paths.length);
                shapes.push({ kind: 'area', paths, attributes });
            };
            const c = g.coordinates;
            switch (g.type) {
                case 'Point': point(c); break;
                case 'LineString': path(c); break;
                case 'Polygon': area(c); break;
                case 'MultiPoint': sequence(c).forEach(point); break;
                case 'MultiLineString': sequence(c).forEach(path); break;
                case 'MultiPolygon': sequence(c).forEach(area); break;
                case 'GeometryCollection': sequence(g.geometries).forEach(child => geometry(child, depth + 1)); break;
                default: throw new Error('Unsupported geometry');
            }
        }
        if (feature.geometry !== null) geometry(feature.geometry);
    }
    return { features, shapes };
}
