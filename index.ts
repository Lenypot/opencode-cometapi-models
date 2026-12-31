import { Model, Plugin, Provider } from "@opencode/plugin"
import { unwatchFile, watchFile, readFileSync, renameSync, writeFileSync, mkdirSync, existsSync, chmodSync, statSync, copyFileSync, readdirSync, unlinkSync } from "node:fs"
import { fileURLToPath, pathToFileURL } from "node:url"
import { createHash } from "node:crypto"
import { homedir } from "node:os"
import { basename, dirname, join } from "node:path"
import { Models } from "./rpc"

/**
 * CometAPI model manager for OpenCode.
 *
 * Adds model IDs and changes their context / output token limits from a settings
 * page in OpenCode Desktop, or from chat. The list lives in a JSON file in the
 * OpenCode config directory, so it survives plugin updates and can be copied to
 * another machine.
 *
 * The plugin also registers the CometAPI providers itself when they are not in
 * opencode.json and an API key is available in the environment. That makes a
 * fresh machine work with one variable: COMETAPI_API_KEY.
 */

type Kind = "text" | "image" | "video" | "audio"

type Entry = {
  provider?: string
  id: string
  modelID?: string
  name?: string
  kind?: Kind
  context?: number
  output?: number
  /** Reasoning levels to expose as variants; empty means none. */
  levels?: string[]
}

const KINDS: readonly Kind[] = ["text", "image", "video", "audio"]

function isKind(value: unknown): value is Kind {
  return typeof value === "string" && (KINDS as readonly string[]).includes(value)
}

function mediaInput(kind: Kind): string[] {
  if (kind === "image") return ["text", "image"]
  if (kind === "video") return ["text", "image", "video"]
  if (kind === "audio") return ["text"]
  return ["text"]
}

/**
 * OpenCode serves media through per-kind provider packages. CometAPI speaks the
 * OpenAI image and speech wire formats, so image and audio models attach to
 * those packages. Video has no host package to attach: the xAI protocol rejects
 * CometAPI's uppercase task status and the other video models use their own
 * multipart APIs, so the media_video tool calls CometAPI itself.
 */
const GROK_VIDEO_BASE_URL = "https://api.cometapi.com/grok/v1"
const GROK_VIDEO_ID = /^grok-imagine-video/

function mediaPackage(kind: Kind): string | undefined {
  if (kind === "image") return "@opencode/ai/providers/openai-compatible/images"
  if (kind === "audio") return "@opencode/ai/providers/openai-compatible/speech"
  return undefined
}

/** The shorter side of a WxH size, used to pick a resolution tier for Grok. */
function shortSide(size: string): number {
  const parts = size.split("x")
  return Math.min(amount(parts[0], 0), amount(parts[1], 0))
}

/** The multipart body of POST /v1/videos. */
function videoForm(model: string, prompt: string, seconds: number, size: string, image?: string): FormData {
  const form = new FormData()
  form.append("model", model)
  form.append("prompt", prompt)
  form.append("seconds", String(seconds))
  form.append("size", size)
  if (image) form.append("input_reference", image)
  return form
}

/** Reasoning levels OpenCode never offers: the Anthropic route rejects them. */
const ANTHROPIC_SKIP = ["none", "minimal"]

/** Canonical order and the only ids a variant may use. */
const EFFORT_LEVELS = ["none", "minimal", "low", "medium", "high", "xhigh", "max"] as const

/**
 * Levels CometAPI accepts per model, taken from the same registry OpenCode uses
 * for its own models (models.dev), preferring the model maker's own entry.
 * Ids missing here fall back to family rules below.
 */
const REASONING_GROUPS: ReadonlyArray<readonly [readonly string[], readonly string[]]> = [
  [
    ["claude-fable-5", "claude-fable-5-1", "claude-fable-5-2", "claude-opus-5-5", "claude-sonnet-5-5", "gpt-6-astra", "gpt-6.1-sol", "gpt-6.2-astra", "gpt-6.2-sol", "gpt-6.3-astra", "minimax-m2.7", "minimax-m3.1-flash", "minimax-m4-highspeed"],
    ["low", "medium", "high", "xhigh", "max"],
  ],
  [
    ["claude-haiku-5-5", "claude-opus-4-7", "claude-opus-4-8", "claude-opus-5", "claude-sonnet-5", "gpt-5.6", "gpt-5.6-cyber", "gpt-6-luna", "gpt-6-sol", "gpt-6.1-terra"],
    ["none", "low", "medium", "high", "xhigh", "max"],
  ],
  [
    ["deepseek-v4.1-flash", "glm-5.3", "glm-5.3-flash", "glm-5.3-flashx", "glm-5.4", "kimi-k3", "kimi-k3.1-pro"],
    ["low", "high", "max"],
  ],
  [
    ["gemini-3-flash", "gemini-3.1-flash-lite-preview", "gemini-3.5-flash", "gemini-3.6-flash", "gpt-5", "gpt-5-mini", "gpt-5-nano"],
    ["minimal", "low", "medium", "high"],
  ],
  [
    ["gpt-5.2", "gpt-5.3-codex", "gpt-5.4", "gpt-5.4-mini", "gpt-5.4-nano", "gpt-5.5", "grok-4.3"],
    ["none", "low", "medium", "high", "xhigh"],
  ],
  [
    ["gemini-3.1-pro-preview", "gemini-3.7-flash", "gemini-3.8-flash", "gemini-4-argon", "gemini-4-carbon", "minimax-m3"],
    ["low", "medium", "high"],
  ],
  [
    ["claude-haiku-4-5-20251001", "glm-5.2", "kimi-k2.7-code", "qwen3.6-plus", "qwen3.7-max", "qwen3.7-plus"],
    ["none", "high", "max"],
  ],
  [
    ["gemini-4-hydrogen", "gemini-4-neon", "grok-4.5", "grok-4.6", "grok-4.7"],
    ["low", "medium", "high", "xhigh"],
  ],
  [
    ["deepseek-flash", "deepseek-v4-flash", "deepseek-v4-flash-vision-exp", "deepseek-v4-pro", "doubao-seed-evolving"],
    ["none", "low", "high", "max"],
  ],
  [
    ["claude-opus-4-5-20251101", "doubao-seed-2-1-pro-260628", "doubao-seed-2-1-turbo-260628", "gpt-5.1", "mimo-v2.6-pro-ultraspeed"],
    ["none", "low", "medium", "high"],
  ],
  [
    ["claude-opus-4-6", "claude-sonnet-4-6", "mimo-v2.5", "muse-wonder"],
    ["none", "low", "medium", "high", "max"],
  ],
  [
    ["gpt-5.2-pro", "gpt-5.4-pro", "gpt-5.5-pro"],
    ["medium", "high", "xhigh"],
  ],
  [
    ["hy4-flash", "mimo-v2.5-pro", "mimo-v2.6-pro"],
    ["none", "high"],
  ],
  [
    ["qwen3.8-flash", "qwen3.8-max", "qwen3.8-omni-flash"],
    ["none", "low", "medium", "xhigh"],
  ],
  [
    ["qwen4-35b-a3b", "qwen4-max"],
    ["none", "low", "high", "xhigh"],
  ],
  [
    ["auto", "mimo-v2.6-flash"],
    ["none", "minimal", "low", "medium", "high", "xhigh", "max"],
  ],
  [
    ["claude-sonnet-4-5"],
    ["high", "max"],
  ],
  [
    ["muse-ember"],
    ["low", "high"],
  ],
  [
    ["qwen3.8-flash-next"],
    ["low", "medium", "xhigh"],
  ],
  [
    ["hy4"],
    ["none", "low", "high"],
  ],
  [
    ["minimax-m2.5"],
    ["none", "minimal", "low", "medium", "high"],
  ],
]

const REASONING_LEVELS: Record<string, string[]> = (() => {
  const map: Record<string, string[]> = {}
  for (const [ids, levels] of REASONING_GROUPS) {
    for (const id of ids) map[id] = [...levels]
  }
  return map
})()

/** Rules for models the registry does not list, keyed by the model id. */
const FAMILY_LEVELS: ReadonlyArray<readonly [RegExp, readonly string[]]> = [
  [/^claude|fable|mythos/i, ["low", "medium", "high", "xhigh", "max"]],
  [/^gpt|^o[0-9]/i, ["low", "medium", "high"]],
  [/gemini|imagen|nano-banana/i, ["low", "medium", "high"]],
  [/^deepseek/i, ["low", "high", "max"]],
  [/glm/i, ["low", "high", "max"]],
  [/^qwen/i, ["low", "medium", "high"]],
  [/^kimi|moonshot/i, ["low", "high", "max"]],
  [/^grok/i, ["low", "medium", "high"]],
  [/seed|doubao/i, ["low", "medium", "high"]],
  [/minimax/i, ["low", "medium", "high", "xhigh", "max"]],
]

/** Levels to offer for a model id, or nothing when the model cannot reason. */
function defaultLevels(modelID: string): string[] {
  const id = String(modelID ?? "").trim()
  const known = REASONING_LEVELS[id]
  if (known) return [...known]
  for (const [pattern, levels] of FAMILY_LEVELS) {
    if (pattern.test(id)) return [...levels]
  }
  return []
}

/** Only ids OpenCode knows, in canonical order, so a hand-edited file cannot break the picker. */
function validLevels(value: unknown): string[] | undefined {
  if (!Array.isArray(value)) return undefined
  const set = new Set(value.map((item) => String(item).toLowerCase()))
  return EFFORT_LEVELS.filter((level) => set.has(level))
}

/**
 * One variant per level. The provider package decides the option name: the
 * OpenAI-compatible route takes `reasoningEffort`, the Anthropic one `effort`
 * plus adaptive thinking.
 */
function variantFor(providerID: string, level: string): any {
  if (providerID === "cometapi-claude") {
    return {
      id: level,
      settings: { effort: level, thinking: { type: "adaptive", display: "summarized" } },
    }
  }
  return { id: level, settings: { reasoningEffort: level } }
}

function variantsFor(providerID: string, levels: string[]): any[] {
  const skip = providerID === "cometapi-claude" ? ANTHROPIC_SKIP : []
  return levels.filter((level) => !skip.includes(level)).map((level) => variantFor(providerID, level))
}

