# CometAPI Models for OpenCode

[![npm](https://img.shields.io/npm/v/opencode-cometapi-models.svg)](https://www.npmjs.com/package/opencode-cometapi-models)

Add CometAPI models for chat, images, video and audio, and set the context window and
max output tokens for chat models, without editing `opencode.json`. Comes with two
settings pages in **OpenCode Desktop** — **Настройки → CometAPI модели** and
**Настройки → CometAPI баланс** — plus chat tools for the TUI and code mode. The balance
page shows account balance, daily spend, per-key usage and key limits from your CometAPI
key.

Works with any OpenAI-compatible CometAPI endpoint, and optionally with the
Anthropic-format endpoint for Claude models.

Русская версия: [README.ru.md](README.ru.md)

The settings pages are a GUI plugin of the new format (`gui/plugin.toml`, contract
1.22). After an install or update OpenCode Desktop asks once to allow it: enable it in
**Настройки → Расширения → Плагины**.

## Install

### From a folder (no npm account needed)

1. Copy this folder to the OpenCode config directory as a plugin package:

   ```text
   Windows:        %USERPROFILE%\.config\opencode\plugins\cometapi-models
   macOS / Linux:  ~/.config/opencode/plugins/cometapi-models
   ```

2. Restart OpenCode Desktop, or reload the plugin in **Настройки → Расширения → Плагины**.

No entry in `opencode.json` is required: directories under `plugins/` load automatically.

### From npm (recommended)

```sh
opencode plugin add opencode-cometapi-models
```

This installs the `latest` tag, so OpenCode can update the plugin automatically.

### From a Git repository

```sh
opencode plugin add github:Lenypot/opencode-cometapi-models#main
```

The `#main` branch is a moving target, so OpenCode can update it automatically too.

## Updates

This repository publishes a new patch version from GitHub Actions on every push to
`main`, so the npm `latest` tag and the `main` branch always move.

OpenCode updates package plugins that follow a moving target: an npm tag or range
(`opencode-cometapi-models@latest`, `@^1.2.0`) or a Git branch
(`github:Lenypot/opencode-cometapi-models#main`). It checks on startup and every 24 hours,
installs a newer version and reloads the plugin. Pinning an exact version or commit keeps
it fixed on purpose.

The settings page has **Проверить обновления** and **Обновить** buttons. They use
OpenCode's own plugin checker, so they work exactly like `opencode plugin check` and
`opencode plugin update`:

- installed from npm or Git — the page reports the installed version, says whether a
  newer one exists, and **Обновить** installs it;
- installed as a local folder — the page reports that auto-update does not apply, and you
  copy the newer folder yourself.

To check an npm or Git source even while running a local copy, point the plugin at it:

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

## Balance dashboard

Настройки → **CometAPI баланс** (or `/cometapi-balance` from the command palette) shows:

- account balance in USD, total spend and total request count;
- daily spend for the last 7, 30 or 90 days, with a bar chart: each bar stacks model colors and hover shows the day, total and per-model spend;
- spend and remaining limit for each API key;
- the current key: name, unlimited flag, expiry date and model limits;
- optional month stats: spend, top-ups, requests, success rate and balance forecast.

The dashboard only needs the same API key the models use (`COMETAPI_API_KEY`). It calls
CometAPI's balance query and `/api/usage/token`; the key stays in the server process and
never reaches the window. The page is read-only: it cannot spend, top up or change keys.

With a personal access token the key list is read from the console API, so revoked keys
that still remain in the usage history are hidden. Without one, the page labels the list
as including history.

The month block additionally uses a personal access token (Console → Personal Settings,
permission `usage:read`). Add it in **Настройки → CometAPI модели → Ключи CometAPI**, or
set `COMETAPI_ACCESS_TOKEN`:

```sh
opencode service set env COMETAPI_ACCESS_TOKEN ...
```

Without it the rest of the dashboard still works. Reload OpenCode after adding the token.

## Add the provider manually

The plugin registers `cometapi` and `cometapi-claude` on its own when `opencode.json`
does not define them. Manual setup is for a custom `baseURL`, separate keys per provider,
or when you prefer to keep everything in the config. Add to the global config:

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

Then:

1. Save the file — OpenCode reloads config live; use `/reload` if in doubt.
2. Run `opencode auth login cometapi` (or `/connect` → **CometAPI**) and paste the key.
3. Check `opencode api get /api/provider`: the `cometapi` entry must be listed.
4. Open **Настройки → CometAPI модели** and add the model IDs you need.

If the plugin already added the provider, there is no need to describe it twice: the
config wins and no duplicates are created. Instead of `/connect` you can pass the key in
the environment:

```sh
opencode service set env COMETAPI_API_KEY sk-...
```

The settings page shows the state in its **Провайдер** section: whether `cometapi` was
added by the plugin or comes from `opencode.json`, and whether a key was found. When no
key is found, it says what to set.

## API key

The plugin uses the usual CometAPI credentials, so each machine keeps its own key.
Pick one of these:

- **In the app (easiest).** Настройки → CometAPI модели → **Ключи CometAPI**. Paste
  the API key and/or access token and press «Сохранить». They are stored in
  `cometapi-credentials.json` in the OpenCode config directory with mode 0600, and the
  provider reloads immediately. A key saved here overrides the environment; a provider
  defined in `opencode.json` or an `apiKey` plugin option still wins.

- **Environment variable** (recommended for headless setups). The plugin reads
  `COMETAPI_API_KEY` and, when the provider is not defined in `opencode.json`, registers
  `cometapi` and `cometapi-claude` itself with that key:

  ```sh
  opencode service set env COMETAPI_API_KEY sk-...
  ```

  For a one-off server: `COMETAPI_API_KEY=sk-... opencode --standalone`.

- **Config providers**. If `opencode.json` already defines the providers, the plugin
  leaves them alone and uses whatever credentials they have:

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

  Then run `/connect`, pick CometAPI, and paste the key.

## Use

**Desktop:** Настройки → **CometAPI модели**. Add models from **Каталог CometAPI**
(see below); saved models are listed in **Сохранённые модели** with their kind and
limits. The **Изменить** button changes the name, context window, output limit and the
reasoning levels offered (leave a field empty to drop the override), **Удалить** removes
the entry. Text model IDs appear
in `/models` right away; Настройки → **CometAPI баланс** opens the balance dashboard.

**Catalog:** the same page has **Каталог CometAPI** — the public CometAPI model list
fetched without opening the website. Search by ID, name or provider, filter by type and
by family (Claude, ChatGPT, Gemini, DeepSeek, others) and press «Добавить». The plugin
picks the provider format itself: Claude models go to the Anthropic-format provider,
everything else to the OpenAI-compatible one. The catalog is cached for 10 minutes;
«Обновить» fetches it again.

**TUI / chat:** just ask, or call the tools:

```text
models_set   { id, provider?, kind?, modelID?, name?, context?, output?, levels? }
models_list  { }
models_remove{ id, provider? }
media_audio  { text, model?, voice?, format?, speed? }
media_video  { prompt, model?, seconds?, size?, image? }
```

Example: `/models` after adding `gemini-3-flash` with context `1000000` and output `128000`.

The saved list is a plain JSON file:

```text
~/.config/opencode/cometapi-models.json      (XDG_CONFIG_HOME + /opencode)
```

Copy that file to another machine to carry your models over.

## Reasoning levels

Text models get a level submenu in `/models`, the same one OpenCode's own models have:
**По умолчанию / Low / High / Max**, and `minimal`, `medium`, `xhigh` on models with a
finer scale. The chosen level is sent as `reasoning_effort` on the OpenAI-compatible route
and as `output_config.effort` on the Anthropic one.

Levels come from the models.dev registry OpenCode itself uses: the model maker's entry
first, otherwise the most common variant. Models missing there fall back to family rules:

| Family | Levels |
| --- | --- |
| Claude | low, medium, high, xhigh, max |
| GPT | low, medium, high |
| Gemini | low, medium, high |
| DeepSeek | low, high, max |
| GLM, Kimi | low, high, max |
| Qwen, Grok, Seed | low, medium, high |

The **Изменить** dialog narrows the set: keep only the levels you want, or clear them all.
An empty set means the model offers no levels. The Anthropic route hides `none` and
`minimal` because it rejects them.

## Media models

The catalog assigns the media type automatically from the CometAPI model type. For a
manual entry the type is taken from `kind`:

- **Текст / чат** — a normal chat model; context and output limits apply.
- **Изображение** — the model gets type `image` and the `openai-compatible/images`
  package, which is what OpenCode needs to reach it. OpenCode offers its `generate_image`
  tool while a connected provider has an image model; ask the agent to draw or generate
  an image.
- **Видео** — type `video`. Videos are created by the plugin's `media_video` tool: it
  creates the CometAPI task (Wan, Seedance, Kling and others use `POST /v1/videos`; Grok
  uses the xAI-compatible `/grok/v1/videos/generations`), polls it and downloads the MP4
  to `~/Downloads/cometapi-media/video/` (`%USERPROFILE%\Downloads\cometapi-media\video`
  on Windows).
- **Аудио** — type `audio`. The plugin exposes `media_audio`, a text-to-speech tool that
  calls CometAPI `POST /v1/audio/speech`. Add a TTS model such as `tts-1` or
  `gpt-4o-mini-tts`, then ask for narration or a voice-over. Audio files are saved under
  `~/Downloads/cometapi-media/audio/` (`%USERPROFILE%\Downloads\cometapi-media\audio`
  on Windows). Such models also get the host type `speech`, so
  OpenCode's own speech plumbing sees them too.

Media models do not appear in the chat model picker — they are used by the media tools.
Image and video generation depend on what the CometAPI provider supports for that model.

### The "CometAPI медиа" side panel

Besides chat, media can be created from a session's side panel: the sidebar `+` menu gets
a **CometAPI медиа** row (next to Media and Obsidian), plus a command and the
`/media-studio` slash command. The panel has:

- an **Изображение / Видео / Аудио** switch;
- the saved media models of that kind (added on the "CometAPI модели" settings page);
- a prompt (or speech text) field, size/format and voice pickers;
- a create button — results are saved in `~/Downloads/cometapi-media/` under `audio/`,
  `images/` and `video/` (`%USERPROFILE%\Downloads\cometapi-media\` on Windows); images
  preview inline, videos are polled until ready (up to 12 minutes).

The panel calls the `mediaStart`, `mediaPoll` and `mediaRead` RPC methods of the
`cometapi.model-manager` contract.

## Format

```json
[
  { "provider": "cometapi", "id": "deepseek-v4.1-flash", "context": 1000000, "output": 128000 },
  { "provider": "cometapi", "id": "gemini-3-flash", "context": 1000000, "output": 128000 },
  { "provider": "cometapi", "id": "deepseek-v4.1-flash", "levels": ["low", "max"] },
  { "provider": "cometapi", "id": "gpt-image-1", "kind": "image" },
  { "provider": "cometapi", "id": "tts-1", "kind": "audio" }
]
```

`id` is the model ID OpenCode shows; `modelID` (optional) is what is sent to the API when
the provider names it differently. An unset `context` or `output` is not an override: the
plugin leaves the value OpenCode already has from the provider. For a custom ID without
provider metadata, set both limits explicitly.

## Notes

- Models added through the page are registered as model overrides: provider inventories
  and `opencode.json` are never replaced.
- Renaming a model that `opencode.json` defines keeps the config name; the limits still apply.
- Every OpenCode window and location has its own plugin instance. They all read the same
  JSON file and reload when it changes, so a model added in one window appears in the
  others within a second.
- The settings page exists in OpenCode Desktop. The web UI does not load plugin GUI parts.

## Claude blocks

CometAPI proxies Claude through Amazon Bedrock, and Bedrock runs its own anti-fraud filter
over every client. It occasionally rejects a perfectly ordinary request — even a one-word
question — with:

```text
This request was blocked as our automated systems flagged that it may violate
Anthropic's Terms of Service restrictions on developing competing model products.
```

Nothing in the plugin or its settings causes it: the same text succeeds a few minutes later
or through a plain `curl`, and `claude-sonnet-5-5`, `claude-opus-5-5` and
`claude-haiku-4-5` behave the same way. In practice:

- **Text** goes through — chat, summaries and `/compact` included.
- **Some requests carrying screenshots** are dropped; repeat the question if an image has to
  be read.
- A session that already holds a blocked answer can keep blocking every later request, so
  start a new chat. A retry from the CometAPI side is often not enough.

## Publish (maintainers)

Releases are automatic. Every push to `main` runs
[`.github/workflows/publish.yml`](.github/workflows/publish.yml), which:

1. bumps the patch version when the current one is already on npm;
2. publishes the package to npm with provenance;
3. commits the version bump back to `main`, then creates a `vX.Y.Z` tag and GitHub release.

One-time setup:

1. Create an npm account and log in.
2. Create a granular npm token with **Read and write** access (choose **All packages**
   for the first publish; if 2FA is enabled, allow bypass for CI).
3. Add it as the `NPM_TOKEN` repository secret with `gh secret set NPM_TOKEN`, or in
   Settings → Secrets and variables → Actions.
4. Push to `main`, or run the **Publish** workflow manually.

Until `NPM_TOKEN` is set the workflow skips the npm steps with a notice, so pushes and
Git installs keep working.

Manual publish, if you ever need it:

```sh
npm login
npm version patch
npm publish --access public
git push --follow-tags
```

After that, anyone installs it with `opencode plugin add opencode-cometapi-models`.

## License

MIT
