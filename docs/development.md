# Разработка кабинета

Интерфейс написан на Vue 3 и TypeScript. Версии зависимостей закреплены в `package-lock.json`. Из корня рабочей копии с Node.js 24 выполните:

```sh
npm ci
npm test
npm run licenses
npm run build
```

## Режимы запуска

| Режим | Команда | Адрес и подключение |
| --- | --- | --- |
| Учебный | `npm run dev:demo` | `http://localhost:5173`, учебные API и данные предоставляет Vite |
| Демо в Docker | `docker compose --profile demo up -d --build demo` | `http://127.0.0.1:18771` |
| Статическая сборка в Docker | `docker compose up -d --build frontend` | `http://127.0.0.1:18770`, для работы нужен API за общим шлюзом |

Для самостоятельного запуска Compose нужна внешняя сеть `cybercore-apps-net`. Если её ещё нет, выполните `docker network create cybercore-apps-net`. В полном стенде сеть подготавливает скрипт сервера.

Сессия и материалы используют API v1, редактор исследований и запуски — API v2. Шлюз направляет запросы API серверу, а маршрут `/auth/callback` обрабатывает кабинет. [Контракт](../contract/README.md).

## Проверка формы в демо

В демо войдите как учебный агент, откройте «Новое исследование», добавьте поле `{"id":"scale","kind":"number","label":"Масштаб"}` в массив `fields` файла `demo/form.json` и увеличьте `schemaVersion`. Нажмите «Обновить схему». Страница отобразит поле без перезапуска или сборки. Верните пример после проверки. В режиме узкого экрана откройте «Меню», перейдите к примеру отчёта и завершите сеанс кнопкой «Выйти».

## Браузерная проверка

Запустите демо. Для дополнительной проверки нужен Edge и внешний инструмент playwright-core 1.57.0. Он устанавливается отдельно от проекта. Пример для PowerShell с Node.js 24 и npm

```powershell
$check = Join-Path $env:TEMP 'geocontext-stage2-pw'
npm install --prefix $check --ignore-scripts --no-audit --no-fund playwright-core@1.57.0
$env:NODE_PATH = Join-Path $check 'node_modules'
node scripts/smoke.cjs
node scripts/runs.cjs
```