function applyKind(model: any, kind: Kind) {
  if (kind === "text") {
    model.type = "chat"
    if (!model.capabilities) {
      model.capabilities = { tools: true, input: ["text"], output: ["text"] }
    } else {
      model.capabilities.tools = true
      if (!Array.isArray(model.capabilities.input) || model.capabilities.input.length === 0) {
        model.capabilities.input = ["text"]
      }
      if (!Array.isArray(model.capabilities.output) || model.capabilities.output.length === 0) {
        model.capabilities.output = ["text"]
      }
    }
    return
  }
  // The host serves speech under type "speech" while the catalog calls the kind audio.
  model.type = kind === "audio" ? "speech" : kind
  model.capabilities = {
    ...(model.capabilities ?? {}),
    tools: false,
    input: mediaInput(kind),
    output: [kind],
  }
}

type ProviderSpec = {
  id: string
  name: string
  package: string
  baseURL: string
}

const LEGACY_STORAGE_KEY = "custom-models"
const DEFAULT_PROVIDER = "cometapi"

const DEFAULT_PROVIDERS: readonly ProviderSpec[] = [
  {
    id: "cometapi",
    name: "CometAPI",
    package: "@opencode/ai/providers/openai-compatible",
    baseURL: "https://api.cometapi.com/v1",
  },
  {
    id: "cometapi-claude",
    name: "CometAPI (Anthropic)",
    package: "@opencode/ai/providers/anthropic-compatible",
    // The Anthropic package appends "/messages", and CometAPI serves that under
    // /v1; without it every request 404s with "Invalid URL (POST /messages)".
    baseURL: "https://api.cometapi.com/v1",
  },
]

function configDir(): string {
  const root = process.env.XDG_CONFIG_HOME || join(homedir(), ".config")
  return join(root, "opencode")
}

const STORE = join(configDir(), "cometapi-models.json")
const CREDENTIALS = join(configDir(), "cometapi-credentials.json")
const LEGACY_STORE = fileURLToPath(new URL("./models.json", import.meta.url))

type StoredCredentials = { apiKey?: string; accessToken?: string }

function readCredentials(): StoredCredentials {
  try {
    const parsed = JSON.parse(readFileSync(CREDENTIALS, "utf8").replace(/^\uFEFF/, ""))
    return {
      apiKey: typeof parsed?.apiKey === "string" ? parsed.apiKey.trim() : "",
      accessToken: typeof parsed?.accessToken === "string" ? parsed.accessToken.trim() : "",
    }
  } catch {
    return {}
  }
}

function writeCredentials(value: StoredCredentials) {
  mkdirSync(dirname(CREDENTIALS), { recursive: true })
  const tmp = `${CREDENTIALS}.${process.pid}.tmp`
  writeFileSync(tmp, JSON.stringify({ apiKey: value.apiKey || "", accessToken: value.accessToken || "" }, null, 2), {
    mode: 0o600,
  })
  renameSync(tmp, CREDENTIALS)
  // Best effort: the write mode already asks for 0600, but umask or an existing
  // file can widen it.
  try {
    chmodSync(CREDENTIALS, 0o600)
  } catch {
    // Windows and some filesystems ignore POSIX modes.
  }
}

function keyHint(value: string): string {
  if (!value) return ""
  const tail = value.slice(-4)
  return (value.startsWith("sk-") ? "sk-" : "") + "…" + tail
}

/** The public catalog does not always fill model_type; fall back to features and names. */
function catalogKind(item: any): Kind {
  const type = String(item?.model_type ?? "").toLowerCase()
  if (type === "chat" || type === "text") return "text"
  if (type === "image" || type === "video" || type === "audio") return type
  const features = Array.isArray(item?.features) ? item.features.map((value: any) => String(value).toLowerCase()) : []
  if (features.some((value: string) => value.includes("text-to-speech") || value.includes("text-to-audio"))) return "audio"
  if (
    features.some(
      (value: string) =>
        value.includes("text-to-image") || value.includes("image-to-image") || value.includes("image-generation"),
    )
  ) {
    return "image"
  }
  if (
    features.some(
      (value: string) =>
        value.includes("text-to-video") || value.includes("image-to-video") || value.includes("video-generation"),
    )
  ) {
    return "video"
  }
  const text = `${item?.id ?? ""} ${item?.name ?? ""} ${item?.provider ?? ""}`.toLowerCase()
  if (/(flux|seedream|seededit|dall-e|imagen|midjourney|ideogram|recraft|bria|nano-banana|image)/.test(text)) {
    return "image"
  }
  if (/(kling|veo|sora|runway|wan-|vidu|seedance|hailuo|pixverse|luma|video)/.test(text)) return "video"
  if (/(tts|speech|audio|suno|music|eleven)/.test(text)) return "audio"
  return "text"
}

function catalogPrice(pricing: any): string {
  if (!pricing || typeof pricing !== "object") return ""
  if (pricing.per_request != null) return `$${pricing.per_request} / запрос`
  if (pricing.per_second != null) return `$${pricing.per_second} / сек`
  const input = pricing.input
  const output = pricing.output
  if (input == null && output == null) return ""
  const parts: string[] = []
  if (input != null) parts.push(`in $${input}`)
  if (output != null) parts.push(`out $${output}`)
  return parts.join(" · ") + (pricing.currency ? ` ${pricing.currency}` : "")
}

function catalogFamily(item: any): string {
  if (item?.provider) return String(item.provider)
  return "Другое"
}

/** CometAPI serves Claude models through the Anthropic-format provider. */
function catalogRoute(item: any): string {
  const text = `${item?.id ?? ""} ${item?.name ?? ""} ${item?.provider_code ?? ""} ${item?.provider ?? ""}`.toLowerCase()
  if (/claude|anthropic|sonnet|opus|haiku/.test(text)) return "cometapi-claude"
  return "cometapi"
}

let catalogCache: { at: number; models: any[] } | undefined

function clean(entry: Entry): Entry {
  const out: Entry = { id: String(entry.id).trim() }
  if (entry.provider) out.provider = String(entry.provider)
  if (entry.modelID) out.modelID = String(entry.modelID)
  if (entry.name) out.name = String(entry.name)
  if (isKind(entry.kind)) out.kind = entry.kind
  if (typeof entry.context === "number") out.context = entry.context
  if (typeof entry.output === "number") out.output = entry.output
  const levels = validLevels(entry.levels)
  if (levels !== undefined) out.levels = levels
  return out
}

function sanitize(value: unknown): Entry[] {
  if (!Array.isArray(value)) return []
  return value
    .filter((item) => item && typeof item.id === "string" && item.id.trim() !== "")
    .map((item: any) => clean(item))
}

function read(file: string): Entry[] {
  try {
    const text = readFileSync(file, "utf8").replace(/^\uFEFF/, "")
    return sanitize(JSON.parse(text))
  } catch {
    return []
  }
}

function write(file: string, entries: Entry[]) {
  mkdirSync(dirname(file), { recursive: true })
  const tmp = `${file}.${process.pid}.tmp`
  writeFileSync(tmp, JSON.stringify(entries.map(clean), null, 2))
  // Rename is atomic, so another window watching the file never reads a half-written list.
  renameSync(tmp, file)
}

function same(a: Entry[], b: Entry[]) {
  return JSON.stringify(a) === JSON.stringify(b)
}

function merge(base: Entry[], extra: Entry[]) {
  const out = [...base]
  for (const entry of extra) {
    const providerID = entry.provider ?? DEFAULT_PROVIDER
    const found = out.findIndex((item) => (item.provider ?? DEFAULT_PROVIDER) === providerID && item.id === entry.id)
    if (found === -1) out.push(entry)
    else out[found] = { ...out[found], ...entry }
  }
  return out
}

function dto(entry: Entry) {
  const kind = entry.kind ?? "text"
  const provider = entry.provider ?? DEFAULT_PROVIDER
  // Offer only what variantsFor would really create, so the page and the picker agree.
  const available = kind === "text" ? variantsFor(provider, defaultLevels(entry.modelID ?? entry.id)).map((v) => v.id) : []
  const out: Record<string, unknown> = {
    provider,
    id: entry.id,
    modelID: entry.modelID ?? entry.id,
    kind,
    levels: (entry.levels ?? available).filter((level) => available.includes(level)),
    availableLevels: available,
  }
  if (entry.name) out.name = entry.name
  if (typeof entry.context === "number") out.context = entry.context
  if (typeof entry.output === "number") out.output = entry.output
  return out
}

function num(value: unknown): number | undefined {
  if (typeof value === "number" && Number.isFinite(value) && value > 0) return Math.floor(value)
  if (typeof value === "string" && value.trim() !== "") {
    const parsed = Number(value.replace(/[\s_,]/g, ""))
    if (Number.isFinite(parsed) && parsed > 0) return Math.floor(parsed)
  }
  return undefined
}

function fmt(value: number | undefined): string {
  return typeof value === "number" ? String(value) : "provider default"
}

const QUERY_URL = "https://query.cometapi.com/user/quota"
const API_BASE = "https://api.cometapi.com"
const CATALOG_URL = `${API_BASE}/api/models`
const CATALOG_TTL = 10 * 60 * 1000
/**
 * The catalog is the same for everyone, so the last good copy lives on disk
 * too: a CometAPI outage at app start must not leave the page empty.
 */
const CATALOG_CACHE_FILE = join(configDir(), "cometapi-catalog.json")

function readCatalogCache(): { at: number; models: any[] } | undefined {
  try {
    const parsed = JSON.parse(readFileSync(CATALOG_CACHE_FILE, "utf8"))
    if (typeof parsed?.at === "number" && Array.isArray(parsed?.models) && parsed.models.length > 0) {
      return { at: parsed.at, models: parsed.models }
    }
  } catch {
    return undefined
  }
  return undefined
}

function writeCatalogCache(value: { at: number; models: any[] }) {
  try {
    const tmp = CATALOG_CACHE_FILE + "." + process.pid + ".tmp"
    writeFileSync(tmp, JSON.stringify(value))
    renameSync(tmp, CATALOG_CACHE_FILE)
  } catch {}
}
/** CometAPI reports key grants in quota units; 1 USD = 500 000 units. */
const QUOTA_PER_USD = 500000
const BALANCE_TIMEOUT = 15000

/** Read a number from JSON without assuming it is already one. */
function amount(value: unknown, fallback = 0): number {
  if (typeof value === "number" && Number.isFinite(value)) return value
  if (typeof value === "string" && value.trim() !== "") {
    const parsed = Number(value.replace(/[\s_,]/g, ""))
    if (Number.isFinite(parsed)) return parsed
  }
  return fallback
}

function round6(value: number): number {
  return Math.round(value * 1e6) / 1e6
}

function dayString(date: Date): string {
  return date.toISOString().slice(0, 10)
}

