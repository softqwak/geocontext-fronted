import { readdir, readFile } from 'node:fs/promises';
import { defineConfig } from 'vite';
import vue from '@vitejs/plugin-vue';

const fixtures = new Map([
    ['/__demo/form.json', new URL('./demo/form.json', import.meta.url)],
    ['/__demo/report.json', new URL('./demo/report.json', import.meta.url)],
]);

export default defineConfig(({ command, mode }) => ({
    plugins: [
        vue(),
        {
            name: 'local-pdf-assets',
            async generateBundle() {
                const root = new URL('./node_modules/pdfjs-dist/', import.meta.url);
                for (const dir of ['cmaps', 'standard_fonts', 'wasm', 'iccs']) {
                    for (const file of await readdir(new URL(dir + '/', root))) {
                        this.emitFile({ type: 'asset', fileName: 'pdfjs/' + dir + '/' + file,
                            source: await readFile(new URL(dir + '/' + file, root)) });
                    }
                }
                this.emitFile({ type: 'asset', fileName: 'pdfjs/LICENSE', source: await readFile(new URL('LICENSE', root)) });
            },
        },
        {
            name: 'local-demo-data',
            configureServer(server) {
                server.middlewares.use(async (request, response, next) => {
                    const path = request.url?.split('?')[0];
                    if (mode === 'demo' && request.method === 'GET' && fixtures.has(path)) {
                        response.setHeader('Content-Type', 'application/json; charset=utf-8');
                        response.setHeader('Cache-Control', 'no-store');
                        try {
                            response.end(await readFile(fixtures.get(path)));
                        } catch {
                            response.statusCode = 503;
                            response.end(JSON.stringify({ code: 'unavailable' }));
                        }
                        return;
                    }

                    if (/^\/(?:api|__demo)(?:\/|\?|$)/.test(path ?? '')) {
                        response.writeHead(503, { 'Content-Type': 'application/json' });
                        response.end(JSON.stringify({ code: 'unavailable' }));
                        return;
                    }
                    next();
                });
            },
        },
    ],
    // Данные доступны только через два явных маршрута Vite.
    server: {
        fs: {
            allow: ['src', 'node_modules', 'index.html'],
            deny: ['.env', '.env.*', '*.{crt,pem}', '**/.git/**', 'demo/**', 'contract/**'],
        },
    },
    define: { __DEMO__: command === 'serve' && mode === 'demo' },
}));
