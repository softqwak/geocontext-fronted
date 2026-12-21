# Инструкции для агентов

## Node.js и npm в этой среде

Проекту нужен **Node.js 24.x** (`package.json`: `>=24 <25`) и npm. В текущем окружении Node.js **не добавлен в системный `PATH`**, поэтому команды `node` и `npm` без подготовки падают с `CommandNotFoundException`. Это не означает, что Node.js не установлен.

Рабочий переносимый Node.js 24 лежит здесь:

```text
%LOCALAPPDATA%\Temp\node24-portable
```

В каталоге есть `node.exe`, `npm.cmd` и `npx.cmd`. Каждый вызов оболочки OpenCode запускается в новом процессе, поэтому PATH нужно задавать **в каждом вызове**, где используются Node.js или npm.

### Рабочий шаблон для PowerShell

```powershell
$nodeDir = Join-Path $env:LOCALAPPDATA 'Temp\node24-portable'
if (-not (Test-Path (Join-Path $nodeDir 'node.exe'))) {
    throw "Node.js 24 не найден: $nodeDir. Не ищите node.exe по всему диску и не устанавливайте Node.js самостоятельно — сообщите о проблеме."
}
$env:Path = "$nodeDir;$env:Path"

node --version   # ожидается v24.x
npm --version
```

После этого в том же вызове оболочки можно выполнять:

```powershell
npm ci --no-audit --no-fund   # только если в рабочей копии нет node_modules
npm test
npm run licenses
npm run build
npm run dev:demo
```

Если команда выполняется одной строкой:

```powershell
$env:Path = "$env:LOCALAPPDATA\Temp\node24-portable;$env:Path"; npm test
```

Не используйте `cmd /c "where node"` и не ищите `node.exe` рекурсивно по `C:\` или `AppData`. Если переносимый каталог отсутствует, сначала проверьте, появился ли Node.js 24 в обычном `PATH` (`Get-Command node`), и только потом сообщите пользователю, что среда не готова.

## Зависимости и рабочие копии (worktree)

- У каждой рабочей копии Git worktree свой `node_modules`; он не является общим и не коммитится.
- Если `node_modules` отсутствует или неполный, один раз выполните `npm ci --no-audit --no-fund` с настроенным PATH. `npm ci` устанавливает версии строго из `package-lock.json` и не меняет lock-файл.
- **Не запускайте `npm install`, `npm update`, `npm upgrade`, `npm audit fix` и не переустанавливайте пакеты**, если это не является явной частью задачи. Они могут изменить `package.json`, `package-lock.json` и версии Vue, ECharts, Vue Flow, после чего параллельные ветки перестанут совпадать.
- Если `npm test` или `npm run build` не находит пакет (`Cannot find package 'vue'`), сначала проверьте наличие `node_modules` и выполните `npm ci`; не меняйте версии зависимостей.
- Не удаляйте работающий `node_modules` без необходимости.
- Не коммитьте `node_modules` и `dist`.

## Основные проверки перед завершением задачи

```powershell
$env:Path = "$env:LOCALAPPDATA\Temp\node24-portable;$env:Path"
npm test
npm run licenses
npm run build
```

- `npm test` запускает модульные тесты из `tests/*.test.mjs`.
- `npm run licenses` сверяет прямые зависимости с `package-lock.json` и `THIRD-PARTY-NOTICES.md`.
- `npm run build` выполняет `vue-tsc --noEmit` и production-сборку Vite.

Если задача меняет внешний вид или пользовательский сценарий, дополнительно проверьте его в браузере на демо-режиме (`npm run dev:demo`) или в пересобранном демо-контейнере.

## Контейнеры

- Основной контейнер: `docker compose up -d --build frontend`, адрес `http://127.0.0.1:18770`.
- Демо-контейнер: `docker compose --profile demo up -d --build demo`, адрес `http://127.0.0.1:18771`.
- Основной контейнер без подключённого API v1 показывает «Сервис недоступен»; для визуальной проверки используйте демо на `18771`.

## Типичные ошибки

| Сообщение | Причина и действие |
|---|---|
| `node : Имя "node" не распознано` | Node.js не в PATH. Выполните шаблон выше, не устанавливайте Node.js заново. |
| `Cannot find package 'vue'` / `'@apidevtools/swagger-parser'` | В рабочей копии нет `node_modules`. Выполните `npm ci` с настроенным PATH. |
| `'vue-tsc' не является внутренней или внешней командой` | То же: не установлены зависимости либо PATH не задан для этого вызова. |
| `npm ERR! ERESOLVE` после обновления зависимостей | Не используйте `npm install`; восстановите `package-lock.json` из Git и выполните `npm ci`. |
| Долгая загрузка Vue и других пакетов в новом worktree | Ожидаемо при первом `npm ci` в изолированной рабочей копии. Не запускайте установку повторно параллельно. |