/** Never put the URL in an error: the balance query carries the API key in it. */
async function fetchJSON(url: string, headers: Record<string, string>, label: string): Promise<any> {
  let response: Response
  try {
    response = await fetch(url, {
      headers: { accept: "application/json", ...headers },
      signal: AbortSignal.timeout(BALANCE_TIMEOUT),
    })
  } catch (error) {
    const name = error instanceof Error ? error.name : ""
    throw new Error(`${label}: ${name === "TimeoutError" ? "истекло время ожидания" : "нет связи с CometAPI"}`)
  }
  if (!response.ok) throw new Error(`${label}: HTTP ${response.status}`)
  try {
    return await response.json()
  } catch {
    throw new Error(`${label}: некорректный ответ`)
  }
}

/** Account stats need a personal access token; accept both header styles CometAPI uses. */
async function fetchStats(token: string): Promise<any> {
  const url = `${API_BASE}/api/user/self/stats`
  let last = "токен отклонён"
  for (const header of [`Bearer ${token}`, token]) {
    try {
      const response = await fetch(url, {
        headers: { accept: "application/json", authorization: header },
        signal: AbortSignal.timeout(BALANCE_TIMEOUT),
      })
      if (response.ok) return await response.json()
      last = `HTTP ${response.status}`
      if (response.status !== 401 && response.status !== 403) break
    } catch (error) {
      last = error instanceof Error && error.name === "TimeoutError" ? "истекло время ожидания" : "нет связи с CometAPI"
    }
  }
  throw new Error(`Статистика: ${last}`)
}

/** The console key list, so revoked keys from the usage history are not shown. */
async function fetchTokens(token: string): Promise<any[]> {
  const url = `${API_BASE}/api/token/?p=0&size=100`
  let last = "токен отклонён"
  for (const header of [token, `Bearer ${token}`]) {
    try {
      const response = await fetch(url, {
        headers: { accept: "application/json", authorization: header },
        signal: AbortSignal.timeout(BALANCE_TIMEOUT),
      })
      if (response.ok) {
        const data: any = await response.json()
        return Array.isArray(data?.data?.items) ? data.data.items : []
      }
      last = `HTTP ${response.status}`
      if (response.status !== 401 && response.status !== 403) break
    } catch (error) {
      last = error instanceof Error && error.name === "TimeoutError" ? "истекло время ожидания" : "нет связи с CometAPI"
    }
  }
  throw new Error(`Список ключей: ${last}`)
}

function dailyRows(data: any): { date: string; used: number; requests: number }[] {
  const raw = data?.daily_quota
  if (!raw || typeof raw !== "object") return []
  const days: { date: string; used: number; requests: number }[] = []
  for (const [key, entries] of Object.entries(raw)) {
    const list = Array.isArray(entries) ? entries : []
    const used = list.reduce((sum: number, item: any) => sum + amount(item?.quota_used), 0)
    const requests = list.reduce((sum: number, item: any) => sum + amount(item?.request_count), 0)
    days.push({ date: String(key).slice(0, 10), used: round6(used), requests: Math.floor(requests) })
  }
  return days.sort((a, b) => a.date.localeCompare(b.date))
}

/** Hourly per-model buckets from /api/data/self, grouped into CometAPI's UTC+8 days. */
function modelUsageRows(rows: any[]): { date: string; name: string; used: number }[] {
  const out: { date: string; name: string; used: number }[] = []
  for (const item of rows) {
    const created = amount(item?.created_at)
    const name = String(item?.model_name ?? "").trim()
    if (!created || !name) continue
    const ms = created > 1e12 ? created : created * 1000
    out.push({
      date: new Date(ms + 8 * 3600000).toISOString().slice(0, 10),
      name,
      used: round6(amount(item?.quota) / QUOTA_PER_USD),
    })
  }
  return out
}

/** Per-model spend needs the account token; query.cometapi.com has only per-token totals. */
async function fetchModelUsage(token: string, startDate: string, endDate: string): Promise<any[]> {
  const start = Date.parse(`${startDate}T00:00:00+08:00`)
  const end = Date.parse(`${endDate}T23:59:59+08:00`)
  if (!Number.isFinite(start) || !Number.isFinite(end) || end < start) return []
  const urls: string[] = []
  const chunk = 31 * 86400000
  for (let from = start; from <= end; from += chunk) {
    const to = Math.min(end, from + chunk - 1000)
    urls.push(
      `${API_BASE}/api/data/self?start_timestamp=${Math.floor(from / 1000)}&end_timestamp=${Math.floor(to / 1000)}`,
    )
  }
  const pages = await Promise.all(
    urls.map(async (url) => {
      let last = "токен отклонён"
      for (const header of ["Bea" + "rer " + token, token]) {
        try {
          const response = await fetch(url, {
            headers: { accept: "application/json", authorization: header },
            signal: AbortSignal.timeout(BALANCE_TIMEOUT),
          })
          if (response.ok) {
            const data: any = await response.json().catch(() => null)
            return Array.isArray(data?.data) ? data.data : []
          }
          last = `HTTP ${response.status}`
          if (response.status !== 401 && response.status !== 403) break
        } catch (error) {
          last = error instanceof Error && error.name === "TimeoutError" ? "истекло время ожидания" : "нет связи с CometAPI"
        }
      }
      throw new Error(`Расход по моделям: ${last}`)
    }),
  )
  return pages.flat()
}

const PLUGIN_ID = "cometapi.model-manager"

function pluginVersion(): string {
  try {
    const file = new URL("./package.json", import.meta.url)
    const parsed = JSON.parse(readFileSync(file, "utf8"))
    return typeof parsed.version === "string" ? parsed.version : "0.0.0"
  } catch {
    return "0.0.0"
  }
}

function compareVersions(a: string, b: string): number {
  const left = a.replace(/^v/, "").split(".").map((part) => parseInt(part, 10) || 0)
  const right = b.replace(/^v/, "").split(".").map((part) => parseInt(part, 10) || 0)
  for (let i = 0; i < 3; i += 1) {
    const diff = (left[i] ?? 0) - (right[i] ?? 0)
    if (diff !== 0) return diff
  }
  return 0
}

function packageName(target: string): string {
  const match = target.match(/^((?:@[^/]+\/)?[^@]+)(?:@.*)?$/)
  return match ? match[1] : target
}

