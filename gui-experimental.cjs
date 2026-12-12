// GUI part of the CometAPI model manager.
//
// Hand-written CommonJS bundle: the desktop window loads this file and runs its
// default export. It only requires modules the app provides to plugin GUIs
// (`@opencode/plugin/gui` and `solid-js`), so no build step is needed.

const gui = require("@opencode/plugin/gui")
const { createComponent, createEffect, createSignal } = require("solid-js")

const RPC = {
  id: "cometapi.model-manager",
  methods: {
    list: {
      input: { type: "object", properties: {}, additionalProperties: false },
      output: {
        type: "object",
        properties: {
          models: {
            type: "array",
            items: {
              type: "object",
              properties: {
                provider: { type: "string" },
                id: { type: "string" },
                modelID: { type: "string" },
                name: { type: "string" },
                context: { type: "number" },
                output: { type: "number" },
              },
              required: ["provider", "id"],
              additionalProperties: false,
            },
          },
        },
        required: ["models"],
        additionalProperties: false,
      },
    },
    set: {
      input: {
        type: "object",
        properties: {
          id: { type: "string" },
          provider: { type: "string" },
          modelID: { type: "string" },
          name: { type: "string" },
          context: { type: "number" },
          output: { type: "number" },
        },
        required: ["id"],
        additionalProperties: false,
      },
      output: {
        type: "object",
        properties: { ok: { type: "boolean" } },
        required: ["ok"],
        additionalProperties: false,
      },
    },
    remove: {
      input: {
        type: "object",
        properties: { id: { type: "string" }, provider: { type: "string" } },
        required: ["id"],
        additionalProperties: false,
      },
      output: {
        type: "object",
        properties: { ok: { type: "boolean" } },
        required: ["ok"],
        additionalProperties: false,
      },
    },
    update: {
      input: { type: "object", properties: {}, additionalProperties: false },
      output: {
        type: "object",
        properties: {
          source: { type: "string" },
          target: { type: "string" },
          version: { type: "string" },
          latest: { type: "string" },
          available: { type: "boolean" },
          detail: { type: "string" },
        },
        required: ["source", "target", "version", "latest", "available", "detail"],
        additionalProperties: false,
      },
    },
    provider: {
      input: { type: "object", properties: {}, additionalProperties: false },
      output: {
        type: "object",
        properties: {
          registered: { type: "boolean" },
          added: { type: "boolean" },
          hasKey: { type: "boolean" },
          message: { type: "string" },
        },
        required: ["registered", "added", "hasKey", "message"],
        additionalProperties: false,
      },
    },
  },
  events: {},
}

const PROVIDERS = [
  { value: "cometapi", label: "CometAPI — OpenAI-формат" },
  { value: "cometapi-claude", label: "CometAPI — Anthropic-формат" },
]

function message(error) {
  if (!error) return "неизвестная ошибка"
  return String(error.message || error)
}

function tokens(value) {
  if (typeof value !== "number") return "по умолчанию"
  return value.toLocaleString("ru-RU")
}

function toNumber(value) {
  const text = String(value || "").trim()
  if (text === "") return undefined
  const parsed = Number(text.replace(/[\s_,]/g, ""))
  return Number.isFinite(parsed) && parsed > 0 ? Math.floor(parsed) : undefined
}

function element(tag, css, text) {
  const node = document.createElement(tag)
  if (css) node.style.cssText = css
  if (text !== undefined) node.textContent = text
  return node
}

