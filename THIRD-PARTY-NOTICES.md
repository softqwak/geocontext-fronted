# Сторонние компоненты

Собственный код под MIT. Прямые зависимости сверяются с package-lock.json и манифестами установленных пакетов командой `npm run licenses`.

| Пакет | Версия | Лицензия | Область |
|---|---|---|---|
| vue | 3.5.24 | MIT | runtime |
| vue-router | 4.6.3 | MIT | runtime |
| naive-ui | 2.43.2 | MIT | runtime |
| @vitejs/plugin-vue | 6.0.1 | MIT | dev |
| @apidevtools/swagger-parser | 12.1.0 | MIT | dev |
| ajv | 8.17.1 | MIT | dev |
| typescript | 5.9.3 | Apache-2.0 | dev |
| vite | 7.2.2 | MIT | dev |
| vue-tsc | 3.1.4 | MIT | dev |

TypeScript используется для проверки типов и сборки. Node.js и npm используются для сборки и демонстрации. Caddy под Apache-2.0 обслуживает статические файлы. Базовые образы, npm-пакеты и их транзитивные зависимости сохраняют собственные лицензии. Идентификаторы и версии транзитивных зависимостей доступны в package-lock.json.
