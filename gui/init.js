// CometAPI model manager: settings pages for OpenCode Desktop.
//
// The window half only — every model lives on the server half and is reached
// through its `cometapi.model-manager` RPC contract (see rpc.ts). This half
// renders the pages, collects input and calls those methods.

const plugin = require("@opencode/plugin")
const ui = require("@opencode/ui")

/** The RPC contract the server half registers (rpc.ts). */
const RPC_ID = "cometapi.model-manager"

const KIND_LABELS = {
  text: "текст",
  image: "изображение",
  video: "видео",
  audio: "аудио",
}

const LEVEL_LABELS = {
  none: "По умолчанию",
  minimal: "Minimal",
  low: "Low",
  medium: "Medium",
  high: "High",
  xhigh: "XHigh",
  max: "Max",
}

const TYPE_CHIPS = [
  { id: "all", label: "Все" },
  { id: "text", label: "Текст" },
  { id: "image", label: "Изображения" },
  { id: "video", label: "Видео" },
  { id: "audio", label: "Аудио" },
]

const PERIODS = [7, 30, 90]

// Distinct colors for models on the balance chart, ordered by spend (largest gets the first).
const MODEL_COLORS = [
  "#55b8a8",
  "#9aa4b5",
  "#a5c8f5",
  "#b48be8",
  "#e0a36a",
  "#db8fb7",
  "#d6c56b",
  "#8bc48c",
  "#74bfd4",
  "#df8c8c",
  "#9197e6",
  "#bf9b7a",
]

const SOURCE_LABELS = {
  options: "ключ из opencode.json",
  file: "сохранён в плагине",
  env: "задан переменной окружения",
}

const levelLabel = (level) => LEVEL_LABELS[level] || level

const tokens = (value) =>
  typeof value === "number" && value > 0 ? value.toLocaleString("ru-RU") : ""

function money(value) {
  if (typeof value !== "number" || !Number.isFinite(value)) return "—"
  const abs = Math.abs(value)
  return "$" + value.toFixed(abs > 0 && abs < 0.01 ? 4 : 2)
}

const count = (value) =>
  typeof value === "number" && Number.isFinite(value) ? Math.round(value).toLocaleString("ru-RU") : "—"

const percent = (value) =>
  typeof value === "number" && Number.isFinite(value) ? value.toFixed(1) + "%" : "—"

function dayLabel(value) {
  // Date parsing and locale formatting are not dependable in the GUI host.
  const text = String(value)
  const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(text)
  return match ? match[3] + "." + match[2] : text
}

function timeLabel(value) {
  const text = String(value)
  const date = new Date(text)
  if (!Number.isNaN(date.getTime())) {
    try {
      return date.toLocaleTimeString("ru-RU", { hour: "2-digit", minute: "2-digit" })
    } catch {
      // fall through to the plain timestamp
    }
  }
  const match = /T(\d{2}):(\d{2})/.exec(text)
  return match ? match[1] + ":" + match[2] + " UTC" : ""
}

const toNumber = (text) => {
  const clean = String(text || "").trim()
  if (clean === "") return undefined
  const value = Number(clean.replace(/[\s_,]/g, ""))
  return Number.isFinite(value) && value > 0 ? Math.floor(value) : undefined
}

const errText = (error) => (error && error.message) || String(error)