function page(ctx) {
  const ui = ctx.ui
  const call = (method, input) => ctx.client.rpc(RPC)[method](input)

  const [models, setModels] = createSignal([])
  const [loadError, setLoadError] = createSignal("")
  const [provider, setProvider] = createSignal("cometapi")
  const [id, setId] = createSignal("")
  const [apiId, setApiId] = createSignal("")
  const [name, setName] = createSignal("")
  const [context, setContext] = createSignal("")
  const [output, setOutput] = createSignal("")
  const [status, setStatus] = createSignal("")
  const [busy, setBusy] = createSignal(false)
  const [updateInfo, setUpdateInfo] = createSignal(null)
  const [checking, setChecking] = createSignal(false)
  const [updating, setUpdating] = createSignal(false)
  const [updateStatus, setUpdateStatus] = createSignal("")

  const packageTarget = async () => {
    try {
      const response = await ctx.client.plugin.list({})
      const list = Array.isArray(response) ? response : (response && response.data) || []
      const self = list.find((item) => item.id === "cometapi.model-manager")
      const source = self && self.source
      if (source && source.type === "package" && typeof source.target === "string") return source.target
    } catch (error) {
      // A local install has no package source; the server-side check covers it.
    }
    return ""
  }

  const loadVersion = async () => {
    try {
      setUpdateInfo(await call("update", {}))
    } catch (error) {
      // Version stays unknown; the check button reports errors.
    }
  }
  void loadVersion()

  const [providerInfo, setProviderInfo] = createSignal(null)
  const loadProvider = async () => {
    try {
      setProviderInfo(await call("provider", {}))
    } catch (error) {
      setProviderInfo({ message: "Не удалось получить состояние провайдера: " + message(error) })
    }
  }
  void loadProvider()

  const checkUpdates = async () => {
    if (checking() || updating()) return
    setChecking(true)
    setUpdateStatus("Проверяю обновления…")
    try {
      const target = await packageTarget()
      if (target) {
        const response = await ctx.client.plugin.check({ target })
        const list = Array.isArray(response) ? response : (response && response.data) || []
        const self = list.find((item) => item.id === "cometapi.model-manager") || list[0]
        const version = (self && (self.version || (self.source && self.source.version))) || ""
        const outdated = Boolean(self && (self.outdated || self.updating))
        setUpdateInfo({
          ...(updateInfo() || {}),
          source: "package",
          target,
          latest: version,
          available: outdated,
        })
        setUpdateStatus(
          outdated
            ? "Доступно обновление" + (version ? " " + version : "") + ". Нажмите «Обновить»."
            : "Установлена последняя версия" + (version ? " " + version : "") + ".",
        )
        return
      }
      const info = await call("update", {})
      setUpdateInfo(info)
      setUpdateStatus(info.detail)
    } catch (error) {
      setUpdateStatus("Не удалось проверить: " + message(error))
    } finally {
      setChecking(false)
    }
  }

  const runUpdate = async () => {
    const info = updateInfo()
    const target = info && info.target
    if (!target) {
      setUpdateStatus("Обновление доступно только для установки из npm или git-репозитория.")
      return
    }
    if (updating()) return
    setUpdating(true)
    setUpdateStatus("Обновляю плагин…")
    try {
      await ctx.client.plugin.update({ targets: [target] })
      setUpdateStatus("Обновление установлено. Плагин перезагружается…")
    } catch (error) {
      setUpdateStatus("Ошибка обновления: " + message(error))
    } finally {
      setUpdating(false)
    }
  }

  // The first RPC for a window can arrive while the plugin is still starting for
  // that location and fail with `rpc.unavailable`; retry instead of showing an
  // empty list.
  const refresh = async (attempt = 0) => {
    try {
      const result = await call("list", {})
      setModels(Array.isArray(result && result.models) ? result.models : [])
      setLoadError("")
    } catch (error) {
      if (attempt < 8) {
        setTimeout(() => void refresh(attempt + 1), 700)
        return
      }
      setLoadError("Не удалось загрузить список: " + message(error))
    }
  }

  void refresh()

  const submit = async () => {
    if (busy()) return
    const value = id().trim()
    if (!value) {
      setStatus("Впишите ID модели, например deepseek-v4.1-flash")
      return
    }
    setBusy(true)
    setStatus("Сохраняю…")
    try {
      await call("set", {
        id: value,
        provider: provider().trim() || "cometapi",
        modelID: apiId().trim() || undefined,
        name: name().trim() || undefined,
        context: toNumber(context()),
        output: toNumber(output()),
      })
      setId("")
      setApiId("")
      setName("")
      setContext("")
      setOutput("")
      setStatus("Сохранено: " + value + ". Модель доступна в /models.")
      await refresh()
    } catch (error) {
      setStatus("Ошибка: " + message(error))
    } finally {
      setBusy(false)
    }
  }

  const removeItem = async (item) => {
    setStatus("Удаляю " + item.id + "…")
    try {
      await call("remove", { id: item.id, provider: item.provider })
      setStatus("Удалено: " + item.id + ".")
      await refresh()
    } catch (error) {
      setStatus("Ошибка: " + message(error))
    }
  }

  const row = (rowID, title, description, control) =>
    createComponent(ui.SettingsRow, {
      id: rowID,
      title,
      description,
      children: control,
    })

  const textField = (label, get, set, placeholder) =>
    createComponent(ui.TextInput, {
      label,
      placeholder,
      get value() {
        return get()
      },
      onInput: (value) => set(value),
      onSubmit: () => void submit(),
    })

  const addRows = element("div")
  addRows.appendChild(
    row(
      "cometapi-model-provider",
      "Провайдер",
      "OpenAI-формат или Anthropic-формат CometAPI",
      createComponent(ui.Select, {
        label: "Провайдер",
        options: PROVIDERS,
        get value() {
          return provider()
        },
        onChange: (value) => setProvider(value),
      }),
    ),
  )
  addRows.appendChild(
    row(
      "cometapi-model-id",
      "ID модели",
      "Как модель называется в OpenCode, например deepseek-v4.1-flash",
      textField("ID модели", id, setId, "deepseek-v4.1-flash"),
    ),
  )
  addRows.appendChild(
    row(
      "cometapi-model-api",
      "ID в API",
      "Только если у провайдера другое имя модели",
      textField("ID в API", apiId, setApiId, "необязательно"),
    ),
  )
  addRows.appendChild(
    row(
      "cometapi-model-name",
      "Название",
      "Подпись в списке моделей",
      textField("Название", name, setName, "необязательно"),
    ),
  )
  addRows.appendChild(
    row(
      "cometapi-model-context",
      "Контекст, токенов",
      "Пусто — значение по умолчанию",
      textField("Контекст, токенов", context, setContext, "например 200000"),
    ),
  )
  addRows.appendChild(
    row(
      "cometapi-model-output",
      "Выход, токенов",
      "Максимум токенов в ответе. Пусто — по умолчанию",
      textField("Выход, токенов", output, setOutput, "например 32000"),
    ),
  )
  addRows.appendChild(
    row(
      "cometapi-model-save",
      "Сохранить",
      "Добавить новую модель или обновить существующую",
      createComponent(ui.Button, {
        get busy() {
          return busy()
        },
        onClick: () => void submit(),
        children: "Сохранить",
      }),
    ),
  )

  // Hidden until there is something to say, so an empty status line does not add
  // space under the section's list.
  const statusNode = element("div", "display:none;font-size:12px;padding-top:6px;opacity:.75")
  createEffect(() => {
    const text = status()
    statusNode.textContent = text
    statusNode.style.display = text ? "block" : "none"
  })

  const savedRows = element("div")
  createEffect(() => {
    const items = models()
    savedRows.textContent = ""
    if (items.length === 0) {
      savedRows.appendChild(
        element(
          "div",
          "padding:14px 16px;font-size:12.5px;opacity:.6",
          "Пока пусто. Заполните поля выше и нажмите «Сохранить».",
        ),
      )
      return
    }
    for (const item of items) {
      const description = [
        item.provider + "/" + item.id,
        "контекст " + tokens(item.context),
        "выход " + tokens(item.output),
      ].join(" · ")
      savedRows.appendChild(
        createComponent(ui.SettingsRow, {
          id: "cometapi-saved-" + item.provider + "-" + item.id,
          title: item.name || item.id,
          description,
          children: createComponent(ui.Button, {
            variant: "danger",
            size: "small",
            onClick: () => void removeItem(item),
            children: "Удалить",
          }),
        }),
      )
    }
  })

  const addSection = createComponent(ui.SettingsSection, {
    title: "Добавить модель",
    children: addRows,
    footer: statusNode,
  })

  const savedHeader = element("div", "display:flex;align-items:center;gap:8px")
  const savedTitle = document.createElement("h3")
  savedTitle.className = "settings-section-title"
  savedTitle.textContent = "Сохранённые модели"
  savedHeader.appendChild(savedTitle)
  const savedAction = element("div", "margin-left:auto")
  savedAction.appendChild(
    createComponent(ui.Button, {
      size: "small",
      onClick: () => void refresh(),
      children: "Обновить список",
    }),
  )
  savedHeader.appendChild(savedAction)

  // Only take part in the section's flex layout when there is an error, so an
  // empty footer does not add extra space between sections.
  const savedFooter = element("div", "display:none;font-size:12px;opacity:.75")
  createEffect(() => {
    const text = loadError()
    savedFooter.textContent = text
    savedFooter.style.display = text ? "block" : "none"
  })

  const savedSection = createComponent(ui.SettingsSection, {
    children: savedRows,
    footer: savedFooter,
  })

  // A section header cannot hold controls, so the button sits in a row before
  // the title, inside the same 16px stack the app uses for section parts.
  const savedBlock = element("div", "display:flex;flex-direction:column;gap:16px")
  savedBlock.appendChild(savedHeader)
  savedBlock.appendChild(savedSection)

  const versionText = () => {
    const info = updateInfo()
    if (!info) return "Версия определяется…"
    const parts = ["Версия " + info.version]
    if (info.source === "npm") parts.push("npm: " + info.target)
    else if (info.source === "git") parts.push("git: " + info.target)
    else if (info.source === "local") {
      parts.push("локальная установка")
      parts.push("автообновление включится после установки из npm или git: opencode plugin add opencode-cometapi-models@latest")
    } else if (info.target) parts.push(info.target)
    return parts.join(" · ")
  }

  const updateButtons = element("div", "display:flex;align-items:center;gap:8px")
  updateButtons.appendChild(
    createComponent(ui.Button, {
      size: "small",
      get busy() {
        return checking()
      },
      onClick: () => void checkUpdates(),
      children: "Проверить обновления",
    }),
  )
  updateButtons.appendChild(
    createComponent(ui.Button, {
      size: "small",
      variant: "contrast",
      get busy() {
        return updating()
      },
      get disabled() {
        const info = updateInfo()
        return !(info && info.available && info.target)
      },
      onClick: () => void runUpdate(),
      children: "Обновить",
    }),
  )

  const updateStatusNode = element("div", "font-size:12px;opacity:.75;padding-top:6px")
  createEffect(() => {
    updateStatusNode.textContent = updateStatus()
  })

  const updateSection = createComponent(ui.SettingsSection, {
    title: "Обновления",
    children: createComponent(ui.SettingsRow, {
      id: "cometapi-update",
      title: "Версия плагина",
      get description() {
        return versionText()
      },
      children: updateButtons,
    }),
    footer: updateStatusNode,
  })

  const providerSection = createComponent(ui.SettingsSection, {
    title: "Провайдер",
    children: createComponent(ui.SettingsRow, {
      id: "cometapi-provider",
      title: "CometAPI в OpenCode",
      get description() {
        const info = providerInfo()
        return info ? info.message : "Проверяю…"
      },
      children: createComponent(ui.Button, {
        size: "small",
        onClick: () => void loadProvider(),
        children: "Проверить",
      }),
    }),
  })

  const body = element("div", "display:flex;flex-direction:column;gap:32px")
  body.appendChild(providerSection)
  body.appendChild(addSection)
  body.appendChild(savedBlock)
  body.appendChild(updateSection)

  return createComponent(ui.SettingsLayout, {
    title: "CometAPI модели",
    description:
      "ID моделей и лимиты токенов. Записи хранятся в плагине — opencode.json не меняется, а модели сразу появляются в /models.",
    children: body,
  })
}

function setup(ctx) {
  ctx.add(gui.SettingsPage, () => ({
    id: "cometapi-models",
    icon: "server",
    title: "CometAPI модели",
    entries: [
      {
        id: "add",
        title: "Добавить модель CometAPI",
        description: "ID модели, контекст и выходные токены",
        keywords: "cometapi model модель контекст токены добавить",
      },
      {
        id: "saved",
        title: "Сохранённые модели CometAPI",
        description: "Список добавленных моделей и лимиты",
        keywords: "cometapi список модели удалить",
      },
    ],
    render: () => page(ctx),
  }))
}

const definition = gui.Plugin.define({ setup })

module.exports = { default: definition }
