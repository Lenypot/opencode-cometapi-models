// GUI part of the CometAPI model manager.
//
// Hand-written CommonJS bundle: the desktop window loads this file and runs its
// default export. It only requires modules the app provides to plugin GUIs
// (`@opencode/plugin/gui` and `solid-js`), so no build step is needed.

const gui = require("@opencode/plugin/gui")
const { createComponent, createEffect, createSignal } = require("solid-js")

const CREDENTIAL_STATUS_SCHEMA = {
  type: "object",
  properties: {
    set: { type: "boolean" },
    hint: { type: "string" },
    source: { type: "string" },
  },
  required: ["set", "hint", "source"],
  additionalProperties: false,
}

const CREDENTIALS_SCHEMA = {
  type: "object",
  properties: {
    apiKey: CREDENTIAL_STATUS_SCHEMA,
    accessToken: CREDENTIAL_STATUS_SCHEMA,
    path: { type: "string" },
  },
  required: ["apiKey", "accessToken", "path"],
  additionalProperties: false,
}

const CATALOG_MODEL_SCHEMA = {
  type: "object",
  properties: {
    id: { type: "string" },
    name: { type: "string" },
    provider: { type: "string" },
    family: { type: "string" },
    route: { type: "string" },
    kind: { type: "string" },
    levels: { type: "array", items: { type: "string" } },
    availableLevels: { type: "array", items: { type: "string" } },
    context: { type: "number" },
    output: { type: "number" },
    description: { type: "string" },
    features: { type: "array", items: { type: "string" } },
    pricing: { type: "string" },
  },
  required: [
    "id",
    "name",
    "provider",
    "family",
    "route",
    "kind",
    "levels",
    "availableLevels",
    "context",
    "output",
    "description",
    "features",
    "pricing",
  ],
  additionalProperties: false,
}

const CATALOG_SCHEMA = {
  type: "object",
  properties: {
    fetchedAt: { type: "string" },
    models: { type: "array", items: CATALOG_MODEL_SCHEMA },
  },
  required: ["fetchedAt", "models"],
  additionalProperties: false,
}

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
                kind: { type: "string" },
                context: { type: "number" },
                output: { type: "number" },
                levels: { type: "array", items: { type: "string" } },
                availableLevels: { type: "array", items: { type: "string" } },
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
          kind: { type: "string" },
          context: { type: "number" },
          output: { type: "number" },
          levels: { type: "array", items: { type: "string" } },
          clearContext: { type: "boolean" },
          clearOutput: { type: "boolean" },
          clearLevels: { type: "boolean" },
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
    balance: {
      input: {
        type: "object",
        properties: { days: { type: "number" } },
        additionalProperties: false,
      },
      output: {
        type: "object",
        properties: {
          ok: { type: "boolean" },
          configured: { type: "boolean" },
          message: { type: "string" },
          fetchedAt: { type: "string" },
          username: { type: "string" },
          balance: { type: "number" },
          totalUsed: { type: "number" },
          requests: { type: "number" },
          periodDays: { type: "number" },
          periodUsed: { type: "number" },
          periodRequests: { type: "number" },
          key: {
            type: "object",
            properties: {
              name: { type: "string" },
              unlimited: { type: "boolean" },
              used: { type: "number" },
              available: { type: "number" },
              expiresAt: { type: "number" },
              modelLimits: { type: "array", items: { type: "string" } },
            },
            required: ["name", "unlimited", "used", "available", "expiresAt", "modelLimits"],
            additionalProperties: false,
          },
          keys: {
            type: "array",
            items: {
              type: "object",
              properties: {
                name: { type: "string" },
                used: { type: "number" },
                remaining: { type: "number" },
              },
              required: ["name", "used", "remaining"],
              additionalProperties: false,
            },
          },
          daily: {
            type: "array",
            items: {
              type: "object",
              properties: {
                date: { type: "string" },
                used: { type: "number" },
                requests: { type: "number" },
              },
              required: ["date", "used", "requests"],
              additionalProperties: false,
            },
          },
          stats: {
            type: "object",
            properties: {
              available: { type: "boolean" },
              monthUsage: { type: "number" },
              monthTopup: { type: "number" },
              monthRequests: { type: "number" },
              successRate: { type: "number" },
              predictedDays: { type: "number" },
            },
            required: ["available", "monthUsage", "monthTopup", "monthRequests", "successRate", "predictedDays"],
            additionalProperties: false,
          },
          warnings: { type: "array", items: { type: "string" } },
          keysFromConsole: { type: "boolean" },
        },
        required: [
          "ok",
          "configured",
          "message",
          "fetchedAt",
          "username",
          "balance",
          "totalUsed",
          "requests",
          "periodDays",
          "periodUsed",
          "periodRequests",
          "key",
          "keysFromConsole",
          "keys",
          "daily",
          "stats",
          "warnings",
        ],
        additionalProperties: false,
      },
    },
    credentials: {
      input: { type: "object", properties: {}, additionalProperties: false },
      output: CREDENTIALS_SCHEMA,
    },
    setCredentials: {
      input: {
        type: "object",
        properties: {
          apiKey: { type: "string" },
          accessToken: { type: "string" },
          clearApiKey: { type: "boolean" },
          clearAccessToken: { type: "boolean" },
        },
        additionalProperties: false,
      },
      output: CREDENTIALS_SCHEMA,
    },
    catalog: {
      input: {
        type: "object",
        properties: { refresh: { type: "boolean" } },
        additionalProperties: false,
      },
      output: CATALOG_SCHEMA,
    },
  },
  events: {},
}


const KINDS = [
  { value: "text", label: "Текст / чат" },
  { value: "image", label: "Изображения" },
  { value: "video", label: "Видео" },
  { value: "audio", label: "Аудио" },
]

const KIND_LABELS = {
  text: "текст",
  image: "изображение",
  video: "видео",
  audio: "аудио",
}

