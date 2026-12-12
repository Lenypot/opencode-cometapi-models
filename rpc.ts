import { Rpc } from "@opencode/plugin/rpc"

const modelSchema = {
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

const setInputSchema = {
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
  },
  events: {},
})
