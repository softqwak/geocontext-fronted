# Сторонние компоненты

Собственный код под MIT. Прямые зависимости сверяются с package-lock.json и манифестами установленных пакетов командой `npm run licenses`.

| Пакет | Версия | Лицензия | Область |
|---|---|---|---|
| pdfjs-dist | 6.5.438 | Apache-2.0 | runtime |
| ol | 10.11.0 | BSD-2-Clause | runtime |
| vue | 3.5.48 | MIT | runtime |
| vue-router | 4.6.3 | MIT | runtime |
| naive-ui | 2.43.2 | MIT | runtime |
| echarts | 6.1.0 | Apache-2.0 | runtime |
| @xyflow/vue | 2.1.0 | MIT | runtime |
| markdown-it | 15.2.1 | MIT | runtime |
| @vitejs/plugin-vue | 6.0.1 | MIT | dev |
| @apidevtools/swagger-parser | 12.1.0 | MIT | dev |
| ajv | 8.17.1 | MIT | dev |
| typescript | 5.9.3 | Apache-2.0 | dev |
| vite | 7.2.2 | MIT | dev |
| vue-tsc | 3.1.4 | MIT | dev |

Пиктограммы в `src/shared/icons.ts` основаны на наборе Lucide (https://lucide.dev), © Lucide Contributors, лицензия ISC:

> Permission to use, copy, modify, and/or distribute this software for any purpose with or without fee is hereby granted, provided that the above copyright notice and this permission notice appear in all copies.
>
> THE SOFTWARE IS PROVIDED "AS IS" AND THE AUTHOR DISCLAIMS ALL WARRANTIES WITH REGARD TO THIS SOFTWARE INCLUDING ALL IMPLIED WARRANTIES OF MERCHANTABILITY AND FITNESS. IN NO EVENT SHALL THE AUTHOR BE LIABLE FOR ANY SPECIAL, DIRECT, INDIRECT, OR CONSEQUENTIAL DAMAGES OR ANY DAMAGES WHATSOEVER RESULTING FROM LOSS OF USE, DATA OR PROFITS, WHETHER IN AN ACTION OF CONTRACT, NEGLIGENCE OR OTHER TORTIOUS ACTION, ARISING OUT OF OR IN CONNECTION WITH THE USE OR PERFORMANCE OF THIS SOFTWARE.

TypeScript используется для проверки типов и сборки. Node.js и npm используются для сборки и демонстрации. Caddy под Apache-2.0 обслуживает статические файлы. Базовые образы, npm-пакеты и их транзитивные зависимости сохраняют собственные лицензии. Идентификаторы и версии транзитивных зависимостей доступны в package-lock.json.

Внешний инструмент браузерной проверки playwright-core 1.57.0 (Apache-2.0) используется отдельно от установки проекта и не входит в поставку SPA.