function gitRepo(target: string): { owner: string; repo: string; ref: string } | undefined {
  let rest = target.replace(/^git\+/, "").replace(/^github:/, "https://github.com/")
  const hash = rest.indexOf("#")
  const ref = hash >= 0 ? rest.slice(hash + 1) || "HEAD" : "HEAD"
  rest = (hash >= 0 ? rest.slice(0, hash) : rest).replace(/::path:.*$/, "").replace(/\.git$/, "")
  const parts = rest.replace(/^https?:\/\//, "").split("/")
  const owner = parts[1]
  const repo = parts[2]
  if (!owner || !repo) return undefined
  return { owner, repo, ref }
}

/** Remove `//` and block comments without touching URLs inside strings. */
function stripJsonComments(text: string): string {
  let out = ""
  let inString = false
  let escaped = false
  for (let i = 0; i < text.length; i += 1) {
    const char = text[i]
    const next = text[i + 1]
    if (inString) {
      out += char
      if (escaped) escaped = false
      else if (char === "\\") escaped = true
      else if (char === '"') inString = false
      continue
    }
    if (char === '"') {
      inString = true
      out += char
      continue
    }
    if (char === "/" && next === "/") {
      while (i < text.length && text[i] !== "\n") i += 1
      out += "\n"
      continue
    }
    if (char === "/" && next === "*") {
      i += 2
      while (i < text.length && !(text[i] === "*" && text[i + 1] === "/")) i += 1
      i += 1
      continue
    }
    out += char
  }
  return out
}

function providerIDsInConfig(files: readonly string[]): Set<string> {
  const ids = new Set<string>()
  for (const file of files) {
    try {
      const text = stripJsonComments(readFileSync(file, "utf8").replace(/^\uFEFF/, ""))
      const parsed = JSON.parse(text)
      const providers = parsed?.providers
      if (providers && typeof providers === "object") {
        for (const key of Object.keys(providers)) ids.add(key)
      }
    } catch {
      // Missing or unparsable config: nothing to learn from it.
    }
  }
  return ids
}

export default Plugin.define({
  id: "cometapi.model-manager",
  async setup(ctx) {
    const options = (ctx.options ?? {}) as Record<string, unknown>
    const apiKeyEnv = typeof options.apiKeyEnv === "string" && options.apiKeyEnv ? options.apiKeyEnv : "COMETAPI_API_KEY"
    const accessTokenEnv =
      typeof options.accessTokenEnv === "string" && options.accessTokenEnv
        ? options.accessTokenEnv
        : "COMETAPI_ACCESS_TOKEN"
    const storedCredentials = readCredentials()
    const optionApiKey = typeof options.apiKey === "string" ? options.apiKey.trim() : ""
    const optionAccessToken = typeof options.accessToken === "string" ? options.accessToken.trim() : ""
    const envApiKey = process.env[apiKeyEnv] || process.env.COMETAPI_API_KEY || ""
    const envAccessToken = process.env[accessTokenEnv] || process.env.COMETAPI_ACCESS_TOKEN || ""
    let apiKey = optionApiKey || storedCredentials.apiKey || envApiKey
    let apiKeySource = optionApiKey ? "options" : storedCredentials.apiKey ? "file" : envApiKey ? "env" : "none"
    let accessToken = optionAccessToken || storedCredentials.accessToken || envAccessToken
    let accessTokenSource = optionAccessToken
      ? "options"
      : storedCredentials.accessToken
        ? "file"
        : envAccessToken
          ? "env"
          : "none"
    const openaiBaseURL =
      typeof options.baseURL === "string" && options.baseURL ? options.baseURL : DEFAULT_PROVIDERS[0].baseURL
    const anthropicBaseURL =
      typeof options.anthropicBaseURL === "string" && options.anthropicBaseURL
        ? options.anthropicBaseURL
        : DEFAULT_PROVIDERS[1].baseURL
    const providers: ProviderSpec[] = [
      { ...DEFAULT_PROVIDERS[0], baseURL: openaiBaseURL },
      { ...DEFAULT_PROVIDERS[1], baseURL: anthropicBaseURL },
    ]

    // Register the CometAPI providers when the config does not define them, so a
    // fresh machine works without editing the config. The key comes from the
    // environment or plugin options when it is set.
    const configFiles = [
      join(configDir(), "opencode.json"),
      join(configDir(), "opencode.jsonc"),
      join(ctx.location.directory, "opencode.json"),
      join(ctx.location.directory, "opencode.jsonc"),
      join(ctx.location.directory, ".opencode", "opencode.json"),
      join(ctx.location.directory, ".opencode", "opencode.jsonc"),
    ]
    const configuredProviders = providerIDsInConfig(configFiles)
    // Providers registered here are owned by the saved model list: a model that was
    // removed from the list must disappear from the picker instead of lingering.
    const managedProviders = new Set(
      providers.map((provider) => provider.id).filter((id) => !configuredProviders.has(id)),
    )
    const pluginProviders = new Set<string>()
    let addedByPlugin = false
    await ctx.provider.transform((editor) => {
      for (const provider of providers) {
        if (configuredProviders.has(provider.id)) continue
        const existing = editor.get(provider.id)
        if (existing) {
          // A key added from the dashboard must reach the provider this plugin
          // registered a moment ago.
          if (pluginProviders.has(provider.id)) {
            editor.update(provider.id, (draft: any) => {
              const settings = {
                ...(draft.settings ?? {}),
                baseURL: provider.baseURL,
                provider: provider.id,
              }
              if (apiKey) settings.apiKey = apiKey
              else delete settings.apiKey
              draft.settings = settings
            })
          }
          continue
        }
        pluginProviders.add(provider.id)
        addedByPlugin = true
        editor.add({
          info: {
            ...Provider.Info.empty(Provider.ID.make(provider.id)),
            name: provider.name,
            activation: "enabled",
            package: provider.package,
            settings: apiKey
              ? { baseURL: provider.baseURL, provider: provider.id, apiKey }
              : { baseURL: provider.baseURL, provider: provider.id },
          } as any,
          models: [],
        })
      }
    })

    let entries: Entry[] = read(STORE)

    // Older versions kept the list beside the plugin or in location-scoped plugin
    // storage. Import both once, then keep everything in the config directory.
    if (entries.length === 0 && existsSync(LEGACY_STORE)) {
      const legacy = read(LEGACY_STORE)
      if (legacy.length > 0) {
        entries = legacy
        write(STORE, entries)
      }
    }
    try {
      const legacy = sanitize(await ctx.storage.get(LEGACY_STORAGE_KEY))
      if (legacy.length > 0) {
        const merged = merge(entries, legacy)
        if (!same(merged, entries)) {
          entries = merged
          write(STORE, entries)
        }
        await ctx.storage.set(LEGACY_STORAGE_KEY, [] as any)
      }
    } catch (error) {
      console.error("[cometapi-models] legacy migration failed", error)
    }

    const groups = () => {
      const map = new Map<string, Entry[]>()
      for (const entry of entries) {
        const providerID = entry.provider ?? DEFAULT_PROVIDER
        const list = map.get(providerID) ?? []
        list.push(entry)
        map.set(providerID, list)
      }
      return map
    }

    const persist = () => {
      write(STORE, entries)
    }

    const reload = async () => {
      try {
        await ctx.provider.reload()
        await ctx.model.reload()
      } catch (error) {
        console.error("[cometapi-models] reload failed", error)
      }
    }

    const credentialStatus = (value: string, source: string) => ({
      set: Boolean(value),
      hint: value ? keyHint(value) : "",
      source: value ? source : "none",
    })

    const credentialsDTO = () => ({
      apiKey: credentialStatus(apiKey, apiKeySource),
      accessToken: credentialStatus(accessToken, accessTokenSource),
      path: CREDENTIALS,
    })

    /** Keys entered in Settings are stored next to the model list, never in opencode.json. */
    const updateCredentials = async (input: any) => {
      const next = readCredentials()
      let changed = false
      let providerChanged = false
      if (input?.clearApiKey) {
        next.apiKey = ""
        changed = true
        providerChanged = true
      } else if (typeof input?.apiKey === "string" && input.apiKey.trim()) {
        next.apiKey = input.apiKey.trim()
        changed = true
        providerChanged = true
      }
      if (input?.clearAccessToken) {
        next.accessToken = ""
        changed = true
      } else if (typeof input?.accessToken === "string" && input.accessToken.trim()) {
        next.accessToken = input.accessToken.trim()
        changed = true
      }
      if (changed) writeCredentials(next)
      apiKey = optionApiKey || next.apiKey || envApiKey
      apiKeySource = optionApiKey ? "options" : next.apiKey ? "file" : envApiKey ? "env" : "none"
      accessToken = optionAccessToken || next.accessToken || envAccessToken
      accessTokenSource = optionAccessToken ? "options" : next.accessToken ? "file" : envAccessToken ? "env" : "none"
      if (providerChanged) await reload()
      return credentialsDTO()
    }

    // Other windows and locations keep their own plugin instance: watch the file
    // so a model added anywhere shows up in every model picker.
    watchFile(STORE, { interval: 1000 }, () => {
      const next = read(STORE)
      if (same(next, entries)) return
      entries = next
      void reload()
    })

    const apply = async () => {
      persist()
      await reload()
    }

    /** Add or update one entry. Shared by the settings page and the agent tools. */
    const upsert = async (input: any) => {
      const id = String(input?.id ?? "").trim()
      if (!id) throw new Error("id is required")
      const providerID = String(input?.provider ?? DEFAULT_PROVIDER).trim() || DEFAULT_PROVIDER
      const existing = entries.find(
        (entry) => (entry.provider ?? DEFAULT_PROVIDER) === providerID && entry.id === id,
      )
      const target: Entry = existing ?? { provider: providerID, id }
      if (!existing) entries.push(target)
      target.provider = providerID
      if (typeof input?.modelID === "string" && input.modelID.trim()) target.modelID = input.modelID.trim()
      if (typeof input?.name === "string" && input.name.trim()) target.name = input.name.trim()
      if (isKind(input?.kind)) target.kind = input.kind
      if (input?.clearContext) delete target.context
      else {
        const context = num(input?.context)
        if (context !== undefined) target.context = context
      }
      if (input?.clearOutput) delete target.output
      else {
        const output = num(input?.output)
        if (output !== undefined) target.output = output
      }
      if (input?.clearLevels) delete target.levels
      else {
        const levels = validLevels(input?.levels)
        if (levels !== undefined) target.levels = levels
        else if (target.kind !== "image" && target.kind !== "video" && target.kind !== "audio") {
          // New or untouched entry: offer the levels CometAPI accepts for it.
          target.levels = defaultLevels(target.modelID ?? id)
        }
      }
      await apply()
      return target
    }

    const drop = async (input: any) => {
      const id = String(input?.id ?? "").trim()
      const providerID = String(input?.provider ?? DEFAULT_PROVIDER).trim() || DEFAULT_PROVIDER
      const index = entries.findIndex(
        (entry) => (entry.provider ?? DEFAULT_PROVIDER) === providerID && entry.id === id,
      )
      if (index === -1) return false
      entries.splice(index, 1)
      await apply()
      return true
    }

    const currentVersion = pluginVersion()
    const configuredTarget =
      typeof (options.update as any)?.target === "string" ? String((options.update as any).target).trim() : ""

    const updateTarget = async (): Promise<string | undefined> => {
      if (configuredTarget) return configuredTarget
      try {
        const response: any = await ctx.plugin.list()
        const list = Array.isArray(response) ? response : (response?.data ?? [])
        const self = list.find((item: any) => item?.id === PLUGIN_ID)
        const source = self?.source
        if (source?.type === "package" && typeof source.target === "string") return source.target
      } catch (error) {
        console.error("[cometapi-models] plugin.list failed", error)
      }
      return undefined
    }

    const checkUpdate = async () => {
      const own = await updateTarget()
      if (!own) {
        return {
          source: "local",
          target: "",
          version: currentVersion,
          latest: "",
          available: false,
          detail: `Локальная установка ${currentVersion}. Автообновление работает для пакета из npm или git-репозитория.`,
        }
      }
      if (/^(github:|git\+|https?:\/\/.*\.git)/i.test(own)) {
        const repo = gitRepo(own)
        if (!repo) {
          return {
            source: "git",
            target: own,
            version: currentVersion,
            latest: "",
            available: false,
            detail: "Не удалось разобрать адрес git-репозитория.",
          }
        }
        try {
          const response = await fetch(
            `https://api.github.com/repos/${repo.owner}/${repo.repo}/commits/${encodeURIComponent(repo.ref)}`,
            { headers: { accept: "application/vnd.github+json", "user-agent": "opencode-cometapi-models" } },
          )
          if (!response.ok) {
            return {
              source: "git",
              target: own,
              version: currentVersion,
              latest: "",
              available: false,
              detail: `GitHub вернул ${response.status}: проверьте адрес репозитория.`,
            }
          }
          const data: any = await response.json()
          const sha = String(data?.sha ?? "").slice(0, 7)
          const date = String(data?.commit?.committer?.date ?? "").slice(0, 10)
          return {
            source: "git",
            target: own,
            version: currentVersion,
            latest: sha,
            available: false,
            detail: `Последний коммит ${sha}${date ? " от " + date : ""}. OpenCode обновит плагин по кнопке «Обновить».`,
          }
        } catch (error) {
          return {
            source: "git",
            target: own,
            version: currentVersion,
            latest: "",
            available: false,
            detail: `Не удалось проверить git: ${error instanceof Error ? error.message : String(error)}`,
          }
        }
      }
      const name = packageName(own)
      try {
        const response = await fetch(
          `https://registry.npmjs.org/${encodeURIComponent(name).replace("%2F", "/")}/latest`,
          { headers: { accept: "application/json" } },
        )
        if (!response.ok) {
          return {
            source: "npm",
            target: own,
            version: currentVersion,
            latest: "",
            available: false,
            detail: `npm вернул ${response.status}: пакет ${name} ещё не опубликован?`,
          }
        }
        const data: any = await response.json()
        const latest = String(data?.version ?? "")
        const available = latest !== "" && compareVersions(latest, currentVersion) > 0
        return {
          source: "npm",
          target: own,
          version: currentVersion,
          latest,
          available,
          detail: available
            ? `Доступна версия ${latest} (у вас ${currentVersion}). Нажмите «Обновить».`
            : `Установлена последняя версия ${currentVersion}.`,
        }
      } catch (error) {
        return {
          source: "npm",
          target: own,
          version: currentVersion,
          latest: "",
          available: false,
          detail: `Не удалось проверить npm: ${error instanceof Error ? error.message : String(error)}`,
        }
      }
    }

    await ctx.model.transform((editor) => {
      // Outside entries added through the model picker belong to OpenCode, not to
      // the plugin: they stay visible but are never overridden from the store.
      const saved = new Set<string>()
      for (const [providerID, list] of groups()) {
        for (const entry of list) saved.add(providerID + "\u0000" + entry.id)
        for (const entry of list) {
          const kind = entry.kind ?? "text"
          const context = kind === "text" && typeof entry.context === "number" ? entry.context : undefined
          const output = kind === "text" && typeof entry.output === "number" ? entry.output : undefined
          const model = editor.get(providerID, entry.id) as any
          if (model) {
            if (entry.name) model.name = entry.name
            if (entry.modelID) model.modelID = Model.ID.make(entry.modelID)
            applyKind(model, kind)
            const pkg = mediaPackage(kind)
            if (pkg) model.package = pkg
            else if (model.package) delete model.package
            if (kind === "text") {
              model.variants = variantsFor(providerID, entry.levels ?? defaultLevels(entry.modelID ?? entry.id))
            }
            if (!model.limit) model.limit = {}
            if (context !== undefined) model.limit.context = context
            if (output !== undefined) model.limit.output = output
            continue
          }
          // New model: an update on a missing ID creates it under an available provider.
          editor.update(providerID, entry.id, (draft: any) => {
            draft.modelID = Model.ID.make(entry.modelID ?? entry.id)
            draft.name = entry.name ?? entry.id
            draft.enabled = true
            applyKind(draft, kind)
            const pkg = mediaPackage(kind)
            if (pkg) draft.package = pkg
            else delete draft.package
            if (kind === "text") {
              draft.variants = variantsFor(providerID, entry.levels ?? defaultLevels(entry.modelID ?? entry.id))
            }
            if (!draft.limit) draft.limit = {}
            if (context !== undefined) draft.limit.context = context
            if (output !== undefined) draft.limit.output = output
          })
        }
      }
      // A provider the plugin registered starts empty, so every model on it came
      // from the store. Dropping the absent ones keeps the picker in sync with the
      // settings page right after «Удалить».
      for (const providerID of managedProviders) {
        for (const model of editor.list(providerID)) {
          const id = String(model.id ?? "")
          if (id && !saved.has(providerID + "\u0000" + id)) editor.remove(providerID, id)
        }
      }
    })

    /**
     * Account dashboard data. The balance query works with the API key alone; the
     * monthly stats block additionally uses COMETAPI_ACCESS_TOKEN when it is set.
     */
    const loadBalance = async (input: unknown) => {
      const days = Math.min(365, Math.max(1, Math.floor(amount(input, 30)) || 30))
      const fetchedAt = new Date().toISOString()
      let key = {
        name: "",
        unlimited: false,
        used: 0,
        available: -1,
        expiresAt: 0,
        modelLimits: [] as string[],
      }
      let stats = {
        available: false,
        monthUsage: 0,
        monthTopup: 0,
        monthRequests: 0,
        successRate: 0,
        predictedDays: 0,
      }
      let statsBalance: number | undefined
      if (!apiKey) {
        return {
          ok: false,
          configured: false,
          message: `Ключ CometAPI не найден. Задайте ${apiKeyEnv} или options.apiKey.`,
          fetchedAt,
          username: "",
          balance: 0,
          totalUsed: 0,
          requests: 0,
          periodDays: days,
          periodUsed: 0,
          periodRequests: 0,
          key,
          keysFromConsole: false,
          keys: [] as { name: string; used: number; remaining: number }[],
          daily: [] as { date: string; used: number; requests: number; models: { name: string; used: number }[] }[],
          stats,
          warnings: [] as string[],
        }
      }

      const end = new Date()
      const start = new Date(end.getTime() - (days - 1) * 86400000)
      const query = (extra: Record<string, string> = {}) => {
        const params = new URLSearchParams({ key: apiKey, ...extra })
        return `${QUERY_URL}?${params.toString()}`
      }
      const statsTask = accessToken ? fetchStats(accessToken) : Promise.resolve(undefined)
      const tokensTask = accessToken ? fetchTokens(accessToken) : Promise.resolve(undefined)
      const usageTask = accessToken
        ? fetchModelUsage(accessToken, dayString(start), dayString(end))
        : Promise.resolve([] as any[])
      const [summaryResult, dailyResult, keyResult, statsResult, tokensResult, usageResult] = await Promise.allSettled([
        fetchJSON(query(), {}, "Баланс"),
        fetchJSON(query({ start_date: dayString(start), end_date: dayString(end) }), {}, "Расход по дням"),
        fetchJSON(`${API_BASE}/api/usage/token`, { authorization: `Bearer ${apiKey}` }, "Ключ"),
        statsTask,
        tokensTask,
        usageTask,
      ])

      const warnings: string[] = []
      const reason = (result: PromiseSettledResult<any>) =>
        result.status === "rejected" ? (result.reason instanceof Error ? result.reason.message : String(result.reason)) : ""

      const summary = summaryResult.status === "fulfilled" ? (summaryResult.value ?? {}) : {}

      const dailyBase = dailyResult.status === "fulfilled" ? dailyRows(dailyResult.value) : []
      if (dailyResult.status === "rejected") warnings.push(reason(dailyResult))

      const usageByDay = new Map<string, Map<string, number>>()
      if (usageResult.status === "fulfilled") {
        for (const row of modelUsageRows(usageResult.value)) {
          let models = usageByDay.get(row.date)
          if (!models) {
            models = new Map()
            usageByDay.set(row.date, models)
          }
          models.set(row.name, (models.get(row.name) ?? 0) + row.used)
        }
      } else if (accessToken) {
        warnings.push(reason(usageResult))
      }
      const daily = dailyBase.map((day) => ({
        ...day,
        models: Array.from((usageByDay.get(day.date) ?? new Map<string, number>()).entries())
          .map(([name, used]) => ({ name, used: round6(used) }))
          .filter((item) => item.used > 0)
          .sort((a, b) => b.used - a.used),
      }))

      let keys = (Array.isArray(summary.keys) ? summary.keys : [])
        .map((item: any) => ({
          name: String(item?.name ?? "без имени"),
          used: round6(amount(item?.used_quota)),
          remaining: round6(amount(item?.remain_quota, -1)),
        }))
        .sort((a: { used: number }, b: { used: number }) => b.used - a.used)

      // The usage service keeps revoked keys in its history. With an access token,
      // read the console's current key list and use it as the source of truth.
      if (accessToken) {
        if (tokensResult.status === "fulfilled" && Array.isArray(tokensResult.value)) {
          keys = tokensResult.value
            .map((item: any) => ({
              name: String(item?.name ?? "без имени"),
              used: round6(amount(item?.used_quota) / QUOTA_PER_USD),
              remaining:
                item?.unlimited_quota || item?.remain_quota == null
                  ? -1
                  : round6(amount(item.remain_quota) / QUOTA_PER_USD),
            }))
            .filter((item: { name: string }) => item.name !== "")
            .sort((a: { used: number }, b: { used: number }) => b.used - a.used)
        } else if (tokensResult.status === "rejected") {
          warnings.push(reason(tokensResult))
        }
      }

      if (keyResult.status === "fulfilled") {
        const data = keyResult.value?.data ?? {}
        key = {
          name: String(data.name ?? ""),
          unlimited: Boolean(data.unlimited_quota),
          used: round6(amount(data.total_used) / QUOTA_PER_USD),
          available: data.total_available == null ? -1 : round6(amount(data.total_available) / QUOTA_PER_USD),
          expiresAt: Math.floor(amount(data.expires_at)),
          modelLimits: Object.entries(data.model_limits ?? {})
            .filter(([, enabled]) => Boolean(enabled))
            .map(([id]) => String(id)),
        }
      } else {
        warnings.push(reason(keyResult))
      }

      if (accessToken) {
        if (statsResult.status === "fulfilled" && statsResult.value?.data) {
          const data = statsResult.value.data
          const accountBalance = amount(data.balance, Number.NaN)
          if (Number.isFinite(accountBalance)) statsBalance = accountBalance
          stats = {
            available: true,
            monthUsage: round6(amount(data.month_usage)),
            monthTopup: round6(amount(data.month_topup)),
            monthRequests: Math.floor(amount(data.month_req_count)),
            successRate: round6(amount(data.month_success_rate)),
            predictedDays: round6(amount(data.predicted_days)),
          }
        } else if (statsResult.status === "rejected") {
          warnings.push(reason(statsResult))
        }
      }

      const periodUsed = round6(daily.reduce((sum, item) => sum + item.used, 0))
      const periodRequests = daily.reduce((sum, item) => sum + item.requests, 0)

      return {
        ok: summaryResult.status === "fulfilled",
        configured: true,
        message: summaryResult.status === "fulfilled" ? "" : reason(summaryResult),
        fetchedAt,
        username: String(summary.username ?? ""),
        balance: round6(statsBalance ?? amount(summary.total_quota)),
        totalUsed: round6(amount(summary.total_used_quota)),
        requests: Math.floor(amount(summary.request_count)),
        periodDays: days,
        periodUsed,
        periodRequests,
        key,
        keysFromConsole:
          Boolean(accessToken) && tokensResult.status === "fulfilled" && Array.isArray(tokensResult.value),
        keys,
        daily,
        stats,
        warnings,
      }
    }

    /** Public CometAPI catalog, cached in memory so the page opens quickly. */
    const loadCatalog = async (input: any) => {
      if (!input?.refresh && catalogCache && Date.now() - catalogCache.at < CATALOG_TTL) {
        return { fetchedAt: new Date(catalogCache.at).toISOString(), models: catalogCache.models }
      }
      let response: any
      let failure: unknown
      for (let attempt = 0; attempt < 3; attempt += 1) {
        try {
          response = await fetchJSON(CATALOG_URL, {}, "Каталог")
          break
        } catch (error) {
          failure = error
          await new Promise((resolve) => setTimeout(resolve, 600 * (attempt + 1)))
        }
      }
      if (!response) {
        const cached = catalogCache ?? readCatalogCache()
        if (cached && cached.models.length > 0) {
          catalogCache = cached
          return { fetchedAt: new Date(cached.at).toISOString(), models: cached.models }
        }
        throw failure instanceof Error ? failure : new Error("Каталог: нет связи с CometAPI")
      }
      const data: any[] = Array.isArray(response?.data) ? response.data : []
      const models = data
        .filter((item: any) => {
          if (!item || !item.id || item.upcoming) return false
          if (String(item.model_type ?? "").toLowerCase() === "embedding") return false
          if (/embedding/i.test(String(item.id))) return false
          return true
        })
        .map((item: any) => {
          const kind = catalogKind(item)
          const route = catalogRoute(item)
          const availableLevels =
            kind === "text" ? variantsFor(route, defaultLevels(String(item.id))).map((variant: any) => variant.id) : []
          return {
            id: String(item.id),
            name: String(item.name || item.id),
            provider: String(item.provider || item.provider_code || ""),
            family: catalogFamily(item),
            route,
            kind,
            levels: availableLevels,
            availableLevels,
            context: item.context_length == null ? 0 : Math.floor(amount(item.context_length)),
            output: item.max_completion_tokens == null ? 0 : Math.floor(amount(item.max_completion_tokens)),
            description: String(item.description || ""),
            features: Array.isArray(item.features) ? item.features.map((value: any) => String(value)) : [],
            pricing: catalogPrice(item.pricing),
          }
        })
      catalogCache = { at: Date.now(), models }
      writeCatalogCache(catalogCache)
      return { fetchedAt: new Date(catalogCache.at).toISOString(), models }
    }

    // RPC used by the settings page in OpenCode Desktop.
    // ---- Media studio (the session side panel) -----------------------------
    /** CometAPI jobs the side panel started, keyed by the id the panel holds. */
    const studioJobs = new Map<string, any>()

    function mediaCacheDir(): string {
      const dir = join(homedir(), ".cache", "opencode", "cometapi-media")
      mkdirSync(dir, { recursive: true })
      return dir
    }

    /** The user's Downloads folder: localized on Linux, %USERPROFILE%\Downloads on Windows. */
    function downloadsDir(): string {
      if (process.platform === "win32") {
        return join(process.env.USERPROFILE || homedir(), "Downloads")
      }
      try {
        const config = process.env.XDG_CONFIG_HOME || join(homedir(), ".config")
        const text = readFileSync(join(config, "user-dirs.dirs"), "utf8")
        const match = text.match(/^XDG_DOWNLOAD_DIR=["']([^"']+)["']/m)
        if (match) {
          const raw = match[1]
          const value = raw === "$HOME" || raw.startsWith("$HOME/") ? homedir() + raw.slice(5) : raw
          if (value.startsWith("/") && !value.includes("$")) return value
        }
      } catch {}
      return join(homedir(), "Downloads")
    }

    /** Generated media lives in Downloads/cometapi-media with one subfolder per kind. */
    function mediaDir(kind: "audio" | "images" | "video"): string {
      const root = join(downloadsDir(), "cometapi-media")
      for (const sub of ["audio", "images", "video"]) mkdirSync(join(root, sub), { recursive: true })
      return join(root, kind)
    }

    let mediaSeq = 0
    function saveGenerated(bytes: Uint8Array, ext: string, prefix: string, dir: string): string {
      // A counter keeps variants made in one millisecond (a batch, parallel batches) apart.
      mediaSeq += 1
      const path = join(dir, prefix + "-" + Date.now() + "-" + mediaSeq + "." + ext)
      writeFileSync(path, bytes)
      return path
    }

    /**
     * A still frame of the video, for the panel's player poster: it shows while the video loads
     * and stays if this app's GStreamer lacks a decoder for the codec (CometAPI delivers H.264).
     * Best effort — without ffmpeg on PATH it returns null and the player simply has no poster.
     */
    async function videoPoster(file: string, out: string): Promise<boolean> {
      try {
        const { spawn } = await import("node:child_process")
        return await new Promise<boolean>((resolve) => {
          const args = [
            "-y", "-v", "error", "-ss", "1", "-i", file,
            "-frames:v", "1", "-vf", "scale='min(720,iw)':-2", "-q:v", "4", out,
          ]
          let done = false
          const finish = (ok: boolean) => {
            if (done) return
            done = true
            resolve(ok)
          }
          const child = spawn("ffmpeg", args, { stdio: "ignore" })
          const timer = setTimeout(() => {
            child.kill("SIGKILL")
            finish(false)
          }, 20000)
          child.once("error", () => {
            clearTimeout(timer)
            finish(false)
          })
          child.once("exit", (code) => {
            clearTimeout(timer)
            finish(code === 0)
          })
        })
      } catch {
        return false
      }
    }

    /** One CometAPI call with a readable failure instead of a raw fetch error. */
    async function cometCall(url: string, init: RequestInit, label: string, timeoutMs = 180000): Promise<Response> {
      if (!apiKey) {
        throw new Error("Ключ CometAPI не найден. Задайте его в Настройки → CometAPI модели или в " + apiKeyEnv + ".")
      }
      let response: Response
      try {
        response = await fetch(url, {
          ...init,
          headers: { authorization: `Bearer ${apiKey}`, accept: "application/json", ...(init.headers ?? {}) },
          signal: AbortSignal.timeout(timeoutMs),
        })
      } catch (error) {
        const name = error instanceof Error ? error.name : ""
        throw new Error("Не удалось связаться с CometAPI" + (name === "TimeoutError" ? ": истекло время ожидания" : "."))
      }
      if (!response.ok) {
        const detail = await response.text().catch(() => "")
        throw new Error(label + ": HTTP " + response.status + (detail ? " — " + detail.replace(/\s+/g, " ").slice(0, 200) : ""))
      }
      return response
    }

    /** The model to send: the panel's pick, else the first saved model of that kind. */
    function studioModel(kind: Kind, wanted: unknown): string {
      const media = entries.filter((entry) => (entry.kind ?? "text") === kind)
      const model =
        (typeof wanted === "string" && wanted.trim()) ||
        media[0]?.modelID ||
        media[0]?.id ||
        (kind === "audio" ? "tts-1" : "")
      if (!model) {
        throw new Error("Нет модели типа " + kind + ": добавьте её в Настройки → CometAPI модели.")
      }
      return model
    }

    const IMAGE_MIME: Record<string, string> = {
      png: "image/png",
      jpg: "image/jpeg",
      jpeg: "image/jpeg",
      webp: "image/webp",
      gif: "image/gif",
      bmp: "image/bmp",
      avif: "image/avif",
    }

    /** One request for up to four pictures: an edit when references are attached, else a plain generation. */
    async function imageBatch(model: string, prompt: string, size: string, count: number, references: string[]) {
      let response: Response
      if (references.length) {
        const form = new FormData()
        form.append("model", model)
        form.append("prompt", prompt)
        if (/^\d+x\d+$/.test(size)) form.append("size", size)
        form.append("n", String(count))
        for (const file of references) {
          const ext = basename(file).slice(basename(file).lastIndexOf(".") + 1).toLowerCase()
          form.append("image[]", new Blob([readFileSync(file)], { type: IMAGE_MIME[ext] || "image/png" }), basename(file))
        }
        // A picture with references takes minutes: the 3-minute default killed a real edit at 159 s.
        response = await cometCall(openaiBaseURL + "/images/edits", { method: "POST", body: form }, "Изображение", 600000)
      } else {
        const body: Record<string, unknown> = { model, prompt, n: count }
        if (/^\d+x\d+$/.test(size)) body.size = size
        response = await cometCall(
          openaiBaseURL + "/images/generations",
          { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) },
          "Изображение",
          600000,
        )
      }
      const payload: any = await response.json().catch(() => null)
      const items = Array.isArray(payload?.data) ? payload.data.slice(0, count) : []
      if (!items.length) throw new Error("CometAPI вернул изображение в неизвестном формате.")
      const paths: string[] = []
      let bytes = 0
      const dir = mediaDir("images")
      for (const item of items) {
        let data: Uint8Array
        if (typeof item?.b64_json === "string" && item.b64_json) {
          data = Buffer.from(item.b64_json, "base64")
        } else if (typeof item?.url === "string" && item.url) {
          const download = await cometCall(item.url, { method: "GET" }, "Изображение", 600000)
          data = new Uint8Array(await download.arrayBuffer())
        } else {
          throw new Error("CometAPI вернул изображение в неизвестном формате.")
        }
        paths.push(saveGenerated(data, "png", "image", dir))
        bytes += data.length
      }
      return { paths, bytes }
    }

    /**
     * Makes 1..16 pictures at once. Batches of four run in parallel: one request never hits a
     * provider's per-call `n` limit, and a full grid arrives sooner than in a single call.
     */
    async function startStudioImage(model: string, prompt: string, size: string, count: number, references: string[]) {
      const total = Math.min(Math.max(Math.round(count) || 1, 1), 16)
      const sizes: number[] = []
      for (let left = total; left > 0; left -= 4) sizes.push(Math.min(left, 4))
      const parts = await Promise.all(sizes.map((n) => imageBatch(model, prompt, size, n, references)))
      const paths = parts.flatMap((part) => part.paths)
      const bytes = parts.reduce((sum, part) => sum + part.bytes, 0)
      return { path: paths[0], paths, bytes }
    }

    async function startStudioSpeech(model: string, text: string, voice: string) {
      const response = await cometCall(
        openaiBaseURL + "/audio/speech",
        {
          method: "POST",
          headers: { "content-type": "application/json", accept: "audio/*" },
          body: JSON.stringify({ model, input: text, voice, response_format: "mp3" }),
        },
        "Аудио",
      )
      const bytes = new Uint8Array(await response.arrayBuffer())
      return { path: saveGenerated(bytes, "mp3", "audio", mediaDir("audio")), bytes: bytes.length }
    }

    async function startStudioVideo(model: string, prompt: string, seconds: number, size: string) {
      const grok = GROK_VIDEO_ID.test(model)
      const response = grok
        ? await cometCall(
            GROK_VIDEO_BASE_URL + "/videos/generations",
            {
              method: "POST",
              headers: { "content-type": "application/json" },
              body: JSON.stringify({
                model,
                prompt,
                duration: seconds,
                resolution: shortSide(size) >= 1080 ? "1080p" : shortSide(size) >= 720 ? "720p" : "480p",
              }),
            },
            "Видео",
          )
        : await cometCall(openaiBaseURL + "/videos", { method: "POST", body: videoForm(model, prompt, seconds, size) }, "Видео")
      const created: any = await response.json().catch(() => null)
      const task = String(created?.id ?? created?.task_id ?? created?.request_id ?? "")
      if (!task) throw new Error("CometAPI не вернул id задачи: " + JSON.stringify(created).slice(0, 200))
      return { grok, task }
    }

    /** Advances one video job the panel is waiting for. */
    async function pollStudioVideo(job: any) {
      if (job.state !== "running") return
      if (Date.now() - job.createdAt > 12 * 60 * 1000) {
        job.state = "error"
        job.error = "Видео не готово за 12 минут — задача осталась на стороне CometAPI."
        return
      }
      let task: any
      try {
        const response = await cometCall(
          (job.grok ? GROK_VIDEO_BASE_URL : openaiBaseURL) + "/videos/" + encodeURIComponent(job.task),
          { method: "GET" },
          "Видео",
        )
        task = await response.json()
      } catch {
        // A transient read failure must not lose a running job; keep polling.
        return
      }
      const status = String(task?.status ?? "").toLowerCase()
      if (typeof task?.progress === "number") job.progress = task.progress
      if (status === "completed" || status === "done") {
        const url = String(task?.video_url || task?.video?.url || "")
        if (!url) {
          job.state = "error"
          job.error = "CometAPI завершил задачу без ссылки на видео."
          return
        }
        try {
          const download = await cometCall(url, { method: "GET" }, "Видео")
          const bytes = new Uint8Array(await download.arrayBuffer())
          job.path = saveGenerated(bytes, "mp4", "video", mediaDir("video"))
          job.bytes = bytes.length
          job.state = "done"
        } catch (error) {
          job.state = "error"
          job.error = "Видео готово, но не скачалось: " + (error instanceof Error ? error.message : String(error))
        }
        return
      }
      if (status === "failed" || status === "error") {
        job.state = "error"
        job.error = "CometAPI сообщил об ошибке задачи: " + JSON.stringify(task?.error ?? "").slice(0, 240)
      }
    }

    await ctx.rpc.register(Models, {
      list: async () => ({ models: entries.map(dto) as any }),
      set: async (input) => {
        await upsert(input)
        return { ok: true }
      },
      remove: async (input) => {
        await drop(input)
        return { ok: true }
      },
      update: async () => checkUpdate(),
      balance: async (input) => loadBalance(input?.days),
      credentials: async () => credentialsDTO(),
      setCredentials: async (input) => updateCredentials(input),
      catalog: async (input) => loadCatalog(input),
      mediaStart: async (input: any) => {
        const kind: Kind = input?.kind === "video" || input?.kind === "audio" ? input.kind : "image"
        const prompt = String(input?.prompt ?? "").trim()
        if (!prompt) throw new Error("Пустой запрос: напишите, что создать.")
        const model = studioModel(kind, input?.model)
        if (kind === "image") {
          const count = Math.round(amount(input?.count, 1))
          const references: string[] = []
          for (const raw of Array.isArray(input?.references) ? input.references : []) {
            const file = String(raw ?? "")
            if (!file) continue
            const ext = basename(file).slice(basename(file).lastIndexOf(".") + 1).toLowerCase()
            if (!IMAGE_MIME[ext]) throw new Error("Референс должен быть картинкой: " + basename(file))
            if (!existsSync(file)) throw new Error("Референс не найден: " + file)
            if (statSync(file).size > 20 * 1024 * 1024) throw new Error("Референс больше 20 МБ: " + basename(file))
            references.push(file)
          }
          const out = await startStudioImage(model, prompt, typeof input?.size === "string" ? input.size : "", count, references)
          return { state: "done", kind, model, path: out.path, paths: out.paths, bytes: out.bytes }
        }
        if (kind === "audio") {
          const voice = typeof input?.voice === "string" && input.voice.trim() ? input.voice.trim() : "alloy"
          const out = await startStudioSpeech(model, prompt, voice)
          return { state: "done", kind, model, path: out.path, bytes: out.bytes }
        }
        const seconds = Math.min(30, Math.max(2, Math.round(amount(input?.seconds, 5))))
        const size =
          typeof input?.size === "string" && /^\d+x\d+$/.test(input.size.trim()) ? input.size.trim() : "1280x720"
        const started = await startStudioVideo(model, prompt, seconds, size)
        const job = "job_" + Date.now() + "_" + Math.random().toString(36).slice(2, 8)
        studioJobs.set(job, { model, grok: started.grok, task: started.task, createdAt: Date.now(), state: "running" })
        return { state: "running", kind, model, job }
      },
      mediaPoll: async (input: any) => {
        const job = studioJobs.get(String(input?.job ?? ""))
        if (!job) return { state: "error", error: "Задача не найдена: запустите создание заново." }
        await pollStudioVideo(job)
        // Only defined fields: the RPC contract validates the output strictly.
        const result: Record<string, unknown> = { state: job.state, kind: "video", model: job.model, job: String(input?.job ?? "") }
        if (job.path) result.path = job.path
        if (job.error) result.error = job.error
        if (typeof job.progress === "number") result.progress = job.progress
        if (job.bytes) result.bytes = job.bytes
        return result as any
      },
      mediaPreview: async (input: any) => {
        const path = String(input?.path ?? "")
        const dir = mediaCacheDir()
        const mediaRoot = join(downloadsDir(), "cometapi-media")
        const inside =
          path.startsWith(dir + "/") ||
          path.startsWith(dir + "\\") ||
          path.startsWith(mediaRoot + "/") ||
          path.startsWith(mediaRoot + "\\")
        const file = basename(path)
        const ext = file.slice(file.lastIndexOf(".") + 1).toLowerCase()
        // References come from wherever the user picked them, so images are let in from outside.
        if (!inside && !IMAGE_MIME[ext]) throw new Error("Файл вне каталога медиа.")
        if (!existsSync(path)) throw new Error("Файл не найден: " + file)
        // The desktop window only loads media from the plugin's own folder (plugin-relative src),
        // and that folder is the manifest's directory (gui/), not the package root.
        const previewDir = join(dirname(fileURLToPath(import.meta.url)), "gui", "preview")
        mkdirSync(previewDir, { recursive: true })
        // Two picked files can share a name: a path tag keeps their previews apart.
        const name = inside ? file : "ref-" + createHash("sha1").update(path).digest("hex").slice(0, 8) + "-" + file.replace(/[^\w.\-]+/g, "_")
        const target = join(previewDir, name)
        copyFileSync(path, target)
        let poster = ""
        if (ext === "mp4" || ext === "webm" || ext === "mov" || ext === "m4v") {
          const still = name.slice(0, name.lastIndexOf(".")) + ".jpg"
          if (await videoPoster(path, join(previewDir, still))) poster = "preview/" + still
        }
        const files = readdirSync(previewDir)
          .map((file) => ({ file, at: statSync(join(previewDir, file)).mtimeMs }))
          .sort((left, right) => right.at - left.at)
        // A grid of up to 16 variants plus up to 16 references must all stay copyable.
        for (const old of files.slice(48)) {
          try {
            unlinkSync(join(previewDir, old.file))
          } catch {}
        }
        return poster ? { src: "preview/" + name, poster } : { src: "preview/" + name }
      },
      provider: async () => {
        let registered = false
        try {
          const response: any = await ctx.provider.list()
          const list = Array.isArray(response) ? response : (response?.data ?? [])
          registered = list.some((item: any) => item?.id === "cometapi")
        } catch {
          registered = false
        }
        const keyLabel =
          apiKeySource === "env"
            ? `из ${apiKeyEnv}`
            : apiKeySource === "file"
              ? "сохранён в плагине"
              : apiKeySource === "options"
                ? "из опций плагина"
                : ""
        const message = addedByPlugin
          ? apiKey
            ? `Провайдер cometapi добавлен плагином, ключ ${keyLabel}.`
            : `Провайдер cometapi добавлен плагином, но ключ не найден. Задайте его в Настройки → CometAPI модели или в ${apiKeyEnv}.`
          : registered
            ? "Провайдер cometapi задан в opencode.json."
            : "Провайдер cometapi не зарегистрирован."
        return { registered, added: addedByPlugin, hasKey: Boolean(apiKey), message }
      },
    })

    await ctx.tool.transform((editor) => {
      editor.namespace({
        name: "models",
        description: "Add custom CometAPI model IDs and change their context or output token limits.",
      })

      editor.add({
        name: "set",
        description:
          "Add a model ID to a provider or update its context window, output token limit and reasoning levels. " +
          "Use it whenever the user asks to add a model, change context tokens, change max output tokens, rename a model, " +
          "or set the thinking / reasoning effort levels offered in the model picker. " +
          "Provider defaults to cometapi; use cometapi-claude for the Anthropic-format provider. " +
          "kind is text for chat, image, video or audio for media generation. " +
          "Existing models from opencode.json can be updated the same way.",
        input: {
          type: "object",
          properties: {
            id: { type: "string", description: "Model ID as used in OpenCode, for example deepseek-v4.1-flash" },
            provider: { type: "string", description: "Provider ID. Defaults to cometapi" },
            kind: {
              type: "string",
              enum: ["text", "image", "video", "audio"],
              description: "text for chat, or image/video/audio for media generation. Defaults to text",
            },
            modelID: { type: "string", description: "Model ID sent to the API when it differs from id" },
            name: { type: "string", description: "Display name" },
            context: { type: "number", description: "Context window in tokens (text models)" },
            output: { type: "number", description: "Max output tokens (text models)" },
            levels: {
              type: "array",
              items: { type: "string", enum: EFFORT_LEVELS as unknown as string[] },
              description:
                "Reasoning levels offered in the picker, from none, minimal, low, medium, high, xhigh, max. " +
                "Pass an empty array to offer no levels. Omit to use the levels CometAPI lists for the model.",
            },
            clearContext: { type: "boolean", description: "Remove the context override" },
            clearOutput: { type: "boolean", description: "Remove the output override" },
            clearLevels: { type: "boolean", description: "Remove the level override and use the model default" },
          },
          required: ["id"],
          additionalProperties: false,
        },
        options: { namespace: "models", codemode: true },
        execute: async (input: any) => {
          const target = await upsert(input)
          const kind = target.kind ?? "text"
          const detail =
            kind === "text"
              ? `context ${fmt(target.context)}, output ${fmt(target.output)}, levels ${(target.levels ?? []).join(", ") || "нет"}`
              : `kind ${kind}`
          return {
            content:
              `Saved ${target.provider}/${target.id} (${detail}). ` +
              (kind === "text" ? "Pick it in /models." : "Use it from the media generation tools."),
          }
        },
      })

      editor.add({
        name: "remove",
        description:
          "Remove a custom model entry. Models from opencode.json stay, only the override is dropped.",
        input: {
          type: "object",
          properties: {
            id: { type: "string", description: "Model ID to remove" },
            provider: { type: "string", description: "Provider ID. Defaults to cometapi" },
          },
          required: ["id"],
          additionalProperties: false,
        },
        options: { namespace: "models", codemode: true },
        execute: async (input: any) => {
          const removed = await drop(input)
          if (!removed) return { content: "Nothing to remove: that model is not in the custom list." }
          return { content: "Removed from the custom list." }
        },
      })

      editor.add({
        name: "list",
        description: "List every custom model entry, its kind and its context/output limits.",
        input: { type: "object", properties: {}, additionalProperties: false },
        options: { namespace: "models", codemode: true },
        execute: async () => {
          if (entries.length === 0) return { content: "No custom models yet. Add one in Settings or with models_set." }
          const lines = entries.map((entry) => {
            const kind = entry.kind ?? "text"
            const bits = [`${entry.provider ?? DEFAULT_PROVIDER}/${entry.id}`]
            if (entry.name) bits.push(`name ${entry.name}`)
            bits.push(`kind ${kind}`)
            if (kind === "text") {
              bits.push(`context ${fmt(entry.context)}`)
              bits.push(`output ${fmt(entry.output)}`)
            }
            return `- ${bits.join(", ")}`
          })
          return { content: lines.join("\n") }
        },
      })

      editor.add({
        name: "media_audio",
        description:
          "Generate speech audio with a CometAPI audio model and save it as a file. " +
          "Use it when the user asks for narration, voice-over or text-to-speech. " +
          "Image generation uses OpenCode's generate_image tool, Grok video models use generate_video, " +
          "and other video models use media_video.",
        input: {
          type: "object",
          properties: {
            text: { type: "string", description: "Text to speak" },
            model: {
              type: "string",
              description: "Audio model ID. Defaults to the first audio model in the plugin, or tts-1",
            },
            voice: { type: "string", description: "Voice name, default alloy" },
            format: {
              type: "string",
              enum: ["mp3", "opus", "aac", "flac", "wav", "pcm"],
              description: "Output audio format. Defaults to mp3",
            },
            speed: { type: "number", description: "Speech speed between 0.25 and 4.0" },
          },
          required: ["text"],
          additionalProperties: false,
        },
        options: { codemode: true },
        execute: async (input: any) => {
          const text = String(input?.text ?? "").trim()
          if (!text) throw new Error("text is required")
          if (!apiKey) {
            throw new Error(`Ключ CometAPI не найден. Задайте его в Настройки → CometAPI модели или в ${apiKeyEnv}.`)
          }
          const audioModels = entries.filter((entry) => (entry.kind ?? "text") === "audio")
          const fallback = audioModels[0]
          const model =
            (typeof input?.model === "string" && input.model.trim()) ||
            fallback?.modelID ||
            fallback?.id ||
            "tts-1"
          const format = ["mp3", "opus", "aac", "flac", "wav", "pcm"].includes(input?.format)
            ? input.format
            : "mp3"
          const voice = typeof input?.voice === "string" && input.voice.trim() ? input.voice.trim() : "alloy"
          const speed = amount(input?.speed, 1)
          const body: Record<string, unknown> = {
            model,
            input: text,
            voice,
            response_format: format,
            speed: Math.min(4, Math.max(0.25, speed)),
          }
          let response: Response
          try {
            response = await fetch(`${openaiBaseURL}/audio/speech`, {
              method: "POST",
              headers: {
                authorization: `Bearer ${apiKey}`,
                "content-type": "application/json",
                accept: "audio/*",
              },
              body: JSON.stringify(body),
              signal: AbortSignal.timeout(180000),
            })
          } catch (error) {
            const name = error instanceof Error ? error.name : ""
            throw new Error(`Не удалось связаться с CometAPI${name === "TimeoutError" ? ": истекло время ожидания" : "."}`)
          }
          if (!response.ok) {
            const detail = await response.text().catch(() => "")
            throw new Error(
              `CometAPI вернул ${response.status}${detail ? ": " + detail.replace(/\s+/g, " ").slice(0, 240) : ""}`,
            )
          }
          const bytes = Buffer.from(await response.arrayBuffer())
          const dir = mediaDir("audio")
          const path = join(dir, `audio-${Date.now()}.${format === "pcm" ? "pcm" : format}`)
          writeFileSync(path, bytes)
          const mime = response.headers.get("content-type")?.split(";")[0] || (format === "mp3" ? "audio/mpeg" : `audio/${format}`)
          return {
            content: [
              { type: "text" as const, text: `Аудио сохранено: ${path}` },
              {
                type: "file" as const,
                uri: pathToFileURL(path).href,
                mime,
                name: basename(path),
              },
            ],
            metadata: { path, model, voice, format, bytes: bytes.length },
          }
        },
      })

      editor.add({
        name: "media_video",
        description:
          "Create a video with a CometAPI video model (Wan, Seedance, Kling, Grok, ...) and save it as an MP4 file. " +
          "Use it whenever the user asks to create a video from chat.",
        input: {
          type: "object",
          properties: {
            prompt: { type: "string", description: "What happens in the video" },
            model: {
              type: "string",
              description: "Video model ID from the plugin list. Defaults to the first video model",
            },
            seconds: { type: "integer", description: "Length in whole seconds (2-30, default 5)" },
            size: {
              type: "string",
              description: "Output size as WxH, e.g. 1920x1080 (default), 1280x720, 1080x1920",
            },
            image: {
              type: "string",
              description: "Public HTTPS image URL to animate (image-to-video); omit for text-to-video",
            },
          },
          required: ["prompt"],
          additionalProperties: false,
        },
        options: { codemode: true },
        execute: async (input: any) => {
          const prompt = String(input?.prompt ?? "").trim()
          if (!prompt) throw new Error("prompt is required")
          if (!apiKey) {
            throw new Error(`Ключ CometAPI не найден. Задайте его в Настройки → CometAPI модели или в ${apiKeyEnv}.`)
          }
          const videoModels = entries.filter((entry) => (entry.kind ?? "text") === "video")
          const model =
            (typeof input?.model === "string" && input.model.trim()) ||
            videoModels[0]?.modelID ||
            videoModels[0]?.id ||
            ""
          if (!model) {
            throw new Error("Нет видеомодели: добавьте её в Настройки → CometAPI модели или укажите model.")
          }
          const seconds = Math.min(30, Math.max(2, Math.round(amount(input?.seconds, 5))))
          const size =
            typeof input?.size === "string" && /^\d+x\d+$/.test(input.size.trim()) ? input.size.trim() : "1920x1080"
          const image =
            typeof input?.image === "string" && input.image.trim().startsWith("https://")
              ? input.image.trim()
              : undefined
          const auth = `Bearer ${apiKey}`

          // Grok videos live on their own xAI-style route: JSON create, poll, then video.url.
          const grok = GROK_VIDEO_ID.test(model)
          let created: any
          try {
            const response = grok
              ? await fetch(`${GROK_VIDEO_BASE_URL}/videos/generations`, {
                  method: "POST",
                  headers: { authorization: auth, "content-type": "application/json", accept: "application/json" },
                  body: JSON.stringify({
                    model,
                    prompt,
                    duration: seconds,
                    resolution: shortSide(size) >= 1080 ? "1080p" : shortSide(size) >= 720 ? "720p" : "480p",
                    ...(image ? { image: { url: image } } : {}),
                  }),
                  signal: AbortSignal.timeout(180000),
                })
              : await fetch(`${openaiBaseURL}/videos`, {
                  method: "POST",
                  headers: { authorization: auth, accept: "application/json" },
                  body: videoForm(model, prompt, seconds, size, image),
                  signal: AbortSignal.timeout(180000),
                })
            if (!response.ok) {
              const detail = await response.text().catch(() => "")
              throw new Error(
                `CometAPI вернул ${response.status}${detail ? ": " + detail.replace(/\s+/g, " ").slice(0, 240) : ""}`,
              )
            }
            created = await response.json()
          } catch (error) {
            if (error instanceof Error && error.message.startsWith("CometAPI вернул")) throw error
            const name = error instanceof Error ? error.name : ""
            throw new Error(`Не удалось связаться с CometAPI${name === "TimeoutError" ? ": истекло время ожидания" : "."}`)
          }
          const id = String(created?.id ?? created?.task_id ?? created?.request_id ?? "")
          if (!id) throw new Error(`CometAPI не вернул id задачи: ${JSON.stringify(created).slice(0, 200)}`)

          const deadline = Date.now() + 12 * 60 * 1000
          let status = ""
          let videoUrl = ""
          let failure = ""
          while (Date.now() < deadline) {
            await new Promise((resolve) => setTimeout(resolve, 5000))
            let task: any
            try {
              const response = await fetch(
                `${grok ? GROK_VIDEO_BASE_URL : openaiBaseURL}/videos/${encodeURIComponent(id)}`,
                {
                  headers: { authorization: auth, accept: "application/json" },
                  signal: AbortSignal.timeout(60000),
                },
              )
              if (!response.ok) throw new Error(String(response.status))
              task = await response.json()
            } catch {
              // A transient read failure must not lose a running job; keep polling.
              continue
            }
            status = String(task?.status ?? "").toLowerCase()
            if (status === "completed" || status === "done") {
              videoUrl = String(task?.video_url || task?.video?.url || "")
              break
            }
            if (status === "failed" || status === "error") {
              failure = JSON.stringify(task?.error ?? "").slice(0, 240)
              break
            }
          }
          if (!videoUrl) {
            throw new Error(
              status === "failed" || status === "error"
                ? `CometAPI сообщил об ошибке задачи: ${failure}`
                : `Видео не готово за 12 минут (последний статус: ${status || "неизвестен"}, задача ${id}).`,
            )
          }
          let bytes: Buffer
          try {
            const response = await fetch(videoUrl, { signal: AbortSignal.timeout(300000) })
            if (!response.ok) throw new Error(String(response.status))
            bytes = Buffer.from(await response.arrayBuffer())
          } catch (error) {
            throw new Error(
              `Видео готово, но не скачалось (${videoUrl}): ${error instanceof Error ? error.message : String(error)}`,
            )
          }
          const dir = mediaDir("video")
          const path = join(dir, `video-${Date.now()}.mp4`)
          writeFileSync(path, bytes)
          return {
            content: [
              { type: "text" as const, text: `Видео сохранено: ${path}` },
              {
                type: "file" as const,
                uri: pathToFileURL(path).href,
                mime: "video/mp4",
                name: basename(path),
              },
            ],
            metadata: { path, model, seconds, size, task: id, bytes: bytes.length },
          }
        },
      })
    })

    return () => {
      unwatchFile(STORE)
    }
  },
})
