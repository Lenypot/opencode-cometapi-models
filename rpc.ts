import { Rpc } from "@opencode/plugin/rpc"

const modelSchema = {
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
} as const

const okSchema = {
  type: "object",
  properties: { ok: { type: "boolean" } },
  required: ["ok"],
  additionalProperties: false,
} as const

const emptySchema = {
  type: "object",
  properties: {},
  additionalProperties: false,
} as const

const balanceInputSchema = {
  type: "object",
  properties: { days: { type: "number" } },
  additionalProperties: false,
} as const

const balanceKeySchema = {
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
} as const

const balanceStatsSchema = {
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
} as const

const balanceOutputSchema = {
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
    key: balanceKeySchema,
    keysFromConsole: { type: "boolean" },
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
          models: {
            type: "array",
            items: {
              type: "object",
              properties: {
                name: { type: "string" },
                used: { type: "number" },
              },
              required: ["name", "used"],
              additionalProperties: false,
            },
          },
        },
        required: ["date", "used", "requests"],
        additionalProperties: false,
      },
    },
    stats: balanceStatsSchema,
    warnings: { type: "array", items: { type: "string" } },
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
} as const

const credentialStatusSchema = {
  type: "object",
  properties: {
    set: { type: "boolean" },
    hint: { type: "string" },
    source: { type: "string" },
  },
  required: ["set", "hint", "source"],
  additionalProperties: false,
} as const

const credentialsOutputSchema = {
  type: "object",
  properties: {
    apiKey: credentialStatusSchema,
    accessToken: credentialStatusSchema,
    path: { type: "string" },
  },
  required: ["apiKey", "accessToken", "path"],
  additionalProperties: false,
} as const

const setCredentialsInputSchema = {
  type: "object",
  properties: {
    apiKey: { type: "string" },
    accessToken: { type: "string" },
    clearApiKey: { type: "boolean" },
    clearAccessToken: { type: "boolean" },
  },
  additionalProperties: false,
} as const

const catalogInputSchema = {
  type: "object",
  properties: { refresh: { type: "boolean" } },
  additionalProperties: false,
} as const

const catalogModelSchema = {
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
} as const

const catalogOutputSchema = {
  type: "object",
  properties: {
    fetchedAt: { type: "string" },
    models: { type: "array", items: catalogModelSchema },
  },
  required: ["fetchedAt", "models"],
  additionalProperties: false,
} as const

const mediaStartInputSchema = {
  type: "object",
  properties: {
    kind: { type: "string" },
    prompt: { type: "string" },
    model: { type: "string" },
    seconds: { type: "number" },
    size: { type: "string" },
    voice: { type: "string" },
    count: { type: "number" },
    references: { type: "array", items: { type: "string" } },
  },
  required: ["kind", "prompt"],
  additionalProperties: false,
} as const

const mediaPollInputSchema = {
  type: "object",
  properties: { job: { type: "string" } },
  required: ["job"],
  additionalProperties: false,
} as const

const mediaJobOutputSchema = {
  type: "object",
  properties: {
    state: { type: "string" },
    kind: { type: "string" },
    model: { type: "string" },
    job: { type: "string" },
    path: { type: "string" },
    paths: { type: "array", items: { type: "string" } },
    error: { type: "string" },
    progress: { type: "number" },
    bytes: { type: "number" },
  },
  required: ["state"],
  additionalProperties: false,
} as const

const mediaPreviewInputSchema = {
  type: "object",
  properties: { path: { type: "string" } },
  required: ["path"],
  additionalProperties: false,
} as const

const mediaPreviewOutputSchema = {
  type: "object",
  properties: { src: { type: "string" }, poster: { type: "string" } },
  required: ["src"],
  additionalProperties: false,
} as const

const setInputSchema = {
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
} as const

const removeInputSchema = {
  type: "object",
  properties: {
    id: { type: "string" },
    provider: { type: "string" },
  },
  required: ["id"],
  additionalProperties: false,
} as const

/**
 * RPC bridge between the GUI settings page and the server part of the plugin.
 * The desktop window calls these methods; the server edits its model store.
 */
export const Models = Rpc.define({
  id: "cometapi.model-manager",
  methods: {
    list: {
      input: emptySchema,
      output: {
        type: "object",
        properties: { models: { type: "array", items: modelSchema } },
        required: ["models"],
        additionalProperties: false,
      },
    },
    set: {
      input: setInputSchema,
      output: okSchema,
    },
    remove: {
      input: removeInputSchema,
      output: okSchema,
    },
    update: {
      input: emptySchema,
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
      input: emptySchema,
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
      input: balanceInputSchema,
      output: balanceOutputSchema,
    },
    credentials: {
      input: emptySchema,
      output: credentialsOutputSchema,
    },
    setCredentials: {
      input: setCredentialsInputSchema,
      output: credentialsOutputSchema,
    },
    catalog: {
      input: catalogInputSchema,
      output: catalogOutputSchema,
    },
    mediaStart: {
      input: mediaStartInputSchema,
      output: mediaJobOutputSchema,
    },
    mediaPoll: {
      input: mediaPollInputSchema,
      output: mediaJobOutputSchema,
    },
    mediaPreview: {
      input: mediaPreviewInputSchema,
      output: mediaPreviewOutputSchema,
    },
  },
  events: {},
})
