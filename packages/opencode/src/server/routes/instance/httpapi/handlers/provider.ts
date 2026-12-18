import { ProviderAuth } from "@/provider/auth"
import { Config } from "@/config/config"
import { ModelsDev } from "@opencode-ai/core/models-dev"
import { Provider } from "@/provider/provider"
import { Auth } from "@/auth"
import * as InstanceState from "@/effect/instance-state"
import type { ConfigProviderV1 } from "@opencode-ai/core/v1/config/provider"

import { mapValues } from "remeda"
import { Effect, Schema } from "effect"
import { HttpServerRequest, HttpServerResponse } from "effect/unstable/http"
import { HttpApiBuilder } from "effect/unstable/httpapi"
import { InstanceHttpApi } from "../api"
import {
  type ConfiguredProviderInfo,
  ProviderAuthApiError,
  ProviderCreateInput,
  ProviderCrudApiError,
  ProviderUpdateInput,
} from "../groups/provider"
import {
  deriveCustomProviderID,
  isValidProviderBaseURL,
  normalizeCustomProviderID,
  ProviderV2,
} from "@opencode-ai/core/provider"
import { markInstanceForDisposal } from "../lifecycle"

function mapProviderAuthError<A, R>(self: Effect.Effect<A, ProviderAuth.Error, R>) {
  return self.pipe(
    Effect.mapError((error) => {
      if (error instanceof ProviderAuth.OauthMissing) {
        return new ProviderAuthApiError({ name: error._tag, data: { providerID: error.providerID } })
      }
      if (error instanceof ProviderAuth.OauthCodeMissing) {
        return new ProviderAuthApiError({ name: error._tag, data: { providerID: error.providerID } })
      }
      if (error instanceof ProviderAuth.OauthCallbackFailed) {
        return new ProviderAuthApiError({ name: error._tag, data: {} })
      }
      if (error instanceof ProviderAuth.ValidationFailed) {
        return new ProviderAuthApiError({ name: error._tag, data: { field: error.field, message: error.message } })
      }
      return new ProviderAuthApiError({ name: "BadRequest", data: {} })
    }),
  )
}

function sanitizeModelList(models?: readonly string[]) {
  if (!models) return undefined
  return Array.from(new Set(models.map((item) => item.trim()).filter(Boolean)))
}

function toConfiguredProviderInfo(input: {
  id: string
  entry: ConfigProviderV1.Info
  credentials: Record<string, Auth.Info>
  globalProviders: Record<string, ConfigProviderV1.Info>
}): ConfiguredProviderInfo {
  const baseURL =
    typeof input.entry.options?.baseURL === "string" ? input.entry.options.baseURL : (input.entry.api ?? "")
  return {
    id: input.id,
    name: input.entry.name ?? input.id,
    npm: input.entry.npm ?? "@ai-sdk/openai-compatible",
    baseURL,
    models: Object.keys(input.entry.models ?? {}),
    hasApiKey: Boolean(input.credentials[input.id]) || typeof input.entry.options?.apiKey === "string",
    source: input.id in input.globalProviders ? "global" : "project",
  }
}