/** Same wording the picker uses, so the settings page and the menu read alike. */
const LEVEL_LABELS = {
  none: "По умолчанию",
  minimal: "Minimal",
  low: "Low",
  medium: "Medium",
  high: "High",
  xhigh: "XHigh",
  max: "Max",
}

const levelLabel = (level) => LEVEL_LABELS[level] || level

const TYPE_CHIPS = [
  { value: "all", label: "Все" },
  { value: "text", label: "Текст" },
  { value: "image", label: "Изображения" },
  { value: "video", label: "Видео" },
  { value: "audio", label: "Аудио" },
]

function providerColor(name) {
  const known = {
    OpenAI: { background: "rgba(16,163,127,.16)", color: "#35c69b" },
    Anthropic: { background: "rgba(217,119,87,.16)", color: "#e08e70" },
    Google: { background: "rgba(66,133,244,.18)", color: "#7aa7ff" },
    DeepSeek: { background: "rgba(77,107,254,.18)", color: "#8b9dff" },
  }
  if (known[name]) return known[name]
  let hash = 0
  const text = String(name || "other")
  for (let i = 0; i < text.length; i += 1) hash = (hash * 31 + text.charCodeAt(i)) >>> 0
  const hue = hash % 360
  return { background: `hsla(${hue}, 65%, 60%, .18)`, color: `hsl(${hue}, 70%, 72%)` }
}

function message(error) {
  if (!error) return "неизвестная ошибка"
  return String(error.message || error)
}

