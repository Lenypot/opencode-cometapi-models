# CometAPI Models для OpenCode

[![npm](https://img.shields.io/npm/v/opencode-cometapi-models.svg)](https://www.npmjs.com/package/opencode-cometapi-models)

Плагин добавляет модели CometAPI для чата, изображений, видео и аудио и задаёт текстовым
моделям **размер контекста** и **лимит выходных токенов** без правки `opencode.json`.
В OpenCode Desktop появляются две страницы настроек — **Настройки → CometAPI модели** и
**Настройки → CometAPI баланс**, — а в чате работают инструменты для TUI и Code Mode.
Дашборд баланса показывает остаток средств, расход по дням, траты по ключам и лимиты.

Поддерживается OpenAI-совместимый эндпоинт CometAPI и, отдельно, Anthropic-совместимый
для моделей Claude.

English version: [README.md](README.md)

Страницы настроек — это GUI-плагин нового формата (`gui/plugin.toml`, контракт 1.22).
После установки или обновления OpenCode Desktop один раз попросит разрешить плагин:
включите его в **Настройки → Расширения → Плагины**.

## Что нужно

- OpenCode 2.x. Страницы настроек — только в **OpenCode Desktop** (macOS, Windows,
  Linux); в TUI и веб-интерфейсе работают инструменты чата и RPC.
- Ключ CometAPI (свой на каждой машине).

## Установка

### Из папки (без npm-аккаунта)

1. Скопируйте папку плагина в каталог конфигурации OpenCode:

   ```text
   Windows:        %USERPROFILE%\.config\opencode\plugins\cometapi-models
   macOS / Linux:  ~/.config/opencode/plugins/cometapi-models
   ```

   Внутри должен лежать `package.json`.

2. Перезапустите OpenCode Desktop или перезагрузите плагин в
   **Настройки → Расширения → Плагины**.

Запись в `opencode.json` не нужна: папки внутри `plugins/` подхватываются сами.

### Из npm (рекомендуется)

```sh
opencode plugin add opencode-cometapi-models
```

Ставится тег `latest`, поэтому OpenCode сможет обновлять плагин сам.

### Из git-репозитория

```sh
opencode plugin add github:Lenypot/opencode-cometapi-models#main
```

Ветка `#main` — плавающая цель, автообновление тоже работает.

## Обновления

В этом репозитории GitHub Actions публикует новый patch на каждый push в `main`,
поэтому тег `latest` в npm и ветка `main` всегда двигаются.

OpenCode сам обновляет плагины, у которых указана «плавающая» версия:

- npm-тег или диапазон: `opencode-cometapi-models@latest`, `@^1.2.0`;
- ветка git: `github:Lenypot/opencode-cometapi-models#main`.

Проверка идёт при старте и раз в 24 часа: новая версия ставится и плагин
перезагружается. Точная версия или конкретный коммит, наоборот, фиксируются и не
обновляются. Локальная папка автообновлением не покрывается — это поведение OpenCode.

На странице настроек есть раздел **Обновления**:

- показывает текущую версию и источник (`npm: …`, `git: …`, «локальная установка»);
- **Проверить обновления** — то же, что `opencode plugin check`;
- **Обновить** — то же, что `opencode plugin update`; кнопка активна, когда обновление есть.

Проверять npm/git даже с локальной копии можно через опцию `update.target`:

```jsonc
{
  "plugins": [
    {
      "package": "file:///home/me/opencode-cometapi-models",
      "options": { "update": { "target": "opencode-cometapi-models@latest" } },
    },
  ],
}
```

## Баланс и расход

**Настройки → CometAPI баланс** (или `/cometapi-balance` в палитре команд) показывает:

- баланс аккаунта в USD, суммарный расход и число запросов;
- расход по дням за 7, 30 или 90 дней с графиком: столбики сложены из цветов моделей, а при наведении показывается день, общая сумма и траты по моделям;
- расход и остаток лимита по каждому API-ключу;
- текущий ключ: имя, безлимитность, срок действия и модельные лимиты;
- дополнительную статистику за месяц: расход, пополнения, запросы, успешность и прогноз баланса.

Для дашборда нужен только тот же API-ключ, что и для моделей (`COMETAPI_API_KEY`).
Плагин обращается к сервису баланса CometAPI и `/api/usage/token`; ключ остаётся в
серверном процессе и не попадает в окно. Страница только читает данные — потратить
средства, пополнить баланс или изменить ключи из неё нельзя.

С персональным access token список ключей читается из API консоли, поэтому удалённые
ключи, оставшиеся в истории расходов, не показываются. Без него список помечается как
включающий историю.

Блок за месяц дополнительно использует персональный access token (Console → Personal
Settings, право `usage:read`). Добавьте его в **Настройки → CometAPI модели → Ключи
CometAPI** или задайте `COMETAPI_ACCESS_TOKEN`:

```sh
opencode service set env COMETAPI_ACCESS_TOKEN ...
```

Без него остальной дашборд работает. После добавления токена перезапустите OpenCode.

## Ручное добавление провайдера

Плагин сам регистрирует `cometapi` и `cometapi-claude`, если их нет в `opencode.json`.
Ручная настройка нужна, когда вы хотите свой `baseURL`, отдельные ключи на провайдера
или предпочитаете хранить всё в конфиге. Добавьте в глобальный конфиг:

```text
Windows:        %USERPROFILE%\.config\opencode\opencode.json
macOS / Linux:  ~/.config/opencode/opencode.json
```

```jsonc
{
  "$schema": "https://opencode.ai/config.json",
  "providers": {
    "cometapi": {
      "name": "CometAPI",
      "env": ["COMETAPI_API_KEY"],
      "package": "@opencode/ai/providers/openai-compatible",
      "settings": { "baseURL": "https://api.cometapi.com/v1" },
    },
    "cometapi-claude": {
      "name": "CometAPI (Anthropic)",
      "env": ["COMETAPI_API_KEY"],
      "package": "@opencode/ai/providers/anthropic-compatible",
      "settings": { "baseURL": "https://api.cometapi.com/v1" },
    },
  },
}
```

Дальше:

1. Сохраните файл — OpenCode подхватывает изменения на лету, при сомнениях выполните `/reload`.
2. `opencode auth login cometapi` (или `/connect` → **CometAPI**) и вставьте ключ.
3. Проверьте: `opencode api get /api/provider` — провайдер `cometapi` должен быть в списке.
4. Откройте **Настройки → CometAPI модели** и добавьте нужные ID моделей.

Если провайдер уже добавлен плагином, второй раз его описывать не нужно: конфиг имеет
приоритет, дубликатов не будет. Ключ можно не сохранять через `/connect`, а задать
переменной окружения:

```sh
opencode service set env COMETAPI_API_KEY sk-...
```

Состояние видно на странице настроек в разделе **Провайдер**: добавлен ли `cometapi`
плагином или задан в `opencode.json`, и найден ли ключ. Если ключ не найден, там же
будет подсказка, что задать.

## Ключ API

Ключ у каждой машины свой. Варианты:

- **В приложении (проще всего).** Настройки → CometAPI модели → **Ключи CometAPI**.
  Вставьте API-ключ и/или access token и нажмите «Сохранить». Они сохраняются в
  `cometapi-credentials.json` в каталоге конфигурации OpenCode с правами 0600, а
  провайдер перезагружается сразу. Ключ из интерфейса важнее переменной окружения; но
  провайдер из `opencode.json` или опция `apiKey` плагина всё равно имеют приоритет.

- **Переменная окружения** (удобно для сервера и Desktop). Плагин читает
  `COMETAPI_API_KEY` и, если провайдеров нет в `opencode.json`, сам регистрирует
  `cometapi` и `cometapi-claude` с этим ключом:

  ```sh
  opencode service set env COMETAPI_API_KEY sk-...
  ```

  Для разового сервера: `COMETAPI_API_KEY=sk-... opencode --standalone`.

- **Провайдеры в конфиге**. Если они уже описаны, плагин их не трогает и использует
  сохранённые учётные данные:

  ```jsonc
  {
    "providers": {
      "cometapi": {
        "name": "CometAPI",
        "env": ["COMETAPI_API_KEY"],
        "package": "@opencode/ai/providers/openai-compatible",
        "settings": { "baseURL": "https://api.cometapi.com/v1" },
      },
      "cometapi-claude": {
        "name": "CometAPI (Anthropic)",
        "env": ["COMETAPI_API_KEY"],
        "package": "@opencode/ai/providers/anthropic-compatible",
        "settings": { "baseURL": "https://api.cometapi.com/v1" },
      },
    },
  }
  ```

  Затем `/connect` → CometAPI → вставить ключ.

## Использование

**Desktop:** Настройки → **CometAPI модели**. Модели добавляются из **Каталога
CometAPI** (ниже); добавленные видны в **Сохранённые модели** с типом и лимитами.
Кнопка **Изменить** меняет название, контекст, лимит выхода и набор уровней усилий
(пустое поле — убрать переопределение), **Удалить** убирает запись. Текстовые ID сразу
появляются в `/models`; Настройки → **CometAPI баланс** открывают дашборд.

**Каталог:** на той же странице есть **Каталог CometAPI** — публичный список моделей
CometAPI, который загружается без захода на сайт. Ищите по ID, названию или провайдеру,
фильтруйте по типу и семейству (Claude, ChatGPT, Gemini, DeepSeek, другие) и нажмите
«Добавить». Формат плагин выбирает сам: Claude-модели идут в Anthropic-формат, остальные —
в OpenAI-совместимый. Каталог кешируется на 10 минут; кнопка «Обновить» загружает его
заново.

**TUI / чат:** просто попросите агента или вызывайте инструменты:

```text
models_set    { id, provider?, kind?, modelID?, name?, context?, output?, levels? }
models_list   { }
models_remove { id, provider? }
media_audio   { text, model?, voice?, format?, speed? }
media_video   { prompt, model?, seconds?, size?, image? }
```

Пример: добавить `gemini-3-flash` с контекстом `1000000` и выходом `128000`, затем
выбрать её в `/models`.

## Уровни усилий

У текстовых моделей в списке `/models` появляется подменю уровней, как у моделей самого
OpenCode: **По умолчанию / Low / High / Max**, а у моделей с более дробной шкалой —
`minimal`, `medium`, `xhigh`. Выбранный уровень уходит провайдеру как `reasoning_effort`
(OpenAI-совместимый формат) или `output_config.effort` (Anthropic-формат).

Набор уровней берётся из реестра models.dev — того же, откуда OpenCode берёт свои модели:
сначала запись производителя модели, иначе самый частый вариант. Если модели там нет,
работают правила по семейству:

| Семейство | Уровни |
| --- | --- |
| Claude | low, medium, high, xhigh, max |
| GPT | low, medium, high |
| Gemini | low, medium, high |
| DeepSeek | low, high, max |
| GLM, Kimi | low, high, max |
| Qwen, Grok, Seed | low, medium, high |

В окне **Изменить** набор можно сузить: отметьте только нужные уровни или снимите все.
Тогда в списке выбора останутся лишь они. Пустой выбор = модель без уровней. У
Anthropic-формата уровни `none` и `minimal` не показываются: этот маршрут их отклоняет.

## Медиа-модели

Каталог сам определяет медиа-тип по типу модели CometAPI. Для ручной записи тип
берётся из `kind`:

- **Текст / чат** — обычная чат-модель; контекст и выход действуют.
- **Изображение** — тип `image` и пакет `openai-compatible/images` — именно его OpenCode
  использует, чтобы добраться до модели. Тогда появляется инструмент `generate_image`;
  попросите агента нарисовать или сгенерировать картинку.
- **Видео** — тип `video`. Видео создаются инструментом плагина `media_video`: он создаёт
  задачу в CometAPI (для Wan, Seedance, Kling и других — `POST /v1/videos`, для Grok —
  xAI-совместимый `/grok/v1/videos/generations`), опрашивает её и скачивает MP4 в
  `~/Downloads/cometapi-media/video/` (`%USERPROFILE%\Downloads\cometapi-media\video`
  в Windows).
- **Аудио** — тип `audio`. Плагин добавляет инструмент `media_audio` — озвучку текста
  через CometAPI `POST /v1/audio/speech`. Добавьте TTS-модель, например `tts-1` или
  `gpt-4o-mini-tts`, и попросите озвучить текст. Файлы сохраняются в
  `~/Downloads/cometapi-media/audio/` (`%USERPROFILE%\Downloads\cometapi-media\audio`
  в Windows). В самом OpenCode такие модели получают тип
  `speech`, так что и встроенные средства озвучки их видят.

Медиа-модели не появляются в списке чат-моделей — их используют инструменты генерации.
Возможности изображений и видео зависят от того, что CometAPI поддерживает для
конкретной модели.

### Панель «CometAPI медиа» в боковом окне

Кроме чата, медиа можно создавать из боковой панели сессии: в меню `+` сайдбара (рядом с
Media и Obsidian) есть строка **CometAPI медиа**, а также команда «CometAPI: создать медиа»
и слэш-команда `/media-studio`. В панели:

- переключатель **Изображение / Видео / Аудио**;
- список сохранённых медиа-моделей этого типа (добавляются на странице «CometAPI модели»);
- поле запроса (или текста для озвучки), размер/формат и голос;
- кнопка создания — результат сохраняется в `~/Downloads/cometapi-media/` по папкам
  `audio/`, `images/` и `video/` (`%USERPROFILE%\Downloads\cometapi-media\` в Windows);
  картинка сразу показывается в панели, видео опрашивается до готовности (до 12 минут).

Панель работает через RPC-методы `mediaStart`, `mediaPoll` и `mediaRead` контракта
`cometapi.model-manager`.

## Опции плагина

```jsonc
{
  "plugins": [
    {
      "package": "opencode-cometapi-models",
      "options": {
        "apiKeyEnv": "COMETAPI_API_KEY",          // какую переменную читать
        "apiKey": "...",                           // или ключ прямо в опциях (хуже: попадает в конфиг)
        "baseURL": "https://api.cometapi.com/v1",  // OpenAI-совместимый эндпоинт
        "anthropicBaseURL": "https://api.cometapi.com/v1", // Anthropic-совместимый эндпоинт
        "update": { "target": "opencode-cometapi-models@latest" }
      },
    },
  ],
}
```

## Данные

Список моделей — обычный JSON в каталоге конфигурации:

```text
~/.config/opencode/cometapi-models.json      (XDG_CONFIG_HOME + /opencode)
```

Формат:

```json
[
  { "provider": "cometapi", "id": "deepseek-v4.1-flash", "context": 1000000, "output": 128000 },
  { "provider": "cometapi", "id": "gemini-3-flash", "context": 1000000, "output": 128000 },
  { "provider": "cometapi", "id": "deepseek-v4.1-flash", "levels": ["low", "max"] },
  { "provider": "cometapi", "id": "gpt-image-1", "kind": "image" },
  { "provider": "cometapi", "id": "tts-1", "kind": "audio" }
]
```

`id` — имя модели в OpenCode; `modelID` (необязательно) — то, что уходит в API, если
провайдер называет модель иначе. Если `context` или `output` не заданы, это не
переопределение: плагин оставляет значение, которое OpenCode уже получил от провайдера.
Для своего ID без метаданных провайдера задайте оба лимита явно.

Скопируйте файл на другую машину, чтобы перенести список моделей.

## Замечания

- Модели, добавленные через страницу, регистрируются как переопределения: инвентарь
  провайдера и `opencode.json` не заменяются.
- Переименование модели, заданной в `opencode.json`, не применяется — имя остаётся из
  конфига, лимиты меняются.
- У каждого окна и локации OpenCode свой экземпляр плагина, но файл данных один: модель,
  добавленная в одном окне, появляется в остальных примерно за секунду.
- Страница настроек есть только в Desktop; веб-интерфейс GUI-плагины не загружает.

## Блокировки Claude

CometAPI прокидывает запросы Claude на Anthropic через Amazon Bedrock, и у Bedrock
работает собственный антифрод всех клиентов. Иногда он отклоняет абсолютно обычный
запрос — даже «Назови столицу Франции одним словом» — с ответом:

```text
This request was blocked as our automated systems flagged that it may violate
Anthropic's Terms of Service restrictions on developing competing model products.
```

Это не про плагин и не про настройки: тот же текст запроса проходит пять минут спустя
или через прямой `curl`, а `claude-sonnet-5-5`, `claude-opus-5-5` и
`claude-haiku-4-5` ведут себя одинаково. Практический вывод:

- **Текст** проходит нормально — обычный чат, резюме и `/compact` тоже.
- **Часть запросов со скриншотами** отсекается; если нужно разобрать картинку, повторите
  запрос — фильтр срабатывает выборочно.
- Если сообщение с блокировкой «залипло» в сессии, блокироваться может каждый следующий
  запрос в этом же диалоге: создайте новый чат.

## Публикация (для мейнтейнера)

Релизы выходят автоматически. Каждый push в `main` запускает
[`.github/workflows/publish.yml`](.github/workflows/publish.yml), который:

1. поднимает patch, если текущая версия уже есть в npm;
2. публикует пакет в npm с provenance;
3. коммитит новую версию обратно в `main`, создаёт тег `vX.Y.Z` и GitHub release.

Разовая настройка:

1. Создайте аккаунт npm и войдите.
2. Создайте granular-токен npm с правом **Read and write** (для первой публикации
   выберите **All packages**; если включена 2FA — разрешите обход для CI).
3. Добавьте его в секреты репозитория как `NPM_TOKEN`: `gh secret set NPM_TOKEN`
   или Settings → Secrets and variables → Actions.
4. Сделайте push в `main` или запустите workflow **Publish** вручную.

Пока `NPM_TOKEN` не задан, workflow пропускает шаги npm с уведомлением — push и
установка из Git продолжают работать.

Ручная публикация, если понадобится:

```sh
npm login
npm version patch
npm publish --access public
git push --follow-tags
```

После этого установка одной командой: `opencode plugin add opencode-cometapi-models`.

## Лицензия

MIT