export const providerHandlers = HttpApiBuilder.group(InstanceHttpApi, "provider", (handlers) =>
  Effect.gen(function* () {
    const cfg = yield* Config.Service
    const provider = yield* Provider.Service
    const svc = yield* ProviderAuth.Service
    const authStore = yield* Auth.Service

    const list = Effect.fn("ProviderHttpApi.list")(function* () {
      const config = yield* cfg.get()
      const all = yield* ModelsDev.Service.use((s) => s.get())
      const disabled = new Set(config.disabled_providers ?? [])
      const enabled = config.enabled_providers ? new Set(config.enabled_providers) : undefined
      const configured = config.provider ?? {}
      const allowed = (id: string) => {
        if (enabled && !enabled.has(id)) return false
        if (disabled.has(id)) return false
        return id in configured || (enabled !== undefined && enabled.has(id))
      }
      const filtered: Record<string, (typeof all)[string]> = {}
      for (const [key, value] of Object.entries(all)) {
        if (!allowed(key)) continue
        filtered[key] = configured[key]?.name ? { ...value, name: configured[key]!.name! } : value
      }
      for (const [key, entry] of Object.entries(configured)) {
        if (key in filtered || !allowed(key)) continue
        filtered[key] = {
          id: key,
          name: entry.name ?? key,
          env: entry.env ?? [],
          npm: entry.npm ?? "@ai-sdk/openai-compatible",
          api: typeof entry.options?.baseURL === "string" ? entry.options.baseURL : (entry.api ?? ""),
          models: {},
        }
      }
      const connected = yield* provider.list()
      const credentials = yield* authStore.all().pipe(Effect.orDie)
      const providers = Object.assign(
        mapValues(filtered, (item) => Provider.fromModelsDevProvider(item)),
        connected,
      )
      return {
        all: Object.values(providers).map(Provider.toPublicInfo),
        default: Provider.defaultModelIDs(providers),
        connected: Object.keys(providers).filter((id) => id in connected || credentials[id]),
      }
    })

    const configured = Effect.fn("ProviderHttpApi.configured")(function* () {
      const [globalConfig, instanceConfig, credentials] = yield* Effect.all([
        cfg.getGlobal(),
        cfg.get(),
        authStore.all().pipe(Effect.orDie),
      ])
      const globalProviders = globalConfig.provider ?? {}
      const providers = instanceConfig.provider ?? {}
      return Object.entries(providers)
        .map(([id, entry]) => toConfiguredProviderInfo({ id, entry, credentials, globalProviders }))
        .sort((a, b) => a.name.localeCompare(b.name) || a.id.localeCompare(b.id))
    })

    const create = Effect.fn("ProviderHttpApi.create")(function* (ctx: { payload: typeof ProviderCreateInput.Type }) {
      const name = ctx.payload.name.trim()
      if (!name) {
        return yield* new ProviderCrudApiError({
          name: "BadRequest",
          message: "O nome do provedor é obrigatório.",
        })
      }
      const baseURL = ctx.payload.baseURL.trim()
      if (!isValidProviderBaseURL(baseURL)) {
        return yield* new ProviderCrudApiError({
          name: "BadRequest",
          message: "Informe uma URL válida começando com http:// ou https://.",
        })
      }

      const [globalConfig, instanceConfig] = yield* Effect.all([cfg.getGlobal(), cfg.get()])
      const existingIDs = new Set([
        ...Object.keys(globalConfig.provider ?? {}),
        ...Object.keys(instanceConfig.provider ?? {}),
      ])

      const requestedID = ctx.payload.id?.trim()
      const providerID = requestedID
        ? normalizeCustomProviderID(requestedID)
        : deriveCustomProviderID(name, existingIDs)
      if (!providerID) {
        return yield* new ProviderCrudApiError({
          name: "BadRequest",
          message: "ID de provedor inválido. Use apenas letras minúsculas, números, '-' e '_'.",
        })
      }
      if (existingIDs.has(providerID)) {
        return yield* new ProviderCrudApiError({
          name: "ProviderAlreadyExists",
          message: `Já existe um provedor configurado com o ID "${providerID}".`,
        })
      }

      const modelIDs = sanitizeModelList(ctx.payload.models) ?? []
      const entry: ConfigProviderV1.Info = {
        npm: "@ai-sdk/openai-compatible",
        name,
        options: { baseURL },
        ...(modelIDs.length > 0 ? { models: Object.fromEntries(modelIDs.map((id) => [id, { name: id }])) } : {}),
      }

      yield* cfg.upsertProvider(providerID, entry)
      const apiKey = ctx.payload.apiKey?.trim()
      if (apiKey) {
        yield* authStore.set(providerID, { type: "api", key: apiKey }).pipe(Effect.orDie)
      }
      yield* markInstanceForDisposal(yield* InstanceState.context)

      const credentials = yield* authStore.all().pipe(Effect.orDie)
      const nextGlobal = yield* cfg.getGlobal()
      return toConfiguredProviderInfo({
        id: providerID,
        entry,
        credentials,
        globalProviders: nextGlobal.provider ?? {},
      })
    })

    const update = Effect.fn("ProviderHttpApi.update")(function* (ctx: {
      params: { providerID: ProviderV2.ID }
      payload: typeof ProviderUpdateInput.Type
    }) {
      const providerID = ctx.params.providerID
      const [globalConfig, instanceConfig] = yield* Effect.all([cfg.getGlobal(), cfg.get()])
      const existing = globalConfig.provider?.[providerID] ?? instanceConfig.provider?.[providerID]
      if (!existing) {
        return yield* new ProviderCrudApiError({
          name: "ProviderNotFound",
          message: `Provedor "${providerID}" não encontrado.`,
        })
      }

      const name = ctx.payload.name !== undefined ? ctx.payload.name.trim() : (existing.name ?? providerID)
      if (!name) {
        return yield* new ProviderCrudApiError({
          name: "BadRequest",
          message: "O nome do provedor é obrigatório.",
        })
      }

      const existingBaseURL =
        typeof existing.options?.baseURL === "string" ? existing.options.baseURL : (existing.api ?? "")
      const baseURL = ctx.payload.baseURL !== undefined ? ctx.payload.baseURL.trim() : existingBaseURL
      if (!isValidProviderBaseURL(baseURL)) {
        return yield* new ProviderCrudApiError({
          name: "BadRequest",
          message: "Informe uma URL válida começando com http:// ou https://.",
        })
      }

      const options = { ...existing.options, baseURL }
      if (ctx.payload.clearApiKey) {
        delete options.apiKey
      }

      const nextModelsList = sanitizeModelList(ctx.payload.models)
      const models =
        nextModelsList === undefined
          ? existing.models
          : nextModelsList.length === 0
            ? undefined
            : Object.fromEntries(
                nextModelsList.map((id) => [id, existing.models?.[id] ?? { name: id }]),
              )

      const { models: _removedModels, ...rest } = existing
      const entry: ConfigProviderV1.Info = {
        ...rest,
        npm: existing.npm ?? "@ai-sdk/openai-compatible",
        name,
        options,
        ...(models ? { models } : {}),
      }

      yield* cfg.upsertProvider(providerID, entry)

      const apiKey = ctx.payload.apiKey?.trim()
      if (ctx.payload.clearApiKey) {
        yield* authStore.remove(providerID).pipe(Effect.orDie)
      }
      if (!ctx.payload.clearApiKey && apiKey) {
        yield* authStore.set(providerID, { type: "api", key: apiKey }).pipe(Effect.orDie)
      }

      yield* markInstanceForDisposal(yield* InstanceState.context)

      const credentials = yield* authStore.all().pipe(Effect.orDie)
      const nextGlobal = yield* cfg.getGlobal()
      return toConfiguredProviderInfo({
        id: providerID,
        entry,
        credentials,
        globalProviders: nextGlobal.provider ?? {},
      })
    })

    const remove = Effect.fn("ProviderHttpApi.remove")(function* (ctx: { params: { providerID: ProviderV2.ID } }) {
      const providerID = ctx.params.providerID
      const [globalConfig, instanceConfig, credentials] = yield* Effect.all([
        cfg.getGlobal(),
        cfg.get(),
        authStore.all().pipe(Effect.orDie),
      ])

      const inGlobal = Boolean(globalConfig.provider?.[providerID])
      const inInstance = Boolean(instanceConfig.provider?.[providerID])
      const hasAuth = Boolean(credentials[providerID])

      if (!inGlobal && !hasAuth) {
        if (inInstance) {
          return yield* new ProviderCrudApiError({
            name: "ProviderProjectScoped",
            message: `O provedor "${providerID}" está definido no localcoder.json do projeto e não pode ser removido globalmente.`,
          })
        }
        return yield* new ProviderCrudApiError({
          name: "ProviderNotFound",
          message: `Provedor "${providerID}" não encontrado.`,
        })
      }

      if (inGlobal) {
        yield* cfg.removeProvider(providerID)
      }
      if (hasAuth) {
        yield* authStore.remove(providerID).pipe(Effect.orDie)
      }
      yield* markInstanceForDisposal(yield* InstanceState.context)
      return true
    })

    const auth = Effect.fn("ProviderHttpApi.auth")(function* () {
      return yield* svc.methods()
    })

    const authorize = Effect.fn("ProviderHttpApi.authorize")(function* (ctx: {
      params: { providerID: ProviderV2.ID }
      payload: ProviderAuth.AuthorizeInput
    }) {
      return yield* mapProviderAuthError(
        svc.authorize({
          providerID: ctx.params.providerID,
          method: ctx.payload.method,
          inputs: ctx.payload.inputs,
        }),
      )
    })

    const authorizeRaw = Effect.fn("ProviderHttpApi.authorizeRaw")(function* (ctx: {
      params: { providerID: ProviderV2.ID }
      request: HttpServerRequest.HttpServerRequest
    }) {
      const body = yield* Effect.orDie(ctx.request.text)
      const payload = yield* Schema.decodeUnknownEffect(Schema.fromJsonString(ProviderAuth.AuthorizeInput))(body).pipe(
        Effect.mapError(() => new ProviderAuthApiError({ name: "BadRequest", data: {} })),
      )
      // Match legacy route behavior: when authorize() resolves without a
      // result (e.g. no further redirect), serialize as JSON `null` instead
      // of an empty body so clients can `.json()` parse the response.
      const result = yield* authorize({ params: ctx.params, payload })
      return HttpServerResponse.jsonUnsafe(result ?? null)
    })

    const callback = Effect.fn("ProviderHttpApi.callback")(function* (ctx: {
      params: { providerID: ProviderV2.ID }
      payload: ProviderAuth.CallbackInput
    }) {
      yield* mapProviderAuthError(
        svc.callback({
          providerID: ctx.params.providerID,
          method: ctx.payload.method,
          code: ctx.payload.code,
        }),
      )
      return true
    })

    return handlers
      .handle("list", list)
      .handle("configured", configured)
      .handle("create", create)
      .handle("update", update)
      .handle("remove", remove)
      .handle("auth", auth)
      .handleRaw("authorize", authorizeRaw)
      .handle("callback", callback)
  }),
)