module.exports = plugin.defineWindow((ctx) => {
  const Server = ctx.GetService("Server")
  const Dialog = ctx.GetService("Dialog")
  const Toast = ctx.GetService("Toast")
  const Layout = ctx.GetService("Layout")
  const Audio = ctx.GetService("Audio")
  const Images = ctx.GetService("Images")
  const Workspace = ctx.GetService("Workspace")

  const changed = ctx.CreateSignal()
  const search = ctx.CreateEditor("")
  search.Changed.Connect(() => fire())

  /** Bumped on every state change; memo versions include it, so pages rebuild. */
  let revision = 0
  const fire = () => {
    revision += 1
    changed.Fire()
  }

  // Editor.Version() changes on focus too: a memo that serves a field must carry it, or a press
  // rebuilds the same unfocused node and the field never takes the keyboard.
  const fieldVersion = (...editors) => editors.map((editor) => editor.Version()).join("|")

  const state = {
    models: null,
    modelsError: "",
    catalog: null,
    catalogAt: "",
    catalogError: "",
    catalogBusy: false,
    catalogVisible: 40,
    adding: "",
    kindFilter: "all",
    familyFilter: "all",
    provider: null,
    credentials: null,
    update: null,
    updateBusy: false,
    balance: null,
    balanceError: "",
    balanceDays: 30,
    balanceHover: null,
    balanceColor: null,
    balanceBusy: false,
  }

  /** The open edit dialog's editors and picked levels, if any. */
  let edit = null

  async function rpc(method, input) {
    const response = await Server.RpcAsync(RPC_ID, method, input || {})
    if (!response.ok) throw new Error(response.error || response.text || `HTTP ${response.status}`)
    // The HTTP body wraps the method's output as { output }, while the host may hand it over as is.
    const body = response.json
    return body && typeof body === "object" && "output" in body ? body.output : body
  }

  // A dead RPC or an unreachable CometAPI right after startup is worth retrying.
  const retryable = (error) =>
    /unavailable|not connected|offline|failed to fetch|rpc call failed|нет связи/i.test(errText(error))

  /** The server may still be starting when the window opens. */
  async function withRetry(run, attempts = 8) {
    for (let attempt = 0; ; attempt += 1) {
      try {
        return await run()
      } catch (error) {
        if (attempt >= attempts || !retryable(error)) throw error
        await new Promise((resolve) => setTimeout(resolve, 700))
      }
    }
  }

  // Loading ------------------------------------------------------------------

  async function loadModels() {
    try {
      const out = await withRetry(() => rpc("list"))
      state.models = Array.isArray(out.models) ? out.models : []
      state.modelsError = ""
    } catch (error) {
      state.modelsError = errText(error)
    }
    fire()
  }

  async function loadCatalog(refresh) {
    if (state.catalogBusy) return
    state.catalogBusy = true
    state.catalogError = ""
    fire()
    try {
      const out = await withRetry(() => rpc("catalog", { refresh: Boolean(refresh) }))
      state.catalog = Array.isArray(out.models) ? out.models : []
      state.catalogAt = out.fetchedAt || ""
    } catch (error) {
      state.catalogError = errText(error)
    }
    state.catalogBusy = false
    fire()
  }

  async function loadProvider() {
    try {
      state.provider = await rpc("provider")
    } catch {
      state.provider = null
    }
    fire()
  }

  async function loadCredentials() {
    try {
      state.credentials = await rpc("credentials")
    } catch {
      state.credentials = null
    }
    fire()
  }

  async function loadBalance(days) {
    state.balanceDays = Number(days) || 30
    state.balanceHover = null
    state.balanceColor = null
    state.balanceBusy = true
    state.balanceError = ""
    fire()
    try {
      state.balance = await withRetry(() => rpc("balance", { days: state.balanceDays }))
    } catch (error) {
      state.balanceError = errText(error)
    }
    state.balanceBusy = false
    fire()
  }

  async function checkUpdate() {
    if (state.updateBusy) return
    state.updateBusy = true
    fire()
    try {
      state.update = await rpc("update")
      if (state.update && state.update.available) {
        Toast.Info("Доступно обновление", `opencode-cometapi-models ${state.update.latest}`)
      } else {
        Toast.Success("Обновлений нет", "Установлена последняя версия")
      }
    } catch (error) {
      Toast.Error("Не удалось проверить", errText(error))
    }
    state.updateBusy = false
    fire()
  }

  // Model actions ------------------------------------------------------------

  async function addModel(item) {
    if (state.adding) return
    state.adding = item.id
    fire()
    try {
      await rpc("set", {
        id: item.id,
        provider: item.route || "cometapi",
        kind: item.kind,
        modelID: item.id,
        name: item.name || item.id,
        context: item.kind === "text" && item.context > 0 ? item.context : undefined,
        output: item.kind === "text" && item.output > 0 ? item.output : undefined,
      })
      Toast.Success("Модель добавлена", item.id + " уже в списке /models")
      await loadModels()
    } catch (error) {
      Toast.Error("Не удалось добавить", errText(error))
      state.adding = ""
      fire()
      return
    }
    state.adding = ""
    fire()
  }

  async function removeModel(item) {
    const ok = await Dialog.ConfirmAsync({
      title: "Удалить модель?",
      body: item.provider + "/" + item.id + " пропадёт из выбора моделей.",
      confirmLabel: "Удалить",
      cancelLabel: "Отмена",
      destructive: true,
    })
    if (!ok) return
    try {
      await rpc("remove", { id: item.id, provider: item.provider })
      Toast.Success("Модель удалена", item.id)
      await loadModels()
    } catch (error) {
      Toast.Error("Не удалось удалить", errText(error))
    }
  }

  function openEdit(item) {
    const isText = (item.kind || "text") === "text"
    const available = Array.isArray(item.availableLevels) ? item.availableLevels : []
    const picked = Array.isArray(item.levels) ? item.levels : available
    edit = {
      provider: item.provider,
      id: item.id,
      kind: item.kind || "text",
      isText,
      available,
      levels: available.filter((level) => picked.includes(level)),
      name: ctx.CreateEditor(item.name || ""),
      context: ctx.CreateEditor(typeof item.context === "number" && item.context > 0 ? String(item.context) : ""),
      output: ctx.CreateEditor(typeof item.output === "number" && item.output > 0 ? String(item.output) : ""),
      busy: false,
      error: "",
    }
    Dialog.Open("edit")
  }

  async function saveEdit() {
    const current = edit
    if (!current || current.busy) return
    current.busy = true
    current.error = ""
    fire()
    try {
      const input = {
        id: current.id,
        provider: current.provider,
        kind: current.kind,
        name: current.name.Text().trim() || undefined,
      }
      if (current.isText) {
        const context = toNumber(current.context.Text())
        const output = toNumber(current.output.Text())
        input.context = context
        input.output = output
        input.clearContext = context === undefined
        input.clearOutput = output === undefined
        if (current.available.length > 0) {
          input.levels = current.available.filter((level) => current.levels.includes(level))
        }
      }
      await rpc("set", input)
      Dialog.Close()
      edit = null
      Toast.Success("Сохранено", current.id)
      await loadModels()
    } catch (error) {
      if (edit === current) {
        current.error = errText(error)
        current.busy = false
      }
      fire()
    }
  }

  async function setSecret(field, value) {
    try {
      state.credentials = await rpc("setCredentials", { [field]: value })
      Toast.Success(field === "apiKey" ? "API-ключ сохранён" : "Токен доступа сохранён")
      await loadProvider()
    } catch (error) {
      Toast.Error("Не удалось сохранить", errText(error))
    }
    fire()
  }

  async function enterSecret(field) {
    const isKey = field === "apiKey"
    const value = await Dialog.PromptAsync({
      title: isKey ? "API-ключ CometAPI" : "Токен доступа CometAPI",
      body: isKey
        ? "Ключ из консоли CometAPI. Сохраняется локально, как и список моделей."
        : "Токен доступа из консоли CometAPI. Нужен только для списка ключей и статистики в дашборде.",
      placeholder: isKey ? "вставьте ключ" : "вставьте токен",
      confirmLabel: "Сохранить",
      cancelLabel: "Отмена",
      secret: true,
    })
    if (value == null) return
    if (!value.trim()) {
      Toast.Error(isKey ? "Ключ пустой" : "Токен пустой", "Ничего не сохранено")
      return
    }
    await setSecret(field, value)
  }

  async function clearSecret(field) {
    const isKey = field === "apiKey"
    const ok = await Dialog.ConfirmAsync({
      title: isKey ? "Удалить сохранённый API-ключ?" : "Удалить сохранённый access token?",
      body: "Сохранится пустое значение; переменная окружения, если она задана, продолжит работать.",
      confirmLabel: "Удалить",
      cancelLabel: "Отмена",
      destructive: true,
    })
    if (!ok) return
    try {
      state.credentials = await rpc("setCredentials", isKey ? { clearApiKey: true } : { clearAccessToken: true })
      Toast.Success(isKey ? "API-ключ удалён" : "Токен доступа удалён")
      await loadProvider()
    } catch (error) {
      Toast.Error("Не удалось удалить", errText(error))
    }
    fire()
  }

  // Descriptions -------------------------------------------------------------

  function providerLine() {
    if (!state.provider) return "Состояние неизвестно"
    return state.provider.message || "Провайдер зарегистрирован"
  }

  const providerBadge = () => {
    const info = state.provider
    if (info && info.registered && info.hasKey) return ui.badge({ key: "provider-ready", text: "готово", variant: "success", icon: "check" })
    if (info && info.registered) return ui.badge({ key: "provider-nokey", text: "нет ключа", variant: "warning" })
    if (info) return ui.badge({ key: "provider-unregistered", text: "не в opencode.json", variant: "neutral" })
    return ui.badge({ key: "provider-unknown", text: "неизвестно", variant: "neutral" })
  }

  function secretLine(status, missing) {
    if (!status || !status.set) return missing
    const bits = [SOURCE_LABELS[status.source] || status.source]
    if (status.hint) bits.push(status.hint)
    return bits.join(" · ")
  }

  function updateLine() {
    const info = state.update
    if (!info) return "Проверка не запускалась"
    const bits = [`установлена ${info.version || "?"}`]
    if (info.available) bits.push(`доступна ${info.latest}`)
    else if (info.latest) bits.push(`последняя ${info.latest}`)
    return bits.join(" · ")
  }

  function catalogStatusLine() {
    if (state.catalogBusy) return "Загружаю каталог…"
    if (state.catalogError) return "Каталог не загрузился"
    if (state.catalog) {
      const at = state.catalogAt ? " · обновлён " + timeLabel(state.catalogAt) : ""
      return "Каталог: " + state.catalog.length + " моделей" + at
    }
    return "Каталог ещё не загружен"
  }

  // Catalog helpers ----------------------------------------------------------

  function catalogMatches() {
    const query = search.Text().trim().toLowerCase()
    return (state.catalog || []).filter((item) => {
      if (state.kindFilter !== "all" && item.kind !== state.kindFilter) return false
      const family = item.provider || "Другое"
      if (state.familyFilter !== "all" && family !== state.familyFilter) return false
      if (!query) return true
      const haystack = [item.id, item.name, item.provider, item.description, ...(item.features || [])]
        .join(" ")
        .toLowerCase()
      return haystack.includes(query)
    })
  }

  function familyOptions() {
    const groups = new Map()
    for (const item of state.catalog || []) {
      const key = item.provider || "Другое"
      groups.set(key, (groups.get(key) || 0) + 1)
    }
    const list = [...groups.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0], "ru"))
    return [["all", (state.catalog || []).length], ...list]
  }

  // The models page ----------------------------------------------------------

  const modelsPage = (view) =>
    view.Memo(`cometapi-models:${revision}`, `${revision}|${fieldVersion(search)}`, () => {
      const parts = []
      parts.push(
        ui.row({ gap: 10, align: "center", w: "full" }, [
          ui.col({ gap: 2, grow: 1 }, [
            ui.text("CometAPI модели", { size: 16, weight: "semibold" }),
            ui.text(catalogStatusLine(), { size: 12, color: "text-weak", truncate: true }),
          ]),
          ui.button({
            key: "refresh-all",
            text: "Обновить",
            icon: "refresh",
            size: "small",
            variant: "neutral",
            disabled: state.catalogBusy,
            onPress: view.Handler(() => {
              void loadCatalog(true)
              void loadModels()
              void loadProvider()
              void loadCredentials()
            }),
          }),
        ]),
      )
      parts.push(keysSection(view))
      parts.push(savedSection(view))
      parts.push(catalogSection(view))
      return ui.col({ gap: 16, w: "full" }, parts)
    })

  const keysSection = (view) => {
    const cred = state.credentials || {}
    const rows = []
    rows.push(
      ui.settingsRow({ id: "provider", title: "Провайдер CometAPI", description: providerLine() }, [
        providerBadge(),
      ]),
    )
    rows.push(
      ui.settingsRow(
        {
          id: "api-key",
          title: "API-ключ",
          description: secretLine(cred.apiKey, "Не задан — модели не ответят"),
        },
        secretButtons(view, "apiKey", cred.apiKey),
      ),
    )
    rows.push(
      ui.settingsRow(
        {
          id: "access-token",
          title: "Токен доступа CometAPI",
          description: secretLine(cred.accessToken, "Не задан — список ключей берётся из API"),
        },
        secretButtons(view, "accessToken", cred.accessToken),
      ),
    )
    rows.push(
      ui.settingsRow({ id: "version", title: "Плагин", description: updateLine() }, [
        ui.button({
          key: "version-check",
          text: state.updateBusy ? "Проверяю…" : "Проверить",
          size: "small",
          variant: "neutral",
          disabled: state.updateBusy,
          onPress: view.Handler(() => void checkUpdate()),
        }),
      ]),
    )
    return ui.settingsList({ title: "Провайдер и ключи" }, rows)
  }

  const secretButtons = (view, field, status) => {
    const buttons = [
      ui.button({
        key: field + "-set",
        text: status && status.set ? "Заменить" : "Ввести",
        size: "small",
        variant: "neutral",
        onPress: view.Handler(() => void enterSecret(field)),
      }),
    ]
    if (status && status.set) {
      buttons.push(
        ui.button({
          key: field + "-clear",
          text: "Удалить",
          size: "small",
          variant: "ghost",
          onPress: view.Handler(() => void clearSecret(field)),
        }),
      )
    }
    return buttons
  }

  const savedSection = (view) => {
    const rows = []
    if (state.modelsError) {
      rows.push(
        ui.settingsRow({ id: "saved-error", title: "Список не загрузился", description: state.modelsError }, [
          ui.button({
            key: "saved-retry",
            text: "Повторить",
            size: "small",
            variant: "neutral",
            onPress: view.Handler(() => void loadModels()),
          }),
        ]),
      )
    } else if (!state.models) {
      rows.push(
        ui.settingsRow({ id: "saved-loading", title: "Загружаю список…", description: "Секунду" }, [
          ui.loader({ size: 16 }),
        ]),
      )
    } else if (state.models.length === 0) {
      rows.push(
        ui.settingsRow({ id: "saved-empty", title: "Пока пусто", description: "Добавьте модель из каталога ниже." }),
      )
    } else {
      for (const item of state.models) rows.push(savedRow(view, item))
    }
    return ui.settingsList({ title: "Сохранённые модели" }, rows)
  }

  const savedRow = (view, item) => {
    const kind = item.kind || "text"
    const bits = [item.provider + "/" + item.id]
    if (kind !== "text") {
      bits.push(KIND_LABELS[kind] || kind)
    } else {
      bits.push("контекст " + (item.context > 0 ? tokens(item.context) : "из провайдера"))
      bits.push("выход " + (item.output > 0 ? tokens(item.output) : "из провайдера"))
      const levels = Array.isArray(item.levels) ? item.levels : []
      bits.push(levels.length ? "уровни " + levels.map(levelLabel).join("/") : "уровни выключены")
    }
    return ui.settingsRow({ id: "saved-" + item.id, title: item.name || item.id, description: bits.join(" · ") }, [
      ui.button({
        key: "edit-" + item.id,
        text: "Изменить",
        icon: "edit",
        size: "small",
        variant: "neutral",
        onPress: view.Handler(() => openEdit(item)),
      }),
      ui.button({
        key: "remove-" + item.id,
        text: "Удалить",
        icon: "trash",
        size: "small",
        variant: "ghost",
        onPress: view.Handler(() => void removeModel(item)),
      }),
    ])
  }

  const catalogSection = (view) => {
    const parts = []
    parts.push(
      ui.row({ gap: 10, align: "center", w: "full" }, [
        ui.text("Каталог CometAPI", { size: 13, weight: "semibold", grow: 1 }),
        ui.button({
          key: "catalog-refresh",
          text: "Обновить",
          icon: "refresh",
          size: "small",
          variant: "ghost",
          disabled: state.catalogBusy,
          onPress: view.Handler(() => void loadCatalog(true)),
        }),
      ]),
    )
    parts.push(
      ui.field({
        key: "catalog-search",
        editor: search,
        placeholder: "Поиск по ID, названию, провайдеру",
        icon: "magnifying-glass",
        clearable: true,
        size: "small",
      }),
    )
    parts.push(
      ui.segmented({
        key: "kind-filter",
        items: TYPE_CHIPS,
        value: state.kindFilter,
        showLabels: true,
        onChange: view.Handler((event) => {
          state.kindFilter = event.value || "all"
          state.catalogVisible = 40
          fire()
        }),
      }),
    )
    const families = familyOptions()
    if (families.length > 1) {
      parts.push(
        ui.row(
          { gap: 6, wrap: true, w: "full" },
          families.map(([name, total]) =>
            ui.pill({
              key: "family-" + name,
              text: (name === "all" ? "Все" : name) + " " + total,
              pressed: state.familyFilter === name,
              onPress: view.Handler(() => {
                state.familyFilter = name
                state.catalogVisible = 40
                fire()
              }),
            }),
          ),
        ),
      )
    }
    if (state.catalogError && !state.catalog) {
      parts.push(
        ui.settingsList({ title: "Каталог" }, [
          ui.settingsRow({ id: "catalog-error", title: "Не удалось загрузить каталог", description: state.catalogError }, [
            ui.button({
              key: "catalog-retry",
              text: "Повторить",
              size: "small",
              variant: "neutral",
              onPress: view.Handler(() => void loadCatalog(true)),
            }),
          ]),
        ]),
      )
      return ui.col({ gap: 10, w: "full" }, parts)
    }
    if (!state.catalog) {
      parts.push(
        ui.row({ gap: 8, align: "center" }, [
          ui.loader({ size: 16 }),
          ui.text("Загружаю каталог…", { size: 12, color: "text-weak" }),
        ]),
      )
      return ui.col({ gap: 10, w: "full" }, parts)
    }
    const matches = catalogMatches()
    if (matches.length === 0) {
      parts.push(ui.text("Ничего не нашлось. Измените запрос или фильтры.", { size: 12, color: "text-weak" }))
      return ui.col({ gap: 10, w: "full" }, parts)
    }
    const visible = matches.slice(0, state.catalogVisible)
    parts.push(
      ui.settingsList(
        { title: `Модели: ${matches.length} из ${state.catalog.length}` },
        visible.map((item) => catalogRow(view, item)),
      ),
    )
    if (matches.length > state.catalogVisible) {
      parts.push(
        ui.button({
          key: "catalog-more",
          text: `Показать ещё ${Math.min(40, matches.length - state.catalogVisible)}`,
          size: "small",
          variant: "neutral",
          onPress: view.Handler(() => {
            state.catalogVisible += 40
            fire()
          }),
        }),
      )
    }
    return ui.col({ gap: 10, w: "full" }, parts)
  }

  const catalogRow = (view, item) => {
    const added = (state.models || []).some((model) => model.id === item.id || model.modelID === item.id)
    const busy = state.adding === item.id
    const kind = item.kind || "text"
    const bits = []
    if (kind !== "text") bits.push(KIND_LABELS[kind] || kind)
    bits.push(item.id)
    if (kind === "text") {
      if (item.context > 0) bits.push("контекст " + tokens(item.context))
      if (item.output > 0) bits.push("выход " + tokens(item.output))
      const levels = Array.isArray(item.availableLevels) ? item.availableLevels : []
      if (levels.length) bits.push("уровни " + levels.map(levelLabel).join("/"))
    }
    if (item.pricing) bits.push(item.pricing)
    const control = added
      ? ui.badge({ key: "added-" + item.id, text: "В списке", variant: "success", icon: "check" })
      : ui.button({
          key: "add-" + item.id,
          text: busy ? "Добавляю…" : "Добавить",
          size: "small",
          variant: "neutral",
          disabled: Boolean(state.adding),
          onPress: view.Handler(() => void addModel(item)),
        })
    return ui.settingsRow({ id: "catalog-" + item.id, title: item.name || item.id, description: bits.join(" · ") }, [control])
  }

  // The balance page ---------------------------------------------------------

  const balancePage = (view) =>
    view.Memo(`cometapi-balance:${revision}`, revision, () => {
      const info = state.balance
      const parts = []
      parts.push(
        ui.row({ gap: 10, align: "center", w: "full" }, [
          ui.col({ gap: 2, grow: 1 }, [
            ui.text("CometAPI баланс", { size: 16, weight: "semibold" }),
            ui.text(
              info && info.username ? "Аккаунт " + info.username : "Баланс, расход и запросы",
              { size: 12, color: "text-weak", truncate: true },
            ),
          ]),
          ui.segmented({
            key: "balance-days",
            items: PERIODS.map((days) => ({ id: String(days), label: days + " дней" })),
            value: String(state.balanceDays),
            showLabels: true,
            onChange: view.Handler((event) => void loadBalance(Number(event.value))),
          }),
          ui.button({
            key: "balance-refresh",
            text: "Обновить",
            icon: "refresh",
            size: "small",
            variant: "neutral",
            disabled: state.balanceBusy,
            onPress: view.Handler(() => void loadBalance(state.balanceDays)),
          }),
        ]),
      )
      if (state.balanceError) {
        parts.push(
          ui.settingsList({ title: "Баланс" }, [
            ui.settingsRow({ id: "balance-error", title: "Не удалось получить баланс", description: state.balanceError }, [
              ui.button({
                key: "balance-retry",
                text: "Повторить",
                size: "small",
                variant: "neutral",
                onPress: view.Handler(() => void loadBalance(state.balanceDays)),
              }),
            ]),
          ]),
        )
        return ui.col({ gap: 16, w: "full" }, parts)
      }
      if (!info) {
        parts.push(
          ui.row({ gap: 8, align: "center" }, [
            ui.loader({ size: 16 }),
            ui.text("Считаю…", { size: 12, color: "text-weak" }),
          ]),
        )
        return ui.col({ gap: 16, w: "full" }, parts)
      }
      if (info.configured === false) {
        parts.push(
          ui.settingsList({ title: "Баланс" }, [
            ui.settingsRow(
              { id: "balance-no-key", title: "Ключ CometAPI не задан", description: info.message || "Добавьте API-ключ." },
              [
                ui.button({
                  key: "balance-go-models",
                  text: "Открыть модели",
                  size: "small",
                  variant: "neutral",
                  onPress: view.Handler(() => Layout.OpenSettings("cometapi-models")),
                }),
              ],
            ),
          ]),
        )
        return ui.col({ gap: 16, w: "full" }, parts)
      }
      const accountRows = [
        accountRow("balance", "Баланс", "Доступные средства на аккаунте", money(info.balance)),
        accountRow("total-used", "Израсходовано всего", "С момента регистрации", money(info.totalUsed)),
        accountRow("requests", "Запросов всего", "С момента регистрации", count(info.requests)),
      ]
      if (info.username) accountRows.push(accountRow("username", "Пользователь", "", info.username))
      parts.push(ui.settingsList({ title: "Аккаунт" }, accountRows))
      parts.push(
        ui.settingsList({ title: `Расход за ${info.periodDays || state.balanceDays} дней` }, [
          accountRow("period-used", "Израсходовано", "", money(info.periodUsed)),
          accountRow("period-requests", "Запросов", "", count(info.periodRequests)),
          accountRow(
            "period-avg",
            "Среднее в день",
            "",
            money((info.periodUsed || 0) / Math.max(1, info.periodDays || state.balanceDays)),
          ),
        ]),
      )
      if (Array.isArray(info.daily) && info.daily.length > 0) {
        const daily = info.daily
        // Show about seven date labels so they never run into each other.
        const step = Math.max(1, Math.ceil(daily.length / 7))
        const totals = new Map()
        for (const day of daily) {
          for (const item of Array.isArray(day.models) ? day.models : []) {
            totals.set(item.name, (totals.get(item.name) || 0) + (item.used || 0))
          }
        }
        const modelOrder = Array.from(totals.entries())
          .sort((a, b) => b[1] - a[1])
          .map(([name]) => name)
        const modelColors = new Map(modelOrder.map((name, index) => [name, MODEL_COLORS[index % MODEL_COLORS.length]]))
        const maxDay = Math.max(0, ...daily.map((day) => day.used || 0)) || 1
        const PLOT_H = 148
        const CARD_W = 240
        const tipRowsFor = (day, dayIndex) => {
          const tipRows = []
          tipRows.push(
            ui.row({ key: "daily-tip-head", gap: 6, align: "center", w: "full" }, [
              ui.text(dayLabel(day.date), { size: 12, weight: "semibold", grow: 1 }),
              ui.text("запросов " + count(day.requests), { size: 10, color: "text-weaker" }),
            ]),
          )
          tipRows.push(
            ui.row({ key: "daily-tip-total", gap: 8, align: "center", w: "full" }, [
              ui.text("Всего", { size: 11, color: "text-weak", grow: 1 }),
              ui.text(money(day.used), { size: 12, weight: "semibold", tabular: true }),
            ]),
          )
          const dayModels = (Array.isArray(day.models) ? day.models : [])
            .slice()
            .sort((a, b) => (b.used || 0) - (a.used || 0))
          if (dayModels.length > 0) {
            tipRows.push(ui.box({ key: "daily-tip-divider", w: "full", h: 1, fill: "border-weak" }))
            dayModels.forEach((item, itemIndex) => {
              const picked = state.balanceColor && state.balanceColor.day === dayIndex && state.balanceColor.name === item.name
              tipRows.push(
                ui.row(
                  {
                    key: "daily-tip-model-" + itemIndex,
                    gap: 6,
                    align: "center",
                    w: "full",
                    radius: 4,
                    ...(picked ? { fill: "surface-hover" } : {}),
                  },
                  [
                    ui.box({
                      w: 8,
                      h: 8,
                      radius: 2,
                      shrink: true,
                      fill: modelColors.get(item.name) || "text-weaker",
                    }),
                    ui.text(item.name, { size: 11, color: "text-base", grow: 1, truncate: true }),
                    ui.text(money(item.used), { size: 11, color: "text-base", tabular: true }),
                  ],
                ),
              )
            })
          } else {
            tipRows.push(ui.text("Нет данных по моделям", { size: 11, color: "text-weaker" }))
          }
          return tipRows
        }
        const columns = daily.map((day, index) => {
          const modelItems = (Array.isArray(day.models) ? day.models : [])
            .filter((item) => (item.used || 0) > 0)
            .slice()
            .sort((a, b) => (a.used || 0) - (b.used || 0))
          const total = day.used || modelItems.reduce((sum, item) => sum + (item.used || 0), 0)
          const barHeight = total > 0 ? Math.max(1, (total / maxDay) * PLOT_H) : 0
          const segments = []
          if (modelItems.length > 0) {
            for (const item of modelItems) {
              const share = total > 0 ? (item.used || 0) / total : 0
              const segKey = "daily-seg-" + index + "-" + segments.length
              segments.push(
                ui.box({
                  key: segKey,
                  w: "full",
                  h: Math.max(0.5, barHeight * share),
                  fill: modelColors.get(item.name) || "text-weaker",
                  onHover: view.Handler((event) => {
                    const entered = !!(event && event.entered)
                    const current = state.balanceColor
                    if (entered) {
                      if (state.balanceHover === index && current && current.day === index && current.name === item.name) return
                      state.balanceHover = index
                      state.balanceColor = { day: index, name: item.name }
                      fire()
                    } else if (current && current.day === index && current.name === item.name) {
                      state.balanceColor = null
                      fire()
                    }
                  }),
                }),
              )
            }
          } else if (barHeight > 0) {
            segments.push(
              ui.box({
                key: "daily-seg-" + index + "-0",
                w: "full",
                h: barHeight,
                fill: "text-weaker",
              }),
            )
          }
          const children = [
            ui.col(
              {
                key: "daily-bar-" + index,
                w: "70%",
                gap: 0,
                onHover: view.Handler((event) => {
                  const entered = !!(event && event.entered)
                  const next = entered ? index : state.balanceHover === index ? null : state.balanceHover
                  const clearColor = state.balanceColor && (entered ? state.balanceColor.day !== index : state.balanceColor.day === index)
                  if (state.balanceHover === next && !clearColor) return
                  state.balanceHover = next
                  if (clearColor) state.balanceColor = null
                  fire()
                }),
              },
              segments,
            ),
          ]
          if (state.balanceHover === index) {
            children.push(
              ui.col(
                {
                  key: "daily-hover-card-" + index,
                  w: CARD_W,
                  gap: 6,
                  pad: 12,
                  radius: 8,
                  fill: "surface-1",
                  border: "border-weak",
                  shadow: "floating",
                  raise: true,
                  pin: {
                    top: Math.max(0, PLOT_H - barHeight - 12),
                    ...(index < daily.length / 2 ? { right: -(CARD_W + 8) } : { left: -(CARD_W + 8) }),
                  },
                },
                tipRowsFor(day, index),
              ),
            )
          }
          return ui.col(
            {
              key: "daily-col-" + index,
              grow: 1,
              minW: 0,
              h: "full",
              justify: "end",
              align: "center",
              radius: 4,
              hover: "surface-hover",
            },
            children,
          )
        })
        const labels = daily.map((day, index) =>
          ui.box({ key: "daily-label-" + index, grow: 1, minW: 0, align: "center" }, [
            ui.text(index % step === 0 ? dayLabel(day.date) : "", {
              size: 10,
              color: "text-weaker",
              tabular: true,
            }),
          ]),
        )
        parts.push(
          ui.col({ key: "daily-chart", gap: 8, w: "full" }, [
            ui.text("Расход по дням", { size: 13, weight: "semibold" }),
            ui.col({ key: "daily-chart-plot", w: "full", gap: 4 }, [
              ui.row({ key: "daily-plot", w: "full", h: PLOT_H, gap: 0, align: "end" }, columns),
              ui.row({ key: "daily-labels", w: "full", gap: 0, align: "center" }, labels),
            ]),
          ]),
        )
      }
      if (info.key && (info.key.name || info.key.used > 0)) {
        parts.push(
          ui.settingsList({ title: "Ключ" }, [
            accountRow("key-name", "Название", "", info.key.name || "без имени"),
            accountRow("key-used", "Израсходовано", "По данным /api/usage/token", money(info.key.used)),
            accountRow(
              "key-left",
              "Остаток",
              info.key.unlimited ? "Без лимита" : "По лимиту ключа",
              info.key.unlimited ? "∞" : info.key.available < 0 ? "—" : money(info.key.available),
            ),
          ]),
        )
      }
      if (Array.isArray(info.keys) && info.keys.length > 1) {
        parts.push(
          ui.settingsList(
            { title: info.keysFromConsole ? "Ключи (консоль)" : "Ключи" },
            info.keys.map((key, index) =>
              accountRow(
                "key-" + index,
                key.name,
                "израсходовано " + money(key.used),
                key.remaining < 0 ? "лимит не задан" : "остаток " + money(key.remaining),
              ),
            ),
          ),
        )
      }
      if (info.stats && info.stats.available) {
        const stats = info.stats
        parts.push(
          ui.settingsList({ title: "Месяц" }, [
            accountRow("month-usage", "Израсходовано", "", money(stats.monthUsage)),
            accountRow("month-topup", "Пополнено", "", money(stats.monthTopup)),
            accountRow("month-requests", "Запросов", "", count(stats.monthRequests)),
            accountRow("month-success", "Успешность", "", percent(stats.successRate)),
            accountRow("month-predicted", "Прогноз", "Хватит примерно на", Math.round(stats.predictedDays) + " дней"),
          ]),
        )
      }
      if (Array.isArray(info.warnings)) {
        for (const warning of info.warnings) {
          parts.push(ui.text(warning, { size: 11, color: "status-warning", wrap: true }))
        }
      }
      if (info.fetchedAt) {
        parts.push(ui.text("Обновлено " + timeLabel(info.fetchedAt), { size: 11, color: "text-weaker" }))
      }
      return ui.col({ gap: 16, w: "full" }, parts)
    })

  const accountRow = (id, title, description, value) =>
    ui.settingsRow(
      { id, title, description: description || undefined },
      [ui.text(String(value), { size: 13, weight: "semibold", tabular: true })],
    )

  // The edit dialog ----------------------------------------------------------

  ctx.AddDialog({
    id: "edit",
    title: "Изменить модель",
    size: "medium",
    render: (view) => {
      const current = edit
      if (!current) return null
      return view.Memo(`cometapi-edit:${revision}`, `${revision}|${fieldVersion(current.name, current.context, current.output)}`, () => {
        const rows = []
        rows.push(
          ui.col({ gap: 2 }, [
            ui.text("Модель", { size: 12, color: "text-weak" }),
            ui.text(current.provider + "/" + current.id, { size: 12, mono: true, truncate: true }),
          ]),
        )
        rows.push(
          ui.col({ gap: 4 }, [
            ui.text("Название", { size: 12, color: "text-weak" }),
            ui.field({ key: "edit-name", editor: current.name, placeholder: "необязательно", clearable: true }),
          ]),
        )
        if (current.isText) {
          rows.push(
            ui.row({ gap: 10, w: "full" }, [
              ui.col({ gap: 4, grow: 1 }, [
                ui.text("Контекст, токенов", { size: 12, color: "text-weak" }),
                ui.field({ key: "edit-context", editor: current.context, placeholder: "например 200000", clearable: true }),
              ]),
              ui.col({ gap: 4, grow: 1 }, [
                ui.text("Выход, токенов", { size: 12, color: "text-weak" }),
                ui.field({ key: "edit-output", editor: current.output, placeholder: "например 32000", clearable: true }),
              ]),
            ]),
          )
          rows.push(ui.text("Пустое поле — взять значение провайдера.", { size: 11, color: "text-weaker" }))
          if (current.available.length > 0) {
            rows.push(
              ui.col({ gap: 6 }, [
                ui.text("Уровни усилий", { size: 12, color: "text-weak" }),
                ui.row(
                  { gap: 6, wrap: true },
                  current.available.map((level) =>
                    ui.pill({
                      key: "level-" + level,
                      text: levelLabel(level),
                      pressed: current.levels.includes(level),
                      onPress: view.Handler(() => {
                        if (current.levels.includes(level)) {
                          current.levels = current.levels.filter((value) => value !== level)
                        } else {
                          current.levels = current.available.filter(
                            (value) => current.levels.includes(value) || value === level,
                          )
                        }
                        fire()
                      }),
                    }),
                  ),
                ),
                ui.text("Отметьте уровни, которые модель должна предлагать в списке выбора. Пусто — уровней не будет.", {
                  size: 11,
                  color: "text-weaker",
                  wrap: true,
                }),
              ]),
            )
          }
        }
        if (current.error) rows.push(ui.text(current.error, { size: 12, color: "status-danger", wrap: true }))
        rows.push(
          ui.row({ gap: 8, justify: "end", w: "full" }, [
            ui.button({
              key: "edit-cancel",
              text: "Отмена",
              variant: "ghost",
              onPress: view.Handler(() => {
                Dialog.Close()
                edit = null
                fire()
              }),
            }),
            ui.button({
              key: "edit-save",
              text: current.busy ? "Сохраняю…" : "Сохранить",
              variant: "primary",
              disabled: current.busy,
              onPress: view.Handler(() => void saveEdit()),
            }),
          ]),
        )
        return ui.col({ gap: 12, w: "full", pad: 2 }, rows)
      })
    },
  })

  // Media studio panel -------------------------------------------------------

  /** What the side panel creates: an image, a video or a speech clip. */
  const studio = {
    kind: "image",
    prompt: ctx.CreateEditor(""),
    seconds: ctx.CreateEditor("5"),
    imageSize: "",
    videoSize: "1280x720",
    voice: "alloy",
    model: "",
    countMode: "1",
    countEditor: ctx.CreateEditor(""),
    refs: [],
    previews: [],
    hover: null,
    refHover: null,
    busy: false,
    job: null,
    progress: null,
    result: null,
    preview: null,
    poster: null,
    playing: false,
    error: "",
    loading: false,
  }

  const STUDIO_KINDS = [
    { id: "image", label: "Изображение", icon: "photo" },
    { id: "video", label: "Видео", icon: "outline-video" },
    { id: "audio", label: "Аудио", icon: "waveform" },
  ]

  const STUDIO_IMAGE_SIZES = [
    { value: "", label: "По умолчанию" },
    { value: "1024x1024", label: "Квадратное · 1024×1024" },
    { value: "1536x1024", label: "Широкое · 1536×1024" },
    { value: "1024x1536", label: "Вертикальное · 1024×1536" },
  ]

  const STUDIO_VIDEO_SIZES = [
    { value: "1280x720", label: "720p · 16:9" },
    { value: "1920x1080", label: "1080p · 16:9" },
    { value: "720x1280", label: "720p · 9:16" },
    { value: "1080x1920", label: "1080p · 9:16" },
    { value: "960x960", label: "720p · 1:1" },
  ]

  const STUDIO_COUNTS = [
    { id: "1", label: "1" },
    { id: "2", label: "2" },
    { id: "4", label: "4" },
    { id: "8", label: "8" },
    { id: "custom", label: "Своё" },
  ]

  const STUDIO_VOICES = ["alloy", "echo", "fable", "onyx", "nova", "shimmer"].map((voice) => ({
    value: voice,
    label: voice,
  }))

  const STUDIO_PLACEHOLDERS = {
    image: "Что нарисовать: «рыжий кот на подоконнике, утренний свет»",
    video: "Что происходит в кадре: «бумажный кораблик плывёт по луже, идёт дождь»",
    audio: "Что озвучить: текст для синтеза речи",
  }

  function studioModels(kind) {
    const list = Array.isArray(state.models) ? state.models : []
    return list.filter((item) => (item.kind || "text") === kind)
  }

  /** The model to send: the panel's pick while it exists, else the first saved one. */
  function studioModelID(kind) {
    const list = studioModels(kind)
    if (list.some((item) => (item.modelID || item.id) === studio.model)) return studio.model
    const first = list[0]
    return first ? first.modelID || first.id : ""
  }

  function studioNotify(message, path) {
    try {
      path ? Toast.Success(message, path) : Toast.Error(message)
    } catch {}
  }

  async function studioCreate() {
    if (studio.busy) return
    const prompt = studio.prompt.Text().trim()
    if (!prompt) {
      studio.error = "Напишите, что создать."
      fire()
      return
    }
    const kind = studio.kind
    const model = studioModelID(kind)
    if (!model) {
      studio.error =
        kind === "image"
          ? "Сначала добавьте модель изображений на странице «CometAPI модели»."
          : kind === "video"
            ? "Сначала добавьте видеомодель на странице «CometAPI модели»."
            : "Сначала добавьте TTS-модель на странице «CometAPI модели»."
      fire()
      return
    }
    let count = 1
    if (kind === "image") {
      if (studio.countMode === "custom") {
        count = Math.round(toNumber(studio.countEditor.Text().trim()))
        if (!Number.isFinite(count) || count < 1 || count > 16) {
          studio.error = "Количество вариантов — целое число от 1 до 16."
          fire()
          return
        }
      } else {
        count = toNumber(studio.countMode) || 1
      }
    }
    studio.busy = true
    studio.error = ""
    studio.result = null
    studio.preview = null
    studio.poster = null
    studio.previews = []
    studio.hover = null
    studio.refHover = null
    studio.playing = false
    studio.progress = null
    studio.job = null
    fire()
    try {
      const input = { kind, prompt, model }
      if (kind === "image") {
        if (studio.imageSize) input.size = studio.imageSize
        input.count = count
        const references = studio.refs.map((ref) => ref.path).filter((path) => !!path)
        if (references.length) input.references = references
      }
      if (kind === "video") {
        input.size = studio.videoSize
        input.seconds = toNumber(studio.seconds.Text()) || 5
      }
      if (kind === "audio") input.voice = studio.voice
      const out = await rpc("mediaStart", input)
      if (out && out.state === "running" && out.job) {
        studio.job = out.job
        await studioWait(out.job)
      } else if (out && out.state === "done" && out.path) {
        await studioFinish(out)
      } else {
        throw new Error((out && out.error) || "CometAPI не вернул результат.")
      }
    } catch (error) {
      studio.error = errText(error)
    }
    studio.busy = false
    studio.job = null
    fire()
  }

  /** Polls a video job until it lands; images and speech complete in one call. */
  async function studioWait(job) {
    for (;;) {
      await new Promise((resolve) => setTimeout(resolve, 3500))
      const out = await rpc("mediaPoll", { job })
      if (out && out.state === "running") {
        studio.progress = typeof out.progress === "number" ? out.progress : null
        fire()
        continue
      }
      if (out && out.state === "done" && out.path) {
        await studioFinish(out)
        return
      }
      throw new Error((out && out.error) || "Не удалось создать видео.")
    }
  }

  /** Keeps the finished files and copies them beside the plugin, where the panel can show them. */
  async function studioFinish(out) {
    const paths = Array.isArray(out.paths) && out.paths.length ? out.paths : out.path ? [out.path] : []
    studio.result = {
      kind: out.kind || studio.kind,
      model: out.model || studioModelID(studio.kind),
      path: paths[0] || "",
      paths,
      bytes: out.bytes || 0,
    }
    studio.preview = null
    studio.poster = null
    studio.previews = []
    studio.playing = false
    try {
      if (studio.result.kind === "image") {
        // Every variant gets its own copy beside the plugin; the copies run together.
        const made = await Promise.all(paths.map((path) => rpc("mediaPreview", { path }).catch(() => null)))
        studio.previews = paths.map((path, index) => ({
          path,
          src: made[index] && made[index].src ? made[index].src : null,
        }))
      } else {
        const made = await rpc("mediaPreview", { path: studio.result.path })
        studio.preview = made.src || null
        studio.poster = made.poster || null
      }
    } catch {
      studio.preview = null
    }
    studioNotify("Готово", studio.result.path)
  }

  // Thumbnails only: the store keeps ~64 MiB of decoded pixels and drops old entries past that
  // (a full-size 2327x2980 reference alone weighs ~37 MiB). Downscaled loads stay tiny, and a
  // kept ImageId outlives them never: it is re-asked by src on every render.
  const REF_LOAD = { maxSize: 256 }
  const VARIANT_LOAD = { maxSize: 512 }

  /**
   * The id of a plugin picture, asked from the host by `src` each time. This is what keeps it
   * right: when the window's image store drops an old entry under its byte budget, its old
   * `ImageId` reads as "failed" (which used to show «нет») although the file is fine; loading
   * the same src hands back a fresh id and the picture comes back.
   */
  function imageIdFor(src, opts) {
    if (!src) return 0
    return opts ? Images.Load(src, opts) : Images.Load(src)
  }

  function imageLoadStatus(src, opts) {
    if (!src) return "failed"
    return Images.State(imageIdFor(src, opts)).status
  }

  /** What the finished file's preview draws with: image loads and the video player's failure. */
  function studioPreviewVersion() {
    const parts = []
    for (const item of studio.previews) if (item.src) parts.push("i:" + imageLoadStatus(item.src, VARIANT_LOAD))
    for (const ref of studio.refs) if (ref.src) parts.push("r:" + imageLoadStatus(ref.src, REF_LOAD))
    if (studio.result && studio.result.kind === "video") {
      if (studio.poster) parts.push("p:" + imageLoadStatus(studio.poster))
      if (studio.preview) parts.push("v:" + Images.VideoFailed(studio.preview))
    }
    return parts.join(",")
  }

  /** The pointer entered or left variant `index`: its + shows only under the pointer. */
  function studioHoverVariant(index, event) {
    const entered = !!(event && event.entered)
    const next = entered ? index : studio.hover === index ? null : studio.hover
    if (studio.hover === next) return
    studio.hover = next
    fire()
  }

  function studioHoverRef(index, event) {
    const entered = !!(event && event.entered)
    const next = entered ? index : studio.refHover === index ? null : studio.refHover
    if (studio.refHover === next) return
    studio.refHover = next
    fire()
  }

  /** Puts a finished picture among the references for the next request. */
  function studioAttach(item) {
    if (!item || !item.path || studio.refs.some((ref) => ref.path === item.path)) return
    studio.refs = studio.refs.concat([
      { path: item.path, src: item.src || null, name: String(item.path).split("/").pop() || "Референс" },
    ])
    fire()
  }

  function studioRemoveRef(index) {
    studio.refs = studio.refs.filter((_, at) => at !== index)
    fire()
  }

  /** Asks for picture files and copies each beside the plugin for the reference strip. */
  async function studioPickRefs() {
    if (studio.busy) return
    let picked = null
    try {
      picked = await Workspace.PickFileAsync({
        title: "Выбрать референсы",
        multiple: true,
        extensions: ["png", "jpg", "jpeg", "webp", "gif", "bmp"],
      })
    } catch {}
    if (!picked || !picked.length) return
    const added = []
    for (const path of picked) {
      if (!path || studio.refs.some((ref) => ref.path === path)) continue
      try {
        const made = await rpc("mediaPreview", { path })
        const src = made && made.src ? made.src : null
        if (!src) continue
        added.push({ path, src, name: String(path).split("/").pop() || "Референс" })
      } catch (error) {
        studio.error = errText(error)
      }
    }
    if (added.length) studio.refs = studio.refs.concat(added)
    fire()
  }

  /** Plays the finished audio clip; a second press stops it. */
  async function studioAudioToggle() {
    if (!studio.preview) return
    if (studio.playing) {
      Audio.Stop()
      studio.playing = false
      fire()
      return
    }
    studio.playing = true
    fire()
    try {
      await Audio.PlayFileAsync(studio.preview)
    } catch {}
    studio.playing = false
    fire()
  }

  function studioPanel(view) {
    if (!state.models && !studio.loading) {
      studio.loading = true
      void loadModels().finally(() => {
        studio.loading = false
      })
    }
    return view.Memo("cometapi-studio", `${revision}|${fieldVersion(studio.prompt, studio.seconds, studio.countEditor)}|${studio.hover}|${studio.refHover}|${studioPreviewVersion()}`, () => {
      const kind = studio.kind
      const models = studioModels(kind)
      const current = studioModelID(kind)
      const parts = []

      parts.push(
        ui.row({ key: "studio-head", w: "full", h: 48, align: "center", pl: 16, pr: 16, gap: 8 }, [
          ui.icon("photo", { size: 16, color: "text-weak" }),
          ui.col({ gap: 1, grow: 1, minW: 0 }, [
            ui.text("CometAPI медиа", { size: 13, weight: "semibold", truncate: true }),
            ui.text("создать из CometAPI", { size: 11, color: "text-weaker", truncate: true }),
          ]),
        ]),
      )

      const form = []
      form.push(
        ui.segmented({
          key: "studio-kind",
          items: STUDIO_KINDS,
          value: kind,
          showLabels: true,
          onChange: view.Handler((event) => {
            const next = event && event.value
            studio.kind = next === "video" || next === "audio" ? next : "image"
            studio.model = ""
            studio.error = ""
            fire()
          }),
        }),
      )

      form.push(
        ui.select({
          key: "studio-model",
          label: "Модель",
          value: current,
          options: models.map((item) => ({ value: item.modelID || item.id, label: item.name || item.id })),
          disabled: studio.busy || models.length === 0,
          onChange: view.Handler((event) => {
            if (event && typeof event === "object" && typeof event.value === "string") {
              studio.model = event.value
              fire()
            }
          }),
        }),
      )
      if (models.length === 0) {
        form.push(
          ui.text("Нет сохранённых моделей этого типа — добавьте их на странице «CometAPI модели».", {
            size: 11,
            color: "text-weaker",
            wrap: true,
          }),
        )
      }

      form.push(
        ui.field({
          key: "studio-prompt",
          editor: studio.prompt,
          placeholder: STUDIO_PLACEHOLDERS[kind],
          multiline: kind !== "audio",
          disabled: studio.busy,
          w: "full",
        }),
      )

      if (kind === "image") {
        const tiles = studio.refs.map((ref, index) => {
          const failed = !ref.src || imageLoadStatus(ref.src, REF_LOAD) === "failed"
          const children = failed
            ? [ui.text("нет", { size: 11, color: "text-weak" })]
            : [
                ui.image({
                  key: "studio-ref-image-" + index,
                  w: "full",
                  h: "full",
                  fit: "cover",
                  image: imageIdFor(ref.src, REF_LOAD),
                  label: ref.name || "Референс",
                  help: ref.path,
                  preview: true,
                }),
              ]
          // The remove button belongs to the tile itself, so even a placeholder that could not
          // load can still be taken out.
          if (studio.refHover === index) {
            children.push(
              ui.box({ key: "studio-ref-del-box-" + index, pin: { top: 3, right: 3 } }, [
                ui.button({
                  key: "studio-ref-del-" + index,
                  icon: "close",
                  size: "small",
                  variant: "neutral",
                  help: "Убрать референс",
                  onPress: view.Handler(() => studioRemoveRef(index)),
                }),
              ]),
            )
          }
          return ui.box(
            {
              key: "studio-ref-" + index,
              w: 72,
              h: 72,
              radius: 8,
              clip: 8,
              fill: "surface-1",
              center: failed,
              onHover: view.Handler((event) => studioHoverRef(index, event)),
            },
            children,
          )
        })
        const refsKids = []
        if (studio.refs.length) {
          refsKids.push(ui.text("Референсы для следующего запроса: " + studio.refs.length, { size: 11, color: "text-weaker" }))
          refsKids.push(ui.box({ key: "studio-refs-row", w: "full", gap: 8, wrap: true, align: "center" }, tiles))
        }
        refsKids.push(
          ui.button({
            key: "studio-ref-add",
            text: "Добавить референс",
            icon: "plus",
            size: "small",
            variant: "neutral",
            disabled: studio.busy,
            help: "Прикрепить картинку-референс к следующему запросу",
            onPress: view.Handler(() => void studioPickRefs()),
          }),
        )
        form.push(ui.col({ key: "studio-refs", w: "full", gap: 6, align: "start" }, refsKids))
      }

      if (kind === "image") {
        form.push(
          ui.select({
            key: "studio-image-size",
            label: "Размер",
            value: studio.imageSize,
            options: STUDIO_IMAGE_SIZES,
            disabled: studio.busy,
            onChange: view.Handler((event) => {
              if (event && typeof event.value === "string") {
                studio.imageSize = event.value
                fire()
              }
            }),
          }),
        )
      }
      if (kind === "video") {
        form.push(
          ui.row({ key: "studio-video-opts", w: "full", gap: 10, align: "end" }, [
            ui.col({ gap: 4, grow: 1, minW: 0 }, [
              ui.select({
                key: "studio-video-size",
                label: "Формат",
                value: studio.videoSize,
                options: STUDIO_VIDEO_SIZES,
                disabled: studio.busy,
                onChange: view.Handler((event) => {
                  if (event && typeof event.value === "string") {
                    studio.videoSize = event.value
                    fire()
                  }
                }),
              }),
            ]),
            ui.col({ gap: 4, w: 76 }, [
              ui.text("Секунды", { size: 12, color: "text-weak" }),
              ui.field({ key: "studio-seconds", editor: studio.seconds, placeholder: "5", disabled: studio.busy, w: "full", shrink: true, minW: 0 }),
            ]),
          ]),
          ui.text("Видео делается от минуты; панель дождётся и покажет путь к MP4.", {
            size: 11,
            color: "text-weaker",
            wrap: true,
          }),
        )
      }
      if (kind === "audio") {
        form.push(
          ui.select({
            key: "studio-voice",
            label: "Голос",
            value: studio.voice,
            options: STUDIO_VOICES,
            disabled: studio.busy,
            onChange: view.Handler((event) => {
              if (event && typeof event.value === "string") {
                studio.voice = event.value
                fire()
              }
            }),
          }),
        )
      }

      const actions = []
      actions.push(
        ui.button({
          key: "studio-go",
          text: studio.busy
            ? kind === "video"
              ? "Создаю видео…"
              : kind === "audio"
                ? "Озвучиваю…"
                : "Рисую…"
            : kind === "video"
              ? "Создать видео"
              : kind === "audio"
                ? "Озвучить"
                : "Нарисовать",
          variant: "primary",
          disabled: studio.busy || models.length === 0,
          onPress: view.Handler(() => void studioCreate()),
        }),
      )
      if (kind === "image") {
        actions.push(
          ui.segmented({
            key: "studio-count",
            items: STUDIO_COUNTS,
            value: studio.countMode,
            showLabels: true,
            onChange: view.Handler((event) => {
              const next = event && event.value
              studio.countMode = next === "1" || next === "2" || next === "4" || next === "8" || next === "custom" ? next : "1"
              fire()
            }),
          }),
        )
      }
      actions.push(ui.spacer())
      actions.push(
        studio.busy && studio.job
          ? ui.badge({
              key: "studio-progress",
              text: studio.progress != null ? studio.progress + " %" : "в очереди",
              variant: "neutral",
            })
          : ui.text("", { size: 1 }),
      )
      form.push(ui.row({ key: "studio-actions", w: "full", gap: 8, align: "center" }, actions))

      if (kind === "image" && studio.countMode === "custom") {
        form.push(
          ui.row({ key: "studio-count-custom", w: "full", gap: 8, align: "center" }, [
            ui.text("Вариантов (1–16)", { size: 11, color: "text-weaker", grow: 1 }),
            ui.field({
              key: "studio-count-input",
              editor: studio.countEditor,
              placeholder: "3",
              disabled: studio.busy,
              w: 76,
              shrink: true,
              minW: 0,
            }),
          ]),
        )
      }

      parts.push(ui.col({ key: "studio-form", w: "full", gap: 12, px: 16, py: 4, minH: 0 }, form))

      if (studio.error) {
        parts.push(
          ui.col({ key: "studio-error-box", w: "full", px: 16 }, [
            ui.settingsList({ title: "Не получилось" }, [
              ui.settingsRow({ id: "studio-error", title: "Ошибка создания", description: studio.error }, [
                ui.button({
                  key: "studio-retry",
                  text: "Повторить",
                  size: "small",
                  variant: "neutral",
                  disabled: studio.busy,
                  onPress: view.Handler(() => void studioCreate()),
                }),
              ]),
            ]),
          ]),
        )
      }

      if (studio.result) {
        const result = studio.result
        const cards = []
        cards.push(
          ui.row({ key: "studio-result-head", w: "full", gap: 8, align: "center" }, [
            ui.badge({ key: "studio-done", text: "Готово", variant: "success", icon: "check" }),
            ui.text(result.model || "", { size: 11, color: "text-weaker", truncate: true, shrink: true, grow: 1 }),
          ]),
        )
        // The results fill the space the form leaves: a grid of pictures, a player, or a play button.
        const box = { w: "full", grow: 1, minH: 160, fit: "contain", radius: 8 }
        if (result.kind === "image" && studio.previews.length) {
          // Percentages leave room for the 8 pt gaps, so two/three/four tiles share a row
          // even in a narrow panel instead of wrapping into a column.
          const cols = Math.min(Math.max(studio.previews.length, 1), 4)
          const lone = cols === 1
          const width = cols === 1 ? "full" : cols === 2 ? "48%" : cols === 3 ? "31%" : "22%"
          const tiles = studio.previews.map((item, index) => {
            const failed = !item.src || imageLoadStatus(item.src, VARIANT_LOAD) === "failed"
            if (failed) {
              return ui.box(
                { key: "studio-var-" + index, w: width, aspect: 1, radius: 8, fill: "surface-1", center: true, pad: 8 },
                [ui.text("Картинка не открылась", { size: 11, color: "text-weak", wrap: true })],
              )
            }
            const attached = studio.refs.some((ref) => ref.path === item.path)
            const children = [
              ui.image({
                key: "studio-var-image-" + index,
                w: "full",
                h: "full",
                fit: lone ? "contain" : "cover",
                image: imageIdFor(item.src, VARIANT_LOAD),
                label: "Вариант " + (index + 1),
                help: item.path,
                preview: true,
              }),
            ]
            // The + appears under the pointer: this host doesn't light hover groups, so the
            // hover event itself drives the render.
            if (studio.hover === index || attached) {
              children.push(
                ui.box({ key: "studio-var-add-box-" + index, pin: { top: 5, right: 5 } }, [
                  ui.button({
                    key: "studio-var-add-" + index,
                    icon: attached ? "check" : "plus",
                    size: "small",
                    variant: attached ? "neutral" : "primary",
                    disabled: attached,
                    help: attached ? "Уже референс" : "Взять как референс",
                    onPress: view.Handler(() => studioAttach(item)),
                  }),
                ]),
              )
            }
            return ui.box(
              {
                key: "studio-var-" + index,
                w: width,
                ...(lone ? { grow: 1, minH: 160 } : { aspect: 1 }),
                radius: 8,
                clip: 8,
                fill: "surface-1",
                onHover: view.Handler((event) => studioHoverVariant(index, event)),
              },
              children,
            )
          })
          cards.push(lone ? tiles[0] : ui.box({ key: "studio-grid", w: "full", gap: 8, wrap: true, align: "start" }, tiles))
        }
        if (studio.preview && result.kind === "video") {
          // No H.264 decoder on this machine: the player refuses the file and the box stays empty.
          // Show the poster still instead and say why, so the result never looks lost.
          if (Images.VideoFailed(studio.preview)) {
            if (studio.poster) {
              cards.push(ui.image({ ...box, key: "studio-video-still", src: studio.poster, label: "Кадр из видео", preview: true }))
            }
            cards.push(
              ui.text("Плеер не открыл это видео: в системе нет нужного кодека. Файл сохранён — его можно открыть внешним проигрывателем.", {
                size: 11,
                color: "text-weak",
                wrap: true,
              }),
            )
          } else {
            cards.push(
              ui.video({
                ...box,
                key: "studio-video",
                src: studio.preview,
                ...(studio.poster ? { poster: studio.poster } : {}),
                controls: true,
                playing: false,
                muted: false,
                loop: false,
              }),
            )
          }
        }
        if (result.kind === "audio") {
          cards.push(
            ui.row({ key: "studio-audio", w: "full", gap: 10, align: "center" }, [
              ui.button({
                key: "studio-audio-play",
                text: studio.playing ? "Стоп" : "Прослушать",
                variant: "neutral",
                disabled: !studio.preview,
                onPress: view.Handler(() => void studioAudioToggle()),
              }),
              ui.text("аудио готово", { size: 11, color: "text-weaker" }),
            ]),
          )
        }
        cards.push(ui.text(result.path, { size: 11, color: "text-weak", mono: true, wrap: true }))
        cards.push(
          ui.text(result.bytes > 0 ? Math.round(result.bytes / 1024) + " КБ" : "", {
            size: 11,
            color: "text-weaker",
          }),
        )
        parts.push(ui.col({ key: "studio-result", w: "full", grow: 1, minH: 0, px: 16, pt: 4, pb: 16, gap: 8 }, cards))
      } else if (studio.busy) {
        parts.push(
          ui.col({ key: "studio-wait", w: "full", px: 16, pb: 16, gap: 6 }, [
            ui.text(
              kind === "video" ? "CometAPI рендерит видео — можно свернуть панель." : "CometAPI готовит файл…",
              { size: 12, color: "text-weak", wrap: true },
            ),
            studio.progress != null
              ? ui.text("Готово на " + studio.progress + " %", { size: 11, color: "text-weaker" })
              : ui.text("", { size: 1 }),
          ]),
        )
      }

      return ui.col({ key: "studio-root", w: "full", h: "full", fill: "bg-base" }, parts)
    })
  }

  // Pages and commands -------------------------------------------------------

  ctx.AddSettingsPage({
    id: "cometapi-models",
    title: "CometAPI модели",
    description: "Каталог, ключи и сохранённые модели CometAPI",
    icon: "models",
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
        description: "Список добавленных моделей, лимиты, уровни, изменение и удаление",
        keywords: "cometapi список модели удалить изменить контекст токены уровни",
      },
      {
        id: "keys",
        title: "Ключи CometAPI",
        description: "API-ключ, токен доступа и проверка обновлений",
        keywords: "cometapi ключ api key токен доступа дашборд",
      },
    ],
    render: (view) => modelsPage(view),
  })

  ctx.AddSettingsPage({
    id: "cometapi-balance",
    title: "CometAPI баланс",
    description: "Баланс аккаунта, расход и запросы",
    icon: "cube",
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
    render: (view) => balancePage(view),
  })

  ctx.AddCommand({
    id: "models",
    title: "CometAPI: модели",
    description: "Открыть страницу моделей CometAPI",
    keywords: "cometapi модели каталог ключи",
    slash: { name: "cometapi" },
    run: () => Layout.OpenSettings("cometapi-models"),
  })

  ctx.AddCommand({
    id: "balance",
    title: "CometAPI: баланс",
    description: "Открыть дашборд баланса CometAPI",
    keywords: "cometapi баланс расход деньги",
    run: () => Layout.OpenSettings("cometapi-balance"),
  })

  // The Media studio panel: a tab in the session's side region. The host lists a
  // panel in the session's + menu by itself (title + description), so no
  // separate AddMenuItem — that would show the same entry twice.
  if (typeof ctx.AddPanel === "function") {
    ctx.AddPanel({
      id: "studio",
      title: "CometAPI медиа",
      description: "Создать изображение, видео или озвучку",
      icon: "photo",
      width: 420,
      mobile: { title: "CometAPI медиа", order: 36, kind: "menu", icon: "photo" },
      render: (view) => studioPanel(view),
    })

    ctx.AddCommand({
      id: "studio",
      title: "CometAPI: создать медиа",
      description: "Изображение, видео или озвучка из чата",
      keywords: "cometapi медиа изображение видео аудио озвучка создать",
      slash: { name: "media-studio" },
      requiresSession: true,
      run: () => Layout.OpenPanel("studio"),
    })
  }

  // First loads, and another round when the server reconnects.
  Server.Connected.Connect((live) => {
    if (!live) return
    void loadModels()
    void loadCatalog(false)
    void loadProvider()
    void loadCredentials()
  })
  void loadBalance(state.balanceDays)
})