function tokens(value) {
  if (typeof value !== "number") return "из провайдера"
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

function money(value) {
  if (typeof value !== "number" || !Number.isFinite(value)) return "—"
  const abs = Math.abs(value)
  const precision = abs > 0 && abs < 0.01 ? 4 : 2
  return "$" + value.toFixed(precision)
}

function count(value) {
  if (typeof value !== "number" || !Number.isFinite(value)) return "—"
  return Math.round(value).toLocaleString("ru-RU")
}

function percent(value) {
  if (typeof value !== "number" || !Number.isFinite(value)) return "—"
  return value.toFixed(1) + "%"
}

function dayLabel(value) {
  const date = new Date(String(value) + "T00:00:00")
  if (Number.isNaN(date.getTime())) return String(value)
  return date.toLocaleDateString("ru-RU", { day: "2-digit", month: "2-digit" })
}

function keyExpiry(seconds) {
  if (!seconds) return "бессрочно"
  return new Date(seconds * 1000).toLocaleDateString("ru-RU")
}

function balancePage(ctx) {
  const ui = ctx.ui
  const call = (method, input) => ctx.client.rpc(RPC)[method](input)

  const [data, setData] = createSignal(null)
  const [error, setError] = createSignal("")
  const [loading, setLoading] = createSignal(false)
  const [days, setDays] = createSignal(30)

  const load = async (attempt = 0) => {
    if (loading()) return
    setLoading(true)
    try {
      const result = await call("balance", { days: days() })
      setData(result)
      setError("")
    } catch (err) {
      if (attempt < 8 && /unavailable/i.test(message(err))) {
        setTimeout(() => void load(attempt + 1), 700)
        return
      }
      setError(message(err))
    } finally {
      setLoading(false)
    }
  }

  const valueNode = (text, tone, big) =>
    element(
      "div",
      "font-size:" +
        (big ? 20 : 14) +
        "px;font-weight:600;font-variant-numeric:tabular-nums;" +
        (tone ? "color:var(--v2-text-text-" + tone + ");" : ""),
      text,
    )

  const infoRow = (id, title, description, value, tone, big) =>
    createComponent(ui.SettingsRow, {
      id,
      title,
      description,
      children: valueNode(value, tone, big),
    })

  const chartBlock = (items) => {
    const wrap = element("div", "display:flex;flex-direction:column;gap:6px;padding-top:6px")
    if (!items.length) {
      wrap.appendChild(element("div", "font-size:12.5px;opacity:.6", "Пока нет данных за этот период."))
      return wrap
    }
    const max = Math.max(0.000001, ...items.map((item) => item.used))
    const bars = element(
      "div",
      "display:flex;align-items:flex-end;gap:2px;height:96px;border-bottom:1px solid var(--v2-border-border-muted);padding-bottom:1px",
    )
    for (const item of items) {
      const bar = element(
        "div",
        "flex:1;min-width:2px;border-radius:2px 2px 0 0;background:var(--v2-text-text-accent);opacity:.75;height:" +
          Math.max(2, Math.round((item.used / max) * 100)) +
          "%",
      )
      bar.title = item.date + ": " + money(item.used) + ", " + count(item.requests) + " запросов"
      bars.appendChild(bar)
    }
    wrap.appendChild(bars)
    const labels = element("div", "display:flex;justify-content:space-between;font-size:11px;opacity:.55")
    labels.appendChild(element("span", "", dayLabel(items[0].date)))
    if (items.length > 2) labels.appendChild(element("span", "", dayLabel(items[Math.floor(items.length / 2)].date)))
    labels.appendChild(element("span", "", dayLabel(items[items.length - 1].date)))
    wrap.appendChild(labels)
    return wrap
  }

  const body = element("div", "display:flex;flex-direction:column;gap:24px")

  createEffect(() => {
    const info = data()
    const failure = error()
    body.textContent = ""

    if (!info) {
      const rows = element("div")
      if (failure) {
        rows.appendChild(infoRow("cometapi-balance-error", "Не удалось загрузить", failure, "—", "danger"))
      } else {
        rows.appendChild(
          createComponent(ui.SettingsRow, {
            id: "cometapi-balance-loading",
            title: "Загружаю данные CometAPI",
            children: createComponent(ui.Loader, { size: "small" }),
          }),
        )
      }
      body.appendChild(createComponent(ui.SettingsSection, { children: rows }))
      return
    }

    if (!info.configured) {
      const rows = element("div")
      rows.appendChild(
        createComponent(ui.SettingsRow, {
          id: "cometapi-balance-setup",
          title: "Нужен ключ CometAPI",
          description: info.message,
          children: createComponent(ui.Button, {
            size: "small",
            onClick: () => void load(),
            children: "Проверить снова",
          }),
        }),
      )
      body.appendChild(createComponent(ui.SettingsSection, { title: "Подключение", children: rows }))
      return
    }

    const accountRows = element("div")
    accountRows.appendChild(
      infoRow("cometapi-balance-amount", "Баланс", "Доступные средства на аккаунте", money(info.balance), "accent", true),
    )
    accountRows.appendChild(
      infoRow("cometapi-balance-spent", "Израсходовано всего", "С момента регистрации", money(info.totalUsed)),
    )
    accountRows.appendChild(
      infoRow("cometapi-balance-requests", "Запросов всего", "За всё время", count(info.requests)),
    )
    if (info.username) {
      accountRows.appendChild(infoRow("cometapi-balance-user", "Аккаунт", "", info.username))
    }
    accountRows.appendChild(
      infoRow(
        "cometapi-balance-period",
        "За " + info.periodDays + " дн.",
        "Среднее в день " + money(info.periodUsed / Math.max(1, info.periodDays)),
        money(info.periodUsed) + " · " + count(info.periodRequests) + " запросов",
      ),
    )
    body.appendChild(createComponent(ui.SettingsSection, { title: "Аккаунт", children: accountRows }))

    const chartRows = element("div")
    chartRows.appendChild(
      createComponent(ui.SettingsRow, {
        id: "cometapi-balance-chart",
        title: "Расход по дням",
        description: chartBlock(info.daily || []),
      }),
    )
    body.appendChild(createComponent(ui.SettingsSection, { title: "Динамика", children: chartRows }))

    if (info.keys && info.keys.length) {
      const keyRows = element("div")
      info.keys.forEach((item, index) => {
        const id = "cometapi-balance-key-" + index + "-" + String(item.name).replace(/[^a-zA-Z0-9_-]+/g, "-")
        keyRows.appendChild(
          createComponent(ui.SettingsRow, {
            id,
            title: item.name,
            description:
              "Израсходовано " +
              money(item.used) +
              " · " +
              (item.remaining < 0 ? "лимит не задан" : "остаток " + money(item.remaining)),
          }),
        )
      })
      if (!info.keysFromConsole) {
        keyRows.appendChild(
          createComponent(ui.SettingsRow, {
            id: "cometapi-balance-keys-hint",
            title: "Только активные ключи",
            description:
              "Добавьте COMETAPI_ACCESS_TOKEN (право usage:read), чтобы список совпадал с консолью и не показывал удалённые ключи.",
          }),
        )
      }
      body.appendChild(
        createComponent(ui.SettingsSection, {
          title: info.keysFromConsole ? "API-ключи" : "API-ключи (включая историю)",
          children: keyRows,
        }),
      )
    }

    const currentRows = element("div")
    currentRows.appendChild(
      infoRow("cometapi-balance-key-name", "Имя ключа", "Ключ, которым плагин ходит в CometAPI", info.key.name || "—"),
    )
    currentRows.appendChild(
      infoRow(
        "cometapi-balance-key-limit",
        "Лимит ключа",
        info.key.unlimited ? "В консоли CometAPI лимит не задан" : "Настроен в консоли CometAPI",
        info.key.unlimited ? "∞" : info.key.available < 0 ? "—" : money(info.key.available),
        info.key.unlimited ? undefined : info.key.available <= 0 ? "danger" : undefined,
      ),
    )
    currentRows.appendChild(
      infoRow("cometapi-balance-key-used", "Расход ключа", "По данным /api/usage/token", money(info.key.used)),
    )
    currentRows.appendChild(
      createComponent(ui.SettingsRow, {
        id: "cometapi-balance-key-models",
        title: "Модельные лимиты",
        description: info.key.modelLimits.length ? info.key.modelLimits.join(", ") : "без ограничений",
      }),
    )
    currentRows.appendChild(
      infoRow("cometapi-balance-key-expiry", "Срок действия", "", keyExpiry(info.key.expiresAt)),
    )
    body.appendChild(createComponent(ui.SettingsSection, { title: "Текущий ключ", children: currentRows }))

    const monthRows = element("div")
    if (info.stats.available) {
      monthRows.appendChild(infoRow("cometapi-balance-month-usage", "Израсходовано за месяц", "", money(info.stats.monthUsage)))
      monthRows.appendChild(infoRow("cometapi-balance-month-topup", "Пополнено за месяц", "", money(info.stats.monthTopup)))
      monthRows.appendChild(
        infoRow("cometapi-balance-month-requests", "Запросов за месяц", "", count(info.stats.monthRequests)),
      )
      monthRows.appendChild(
        infoRow("cometapi-balance-month-success", "Успешность за месяц", "", percent(info.stats.successRate)),
      )
      if (info.stats.predictedDays > 0) {
        monthRows.appendChild(
          infoRow(
            "cometapi-balance-month-forecast",
            "Прогноз баланса",
            "При текущем расходе",
            "~" + count(info.stats.predictedDays) + " дн.",
          ),
        )
      }
    } else {
      monthRows.appendChild(
        createComponent(ui.SettingsRow, {
          id: "cometapi-balance-access-token",
          title: "Расширенная статистика",
          description:
            "Добавьте access token в Настройки → CometAPI модели → Ключи CometAPI (право usage:read). Создать его можно в Console → Personal Settings.",
          children: createComponent(ui.Button, {
            size: "small",
            onClick: () => ctx.system.openExternal("https://www.cometapi.com/console/personal"),
            children: "Настройки",
          }),
        }),
      )
    }
    body.appendChild(createComponent(ui.SettingsSection, { title: "Месяц", children: monthRows }))

    const statusBox = element("div", "display:flex;flex-direction:column;gap:4px;font-size:12px;opacity:.6")
    statusBox.appendChild(
      element(
        "div",
        "",
        "Обновлено " +
          new Date(info.fetchedAt).toLocaleTimeString("ru-RU", { hour: "2-digit", minute: "2-digit" }) +
          " · данные CometAPI за " +
          info.periodDays +
          " дн.",
      ),
    )
    if (!info.ok && info.message) {
      statusBox.appendChild(element("div", "color:var(--v2-state-fg-danger)", info.message))
    }
    for (const warning of info.warnings || []) {
      statusBox.appendChild(element("div", "color:var(--v2-state-fg-warning)", warning))
    }
    body.appendChild(statusBox)
  })

  void load()

  const actions = [
    createComponent(ui.Select, {
      label: "Период",
      options: [
        { value: "7", label: "7 дней" },
        { value: "30", label: "30 дней" },
        { value: "90", label: "90 дней" },
      ],
      get value() {
        return String(days())
      },
      onChange: (value) => {
        const next = Number(value) || 30
        if (next === days()) return
        setDays(next)
        void load()
      },
    }),
    createComponent(ui.Button, {
      size: "small",
      variant: "neutral",
      icon: "refresh",
      get busy() {
        return loading()
      },
      onClick: () => void load(),
      children: "Обновить",
    }),
    createComponent(ui.Button, {
      size: "small",
      variant: "ghost",
      icon: "square-arrow-top-right",
      onClick: () => ctx.system.openExternal("https://www.cometapi.com/console"),
      children: "Консоль",
    }),
  ]

  return createComponent(ui.SettingsLayout, {
    title: "CometAPI баланс",
    description:
      "Баланс аккаунта, расход по дням и состояние API-ключа. Данные читаются с CometAPI по ключу плагина.",
    actions,
    children: body,
  })
}

function page(ctx) {
  const ui = ctx.ui
  const call = (method, input) => ctx.client.rpc(RPC)[method](input)

  const [models, setModels] = createSignal([])
  const [loadError, setLoadError] = createSignal("")
  const [status, setStatus] = createSignal("")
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

  const [credentials, setCredentials] = createSignal(null)
  const [apiKeyInput, setApiKeyInput] = createSignal("")
  const [accessTokenInput, setAccessTokenInput] = createSignal("")
  const [apiKeyBusy, setApiKeyBusy] = createSignal(false)
  const [accessTokenBusy, setAccessTokenBusy] = createSignal(false)
  const [credentialsStatus, setCredentialsStatus] = createSignal("")

  const [catalog, setCatalog] = createSignal([])
  const [catalogAt, setCatalogAt] = createSignal("")
  const [catalogError, setCatalogError] = createSignal("")
  const [catalogLoading, setCatalogLoading] = createSignal(false)
  const [catalogQuery, setCatalogQuery] = createSignal("")
  const [catalogKind, setCatalogKind] = createSignal("all")
  const [catalogFamilyFilter, setCatalogFamilyFilter] = createSignal("all")
  const [catalogVisible, setCatalogVisible] = createSignal(40)
  const [catalogStatus, setCatalogStatus] = createSignal("")
  const [addingCatalog, setAddingCatalog] = createSignal("")

  const loadCredentials = async (attempt = 0) => {
    try {
      setCredentials(await call("credentials", {}))
    } catch (error) {
      if (attempt < 8 && /unavailable/i.test(message(error))) {
        setTimeout(() => void loadCredentials(attempt + 1), 700)
        return
      }
      setCredentialsStatus("Не удалось получить состояние ключей: " + message(error))
    }
  }
  void loadCredentials()

  const credentialText = (info) => {
    if (!info) return "Проверяю…"
    if (!info.set) return "Не задан"
    const source =
      info.source === "env"
        ? "из переменной окружения"
        : info.source === "file"
          ? "сохранён в плагине"
          : info.source === "options"
            ? "из опций плагина"
            : info.source
    return "Задан: " + info.hint + " · " + source
  }

  const saveCredential = async (field) => {
    const isKey = field === "apiKey"
    const value = (isKey ? apiKeyInput() : accessTokenInput()).trim()
    if (!value) {
      setCredentialsStatus(isKey ? "Введите API-ключ" : "Введите access token")
      return
    }
    if (isKey ? apiKeyBusy() : accessTokenBusy()) return
    if (isKey) setApiKeyBusy(true)
    else setAccessTokenBusy(true)
    setCredentialsStatus("Сохраняю…")
    try {
      const info = await call("setCredentials", isKey ? { apiKey: value } : { accessToken: value })
      setCredentials(info)
      if (isKey) {
        setApiKeyInput("")
        await loadProvider()
      } else {
        setAccessTokenInput("")
      }
      setCredentialsStatus(isKey ? "API-ключ сохранён. Провайдер перезагружен." : "Access token сохранён.")
    } catch (error) {
      setCredentialsStatus("Ошибка: " + message(error))
    } finally {
      if (isKey) setApiKeyBusy(false)
      else setAccessTokenBusy(false)
    }
  }

  const clearCredential = async (field) => {
    const isKey = field === "apiKey"
    if (isKey ? apiKeyBusy() : accessTokenBusy()) return
    if (isKey) setApiKeyBusy(true)
    else setAccessTokenBusy(true)
    setCredentialsStatus("Удаляю…")
    try {
      const info = await call("setCredentials", isKey ? { clearApiKey: true } : { clearAccessToken: true })
      setCredentials(info)
      if (isKey) await loadProvider()
      setCredentialsStatus(isKey ? "Сохранённый API-ключ удалён." : "Сохранённый access token удалён.")
    } catch (error) {
      setCredentialsStatus("Ошибка: " + message(error))
    } finally {
      if (isKey) setApiKeyBusy(false)
      else setAccessTokenBusy(false)
    }
  }

  const credentialControl = (field) => {
    const isKey = field === "apiKey"
    const box = element("div", "display:flex;align-items:center;gap:8px;width:100%;min-width:0")
    const input = createComponent(ui.TextInput, {
      type: "password",
      label: isKey ? "API-ключ" : "Access token",
      placeholder: isKey ? "sk-..." : "access token",
      get value() {
        return isKey ? apiKeyInput() : accessTokenInput()
      },
      onInput: (value) => (isKey ? setApiKeyInput(value) : setAccessTokenInput(value)),
      onSubmit: () => void saveCredential(field),
    })
    // TextInput is 280px and flex:none by default; let it shrink so the actions
    // stay inside the settings row instead of overflowing its right edge.
    input.style.width = "auto"
    input.style.flex = "1 1 auto"
    input.style.minWidth = "0"
    box.appendChild(input)
    box.appendChild(
      createComponent(ui.Button, {
        size: "small",
        get busy() {
          return isKey ? apiKeyBusy() : accessTokenBusy()
        },
        onClick: () => void saveCredential(field),
        children: "Сохранить",
      }),
    )
    box.appendChild(
      createComponent(ui.IconButton, {
        icon: "trash",
        label: isKey ? "Удалить сохранённый API-ключ" : "Удалить сохранённый access token",
        size: "small",
        get disabled() {
          const info = credentials()
          const current = info && (isKey ? info.apiKey : info.accessToken)
          return !current || current.source !== "file"
        },
        onClick: () => void clearCredential(field),
      }),
    )
    return box
  }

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

  const openEditModel = (item) => {
    const isText = (item.kind || "text") === "text"
    const available = Array.isArray(item.availableLevels) ? item.availableLevels : []
    const [editName, setEditName] = createSignal(item.name || "")
    const [editContext, setEditContext] = createSignal(typeof item.context === "number" ? String(item.context) : "")
    const [editOutput, setEditOutput] = createSignal(typeof item.output === "number" ? String(item.output) : "")
    const [editLevels, setEditLevels] = createSignal(
      Array.isArray(item.levels) ? item.levels.filter((level) => available.includes(level)) : available,
    )
    const [editBusy, setEditBusy] = createSignal(false)
    const [editError, setEditError] = createSignal("")

    ctx.dialogs.open((dialog) => {
      const fields = element("div", "display:flex;flex-direction:column;gap:12px")
      const addField = (label, placeholder, get, set) => {
        const field = element("div", "display:flex;flex-direction:column;gap:6px")
        field.appendChild(element("div", "font-size:12px;opacity:.65", label))
        const input = createComponent(ui.TextInput, {
          label,
          placeholder,
          get value() {
            return get()
          },
          onInput: (value) => set(value),
          onSubmit: () => void save(),
        })
        input.style.width = "100%"
        field.appendChild(input)
        fields.appendChild(field)
      }
      addField("Название", "необязательно", editName, setEditName)
      if (isText) {
        if (available.length > 0) {
          const levelField = element("div", "display:flex;flex-direction:column;gap:6px")
          levelField.appendChild(element("div", "font-size:12px;opacity:.65", "Уровни усилий"))
          const row = element("div", "display:flex;flex-wrap:wrap;gap:6px")
          for (const level of available) {
            row.appendChild(
              createComponent(ui.Button, {
                size: "small",
                get variant() {
                  return editLevels().includes(level) ? "contrast" : "ghost"
                },
                onClick: () => {
                  const current = editLevels()
                  setEditLevels(
                    current.includes(level) ? current.filter((value) => value !== level) : [...current, level],
                  )
                },
                children: levelLabel(level),
              }),
            )
          }
          levelField.appendChild(row)
          levelField.appendChild(
            element(
              "div",
              "font-size:11.5px;opacity:.5",
              "Отметьте уровни, которые модель должна предлагать в списке выбора. Пусто — уровней не будет.",
            ),
          )
          fields.appendChild(levelField)
        }
        addField("Контекст, токенов", "например 200000", editContext, setEditContext)
        addField("Выход, токенов", "например 32000", editOutput, setEditOutput)
      } else {
        fields.appendChild(
          element("div", "font-size:12px;opacity:.65", "Для этого типа контекст и выход не используются."),
        )
      }
      const errorNode = element("div", "display:none;font-size:12px;color:var(--v2-state-fg-danger)")
      createEffect(() => {
        const text = editError()
        errorNode.textContent = text
        errorNode.style.display = text ? "block" : "none"
      })
      fields.appendChild(errorNode)

      const save = async () => {
        if (editBusy()) return
        let contextValue
        let outputValue
        if (isText) {
          if (editContext().trim() !== "") {
            contextValue = toNumber(editContext())
            if (contextValue === undefined) {
              setEditError("Контекст должен быть числом.")
              return
            }
          }
          if (editOutput().trim() !== "") {
            outputValue = toNumber(editOutput())
            if (outputValue === undefined) {
              setEditError("Выход должен быть числом.")
              return
            }
          }
        }
        setEditBusy(true)
        setEditError("")
        try {
          await call("set", {
            id: item.id,
            provider: item.provider,
            kind: item.kind || "text",
            name: editName().trim() || undefined,
            context: contextValue,
            output: outputValue,
            levels: isText && available.length > 0 ? editLevels() : undefined,
            clearContext: isText && editContext().trim() === "",
            clearOutput: isText && editOutput().trim() === "",
          })
          await refresh()
          setStatus("Изменена: " + item.id)
          dialog.close()
        } catch (error) {
          setEditError("Ошибка: " + message(error))
        } finally {
          setEditBusy(false)
        }
      }

      const footer = element("div", "display:flex;justify-content:flex-end;gap:8px")
      footer.appendChild(
        createComponent(ui.Button, { variant: "ghost", onClick: () => dialog.close(), children: "Отмена" }),
      )
      footer.appendChild(
        createComponent(ui.Button, {
          variant: "contrast",
          get busy() {
            return editBusy()
          },
          onClick: () => void save(),
          children: "Сохранить",
        }),
      )

      return createComponent(ui.Dialog, {
        title: "Изменить " + item.id,
        description: item.provider + " · " + (KIND_LABELS[item.kind || "text"] || "текст"),
        children: fields,
        footer,
        size: "normal",
      })
    })
  }

  const loadCatalog = async (force = false, attempt = 0) => {
    if (catalogLoading()) return
    setCatalogLoading(true)
    setCatalogError("")
    try {
      const result = await call("catalog", { refresh: force })
      setCatalog(Array.isArray(result && result.models) ? result.models : [])
      setCatalogAt((result && result.fetchedAt) || "")
      setCatalogVisible(40)
    } catch (error) {
      if (attempt < 8 && /unavailable/i.test(message(error))) {
        setTimeout(() => void loadCatalog(force, attempt + 1), 700)
        return
      }
      setCatalogError(message(error))
    } finally {
      setCatalogLoading(false)
    }
  }
  void loadCatalog()

  const catalogMatches = () => {
    const query = catalogQuery().trim().toLowerCase()
    const kind = catalogKind()
    const family = catalogFamilyFilter()
    return catalog().filter((item) => {
      if (kind !== "all" && item.kind !== kind) return false
      const itemFamily = item.provider || "Другое"
      if (family !== "all" && itemFamily !== family) return false
      if (!query) return true
      const haystack = [item.id, item.name, item.provider, item.description, ...(item.features || [])]
        .join(" ")
        .toLowerCase()
      return haystack.includes(query)
    })
  }

  const addCatalogModel = async (item) => {
    if (addingCatalog()) return
    setAddingCatalog(item.id)
    setCatalogStatus("Добавляю " + item.id + "…")
    try {
      await call("set", {
        id: item.id,
        provider: item.route || "cometapi",
        kind: item.kind,
        modelID: item.id,
        name: item.name || item.id,
        context: item.kind === "text" && item.context > 0 ? item.context : undefined,
        output: item.kind === "text" && item.output > 0 ? item.output : undefined,
      })
      await refresh()
      setCatalogStatus("Добавлена: " + item.id)
    } catch (error) {
      setCatalogStatus("Ошибка: " + message(error))
    } finally {
      setAddingCatalog("")
    }
  }

  const savedRows = element("div")
  createEffect(() => {
    const items = models()
    savedRows.textContent = ""
    if (items.length === 0) {
      savedRows.appendChild(
        element(
          "div",
          "padding:14px 16px;font-size:12.5px;opacity:.6",
          "Пока пусто. Добавьте модель из каталога выше.",
        ),
      )
      return
    }
    for (const item of items) {
      const bits = [item.provider + "/" + item.id]
      const itemKind = item.kind || "text"
      if (itemKind !== "text") {
        bits.push(KIND_LABELS[itemKind] || itemKind)
      } else {
        bits.push("контекст " + tokens(item.context))
        bits.push("выход " + tokens(item.output))
        const levels = Array.isArray(item.levels) ? item.levels : []
        bits.push(levels.length ? "уровни " + levels.map(levelLabel).join("/") : "уровни выключены")
      }
      const actions = element("div", "display:flex;align-items:center;gap:8px")
      actions.appendChild(
        createComponent(ui.Button, {
          size: "small",
          variant: "neutral",
          onClick: () => openEditModel(item),
          children: "Изменить",
        }),
      )
      actions.appendChild(
        createComponent(ui.Button, {
          size: "small",
          variant: "danger",
          onClick: () => void removeItem(item),
          children: "Удалить",
        }),
      )
      savedRows.appendChild(
        createComponent(ui.SettingsRow, {
          id: "cometapi-saved-" + item.provider + "-" + item.id,
          title: item.name || item.id,
          description: bits.join(" · "),
          children: actions,
        }),
      )
    }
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

  // Only take part in the section's flex layout when there is something to say,
  // so an empty footer does not add extra space between sections.
  const savedFooter = element("div", "display:none;font-size:12px;opacity:.75")
  createEffect(() => {
    const text = loadError() || status()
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

  const catalogSearch = createComponent(ui.TextInput, {
    type: "search",
    label: "Поиск моделей CometAPI",
    placeholder: "ID, название или провайдер",
    get value() {
      return catalogQuery()
    },
    onInput: (value) => {
      setCatalogQuery(value)
      setCatalogVisible(40)
    },
  })
  catalogSearch.style.width = "auto"
  catalogSearch.style.flex = "1 1 auto"
  catalogSearch.style.minWidth = "0"

  const catalogRefresh = createComponent(ui.Button, {
    size: "small",
    variant: "neutral",
    icon: "refresh",
    get busy() {
      return catalogLoading()
    },
    onClick: () => void loadCatalog(true),
    children: "Обновить",
  })

  const catalogSearchRow = element("div", "display:flex;align-items:center;gap:8px")
  catalogSearchRow.appendChild(catalogSearch)
  catalogSearchRow.appendChild(catalogRefresh)

  const catalogPanel = element(
    "div",
    "display:flex;flex-direction:column;gap:10px;padding:14px;border:1px solid var(--v2-border-border-strong);border-radius:10px;background:var(--v2-background-bg-layer-02)",
  )
  catalogPanel.appendChild(
    element(
      "div",
      "font-size:12px;opacity:.65;line-height:1.45",
      "Публичный каталог CometAPI. Найдите модель, выберите семейство и тип, затем добавьте её в OpenCode.",
    ),
  )
  catalogPanel.appendChild(catalogSearchRow)

  const catalogCount = element("div", "font-size:12px;opacity:.65")
  createEffect(() => {
    const total = catalog().length
    const shown = catalogMatches().length
    const time = catalogAt()
      ? " · обновлено " + new Date(catalogAt()).toLocaleTimeString("ru-RU", { hour: "2-digit", minute: "2-digit" })
      : ""
    catalogCount.textContent = total > 0 ? "Найдено " + shown + " из " + total + " моделей" + time : ""
  })
  catalogPanel.appendChild(catalogCount)

  const chip = (label, active, onClick) =>
    createComponent(ui.Button, {
      size: "small",
      variant: active ? "contrast" : "ghost",
      onClick,
      children: label,
    })

  const catalogTypeBar = element("div", "display:flex;flex-wrap:wrap;gap:6px;align-items:center")
  createEffect(() => {
    catalogTypeBar.textContent = ""
    catalogTypeBar.appendChild(element("span", "font-size:12px;opacity:.55;margin-right:2px", "Тип"))
    for (const option of TYPE_CHIPS) {
      catalogTypeBar.appendChild(
        chip(option.label, catalogKind() === option.value, () => {
          setCatalogKind(option.value)
          setCatalogVisible(40)
        }),
      )
    }
  })
  catalogPanel.appendChild(catalogTypeBar)

  const catalogFamilyBar = element("div", "display:flex;flex-wrap:wrap;gap:6px;align-items:center")
  createEffect(() => {
    catalogFamilyBar.textContent = ""
    catalogFamilyBar.appendChild(element("span", "font-size:12px;opacity:.55;margin-right:2px", "Семейство"))
    const groups = new Map()
    for (const item of catalog()) {
      const key = item.provider || "Другое"
      groups.set(key, (groups.get(key) || 0) + 1)
    }
    const options = [...groups.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0], "ru"))
    catalogFamilyBar.appendChild(
      chip("Все " + catalog().length, catalogFamilyFilter() === "all", () => {
        setCatalogFamilyFilter("all")
        setCatalogVisible(40)
      }),
    )
    for (const [name, count] of options) {
      catalogFamilyBar.appendChild(
        chip(name + " " + count, catalogFamilyFilter() === name, () => {
          setCatalogFamilyFilter(name)
          setCatalogVisible(40)
        }),
      )
    }
  })
  catalogPanel.appendChild(catalogFamilyBar)


  const catalogList = element("div", "display:flex;flex-direction:column;max-height:440px;overflow:auto;padding-right:4px")
  createEffect(() => {
    const items = catalog()
    const matches = catalogMatches()
    const visible = catalogVisible()
    const loading = catalogLoading()
    const failure = catalogError()
    catalogList.textContent = ""
    if (loading && items.length === 0) {
      catalogList.appendChild(
        element("div", "padding:14px 0;font-size:12.5px;opacity:.65", "Загружаю каталог CometAPI…"),
      )
      return
    }
    if (failure && items.length === 0) {
      catalogList.appendChild(
        element(
          "div",
          "padding:14px 0;font-size:12.5px;color:var(--v2-state-fg-danger)",
          "Не удалось загрузить каталог: " + failure,
        ),
      )
      return
    }
    if (matches.length === 0) {
      catalogList.appendChild(element("div", "padding:14px 0;font-size:12.5px;opacity:.6", "Ничего не найдено."))
      return
    }
    for (const item of matches.slice(0, visible)) {
      const rowEl = element(
        "div",
        "display:flex;align-items:center;gap:12px;padding:12px;margin-bottom:6px;border:1px solid var(--v2-border-border-muted);border-radius:8px;background:var(--v2-background-bg-layer-01)",
      )
      rowEl.onmouseenter = () => {
        rowEl.style.background = "var(--v2-background-bg-layer-03)"
        rowEl.style.borderColor = "var(--v2-border-border-strong)"
      }
      rowEl.onmouseleave = () => {
        rowEl.style.background = "var(--v2-background-bg-layer-01)"
        rowEl.style.borderColor = "var(--v2-border-border-muted)"
      }
      const copy = element("div", "flex:1;min-width:0;display:flex;flex-direction:column;gap:2px")
      const nameLine = element("div", "display:flex;align-items:center;gap:6px;min-width:0")
      const family = item.provider || "Другое"
      const colors = providerColor(family)
      const familyBadge = element(
        "span",
        "flex:none;font-size:10.5px;font-weight:600;line-height:18px;padding:0 7px;border-radius:999px;background:" +
          colors.background +
          ";color:" +
          colors.color,
        family,
      )
      const kindBadge = element(
        "span",
        "flex:none;font-size:10.5px;line-height:18px;padding:0 7px;border-radius:999px;background:var(--v2-background-bg-layer-03);color:var(--v2-text-text-muted)",
        KIND_LABELS[item.kind] || item.kind,
      )
      const nameText = element(
        "span",
        "font-size:13px;font-weight:530;white-space:nowrap;overflow:hidden;text-overflow:ellipsis",
        item.name || item.id,
      )
      if (item.description) nameText.title = item.description
      nameLine.appendChild(familyBadge)
      nameLine.appendChild(kindBadge)
      nameLine.appendChild(nameText)
      const metaBits = [item.provider]
      if (item.pricing) metaBits.push(item.pricing)
      const meta = element("div", "font-size:12px;opacity:.62;white-space:nowrap;overflow:hidden;text-overflow:ellipsis")
      meta.textContent = metaBits.filter(Boolean).join(" · ")
      const idBits = [item.id]
      if (item.kind === "text" && item.context > 0) idBits.push("контекст " + tokens(item.context))
      if (item.kind === "text" && item.output > 0) idBits.push("выход " + tokens(item.output))
      const idLine = element(
        "div",
        "font-size:11.5px;opacity:.45;white-space:nowrap;overflow:hidden;text-overflow:ellipsis",
        idBits.join(" · "),
      )
      copy.appendChild(nameLine)
      copy.appendChild(meta)
      copy.appendChild(idLine)
      rowEl.appendChild(copy)
      const added = models().some((model) => model.id === item.id || model.modelID === item.id)
      rowEl.appendChild(
        createComponent(ui.Button, {
          size: "small",
          variant: added ? "ghost" : "neutral",
          get disabled() {
            return added || Boolean(addingCatalog())
          },
          get busy() {
            return addingCatalog() === item.id
          },
          onClick: () => void addCatalogModel(item),
          children: added ? "Добавлена" : "Добавить",
        }),
      )
      catalogList.appendChild(rowEl)
    }
    if (matches.length > visible) {
      const more = element("div", "padding-top:4px")
      more.appendChild(
        createComponent(ui.Button, {
          size: "small",
          variant: "ghost",
          onClick: () => setCatalogVisible(visible + 40),
          children: "Показать ещё (" + (matches.length - visible) + ")",
        }),
      )
      catalogList.appendChild(more)
    }
  })
  catalogPanel.appendChild(catalogList)

  const catalogFooter = element("div", "display:flex;flex-direction:column;gap:4px;font-size:12px;opacity:.65;padding-top:6px")
  createEffect(() => {
    const total = catalog().length
    catalogFooter.textContent = ""
    if (catalogError() && total > 0) {
      catalogFooter.appendChild(
        element("div", "color:var(--v2-state-fg-warning)", "Не удалось обновить: " + catalogError()),
      )
    }
    if (catalogStatus()) catalogFooter.appendChild(element("div", "", catalogStatus()))
  })

  const catalogBox = element("div", "padding-block:14px")
  catalogBox.appendChild(catalogPanel)

  const catalogSection = createComponent(ui.SettingsSection, {
    title: "Каталог CometAPI",
    children: catalogBox,
    footer: catalogFooter,
  })

  const credentialsStatusNode = element("div", "display:none;font-size:12px;opacity:.75;padding-top:6px")
  createEffect(() => {
    const text = credentialsStatus()
    credentialsStatusNode.textContent = text
    credentialsStatusNode.style.display = text ? "block" : "none"
  })

  const credentialsRows = element("div")
  credentialsRows.appendChild(
    createComponent(ui.SettingsRow, {
      id: "cometapi-how-keys",
      title: "Как это работает",
      description:
        "API-ключ включает провайдера CometAPI и нужен для баланса. Access token нужен для месячной статистики и списка активных ключей.",
    }),
  )
  credentialsRows.appendChild(
    createComponent(ui.SettingsRow, {
      id: "cometapi-api-key",
      title: "API-ключ",
      get description() {
        return credentialText(credentials() && credentials().apiKey)
      },
      children: credentialControl("apiKey"),
    }),
  )
  credentialsRows.appendChild(
    createComponent(ui.SettingsRow, {
      id: "cometapi-access-token",
      title: "Access token",
      get description() {
        return credentialText(credentials() && credentials().accessToken)
      },
      children: credentialControl("accessToken"),
    }),
  )
  credentialsRows.appendChild(
    createComponent(ui.SettingsRow, {
      id: "cometapi-credentials-path",
      title: "Хранение",
      get description() {
        const info = credentials()
        return info && info.path
          ? "Файл " + info.path + " с правами 600. В opencode.json ключи не записываются."
          : "Ключи хранятся в файле плагина в каталоге OpenCode."
      },
    }),
  )
  credentialsRows.appendChild(
    createComponent(ui.SettingsRow, {
      id: "cometapi-credentials-note",
      title: "Приоритет",
      description:
        "Если провайдер cometapi задан в opencode.json, ключ оттуда имеет приоритет. Ключи из options плагина тоже важнее сохранённых.",
    }),
  )

  const credentialsSection = createComponent(ui.SettingsSection, {
    title: "Ключи CometAPI",
    children: credentialsRows,
    footer: credentialsStatusNode,
  })

  const body = element("div", "display:flex;flex-direction:column;gap:32px")
  body.appendChild(credentialsSection)
  body.appendChild(providerSection)
  body.appendChild(catalogSection)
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
        id: "catalog",
        title: "Каталог моделей CometAPI",
        description: "Список доступных моделей с добавлением в один клик",
        keywords: "cometapi каталог модели список image video audio добавить",
      },
      {
        id: "saved",
        title: "Сохранённые модели CometAPI",
        description: "Список добавленных моделей, лимиты, изменение и удаление",
        keywords: "cometapi список модели удалить изменить контекст токены",
      },
    ],
    render: () => page(ctx),
  }))

  ctx.add(gui.SettingsPage, () => ({
    id: "cometapi-balance",
    icon: "credit-card",
    title: "CometAPI баланс",
    entries: [
      {
        id: "balance",
        title: "Баланс CometAPI",
        description: "Баланс аккаунта, расход и запросы",
        keywords: "cometapi баланс расход деньги кредиты dashboard",
      },
      {
        id: "usage",
        title: "Расход CometAPI по дням",
        description: "График за 7, 30 или 90 дней",
        keywords: "cometapi расход траты график статистика usage",
      },
      {
        id: "keys",
        title: "API-ключи CometAPI",
        description: "Расход по ключам, лимиты и срок действия",
        keywords: "cometapi ключ api key лимит срок",
      },
    ],
    render: () => balancePage(ctx),
  }))

  ctx.add(gui.Command, () => ({
    id: "balance",
    title: "CometAPI: баланс и расход",
    description: "Открыть дашборд баланса CometAPI",
    keywords: "cometapi баланс расход ключ dashboard",
    section: "navigation",
    slash: { name: "cometapi-balance" },
    run: () => ctx.layout.settings("cometapi-balance"),
  }))
}

const definition = gui.Plugin.define({ setup })

module.exports = { default: definition }
