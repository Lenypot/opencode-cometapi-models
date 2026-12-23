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

  const changed = ctx.CreateSignal()
  const search = ctx.CreateEditor("")
  search.Changed.Connect(() => fire())

  /** Bumped on every state change; memo versions include it, so pages rebuild. */
  let revision = 0
  const fire = () => {
    revision += 1
    changed.Fire()
  }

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
    balanceBusy: false,
    chartHover: null,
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
    state.balanceBusy = true
    state.balanceError = ""
    state.chartHover = null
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
    view.Memo(`cometapi-models:${revision}`, revision, () => {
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
        const hovered = state.chartHover != null ? daily[state.chartHover] : null
        parts.push(
          ui.col({ gap: 8, w: "full" }, [
            ui.row({ gap: 8, align: "center", w: "full" }, [
              ui.text("Расход по дням", { size: 13, weight: "semibold", grow: 1 }),
              ui.text(
                hovered
                  ? dayLabel(hovered.date) + " — " + money(hovered.used) + " · запросов " + count(hovered.requests)
                  : "",
                { size: 11, color: "text-weak" },
              ),
            ]),
            ui.chart({
              key: "daily-chart",
              kind: "bar",
              labels: daily.map((day, index) => (index % step === 0 ? dayLabel(day.date) : "")),
              series: [{ name: "Расход", values: daily.map((day) => day.used) }],
              height: 160,
              w: "full",
              hoveredIndex: state.chartHover == null ? undefined : state.chartHover,
              onHover: view.Handler((event) => {
                const index = event && typeof event.index === "number" ? event.index : null
                if (state.chartHover === index) return
                state.chartHover = index
                fire()
              }),
            }),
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
      return view.Memo(`cometapi-edit:${revision}`, revision, () => {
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
